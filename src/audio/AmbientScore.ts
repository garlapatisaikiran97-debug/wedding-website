/**
 * Gentle, zero-dependency Web Audio API ambient soundscape:
 * combines a warm tanpura-inspired drone (Sa–Pa–Sa) with soft,
 * slowly swelling ocean waves for the Rameswaram journey.
 */
export class AmbientScore {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private playing = false;
  private nodes: AudioNode[] = [];

  get isPlaying(): boolean {
    return this.playing;
  }

  async toggle(): Promise<boolean> {
    if (this.playing) {
      this.pause();
      return false;
    }
    await this.play();
    return true;
  }

  async play(): Promise<void> {
    if (this.playing) return;
    if (!this.ctx) {
      this.setupGraph();
    }
    if (!this.ctx || !this.masterGain) return;

    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }

    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now);
    this.masterGain.gain.linearRampToValueAtTime(0.18, now + 1.2);
    this.playing = true;
  }

  pause(): void {
    if (!this.playing || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now);
    this.masterGain.gain.linearRampToValueAtTime(0.0001, now + 0.5);
    this.playing = false;
  }

  private setupGraph(): void {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const master = ctx.createGain();
    master.gain.value = 0.0001;
    master.connect(ctx.destination);

    // 1. Warm Tanpura Drone (C3 = 130.81 Hz, G3 = 196.00 Hz, C4 = 261.63 Hz)
    const droneFilter = ctx.createBiquadFilter();
    droneFilter.type = 'lowpass';
    droneFilter.frequency.value = 420;
    droneFilter.Q.value = 0.7;

    const droneGain = ctx.createGain();
    droneGain.gain.value = 0.35;
    droneFilter.connect(droneGain);
    droneGain.connect(master);

    const freqs = [130.81, 196.0, 261.63];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx === 1 ? 'triangle' : 'sine';
      osc.frequency.value = f;
      osc.detune.value = (idx - 1) * 3.5;

      const g = ctx.createGain();
      g.gain.value = idx === 0 ? 0.45 : idx === 1 ? 0.25 : 0.16;
      osc.connect(g);
      g.connect(droneFilter);
      osc.start();
      this.nodes.push(osc, g);
    });

    // 2. Soft Ocean Waves (filtered noise + slow 0.11 Hz tide LFO)
    const bufferSize = ctx.sampleRate * 4;
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.02 * white) / 1.02;
      data[i] = lastOut * 2.2;
    }

    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuffer;
    noiseSrc.loop = true;

    const waveFilter = ctx.createBiquadFilter();
    waveFilter.type = 'lowpass';
    waveFilter.frequency.value = 320;

    const waveLfo = ctx.createOscillator();
    waveLfo.type = 'sine';
    waveLfo.frequency.value = 0.11;
    const waveLfoGain = ctx.createGain();
    waveLfoGain.gain.value = 160;
    waveLfo.connect(waveLfoGain);
    waveLfoGain.connect(waveFilter.frequency);

    const waveGain = ctx.createGain();
    waveGain.gain.value = 0.55;

    noiseSrc.connect(waveFilter);
    waveFilter.connect(waveGain);
    waveGain.connect(master);

    noiseSrc.start();
    waveLfo.start();

    this.nodes.push(droneFilter, droneGain, noiseSrc, waveFilter, waveLfo, waveLfoGain, waveGain, master);
    this.ctx = ctx;
    this.masterGain = master;
  }

  dispose(): void {
    this.playing = false;
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.masterGain = null;
    this.nodes = [];
  }
}
