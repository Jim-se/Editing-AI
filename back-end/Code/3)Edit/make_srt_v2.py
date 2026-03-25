import json
import os
import sys
from pathlib import Path
import datetime

# --- CONFIG ---
DEBUG_SRT_WORDS_PER_SUB = None  # None = no forced grouping; use only for debug export # Adjust how many words per subtitle line

def format_timestamp(seconds):
    """Converts seconds into SRT format: HH:MM:SS,mmm"""
    if seconds is None:
        return "00:00:00,000"
    td = datetime.timedelta(seconds=float(seconds))
    total_seconds = int(td.total_seconds())
    hours = total_seconds // 3600
    minutes = (total_seconds % 3600) // 60
    secs = total_seconds % 60
    millis = int(td.microseconds / 1000)
    return f"{hours:02d}:{minutes:02d}:{secs:02d},{millis:03d}"

def process_enrichment_and_srt(project_name):
    # Determine base directory (back-end)
    base_dir = Path(__file__).parent.parent.parent
    project_dir = base_dir / "Batch" / project_name
    metadata_dir = project_dir / "Metadata"
    
    # PRIORITIZE edit.json as it's what build_video() uses
    edit_json_path = metadata_dir / "edit.json"
    classified_json_path = metadata_dir / "classified.json"
    
    json_path = None
    if edit_json_path.exists():
        json_path = edit_json_path
    elif classified_json_path.exists():
        json_path = classified_json_path
    
    if not json_path:
        print(f"Error: Neither edit.json nor classified.json found in {metadata_dir}.")
        return

    output_srt_path = metadata_dir / "subtitles.srt"

    # --- STEP 1: FIND AND LOAD MASTER MANIFEST ---
    manifest_files = list(project_dir.glob("Master_Manifest_*.json"))
    if not manifest_files:
        manifest_files = list(metadata_dir.glob("Master_Manifest_*.json"))
    
    if not manifest_files:
        print(f"Error: Master Manifest not found in {project_dir}")
        return
    
    manifest_path = manifest_files[0]
    print(f"Loading Master Manifest: {manifest_path.name}...")
    with open(manifest_path, "r", encoding="utf-8") as f:
        manifest = json.load(f)
    
    clips_lookup = {c["clip_id"]: c for c in manifest.get("clips_data", [])}

    # --- STEP 2: LOAD SOURCE JSON ---
    print(f"Loading {json_path.name}...")
    with open(json_path, "r", encoding="utf-8") as f:
        try:
            content = f.read().strip()
            # Handle potential markdown wrapping
            if content.startswith("```json"): content = content[7:]
            if content.startswith("```"): content = content[3:]
            if content.endswith("```"): content = content[:-3]
            data = json.loads(content.strip())
        except json.JSONDecodeError:
            print(f"Error: Could not parse {json_path} as JSON.")
            return

    # Find the array of segments/clips
    segments = None
    possible_paths = [
        ("video_sequence",),
        ("phase_2_assembly", "selected_clips"),
        ("script", "structure"),
        ("selected_clips",),
        ("segments",)
    ]
    
    for path in possible_paths:
        target = data
        valid = True
        for key in path:
            if isinstance(target, dict) and key in target:
                target = target[key]
            else:
                valid = False
                break
        if valid and isinstance(target, list):
            segments = target
            print(f"Found segments at path: {' -> '.join(path)}")
            break
    
    if segments is None:
        if isinstance(data, list):
            segments = data
        elif isinstance(data, dict):
            for key, value in data.items():
                if isinstance(value, list) and len(value) > 0 and isinstance(value[0], dict):
                    if "clip_id" in value[0] or "selected_clip" in value[0]:
                        segments = value
                        print(f"Found segments in key: {key}")
                        break

    if segments is None:
        print(f"Error: Could not find any array of clips/segments in {json_path.name}")
        return

    print(f"Processing {len(segments)} segments...")

    # Step 3: Enrich with word-level timestamps from Manifest
    # Buffer to catch words that are almost in range
    buffer_start = 0.1
    buffer_end = 0.1 
    
    for i, seg in enumerate(segments):
        clip_id = seg.get("clip_id") or seg.get("selected_clip")
        start = seg.get("start")
        end = seg.get("end")
        
        if clip_id is None or start is None or end is None:
            print(f"Skipping segment {i}: missing clip_id, start, or end")
            continue
            
        clip_data = clips_lookup.get(clip_id)
        if not clip_data:
            print(f"  Warning: Clip {clip_id} not found in manifest.")
            continue
            
        words = clip_data.get("audio_transcript", [])
        
        # Inclusive filter: any word that overlaps with segment time significantly
        relevant_words = []
        for w in words:
            w_start = float(w["start"])
            w_end = float(w["end"])
            
            # Use overlap logic
            # Word ends after segment start (minus buffer) AND starts before segment end (plus buffer)
            if w_end > (start - buffer_start) and w_start < (end + buffer_end):
                relevant_words.append(w)
        
        seg["word_timestamps"] = relevant_words
        print(f"  [{clip_id}] {start}s -> {end}s: Added {len(relevant_words)} words")

    # Save the updated JSON back to its source
    with open(json_path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)
    print(f"Updated JSON saved back to {json_path.name}")

        # Step 4: Optional debug SRT export only
    srt_entries = []
    current_edit_time = 0.0

    for seg in segments:
        word_timestamps = seg.get("word_timestamps", [])
        seg_start = float(seg.get("start", 0))
        seg_end = float(seg.get("end", 0))
        seg_duration = seg_end - seg_start

        if not word_timestamps:
            current_edit_time += seg_duration
            continue

        current_group_words = []
        current_group_start = None
        current_group_end = None

        for word_data in word_timestamps:
            word = word_data.get("word", "").strip()
            if not word:
                continue

            ws = float(word_data.get("start", 0))
            we = float(word_data.get("end", 0))

            rel_ws = max(0, ws - seg_start)
            rel_we = min(seg_duration, we - seg_start)

            if rel_we <= 0 or rel_ws >= seg_duration or rel_we <= rel_ws:
                continue

            edit_ws = current_edit_time + rel_ws
            edit_we = current_edit_time + rel_we

            # No forced grouping: one subtitle entry per word unless debug grouping is enabled
            if DEBUG_SRT_WORDS_PER_SUB is None:
                srt_entries.append({
                    "start": edit_ws,
                    "end": edit_we,
                    "text": word
                })
                continue

            # Debug grouping mode only
            if current_group_start is None:
                current_group_start = edit_ws

            current_group_words.append(word)
            current_group_end = edit_we

            if len(current_group_words) >= DEBUG_SRT_WORDS_PER_SUB:
                srt_entries.append({
                    "start": current_group_start,
                    "end": current_group_end,
                    "text": " ".join(current_group_words)
                })
                current_group_words = []
                current_group_start = None
                current_group_end = None

        if DEBUG_SRT_WORDS_PER_SUB is not None and current_group_words:
            srt_entries.append({
                "start": current_group_start,
                "end": current_group_end,
                "text": " ".join(current_group_words)
            })

        current_edit_time += seg_duration

    with open(output_srt_path, "w", encoding="utf-8") as f:
        for i, entry in enumerate(srt_entries, 1):
            f.write(f"{i}\n")
            f.write(f"{format_timestamp(entry['start'])} --> {format_timestamp(entry['end'])}\n")
            f.write(f"{entry['text']}\n\n")

    print(f"Debug SRT file created at: {output_srt_path}")

if __name__ == "__main__":
    p_name = sys.argv[1] if len(sys.argv) > 1 else os.environ.get("PROJECT_NAME", "James 1")
    process_enrichment_and_srt(p_name)
