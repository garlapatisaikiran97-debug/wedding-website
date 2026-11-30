import { FrameCache } from './FrameCache';
import type {
  FilmManifest,
  PlayerFrameEvent,
  PlayerProgress,
  SkylineData,
  VariantConfig,
} from './types';

export interface FramePlayerOptions {
  canvas: HTMLCanvasElement;
  manifestUrl: string;
  skylineUrl?: string;
  posterUrl: string;
  staticMode?: boolean;
  onProgress?: (progress: PlayerProgress) => void;
  onFrame?: (event: PlayerFrameEvent) => void;
}

/**
 * Scroll- and intent-driven frame-by-frame HTML5 Canvas animation engine.
 * Supports WebP sprite sheets, individual WebP image sequences, forward &
 * reverse scrubbing, bounded ImageBitmap caching, DPR clamping, and
 * graceful fallback when assets fail or reduced-motion is active.
 */
export class FramePlayer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly options: FramePlayerOptions;

  private variant: VariantConfig | null = null;
  private cache: FrameCache | null = null;
  private skyline: SkylineData | null = null;
  private posterImg: HTMLImageElement | null = null;

  private rafId: number | null = null;
  private lastTick = 0;
  private disposed = false;

  // Playback state
  private currentTime = 0;
  private targetTime: number | null = null;
  private duration = 12;
  private fps = 24;
  private totalFrames = 288;

  // Smooth velocity-damped playback state
  private velocity = 0;
  private lastDrawnFrame = -1;
  private stalledSince = 0;
  private isStalled = false;

  constructor(options: FramePlayerOptions) {
    this.options = options;
    this.canvas = options.canvas;
    this.ctx = this.canvas.getContext('2d', { alpha: false });
  }

  get frameWidth(): number {
    return this.variant?.frameWidth ?? 960;
  }

  get frameHeight(): number {
    return this.variant?.frameHeight ?? 540;
  }

  get totalDuration(): number {
    return this.duration;
  }

  get time(): number {
    return this.currentTime;
  }

  get skylineData(): SkylineData | null {
    return this.skyline;
  }

  async init(): Promise<void> {
    this.resize();
    await this.loadPoster();

    if (this.options.staticMode) {
      this.options.onProgress?.({
        loadedRatio: 1,
        label: 'Ready',
        ready: true,
        failed: false,
      });
      this.emitFrame();
      return;
    }

    this.options.onProgress?.({
      loadedRatio: 0.02,
      label: 'Preparing your journey…',
      ready: false,
      failed: false,
    });

    try {
      const [manifestRes, skylineRes] = await Promise.all([
        fetch(this.options.manifestUrl),
        this.options.skylineUrl ? fetch(this.options.skylineUrl).catch(() => null) : Promise.resolve(null),
      ]);

      if (!manifestRes.ok) {
        throw new Error(`Manifest HTTP ${manifestRes.status}`);
      }

      const manifest = (await manifestRes.json()) as FilmManifest;
      this.fps = manifest.fps || 24;
      this.totalFrames = manifest.totalFrames || 1;
      this.duration = Math.max(0.1, (this.totalFrames - 1) / this.fps);

      if (skylineRes && skylineRes.ok) {
        this.skyline = (await skylineRes.json()) as SkylineData;
      }

      const useMobile =
        Boolean(manifest.variants.mobile) &&
        (window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 700) &&
        window.innerWidth < 520;

      this.variant = useMobile && manifest.variants.mobile
        ? manifest.variants.mobile
        : manifest.variants.desktop;

      this.cache = new FrameCache(manifest, this.variant);

      this.options.onProgress?.({
        loadedRatio: 0.06,
        label: 'Loading the film…',
        ready: false,
        failed: false,
      });

      const ok = await this.cache.warmInitial(0.18, (fraction) => {
        const pct = 0.06 + fraction * 0.86;
        this.options.onProgress?.({
          loadedRatio: pct,
          label: pct > 0.88 ? 'Almost ready…' : 'Loading the film…',
          ready: false,
          failed: false,
        });
      });

      if (!ok) {
        throw new Error('Could not decode opening film frames');
      }

      this.drawFrame(0);
      this.cache.updateWindow(0, 1);

      this.options.onProgress?.({
        loadedRatio: 1,
        label: 'Ready',
        ready: true,
        failed: false,
      });

      this.emitFrame();
      this.startLoop();
    } catch {
      // Graceful fallback: keep poster rendered and allow full navigation & modals
      this.options.onProgress?.({
        loadedRatio: 1,
        label: 'Showing static preview',
        ready: true,
        failed: true,
      });
      this.emitFrame();
    }
  }

  resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const cssW = Math.max(1, rect.width || window.innerWidth);
    const cssH = Math.max(1, rect.height || window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);

    const targetW = Math.round(cssW * dpr);
    const targetH = Math.round(cssH * dpr);

    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
      this.lastDrawnFrame = -1;
      if (this.cache) {
        this.drawFrame(this.timeToFrame(this.currentTime));
      } else {
        this.drawPoster();
      }
    }
  }

  /**
   * Triggers smooth forward (+1) or reverse (-1) momentum with exponential
   * damping so wheel, trackpad, and touch gestures glide without lag.
   */
  intent(direction: 1 | -1, _graceMs = 700, boost = 1): void {
    if (this.options.staticMode) return;
    this.targetTime = null;
    const isTouch = window.matchMedia('(pointer: coarse)').matches;
    const baseSpeed = isTouch ? 1.15 : 1.45;
    const targetVel = direction * baseSpeed * Math.max(0.8, Math.min(2.4, boost));
    this.velocity = this.velocity * 0.45 + targetVel * 0.55;
  }

  /**
   * Smoothly scrubs or jumps to a normalized progress (0..1).
   */
  seekProgress(progress: number, immediate = false): void {
    const clamped = Math.max(0, Math.min(1, progress));
    const nextTime = clamped * this.duration;
    this.velocity = 0;

    if (immediate || this.options.staticMode) {
      this.targetTime = null;
      this.currentTime = nextTime;
      const frame = this.timeToFrame(this.currentTime);
      this.drawFrame(frame);
      this.cache?.updateWindow(frame, 1);
      this.emitFrame();
    } else {
      this.targetTime = nextTime;
    }
  }

  private startLoop(): void {
    if (this.rafId !== null) return;
    this.lastTick = performance.now();

    const tick = (now: number) => {
      if (this.disposed) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTick) / 1000));
      this.lastTick = now;

      let moved = false;
      let dir: 1 | -1 = 1;

      if (this.targetTime !== null) {
        const diff = this.targetTime - this.currentTime;
        dir = diff >= 0 ? 1 : -1;
        if (Math.abs(diff) < 0.008) {
          this.currentTime = this.targetTime;
          this.targetTime = null;
        } else {
          this.currentTime += diff * (1 - Math.exp(-10 * dt));
        }
        moved = true;
      } else if (Math.abs(this.velocity) > 0.015) {
        dir = this.velocity >= 0 ? 1 : -1;
        this.currentTime = Math.max(
          0,
          Math.min(this.duration, this.currentTime + this.velocity * dt),
        );
        this.velocity *= Math.exp(-5.2 * dt);
        if (this.currentTime <= 0 || this.currentTime >= this.duration) {
          this.velocity = 0;
        }
        moved = true;
      } else {
        this.velocity = 0;
      }

      if (moved) {
        const frame = this.timeToFrame(this.currentTime);
        if (frame !== this.lastDrawnFrame) {
          const drawn = this.drawFrame(frame);
          if (!drawn) {
            if (this.stalledSince === 0) this.stalledSince = now;
            if (now - this.stalledSince > 400 && !this.isStalled) {
              this.isStalled = true;
              this.emitFrame();
            }
          } else {
            this.stalledSince = 0;
            if (this.isStalled) this.isStalled = false;
          }
          this.cache?.updateWindow(frame, dir);
        }
        this.emitFrame();
      }

      this.rafId = requestAnimationFrame(tick);
    };

    this.rafId = requestAnimationFrame(tick);
  }

  private timeToFrame(time: number): number {
    return Math.max(
      0,
      Math.min(this.totalFrames - 1, Math.round((time / this.duration) * (this.totalFrames - 1))),
    );
  }

  private drawFrame(frameIndex: number): boolean {
    if (!this.ctx || !this.cache) return false;
    const ref = this.cache.getFrame(frameIndex);
    if (!ref) return false;

    this.drawCover(ref.bitmap, ref.sx, ref.sy, ref.sw, ref.sh);
    this.lastDrawnFrame = frameIndex;
    return true;
  }

  private drawPoster(): void {
    if (!this.ctx || !this.posterImg || !this.posterImg.complete) return;
    this.drawCover(
      this.posterImg,
      0,
      0,
      this.posterImg.naturalWidth,
      this.posterImg.naturalHeight,
    );
  }

  private drawCover(
    source: CanvasImageSource,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
  ): void {
    if (!this.ctx || sw <= 0 || sh <= 0) return;
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    const scale = Math.max(cw / sw, ch / sh);
    const dw = sw * scale;
    const dh = sh * scale;
    const dx = (cw - dw) * 0.5;
    const dy = (ch - dh) * 0.5;

    this.ctx.drawImage(source, sx, sy, sw, sh, dx, dy, dw, dh);
  }

  private loadPoster(): Promise<void> {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        this.posterImg = img;
        this.drawPoster();
        resolve();
      };
      img.onerror = () => resolve();
      img.src = this.options.posterUrl;
    });
  }

  private emitFrame(): void {
    const progress = this.duration > 0 ? this.currentTime / this.duration : 0;
    this.options.onFrame?.({
      time: this.currentTime,
      duration: this.duration,
      progress: Math.max(0, Math.min(1, progress)),
      frameIndex: this.timeToFrame(this.currentTime),
      stalled: this.isStalled,
    });
  }

  dispose(): void {
    this.disposed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.cache?.dispose();
  }
}
