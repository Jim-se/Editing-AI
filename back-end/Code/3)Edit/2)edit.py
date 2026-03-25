import json
import subprocess
import os
from datetime import datetime
from pathlib import Path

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
# Assuming these tools are in back-end/Code/1)Trandcribe/
CODE_DIR = Path(__file__).parent.parent
FFMPEG_PATH = str(CODE_DIR / "1)Trandcribe" / "ffmpeg.exe")
FFPROBE_PATH = str(CODE_DIR / "1)Trandcribe" / "ffprobe.exe")

PROJECT_DIR = CODE_DIR.parent / "Batch" / project_name
METADATA_DIR = PROJECT_DIR / "Metadata"
CLIPS_DIR = PROJECT_DIR / "Clips"
FINAL_VIDEOS_DIR = METADATA_DIR / "Final Videos"

VIDEO_TIMESTAMP = os.environ.get("VIDEO_TIMESTAMP") or datetime.now().strftime("%Y%m%d_%H%M%S")
OUTPUT_FILE = FINAL_VIDEOS_DIR / f"final_video_{VIDEO_TIMESTAMP}.mp4"
EDIT_JSON_PATH = METADATA_DIR / "edit.json"

# TARGET RESOLUTION (1080p Horizontal - adjust as needed)
TARGET_W = 1920
TARGET_H = 1080
TARGET_FPS = 30

def get_file_path(clip_id):
    """Try to find the file path for a given clip_id (MOV, MP4, MP3, etc.)."""
    # Try James 1/Clips first
    for ext in ["MOV", "mp4", "MP4", "mov", "mp3", "WAV", "wav"]:
        p = CLIPS_DIR / f"{clip_id}.{ext}"
        if p.exists():
            return p
    # Try Metadata dir
    for ext in ["MOV", "mp4", "MP4", "mov", "mp3", "WAV", "wav"]:
        p = METADATA_DIR / f"{clip_id}.{ext}"
        if p.exists():
            return p
    # Try as literal path
    p = Path(clip_id)
    if p.exists():
        return p
    return None

def run_command(command, description=""):
    print(f"--- Running {description} ---")
    print(" ".join(command))
    result = subprocess.run(command, capture_output=True, text=True)
    if result.returncode != 0:
        print(f"Error: {result.stderr}")
        return False
    print("Success")
    return True

