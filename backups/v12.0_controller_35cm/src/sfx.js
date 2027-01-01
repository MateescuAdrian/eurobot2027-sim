// Synthesized Web Audio SFX Engine (Zero external audio files!)
export class SoundEngine {
  constructor() {
    this.enabled = true;
    this.ctx = null;
    this.vacOsc = null;
    this.vacGain = null;
    this.motorOsc = null;
    this.motorGain = null;
    this.lastThud = 0;
  }

  _ctx() {
    if (!this.enabled) return null;
    if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }

  tone(freq, dur, type = 'sine', vol = 0.12, endFreq = null, delay = 0) {
    const ctx = this._ctx(); if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (endFreq) o.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + dur);
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
    o.connect(g); g.connect(ctx.destination);
    o.start(t0); o.stop(t0 + dur + 0.01);
  }

  setVacuum(on) {
    if (!on || !this.enabled) {
      if (this.vacGain && this.ctx) this.vacGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.05);
      return;
    }
    const ctx = this._ctx(); if (!ctx) return;
    if (!this.vacOsc) {
      this.vacOsc = ctx.createOscillator();
      const f = ctx.createBiquadFilter();
      this.vacGain = ctx.createGain();
      this.vacOsc.type = 'sawtooth';
      this.vacOsc.frequency.value = 115;
      f.type = 'lowpass'; f.frequency.value = 260;
      this.vacGain.gain.value = 0.0001;
      this.vacOsc.connect(f); f.connect(this.vacGain); this.vacGain.connect(ctx.destination);
      this.vacOsc.start();
    }
    this.vacGain.gain.setTargetAtTime(0.04, ctx.currentTime, 0.06);
  }

  setDriveSpeed(normSpeed) {
    if (!this.enabled || normSpeed < 0.03) {
      if (this.motorGain && this.ctx) this.motorGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.06);
      return;
    }
    const ctx = this._ctx(); if (!ctx) return;
    if (!this.motorOsc) {
      this.motorOsc = ctx.createOscillator();
      const f = ctx.createBiquadFilter();
      this.motorGain = ctx.createGain();
      this.motorOsc.type = 'triangle';
      f.type = 'bandpass'; f.frequency.value = 340;
      this.motorGain.gain.value = 0.0001;
      this.motorOsc.connect(f); f.connect(this.motorGain); this.motorGain.connect(ctx.destination);
      this.motorOsc.start();
    }
    this.motorOsc.frequency.setTargetAtTime(140 + normSpeed * 260, ctx.currentTime, 0.05);
    this.motorGain.gain.setTargetAtTime(0.025 * Math.min(1, normSpeed), ctx.currentTime, 0.05);
  }

  stopContinuous() {
    this.setVacuum(false);
    this.setDriveSpeed(0);
  }

  sealPop()   { this.tone(240, 0.08, 'triangle', 0.14, 660); }
  release()   { this.tone(520, 0.09, 'sine', 0.09, 130); }
  stepClick() { this.tone(1250, 0.025, 'sine', 0.018, 1100); }
  servoZip()  { this.tone(420, 0.04, 'sawtooth', 0.02, 520); }
  thud(strength = 0.5) {
    const now = performance.now();
    if (now - this.lastThud < 110) return;
    this.lastThud = now;
    this.tone(110, 0.10, 'triangle', Math.min(0.14, 0.05 + strength * 0.09), 38);
  }
  coin() {
    this.tone(988, 0.08, 'sine', 0.12, null, 0);
    this.tone(1319, 0.18, 'sine', 0.13, null, 0.07);
  }
  boost() {
    this.tone(260, 0.28, 'sawtooth', 0.08, 920);
  }
  scoreUp() {
    this.tone(523, 0.09, 'triangle', 0.11, null, 0);
    this.tone(659, 0.09, 'triangle', 0.11, null, 0.07);
    this.tone(784, 0.16, 'triangle', 0.12, null, 0.14);
  }
  explosion() {
    const ctx = this._ctx(); if (!ctx) return;
    // White noise burst + sub-bass boom
    const buf = ctx.createBuffer(1, ctx.sampleRate * 0.45, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.12));
    const src = ctx.createBufferSource(); src.buffer = buf;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 520;
    const g = ctx.createGain(); g.gain.value = 0.28;
    src.connect(f); f.connect(g); g.connect(ctx.destination); src.start();
    this.tone(120, 0.42, 'sawtooth', 0.22, 28);
  }
  beep(hi) { this.tone(hi ? 1020 : 680, 0.10, 'square', 0.08); }
  buzzer() { this.tone(215, 0.72, 'sawtooth', 0.16, 175); }
}
