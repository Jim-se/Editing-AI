import json
import os
import subprocess
import torch
import wave
import numpy as np
from pathlib import Path

# We only need this to find the ffmpeg binary
try:
    import imageio_ffmpeg
    HAS_IMAGEIO_FFMPEG = True
except ImportError:
    HAS_IMAGEIO_FFMPEG = False

# ==========================================
#  SETTINGS
# ==========================================

# Using the requested files (absolute paths for robustness)
INPUT_JSON_FILENAME = r"y:\Projects\AI Editor\Workbench\Batch\Jim\Metadata\classified.json"
VIDEO_FOLDER_PATH = r"y:\Projects\AI Editor\Workbench\Batch\Jim\Clips" 

# --- NEW FEATURE SETTINGS ---
DEMONSTRATE_RESULT = False   # Set to True to generate video clips of the results
DEMO_OUTPUT_FOLDER = r"y:\Projects\AI Editor\Workbench\Batch\Jim\Metadata\demonstration_clips"

# Optional: specifically point to the project's ffmpeg.exe if imageio_ffmpeg fails
PROJECT_FFMPEG = r"y:\Projects\AI Editor\Code\1)Trandcribe\ffmpeg.exe"

# ==========================================
#  CORE LOGIC
# ==========================================

class AudioRefiner:
    def __init__(self):
        print("   -> Loading VAD model (Silero)...")
        self.model, utils = torch.hub.load(repo_or_dir='snakers4/silero-vad',
                                           model='silero_vad',
                                           force_reload=False,
                                           trust_repo=True)
        # We only take the timestamp function. We will write our own reader.
        (self.get_speech_timestamps, _, _, _, _) = utils
        self.sample_rate = 16000
        
        # Determine ffmpeg binary
        if HAS_IMAGEIO_FFMPEG:
            self.ffmpeg_binary = imageio_ffmpeg.get_ffmpeg_exe()
        else:
            self.ffmpeg_binary = PROJECT_FFMPEG
            
        if not os.path.exists(self.ffmpeg_binary):
             # Try simple command line
             self.ffmpeg_binary = "ffmpeg"

    def read_wav_manually(self, path):
        """
        Reads a WAV file using standard Python libraries + Numpy.
        Bypasses torchaudio.load() entirely to avoid backend errors.
        """
        try:
            with wave.open(path, 'rb') as wf:
                # We forced 16k mono 16-bit in FFMPEG, so we can assume that structure
                sr = wf.getframerate()
                n_frames = wf.getnframes()
                content = wf.readframes(n_frames)
                
                # Convert bytes to numpy array (int16)
                audio_int16 = np.frombuffer(content, dtype=np.int16)
                
                # Convert to float32 tensor normalized between -1 and 1
                audio_float = audio_int16.astype(np.float32) / 32768.0
                
                return torch.from_numpy(audio_float)
        except Exception as e:
            print(f"      [!] Manual Read Error: {e}")
            return None

    def extract_audio_ffmpeg(self, video_path, start, end, output_path):
        duration = end - start
        command = [
            self.ffmpeg_binary, "-y", 
            "-i", video_path,
            "-ss", str(start),
            "-t", str(duration),
            "-vn",
            "-acodec", "pcm_s16le", # Force 16-bit PCM (easy to read manually)
            "-ar", "16000",         # Force 16k sample rate
            "-ac", "1",             # Force Mono
            "-loglevel", "error", "-hide_banner",
            output_path
        ]
        try:
            subprocess.run(command, check=True, stdout=subprocess.DEVNULL)
            return True
        except subprocess.CalledProcessError:
            return False

    def get_refined_timestamps(self, video_path, original_start, original_end):
        temp_audio = "temp_vad_clean.wav"
        
        # Buffer to catch edges
        buffer = 0.5
        clip_start = max(0, original_start - buffer)
        clip_end = original_end + buffer
        
        try:
            # 1. Extract Audio
            if not self.extract_audio_ffmpeg(video_path, clip_start, clip_end, temp_audio):
                print("      [!] Extract failed.")
                return original_start, original_end

            # 2. Read Audio (Manually)
            wav_tensor = self.read_wav_manually(temp_audio)
            
            if wav_tensor is None:
                return original_start, original_end

            # 3. Run VAD (Low threshold for sensitivity)
            speech_timestamps = self.get_speech_timestamps(wav_tensor, self.model, 
                                                         sampling_rate=self.sample_rate,
                                                         threshold=0.25)

            if not speech_timestamps:
                print(f"      [!] No speech detected (Keeping original)")
                return original_start, original_end

            # 4. Calculate Offsets
            first_speech_start = speech_timestamps[0]['start'] / self.sample_rate
            last_speech_end = speech_timestamps[-1]['end'] / self.sample_rate
            
            # Convert to absolute video time
            new_abs_start = round(clip_start + first_speech_start, 3)
            new_abs_end = round(clip_start + last_speech_end, 3)
            
            # Sanity Check (Don't allow drifts larger than 3 seconds)
            if abs(new_abs_start - original_start) > 3.0:
                 print(f"      [?] Warning: Large shift detected. Ignoring.")
                 return original_start, original_end

            print(f"      ✅ Refined: {original_start}s -> {new_abs_start}s | {original_end}s -> {new_abs_end}s")
            return new_abs_start, new_abs_end

        except Exception as e:
            print(f"      [!] Unexpected Error: {e}")
            return original_start, original_end
        finally:
            if os.path.exists(temp_audio):
                try: os.remove(temp_audio)
                except: pass

