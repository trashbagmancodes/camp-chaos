// Tiny Web Audio synthesiser. No audio files: every bang, boing and ding is generated live.
export class SoundFX {
  constructor() {
    this.ctx = null; this.master = null; this.noiseBuf = null; this.muted = false; this.volume = 0.42;
  }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : this.volume;
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -16; comp.ratio.value = 5;
      this.master.connect(comp); comp.connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 1.2;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
    } catch { this.ctx = null; }
  }
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.value = m ? 0 : this.volume; }
  setVolume(v) { this.volume = v; if (this.master && !this.muted) this.master.gain.value = v; }

  _noise(dur, freq, q, gain, type = 'bandpass', sweepTo = null, delay = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(Math.max(30, sweepTo), t + dur);
    const g = this.ctx.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t); src.stop(t + dur + 0.03);
  }
  _tone(freq, dur, gain, type = 'sine', endFreq = null, delay = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
    if (endFreq) o.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + dur);
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.03);
  }

  ui() { this._tone(620, 0.05, 0.08, 'triangle', 880); }
  uiBack() { this._tone(420, 0.06, 0.07, 'triangle', 280); }
  error() { this._tone(180, 0.12, 0.12, 'square', 120); }

  shot(w, isLocal = false) {
    if (!this.ctx) return;
    const dist = isLocal ? 1 : 0.55;
    switch (w.kind) {
      case 'projectile':
        if (w.projectile === 'rocket') { this._noise(0.42, 560, 0.7, 0.48 * dist, 'bandpass', 150); this._tone(120, 0.36, 0.34 * dist, 'sine', 46); }
        else { this._noise(0.26, 420, 0.9, 0.42 * dist, 'lowpass', 170); this._tone(135, 0.2, 0.3 * dist, 'sine', 58); }
        break;
      case 'rail':
        this._tone(1900, 0.24, 0.24 * dist, 'sawtooth', 180); this._tone(320, 0.3, 0.2 * dist, 'sine', 60); this._noise(0.2, 5200, 2, 0.25 * dist, 'bandpass', 500);
        break;
      case 'chain':
        this._tone(1100, 0.08, 0.12 * dist, 'square', 340); this._noise(0.09, 3600, 3, 0.14 * dist, 'bandpass', 900);
        break;
      case 'flame':
        this._noise(0.16, 620, 0.7, 0.16, 'bandpass', 300);
        break;
      default: {
        const big = w.id === 'm82a2' || w.id === 'am9' || w.id === 'm14e7' || w.id === 'svd2';
        const heavy = w.id === 'm60e6' || w.id === 'mg39' || w.id === 'm716' || w.id === 'ak9sabre' || w.id === 'm4a6' || w.id === 'm1a3';
        const light = w.id === 'junkr40' || w.id === 'g36k' || w.id === 'ak9u' || w.id === 'uz9' || w.id === 'kr11';
        if (w.pellets > 1) {
          this._noise(0.34, 650, 0.5, 0.65 * dist, 'lowpass', 150); this._tone(100, 0.3, 0.45 * dist, 'sine', 42);
        } else if (big) {
          this._noise(0.36, 1500, 0.6, 0.6 * dist, 'bandpass', 180); this._tone(130, 0.34, 0.42 * dist, 'sine', 45);
        } else if (light) {
          this._noise(0.11, 2400, 0.9, 0.3 * dist, 'bandpass', 700); this._tone(180, 0.07, 0.16 * dist, 'square', 80);
        } else if (heavy) {
          this._noise(0.17, 1300, 0.7, 0.38 * dist, 'bandpass', 300); this._tone(150, 0.13, 0.24 * dist, 'square', 65);
        } else {
          this._noise(0.15, 1900, 0.8, 0.34 * dist, 'bandpass', 420); this._tone(170, 0.1, 0.2 * dist, 'sawtooth', 70);
        }
      }
    }
  }
  explosion(big = false) {
    this._noise(big ? 1.1 : 0.65, big ? 320 : 480, 0.6, big ? 0.85 : 0.58, 'lowpass', big ? 55 : 90);
    this._tone(big ? 82 : 110, big ? 0.85 : 0.5, big ? 0.6 : 0.38, 'sine', 30);
    if (big) { this._noise(0.7, 1600, 0.5, 0.25, 'bandpass', 200, 0.05); }
  }
  hit(head = false) { this._tone(head ? 1500 : 980, 0.055, 0.12, 'triangle', head ? 1100 : 740); }
  kill() { this._tone(880, 0.09, 0.14, 'triangle'); this._tone(1320, 0.14, 0.13, 'triangle', null, 0.07); }
  hurt() { this._noise(0.14, 260, 0.8, 0.32, 'lowpass', 120); this._tone(90, 0.14, 0.22, 'sine', 50); }
  death() { this._tone(240, 0.55, 0.28, 'sawtooth', 55); this._noise(0.4, 300, 0.7, 0.35, 'lowpass', 80); }
  pickup() { this._tone(520, 0.09, 0.12, 'square', 780); this._tone(780, 0.12, 0.12, 'triangle', 1040, 0.08); }
  reload() { this._noise(0.06, 2200, 2, 0.2, 'bandpass', 800); this._noise(0.07, 3000, 2, 0.18, 'bandpass', 1000, 0.12); }
  reloaded() { this._tone(640, 0.05, 0.1, 'square', 900); }
  jump() { this._noise(0.14, 500, 1.2, 0.12, 'bandpass', 1100); }
  land() { this._noise(0.1, 180, 0.8, 0.15, 'lowpass', 80); }
  pad() { this._tone(280, 0.28, 0.22, 'sine', 980); this._tone(420, 0.24, 0.1, 'triangle', 1380, 0.04); }
  step() { this._noise(0.045, 420, 1.0, 0.06, 'lowpass', 160); }
  streak() { this._tone(600, 0.1, 0.13, 'triangle'); this._tone(900, 0.1, 0.13, 'triangle', null, 0.09); this._tone(1200, 0.18, 0.14, 'triangle', null, 0.18); }
  respawn() { this._tone(380, 0.25, 0.14, 'triangle', 760); }
  countdown(go = false) { this._tone(go ? 880 : 440, go ? 0.32 : 0.12, 0.16, 'square'); }
  alt() { this._tone(540, 0.08, 0.12, 'square', 900); this._noise(0.07, 2500, 1.4, 0.14, 'bandpass', 900); }
  slam() { this._noise(0.34, 420, 0.7, 0.62, 'lowpass', 70); this._tone(86, 0.32, 0.52, 'sine', 34); }
  dash() { this._noise(0.18, 800, 1.2, 0.22, 'bandpass', 2600); }
  whiz() { this._noise(0.09, 3300, 4, 0.13, 'bandpass', 1400); }
  split() { this._tone(680, 0.08, 0.12, 'square', 1200); this._noise(0.1, 1200, 1.2, 0.16, 'bandpass', 600); }
  bounce() { this._tone(240, 0.05, 0.08, 'triangle', 160); }
}
