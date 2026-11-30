# Rohit & Srushti — Rameswaram (Cinematic Wedding Invitation)

A local frontend demonstration of an editorial, frame-by-frame Canvas wedding invitation experience for **Rohit & Srushti** in **Rameswaram, Tamil Nadu** (**10–11 December 2026**).

> **Note on Placeholder Media & Local RSVP:**
> - The frames in `public/frames/` are **atmospheric procedural placeholder WebP sprite sheets** generated for this demonstration (`"placeholder": true` in `public/frames/manifest.json`). They are designed to be replaced with real cinematic footage.
> - The RSVP form saves responses to browser `localStorage` (`rohit-srushti-rsvp-preview-v1`) as a local preview only. No backend or external API is connected.

---

## Quick Start

```bash
npm install
npm run dev
```

To typecheck and create a production bundle:

```bash
npm run build
npm run preview
```

---

## Architecture Overview

- **`src/engine/FramePlayer.ts`** — Frame-by-frame HTML5 `<canvas>` rendering engine (`getContext('2d', { alpha: false })`) with cover-scaling, DPR clamping, smooth forward/reverse intent-driven playback, direct scrollbar scrubbing, poster fallback, and graceful degradation on media failure or `prefers-reduced-motion`.
- **`src/engine/FrameCache.ts`** — Bounded rolling `ImageBitmap` cache supporting both **WebP sprite sheets** (`mode: "spritesheet"`) and **individual WebP frames** (`mode: "sequence"`). Preloads an initial window into HTTP cache, prefetches ahead/behind in the active scroll direction, and calls `.close()` on evicted bitmaps to keep memory bounded.
- **`src/engine/SkylineMask.ts`** — Computes a dynamic CSS `clip-path: polygon(...)` from `public/frames/hero-skyline.json` aligned with `object-fit: cover` canvas scaling so Chapter 01 typography sits naturally behind the temple gopuram silhouette.
- **`src/data/wedding.ts`** — Editable demonstration wedding data (couple names, dates, chapters, event schedule, venues, and RFC 5545 `.ics` calendar builder).
- **`src/ui/DialogController.ts`** — Native `<dialog>` modals for **Wedding Details** (including `.ics` "Save the dates" download) and **RSVP** (LocalStorage persistence with local-preview notice).

---

## Replacing Placeholder Footage with Real Video

Both `spritesheet` (recommended for fewer HTTP requests) and `sequence` (individual WebP frames) modes are supported.

### Windows (PowerShell + FFmpeg)

```powershell
# Export optimized 4x2 WebP sprite sheets (desktop 960x540, mobile 540x960) + poster.jpg + manifest.json
.\scripts\convert-video-to-frames.ps1 -InputVideo "path\to\your-film.mp4" -Mode spritesheet

# Or export individual WebP frames:
.\scripts\convert-video-to-frames.ps1 -InputVideo "path\to\your-film.mp4" -Mode sequence
```

### macOS / Linux (Bash + FFmpeg)

```bash
chmod +x scripts/convert-video-to-frames.sh
./scripts/convert-video-to-frames.sh path/to/your-film.mp4 spritesheet
```

Both scripts automatically generate:
- `public/frames/poster.jpg`
- `public/frames/desktop/*.webp`
- `public/frames/mobile/*.webp`
- `public/frames/manifest.json`

To regenerate the atmospheric placeholder frames at any time:

```bash
npm run frames:placeholder
```
