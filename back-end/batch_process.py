import argparse
import json
import os
import shutil
import subprocess
import sys
from datetime import datetime
from pathlib import Path


TRUTHY_VALUES = {"1", "true", "yes", "on"}


def prompt_yes_no(prompt_text: str) -> bool:
    while True:
        answer = input(prompt_text).strip().lower()
        if answer in {"y", "yes"}:
            return True
        if answer in {"", "n", "no"}:
            return False
        print("Please answer yes or no.")


def prompt_non_empty(prompt_text: str) -> str:
    value = input(prompt_text).strip()
    while not value:
        value = input(prompt_text).strip()
    return value


def get_final_videos_dir(metadata_dir: Path) -> Path:
    return metadata_dir / "Final Videos"


def read_json(path: Path) -> dict:
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def write_json(path: Path, data: dict):
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=4)


def update_step(checklist_path: Path, step_name: str, status: str):
    data = read_json(checklist_path)
    data.setdefault("steps", {})[step_name] = status
    write_json(checklist_path, data)


def build_checklist(project_path: Path, project_name: str) -> dict:
    metadata_dir = project_path / "Metadata"
    final_videos_dir = metadata_dir / "Final Videos"
    legacy_final_videos_dir = project_path / "Clips" / "Final Videos"

    has_transcripts = metadata_dir.exists() and any(metadata_dir.glob("*_transcript.json"))
    has_vision = metadata_dir.exists() and any(metadata_dir.glob("*_vision.json"))
    has_manifest = any(project_path.glob("Master_Manifest_*.json"))
    has_classified = (metadata_dir / "classified.json").exists()
    has_edited = (
        (metadata_dir / "edit.json").exists()
        or any(metadata_dir.glob("final_video*"))
        or (final_videos_dir.exists() and any(final_videos_dir.glob("final_video*")))
        or (legacy_final_videos_dir.exists() and any(legacy_final_videos_dir.glob("final_video*")))
    )

    return {
        "project_name": project_name,
        "steps": {
            "transcribe": "done" if has_transcripts else "pending",
            "video_analyzed": "done" if has_vision else "pending",
            "manifest_built": "done" if has_manifest else "pending",
            "classified": "done" if has_classified else "pending",
            "edited": "done" if has_edited else "pending",
        },
    }


def ensure_checklist(project_path: Path, project_name: str) -> tuple[Path, dict]:
    if not project_path.exists():
        raise FileNotFoundError(f"Project folder does not exist yet: {project_path}")

    checklist_path = project_path / "checklist.json"
    checklist = build_checklist(project_path, project_name)
    write_json(checklist_path, checklist)
    return checklist_path, checklist


def reset_from_classification(checklist_path: Path):
    checklist = read_json(checklist_path)
    checklist.setdefault("steps", {})
    checklist["steps"]["classified"] = "pending"
    checklist["steps"]["edited"] = "pending"
    write_json(checklist_path, checklist)
    return checklist


def run_step(
    script_path: Path,
    project_name: str,
    project_path: Path,
    run_timestamp: str | None = None,
    cwd: Path | None = None,
    extra_env: dict | None = None,
) -> bool:
    print(f"\n>>> Running: {script_path.name} for {project_name}")
    env = os.environ.copy()
    env["PROJECT_NAME"] = project_name
    env["PROJECT_DIR"] = str(project_path)
    env["PROJECT_METADATA_DIR"] = str(project_path / "Metadata")
    env["PROJECT_CLIPS_DIR"] = str(project_path / "Clips")
    if run_timestamp:
        env["VIDEO_TIMESTAMP"] = run_timestamp
    if extra_env:
        env.update(extra_env)

    result = subprocess.run(
        [sys.executable, str(script_path), project_name],
        env=env,
        cwd=str(cwd) if cwd else None,
    )
    return result.returncode == 0


