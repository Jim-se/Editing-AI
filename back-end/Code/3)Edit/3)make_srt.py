import json
from pathlib import Path
import datetime

import os
import sys

# Get project name from arg or env
if len(sys.argv) > 1:
    project_name = sys.argv[1]
elif "PROJECT_NAME" in os.environ:
    project_name = os.environ["PROJECT_NAME"]
else:
    project_name = "James 1"

# --- CONFIG ---
PROJECT_DIR = Path(__file__).parent.parent.parent / "Batch" / project_name
CLIPS_DIR = PROJECT_DIR / "Clips"
FINAL_VIDEOS_DIR = PROJECT_DIR / "Metadata" / "Final Videos"
LEGACY_FINAL_VIDEOS_DIR = CLIPS_DIR / "Final Videos"
EDIT_JSON_PATH = PROJECT_DIR / "Metadata" / "edit.json"
CLASSIFIED_JSON_PATH = PROJECT_DIR / "Metadata" / "classified.json"
OUTPUT_SRT_PATH = PROJECT_DIR / "Metadata" / "subtitles.srt"
TEMPLATE_PATH = PROJECT_DIR / "subtitle_template.json"
VIDEO_TIMESTAMP = os.environ.get("VIDEO_TIMESTAMP")
SUBTITLE_SOURCE_TIMESTAMP = os.environ.get("SUBTITLE_SOURCE_TIMESTAMP")
SUBTITLE_SOURCE_RENDER_JSON = os.environ.get("SUBTITLE_SOURCE_RENDER_JSON")

# Word grouping is handled by PyCaps (LimitByWordsSplitter in 4)add_subs.py).
# This file always outputs one SRT cue per word — PyCaps groups them on screen.
WORDS_PER_SUB = 1  # fixed — do not change here


def format_timestamp(seconds):
    """Converts seconds into SRT format: HH:MM:SS,mmm"""
    td = datetime.timedelta(seconds=float(seconds))

    total_seconds = int(td.total_seconds())
    hours = total_seconds // 3600
    minutes = (total_seconds % 3600) // 60
    secs = total_seconds % 60
    millis = int(td.microseconds / 1000)

    return f"{hours:02d}:{minutes:02d}:{secs:02d},{millis:03d}"


def load_clip_transcript(clip_id: str):
    transcript_path = PROJECT_DIR / "Metadata" / f"{clip_id}_transcript.json"
    if not transcript_path.exists():
        return None

    try:
        with open(transcript_path, "r", encoding="utf-8") as f:
            data = json.load(f)
    except Exception as e:
        print(f"Failed to read transcript for {clip_id}: {e}")
        return None

    if not isinstance(data, list):
        return None

    words = []
    for entry in data:
        if not isinstance(entry, dict):
            continue

        word = str(entry.get("word", "")).strip()
        if not word:
            continue

        try:
            start = float(entry.get("start", 0))
            end = float(entry.get("end", 0))
        except (TypeError, ValueError):
            continue

        if end <= start:
            continue

        words.append({"word": word, "start": start, "end": end})

    return words


def attach_word_timestamps_from_transcripts(segments):
    """
    edit.json's video_sequence can include only {clip_id,start,end} ranges.
    In that case, build word_timestamps by slicing Clip_*_transcript.json.

    Returns number of segments enriched.
    """

    transcript_cache = {}
    enriched = 0

    for seg in segments:
        if not isinstance(seg, dict):
            continue

        existing = seg.get("word_timestamps", [])
        if isinstance(existing, list) and len(existing) > 0:
            continue

        clip_id = seg.get("clip_id") or seg.get("clipId") or seg.get("clip")
        if not clip_id:
            continue

        clip_id = str(clip_id)
        if clip_id not in transcript_cache:
            transcript_cache[clip_id] = load_clip_transcript(clip_id)

        words = transcript_cache.get(clip_id)
        if not words:
            continue

        try:
            seg_start = float(seg.get("start", 0))
            seg_end = float(seg.get("end", 0))
        except (TypeError, ValueError):
            continue

        if seg_end <= seg_start:
            continue

        sliced = [w for w in words if float(w["end"]) > seg_start and float(w["start"]) < seg_end]
        if not sliced:
            continue

        seg["word_timestamps"] = sliced
        enriched += 1

    return enriched


