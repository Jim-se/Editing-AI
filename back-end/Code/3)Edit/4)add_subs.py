import sys
import os
import json
import subprocess
import tempfile
from datetime import datetime
from pathlib import Path
from pycaps import CapsPipelineBuilder, TranscriptFormat, EventType, ElementType, ElementState, SubtitleLayoutOptions
from pycaps.animation import PopIn, FadeIn, ZoomIn, SlideIn, SlideOut, FadeOut, ZoomOut, PopOut
from pycaps.common import Document, Segment, Line, TimeFragment
from pycaps.layout.definitions import VerticalAlignment
from pycaps.layout.layout_utils import LayoutUtils
from pycaps.renderer.css_subtitle_renderer import CssSubtitleRenderer
from pycaps.renderer.playwright_screenshot_capturer import PlaywrightScreenshotCapturer
from pycaps.transcriber.splitter.base_segment_splitter import BaseSegmentSplitter


# -------------------------
# Project name
# -------------------------

if len(sys.argv) > 1:
    project_name = sys.argv[1]
elif "PROJECT_NAME" in os.environ:
    project_name = os.environ["PROJECT_NAME"]
else:
    project_name = "James 1"


# -------------------------
# FFMPEG PATH INJECTION
# -------------------------

CODE_DIR = Path(__file__).parent.parent
FFMPEG_DIR = str(CODE_DIR / "1)Trandcribe")
FFMPEG_EXE = CODE_DIR / "1)Trandcribe" / "ffmpeg.exe"

os.environ["PATH"] = FFMPEG_DIR + os.pathsep + os.environ["PATH"]


# -------------------------
# PATHS
# -------------------------

BATCH_DIR = CODE_DIR.parent / "Batch"
PROJECT_DIR = BATCH_DIR / project_name
METADATA_DIR = PROJECT_DIR / "Metadata"
CLIPS_DIR = PROJECT_DIR / "Clips"
FINAL_VIDEOS_DIR = METADATA_DIR / "Final Videos"
LEGACY_FINAL_VIDEOS_DIR = CLIPS_DIR / "Final Videos"
TEMPLATE_PATH = PROJECT_DIR / "subtitle_template.json"
VIDEO_TIMESTAMP = os.environ.get("VIDEO_TIMESTAMP")
SUBTITLE_SOURCE_TIMESTAMP = os.environ.get("SUBTITLE_SOURCE_TIMESTAMP")
SUBTITLE_SOURCE_RENDER_JSON = os.environ.get("SUBTITLE_SOURCE_RENDER_JSON")

GOOGLE_FONT_IMPORTS = {
    "Inter": "Inter:wght@700",
    "Roboto": "Roboto:wght@700",
}

SUPPORTED_SUBTITLE_FONTS = {"Inter", "Impact", "Roboto", "Arial", "Georgia"}

LOCAL_FONT_CANDIDATES = {
    "Arial": [
        Path(r"C:\Windows\Fonts\arialbd.ttf"),
        Path(r"C:\Windows\Fonts\arial.ttf"),
    ],
    "Georgia": [
        Path(r"C:\Windows\Fonts\georgiab.ttf"),
        Path(r"C:\Windows\Fonts\georgia.ttf"),
    ],
    "Impact": [
        Path(r"C:\Windows\Fonts\impact.ttf"),
    ],
    "Inter": [
        Path(r"C:\Users\dkaps\AppData\Roaming\Python\Python313\site-packages\pictex\fonts\InterVariable.ttf"),
    ],
    "Roboto": [
        Path(r"C:\Users\dkaps\AppData\Local\Microsoft\Edge\User Data\Default\Extensions\bojobppfploabceghnmlahpoonbcbacn\3.1.4_0\app\assets\Roboto\Roboto-Bold.ttf"),
        Path(r"C:\Users\dkaps\AppData\Local\Microsoft\Edge\User Data\Default\Extensions\bojobppfploabceghnmlahpoonbcbacn\3.1.4_0\app\popup\assets\roboto-static\Roboto-Bold.ttf"),
        Path(r"C:\Users\dkaps\AppData\Local\Programs\Python\Python312\Lib\site-packages\customtkinter\assets\fonts\Roboto\Roboto-Regular.ttf"),
    ],
}


def resolve_local_font(font_name: str):
    for candidate in LOCAL_FONT_CANDIDATES.get(font_name, []):
        if candidate.exists():
            return candidate
    return None


def font_format_for(path: Path) -> str:
    suffix = path.suffix.lower()
    if suffix == ".otf":
        return "opentype"
    if suffix == ".woff":
        return "woff"
    if suffix == ".woff2":
        return "woff2"
    return "truetype"


def normalize_supported_font(font_name):
    if isinstance(font_name, str) and font_name in SUPPORTED_SUBTITLE_FONTS:
        return font_name

    if font_name:
        print(f"Unsupported subtitle font '{font_name}' requested. Falling back to Impact.")

    return "Impact"


def build_font_css(font_name: str) -> str:
    css_parts = []

    google_family = GOOGLE_FONT_IMPORTS.get(font_name)
    if google_family:
        css_parts.append(
            f"@import url('https://fonts.googleapis.com/css2?family={google_family}&display=swap');"
        )

    local_font = resolve_local_font(font_name)
    if local_font:
        css_parts.append(
            "\n".join([
                "@font-face {",
                f"  font-family: '{font_name}';",
                f"  src: url('{local_font.as_uri()}') format('{font_format_for(local_font)}');",
                "  font-style: normal;",
                "  font-weight: 400 900;",
                "  font-display: swap;",
                "}",
            ])
        )

    return "\n".join(css_parts)


SUBTITLE_HARD_BREAK_GAP_SECONDS = 0.55
SUBTITLE_SOFT_BREAK_GAP_SECONDS = 0.35
SUBTITLE_SOFT_BREAK_MIN_WORDS = 2


def get_word_gap_seconds(previous_word, next_word) -> float:
    return max(0.0, float(next_word.time.start) - float(previous_word.time.end))