def cleanup_metadata_dir(metadata_dir: Path):
    if not metadata_dir.exists():
        return []

    actions = []
    final_videos_dir = get_final_videos_dir(metadata_dir)
    final_videos_dir.mkdir(parents=True, exist_ok=True)

    legacy_final_videos_dir = metadata_dir.parent / "Clips" / "Final Videos"
    move_patterns = [
        "final_video*.mp4",
        "final_video*.json",
    ]

    for source_dir in [legacy_final_videos_dir, metadata_dir]:
        if not source_dir.exists():
            continue

        for pattern in move_patterns:
            for path in source_dir.glob(pattern):
                if not path.is_file() or path.parent == final_videos_dir:
                    continue

                destination = final_videos_dir / path.name
                try:
                    if destination.exists():
                        destination.unlink()
                    try:
                        path.replace(destination)
                    except Exception:
                        shutil.copy2(path, destination)
                        try:
                            path.unlink()
                        except Exception as exc:
                            print(f"Warning: copied {path.name} into Final Videos but could not remove the original yet: {exc}")
                    actions.append(f"moved:{path.name}")
                except Exception as exc:
                    print(f"Warning: could not move {path} to {destination}: {exc}")

    try:
        if legacy_final_videos_dir.exists() and not any(legacy_final_videos_dir.iterdir()):
            legacy_final_videos_dir.rmdir()
            actions.append("removed:Clips/Final Videos")
    except Exception as exc:
        print(f"Warning: could not remove {legacy_final_videos_dir}: {exc}")

    cleanup_patterns = [
        "classified_*.json",
        "edit_*.json",
        "refined_*.json",
        "generated_template*.css",
        "generated_template*.json",
        "render_*.log",
        "frame*.png",
    ]
    keep_names = {
        "classified.json",
        "edit.json",
        "subtitles.srt",
    }

    seen = set()
    for pattern in cleanup_patterns:
        for path in metadata_dir.glob(pattern):
            if path.name in keep_names or path in seen or not path.is_file():
                continue
            try:
                path.unlink()
                actions.append(f"removed:{path.name}")
                seen.add(path)
            except Exception as exc:
                print(f"Warning: could not remove {path.name}: {exc}")

    return sorted(actions)


def normalize_and_save_subtitle_template(project_path: Path, custom_style: dict):
    template = {
        "font": custom_style.get("font", custom_style.get("fontFamily", "Inter")),
        "font_size": custom_style.get("font_size", custom_style.get("fontSize", 42)),
        "word_limit": custom_style.get("word_limit", custom_style.get("wordLimit", custom_style.get("wordsPerLine", 3))),
        "width_limit": custom_style.get("width_limit", custom_style.get("widthLimit", 0.85)),
        "y_position": custom_style.get("y_position", custom_style.get("yPosition", 0.85)),
        "lines": custom_style.get("lines", 2),
        "stroke": custom_style.get("stroke", "none"),
        "shadow": custom_style.get("shadow", "none"),
        "glow": custom_style.get("glow", "none"),
        "text_color": custom_style.get("text_color", "#FFFFFF"),
        "start_animation": custom_style.get("start_animation", custom_style.get("inAnimation", custom_style.get("startAnimation", "pop_in"))),
        "end_animation": custom_style.get("end_animation", custom_style.get("outAnimation", custom_style.get("endAnimation", "none"))),
    }
    template["active_word_color"] = custom_style.get("active_word_color", template["text_color"])

    if template["width_limit"] > 1:
        template["width_limit"] = 0.85

    try:
        template["y_position"] = float(template["y_position"])
    except (TypeError, ValueError):
        template["y_position"] = 0.85

    if template["y_position"] > 1:
        template["y_position"] = template["y_position"] / 100 if template["y_position"] <= 100 else 0.85
    template["y_position"] = min(0.95, max(0.35, template["y_position"]))

    anim_fix = {"pop": "pop_in", "fade-in": "fade_in", "fade-out": "fade_out", "fade": "fade_in"}
    template["start_animation"] = anim_fix.get(template["start_animation"], template["start_animation"])
    template["end_animation"] = anim_fix.get(template["end_animation"], template["end_animation"])

    write_json(project_path / "subtitle_template.json", template)


def load_pipeline_config(project_path: Path) -> dict:
    enabled_steps = {
        "transcribe": True,
        "classify": True,
        "autoEdit": True,
        "addSubtitles": True,
    }

    config_path = project_path / "pipeline_config.json"
    if not config_path.exists():
        return enabled_steps

    try:
        config = read_json(config_path)
        tasks = config.get("tasks") or []
        if not tasks:
            return enabled_steps

        task_settings = tasks[0].get("settings", {})
        enabled_steps = task_settings.get("pipelineSteps", enabled_steps)

        subtitles = task_settings.get("subtitles") or {}
        custom_style = subtitles.get("customStyle")
        if custom_style:
            normalize_and_save_subtitle_template(project_path, custom_style)
    except Exception as exc:
        print(f"Error reading pipeline config or normalizing template: {exc}")

    return enabled_steps


def parse_args():
    parser = argparse.ArgumentParser(description="Run the full AI Editor batch pipeline.")
    parser.add_argument("project_name", nargs="?", help="Project name. If omitted, the script will prompt for it.")
    parser.add_argument("--force", action="store_true", help="Reset classification/editing steps and rerun them.")
    parser.add_argument("--drill", action="store_true", help="Use back-end/Code/mock_videos when master imports clips.")
    return parser.parse_args()


