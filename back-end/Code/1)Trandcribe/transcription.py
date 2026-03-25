import whisper
import json
import os
from pathlib import Path
import warnings
warnings.filterwarnings("ignore", message="FP16 is not supported on CPU")

# Fix for your local FFmpeg
current_dir = os.path.dirname(os.path.abspath(__file__))
os.environ["PATH"] += os.pathsep + current_dir



# model = whisper.load_model("base")
model = None

def create_word_level_map(video_path, metadata_dir):
    # video_path is a Path object from master.py
    # metadata_dir is a Path object from master.py

    global model
    if model is None:
        print("\n[SYSTEM] Loading Whisper Model...")
        model = whisper.load_model("large")

    print(f"--- Transcribing: {video_path.name} ---")
    
    # 1. Transcribe
    result = model.transcribe(
        str(video_path),
        language="el",
        task="transcribe",
        word_timestamps=True,
        no_speech_threshold=0.6,
        fp16=False
)
    edit_map = []

    for segment in result['segments']:
        if 'words' in segment:
            for word_data in segment['words']:
                edit_map.append({
                    "word": word_data['word'].strip(),
                    "start": round(word_data['start'], 2),
                    "end": round(word_data['end'], 2),
                    "probability": round(word_data.get('probability', 0), 2)
                })

    # 2. Define the new save path: Metadata/Take_1_transcript.json
    output_filename = f"{video_path.stem}_transcript.json"
    output_path = Path(metadata_dir) / output_filename
    
    # 3. Save
    with open(output_path, "w", encoding="utf-8") as f:
        json.dump(edit_map, f, ensure_ascii=False, indent=4)
    
    print(f"✅ Word-level map saved to: {output_path}")

if __name__ == "__main__":
    # This still allows you to run it alone for testing
    test_video = Path("Y:\Projects\AI Editor\Workbench\Batch\James 1\Clips\Clip_1.mov")
    test_meta = Path(".")
    create_word_level_map(test_video, test_meta)