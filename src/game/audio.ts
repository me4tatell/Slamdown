export class SoundEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private crowdGain: GainNode | null = null;
  private crowdFilter: BiquadFilterNode | null = null;
  private musicGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private unlocked = false;
  private musicTimer: number | null = null;
  private musicStep = 0;
  private musicPlaying = false;
  private crowdTarget = 0.04;

  public isMuted(): boolean {
    return this.muted;
  }

  public unlock(): void {
    if (this.unlocked && this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.72;
      master.connect(ctx.destination);
      this.master = master;

      const sfx = ctx.createGain();
      sfx.gain.value = 0.9;
      sfx.connect(master);
      this.sfxGain = sfx;

      const music = ctx.createGain();
      music.gain.value = 0.14;
      music.connect(master);
      this.musicGain = music;

      // Build reusable 2-second filtered noise buffer
      const length = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buf.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.95 * b2 + white * 0.048;
        data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.12) * 2.2));
      }
      this.noiseBuffer = buf;

      // Continuous stadium crowd rumble bed
      const crowdSrc = ctx.createBufferSource();
      crowdSrc.buffer = buf;
      crowdSrc.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 620;
      filter.Q.value = 0.7;

      const cGain = ctx.createGain();
      cGain.gain.value = 0.035;

      crowdSrc.connect(filter);
      filter.connect(cGain);
      cGain.connect(master);
      crowdSrc.start();

      this.crowdFilter = filter;
      this.crowdGain = cGain;
      this.unlocked = true;

      if (this.musicPlaying) {
        this.startGrooveLoop();
      }
    } catch {
      // Ignore if audio API blocked
    }
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(mute ? 0 : 0.72, this.ctx.currentTime, 0.02);
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public setMusicActive(active: boolean): void {
    this.musicPlaying = active;
    if (active && this.unlocked) {
      this.startGrooveLoop();
    } else if (!active && this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  public setCrowdBase(level: number): void {
    this.crowdTarget = Math.max(0.02, Math.min(0.24, level));
    if (this.crowdGain && this.ctx) {
      this.crowdGain.gain.setTargetAtTime(this.crowdTarget, this.ctx.currentTime, 0.35);
    }
  }

  /** Sudden crowd roar pop after a slam, reversal, taunt, or near-fall */
  public crowdPop(intensity = 0.55, duration = 1.0): void {
    if (!this.ctx || !this.crowdGain || !this.crowdFilter || this.muted) return;
    const now = this.ctx.currentTime;
    const peak = Math.min(0.42, this.crowdTarget + intensity * 0.28);
    this.crowdGain.gain.cancelScheduledValues(now);
    this.crowdGain.gain.setValueAtTime(this.crowdGain.gain.value, now);
    this.crowdGain.gain.linearRampToValueAtTime(peak, now + 0.08);
    this.crowdGain.gain.exponentialRampToValueAtTime(
      Math.max(0.025, this.crowdTarget),
      now + duration
    );

    this.crowdFilter.frequency.cancelScheduledValues(now);
    this.crowdFilter.frequency.setValueAtTime(this.crowdFilter.frequency.value, now);
    this.crowdFilter.frequency.linearRampToValueAtTime(980 + intensity * 480, now + 0.1);
    this.crowdFilter.frequency.exponentialRampToValueAtTime(620, now + duration);
  }

  /** Classic metallic pro-wrestling ring bell */
  public playBell(rings = 1): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    for (let r = 0; r < rings; r++) {
      const t = now + r * 0.21;
      const partials = [
        { freq: 880, gain: 0.24, decay: 0.95 },
        { freq: 1318, gain: 0.16, decay: 0.72 },
        { freq: 1975, gain: 0.14, decay: 0.58 },
        { freq: 2793, gain: 0.09, decay: 0.4 },
      ];
      for (const p of partials) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(p.freq, t);
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(p.gain, t + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0008, t + p.decay);
        osc.connect(g);
        g.connect(this.sfxGain);
        osc.start(t);
        osc.stop(t + p.decay + 0.05);
      }
    }
  }

  /** Punch / slap / heavy hit */
  public playHit(heavy = false, comboStep = 0): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;

    // Low punch body thump
    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = 'sine';
    const baseFreq = heavy ? 135 : 165 + comboStep * 20;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(heavy ? 36 : 48, now + (heavy ? 0.16 : 0.11));
    og.gain.setValueAtTime(heavy ? 0.52 : 0.36, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.18 : 0.12));
    osc.connect(og);
    og.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.2);

    // Crisp slap transient
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(heavy ? 1100 : 1650 + comboStep * 180, now);
    filter.Q.value = 1.1;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(heavy ? 0.55 : 0.4, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.11 : 0.075));
    noise.connect(filter);
    filter.connect(ng);
    ng.connect(this.sfxGain);
    noise.start(now, Math.random() * 0.8, 0.14);
  }

  /** Massive hollow ring-canvas slam boom */
  public playSlam(intensity = 1.0): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;

    // Sub-bass mat drop
    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(118, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.34 * intensity);
    og.gain.setValueAtTime(Math.min(0.85, 0.62 * intensity), now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.38 * intensity);
    osc.connect(og);
    og.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.42 * intensity);

    // Wooden plywood resonance punch
    const osc2 = this.ctx.createOscillator();
    const og2 = this.ctx.createGain();
    osc2.type = 'square';
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(240, now);
    osc2.frequency.setValueAtTime(84, now);
    osc2.frequency.exponentialRampToValueAtTime(42, now + 0.14);
    og2.gain.setValueAtTime(0.24 * intensity, now);
    og2.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc2.connect(lp);
    lp.connect(og2);
    og2.connect(this.sfxGain);
    osc2.start(now);
    osc2.stop(now + 0.22);

    // Canvas rattle burst
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(720, now);
    filt.frequency.exponentialRampToValueAtTime(180, now + 0.26);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.58 * intensity, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    noise.connect(filt);
    filt.connect(ng);
    ng.connect(this.sfxGain);
    noise.start(now, Math.random() * 0.7, 0.32);
  }

  /** Metallic steel chair CLANG! */
  public playChairClang(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const freqs = [412, 687, 1043, 1520, 2190];
    for (let i = 0; i < freqs.length; i++) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = i % 2 === 0 ? 'square' : 'sawtooth';
      osc.frequency.setValueAtTime(freqs[i], now);
      osc.frequency.exponentialRampToValueAtTime(freqs[i] * 0.94, now + 0.38);
      g.gain.setValueAtTime(0.11, now);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.32 - i * 0.03);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.4);
    }
    this.playHit(true, 2);
  }

  /** Swing air whoosh */
  public playWhoosh(pitch = 1): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(360 * pitch, now);
    f.frequency.exponentialRampToValueAtTime(1150 * pitch, now + 0.07);
    f.frequency.exponentialRampToValueAtTime(240 * pitch, now + 0.14);
    f.Q.value = 1.6;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.01, now);
    g.gain.linearRampToValueAtTime(0.18, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    noise.connect(f);
    f.connect(g);
    g.connect(this.sfxGain);
    noise.start(now, Math.random(), 0.16);
  }

  /** Ring rope spring bounce twang */
  public playRopeBounce(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(155, now);
    osc.frequency.linearRampToValueAtTime(88, now + 0.06);
    osc.frequency.linearRampToValueAtTime(132, now + 0.14);
    osc.frequency.exponentialRampToValueAtTime(76, now + 0.24);
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  /** Blocked strike dull thud */
  public playBlock(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 420;
    osc.frequency.setValueAtTime(180, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.08);
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(lp);
    lp.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  /** Crisp PS1 reversal chime! */
  public playReversal(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const t = now + idx * 0.04;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 2600;
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.18, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(lp);
      lp.connect(g);
      g.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.24);
    });
    this.crowdPop(0.7, 1.1);
  }

  /** Finisher stock earned chime */
  public playSpecialReady(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((f, i) => {
      if (!this.ctx || !this.sfxGain) return;
      const t = now + i * 0.045;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.16, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.28);
    });
  }

  /** Dramatic SLAMDOWN! finisher activation boom & sting */
  public playFinisherSting(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    // Heavy sub drop
    const sub = this.ctx.createOscillator();
    const sg = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(160, now);
    sub.frequency.exponentialRampToValueAtTime(32, now + 0.45);
    sg.gain.setValueAtTime(0.7, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    sub.connect(sg);
    sg.connect(this.sfxGain);
    sub.start(now);
    sub.stop(now + 0.5);

    // Attitude-era brassy power chord
    const chord = [146.83, 220, 293.66, 440]; // D5 power chord
    chord.forEach((f) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      const lp = this.ctx.createBiquadFilter();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, now);
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(2200, now);
      lp.frequency.exponentialRampToValueAtTime(520, now + 0.42);
      g.gain.setValueAtTime(0.11, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.44);
      osc.connect(lp);
      lp.connect(g);
      g.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.46);
    });
    this.crowdPop(0.95, 1.8);
  }

  /** Referee mat slap + rising count stinger */
  public playPinCount(count: number): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    this.playHit(false, count - 1);
    const now = this.ctx.currentTime;
    const freq = count === 1 ? 261.6 : count === 2 ? 329.6 : 523.25;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (count === 3 ? 0.45 : 0.2));
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.48);
    if (count === 2) this.crowdPop(0.6, 0.8);
    if (count === 3) {
      this.crowdPop(1.0, 2.2);
      setTimeout(() => this.playBell(3), 180);
    }
  }

  /** Explosive pyro launch pop */
  public playPyro(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.setValueAtTime(420, now);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
    noise.connect(f);
    f.connect(g);
    g.connect(this.sfxGain);
    noise.start(now, 0, 0.7);
  }

  /** Subtle punchy driving late-90s drop-D arena rock riff */
  private startGrooveLoop(): void {
    if (this.musicTimer !== null) return;
    // 136 BPM -> 16th note ~110ms, 8th note ~220ms
    const bassPattern = [
      73.42, 0, 73.42, 87.31, 73.42, 0, 69.3, 65.41,
      73.42, 0, 73.42, 110.0, 98.0, 87.31, 65.41, 0,
    ];
    this.musicTimer = window.setInterval(() => {
      if (!this.ctx || !this.musicGain || !this.musicPlaying || this.muted) return;
      if (this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const step = this.musicStep % 16;
      this.musicStep++;

      const freq = bassPattern[step];
      if (freq > 0) {
        const osc = this.ctx.createOscillator();
        const lp = this.ctx.createBiquadFilter();
        const g = this.ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, now);
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(460, now);
        lp.frequency.exponentialRampToValueAtTime(160, now + 0.14);
        g.gain.setValueAtTime(0.28, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
        osc.connect(lp);
        lp.connect(g);
        g.connect(this.musicGain);
        osc.start(now);
        osc.stop(now + 0.19);
      }

      // Kick drum on 0, 4, 8, 10, 12
      if (step === 0 || step === 4 || step === 8 || step === 10 || step === 12) {
        const kick = this.ctx.createOscillator();
        const kg = this.ctx.createGain();
        kick.type = 'sine';
        kick.frequency.setValueAtTime(125, now);
        kick.frequency.exponentialRampToValueAtTime(40, now + 0.09);
        kg.gain.setValueAtTime(0.45, now);
        kg.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
        kick.connect(kg);
        kg.connect(this.musicGain);
        kick.start(now);
        kick.stop(now + 0.12);
      }

      // Crisp snare on 2, 6, 10? Classic rock backbeat on 4, 12 (2 & 4 in half time -> steps 4, 12)
      if ((step === 4 || step === 12) && this.noiseBuffer) {
        const sn = this.ctx.createBufferSource();
        sn.buffer = this.noiseBuffer;
        const hp = this.ctx.createBiquadFilter();
        hp.type = 'bandpass';
        hp.frequency.value = 1400;
        const sg = this.ctx.createGain();
        sg.gain.setValueAtTime(0.24, now);
        sg.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
        sn.connect(hp);
        hp.connect(sg);
        sg.connect(this.musicGain);
        sn.start(now, Math.random() * 0.5, 0.1);
      }
    }, 116);
  }

  public destroy(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
