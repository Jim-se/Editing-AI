import json
from pathlib import Path


def build_pycaps_template(metadata_dir: Path, user_settings: dict) -> tuple[Path, Path]:
    """
    Creates:
      - generated_template_runtime.json
      - generated_template_runtime.css

    based on frontend/user settings.
    """

    max_words = int(user_settings.get("max_words_per_chunk", 3))
    max_lines = int(user_settings.get("max_lines", 2))
    font_family = user_settings.get("font_family", "Impact")
    font_size = int(user_settings.get("font_size", 42))
    font_color = user_settings.get("font_color", "#FFFFFF")

    stroke_enabled = bool(user_settings.get("stroke_enabled", True))
    stroke_width = int(user_settings.get("stroke_width", 3))
    stroke_color = user_settings.get("stroke_color", "#000000")

    shadow_enabled = bool(user_settings.get("shadow_enabled", True))
    glow_enabled = bool(user_settings.get("glow_enabled", False))

    active_word_color = user_settings.get("active_word_color", "#FFD400")

    segment_in_animation = user_settings.get("segment_in_animation", "pop_in")
    segment_out_animation = user_settings.get("segment_out_animation", "fade_out")
    animation_in_duration = float(user_settings.get("animation_in_duration", 0.18))
    animation_out_duration = float(user_settings.get("animation_out_duration", 0.12))

    template_path = metadata_dir / "generated_template_runtime.json"
    css_path = metadata_dir / "generated_template_runtime.css"

    css_parts = [
        """
.segment {
  max-width: 85%;
  margin-left: auto;
  margin-right: auto;
  text-align: center;
}

.line {
  text-align: center;
}

.word {
  display: inline-block;
  font-family: "__FONT_FAMILY__";
  font-size: __FONT_SIZE__px;
  color: __FONT_COLOR__;
  margin: 0 0.18em;
  text-align: center;
  transform-origin: center center;
}
        """.strip()
        .replace("__FONT_FAMILY__", font_family)
        .replace("__FONT_SIZE__", str(font_size))
        .replace("__FONT_COLOR__", font_color)
    ]

    if stroke_enabled:
        css_parts.append(
            f"""
.word {{
  -webkit-text-stroke: {stroke_width}px {stroke_color};
  paint-order: stroke fill;
}}
            """.strip()
        )

    if shadow_enabled:
        css_parts.append(
            """
.word {
  text-shadow: 2px 2px 6px rgba(0,0,0,0.8);
}
            """.strip()
        )

    if glow_enabled:
        css_parts.append(
            """
.word {
  filter: drop-shadow(0 0 8px rgba(255,255,255,0.6));
}
            """.strip()
        )

    css_parts.append(
        f"""
.word-being-narrated {{
  color: {active_word_color};
  transform: scale(1.06);
}}
        """.strip()
    )

    css_text = "\n\n".join(css_parts)

    template_data = {
        "css": str(css_path.name),
        "layout": {
            "max_width_ratio": 0.85,
            "max_number_of_lines": max_lines,
            "min_number_of_lines": 1,
            "vertical_align": {
                "align": "bottom",
                "offset": -0.05
            }
        },
        "splitters": [
            {
                "type": "limit_by_words",
                "limit": max_words
            }
        ],
        "animations": [
            {
                "type": segment_in_animation,
                "when": "narration-starts",
                "what": "segment",
                "duration": animation_in_duration
            },
            {
                "type": segment_out_animation,
                "when": "narration-ends",
                "what": "segment",
                "duration": animation_out_duration
            }
        ]
    }

    with open(css_path, "w", encoding="utf-8") as f:
        f.write(css_text)

    with open(template_path, "w", encoding="utf-8") as f:
        json.dump(template_data, f, indent=2, ensure_ascii=False)

    return template_path, css_path