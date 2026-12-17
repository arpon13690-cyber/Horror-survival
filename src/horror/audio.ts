class HorrorAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private droneRunning = false;
  private droneNodes: AudioNode[] = [];
  public muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.74;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(mute ? 0 : 0.74, this.ctx.currentTime, 0.05);
    }
  }

  public startAmbientDrone(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.droneRunning) return;

    try {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 145;

      const droneGain = ctx.createGain();
      droneGain.gain.value = 0.14;

      const osc1 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc1.frequency.value = 41.2;

      const osc2 = ctx.createOscillator();
      osc2.type = 'triangle';
      osc2.frequency.value = 43.1;

      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 0.14;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 55;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);

      osc1.connect(filter);
      osc2.connect(filter);
      filter.connect(droneGain);
      droneGain.connect(this.masterGain);

      osc1.start();
      osc2.start();
      lfo.start();

      this.droneNodes = [osc1, osc2, lfo, lfoGain, filter, droneGain];
      this.droneRunning = true;
    } catch {
      // Ignore Web Audio errors
    }
  }

  public stopAmbientDrone(): void {
    if (!this.droneRunning) return;
    this.droneNodes.forEach((n) => {
      try {
        if ('stop' in n && typeof (n as OscillatorNode).stop === 'function') {
          (n as OscillatorNode).stop();
        }
        n.disconnect();
      } catch {
        // Ignore cleanup errors
      }
    });
    this.droneNodes = [];
    this.droneRunning = false;
  }

  public playFootstep(sprinting: boolean, crouching = false): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || crouching) return;
    const now = ctx.currentTime;
    this.noiseBurst(ctx, now, 0.055, sprinting ? 460 : 320, sprinting ? 0.11 : 0.06);
  }

  public playStalkerFootstep(distance: number): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || distance > 24) return;
    const vol = Math.max(0.015, Math.min(0.32, (1 - distance / 24) * 0.34));
    const now = ctx.currentTime;
    this.tone(ctx, 74, 34, 0.16, 'triangle', vol, now);
  }

  public playHeartbeat(intensity: number): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const vol = Math.min(0.45, 0.1 + intensity * 0.35);
    const now = ctx.currentTime;
    this.tone(ctx, 64, 34, 0.12, 'sine', vol, now);
    this.tone(ctx, 56, 30, 0.14, 'sine', vol * 0.72, now + 0.16);
  }

  public playFlashlightClick(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    this.tone(ctx, 1300, 420, 0.03, 'square', 0.08, now);
  }

  public playRadarPing(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    this.tone(ctx, 980, 1480, 0.16, 'sine', 0.09, now);
    this.tone(ctx, 1480, 980, 0.25, 'sine', 0.05, now + 0.12);
  }

  public playNoteRead(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    this.noiseBurst(ctx, now, 0.12, 1600, 0.08);
    this.tone(ctx, 320, 440, 0.14, 'sine', 0.06, now + 0.04);
  }

  public playPickup(kind: 'fuse' | 'battery' | 'medkit'): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    if (kind === 'fuse') {
      this.tone(ctx, 330, 495, 0.12, 'triangle', 0.14, now);
      this.tone(ctx, 495, 660, 0.18, 'triangle', 0.12, now + 0.08);
    } else if (kind === 'battery') {
      this.tone(ctx, 420, 720, 0.12, 'sine', 0.12, now);
    } else {
      this.tone(ctx, 392, 523.25, 0.14, 'sine', 0.12, now);
      this.tone(ctx, 523.25, 659.25, 0.18, 'sine', 0.11, now + 0.1);
    }
  }

  public playLockerCreak(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    this.tone(ctx, 210, 145, 0.24, 'sawtooth', 0.06, now);
    this.tone(ctx, 95, 60, 0.12, 'triangle', 0.11, now + 0.14);
  }

  public playChaseSting(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    this.tone(ctx, 185, 640, 0.45, 'sawtooth', 0.15, now);
    this.tone(ctx, 196, 680, 0.45, 'sawtooth', 0.12, now + 0.03);
  }

  public playEnrageRoar(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    this.tone(ctx, 110, 52, 0.85, 'sawtooth', 0.22, now);
    this.tone(ctx, 165, 84, 0.75, 'triangle', 0.16, now + 0.05);
  }

  public playDamageHit(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    this.tone(ctx, 150, 32, 0.35, 'sawtooth', 0.28, now);
    this.noiseBurst(ctx, now, 0.24, 900, 0.26);
  }

  public playPowerRestored(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    this.tone(ctx, 110, 220, 0.55, 'sawtooth', 0.16, now);
    this.tone(ctx, 440, 440, 0.35, 'triangle', 0.14, now + 0.25);
  }

  public playVictory(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    this.tone(ctx, 261.63, 261.63, 0.25, 'triangle', 0.15, now);
    this.tone(ctx, 329.63, 329.63, 0.25, 'triangle', 0.15, now + 0.15);
    this.tone(ctx, 392.0, 392.0, 0.45, 'triangle', 0.16, now + 0.3);
  }

  private tone(
    ctx: AudioContext,
    startFreq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    startTime: number
  ): void {
    if (!this.masterGain) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(startFreq, startTime);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + duration);

      gain.gain.setValueAtTime(0.001, startTime);
      gain.gain.linearRampToValueAtTime(volume, startTime + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(startTime);
      osc.stop(startTime + duration + 0.02);
    } catch {
      // Ignore audio errors
    }
  }

  private noiseBurst(
    ctx: AudioContext,
    startTime: number,
    duration: number,
    cutoffHz: number,
    volume: number
  ): void {
    if (!this.masterGain) return;
    try {
      const bufferSize = Math.max(1, Math.floor(ctx.sampleRate * duration));
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
      }

      const src = ctx.createBufferSource();
      src.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = cutoffHz;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(volume, startTime);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      src.start(startTime);
    } catch {
      // Ignore audio errors
    }
  }
}

export const horrorAudio = new HorrorAudioEngine();
