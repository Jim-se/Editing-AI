import json
import os
import sys
from pathlib import Path

from google import genai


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


def get_client():
    api_key = os.environ.get("GEMINI_API_KEY")
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY is not set. Add it to .env.local or your shell environment before running this script.")
    return genai.Client(api_key=api_key)


load_local_env()

# Get project name from arg or env
if len(sys.argv) > 1:
    project_name = sys.argv[1]
elif "PROJECT_NAME" in os.environ:
    project_name = os.environ["PROJECT_NAME"]
else:
    project_name = "James 1" # Default fallback

CLASSIFY_MODEL = os.environ.get("CLASSIFY_MODEL", "gemini-3-pro-preview")
CLASSIFY_FALLBACK_MODEL = os.environ.get("CLASSIFY_FALLBACK_MODEL", "gemini-3-flash-preview")

# 1. LOAD YOUR DATA
jim_metadata_dir = Path(__file__).parent.parent.parent / "Batch" / project_name
path = jim_metadata_dir / f"Master_Manifest_{project_name}.json"
if not path.exists():
    # Try alternate location without project_name suffix if needed, but master.py uses suffix
    pass
with open(path, "r", encoding="utf-8") as f:
    # Use json.load() to keep it as a dictionary for easier slicing if needed
    transcript_data = json.load(f)

prompt_path = Path(__file__).parent.parent.parent / "Prompts" / "classify_prompt1.md"
with open(prompt_path, "r", encoding="utf-8") as f:
    prompt = f.read()

def is_quota_error(exc: Exception) -> bool:
    text = str(exc).lower()
    return "resource_exhausted" in text or "quota" in text or "429" in text


def generate_classification(prompt_text, manifest_data):
    client = get_client()
    contents = [prompt_text, json.dumps(manifest_data, ensure_ascii=False)]

    try:
        return client.models.generate_content(
            model=CLASSIFY_MODEL,
            contents=contents
        )
    except Exception as exc:
        if CLASSIFY_FALLBACK_MODEL and CLASSIFY_FALLBACK_MODEL != CLASSIFY_MODEL and is_quota_error(exc):
            print(f"Primary classification model '{CLASSIFY_MODEL}' hit quota. Retrying with '{CLASSIFY_FALLBACK_MODEL}'.")
            return client.models.generate_content(
                model=CLASSIFY_FALLBACK_MODEL,
                contents=contents
            )
        raise


# 2. SEND TO LLM
response = generate_classification(prompt, transcript_data)

# 3. SAVE THE OUTPUT
output_file = jim_metadata_dir / "Metadata" / "classified.json"
with open(output_file, "w", encoding="utf-8") as f:
    f.write(response.text)

print(f"Raw classification saved to {output_file.name}. Run enrich_metadata.py to process word timestamps.")
