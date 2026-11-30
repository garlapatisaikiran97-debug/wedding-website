"""Build a spatially continuous 288-frame WebP camera walk across Rameswaram.

Key spatial-continuity techniques:
  - 01 -> 02: Exponential Steadicam dolly into the gopuram's dark stone archway,
    stepping through a shadowed threshold into the Ramanathaswamy corridor.
  - 02 -> 03: Walking down the corridor vanishing point into the sunlit colonnade.
  - 03 -> 04: Stepping into an open seaside mandapam where carved sandstone pillars
    frame the actual ocean horizon in the center (with warm lantern bokeh).
  - 04 -> 05: The foreground mandapam pillars physically part outward past the left
    and right edges of the viewport, revealing the unobstructed ocean horizon.
  - 05 -> 06: Horizon-locked glide across the waves into the dusk coastal rocks.
"""

from __future__ import annotations

import json
import math
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageEnhance

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "public" / "frames"
SCENES_DIR = ROOT / "assets" / "scenes"

FPS = 24
TOTAL_FRAMES = 288  # 12.0 seconds
COLS = 4
ROWS = 2
PER_SHEET = COLS * ROWS
TOTAL_SHEETS = math.ceil(TOTAL_FRAMES / PER_SHEET)

VARIANTS = {
    "desktop": (1280, 720),
    "mobile": (540, 960),
}

CHAPTER_STARTS = [0.0, 0.17, 0.34, 0.52, 0.70, 0.86]


def lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * max(0.0, min(1.0, t))


def smoothstep(edge0: float, edge1: float, x: float) -> float:
    t = max(0.0, min(1.0, (x - edge0) / max(1e-5, edge1 - edge0)))
    return t * t * (3.0 - 2.0 * t)


def apply_editorial_film_lut(
    img: Image.Image,
    shadow_tint: tuple[float, float, float] = (28.0, 22.0, 18.0),
    highlight_tint: tuple[float, float, float] = (248.0, 232.0, 204.0),
    saturation: float = 0.62,
    contrast: float = 1.08,
    brightness: float = 0.90,
    split_strength: float = 0.24,
) -> Image.Image:
    img = ImageEnhance.Color(img).enhance(saturation)
    img = ImageEnhance.Contrast(img).enhance(contrast)
    img = ImageEnhance.Brightness(img).enhance(brightness)

    arr = np.asarray(img, dtype=np.float32) / 255.0
    luma = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]

    sh = np.array(shadow_tint, dtype=np.float32) / 255.0
    hi = np.array(highlight_tint, dtype=np.float32) / 255.0
    tone = sh[None, None, :] * (1.0 - luma[:, :, None]) + hi[None, None, :] * luma[:, :, None]
    out = arr * (1.0 - split_strength) + tone * split_strength
    out = out / (1.0 + 0.08 * np.maximum(0.0, out - 0.85))
    return Image.fromarray(np.clip(out * 255.0, 0, 255).astype(np.uint8), mode="RGB")


def dolly_crop(
    img: Image.Image,
    target_w: int,
    target_h: int,
    zoom: float,
    anchor_x: float,
    anchor_y: float,
) -> Image.Image:
    sw, sh = img.size
    base_scale = max(target_w / sw, target_h / sh)
    scale = base_scale * zoom
    win_w = target_w / scale
    win_h = target_h / scale

    cx = anchor_x * sw
    cy = anchor_y * sh
    blend = min(1.0, max(0.0, (zoom - 1.0) / 1.4))
    eff_cx = lerp(sw * 0.5, cx, blend)
    eff_cy = lerp(sh * 0.5, cy, blend)

    x0 = max(0.0, min(sw - win_w, eff_cx - win_w * 0.5))
    y0 = max(0.0, min(sh - win_h, eff_cy - win_h * 0.5))

    cropped = img.crop((x0, y0, x0 + win_w, y0 + win_h))
    return cropped.resize((target_w, target_h), Image.Resampling.BICUBIC)


