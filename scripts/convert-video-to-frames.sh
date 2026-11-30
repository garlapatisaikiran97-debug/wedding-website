#!/usr/bin/env bash
set -euo pipefail

# Usage:
#   ./scripts/convert-video-to-frames.sh path/to/film.mp4 [spritesheet|sequence]

INPUT_VIDEO="${1:?Usage: $0 <input-video> [spritesheet|sequence]}"
MODE="${2:-spritesheet}"
FPS="${FPS:-24}"
COLS="${COLS:-4}"
ROWS="${ROWS:-2}"
QUALITY="${QUALITY:-82}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OUT_DIR="${SCRIPT_DIR}/../public/frames"
mkdir -p "$OUT_DIR"

ffmpeg -y -i "$INPUT_VIDEO" -vframes 1 -q:v 3 "${OUT_DIR}/poster.jpg"

export_variant() {
  local name="$1" w="$2" h="$3"
  local vdir="${OUT_DIR}/${name}"
  rm -rf "$vdir"
  mkdir -p "$vdir"

  local filter="fps=${FPS},scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h}"
  if [[ "$MODE" == "spritesheet" ]]; then
    ffmpeg -y -i "$INPUT_VIDEO" -vf "${filter},tile=${COLS}x${ROWS}" \
      -c:v libwebp -quality "$QUALITY" -compression_level 4 "${vdir}/%03d.webp"
  else
    ffmpeg -y -i "$INPUT_VIDEO" -vf "$filter" \
      -c:v libwebp -quality "$QUALITY" -compression_level 4 "${vdir}/frame_%04d.webp"
  fi
}

export_variant "desktop" 960 540
export_variant "mobile" 540 960

python3 - "$OUT_DIR" "$MODE" "$FPS" "$COLS" "$ROWS" <<'PY'
import json, sys
from pathlib import Path

out_dir, mode, fps, cols, rows = Path(sys.argv[1]), sys.argv[2], int(sys.argv[3]), int(sys.argv[4]), int(sys.argv[5])
desktop_files = sorted((out_dir / "desktop").glob("*.webp"))
mobile_files = sorted((out_dir / "mobile").glob("*.webp"))

if mode == "spritesheet":
    manifest = {
        "placeholder": False,
        "mode": "spritesheet",
        "fps": fps,
        "totalFrames": len(desktop_files) * cols * rows,
        "cols": cols,
        "rows": rows,
        "variants": {
            "desktop": {"frameWidth": 960, "frameHeight": 540, "sheets": [f"/frames/desktop/{p.name}" for p in desktop_files]},
            "mobile": {"frameWidth": 540, "frameHeight": 960, "sheets": [f"/frames/mobile/{p.name}" for p in mobile_files]},
        },
    }
else:
    manifest = {
        "placeholder": False,
        "mode": "sequence",
        "fps": fps,
        "totalFrames": len(desktop_files),
        "variants": {
            "desktop": {"frameWidth": 960, "frameHeight": 540, "frames": [f"/frames/desktop/{p.name}" for p in desktop_files]},
            "mobile": {"frameWidth": 540, "frameHeight": 960, "frames": [f"/frames/mobile/{p.name}" for p in mobile_files]},
        },
    }

(out_dir / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
print(f"Updated {out_dir / 'manifest.json'} ({mode}, {manifest['totalFrames']} frames)")
PY