def get_segmentation_break_reasons(current_words, next_word, word_limit: int, max_gap_seconds: float = SUBTITLE_HARD_BREAK_GAP_SECONDS):
    if not current_words:
        return []

    previous_word = current_words[-1]
    previous_text = previous_word.text.strip()
    next_text = next_word.text.strip()
    gap_seconds = get_word_gap_seconds(previous_word, next_word)
    reasons = []

    if gap_seconds > max_gap_seconds:
        reasons.append(f"hard_pause_gap:{gap_seconds:.3f}s")

    if previous_text.endswith((".", "!", "?", "...", "…")):
        reasons.append("sentence_end_punctuation")

    next_looks_like_sentence_start = bool(next_text[:1]) and next_text[:1].isupper()
    if (
        gap_seconds > SUBTITLE_SOFT_BREAK_GAP_SECONDS
        and len(current_words) >= SUBTITLE_SOFT_BREAK_MIN_WORDS
        and (next_looks_like_sentence_start or not reasons)
    ):
        reasons.append(f"soft_pause_guard:{gap_seconds:.3f}s")

    if len(current_words) >= word_limit:
        reasons.append(f"word_limit:{word_limit}")

    return reasons


class GroupSequentialWordsSplitter(BaseSegmentSplitter):
    """
    Merge consecutive one-word transcript cues into multi-word subtitle segments.
    The default SRT loader creates one segment per cue, so the stock
    LimitByWordsSplitter cannot grow those into larger chunks.
    """

    def __init__(
        self,
        limit: int,
        max_gap_seconds: float = 0.55,
        forced_break_times: list[float] | None = None,
        boundary_tolerance: float = 0.08,
    ):
        self.limit = max(1, int(limit))
        self.max_gap_seconds = max(0.0, float(max_gap_seconds))
        self.forced_break_times = sorted(float(value) for value in (forced_break_times or []))
        self.boundary_tolerance = max(0.0, float(boundary_tolerance))
        self._next_break_index = 0

    def _crosses_forced_break(self, previous_word, current_word) -> bool:
        if not self.forced_break_times:
            return False

        previous_end = float(previous_word.time.end)
        current_start = float(current_word.time.start)

        while self._next_break_index < len(self.forced_break_times):
            boundary = self.forced_break_times[self._next_break_index]
            if boundary < previous_end - self.boundary_tolerance:
                self._next_break_index += 1
                continue

            if previous_end - self.boundary_tolerance <= boundary <= current_start + self.boundary_tolerance:
                self._next_break_index += 1
                return True

            return False

        return False

    def split(self, document: Document) -> None:
        all_words = []
        for segment in document.segments:
            all_words.extend(segment.get_words())

        if not all_words:
            return

        new_segments = []
        current_words = []
        self._next_break_index = 0

        for word in all_words:
            should_start_new_segment = False
            if current_words:
                previous_word = current_words[-1]
                break_reasons = get_segmentation_break_reasons(
                    current_words,
                    word,
                    self.limit,
                    max_gap_seconds=self.max_gap_seconds,
                )

                if self._crosses_forced_break(previous_word, word):
                    should_start_new_segment = True
                elif break_reasons:
                    should_start_new_segment = True

            if should_start_new_segment:
                new_segments.append(self._build_segment(current_words))
                current_words = []

            current_words.append(word)

        if current_words:
            new_segments.append(self._build_segment(current_words))

        document.segments.set_all(new_segments)

    @staticmethod
    def _build_segment(words):
        time = TimeFragment(start=words[0].time.start, end=words[-1].time.end)
        segment = Segment(time=time)
        line = Line(time=time)
        line.words.set_all(words)
        segment.lines.add(line)
        return segment


def get_edit_cut_boundaries() -> list[float]:
    edit_json_path = METADATA_DIR / "edit.json"
    if not edit_json_path.exists():
        return []

    try:
        with open(edit_json_path, "r", encoding="utf-8") as f:
            edit_data = json.load(f)
    except Exception:
        return []

    video_sequence = edit_data.get("video_sequence", [])
    if not isinstance(video_sequence, list):
        return []

    boundaries = []
    current_edit_time = 0.0

    for segment in video_sequence[:-1]:
        try:
            start = float(segment.get("start", 0))
            end = float(segment.get("end", 0))
        except (TypeError, ValueError, AttributeError):
            continue

        duration = end - start
        if duration <= 0:
            continue

        current_edit_time += duration
        boundaries.append(round(current_edit_time, 3))

    return boundaries


def crosses_cut_boundary(previous_end: float, current_start: float, boundaries: list[float], next_index: int, tolerance: float = 0.08):
    while next_index < len(boundaries) and boundaries[next_index] < previous_end - tolerance:
        next_index += 1

    if next_index < len(boundaries):
        boundary = boundaries[next_index]
        if previous_end - tolerance <= boundary <= current_start + tolerance:
            return True, next_index + 1

    return False, next_index


# -------------------------
# Resolve input/output video
# -------------------------

def extract_final_video_timestamp(path: Path):
    name = path.name
    if not name.startswith("final_video_") or not name.endswith(".mp4") or "_with_subs" in name:
        return None

    timestamp = name[len("final_video_"):-4]
    parts = timestamp.split("_")
    if len(parts) != 2 or not all(part.isdigit() for part in parts):
        return None

    if len(parts[0]) != 8 or len(parts[1]) != 6:
        return None

    return timestamp


def resolve_input_video_path():
    if VIDEO_TIMESTAMP:
        for candidate in (
            FINAL_VIDEOS_DIR / f"final_video_{VIDEO_TIMESTAMP}.mp4",
            LEGACY_FINAL_VIDEOS_DIR / f"final_video_{VIDEO_TIMESTAMP}.mp4",
            METADATA_DIR / f"final_video_{VIDEO_TIMESTAMP}.mp4",
        ):
            if candidate.exists():
                return candidate

    candidates = []
    stable_input = METADATA_DIR / "final_video.mp4"
    if stable_input.exists():
        candidates.append(stable_input)

    if FINAL_VIDEOS_DIR.exists():
        candidates.extend(
            path for path in FINAL_VIDEOS_DIR.glob("final_video_*.mp4")
            if "_with_subs" not in path.name
        )

    if LEGACY_FINAL_VIDEOS_DIR.exists():
        candidates.extend(
            path for path in LEGACY_FINAL_VIDEOS_DIR.glob("final_video_*.mp4")
            if "_with_subs" not in path.name
        )

    candidates.extend(
        path for path in METADATA_DIR.glob("final_video_*.mp4")
        if "_with_subs" not in path.name
    )

    if candidates:
        return max(candidates, key=lambda path: path.stat().st_mtime)

    return stable_input


