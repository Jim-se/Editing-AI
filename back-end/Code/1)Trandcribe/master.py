import json
import os
import shutil
import sys
from pathlib import Path
from tkinter import Tk, filedialog

from vision import get_visual_analysis


SCRIPT_DIR = Path(__file__).resolve().parent
BACKEND_DIR = SCRIPT_DIR.parent.parent
CODE_DIR = SCRIPT_DIR.parent
BATCH_ROOT = BACKEND_DIR / "Batch"
MOCK_VIDEOS_DIR = CODE_DIR / "mock_videos"
SUPPORTED_VIDEO_SUFFIXES = {".mp4", ".mov", ".avi", ".mkv", ".m4v"}


def prompt_yes_no(prompt_text):
    while True:
        answer = input(prompt_text).strip().lower()
        if answer in {"y", "yes"}:
            return True
        if answer in {"", "n", "no"}:
            return False
        print("Please answer yes or no.")


def get_project_name():
    project_name = input("What's your project's name?: ").strip()
    while not project_name:
        project_name = input("Project name cannot be empty. What's your project's name?: ").strip()
    return project_name


def get_mock_video_files():
    if not MOCK_VIDEOS_DIR.exists():
        raise FileNotFoundError(f"Mock videos folder not found: {MOCK_VIDEOS_DIR}")

    mock_files = sorted(
        path
        for path in MOCK_VIDEOS_DIR.iterdir()
        if path.is_file() and path.suffix.lower() in SUPPORTED_VIDEO_SUFFIXES
    )

    if not mock_files:
        raise FileNotFoundError(
            f"No mock videos found in {MOCK_VIDEOS_DIR}. Add a few short clips there first."
        )

    return mock_files


def copy_files_to_clips(source_files, clips_dir, start_index=0):
    total_imported = start_index
    for src in source_files:
        total_imported += 1
        new_name = f"Clip_{total_imported}{src.suffix}"
        shutil.copy2(src, clips_dir / new_name)
        print(f"Imported: {new_name}")
    return total_imported


def get_project_clip_count(clips_dir):
    return len(list(clips_dir.glob("Clip_*.*")))


def import_clips_to_project(project_name, use_mock_videos=False):
    project_root = BATCH_ROOT / project_name
    clips_dir = project_root / "Clips"
    metadata_dir = project_root / "Metadata"

    clips_dir.mkdir(parents=True, exist_ok=True)
    metadata_dir.mkdir(parents=True, exist_ok=True)

    total_imported = len(list(clips_dir.glob("Clip_*.*")))

    if use_mock_videos:
        print(f"Drill mode enabled. Importing clips from: {MOCK_VIDEOS_DIR}")
        total_imported = copy_files_to_clips(get_mock_video_files(), clips_dir, total_imported)
        print(f"\nFiles imported: {total_imported}")
        return project_root, clips_dir, metadata_dir

    root = Tk()
    root.withdraw()
    root.attributes("-topmost", True)

    print("Opening file selector... (Press Cancel to stop)")

    while True:
        file_paths = filedialog.askopenfilenames(
            title=f"Select Clips ({total_imported} imported)",
            filetypes=[("Video files", "*.mp4 *.mov *.avi *.mkv *.m4v")],
        )

        if not file_paths:
            print(f"\nFiles imported: {total_imported}")
            break

        source_files = [Path(path) for path in file_paths]
        total_imported = copy_files_to_clips(source_files, clips_dir, total_imported)

    root.destroy()
    return project_root, clips_dir, metadata_dir


is_non_interactive = len(sys.argv) > 1 or "PROJECT_NAME" in os.environ

if is_non_interactive:
    if len(sys.argv) > 1:
        project_name = sys.argv[1]
    else:
        project_name = os.environ["PROJECT_NAME"]
    drill_mode = os.environ.get("DRILL_MODE", "").strip().lower() in {"1", "true", "yes", "on"}
else:
    drill_mode = prompt_yes_no("Are you running a drill? (yes/no): ")
    project_name = get_project_name()

TRANSCRIBE_BACKEND = os.environ.get("TRANSCRIBE_BACKEND", "api").strip().lower()
FORCE_TRANSCRIBE = os.environ.get("FORCE_TRANSCRIBE", "").strip().lower() in {"1", "true", "yes", "on"}

if TRANSCRIBE_BACKEND == "api":
    from api_transcribe import create_word_level_map
elif TRANSCRIBE_BACKEND == "local":
    from transcription import create_word_level_map
else:
    raise ValueError("TRANSCRIBE_BACKEND must be 'local' or 'api'.")

project_root = BATCH_ROOT / project_name
metadata_dir = project_root / "Metadata"
clips_dir = project_root / "Clips"
user_json = metadata_dir / f"User_Instructions_{project_name}.json"

# Check if we are starting fresh or resuming
is_resuming = project_root.exists() and user_json.exists()