def resolve_project_context(args) -> tuple[str, bool]:
    env_project_name = os.environ.get("PROJECT_NAME", "").strip()
    env_drill_mode = os.environ.get("DRILL_MODE", "").strip().lower() in TRUTHY_VALUES

    if args.project_name:
        project_name = args.project_name.strip()
    elif env_project_name:
        project_name = env_project_name
    else:
        drill_mode = args.drill or prompt_yes_no("Are you running a drill? (yes/no): ")
        project_name = prompt_non_empty("What's your project's name?: ")
        return project_name, drill_mode

    return project_name, args.drill or env_drill_mode


def main():
    args = parse_args()
    project_name, drill_mode = resolve_project_context(args)

    backend_dir = Path(__file__).resolve().parent
    project_path = backend_dir / "Batch" / project_name
    run_timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")

    enabled_steps = load_pipeline_config(project_path)
    print(f"Pipeline Configuration: {json.dumps(enabled_steps, indent=2)}")

    checklist_path = None
    checklist = {"steps": {}}
    steps = checklist["steps"]

    if project_path.exists():
        checklist_path, checklist = ensure_checklist(project_path, project_name)
        steps = checklist["steps"]

        if args.force:
            print("Force mode enabled. Resetting from classification onwards...")
            checklist = reset_from_classification(checklist_path)
            steps = checklist["steps"]
        elif steps and all(status == "done" for status in steps.values()):
            print("Checklist is full. Resetting from classification onwards...")
            checklist = reset_from_classification(checklist_path)
            steps = checklist["steps"]

    # --- STEP 1: TRANSCRIBE & VISION (master.py) ---
    if enabled_steps.get("transcribe"):
        transcribe_needed = (
            not project_path.exists()
            or steps.get("transcribe") != "done"
            or steps.get("video_analyzed") != "done"
            or steps.get("manifest_built") != "done"
        )

        if transcribe_needed:
            master_script = backend_dir / "Code" / "1)Trandcribe" / "master.py"
            master_env = {"DRILL_MODE": "1" if drill_mode else "0"}
            if not run_step(master_script, project_name, project_path, run_timestamp, cwd=master_script.parent, extra_env=master_env):
                print("Master script failed.")
                return 1

            if not project_path.exists():
                print(f"Expected project folder was not created: {project_path}")
                return 1

            checklist_path, checklist = ensure_checklist(project_path, project_name)
            steps = checklist["steps"]
        else:
            print("Skipping step: Transcribe (already done)")
    else:
        print("Skipping step: Transcribe")
        if not project_path.exists():
            print(f"Project folder does not exist, so later steps cannot run: {project_path}")
            return 1

    if checklist_path is None:
        checklist_path, checklist = ensure_checklist(project_path, project_name)
        steps = checklist["steps"]

    # --- STEP 2: CLASSIFY & ENRICH ---
    if enabled_steps.get("classify"):
        if steps.get("classified") != "done":
            classify_script = backend_dir / "Code" / "2)Classify" / "classify.py"
            enrich_script = backend_dir / "Code" / "2)Classify" / "enrich_metadata.py"

            if not run_step(classify_script, project_name, project_path, run_timestamp, cwd=classify_script.parent):
                print("Classification failed.")
                return 1

            if not run_step(enrich_script, project_name, project_path, run_timestamp, cwd=enrich_script.parent):
                print("Enrichment failed.")
                return 1

            update_step(checklist_path, "classified", "done")
            steps["classified"] = "done"
        else:
            print("Skipping step: Classify (already done)")
    else:
        print("Skipping step: Classify")

    # --- STEP 3: EDIT & SUBTITLES ---
    if enabled_steps.get("autoEdit") or enabled_steps.get("addSubtitles"):
        edit_dir = backend_dir / "Code" / "3)Edit"
        scripts_to_run = []

        if enabled_steps.get("autoEdit"):
            scripts_to_run.extend([
                edit_dir / "1)edit_call.py",
                edit_dir / "2)edit.py",
            ])

        if enabled_steps.get("addSubtitles"):
            scripts_to_run.extend([
                edit_dir / "3)make_srt.py",
                edit_dir / "4)add_subs.py",
            ])

        for script in scripts_to_run:
            if not run_step(script, project_name, project_path, run_timestamp, cwd=edit_dir):
                print(f"Script failed: {script.name}")
                return 1

        update_step(checklist_path, "edited", "done")
        steps["edited"] = "done"
    else:
        print("Skipping step: Edit & Subtitles")

    metadata_actions = cleanup_metadata_dir(project_path / "Metadata")
    if metadata_actions:
        print(f"Organized metadata with {len(metadata_actions)} cleanup action(s).")

    print(f"\nSUCCESS: All steps for {project_name} are completed.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
