from flask import Flask, request, jsonify
from flask_cors import CORS
import os
import subprocess
import threading
from pathlib import Path
import json

app = Flask(__name__)
CORS(app)

# --- CONFIG ---
BACKEND_DIR = Path(__file__).parent
BATCH_DIR = BACKEND_DIR / "Batch"
CODE_DIR = BACKEND_DIR / "Code"

# Status tracking (simplistic in-memory for now, but we'll also use files)
active_processes = {}

from flask import send_from_directory

SUBTITLE_TEMPLATES_PATH = CODE_DIR / "3)Edit" / "Subtitles" / "custom_templates.json"


def get_final_videos_dir(project_name: str) -> Path:
    return BATCH_DIR / project_name / "Metadata" / "Final Videos"


def get_legacy_final_videos_dir(project_name: str) -> Path:
    return BATCH_DIR / project_name / "Clips" / "Final Videos"


@app.route('/subtitle-templates', methods=['GET'])
def get_subtitle_templates():
    if SUBTITLE_TEMPLATES_PATH.exists():
        with open(SUBTITLE_TEMPLATES_PATH, "r", encoding="utf-8") as f:
            templates = json.load(f)
    else:
        templates = []
    return jsonify(templates)


@app.route('/subtitle-templates', methods=['POST'])
def save_subtitle_templates():
    templates = request.json
    if not isinstance(templates, list):
        return jsonify({"error": "Expected a list of templates"}), 400
    SUBTITLE_TEMPLATES_PATH.parent.mkdir(parents=True, exist_ok=True)
    with open(SUBTITLE_TEMPLATES_PATH, "w", encoding="utf-8") as f:
        json.dump(templates, f, indent=2, ensure_ascii=False)
    return jsonify({"message": "Templates saved", "count": len(templates)})


@app.route('/video/<project_name>')
def get_video(project_name):
    metadata_dir = BATCH_DIR / project_name / "Metadata"
    final_videos_dir = get_final_videos_dir(project_name)
    legacy_final_videos_dir = get_legacy_final_videos_dir(project_name)
    if not metadata_dir.exists():
        return jsonify({"error": "Metadata folder not found"}), 404

    subbed_candidates = []
    if final_videos_dir.exists():
        subbed_candidates.extend(final_videos_dir.glob("final_video_*_with_subs.mp4"))
    if legacy_final_videos_dir.exists():
        subbed_candidates.extend(legacy_final_videos_dir.glob("final_video_*_with_subs.mp4"))
    stable_subbed = metadata_dir / "final_video_with_subs.mp4"
    if stable_subbed.exists():
        subbed_candidates.append(stable_subbed)
    subbed_candidates.extend(metadata_dir.glob("final_video_*_with_subs.mp4"))

    if subbed_candidates:
        latest_video = max(subbed_candidates, key=lambda path: path.stat().st_mtime)
        return send_from_directory(latest_video.parent, latest_video.name)

    base_candidates = []
    if final_videos_dir.exists():
        base_candidates.extend(
            path for path in final_videos_dir.glob("final_video_*.mp4")
            if "_with_subs" not in path.name
        )
    if legacy_final_videos_dir.exists():
        base_candidates.extend(
            path for path in legacy_final_videos_dir.glob("final_video_*.mp4")
            if "_with_subs" not in path.name
        )
    stable_base = metadata_dir / "final_video.mp4"
    if stable_base.exists():
        base_candidates.append(stable_base)
    base_candidates.extend(
        path for path in metadata_dir.glob("final_video_*.mp4")
        if "_with_subs" not in path.name
    )

    if base_candidates:
        latest_video = max(base_candidates, key=lambda path: path.stat().st_mtime)
        return send_from_directory(latest_video.parent, latest_video.name)
    else:
        return jsonify({"error": "No final video found for this project"}), 404

