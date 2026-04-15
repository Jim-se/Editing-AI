from google import genai
from google.genai import types
import json
import time
from pathlib import Path

import tqdm
import httpx
import os
import mimetypes


def load_local_env():
    project_root = Path(__file__).resolve().parents[3]
    for candidate in (project_root / ".env.local", project_root / ".env"):
        if not candidate.exists():
            continue
        for raw_line in candidate.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            key = key.replace("export ", "", 1).strip()
            value = value.strip().strip('"').strip("'")
            os.environ.setdefault(key, value)


def get_required_api_key():
    api_key = os.environ.get("GEMINI_API_KEY")
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY is not set. Add it to .env.local or your shell environment before running this script.")
    return api_key


load_local_env()


def get_visual_analysis(video_path, metadata_dir):
    api_key = get_required_api_key()
    client = genai.Client(api_key=api_key)
    video_file = Path(video_path)
    print(f"👁️ Analyzing Visuals: {video_file.name}")

    def run_with_retry(func, *args, **kwargs):
        while True:
            try:
                # Use a larger timeout for the metadata/status calls too
                return func(*args, **kwargs)
            except (httpx.ReadError, httpx.ConnectError, httpx.RemoteProtocolError, 
                    httpx.WriteError, httpx.TimeoutException) as e:
                print(f"\n⚠️ Internet Connection Error or Timeout: {e}. Retrying in 15 seconds...")
                time.sleep(15)
            except Exception as e:
                # Handle specific numeric error codes and socket errors
                err_str = str(e).lower()
                is_network_error = any(code in err_str for code in ["10054", "10053", "11001", "getaddrinfo", "broken pipe", "connection reset"])
                
                if is_network_error:
                    print(f"\n⚠️ Network Reset or DNS Error: {e}. Retrying in 15 seconds...")
                    time.sleep(15)
                else:
                    raise e

    def manual_upload_with_progress(v_path):
        """Manually handle resumable upload to Gemini API to show progress."""
        file_size = os.path.getsize(v_path)
        display_name = os.path.basename(v_path)
        mime_type, _ = mimetypes.guess_type(v_path)
        if not mime_type: mime_type = "video/mp4"

        # 1. Start Resumable Session
        url = f"https://generativelanguage.googleapis.com/upload/v1beta/files?key={api_key}"
        headers = {
            "X-Goog-Upload-Protocol": "resumable",
            "X-Goog-Upload-Command": "start",
            "X-Goog-Upload-Header-Content-Length": str(file_size),
            "X-Goog-Upload-Header-Content-Type": mime_type,
            "Content-Type": "application/json",
        }
        metadata = json.dumps({"file": {"display_name": display_name}})
        
        resp = httpx.post(url, headers=headers, content=metadata)
        if resp.status_code != 200:
            raise Exception(f"Failed to start upload: {resp.text}")
        
        upload_url = resp.headers["X-Goog-Upload-URL"]

        # 2. Stream File with tqdm
        with open(v_path, "rb") as f:
            with tqdm.tqdm(total=file_size, unit="B", unit_scale=True, desc=f"Uploading {display_name}", leave=True) as pbar:
                def file_generator():
                    while True:
                        chunk = f.read(1024 * 1024) # 1MB chunks
                        if not chunk: break
                        pbar.update(len(chunk))
                        yield chunk
                
                upload_headers = {
                    "X-Goog-Upload-Command": "upload, finalize",
                    "X-Goog-Upload-Offset": "0",
                }
                # Set timeout to None (infinite) for slow connections during long uploads
                upload_resp = httpx.put(upload_url, headers=upload_headers, content=file_generator(), timeout=None)
        
        if upload_resp.status_code != 200:
            raise Exception(f"Upload failed: {upload_resp.text}")
        
        # 3. Get file resource name
        file_info = upload_resp.json()
        resource_name = file_info["file"]["name"] # e.g., "files/abc-123"
        
        # Hand it back to the SDK client
        return client.files.get(name=resource_name)

    # 1. Upload
    myfile = run_with_retry(manual_upload_with_progress, str(video_file))
    
    # 2. Wait for processing
    print("Waiting for video processing...", end="", flush=True)
    while myfile.state == "PROCESSING":
        print(".", end="", flush=True)
        time.sleep(3)
        myfile = run_with_retry(client.files.get, name=myfile.name)
    print(" Done!")
    
    if myfile.state == "FAILED":
        raise ValueError("Video processing failed.")

    # 3. Request Analysis
    print("\nGenerating visual DNA...")
    
    # THIS STRING IS THE ONLY ONE THAT WORKS WITH THINKING_LEVEL
    MODEL_ID = "gemini-3-flash-preview"

    # Fix: Point to the actual Prompts folder in the project root
    project_root = Path(__file__).parent.parent.parent
    prompt_file = project_root / "Prompts" / "Analysis_Prompt.md"

    if not prompt_file.exists():
        # Fallback to the local prompts folder if it's there
        prompt_file = Path(__file__).parent / "prompts" / "Analysis_Prompt.md"
        if not prompt_file.exists():
            raise FileNotFoundError(f"❌ Prompt file not found at {prompt_file}. Please ensure Analysis_Prompt.md exists in your Prompts folder.")
    
    prompt = prompt_file.read_text(encoding="utf-8")

    response = run_with_retry(
        client.models.generate_content,
        model=MODEL_ID,
        contents=[myfile, prompt],
        config=types.GenerateContentConfig(
            thinking_config=types.ThinkingConfig(thinking_level="MEDIUM"),
            response_mime_type="application/json"
        )
    )

    # 4. Clean and Save
    try:
        visual_data = response.parsed if response.parsed else json.loads(response.text)
    except:
        raw_text = response.text.replace('```json', '').replace('```', '').strip()
        visual_data = json.loads(raw_text)

    output_filename = f"{video_path.stem}_vision.json"
    output_path = Path(metadata_dir) / output_filename
    
    with open(output_path, "w", encoding="utf-8") as f:
        json.dump(visual_data, f, ensure_ascii=False, indent=4)

    # 5. Cleanup
    try:
        run_with_retry(client.files.delete, name=myfile.name)
    except:
        pass # If cleanup fails, we don't want to crash the whole script
    
    print(f"✅ Visual analysis saved to: {output_path.name}")
    return visual_data

if __name__ == "__main__":
    #get_visual_analysis("vid1b.mp4", ".")
    get_visual_analysis(Path("vid1b.mp4"), ".")