def find_video_path(clip_id, folder):
    if not os.path.exists(folder):
        print(f"CRITICAL: Video folder not found: {folder}")
        return None
    for root, dirs, files in os.walk(folder):
        for f in files:
            if clip_id.lower() in f.lower() and f.lower().endswith(('.mp4', '.mov', '.mkv', '.MOV')):
                return os.path.join(root, f)
    return None

def create_demonstration_clip(ffmpeg_binary, input_video, start, end, output_folder, index, label):
    """
    Cuts the video precisely. label should be 'ORIGINAL' or 'REFINED'
    """
    if not os.path.exists(output_folder):
        os.makedirs(output_folder)
        
    duration = end - start
    filename = f"{index:02d}_{label}_{os.path.basename(input_video)}"
    output_path = os.path.join(output_folder, filename)
    
    # We re-encode (c:v libx264) because just copying (c:v copy) often fails 
    # to cut exactly on non-keyframes.
    command = [
        ffmpeg_binary, "-y",
        "-ss", str(start),     # Seek first (faster)
        "-i", input_video,
        "-t", str(duration),
        "-c:v", "libx264",     # Re-encode for precision
        "-preset", "ultrafast",
        "-c:a", "aac",         # Re-encode audio
        "-loglevel", "error", "-hide_banner",
        output_path
    ]
    
    try:
        subprocess.run(command, check=True, stdout=subprocess.DEVNULL)
        print(f"      🎬 Saved {label}: {filename}")
    except subprocess.CalledProcessError as e:
        print(f"      [!] Failed to create demo clip: {e}")

def main():
    if not os.path.exists(INPUT_JSON_FILENAME):
        print(f"CRITICAL: JSON file not found: {INPUT_JSON_FILENAME}")
        return

    with open(INPUT_JSON_FILENAME, 'r', encoding='utf-8') as f:
        data = json.load(f)

    refiner = AudioRefiner()

    # 1. Update script structure (Primary Target)
    if 'script' in data and 'structure' in data['script']:
        segments = data['script']['structure']
        print(f"Processing {len(segments)} segments in script structure...")
        for i, item in enumerate(segments):
            clip_id = item.get('selected_clip')
            if not clip_id: continue
            
            print(f"\nProcessing segment {i+1} ({clip_id})...")
            vid_path = find_video_path(clip_id, VIDEO_FOLDER_PATH)

            if vid_path:
                old_s = item['start']
                old_e = item['end']
                
                # Run VAD Refinement
                new_s, new_e = refiner.get_refined_timestamps(vid_path, old_s, old_e)
                
                # Update Item
                item['start'] = new_s
                item['end'] = new_e
                
                # --- NEW FEATURE: Update Word Timestamps ---
                if 'word_timestamps' in item and isinstance(item['word_timestamps'], list) and len(item['word_timestamps']) > 0:
                    item['word_timestamps'][0]['start'] = new_s
                    item['word_timestamps'][-1]['end'] = new_e
                    print(f"      ✨ Word timestamps updated for first/last word.")

                # (Optional) Create Demonstration Clips
                if DEMONSTRATE_RESULT:
                    create_demonstration_clip(refiner.ffmpeg_binary, vid_path, old_s, old_e, DEMO_OUTPUT_FOLDER, i + 1, "ORIGINAL")
                    create_demonstration_clip(refiner.ffmpeg_binary, vid_path, new_s, new_e, DEMO_OUTPUT_FOLDER, i + 1, "REFINED")
            else:
                print(f"      ❌ Video not found for {clip_id}")

    # (Optional) Export logic
    output_filename = os.path.join(os.path.dirname(INPUT_JSON_FILENAME), "refined_classified.json")
    with open(output_filename, "w", encoding='utf-8') as f:
        json.dump(data, f, indent=2)
    
    print(f"\n------------------------------------------------")
    print(f"DONE! Saved JSON to: {output_filename}")
    if DEMONSTRATE_RESULT:
        print(f"Comparison clips saved in: {DEMO_OUTPUT_FOLDER}")
    print(f"------------------------------------------------")

if __name__ == "__main__":
    main()