if is_resuming:
    print(f"🔄 Project found. Loading existing instructions for {project_name}...")
    proj_path, clips_path, meta_path = project_root, clips_dir, metadata_dir
    clips_path.mkdir(parents=True, exist_ok=True)
    meta_path.mkdir(parents=True, exist_ok=True)
    if drill_mode and get_project_clip_count(clips_path) == 0:
        print(f"Project found for {project_name}, but no clips were present. Importing drill clips from: {MOCK_VIDEOS_DIR}")
        copy_files_to_clips(get_mock_video_files(), clips_path, 0)
else:
    # --- Gather Metadata ---
    if is_non_interactive:
        print(f"🚀 Running in non-interactive mode for {project_name}. Using default metadata.")
        if drill_mode:
            print(f"Running in non-interactive drill mode for {project_name}. Using mock videos and default metadata.")
            proj_path, clips_path, meta_path = import_clips_to_project(project_name, use_mock_videos=True)
        else:
            proj_path, clips_path, meta_path = project_root, clips_dir, metadata_dir
            clips_path.mkdir(parents=True, exist_ok=True)
            meta_path.mkdir(parents=True, exist_ok=True)
        
        summary = "Automated video batch"
        video_tone = "professional"
        video_pace = "medium"
        other_instructions = ""
        subtitle_style = "modern"
    else:
        proj_path, clips_path, meta_path = import_clips_to_project(project_name, use_mock_videos=drill_mode)
        summary = input("Summary of video: ")
        video_tone = input("Video tone?: ")
        video_pace = input("Video pace?: ")
        other_instructions = input("Any other instructions?: ")
        subtitle_style = input("Subtitle style?: ")

    # Prepare the Data
    metadata_content = {
        "system_note": "DISCLAIMER: The following entries are user-provided instructions for the editing and processing of the project clips.",
        "project_details": {
            "name": project_name,
            "summary": summary,
            "tone": video_tone,
            "pace": video_pace,
            "subtitles": subtitle_style,
            "additional_notes": other_instructions
        }
    }

    # Save to JSON
    json_file = meta_path / f"User_Instructions_{project_name}.json"
    with open(json_file, "w", encoding="utf-8") as f:
        json.dump(metadata_content, f, ensure_ascii=False, indent=4)

    print(f"\nSuccessfully created project at: {proj_path}")
    print(f"Metadata saved to: {json_file}")

print(f"Transcription backend: {TRANSCRIBE_BACKEND}")
if FORCE_TRANSCRIBE:
    print("Force transcription is enabled: existing Clip_*_transcript.json files will be replaced.")

# ---- VIDEO & AUDIO ANALYSIS ----

for clip_file in clips_path.glob("Clip_*.*"):
    clip_id = clip_file.stem # Get "Clip_1" from "Clip_1.mp4"
    transcript_check = meta_path / f"{clip_id}_transcript.json"
    vision_check = meta_path / f"{clip_id}_vision.json"

    print(f"\n--- Processing {clip_file.name} ---")
    
    # Only run if transcript is missing, unless overwrite is requested.
    if FORCE_TRANSCRIBE or not transcript_check.exists():
        create_word_level_map(clip_file, meta_path)
    else:
        print(f"✅ Audio already done for {clip_id}")

    # Only run if vision is missing
    if not vision_check.exists():
        get_visual_analysis(clip_file, meta_path)
    else:
        print(f"✅ Visuals already done for {clip_id}")


# --- 4. MASTER MANIFEST GENERATION ---
print("\n--- PACKAGING MASTER MANIFEST ---")

def build_master_manifest(proj_root, meta_dir, name):
    # Load base instructions
    with open(meta_dir / f"User_Instructions_{name}.json", "r", encoding="utf-8") as f:
        master_data = json.load(f)
    
    master_data["clips_data"] = []
    
    # Grab all transcript files to iterate through takes
    transcripts = sorted(list(meta_dir.glob("Clip_*_transcript.json")))
    
    for t_file in transcripts:
        clip_id = t_file.name.replace("_transcript.json", "")
        vision_file = meta_dir / f"{clip_id}_vision.json"
        
        clip_entry = {
            "clip_id": clip_id,
            "audio_transcript": {},
            "visual_description": {}
        }
        
        # Load Audio
        with open(t_file, "r", encoding="utf-8") as f:
            clip_entry["audio_transcript"] = json.load(f)
            
        # Load Vision
        if vision_file.exists():
            with open(vision_file, "r", encoding="utf-8") as f:
                clip_entry["visual_description"] = json.load(f)
        
        master_data["clips_data"].append(clip_entry)
        
    # Save the Final Manifest in the root project folder
    manifest_path = proj_root / f"Master_Manifest_{name}.json"
    with open(manifest_path, "w", encoding="utf-8") as f:
        json.dump(master_data, f, ensure_ascii=False, indent=4)
        
    return manifest_path

final_manifest = build_master_manifest(proj_path, meta_path, project_name)
print(f"\n✅ DONE! Everything is ready for the LLM.")
print(f"Master Manifest location: {final_manifest}")