def portal_composite(
    outer: Image.Image,
    inner: Image.Image,
    progress: float,
    cx_norm: float,
    cy_norm: float,
    dark_rim: bool = True,
) -> Image.Image:
    if progress <= 0.0:
        return outer
    if progress >= 1.0:
        return inner

    w, h = outer.size
    max_r = math.hypot(w, h) * 0.65
    r = max(2.0, (progress ** 1.65) * max_r)
    feather = max(14.0, min(85.0, r * 0.34))

    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    cx = cx_norm * w
    cy = cy_norm * h
    dist = np.sqrt(((xx - cx) * 1.15) ** 2 + ((yy - cy) * 0.88) ** 2)

    alpha = np.clip(1.0 - (dist - (r - feather)) / max(1.0, feather * 2.0), 0.0, 1.0)
    alpha = alpha * alpha * (3.0 - 2.0 * alpha)

    a_arr = np.asarray(outer, dtype=np.float32)
    b_arr = np.asarray(inner, dtype=np.float32)

    if dark_rim:
        # Subtle stone archway shadow around the portal edge
        rim = 4.0 * alpha * (1.0 - alpha)
        rim_factor = 1.0 - 0.55 * rim[:, :, None]
        out = (a_arr * (1.0 - alpha[:, :, None]) + b_arr * alpha[:, :, None]) * rim_factor
    else:
        out = a_arr * (1.0 - alpha[:, :, None]) + b_arr * alpha[:, :, None]

    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), mode="RGB")


def composite_mandapam_pillars(
    ocean_bg: Image.Image,
    pillar_src: Image.Image,
    parting: float,
    lantern_phase: float,
) -> Image.Image:
    """Place carved stone mandapam pillars on left & right framing the ocean,
    parting outward past the screen edges as `parting` goes 0 -> 1."""
    w, h = ocean_bg.size
    out = ocean_bg.copy()

    # Pillar width ~22% of frame width on desktop, ~24% on mobile
    pw = int(w * (0.22 if w > h else 0.24))
    pillar = ImageEnhance.Brightness(pillar_src).enhance(0.82).resize((pw, h), Image.Resampling.BICUBIC)
    pillar_mirror = pillar.transpose(Image.Transpose.FLIP_LEFT_RIGHT)

    # Ease-in parting offset: starts slightly inside frame, slides cleanly off-screen
    slide = int((parting ** 1.4) * (pw + w * 0.14))
    left_x = int(w * 0.06) - slide
    right_x = int(w * 0.94 - pw) + slide

    if left_x + pw > 0:
        out.paste(pillar, (left_x, 0))
    if right_x < w:
        out.paste(pillar_mirror, (right_x, 0))

    # Soft stone lintel across top that also rises off-screen as we walk through
    lintel_h = int(h * 0.10)
    lintel_y = -int((parting ** 1.3) * (lintel_h + 20))
    if lintel_y + lintel_h > 0:
        lintel = ImageEnhance.Brightness(pillar_src).enhance(0.65).resize((w, lintel_h), Image.Resampling.BICUBIC)
        out.paste(lintel, (0, lintel_y))

    # Warm floating lantern bokeh in foreground (fades as we step onto beach)
    bokeh_alpha = int(42 * (1.0 - parting))
    if bokeh_alpha > 2:
        draw = ImageDraw.Draw(out, "RGBA")
        rng = np.random.default_rng(77)
        for _ in range(12):
            bx = rng.uniform(0.18, 0.82) * w
            by = ((rng.uniform(0.15, 0.85) - lantern_phase * 0.10) % 1.0) * h
            br = rng.uniform(0.010, 0.024) * min(w, h)
            draw.ellipse([bx - br, by - br, bx + br, by + br], fill=(248, 214, 152, bokeh_alpha))

    return out


def add_film_grain(img: Image.Image, rng: np.random.Generator, strength: float = 2.8) -> Image.Image:
    arr = np.asarray(img, dtype=np.float32)
    h, w, _ = arr.shape
    noise = rng.normal(0.0, strength, size=(h, w, 1)).astype(np.float32)
    return Image.fromarray(np.clip(arr + noise, 0, 255).astype(np.uint8), mode="RGB")


