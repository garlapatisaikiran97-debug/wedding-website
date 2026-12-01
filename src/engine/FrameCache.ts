import type { FilmManifest, VariantConfig } from './types';

export interface FrameSourceRef {
  bitmap: ImageBitmap;
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  exact: boolean;
}

export interface CacheStats {
  decodedAssets: number;
  inflightAssets: number;
  failedAssets: number;
  lastDecodeMs: number;
}

const WARM_CONCURRENCY = 6;

/**
 * Production-grade bounded rolling ImageBitmap cache supporting both WebP/AVIF
 * sprite sheets and individual frame sequences.
 *
 * - Direction-aware prefetching ahead and behind the playhead
 * - Strict bounded decoded cache with `.close()` eviction
 * - Nearest-frame fallback so fast scrubbing never flashes a blank canvas
 * - Decode timing & failure monitoring
 */
export class FrameCache {
  private readonly manifest: FilmManifest;
  private readonly variant: VariantConfig;
  private readonly urls: string[];
  private readonly cols: number;
  private readonly rows: number;
  private readonly perAsset: number;
  private readonly maxDecoded: number;
  private readonly lookAheadAssets: number;
  private readonly lookBehindAssets: number;

  private readonly decoded = new Map<number, ImageBitmap>();
  private readonly inflight = new Map<number, Promise<ImageBitmap | null>>();
  private readonly failed = new Set<number>();
  private lastDecodeMs = 0;
  private disposed = false;

  constructor(manifest: FilmManifest, variant: VariantConfig) {
    this.manifest = manifest;
    this.variant = variant;

    if (manifest.mode === 'spritesheet') {
      this.urls = (variant.sheets ?? []).map((u) => `${u}?v=${manifest.totalFrames}`);
      this.cols = manifest.cols ?? 4;
      this.rows = manifest.rows ?? 2;
      this.perAsset = this.cols * this.rows;
      this.lookAheadAssets = 6;
      this.lookBehindAssets = 3;
      this.maxDecoded = 16;
    } else {
      this.urls = (variant.frames ?? []).map((u) => `${u}?v=${manifest.totalFrames}`);
      this.cols = 1;
      this.rows = 1;
      this.perAsset = 1;
      this.lookAheadAssets = 36;
      this.lookBehindAssets = 18;
      this.maxDecoded = 64;
    }
  }

  get assetCount(): number {
    return this.urls.length;
  }

  get totalFrames(): number {
    return this.manifest.totalFrames;
  }

  getStats(): CacheStats {
    return {
      decodedAssets: this.decoded.size,
      inflightAssets: this.inflight.size,
      failedAssets: this.failed.size,
      lastDecodeMs: this.lastDecodeMs,
    };
  }

  async warmInitial(
    ratio: number,
    onProgress: (fraction: number) => void,
  ): Promise<boolean> {
    if (this.urls.length === 0) return false;

    const targetCount = Math.max(1, Math.min(this.urls.length, Math.ceil(this.urls.length * ratio)));
    let completed = 0;
    let cursor = 0;
    let anySuccess = false;

    const worker = async () => {
      while (!this.disposed) {
        const idx = cursor++;
        if (idx >= targetCount) return;
        try {
          const res = await fetch(this.urls[idx], { mode: 'cors' });
          if (res.ok) {
            await res.arrayBuffer();
            anySuccess = true;
          }
        } catch {
          // Handled per-asset during decode
        } finally {
          completed++;
          onProgress(completed / targetCount);
        }
      }
    };

    const workers = Array.from({ length: Math.min(WARM_CONCURRENCY, targetCount) }, () => worker());
    await Promise.all(workers);

    if (!anySuccess || this.disposed) return false;

    const bootstrapAssets = Math.min(this.urls.length, this.manifest.mode === 'spritesheet' ? 2 : 10);
    await Promise.all(Array.from({ length: bootstrapAssets }, (_, i) => this.ensureAsset(i)));

    if (targetCount < this.urls.length) {
      void this.backgroundWarmRemaining(targetCount);
    }

    return this.decoded.has(0);
  }

  private async backgroundWarmRemaining(startIdx: number): Promise<void> {
    let cursor = startIdx;
    const worker = async () => {
      while (!this.disposed) {
        const idx = cursor++;
        if (idx >= this.urls.length) return;
        if (this.decoded.has(idx) || this.inflight.has(idx) || this.failed.has(idx)) continue;
        try {
          const res = await fetch(this.urls[idx], { mode: 'cors' });
          if (res.ok) await res.arrayBuffer();
        } catch {
          // Non-fatal
        }
      }
    };
    await Promise.all([worker(), worker()]);
  }

