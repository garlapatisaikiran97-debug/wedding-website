import type { SkylineData } from './types';

/**
 * Computes a CSS `clip-path: polygon(...)` aligned with `object-fit: cover`
 * canvas scaling so Chapter 01 typography sits naturally behind the temple
 * gopuram silhouette as the camera pushes forward.
 */
export function computeSkylineClipPath(
  skyline: SkylineData | null,
  time: number,
  frameWidth: number,
  frameHeight: number,
  viewportWidth: number,
  viewportHeight: number,
): string | null {
  if (!skyline || skyline.frames.length === 0) return null;

  const frameIdx = Math.min(
    skyline.frames.length - 1,
    Math.max(0, Math.floor(time * skyline.fps)),
  );
  const profile = skyline.frames[frameIdx];
  if (!profile || profile.length === 0) return null;

  // Compute cover-scaling offsets in viewport coordinates
  const scale = Math.max(viewportWidth / frameWidth, viewportHeight / frameHeight);
  const drawnW = frameWidth * scale;
  const drawnH = frameHeight * scale;
  const offsetX = (viewportWidth - drawnW) * 0.5;
  const offsetY = (viewportHeight - drawnH) * 0.5;

  const points: string[] = ['0% 0%', '100% 0%'];

  for (let i = profile.length - 1; i >= 0; i--) {
    const normX = i / (profile.length - 1);
    const normY = profile[i];
    const px = ((offsetX + normX * drawnW) / viewportWidth) * 100;
    const py = ((offsetY + normY * drawnH) / viewportHeight) * 100;
    points.push(`${px.toFixed(2)}% ${Math.max(0, Math.min(100, py)).toFixed(2)}%`);
  }

  return `polygon(${points.join(', ')})`;
}