def measure_skyline_profile(frame_img: Image.Image, samples: int = 32) -> list[float]:
    arr = np.asarray(frame_img.convert("L"), dtype=np.float32)
    h, w = arr.shape
    ys: list[float] = []
    for i in range(samples):
        x = min(w - 1, int((i / (samples - 1)) * (w - 1)))
        col = arr[:, x]
        stone_rows = np.where(col < 170)[0]
        y_norm = float(stone_rows[0]) / h if len(stone_rows) > 0 else 0.85
        ys.append(round(max(0.32, min(0.92, y_norm)), 4))
    return ys


def render_frame_continuous(
    scenes: list[Image.Image],
    pillar_src: Image.Image,
    t: float,
    fw: int,
    fh: int,
) -> Image.Image:
    # Chapter 01 (0.00 -> 0.17): Dawn gopuram push-in -> portal into corridor
    if t < 0.17:
        p = t / 0.17
        outer = dolly_crop(scenes[0], fw, fh, zoom=math.exp(p * 0.95), anchor_x=0.525, anchor_y=0.76)
        if t >= 0.105:
            pp = smoothstep(0.105, 0.17, t)
            inner = dolly_crop(scenes[1], fw, fh, zoom=1.08, anchor_x=0.50, anchor_y=0.80)
            return portal_composite(outer, inner, pp, 0.52, 0.72, dark_rim=True)
        return outer

    # Chapter 02 (0.17 -> 0.34): Ramanathaswamy corridor walk -> portal into colonnade
    if t < 0.34:
        p = (t - 0.17) / 0.17
        outer = dolly_crop(scenes[1], fw, fh, zoom=1.08 * math.exp(p * 0.62), anchor_x=0.50, anchor_y=0.80)
        if t >= 0.275:
            pp = smoothstep(0.275, 0.34, t)
            inner = dolly_crop(scenes[2], fw, fh, zoom=1.10, anchor_x=0.43, anchor_y=0.50)
            return portal_composite(outer, inner, pp, 0.50, 0.76, dark_rim=True)
        return outer

    # Chapter 03 (0.34 -> 0.52): Sunlit colonnade walk -> portal into seaside mandapam
    if t < 0.52:
        p = (t - 0.34) / 0.18
        outer = dolly_crop(scenes[2], fw, fh, zoom=1.10 * math.exp(p * 0.55), anchor_x=0.43, anchor_y=0.50)
        if t >= 0.455:
            pp = smoothstep(0.455, 0.52, t)
            ocean0 = dolly_crop(scenes[4], fw, fh, zoom=1.18, anchor_x=0.34, anchor_y=0.50)
            inner = composite_mandapam_pillars(ocean0, pillar_src, parting=0.0, lantern_phase=0.0)
            return portal_composite(outer, inner, pp, 0.56, 0.48, dark_rim=False)
        return outer

    # Chapter 04 (0.52 -> 0.70): Seaside mandapam -> pillars physically part to reveal ocean
    if t < 0.70:
        p = (t - 0.52) / 0.18
        ocean = dolly_crop(scenes[4], fw, fh, zoom=1.18 * math.exp(p * 0.10), anchor_x=0.34, anchor_y=0.50)
        parting = smoothstep(0.55, 1.0, p)
        return composite_mandapam_pillars(ocean, pillar_src, parting=parting, lantern_phase=p)

    # Chapter 05 (0.70 -> 0.86): Open ocean horizon glide -> horizon-locked blend into dusk shore
    if t < 0.86:
        p = (t - 0.70) / 0.16
        cur = dolly_crop(scenes[4], fw, fh, zoom=1.30 * math.exp(p * 0.24), anchor_x=0.34, anchor_y=0.50)
        if t >= 0.80:
            pp = smoothstep(0.80, 0.86, t)
            nxt = dolly_crop(scenes[5], fw, fh, zoom=1.02, anchor_x=0.50, anchor_y=0.45)
            return Image.blend(cur, nxt, pp)
        return cur

    # Chapter 06 (0.86 -> 1.00): Dusk seaside approach
    p = (t - 0.86) / 0.14
    return dolly_crop(scenes[5], fw, fh, zoom=1.02 * math.exp(p * 0.28), anchor_x=0.50, anchor_y=0.48)


