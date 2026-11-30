# Shot Production Plan & 4K Asset Import Specification

This document defines the missing master video assets required to elevate the local demonstration from the current **12-second (288-frame)** sequence into a true **44-second (1,056-frame @ 24 FPS)** dual-orientation cinematic wedding film.

---

## 1. Master Delivery Specifications

| Deliverable | Source Master | Exported Frame Size | Aspect Ratio | Frame Rate | Duration | Total Frames | Format |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Desktop Sequence** | 4K (`3840 × 2160`) ProRes / H.265 | **1920 × 1080** | 16:9 Landscape | 24 FPS | 44s | 1,056 | WebP (`q=88`) or AVIF |
| **Mobile Sequence** | 4K (`2160 × 3840`) Dedicated Portrait | **1080 × 1920** | 9:16 Portrait | 24 FPS | 44s | 1,056 | WebP (`q=88`) or AVIF |
| **Poster Still** | Frame 0 of Desktop Master | 1920 × 1080 | 16:9 | — | — | 1 | JPEG (`q=92`) |

> **Important:** Mobile (`1080 × 1920`) must be filmed or framed as a dedicated vertical composition — never center-cropped from the 16:9 desktop master.

---

## 2. Six-Scene Continuous Shot Breakdown (44s Total @ 24 FPS)

| Chapter | Time Window | Frames | Camera Movement & Subject | Lighting & Color Grade |
| :--- | :--- | :--- | :--- | :--- |
| **01 · The Beginning** | `0.0s – 7.5s` | `0 – 179` | **Slow Gimbal Dolly / Push-In**: Exterior establishing shot of the Rameswaram temple gopuram rising into the lower 55% of frame, leaving clean dawn sky above for couple typography. | Pre-dawn warm ivory sky, soft golden rim light on weathered sandstone. |
| **02 · The Blessing** | `7.5s – 15.0s` | `180 – 359` | **Smooth Forward Tracking**: Moving inside the carved granite temple corridor past glowing brass oil lamps (diyas) and drifting incense smoke. | Deep charcoal shadows, warm amber practical lamp highlights (`2700K`). |
| **03 · The Light** | `15.0s – 23.0s` | `360 – 551` | **Macro-to-Reveal Tracking**: Intimate wedding preparations — fresh jasmine garlands, Kanjeevaram silk folds, gold bangles, and brass lamps catching morning sunbeams. | Directional golden morning shafts, soft natural film halation. |
| **04 · The Gathering** | `23.0s – 31.0s` | `552 – 743` | **Gentle Crane / Arc**: Heritage courtyard dressed with marigolds, warm hanging lanterns, and quiet table settings before guests arrive. | Warm twilight lantern glow, muted marigold and antique gold palette. |
| **05 · The Horizon** | `31.0s – 38.0s` | `744 – 911` | **Cinematic Aerial / Drone Glide**: Low-altitude glide over the Rameswaram coastline and gentle rolling waves toward the open horizon. | Golden-blue hour sea mist, clean upper sky for top-aligned text. |
| **06 · The Promise** | `38.0s – 44.0s` | `912 – 1055` | **Slow Push-In / Settle**: Seaside stone mandapam with glowing traditional lamps framing the calm ocean at dusk. | Deep twilight charcoal-slate water, warm champagne-gold lamp glow. |

---

## 3. Importing Replacement Footage into the Website

Once both 4K masters are exported (`desktop_4k.mp4` and `mobile_4k.mp4`), run:

```powershell
.\scripts\convert-video-to-frames.ps1 `
  -DesktopVideo "path\to\desktop_4k.mp4" `
  -MobileVideo  "path\to\mobile_4k.mp4" `
  -Fps 24 `
  -DesktopWidth 1920 -DesktopHeight 1080 `
  -MobileWidth 1080  -MobileHeight 1920 `
  -Codec webp -Mode spritesheet
```

This automatically updates `public/frames/desktop/`, `public/frames/mobile/`, `public/frames/poster.jpg`, and `public/frames/manifest.json`. The ScrollTrigger + Canvas engine adapts automatically to the new frame count, duration, and resolution with no code changes required.