def resolve_output_timestamp(input_path: Path):
    if VIDEO_TIMESTAMP:
        return VIDEO_TIMESTAMP
    if SUBTITLE_SOURCE_TIMESTAMP:
        return SUBTITLE_SOURCE_TIMESTAMP

    derived_timestamp = extract_final_video_timestamp(input_path)
    if derived_timestamp:
        return derived_timestamp

    return datetime.now().strftime("%Y%m%d_%H%M%S")


input_video_path = resolve_input_video_path()
if not input_video_path.exists():
    print(f"CRITICAL ERROR: Input video not found at {input_video_path}")
    sys.exit(1)

input_video = str(input_video_path)
input_srt = str(METADATA_DIR / "subtitles.srt")
output_timestamp = resolve_output_timestamp(input_video_path)
FINAL_VIDEOS_DIR.mkdir(parents=True, exist_ok=True)
output_video = str(FINAL_VIDEOS_DIR / f"final_video_{output_timestamp}_with_subs.mp4")
segmentation_debug_path = FINAL_VIDEOS_DIR / f"final_video_{output_timestamp}_segmentation.json"


# -------------------------
# Load template
# -------------------------

if TEMPLATE_PATH.exists():
    with open(TEMPLATE_PATH, "r", encoding="utf-8") as f:
        template = json.load(f)
else:
    template = {
        "font": "Impact",
        "font_size": 42,
        "word_limit": 3,
        "width_limit": 0.85,
        "lines": 2,
        "stroke": "3px #000000",
        "shadow": "2px 2px 6px rgba(0,0,0,0.8)",
        "glow": "none",
        "start_animation": "pop_in",
        "end_animation": "none"
    }

template["font"] = normalize_supported_font(template.get("font"))

print(f"Applying subtitle template: font={template.get('font')}, "
      f"word_limit={template.get('word_limit')}, "
      f"anim={template.get('start_animation')}")


def clamp_ratio(value, minimum, maximum, fallback):
    try:
        parsed = float(value)
    except (TypeError, ValueError):
        return fallback

    if parsed > 1:
        parsed = parsed / 100 if parsed <= 100 else fallback

    return max(minimum, min(maximum, parsed))


def parse_stroke(stroke_value, default_width: int = 3, default_color: str = "#000000"):
    stroke_width = default_width
    stroke_color = default_color
    stroke_on = False

    if isinstance(stroke_value, str) and stroke_value not in ("none", ""):
        parts = stroke_value.strip().split(" ", 1)
        try:
            stroke_width = int(parts[0].replace("px", ""))
            stroke_color = parts[1] if len(parts) > 1 else default_color
            stroke_on = stroke_width > 0
        except Exception:
            pass
    elif isinstance(stroke_value, bool):
        stroke_on = stroke_value

    return stroke_on, stroke_width, stroke_color


def parse_text_shadow(template: dict):
    shadow_parts = []
    shadow_val = template.get("shadow", "none")
    if isinstance(shadow_val, str) and shadow_val not in ("none", ""):
        shadow_parts.append(shadow_val)
    elif shadow_val is True:
        shadow_parts.append("2px 2px 6px rgba(0,0,0,0.8)")

    glow_val = template.get("glow", "none")
    if isinstance(glow_val, str) and glow_val not in ("none", ""):
        shadow_parts.append(glow_val)
    elif glow_val is True:
        shadow_parts.append("0 0 12px rgba(255,255,255,0.6)")

    return ", ".join(shadow_parts) if shadow_parts else None


def get_preview_layout_metrics(template: dict):
    font_size = int(template.get("font_size", 42))
    width_ratio = clamp_ratio(template.get("width_limit", 0.85), 0.4, 1.0, 0.85)
    line_limit = max(1, int(template.get("lines", 2)))
    stroke_on, stroke_width, stroke_color = parse_stroke(template.get("stroke", "none"))
    line_height = 1.2
    subtitle_block_height = round(font_size * line_height * line_limit) + 8

    return {
        "font": template.get("font", "Impact"),
        "font_size": font_size,
        "width_ratio": width_ratio,
        "width_pct": int(width_ratio * 100),
        "line_limit": line_limit,
        "word_limit": max(1, int(template.get("word_limit", 3))),
        "y_position": clamp_ratio(template.get("y_position", 0.85), 0.35, 0.95, 0.85),
        "text_color": template.get("text_color", "#FFFFFF"),
        "stroke_on": stroke_on,
        "stroke_width": stroke_width,
        "stroke_color": stroke_color,
        "text_shadow": parse_text_shadow(template),
        "column_gap": max(4, round(font_size * 0.14)),
        "row_gap": max(1, round(font_size * 0.08)),
        "shell_pad_x": 6,
        "shell_pad_y": 2,
        "capture_margin_x": max(8, stroke_width * 4),
        "capture_margin_y": max(8, stroke_width * 4),
        "line_height": line_height,
        "subtitle_block_height": subtitle_block_height,
    }


def resolve_subtitle_data_source():
    if SUBTITLE_SOURCE_RENDER_JSON:
        candidate = Path(SUBTITLE_SOURCE_RENDER_JSON)
        if not candidate.is_absolute():
            metadata_candidate = METADATA_DIR / candidate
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
        for candidate in (
            FINAL_VIDEOS_DIR / f"final_video_{SUBTITLE_SOURCE_TIMESTAMP}_with_subs.json",
            LEGACY_FINAL_VIDEOS_DIR / f"final_video_{SUBTITLE_SOURCE_TIMESTAMP}_with_subs.json",
            METADATA_DIR / f"final_video_{SUBTITLE_SOURCE_TIMESTAMP}_with_subs.json",
        ):
            if candidate.exists():
                return candidate
        print(f"Requested subtitle source timestamp not found: {candidate}")
        sys.exit(1)

    return None


