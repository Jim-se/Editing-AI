import argparse
import json
import os
import subprocess
import tempfile
from pathlib import Path

from openai import OpenAI


SCRIPT_DIR = Path(__file__).resolve().parent
FFMPEG_PATH = SCRIPT_DIR / "ffmpeg.exe"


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


load_local_env()

DEFAULT_MODEL = os.environ.get("OPENAI_TRANSCRIBE_MODEL", "whisper-1")
DEFAULT_LANGUAGE = os.environ.get("OPENAI_TRANSCRIBE_LANGUAGE", "el")


def get_client() -> OpenAI:
    api_key = os.environ.get("OPENAI_API_KEY")
    if not api_key:
        raise RuntimeError("OPENAI_API_KEY is not set.")
    return OpenAI(api_key=api_key)


def extract_audio(input_video: Path) -> Path:
    handle = tempfile.NamedTemporaryFile(prefix=f"{input_video.stem}_", suffix=".mp3", delete=False)
    handle.close()
    audio_path = Path(handle.name)

    ffmpeg_cmd = [
        str(FFMPEG_PATH if FFMPEG_PATH.exists() else "ffmpeg"),
        "-y",
        "-i",
        str(input_video),
        "-vn",
        "-acodec",
        "mp3",
        str(audio_path),
    ]

    subprocess.run(ffmpeg_cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    return audio_path


def normalize_word_timestamps(transcript_data: dict) -> list[dict]:
    words = []

    raw_words = []
    segments = transcript_data.get("segments") or []
    if segments:
        for segment in segments:
            raw_words.extend(segment.get("words") or [])
    else:
        raw_words = transcript_data.get("words") or []

    for word_data in raw_words:
        word = str(word_data.get("word", "")).strip()
        if not word:
            continue

        try:
            start = round(float(word_data.get("start", 0)), 2)
            end = round(float(word_data.get("end", 0)), 2)
        except (TypeError, ValueError):
            continue

        if end <= start:
            continue

        entry = {
            "word": word,
            "start": start,
            "end": end,
        }

        probability = word_data.get("probability")
        if probability is not None:
            try:
                entry["probability"] = round(float(probability), 2)
            except (TypeError, ValueError):
                pass

        words.append(entry)

    return words


def create_word_level_map(video_path, metadata_dir, language: str = DEFAULT_LANGUAGE, model: str = DEFAULT_MODEL):
    input_video = Path(video_path)
    output_dir = Path(metadata_dir)
    output_dir.mkdir(parents=True, exist_ok=True)

    if not input_video.exists():
        raise FileNotFoundError(f"Input video not found: {input_video}")

    print(f"--- API transcribing: {input_video.name} ---")
    print(f"Model: {model} | Language: {language}")

    client = get_client()
    audio_file = extract_audio(input_video)

    try:
        with open(audio_file, "rb") as f:
            transcript = client.audio.transcriptions.create(
                file=f,
                model=model,
                language=language,
                response_format="verbose_json",
                timestamp_granularities=["word"],
            )

        transcript_data = transcript.model_dump()
        word_level_map = normalize_word_timestamps(transcript_data)
        output_path = output_dir / f"{input_video.stem}_transcript.json"

        with open(output_path, "w", encoding="utf-8") as f:
            json.dump(word_level_map, f, ensure_ascii=False, indent=4)

        print(f"Saved API transcript to: {output_path}")
        return output_path
    finally:
        try:
            audio_file.unlink(missing_ok=True)
        except Exception:
            pass


def parse_args():
    parser = argparse.ArgumentParser(description="Create a word-level transcript JSON using the OpenAI API.")
    parser.add_argument("input_video", help="Path to the input clip.")
    parser.add_argument(
        "--metadata-dir",
        help="Output directory for Clip_X_transcript.json. Defaults to the clip's folder.",
    )
    parser.add_argument("--language", default=DEFAULT_LANGUAGE, help=f"Transcription language (default: {DEFAULT_LANGUAGE}).")
    parser.add_argument("--model", default=DEFAULT_MODEL, help=f"Transcription model (default: {DEFAULT_MODEL}).")
    return parser.parse_args()


def main():
    args = parse_args()
    input_video = Path(args.input_video)
    metadata_dir = Path(args.metadata_dir) if args.metadata_dir else input_video.parent
    create_word_level_map(input_video, metadata_dir, language=args.language, model=args.model)


if __name__ == "__main__":
    main()
