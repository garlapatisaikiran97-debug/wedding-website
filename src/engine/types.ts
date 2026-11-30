export type SequenceMode = 'spritesheet' | 'sequence';

export interface VariantConfig {
  frameWidth: number;
  frameHeight: number;
  sheets?: string[];
  frames?: string[];
}

export interface FilmManifest {
  placeholder?: boolean;
  note?: string;
  mode: SequenceMode;
  fps: number;
  totalFrames: number;
  cols?: number;
  rows?: number;
  variants: {
    desktop: VariantConfig;
    mobile?: VariantConfig;
  };
}

export interface SkylineData {
  fps: number;
  frames: number[][];
}

export interface PlayerProgress {
  loadedRatio: number;
  label: string;
  ready: boolean;
  failed: boolean;
}

export interface PlayerFrameEvent {
  time: number;
  duration: number;
  progress: number;
  frameIndex: number;
  stalled: boolean;
}
