class TacticalAudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
    this.volume = 0.8;
  }

  init() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.ctx.destination);
      this._buildNoiseBuffer();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  setVolume(percent) {
    this.volume = Math.max(0, Math.min(1, percent / 100));
    if (this.master) this.master.gain.value = this.volume;
  }

  _buildNoiseBuffer() {
    const sampleRate = this.ctx.sampleRate;
    const len = sampleRate * 1.2;
    const buffer = this.ctx.createBuffer(1, len, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
  }

  playShoot(weaponId, distance = 0, pan = 0) {
    if (!this.ctx || this.volume <= 0) return;
    const now = this.ctx.currentTime;
    const atten = Math.max(0, 1 - distance / 52);
    if (atten <= 0.03) return;

    const out = this.ctx.createGain();
    out.gain.value = atten;

    if (this.ctx.createStereoPanner) {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, pan));
      out.connect(panner);
      panner.connect(this.master);
    } else {
      out.connect(this.master);
    }

    if (weaponId === 'karambit') {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1600, now);
      bp.frequency.exponentialRampToValueAtTime(420, now + 0.14);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.35, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      src.connect(bp); bp.connect(g); g.connect(out);
      src.start(now); src.stop(now + 0.17);
      return;
    }

    const cfg = {
      m4a1: { freq: 1150, q: 1.1, decay: 0.16, punch: 140, gain: 0.65 },
      mp7:  { freq: 1750, q: 1.5, decay: 0.10, punch: 185, gain: 0.50 },
      awm:  { freq: 620,  q: 0.7, decay: 0.42, punch: 85,  gain: 0.95 },
      glock:{ freq: 1450, q: 1.3, decay: 0.12, punch: 165, gain: 0.52 }
    }[weaponId] || { freq: 1150, q: 1.1, decay: 0.16, punch: 140, gain: 0.6 };

    // Crack noise layer
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(cfg.freq, now);
    filter.frequency.exponentialRampToValueAtTime(220, now + cfg.decay);
    filter.Q.value = cfg.q;

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(cfg.gain, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + cfg.decay);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(out);
    noise.start(now);
    noise.stop(now + cfg.decay + 0.02);

    // Sub punch thump
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(cfg.punch, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.09);

    const oGain = this.ctx.createGain();
    oGain.gain.setValueAtTime(cfg.gain * 0.9, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.10);

    osc.connect(oGain);
    oGain.connect(out);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  playHit(isHeadshot) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    if (isHeadshot) {
      // Classic metallic headshot DING
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1480, now);
      osc.frequency.exponentialRampToValueAtTime(980, now + 0.18);
      g.gain.setValueAtTime(0.55, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    } else {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(620, now);
      osc.frequency.exponentialRampToValueAtTime(210, now + 0.06);
      g.gain.setValueAtTime(0.32, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    }
    osc.connect(g); g.connect(this.master);
    osc.start(now); osc.stop(now + 0.24);
  }

  playKill(isHeadshot, streak = 1) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const base = isHeadshot ? 880 : 660;
    const notes = streak >= 2 ? [base, base * 1.25, base * 1.5] : [base, base * 1.25];
    notes.forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.value = freq;
      const t = now + i * 0.07;
      g.gain.setValueAtTime(0.16, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(g); g.connect(this.master);
      osc.start(t); osc.stop(t + 0.15);
    });
  }

  playReload() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    [0, 0.28, 0.55].forEach((offset, idx) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.value = idx === 1 ? 320 : 540;
      const t = now + offset;
      g.gain.setValueAtTime(0.12, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
      osc.connect(g); g.connect(this.master);
      osc.start(t); osc.stop(t + 0.06);
    });
  }

  playDryFire() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.value = 920;
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
    osc.connect(g); g.connect(this.master);
    osc.start(now); osc.stop(now + 0.035);
  }

  playFootstep() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 260;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    src.connect(lp); lp.connect(g); g.connect(this.master);
    src.start(now); src.stop(now + 0.08);
  }

  playDamage() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(45, now + 0.14);
    g.gain.setValueAtTime(0.45, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g); g.connect(this.master);
    osc.start(now); osc.stop(now + 0.17);
  }

  playClick() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.value = 840;
    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
    osc.connect(g); g.connect(this.master);
    osc.start(now); osc.stop(now + 0.04);
  }
}

export const audioEngine = new TacticalAudioEngine();
