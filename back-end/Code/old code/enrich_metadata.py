import json
import re
from pathlib import Path

def timestamp_to_seconds(ts: str) -> float:
    """Converts MM:SS.mmm or HH:MM:SS.mmm to seconds."""
    parts = ts.split(':')
    if len(parts) == 2:
        m, s = parts
        return int(m) * 60 + float(s)
    elif len(parts) == 3:
        h, m, s = parts
        return int(h) * 3600 + int(m) * 60 + float(s)
    return float(ts)

def enrich_metadata(project_dir: Path):
    manifest_files = list(project_dir.glob("Master_Manifest_*.json"))
    if not manifest_files:
        # Try parent directory
        manifest_files = list(project_dir.parent.glob("Master_Manifest_*.json"))
        
    if not manifest_files:
        print(f"Error: Master Manifest not found in {project_dir} or its parent.")
        return
    
    manifest_path = manifest_files[0]
    classified_path = project_dir / "classified.json"
    
    if not classified_path.exists():
        print(f"Error: {classified_path} not found.")
        return

    print(f"Loading manifest: {manifest_path.name}")
    with open(manifest_path, "r", encoding="utf-8") as f:
        manifest = json.load(f)
    
    # Create a lookup for clips
    clips_dict = {c["clip_id"]: c for c in manifest.get("clips_data", [])}

    print(f"Loading classified.json: {classified_path.name}")
    with open(classified_path, "r", encoding="utf-8") as f:
        content = f.read()

    data = {}

    # If classified.json is already clean JSON, preserve it as the base.
    try:
        parsed_content = json.loads(content)
        if isinstance(parsed_content, dict):
            data.update(parsed_content)
    except Exception:
        pass

    # Extract "classification" block (often raw at start)
    class_match = re.search(r'\{\s*"classification".*?\}\s*(?=\n---|\n`|\Z)', content, re.DOTALL)
    if class_match:
        try:
            data.update(json.loads(class_match.group(0)))
        except Exception as e:
            print(f"Warning: Failed to parse classification block: {e}")

    # Extract "script" block (often in markdown)
    script_match = re.search(r'```json\s*(\{.*?\})\s*```', content, re.DOTALL)
    if script_match:
        try:
            data.update(json.loads(script_match.group(1)))
        except Exception as e:
            print(f"Warning: Failed to parse script block: {e}")
    elif not script_match:
        # Try finding "script" without backticks
        script_match_alt = re.search(r'\{\s*"script".*?\}\s*(?=\n`|\Z)', content, re.DOTALL)
        if script_match_alt:
            try:
                data.update(json.loads(script_match_alt.group(0)))
            except Exception as e:
                print(f"Warning: Failed to parse script block (alt): {e}")

    # Process script structure and add word timestamps
    if "script" in data and "structure" in data["script"]:
        for segment in data["script"]["structure"]:
            clip_id = segment.get("selected_clip")
            start = segment.get("start")
            end = segment.get("end")
            
            if clip_id and start is not None and end is not None:
                clip_data = clips_dict.get(clip_id)
                if not clip_data:
                    print(f"Warning: Clip {clip_id} not found in manifest.")
                    continue

                # --- TRANSCRIPT ENRICHMENT ---
                words = clip_data.get("audio_transcript", [])
                if words:
                    # Filter words within the segment's timeframe (with 0.05s buffer)
                    segment_words = [
                        w for w in words 
                        if w["start"] >= start - 0.05 and w["end"] <= end + 0.05
                    ]
                    segment["word_timestamps"] = segment_words
                    print(f"Enriched {clip_id} segment at {start}-{end} with {len(segment_words)} words.")

                # --- VISUAL ENRICHMENT ---
                vision_data = clip_data.get("visual_description")
                if isinstance(vision_data, dict):
                    vision_segments = vision_data.get("segments")
                    if not isinstance(vision_segments, list):
                        vision_segments = []
                elif isinstance(vision_data, list):
                    vision_segments = vision_data
                else:
                    vision_segments = []

                if vision_segments:
                    # Convert vision segments to seconds for comparison
                    processed_vision = []
                    for i, v_seg in enumerate(vision_segments):
                        if not isinstance(v_seg, dict):
                            continue
                        
                        start_ts = v_seg.get("start")
                        end_ts = v_seg.get("end")
                        if start_ts is None or end_ts is None:
                            continue

                        processed_vision.append({
                            "index": i,
                            "start_sec": timestamp_to_seconds(start_ts),
                            "end_sec": timestamp_to_seconds(end_ts),
                            "original": v_seg
                        })

                    # Find all segments that overlap with the transcript timeframe
                    overlap_indices = []
                    for i, v in enumerate(processed_vision):
                        if v["start_sec"] < end + 0.1 and v["end_sec"] > start - 0.1:
                            overlap_indices.append(i)

                    if overlap_indices:
                        first_idx = overlap_indices[0]
                        if processed_vision[first_idx]["start_sec"] > start + 0.05 and first_idx > 0:
                            overlap_indices.insert(0, first_idx - 1)
                        
                        final_indices = sorted(list(set(overlap_indices)))
                        matched_vision = [processed_vision[idx]["original"] for idx in final_indices]
                    else:
                        matched_vision = []
                    
                    segment["visual_metadata"] = matched_vision
                    print(f"Enriched {clip_id} segment at {start}-{end} with {len(matched_vision)} visual segments.")

    # --- USER INSTRUCTIONS ENRICHMENT ---
    # Use project_details from manifest as user instructions
    if "project_details" in manifest:
        data["user_instructions"] = manifest["project_details"]
        print("Enriched with user instructions (project details) from manifest.")

    # Overwrite with clean, enriched JSON
    if data:
        with open(classified_path, "w", encoding="utf-8") as f:
            json.dump(data, f, indent=2, ensure_ascii=False)
        print(f"Successfully enriched {classified_path.name} and saved as clean JSON.")
    else:
        print("Error: No valid JSON found in classified.json to enrich.")

if __name__ == "__main__":
    import os
    import sys
    
    # Get project name from arg or env
    if len(sys.argv) > 1:
        project_name = sys.argv[1]
    elif "PROJECT_NAME" in os.environ:
        project_name = os.environ["PROJECT_NAME"]
    else:
        project_name = "James 1"
        
    project_dir = Path(__file__).parent.parent.parent / "Batch" / project_name
    # Note: enrich_metadata function expects the directory WHERE classified.json is.
    # We'll pass it the Metadata directory since that's where we store it now.
    enrich_metadata(project_dir / "Metadata")