def main() -> None:
    scene_configs = [
        ("scene_01_gopuram.jpg", dict(saturation=0.88, contrast=1.04, brightness=0.98, split_strength=0.14)),
        ("scene_02_corridor.jpg", dict(saturation=0.44, contrast=1.14, brightness=0.74, split_strength=0.32)),
        ("scene_03_colonnade.jpg", dict(saturation=0.58, contrast=1.10, brightness=0.84, split_strength=0.26)),
        ("scene_04_mandapam.jpg", dict(saturation=0.58, contrast=1.12, brightness=0.78, split_strength=0.28)),
        ("scene_05_horizon.jpg", dict(saturation=0.50, contrast=1.08, brightness=0.80, split_strength=0.26)),
        ("scene_06_seaside.jpg", dict(saturation=0.64, contrast=1.10, brightness=0.84, split_strength=0.24)),
    ]

    scenes = [
        apply_editorial_film_lut(Image.open(SCENES_DIR / name).convert("RGB"), **kwargs)
        for name, kwargs in scene_configs
    ]
    pillar_src = scenes[3]  # Carved Kalyana Mandapa pillar

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    skyline_frames: list[list[float]] = []
    rng = np.random.default_rng(2026)

    manifest: dict = {
        "placeholder": False,
        "note": "Spatially continuous 35mm Steadicam walk WebP sprite sheets.",
        "mode": "spritesheet",
        "fps": FPS,
        "totalFrames": TOTAL_FRAMES,
        "cols": COLS,
        "rows": ROWS,
        "variants": {},
    }

    for variant_name, (fw, fh) in VARIANTS.items():
        v_dir = OUT_DIR / variant_name
        v_dir.mkdir(parents=True, exist_ok=True)
        sheets: list[str] = []

        for sheet_idx in range(TOTAL_SHEETS):
            sheet_img = Image.new("RGB", (fw * COLS, fh * ROWS), (24, 20, 17))
            for slot in range(PER_SHEET):
                frame_idx = sheet_idx * PER_SHEET + slot
                if frame_idx >= TOTAL_FRAMES:
                    break

                t = frame_idx / (TOTAL_FRAMES - 1)
                frame_img = render_frame_continuous(scenes, pillar_src, t, fw, fh)
                frame_img = add_film_grain(frame_img, rng, strength=2.6)

                if variant_name == "desktop" and t < 0.19:
                    skyline_frames.append(measure_skyline_profile(frame_img, 32))

                if variant_name == "desktop" and frame_idx == 0:
                    frame_img.save(OUT_DIR / "poster.jpg", format="JPEG", quality=90)

                col = slot % COLS
                row = slot // COLS
                sheet_img.paste(frame_img, (col * fw, row * fh))

            filename = f"{sheet_idx:03d}.webp"
            sheet_img.save(v_dir / filename, format="WEBP", quality=85, method=4)
            sheets.append(f"/frames/{variant_name}/{filename}")

        manifest["variants"][variant_name] = {
            "frameWidth": fw,
            "frameHeight": fh,
            "sheets": sheets,
        }
        print(f"Generated {len(sheets)} spatial-walk sprite sheets for {variant_name} ({fw}x{fh})")

    (OUT_DIR / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    (OUT_DIR / "hero-skyline.json").write_text(
        json.dumps({"fps": FPS, "frames": skyline_frames}, indent=2),
        encoding="utf-8",
    )
    print("Done! Spatial-continuity camera walk ready.")


if __name__ == "__main__":
    main()