def build_video():
    OUTPUT_FILE.parent.mkdir(parents=True, exist_ok=True)

    if not EDIT_JSON_PATH.exists():
        print(f"Error: {EDIT_JSON_PATH} not found.")
        return

    with open(EDIT_JSON_PATH, "r", encoding="utf-8") as f:
        content = f.read().strip()
    
    # Handle possible markdown wrapping
    if content.startswith("```json"):
        content = content[7:]
    if content.startswith("```"):
        content = content[3:]
    if content.endswith("```"):
        content = content[:-3]
    content = content.strip()

    try:
        data = json.loads(content)
    except json.JSONDecodeError as e:
        print(f"Error parsing {EDIT_JSON_PATH}: {e}")
        return

    video_sequence = data.get("video_sequence", [])
    audio_overlays = data.get("audio_overlays", [])
    
    # 1. IDENTIFY UNIQUE FILES AND ASSIGN INDICES
    unique_files = []
    file_to_idx = {}

    def get_idx(file_path):
        if not file_path: return -1
        path_str = str(file_path.absolute())
        if path_str not in file_to_idx:
            file_to_idx[path_str] = len(unique_files)
            unique_files.append(path_str)
        return file_to_idx[path_str]

    # Pre-scan video segments
    for seg in video_sequence:
        path = get_file_path(seg.get("clip_id"))
        get_idx(path)
    
    # Pre-scan audio overlays
    for overlay in audio_overlays:
        path = get_file_path(overlay.get("sfx_id"))
        get_idx(path)

    if not video_sequence:
        print("Empty video sequence.")
        return

    # 2. CONSTRUCT FILTER COMPLEX
    filter_chunks = []
    
    # Trim and Format each segment
    segment_outputs = []
    for i, seg in enumerate(video_sequence):
        clip_id = seg.get("clip_id")
        start = seg.get("start", 0)
        end = seg.get("end", 0)
        path = get_file_path(clip_id)
        
        if not path:
            print(f"Warning: Clip {clip_id} not found. Skipping segment.")
            continue
            
        input_idx = get_idx(path)
        
        # Output labels for this segment
        seg_v = f"v_seg{i}"
        seg_a = f"a_seg{i}"
        
        # Video: trim, setpts, scale/pad, fps
        v_filter = f"[{input_idx}:v]trim={start}:{end},setpts=PTS-STARTPTS,"
        v_filter += f"scale={TARGET_W}:{TARGET_H}:force_original_aspect_ratio=decrease,pad={TARGET_W}:{TARGET_H}:(ow-iw)/2:(oh-ih)/2,format=yuv420p,fps={TARGET_FPS}[{seg_v}]"
        
        # Audio: atrim, asetpts
        a_filter = f"[{input_idx}:a]atrim={start}:{end},asetpts=PTS-STARTPTS[{seg_a}]"
        
        # Handle SUBTITLES (if present)
        sub_text = seg.get("subtitles")
        if sub_text:
            # Add drawtext to v_filter before the final label
            # Replacing [{seg_v}] in v_filter
            v_filter = v_filter.replace(f"[{seg_v}]", f",drawtext=text='{sub_text}':fontcolor=white:fontsize=48:x=(w-text_w)/2:y=h-100:shadowcolor=black:shadowx=2:shadowy=2[{seg_v}]")

        filter_chunks.append(v_filter)
        filter_chunks.append(a_filter)
        segment_outputs.append((seg_v, seg_a))

    # CONCATENATE SEGMENTS
    concat_in_v = "".join([f"[{v}]" for v, a in segment_outputs])
    concat_in_a = "".join([f"[{a}]" for v, a in segment_outputs])
    num_segs = len(segment_outputs)
    
    filter_chunks.append(f"{concat_in_v}concat=n={num_segs}:v=1:a=0[basev]")
    filter_chunks.append(f"{concat_in_a}concat=n={num_segs}:v=0:a=1[basea]")
    
    # HANDLE TRANSITIONS (Placeholder logic)
    # If the user wants transitions, we would use xfade here between segments.
    # Currently, they are just concatenated.
    
    # AUDIO OVERLAYS
    current_audio_label = "basea"
    for i, overlay in enumerate(audio_overlays):
        sfx_path = get_file_path(overlay.get("sfx_id"))
        if not sfx_path:
            print(f"Warning: SFX {overlay.get('sfx_id')} not found.")
            continue
            
        input_idx = get_idx(sfx_path)
        play_at = overlay.get("play_at", 0) * 1000 # convert to ms for adelay
        m_start = overlay.get("music_start", 0)
        dur = overlay.get("duration")
        vol = overlay.get("volume", 1.0)
        
        # Prepare overlay audio
        over_a = f"over_a{i}"
        mix_a = f"mix_a{i}"
        
        # Trim, Delay, Volume
        a_filt = f"[{input_idx}:a]atrim={m_start}"
        if dur: a_filt += f":end={m_start+dur}"
        a_filt += f",asetpts=PTS-STARTPTS,adelay={play_at}|{play_at},volume={vol}[{over_a}]"
        filter_chunks.append(a_filt)
        
        # Mix into current
        filter_chunks.append(f"[{current_audio_label}][{over_a}]amix=inputs=2:duration=first:dropout_transition=0:weights=1.0 1.0[{mix_a}]")
        current_audio_label = mix_a

    # 3. BUILD FFMPEG COMMAND
    ffmpeg_cmd = [FFMPEG_PATH, "-y"]
    
    # Add inputs
    for f_path in unique_files:
        ffmpeg_cmd.extend(["-i", f_path])
        
    ffmpeg_cmd.extend([
        "-filter_complex", "; ".join(filter_chunks),
        "-map", "[basev]",
        "-map", f"[{current_audio_label}]",
        "-c:v", "libx264",
        "-crf", "18",
        "-preset", "veryfast",
        "-c:a", "aac",
        "-b:a", "192k",
        str(OUTPUT_FILE)
    ])
    
    run_command(ffmpeg_cmd, "building final video")

if __name__ == "__main__":
    build_video()
