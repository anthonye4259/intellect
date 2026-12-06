#!/usr/bin/env python3
"""Build a short, muted LinkedIn demo from the Chrome store screenshots."""

from __future__ import annotations

import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


ROOT = Path(__file__).resolve().parents[1]
ASSET_DIR = ROOT / "docs" / "store-assets"
DEFAULT_OUTPUT = Path("/Users/anthonyedwards/Desktop/Intellect-demo.mp4")
WIDTH, HEIGHT = 1280, 800
BG = "#f7f7f4"
INK = "#17191d"
MUTED = "#5f636b"
BLUE = "#0879e8"


def font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    path = "/System/Library/Fonts/HelveticaNeue.ttc"
    return ImageFont.truetype(path, size, index=1 if bold else 0)


def text(draw: ImageDraw.ImageDraw, xy: tuple[int, int], value: str, size: int, *, bold: bool = False, fill: str = INK) -> None:
    selected_font = font(size, bold)
    if "\n" in value:
        draw.multiline_text(xy, value, font=selected_font, fill=fill, spacing=8)
    else:
        draw.text(xy, value, font=selected_font, fill=fill)


def rounded_label(canvas: Image.Image, x: int, y: int, label: str, title: str, detail: str) -> None:
    overlay = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    draw.rounded_rectangle((x, y, x + 630, y + 112), radius=18, fill=(255, 255, 255, 236), outline=(220, 224, 230, 255), width=2)
    text(draw, (x + 24, y + 17), label.upper(), 16, bold=True, fill=BLUE)
    text(draw, (x + 24, y + 40), title, 26, bold=True)
    text(draw, (x + 24, y + 76), detail, 17, fill=MUTED)
    canvas.alpha_composite(overlay)


def product_slide(image_path: Path, label: str, title: str, detail: str) -> Image.Image:
    canvas = Image.open(image_path).convert("RGBA").resize((WIDTH, HEIGHT), Image.Resampling.LANCZOS)
    rounded_label(canvas, 42, 38, label, title, detail)
    return canvas.convert("RGB")


def card_slide(kicker: str, title: str, subtitle: str, footer: str | None = None) -> Image.Image:
    canvas = Image.new("RGB", (WIDTH, HEIGHT), BG)
    draw = ImageDraw.Draw(canvas)
    draw.rounded_rectangle((72, 75, 1208, 725), radius=32, fill="#ffffff", outline="#e2e4e7", width=2)
    draw.rounded_rectangle((115, 125, 176, 186), radius=14, fill="#ffffff", outline=INK, width=4)
    text(draw, (132, 132), "I", 38, bold=True)
    text(draw, (202, 127), "Intellect", 29, bold=True)
    text(draw, (202, 166), "personal intelligence for the web", 17, fill=MUTED)
    text(draw, (145, 286), kicker.upper(), 18, bold=True, fill=BLUE)
    text(draw, (145, 329), title, 55, bold=True)
    text(draw, (145, 500), subtitle, 25, fill=MUTED)
    if footer:
        text(draw, (145, 640), footer, 18, fill=MUTED)
    return canvas


def main() -> None:
    output = Path(sys.argv[1]).expanduser() if len(sys.argv) > 1 else DEFAULT_OUTPUT
    output.parent.mkdir(parents=True, exist_ok=True)

    slides = [
        card_slide(
            "A quieter way to read the web",
            "See the signal.\nKeep your attention.",
            "Intellect is a local-first Chrome layer for people\nwho read, research, build, and decide.",
            "Open-source • private by default • no shared API key",
        ),
        product_slide(
            ASSET_DIR / "01-highlight-a-signal.png",
            "01 · Find the signal",
            "Only relevant passages surface.",
            "The source stays visible, exact, and in context.",
        ),
        product_slide(
            ASSET_DIR / "02-awareness-over-a-feed.png",
            "02 · Read quietly",
            "One-time setup. Automatic awareness.",
            "Busy pages stay quiet; useful context earns a highlight.",
        ),
        product_slide(
            ASSET_DIR / "03-memory-under-your-control.png",
            "03 · Remember what matters",
            "Notes are source-backed and yours to control.",
            "Edit, copy, export, or delete—nothing becomes memory without review.",
        ),
        product_slide(
            ASSET_DIR / "04-keep-the-next-step.png",
            "04 · Make it actionable",
            "Turn a useful idea into a note or next step.",
            "Your local inbox keeps the work moving without taking over.",
        ),
        product_slide(
            ASSET_DIR / "05-free-models-and-privacy.png",
            "05 · Keep the model optional",
            "Local relevance works immediately.",
            "Bring Gemini, Ollama, OpenRouter, or no model at all.",
        ),
        card_slide(
            "Intellect",
            "Read less noise.\nKeep more signal.",
            "A simple Chrome extension for startup professionals,\nresearchers, scientists, and students.",
            "github.com/anthonye4259/intellect",
        ),
    ]
    durations = [4, 5, 5, 5, 5, 5, 4]

    with tempfile.TemporaryDirectory(prefix="intellect-demo-") as temp_dir:
        temp = Path(temp_dir)
        slide_paths: list[Path] = []
        for index, (slide, duration) in enumerate(zip(slides, durations)):
            png = temp / f"slide-{index:02d}.png"
            slide.save(png, format="PNG")
            slide_paths.append(png)

        concat = temp / "segments.txt"
        lines: list[str] = []
        for slide_path, duration in zip(slide_paths, durations):
            lines.extend([f"file '{slide_path}'", f"duration {duration}"])
        # The concat demuxer applies the final duration only when the final
        # still is repeated once.
        lines.append(f"file '{slide_paths[-1]}'")
        concat.write_text("\n".join(lines) + "\n", encoding="utf-8")
        subprocess.run(
            [
                "ffmpeg", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", str(concat),
                "-r", "30", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(output),
            ],
            check=True,
        )

    print(output)


if __name__ == "__main__":
    main()