def resolve_versioned_metadata_path(prefix: str):
    if not VIDEO_TIMESTAMP:
        return None

    candidate = PROJECT_DIR / "Metadata" / f"{prefix}_{VIDEO_TIMESTAMP}.json"
    if candidate.exists():
        return candidate

    return None


def resolve_render_json_source():
    if SUBTITLE_SOURCE_RENDER_JSON:
        candidate = Path(SUBTITLE_SOURCE_RENDER_JSON)
        if not candidate.is_absolute():
            metadata_candidate = PROJECT_DIR / "Metadata" / candidate
            final_videos_candidate = FINAL_VIDEOS_DIR / candidate
            legacy_final_videos_candidate = LEGACY_FINAL_VIDEOS_DIR / candidate
            if metadata_candidate.exists():
                candidate = metadata_candidate
            elif final_videos_candidate.exists():
                candidate = final_videos_candidate
            else:
                candidate = legacy_final_videos_candidate
        if candidate.exists():
            return candidate
        print(f"Requested subtitle source JSON not found: {candidate}")
        sys.exit(1)

    if SUBTITLE_SOURCE_TIMESTAMP:
        candidates = [
            FINAL_VIDEOS_DIR / f"final_video_{SUBTITLE_SOURCE_TIMESTAMP}_with_subs.json",
            LEGACY_FINAL_VIDEOS_DIR / f"final_video_{SUBTITLE_SOURCE_TIMESTAMP}_with_subs.json",
            PROJECT_DIR / "Metadata" / f"final_video_{SUBTITLE_SOURCE_TIMESTAMP}_with_subs.json",
        ]
        for candidate in candidates:
            if candidate.exists():
                return candidate
        print(f"Requested subtitle source timestamp not found: {candidate}")
        sys.exit(1)

    return None


def build_srt_entries_from_render_json(render_json_path: Path):
    with open(render_json_path, "r", encoding="utf-8") as f:
        render_data = json.load(f)

    srt_entries = []
    for segment in render_data.get("segments", []):
        for line in segment.get("lines", []):
            for word in line.get("words", []):
                text = str(word.get("text", "")).strip()
                time_data = word.get("time", {})

                if not text:
                    continue

                try:
                    start = float(time_data.get("start", 0))
                    end = float(time_data.get("end", 0))
                except (TypeError, ValueError):
                    continue

                if end <= start:
                    continue

                srt_entries.append({
                    "start": start,
                    "end": end,
                    "text": text,
                })

    return srt_entries