def detect_active_video_rect(video_path: str, threshold: int = 16):
    import cv2
    import numpy as np

    capture = cv2.VideoCapture(video_path)
    if not capture.isOpened():
        return None

    frame_count = int(capture.get(cv2.CAP_PROP_FRAME_COUNT)) or 0
    sample_indices = sorted(set([
        0,
        max(0, frame_count // 4),
        max(0, frame_count // 2),
        max(0, (frame_count * 3) // 4),
    ]))

    cols_with_content = None
    rows_with_content = None

    try:
        for frame_index in sample_indices:
            capture.set(cv2.CAP_PROP_POS_FRAMES, frame_index)
            ok, frame = capture.read()
            if not ok or frame is None:
                continue

            gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
            frame_cols = gray.max(axis=0) > threshold
            frame_rows = gray.max(axis=1) > threshold

            cols_with_content = frame_cols if cols_with_content is None else (cols_with_content | frame_cols)
            rows_with_content = frame_rows if rows_with_content is None else (rows_with_content | frame_rows)
    finally:
        capture.release()

    if cols_with_content is None or rows_with_content is None:
        return None

    content_x = np.where(cols_with_content)[0]
    content_y = np.where(rows_with_content)[0]
    if len(content_x) == 0 or len(content_y) == 0:
        return None

    x_min = int(content_x[0])
    x_max = int(content_x[-1])
    y_min = int(content_y[0])
    y_max = int(content_y[-1])
    width = x_max - x_min + 1
    height = y_max - y_min + 1
    return x_min, y_min, width, height


def prepare_vertical_input_video(video_path: str):
    rect = detect_active_video_rect(video_path)
    if not rect:
        return video_path, None

    x, y, width, height = rect

    import cv2
    capture = cv2.VideoCapture(video_path)
    frame_width = int(capture.get(cv2.CAP_PROP_FRAME_WIDTH)) or 0
    frame_height = int(capture.get(cv2.CAP_PROP_FRAME_HEIGHT)) or 0
    capture.release()

    if frame_width <= 0 or frame_height <= 0:
        return video_path

    aspect_ratio = width / max(height, 1)
    has_pillarbox = width < frame_width * 0.85 and height >= frame_height * 0.95
    looks_vertical = 0.50 <= aspect_ratio <= 0.65
    if not has_pillarbox or not looks_vertical:
        return video_path, None

    handle = tempfile.NamedTemporaryFile(prefix="vertical_source_", suffix=".mp4", delete=False)
    handle.close()
    vertical_input = Path(handle.name)

    ffmpeg_cmd = [
        str(FFMPEG_EXE if FFMPEG_EXE.exists() else "ffmpeg"),
        "-y",
        "-i",
        video_path,
        "-vf",
        f"crop={width}:{height}:{x}:{y},scale=1080:1920",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "18",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        str(vertical_input),
    ]
    print(f"Detected pillarboxed portrait source ({width}x{height} inside {frame_width}x{frame_height}); creating vertical input...")
    subprocess.run(ffmpeg_cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    return str(vertical_input), vertical_input


# -------------------------
# CSS builder
# -------------------------

def build_css(template: dict) -> str:
    font       = template.get("font", "Impact")
    font_size  = int(template.get("font_size", 42))
    width_pct  = int(template.get("width_limit", 0.85) * 100)
    font_css   = build_font_css(font)

    # Stroke â€” "Npx #COLOR" string or bool
    stroke_val   = template.get("stroke", "none")
    stroke_width = 3
    stroke_color = "#000000"
    stroke_on    = False
    if isinstance(stroke_val, str) and stroke_val not in ("none", ""):
        parts = stroke_val.strip().split(" ", 1)
        try:
            stroke_width = int(parts[0].replace("px", ""))
            stroke_color = parts[1] if len(parts) > 1 else "#000000"
            stroke_on = stroke_width > 0
        except Exception:
            pass
    elif isinstance(stroke_val, bool):
        stroke_on = stroke_val

    # Shadow + Glow merged into one text-shadow declaration
    shadow_parts = []
    shadow_val = template.get("shadow", "none")
    if isinstance(shadow_val, str) and shadow_val not in ("none", ""):
        shadow_parts.append(shadow_val)
    elif shadow_val is True:
        shadow_parts.append("2px 2px 6px rgba(0,0,0,0.8)")

    glow_val = template.get("glow", "none")
    if isinstance(glow_val, str) and glow_val not in ("none", ""):
        shadow_parts.append(glow_val)
    elif glow_val is True:
        shadow_parts.append("0 0 12px rgba(255,255,255,0.6)")

    text_shadow = ", ".join(shadow_parts) if shadow_parts else None

    # Text color
    text_color = template.get("text_color", "#FFFFFF")
    stroke_padding = stroke_width if stroke_on else 0
    capture_padding_x = max(10, round(font_size * 0.18) + stroke_padding * 2)
    capture_padding_y = max(12, round(font_size * 0.22) + stroke_padding * 3)
    capture_word_spacing = max(0.10, min(0.24, (stroke_padding * 2 + 2) / max(font_size, 1)))

    # Build CSS
    css = f"""{font_css}

:root {{
  --subtitle-capture-pad-x: {capture_padding_x}px;
  --subtitle-capture-pad-y: {capture_padding_y}px;
}}

.segment,
.segment-capture {{
  text-align: center;
  transform-origin: center;
  overflow: visible;
}}

.segment {{
  max-width: {width_pct}%;
  margin-left: auto;
  margin-right: auto;
}}

.segment-capture {{
  max-width: none !important;
  margin: 0;
  padding: var(--subtitle-capture-pad-y) var(--subtitle-capture-pad-x);
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
}}

.segment-capture-line-text {{
  display: block;
  font-size: {font_size}px;
  font-family: "{font}", Impact, sans-serif;
  font-weight: 700;
  color: {text_color};
  margin: 0;
  padding: 0 0.08em 0.02em;
  text-align: center;
  line-height: 1.14;
  overflow: visible;
  text-rendering: geometricPrecision;
  vertical-align: baseline;
  white-space: pre;
  word-spacing: {capture_word_spacing:.2f}em;
}}

.line,
.line-being-narrated,
.line-not-narrated-yet,
.line-already-narrated {{
  display: flex;
  justify-content: center;
  align-items: baseline;
  width: fit-content;
  white-space: nowrap;
  line-height: 1.18;
  overflow: visible;
  margin: 0;
  padding: 0;
  box-sizing: border-box;
}}

.word,
.word-being-narrated,
.word-not-narrated-yet,
.word-already-narrated {{
  display: inline-block;
  font-size: {font_size}px;
  font-family: "{font}", Impact, sans-serif;
  font-weight: 700;
  color: {text_color};
  margin: 0;
  padding: 0;
  text-align: center;
  transform-origin: center center;
  line-height: 1.14;
  overflow: visible;
  text-rendering: geometricPrecision;
  vertical-align: baseline;
  white-space: pre;
"""
    if stroke_on:
        css += f"  -webkit-text-stroke: {stroke_width}px {stroke_color};\n"
        css += "  paint-order: stroke fill;\n"
    if text_shadow:
        css += f"  text-shadow: {text_shadow};\n"
    css += "}\n"
    css += """

.segment-capture-line-text {
"""
    if stroke_on:
        css += f"  -webkit-text-stroke: {stroke_width}px {stroke_color};\n"
        css += "  paint-order: stroke fill;\n"
    if text_shadow:
        css += f"  text-shadow: {text_shadow};\n"
    css += "}\n"

    return css


def get_segment_block_image(renderer: CssSubtitleRenderer, segment: Segment, word_gap: int, line_gap: int):
    if not renderer._page:
        raise RuntimeError("Renderer page is not initialized.")

    lines_payload = []
    for line in segment.lines:
        lines_payload.append({
            "text": line.get_text(),
            "className": renderer._renderer_page.get_line_css_classes(
                list(segment.get_tags()),
                list(line.get_tags()),
                ElementState.LINE_NOT_NARRATED_YET,
            ),
        })

    bounding_box = renderer._page.evaluate(
        """
        async ([lines, lineGap]) => {
            const container = document.getElementById('subtitle-container');
            if (!container) {
                throw new Error('subtitle-container not found');
            }

            document.documentElement.style.overflow = 'visible';
            document.body.style.overflow = 'visible';

            container.innerHTML = '';
            container.className = 'segment-capture';
            container.style.gap = `${lineGap}px`;

            for (const lineData of lines) {
                const line = document.createElement('div');
                line.className = lineData.className;
                const lineText = document.createElement('span');
                lineText.className = 'segment-capture-line-text';
                lineText.textContent = lineData.text;
                line.appendChild(lineText);

                container.appendChild(line);
            }

            if (document.fonts && document.fonts.ready) {
                await Promise.race([
                    document.fonts.ready,
                    new Promise((resolve) => setTimeout(resolve, 500)),
                ]);
            }

            await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

            const rect = container.getBoundingClientRect();
            return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
        }
        """,
        [lines_payload, line_gap],
    )

    if bounding_box["width"] <= 0 or bounding_box["height"] <= 0:
        raise RuntimeError(f"Segment rendered with invalid bounds: {segment.get_text()}")

    return PlaywrightScreenshotCapturer.capture(renderer._page, bounding_box)


def build_preview_matched_css(template: dict) -> str:
    metrics = get_preview_layout_metrics(template)
    css = f"""{build_font_css(metrics["font"])}

:root {{
  --subtitle-shell-width: {metrics["width_pct"]}%;
  --subtitle-shell-pad-x: {metrics["shell_pad_x"]}px;
  --subtitle-shell-pad-y: {metrics["shell_pad_y"]}px;
  --subtitle-column-gap: {metrics["column_gap"]}px;
  --subtitle-row-gap: {metrics["row_gap"]}px;
  --subtitle-shell-min-height: {metrics["subtitle_block_height"]}px;
}}

.segment-measure-shell {{
  position: absolute;
  left: -10000px;
  top: 0;
  width: var(--subtitle-shell-width);
  max-width: var(--subtitle-shell-width);
  margin: 0;
  padding: var(--subtitle-shell-pad-y) var(--subtitle-shell-pad-x);
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: center;
  align-content: flex-start;
  column-gap: var(--subtitle-column-gap);
  row-gap: var(--subtitle-row-gap);
  box-sizing: border-box;
  overflow: visible;
}}

.segment-capture-shell {{
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: var(--subtitle-shell-min-height);
  row-gap: var(--subtitle-row-gap);
  margin: 0;
  padding: var(--subtitle-shell-pad-y) var(--subtitle-shell-pad-x);
  box-sizing: border-box;
  overflow: visible;
}}

.segment-capture-line {{
  display: flex;
  justify-content: center;
  align-items: center;
  column-gap: var(--subtitle-column-gap);
  margin: 0;
  padding: 0;
  overflow: visible;
}}

.segment-capture-word,
.segment-measure-word,
.word,
.word-being-narrated,
.word-not-narrated-yet,
.word-already-narrated {{
  display: inline-block;
  flex: 0 0 auto;
  font-size: {metrics["font_size"]}px;
  font-family: "{metrics["font"]}", Impact, sans-serif;
  font-weight: 700;
  color: {metrics["text_color"]};
  margin: 0;
  padding: 0;
  text-align: center;
  transform-origin: center center;
  line-height: {metrics["line_height"]};
  overflow: visible;
  text-rendering: geometricPrecision;
  vertical-align: baseline;
  white-space: nowrap;
"""
    if metrics["stroke_on"]:
        css += f"  -webkit-text-stroke: {metrics['stroke_width']}px {metrics['stroke_color']};\n"
        css += "  paint-order: stroke fill;\n"
    if metrics["text_shadow"]:
        css += f"  text-shadow: {metrics['text_shadow']};\n"
    css += """
}

.line,
.line-being-narrated,
.line-not-narrated-yet,
.line-already-narrated {
  display: flex;
  justify-content: center;
  align-items: center;
  width: fit-content;
  white-space: nowrap;
  line-height: 1.2;
  overflow: visible;
  margin: 0;
  padding: 0;
  box-sizing: border-box;
}
"""
    return css


def capture_region_at_css_scale(page, bounding_box: dict, margin_x: int = 0, margin_y: int = 0):
    import io
    import math
    from PIL import Image

    x = max(0, bounding_box["x"] - margin_x)
    y = max(0, bounding_box["y"] - margin_y)
    width = bounding_box["width"] + margin_x * 2
    height = bounding_box["height"] + margin_y * 2

    left = math.floor(x + 0.5)
    top = math.floor(y + 0.5)
    right = math.floor(x + width + 0.5)
    bottom = math.floor(y + height + 0.5)
    clip = {
        "x": left,
        "y": top,
        "width": max(1, right - left),
        "height": max(1, bottom - top),
    }

    png_bytes = page.screenshot(
        omit_background=True,
        type="png",
        animations="disabled",
        scale="device",
        clip=clip,
    )
    image = Image.open(io.BytesIO(png_bytes)).convert("RGBA")
    target_size = (clip["width"], clip["height"])
    if image.size != target_size:
        image = image.resize(target_size, Image.Resampling.LANCZOS)
    return image


def measure_segment_layout(renderer: CssSubtitleRenderer, words, line_limit: int, width_ratio: float):
    if not renderer._page:
        raise RuntimeError("Renderer page is not initialized.")

    result = renderer._page.evaluate(
        """
        async ([words, lineLimit, widthRatio]) => {
            const container = document.getElementById('subtitle-container');
            if (!container) {
                throw new Error('subtitle-container not found');
            }

            container.innerHTML = '';

            const shell = document.createElement('div');
            shell.className = 'segment-measure-shell';
            const shellWidth = Math.max(1, Math.round(window.innerWidth * widthRatio));
            shell.style.width = `${shellWidth}px`;
            shell.style.maxWidth = `${shellWidth}px`;

            for (const wordText of words) {
                const word = document.createElement('span');
                word.className = 'segment-measure-word';
                word.dataset.previewWord = 'true';
                word.textContent = wordText;
                shell.appendChild(word);
            }

            container.appendChild(shell);

            if (document.fonts && document.fonts.ready) {
                await Promise.race([
                    document.fonts.ready,
                    new Promise((resolve) => setTimeout(resolve, 500)),
                ]);
            }

            await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

            const wordNodes = Array.from(shell.querySelectorAll('[data-preview-word="true"]'));
            if (wordNodes.length === 0) {
                return { allowedWordCount: 0, lineWordCounts: [] };
            }

            let allowedWordCount = wordNodes.length;
            let seenLines = 1;
            let currentTop = wordNodes[0].offsetTop;
            const lineWordCounts = [1];

            for (let i = 1; i < wordNodes.length; i++) {
                const wordTop = wordNodes[i].offsetTop;
                if (Math.abs(wordTop - currentTop) > 2) {
                    seenLines += 1;
                    if (seenLines > lineLimit) {
                        allowedWordCount = i;
                        break;
                    }
                    currentTop = wordTop;
                    lineWordCounts.push(0);
                }

                lineWordCounts[lineWordCounts.length - 1] += 1;
            }

            if (allowedWordCount < wordNodes.length) {
                let remaining = allowedWordCount;
                const limitedCounts = [];
                for (const count of lineWordCounts) {
                    if (remaining <= 0) {
                        break;
                    }
                    const nextCount = Math.min(count, remaining);
                    limitedCounts.push(nextCount);
                    remaining -= nextCount;
                }
                return { allowedWordCount, lineWordCounts: limitedCounts };
            }

            return { allowedWordCount, lineWordCounts };
        }
        """,
        [[word.text for word in words], line_limit, width_ratio],
    )

    allowed_word_count = max(0, int(result.get("allowedWordCount", 0)))
    line_word_counts = [int(count) for count in result.get("lineWordCounts", []) if int(count) > 0]
    return allowed_word_count, line_word_counts


def build_segment_from_words(renderer: CssSubtitleRenderer, words, line_limit: int, width_ratio: float, measured_layout=None):
    if not words:
        return None, []

    if measured_layout is None:
        measured_layout = measure_segment_layout(renderer, words, line_limit, width_ratio)

    _, line_word_counts = measured_layout
    if not line_word_counts:
        line_word_counts = [len(words)]

    segment_time = TimeFragment(start=words[0].time.start, end=words[-1].time.end)
    segment = Segment(time=segment_time)

    start_index = 0
    for count in line_word_counts:
        line_words = list(words[start_index:start_index + count])
        if not line_words:
            continue

        line_time = TimeFragment(start=line_words[0].time.start, end=line_words[-1].time.end)
        line = Line(time=line_time)
        line.words.set_all(line_words)
        segment.lines.add(line)
        start_index += count

    if len(segment.lines) == 0:
        line = Line(time=segment_time)
        line.words.set_all(list(words))
        segment.lines.add(line)

    return segment, line_word_counts


def build_segmentation_debug_entry(words, segment: Segment, line_word_counts, break_after_reasons, next_word=None):
    line_texts = [" ".join(word.text for word in line.words) for line in segment.lines]
    next_gap_seconds = (
        get_word_gap_seconds(words[-1], next_word)
        if next_word is not None and words
        else None
    )

    return {
        "start": round(float(words[0].time.start), 3),
        "end": round(float(words[-1].time.end), 3),
        "duration_ms": round((float(words[-1].time.end) - float(words[0].time.start)) * 1000),
        "text": " ".join(word.text for word in words),
        "line_texts": line_texts,
        "line_word_counts": list(line_word_counts),
        "word_count": len(words),
        "words": [
            {
                "text": word.text,
                "start": round(float(word.time.start), 3),
                "end": round(float(word.time.end), 3),
            }
            for word in words
        ],
        "break_after_reasons": list(break_after_reasons),
        "next_word_text": next_word.text if next_word is not None else None,
        "next_gap_ms": round(next_gap_seconds * 1000) if next_gap_seconds is not None else None,
    }


def write_segmentation_debug(document: Document, template: dict, debug_segments):
    payload = {
        "video_output": Path(output_video).name,
        "input_video": Path(input_video).name,
        "generated_at": datetime.now().isoformat(timespec="seconds"),
        "settings": {
            "font": template.get("font"),
            "word_limit": max(1, int(template.get("word_limit", 3))),
            "line_limit": max(1, int(template.get("lines", 2))),
            "hard_break_gap_seconds": SUBTITLE_HARD_BREAK_GAP_SECONDS,
            "soft_break_gap_seconds": SUBTITLE_SOFT_BREAK_GAP_SECONDS,
            "soft_break_min_words": SUBTITLE_SOFT_BREAK_MIN_WORDS,
        },
        "segment_count": len(debug_segments),
        "segments": debug_segments,
    }

    segmentation_debug_path.parent.mkdir(parents=True, exist_ok=True)
    with open(segmentation_debug_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=2, ensure_ascii=False)

    print(f"Segmentation debug written to: {segmentation_debug_path}")


def regroup_document_for_preview_layout(pipeline, document: Document, template: dict) -> Document:
    renderer = pipeline._renderer
    if not isinstance(renderer, CssSubtitleRenderer):
        return document

    all_words = [word for segment in document.segments for line in segment.lines for word in line.words]
    if not all_words:
        return document

    metrics = get_preview_layout_metrics(template)
    line_limit = metrics["line_limit"]
    word_limit = metrics["word_limit"]
    width_ratio = metrics["width_ratio"]
    measured_layouts = {}
    cut_boundaries = get_edit_cut_boundaries()
    next_cut_index = 0

    def get_layout(words):
        key = tuple(word.text for word in words)
        if key not in measured_layouts:
            measured_layouts[key] = measure_segment_layout(renderer, words, line_limit, width_ratio)
        return measured_layouts[key]

    new_segments = []
    debug_segments = []
    current_words = []

    for word in all_words:
        if current_words:
            crossed_cut, next_cut_index = crosses_cut_boundary(
                float(current_words[-1].time.end),
                float(word.time.start),
                cut_boundaries,
                next_cut_index,
            )
        else:
            crossed_cut = False

        break_reasons = get_segmentation_break_reasons(current_words, word, word_limit)
        boundary_reasons = ["edit_cut_boundary"] if crossed_cut else []

        if crossed_cut or break_reasons:
            segment, line_word_counts = build_segment_from_words(
                renderer,
                current_words,
                line_limit,
                width_ratio,
                measured_layout=get_layout(current_words),
            )
            if segment:
                new_segments.append(segment)
                debug_segments.append(
                    build_segmentation_debug_entry(
                        current_words,
                        segment,
                        line_word_counts,
                        boundary_reasons + break_reasons,
                        next_word=word,
                    )
                )
            current_words = []

        candidate_words = current_words + [word]
        allowed_word_count, _ = get_layout(candidate_words)
        if current_words and allowed_word_count < len(candidate_words):
            segment, line_word_counts = build_segment_from_words(
                renderer,
                current_words,
                line_limit,
                width_ratio,
                measured_layout=get_layout(current_words),
            )
            if segment:
                new_segments.append(segment)
                debug_segments.append(
                    build_segmentation_debug_entry(
                        current_words,
                        segment,
                        line_word_counts,
                        ["layout_overflow"],
                        next_word=word,
                    )
                )
            current_words = [word]
        else:
            current_words = candidate_words

    if current_words:
        segment, line_word_counts = build_segment_from_words(
            renderer,
            current_words,
            line_limit,
            width_ratio,
            measured_layout=get_layout(current_words),
        )
        if segment:
            new_segments.append(segment)
            debug_segments.append(
                build_segmentation_debug_entry(
                    current_words,
                    segment,
                    line_word_counts,
                    ["end_of_transcript"],
                )
            )

    document.segments.set_all(new_segments)
    pipeline._structure_tagger.clear(document)
    pipeline._structure_tagger.tag(document)
    write_segmentation_debug(document, template, debug_segments)
    return document


def get_preview_segment_block_image(renderer: CssSubtitleRenderer, segment: Segment, capture_margin_x: int, capture_margin_y: int):
    if not renderer._page:
        raise RuntimeError("Renderer page is not initialized.")

    lines_payload = []
    for line in segment.lines:
        lines_payload.append({
            "words": [{"text": word.text, "className": "segment-capture-word"} for word in line.words],
        })

    bounding_box = renderer._page.evaluate(
        """
        async (lines) => {
            const container = document.getElementById('subtitle-container');
            if (!container) {
                throw new Error('subtitle-container not found');
            }

            document.documentElement.style.overflow = 'visible';
            document.body.style.overflow = 'visible';

            container.innerHTML = '';

            const shell = document.createElement('div');
            shell.className = 'segment-capture-shell';

            for (const lineData of lines) {
                const line = document.createElement('div');
                line.className = 'segment-capture-line';

                for (const wordData of lineData.words) {
                    const word = document.createElement('span');
                    word.className = wordData.className;
                    word.textContent = wordData.text;
                    line.appendChild(word);
                }

                shell.appendChild(line);
            }

            container.appendChild(shell);

            if (document.fonts && document.fonts.ready) {
                await Promise.race([
                    document.fonts.ready,
                    new Promise((resolve) => setTimeout(resolve, 500)),
                ]);
            }

            await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

            const rect = shell.getBoundingClientRect();
            return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
        }
        """,
        lines_payload,
    )

    if bounding_box["width"] <= 0 or bounding_box["height"] <= 0:
        raise RuntimeError(f"Segment rendered with invalid bounds: {segment.get_text()}")

    return capture_region_at_css_scale(
        renderer._page,
        bounding_box,
        margin_x=capture_margin_x,
        margin_y=capture_margin_y,
    )


def clear_document_clips(document: Document) -> None:
    for segment in document.segments:
        for line in segment.lines:
            for word in line.words:
                word.clips.set_all([])


def attach_segment_clip(segment: Segment, image, video_width: int, video_height: int, layout_options: SubtitleLayoutOptions) -> None:
    from movielite import ImageClip
    import numpy as np
    from pycaps.common import WordClip

    duration = max(0.01, float(segment.time.end) - float(segment.time.start))
    media_clip = ImageClip(np.array(image), float(segment.time.start), duration)

    x = max(0, int((video_width - image.width) / 2))
    y = max(0, int(LayoutUtils.get_vertical_alignment_position(layout_options.vertical_align, image.height, video_height)))
    media_clip.set_position((x, y))

    first_word = segment.lines[0].words[0]
    word_clip = WordClip()
    first_word.clips.add(word_clip)
    word_clip.media_clip = media_clip
    word_clip.layout.size.width = image.width
    word_clip.layout.size.height = image.height
    word_clip.layout.position.x = x
    word_clip.layout.position.y = y

    segment.max_layout.size.width = image.width
    segment.max_layout.size.height = image.height
    segment.max_layout.position.x = x
    segment.max_layout.position.y = y


def reflow_loaded_subtitle_data(pipeline, document: Document) -> Document:
    if not document.segments:
        return document

    pipeline._structure_tagger.clear(document)
    pipeline._word_size_calculator.calculate(document)
    pipeline._line_splitter.split_into_lines(document, pipeline._video_width)
    pipeline._structure_tagger.tag(document)
    return document


def load_document(pipeline) -> Document:
    if pipeline._subtitle_data_path_for_loading:
        from pycaps.pipeline.subtitle_data_service import SubtitleDataService

        print(f"Loading subtitle data from: {pipeline._subtitle_data_path_for_loading}")
        document = SubtitleDataService(pipeline._subtitle_data_path_for_loading).load()
        pipeline._cut_document_for_preview_time(document)
        return regroup_document_for_preview_layout(pipeline, document, template)

    if pipeline._transcription_for_loading:
        print("Using external transcription input.")
        document = pipeline.process_document(pipeline._transcription_for_loading)
        return regroup_document_for_preview_layout(pipeline, document, template)

    document = pipeline.transcribe()
    document = pipeline.process_document(document)
    return regroup_document_for_preview_layout(pipeline, document, template)


def render_grouped_segments(
    pipeline,
    document: Document,
    capture_margin_x: int,
    capture_margin_y: int,
    persist_render_json: bool = False,
) -> None:
    if not isinstance(pipeline._renderer, CssSubtitleRenderer):
        raise RuntimeError("Grouped subtitle rendering requires CssSubtitleRenderer.")

    renderer: CssSubtitleRenderer = pipeline._renderer
    clear_document_clips(document)

    segments_to_render = [segment for segment in document.segments if segment.lines and segment.lines[0].words]
    print(f"Generating grouped subtitle blocks ({len(segments_to_render)} segments)...")

    for index, segment in enumerate(segments_to_render, start=1):
        image = get_preview_segment_block_image(renderer, segment, capture_margin_x, capture_margin_y)
        attach_segment_clip(segment, image, pipeline._video_width, pipeline._video_height, pipeline._layout_options)
        if index == 1 or index == len(segments_to_render) or index % 15 == 0:
            print(f"Rendered subtitle block {index}/{len(segments_to_render)}")

    print("Applying animations...")
    for animator in pipeline._animators:
        animator.run(document)

    if persist_render_json:
        from pycaps.pipeline.subtitle_data_service import SubtitleDataService

        SubtitleDataService(pipeline._output_video_path.replace(".mp4", ".json")).save(document)

    print("Generating final video file...")
    pipeline._video_generator.generate(document)



# -------------------------
# Animation map
# -------------------------

ANIMATION_MAP = {
    "pop_in":    lambda: PopIn(duration=0.25),
    "fade_in":   lambda: FadeIn(duration=0.25),
    "zoom_in":   lambda: ZoomIn(duration=0.25),
    "slide_left":  lambda: SlideIn(direction="left",  duration=0.25),
    "slide_right": lambda: SlideIn(direction="right", duration=0.25),
    "fade_out":  lambda: FadeOut(duration=0.2),
    "zoom_out":  lambda: ZoomOut(duration=0.2),
    "pop_out":   lambda: PopOut(duration=0.2),
    "slide_out_left":  lambda: SlideOut(direction="left",  duration=0.2),
    "slide_out_right": lambda: SlideOut(direction="right", duration=0.2),
}


# -------------------------
# MAIN
# -------------------------

if os.path.exists(output_video):
    os.remove(output_video)

subtitle_data_source = resolve_subtitle_data_source()
input_video, temporary_vertical_input = prepare_vertical_input_video(input_video)

if not subtitle_data_source and (not os.path.exists(input_srt) or os.path.getsize(input_srt) == 0):
    print(f"CRITICAL ERROR: Subtitles SRT is missing or empty: {input_srt}")
    print("Re-run 3)make_srt.py first, and ensure edit.json/classified.json have word-level timestamps available.")
    sys.exit(1)

# Write CSS to a temp file so Metadata only keeps canonical outputs.
css_handle = tempfile.NamedTemporaryFile(prefix="subtitle_template_", suffix=".css", delete=False)
css_handle.close()
css_file = Path(css_handle.name)
with open(css_file, "w", encoding="utf-8") as f:
    f.write(build_preview_matched_css(template))
print(f"CSS written to temp file: {css_file.name}")

# Build pipeline
builder = CapsPipelineBuilder()

font_size = int(template.get("font_size", 42))
width_limit = clamp_ratio(template.get("width_limit", 0.85), 0.4, 1.0, 0.85)
y_position = clamp_ratio(template.get("y_position", 0.85), 0.35, 0.95, 0.85)
line_limit = max(1, int(template.get("lines", 2)))
layout_metrics = get_preview_layout_metrics(template)
word_gap = layout_metrics["column_gap"]
line_gap = layout_metrics["row_gap"]
capture_margin_x = layout_metrics["capture_margin_x"]
capture_margin_y = layout_metrics["capture_margin_y"]

builder.with_layout_options(
    SubtitleLayoutOptions(
        x_words_space=word_gap,
        y_words_space=line_gap,
        max_width_ratio=width_limit,
        max_number_of_lines=line_limit,
        min_number_of_lines=1,
        vertical_align=VerticalAlignment(offset=y_position - 0.95),
    )
)

# CSS styling
builder.add_css(str(css_file))

# Word grouping â€” the source SRT is word-level (1 cue per word),
# so we merge consecutive cues into subtitle segments here.
word_limit = int(template.get("word_limit", 3))
if not subtitle_data_source:
    cut_boundaries = get_edit_cut_boundaries()
    builder.add_segment_splitter(GroupSequentialWordsSplitter(word_limit, forced_break_times=cut_boundaries))

# Start animation
start_anim_key = template.get("start_animation", "pop_in")
start_anim_fn  = ANIMATION_MAP.get(start_anim_key)
if start_anim_fn:
    builder.add_animation(
        animation=start_anim_fn(),
        when=EventType.ON_NARRATION_STARTS,
        what=ElementType.SEGMENT
    )

# End animation
end_anim_key = template.get("end_animation", "none")
end_anim_fn  = ANIMATION_MAP.get(end_anim_key)
if end_anim_fn:
    builder.add_animation(
        animation=end_anim_fn(),
        when=EventType.ON_NARRATION_ENDS,
        what=ElementType.SEGMENT
    )

# Inputs / output
builder.with_input_video(input_video)
if subtitle_data_source:
    print(f"Using subtitle data source: {subtitle_data_source.name}")
    builder.with_subtitle_data_path(str(subtitle_data_source))
else:
    builder.with_transcription_file(input_srt, format=TranscriptFormat.SRT)
builder.with_output_video(output_video)

print(f"Rendering: {os.path.basename(input_video)} -> {os.path.basename(output_video)}")

pipeline = builder.build()

try:
    pipeline.prepare()
    document = load_document(pipeline)
    render_grouped_segments(
        pipeline,
        document,
        capture_margin_x,
        capture_margin_y,
        persist_render_json=os.environ.get("KEEP_SUBTITLE_RENDER_JSON", "").lower() in {"1", "true", "yes"},
    )
finally:
    pipeline.close()
    try:
        css_file.unlink(missing_ok=True)
    except Exception:
        pass
    if temporary_vertical_input:
        try:
            temporary_vertical_input.unlink(missing_ok=True)
        except Exception:
            pass

print(f"Done! Output: {output_video}")
