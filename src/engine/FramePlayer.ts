import { FrameCache, type CacheStats } from './FrameCache';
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
 * Pure ScrollTrigger-driven HTML5 Canvas frame renderer.
 *
 * Accepts normalized scroll progress (0..1) from GSAP ScrollTrigger and maps it
 * cleanly onto `0..totalFrames-1` inside a single `requestAnimationFrame` loop,
 * with zero competing wheel/touch listeners.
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
  private disposed = false;

  private progress = 0;
  private direction: 1 | -1 = 1;
  private duration = 12;
  private fps = 24;
  private totalFrames = 288;

  private needsRender = false;
  private lastExactFrame = -1;
  private stalledSince = 0;
  private isStalled = false;

  constructor(options: FramePlayerOptions) {
    this.options = options;
    this.canvas = options.canvas;
    this.ctx = this.canvas.getContext('2d', { alpha: false });
  }

  get frameWidth(): number {
    return this.variant?.frameWidth ?? 1280;
  }

  get frameHeight(): number {
    return this.variant?.frameHeight ?? 720;
  }

  get totalDuration(): number {
    return this.duration;
  }

  get skylineData(): SkylineData | null {
    return this.skyline;
  }

  getCacheStats(): CacheStats | null {
    return this.cache?.getStats() ?? null;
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
      this.emitFrame(0);
      return;
    }

    this.options.onProgress?.({
      loadedRatio: 0.04,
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
        (window.innerWidth < 700 || window.innerHeight > window.innerWidth * 1.15);

      this.variant =
        useMobile && manifest.variants.mobile
          ? manifest.variants.mobile
          : manifest.variants.desktop;

      this.cache = new FrameCache(manifest, this.variant);

      this.options.onProgress?.({
        loadedRatio: 0.10,
        label: 'Loading the film…',
        ready: false,
        failed: false,
      });

      const ok = await this.cache.warmInitial(0.18, (fraction) => {
        const pct = 0.10 + fraction * 0.85;
        this.options.onProgress?.({
          loadedRatio: pct,
          label: pct > 0.85 ? 'Almost ready…' : 'Loading the film…',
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

      this.emitFrame(0);
      this.startLoop();
    } catch {
      this.options.onProgress?.({
        loadedRatio: 1,
        label: 'Showing static preview',
        ready: true,
        failed: true,
      });
      this.emitFrame(0);
    }
  }

  /**
   * Called by GSAP ScrollTrigger on every scrubbed progress update.
   */
  setProgress(progress: number, direction: 1 | -1 = 1): void {
    const clamped = Math.max(0, Math.min(1, progress));
    this.progress = clamped;
    this.direction = direction;
    this.needsRender = true;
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
      this.lastExactFrame = -1;
      if (this.cache) {
        this.drawFrame(this.progressToFrame(this.progress));
      } else {
        this.drawPoster();
      }
    }
  }

  private startLoop(): void {
    if (this.rafId !== null) return;

    const tick = (now: number) => {
      if (this.disposed) return;

      const targetFrame = this.progressToFrame(this.progress);
      if (this.needsRender || (this.lastExactFrame !== targetFrame && this.cache)) {
        const exact = this.drawFrame(targetFrame);
        this.cache?.updateWindow(targetFrame, this.direction);

        if (!exact) {
          if (this.stalledSince === 0) this.stalledSince = now;
          if (now - this.stalledSince > 450 && !this.isStalled) {
            this.isStalled = true;
            this.emitFrame(targetFrame);
          }
        } else {
          this.stalledSince = 0;
          if (this.isStalled) this.isStalled = false;
        }

        if (this.needsRender) {
          this.needsRender = false;
          this.emitFrame(targetFrame);
        }
      }

      this.rafId = requestAnimationFrame(tick);
    };

    this.rafId = requestAnimationFrame(tick);
  }

  private progressToFrame(progress: number): number {
    return Math.max(0, Math.min(this.totalFrames - 1, Math.round(progress * (this.totalFrames - 1))));
  }

  private drawFrame(frameIndex: number): boolean {
    if (!this.ctx || !this.cache) return false;
    const ref = this.cache.getFrame(frameIndex);
    if (!ref) return false;

    this.drawCover(ref.bitmap, ref.sx, ref.sy, ref.sw, ref.sh);
    if (ref.exact) {
      this.lastExactFrame = frameIndex;
    }
    return ref.exact;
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

  private emitFrame(frameIndex: number): void {
    const time = this.progress * this.duration;
    this.options.onFrame?.({
      time,
      duration: this.duration,
      progress: this.progress,
      frameIndex,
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