def generate_srt():
    render_json_source = resolve_render_json_source()
    if render_json_source:
        print(f"Reading subtitles from existing render JSON: {render_json_source.name}")
        srt_entries = build_srt_entries_from_render_json(render_json_source)

        if not srt_entries:
            with open(OUTPUT_SRT_PATH, "w", encoding="utf-8") as f:
                f.write("")
            print(f"CRITICAL: No subtitle entries found inside {render_json_source.name}.")
            sys.exit(1)

        with open(OUTPUT_SRT_PATH, "w", encoding="utf-8") as f:
            for i, entry in enumerate(srt_entries, 1):
                f.write(f"{i}\n")
                f.write(f"{format_timestamp(entry['start'])} --> {format_timestamp(entry['end'])}\n")
                f.write(f"{entry['text']}\n\n")

        print(f"SRT file created successfully at: {OUTPUT_SRT_PATH} ({len(srt_entries)} cues)")
        return

    segments = []
    active_edit_json_path = resolve_versioned_metadata_path("edit") or EDIT_JSON_PATH
    active_classified_json_path = resolve_versioned_metadata_path("classified") or CLASSIFIED_JSON_PATH

    # Primary: edit.json video_sequence — matches the actual assembled video exactly
    if active_edit_json_path.exists():
        with open(active_edit_json_path, "r", encoding="utf-8") as f:
            edit_data = json.load(f)
        segments = edit_data.get("video_sequence", [])
        if segments:
            print(f"Reading segments from {active_edit_json_path.name} (video_sequence)")
            enriched = attach_word_timestamps_from_transcripts(segments)
            if enriched > 0:
                print(f"Attached word_timestamps from clip transcripts for {enriched}/{len(segments)} segments.")

    # Fallback: classified.json
    if not segments and active_classified_json_path.exists():
        with open(active_classified_json_path, "r", encoding="utf-8") as f:
            clf_data = json.load(f)
        segments = clf_data.get("phase_2_assembly", {}).get("selected_clips", [])
        if not segments:
            segments = clf_data.get("script", {}).get("structure", [])
        if segments:
            print(f"Reading segments from {active_classified_json_path.name} (fallback)")

    if not segments:
        print("No segments found in edit.json or classified.json.")
        return

    srt_entries = []
    current_edit_time = 0.0

    for seg in segments:
        word_timestamps = seg.get("word_timestamps", [])
        if not word_timestamps:
            continue

        seg_start = float(seg.get("start", 0))
        seg_end = float(seg.get("end", 0))
        seg_duration = seg_end - seg_start

        grouped_words = []
        grouped_start = None
        grouped_end = None

        for word_data in word_timestamps:
            raw_word = word_data.get("word", "")
            word = raw_word.strip()

            if not word:
                continue

            ws = float(word_data.get("start", 0))
            we = float(word_data.get("end", 0))

            # Clamp to segment bounds — prevents drift from words that
            # Whisper placed slightly outside the selected clip window
            rel_ws = max(0.0, ws - seg_start)
            rel_we = min(seg_duration, we - seg_start)

            # Skip words entirely outside this segment
            if rel_we <= 0 or rel_ws >= seg_duration or rel_we <= rel_ws:
                continue

            edit_ws = current_edit_time + rel_ws
            edit_we = current_edit_time + rel_we

            if grouped_start is None:
                grouped_start = edit_ws

            grouped_words.append(word)
            grouped_end = edit_we

            # When we reach the word limit → finalize subtitle
            if len(grouped_words) == WORDS_PER_SUB:
                srt_entries.append({
                    "start": grouped_start,
                    "end": grouped_end,
                    "text": " ".join(grouped_words)
                })
                grouped_words = []
                grouped_start = None
                grouped_end = None

        # Handle leftover words at end of segment
        if grouped_words:
            srt_entries.append({
                "start": grouped_start,
                "end": grouped_end,
                "text": " ".join(grouped_words)
            })

        current_edit_time += seg_duration


    if not srt_entries:
        # Write an empty SRT for debugging but fail fast so we don't crash later in PyCaps.
        with open(OUTPUT_SRT_PATH, "w", encoding="utf-8") as f:
            f.write("")

        print(
            "CRITICAL: No subtitle entries generated. "
            "This usually means missing/empty word timestamps for the selected segments."
        )
        sys.exit(1)

    # Write SRT file
    with open(OUTPUT_SRT_PATH, "w", encoding="utf-8") as f:
        for i, entry in enumerate(srt_entries, 1):
            f.write(f"{i}\n")
            f.write(f"{format_timestamp(entry['start'])} --> {format_timestamp(entry['end'])}\n")
            f.write(f"{entry['text']}\n\n")

    print(f"SRT file created successfully at: {OUTPUT_SRT_PATH} ({len(srt_entries)} cues)")


if __name__ == "__main__":
    generate_srt()