  /**
   * Returns the exact decoded frame if available, or the nearest decoded
   * frame within the cache so fast scrubbing never flashes a blank canvas.
   */
  getFrame(frameIndex: number): FrameSourceRef | null {
    const clamped = Math.max(0, Math.min(this.manifest.totalFrames - 1, frameIndex));
    const assetIdx = Math.floor(clamped / this.perAsset);
    const exactBitmap = this.decoded.get(assetIdx);

    if (exactBitmap) {
      // Refresh LRU order on hit
      this.decoded.delete(assetIdx);
      this.decoded.set(assetIdx, exactBitmap);
      return this.sliceRef(exactBitmap, clamped, true);
    }

    void this.ensureAsset(assetIdx);

    // Fallback to nearest decoded asset to prevent white/blank flashes
    let bestAsset = -1;
    let bestDist = Infinity;
    for (const candidate of this.decoded.keys()) {
      const dist = Math.abs(candidate - assetIdx);
      if (dist < bestDist) {
        bestDist = dist;
        bestAsset = candidate;
      }
    }

    if (bestAsset === -1) return null;
    const fallbackBitmap = this.decoded.get(bestAsset)!;
    const fallbackFrame = Math.min(
      this.manifest.totalFrames - 1,
      bestAsset < assetIdx ? (bestAsset + 1) * this.perAsset - 1 : bestAsset * this.perAsset,
    );
    return this.sliceRef(fallbackBitmap, fallbackFrame, false);
  }

  private sliceRef(bitmap: ImageBitmap, frameIndex: number, exact: boolean): FrameSourceRef {
    const slot = frameIndex % this.perAsset;
    const col = slot % this.cols;
    const row = Math.floor(slot / this.cols);
    const sw = this.variant.frameWidth;
    const sh = this.variant.frameHeight;
    return {
      bitmap,
      sx: col * sw,
      sy: row * sh,
      sw,
      sh,
      exact,
    };
  }

  updateWindow(frameIndex: number, direction: 1 | -1 = 1): void {
    if (this.disposed || this.urls.length === 0) return;

    const currentAsset = Math.floor(
      Math.max(0, Math.min(this.manifest.totalFrames - 1, frameIndex)) / this.perAsset,
    );

    const ahead = direction >= 0 ? this.lookAheadAssets : this.lookBehindAssets;
    const behind = direction >= 0 ? this.lookBehindAssets : this.lookAheadAssets;

    const minAsset = Math.max(0, currentAsset - behind);
    const maxAsset = Math.min(this.urls.length - 1, currentAsset + ahead);

    if (this.decoded.size > this.maxDecoded) {
      for (const [idx, bmp] of this.decoded.entries()) {
        if (this.decoded.size <= this.maxDecoded) break;
        if (idx < minAsset - 1 || idx > maxAsset + 1) {
          bmp.close();
          this.decoded.delete(idx);
        }
      }
      // If still over budget (e.g. rapid scrubbing), evict oldest LRU entries
      for (const [idx, bmp] of this.decoded.entries()) {
        if (this.decoded.size <= this.maxDecoded) break;
        if (idx !== currentAsset) {
          bmp.close();
          this.decoded.delete(idx);
        }
      }
    }

    void this.ensureAsset(currentAsset);
    const span = Math.max(ahead, behind);
    for (let offset = 1; offset <= span; offset++) {
      const fwd = currentAsset + offset * direction;
      if (fwd >= 0 && fwd < this.urls.length) void this.ensureAsset(fwd);
      const bwd = currentAsset - offset * direction;
      if (bwd >= 0 && bwd < this.urls.length && offset <= behind) void this.ensureAsset(bwd);
    }
  }

  private ensureAsset(assetIdx: number): Promise<ImageBitmap | null> {
    if (this.disposed || assetIdx < 0 || assetIdx >= this.urls.length) {
      return Promise.resolve(null);
    }
    const existing = this.decoded.get(assetIdx);
    if (existing) return Promise.resolve(existing);
    if (this.failed.has(assetIdx)) return Promise.resolve(null);

    const pending = this.inflight.get(assetIdx);
    if (pending) return pending;

    const t0 = performance.now();
    const promise = (async () => {
      try {
        const res = await fetch(this.urls[assetIdx], { mode: 'cors' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const blob = await res.blob();
        if (this.disposed) return null;
        const bitmap = await createImageBitmap(blob);
        if (this.disposed) {
          bitmap.close();
          return null;
        }
        this.lastDecodeMs = Math.round((performance.now() - t0) * 10) / 10;
        this.decoded.set(assetIdx, bitmap);
        return bitmap;
      } catch {
        this.failed.add(assetIdx);
        return null;
      } finally {
        this.inflight.delete(assetIdx);
      }
    })();

    this.inflight.set(assetIdx, promise);
    return promise;
  }

  dispose(): void {
    this.disposed = true;
    for (const bmp of this.decoded.values()) {
      bmp.close();
    }
    this.decoded.clear();
    this.inflight.clear();
  }
}