@app.route('/launch-batch', methods=['POST'])
def launch_batch():
    data = request.json
    project_name = data.get('project_name')
    force = data.get('force', False)
    
    if not project_name:
        return jsonify({"error": "No project name provided"}), 400
    
    project_path = BATCH_DIR / project_name
    if not project_path.exists():
        return jsonify({"error": f"Project folder {project_name} not found in Batch directory"}), 404

    existing_thread = active_processes.get(project_name)
    if existing_thread and existing_thread.is_alive():
        return jsonify({"error": f"Batch processing is already running for {project_name}"}), 409

    if force:
        checklist_path = project_path / "checklist.json"
        if checklist_path.exists():
            with open(checklist_path, "r", encoding="utf-8") as f:
                checklist = json.load(f)
            checklist["steps"]["classified"] = "pending"
            checklist["steps"]["edited"] = "pending"
            with open(checklist_path, "w", encoding="utf-8") as f:
                json.dump(checklist, f, indent=4)

    # Run the batch processor in a separate thread
    # We pass the tasks data so it can be used for orchestration
    tasks = data.get('tasks', [])
    thread = threading.Thread(target=run_batch_processing, args=(project_name, tasks), daemon=True)
    active_processes[project_name] = thread
    thread.start()
    
    return jsonify({"message": f"Batch processing started for {project_name}"}), 202

@app.route('/project-status/<project_name>', methods=['GET'])
def get_status(project_name):
    checklist_path = BATCH_DIR / project_name / "checklist.json"
    if not checklist_path.exists():
        # Try to initialize it if the project exists
        project_path = BATCH_DIR / project_name
        if project_path.exists():
            initialize_checklist(project_name)
        else:
            return jsonify({"error": "Project not found"}), 404
            
    with open(checklist_path, "r", encoding="utf-8") as f:
        status = json.load(f)
    
    return jsonify(status)

def initialize_checklist(project_name):
    project_path = BATCH_DIR / project_name
    checklist_path = project_path / "checklist.json"
    
    # Check current file state to see what's already done
    metadata_dir = project_path / "Metadata"
    final_videos_dir = metadata_dir / "Final Videos"
    legacy_final_videos_dir = project_path / "Clips" / "Final Videos"
    
    has_transcripts = any(metadata_dir.glob("*_transcript.json"))
    has_vision = any(metadata_dir.glob("*_vision.json"))
    has_manifest = any(project_path.glob("Master_Manifest_*.json"))
    has_classified = (metadata_dir / "classified.json").exists()
    
    # For edited, check for any final_video file or the edit.json
    has_edited = (
        (metadata_dir / "edit.json").exists()
        or any(metadata_dir.glob("final_video*"))
        or (final_videos_dir.exists() and any(final_videos_dir.glob("final_video*")))
        or (legacy_final_videos_dir.exists() and any(legacy_final_videos_dir.glob("final_video*")))
    )
    
    checklist = {
        "project_name": project_name,
        "steps": {
            "transcribe": "done" if has_transcripts else "pending",
            "video_analyzed": "done" if has_vision else "pending",
            "manifest_built": "done" if has_manifest else "pending",
            "classified": "done" if has_classified else "pending",
            "edited": "done" if has_edited else "pending"
        }
    }
    
    with open(checklist_path, "w", encoding="utf-8") as f:
        json.dump(checklist, f, indent=4)
    return checklist

def run_batch_processing(project_name, tasks=None):
    # This will call our orchestrator
    orchestrator_path = BACKEND_DIR / "batch_process.py"
    
    # Save step configuration if provided
    if tasks:
        config_path = BATCH_DIR / project_name / "pipeline_config.json"
        try:
            with open(config_path, "w", encoding="utf-8") as f:
                json.dump({"tasks": tasks}, f, indent=4)
        except Exception as e:
            print(f"Error saving pipeline config: {e}")

    try:
        subprocess.run(["python", str(orchestrator_path), project_name], check=True)
    except Exception as e:
        print(f"Error running batch processor for {project_name}: {e}")
    finally:
        active_processes.pop(project_name, None)

if __name__ == '__main__':
    app.run(port=5000, debug=True)
