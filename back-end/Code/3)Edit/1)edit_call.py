import json
from pathlib import Path
from google import genai
from google.genai import types

# --- CONFIG ---
API_KEY = "AIzaSyAPJZoBEwLpeRpvVEvXTilr35X_A1Ti3NE" 
client = genai.Client(api_key=API_KEY)


import os
import sys

# Get project name from arg or env
if len(sys.argv) > 1:
    project_name = sys.argv[1]
elif "PROJECT_NAME" in os.environ:
    project_name = os.environ["PROJECT_NAME"]
else:
    project_name = "James 1"

EDIT_CALL_MODEL = os.environ.get("EDIT_CALL_MODEL", "gemini-3.1-pro-preview")
EDIT_CALL_FALLBACK_MODEL = os.environ.get("EDIT_CALL_FALLBACK_MODEL", "gemini-3-flash-preview")

# 1. LOAD YOUR DATA
jim_metadata_dir = Path(__file__).parent.parent.parent / "Batch" / project_name / "Metadata"
path = jim_metadata_dir / "classified.json"
with open(path, "r", encoding="utf-8") as f:
    # Use json.load() to keep it as a dictionary for easier slicing if needed
    classified_data = json.load(f)

prompt_path = Path(__file__).parent.parent.parent / "Prompts" / "edit_prompt.md"
with open(prompt_path, "r", encoding="utf-8") as f:
    prompt = f.read()

def is_quota_error(exc: Exception) -> bool:
    text = str(exc).lower()
    return "resource_exhausted" in text or "quota" in text or "429" in text


def generate_edit_plan(prompt_text, data):
    contents = [prompt_text, json.dumps(data, ensure_ascii=False)]

    try:
        return client.models.generate_content(
            model=EDIT_CALL_MODEL,
            contents=contents
        )
    except Exception as exc:
        if EDIT_CALL_FALLBACK_MODEL and EDIT_CALL_FALLBACK_MODEL != EDIT_CALL_MODEL and is_quota_error(exc):
            print(f"Primary edit model '{EDIT_CALL_MODEL}' hit quota. Retrying with '{EDIT_CALL_FALLBACK_MODEL}'.")
            return client.models.generate_content(
                model=EDIT_CALL_FALLBACK_MODEL,
                contents=contents
            )
        raise


# 2. SEND TO LLM
response = generate_edit_plan(prompt, classified_data)

# 3. CLEAN AND SAVE THE OUTPUT
text_output = response.text.strip()

# Remove markdown code block markers if present
if text_output.startswith("```"):
    # Split by lines and take everything between the first and last ```
    lines = text_output.splitlines()
    if lines[0].startswith("```"):
        lines = lines[1:]
    if lines and lines[-1].startswith("```"):
        lines = lines[:-1]
    text_output = "\n".join(lines).strip()

# Save the primary copy
output_file = jim_metadata_dir / "edit.json"
with open(output_file, "w", encoding="utf-8") as f:
    f.write(text_output)

print(f"Edit decisions saved to {output_file.name}.")
