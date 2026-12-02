// audio.js — all sounds synthesized with WebAudio. No audio files.
// Engine hum follows speed; skid is filtered noise; chimes, beeps and the
// finish fanfare are short oscillator phrases.

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.skidSrc = null;
    this.skidGain = null;
    this.skidFilter = null;
  }

  // Must be called from a user gesture at least once.
  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 60;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    const engineFilter = this.ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 900;
    this.engineOsc.connect(engineFilter);
    engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.ctx.destination);
    this.engineOsc.start();

    // Looping noise source for skids, silent until needed.
    const len = this.ctx.sampleRate;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.skidSrc = this.ctx.createBufferSource();
    this.skidSrc.buffer = buf;
    this.skidSrc.loop = true;
    this.skidFilter = this.ctx.createBiquadFilter();
    this.skidFilter.type = 'bandpass';
    this.skidFilter.frequency.value = 900;
    this.skidGain = this.ctx.createGain();
    this.skidGain.gain.value = 0;
    this.skidSrc.connect(this.skidFilter);
    this.skidFilter.connect(this.skidGain);
    this.skidGain.connect(this.ctx.destination);
    this.skidSrc.start();
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.ctx) this.ctx.destination.gain ? null : null;
    if (this.engineGain) this.engineGain.gain.value = muted ? 0 : this.engineGain.gain.value;
  }

  // Called every frame while racing.
  updateEngine(speedRatio, skidding) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const freq = 55 + speedRatio * 190;
    this.engineOsc.frequency.setTargetAtTime(freq, now, 0.05);
    this.engineGain.gain.setTargetAtTime(0.02 + speedRatio * 0.05, now, 0.08);
    this.skidGain.gain.setTargetAtTime(skidding ? 0.06 : 0, now, 0.05);
  }

  stopEngine() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.engineGain.gain.setTargetAtTime(0, now, 0.05);
    this.skidGain.gain.setTargetAtTime(0, now, 0.05);
  }

  beep(freq, dur = 0.12, type = 'sine', vol = 0.18) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + dur);
  }

  countdownBeep(final) {
    this.beep(final ? 880 : 440, final ? 0.5 : 0.15, 'square', 0.15);
  }

  checkpointChime() {
    this.beep(660, 0.1);
    setTimeout(() => this.beep(990, 0.14), 90);
  }

  finishFanfare() {
    const notes = [523, 659, 784, 1047];
    notes.forEach((n, i) => setTimeout(() => this.beep(n, 0.28, 'triangle', 0.2), i * 140));
  }
}
