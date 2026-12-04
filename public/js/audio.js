// 僵顶之战 · 轻量程序化音效与背景音乐（无需任何外部音频文件）

const STORAGE_KEY = 'jiangding_sound';

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.musicGain = null;
    this.sfxGain = null;
    let savedSound = null;
    try {
      savedSound = localStorage.getItem(STORAGE_KEY);
    } catch {
      savedSound = null;
    }
    this.enabled = savedSound !== 'off';
    let savedVolume = 0.72;
    try {
      const raw = Number(localStorage.getItem('jiangding_volume'));
      if (Number.isFinite(raw) && raw >= 0 && raw <= 1) savedVolume = raw;
    } catch {
      // ignore
    }
    this.volume = savedVolume;
    this.started = false;
    this.musicTimer = null;
    this.lastCue = 0;
    this.step = 0;
    this.noiseBuffer = null;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return this.ctx;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.enabled ? this.volume : 0;
    this.master.connect(this.ctx.destination);
    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0.055;
    this.musicGain.connect(this.master);
    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = 0.11;
    this.sfxGain.connect(this.master);
    this.noiseBuffer = this.createNoiseBuffer();
    if (!this.started) {
      this.started = true;
      this.startAmbient();
    }
    return this.ctx;
  }

  createNoiseBuffer() {
    if (!this.ctx) return null;
    const length = Math.floor(this.ctx.sampleRate * 0.5);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  setEnabled(value) {
    this.enabled = Boolean(value);
    try {
      localStorage.setItem(STORAGE_KEY, this.enabled ? 'on' : 'off');
    } catch {
      // 无法持久化音量设置时，本局内仍然生效。
    }
    if (!this.ctx) {
      if (this.enabled) this.ensure();
      return;
    }
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.linearRampToValueAtTime(this.enabled ? this.volume : 0, t + 0.25);
    if (this.enabled) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      this.tone(660, 0.08, 0.06, 'sine', 0.1);
      this.tone(880, 0.12, 0.05, 'sine', 0.16);
    }
  }

  setVolume(value, { silent = false } = {}) {
    this.volume = Math.max(0, Math.min(1, Number(value) || 0));
    try {
      localStorage.setItem('jiangding_volume', String(this.volume));
    } catch {
      // ignore
    }
    if (this.ctx && this.master) {
      const t = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.linearRampToValueAtTime(this.enabled ? this.volume : 0, t + 0.12);
    }
    if (!silent && this.enabled) this.click();
    return this.volume;
  }

  toggle() {
    this.setEnabled(!this.enabled);
    return this.enabled;
  }

  startAmbient() {
    if (this.musicTimer) return;
    const melody = [0, 4, 7, 9, 7, 4, 2, 4, 0, 4, 7, 12, 9, 7, 4, 2];
    const chords = [
      [130.81, 164.81, 196.0],
      [110.0, 130.81, 164.81],
      [87.31, 130.81, 174.61],
      [98.0, 130.81, 196.0],
    ];
    this.musicTimer = setInterval(() => {
      if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
      const bar = Math.floor(this.step / 8) % chords.length;
      if (this.step % 8 === 0) {
        for (const freq of chords[bar]) this.pad(freq, 4.2);
      }
      if (this.step % 2 === 0) {
        const note = melody[this.step % melody.length];
        this.softNote(261.63 * Math.pow(2, note / 12), 0.65);
      }
      this.step += 1;
    }, 520);
  }

  pad(freq, duration) {
    if (!this.ctx || !this.musicGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0, t);
    gain.gain.linearRampToValueAtTime(0.055, t + 0.5);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
    osc.connect(gain).connect(this.musicGain);
    osc.start(t);
    osc.stop(t + duration + 0.1);
  }

  softNote(freq, duration) {
    if (!this.ctx || !this.musicGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0, t);
    gain.gain.linearRampToValueAtTime(0.018, t + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
    osc.connect(gain).connect(this.musicGain);
    osc.start(t);
    osc.stop(t + duration + 0.05);
  }

  tone(freq, duration = 0.1, volume = 0.08, type = 'sine', slide = 0) {
    if (!this.enabled) return;
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + duration);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(volume, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(gain).connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  noise(duration = 0.2, volume = 0.12, lowpass = 900) {
    if (!this.enabled) return;
    const ctx = this.ensure();
    if (!ctx || !this.noiseBuffer) return;
    const t = ctx.currentTime;
    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = lowpass;
    filter.Q.value = 0.7;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    source.connect(filter).connect(gain).connect(this.sfxGain);
    source.start(t);
    source.stop(t + duration);
  }

  click() {
    this.tone(740, 0.05, 0.035, 'triangle', 160);
  }

  buy() {
    this.tone(523, 0.08, 0.06, 'triangle', 120);
    setTimeout(() => this.tone(784, 0.1, 0.05, 'sine', 80), 55);
  }

  sell() {
    this.tone(460, 0.08, 0.05, 'triangle', -80);
    setTimeout(() => this.tone(330, 0.1, 0.04, 'sine', -40), 60);
  }

  error() {
    this.tone(170, 0.12, 0.045, 'sawtooth', -30);
  }

  reroll() {
    this.noise(0.12, 0.05, 1600);
    this.tone(620, 0.05, 0.03, 'triangle', 240);
  }

  /** 羁绊点亮：玻璃质感上行双音；升档音高更高、更亮。 */
  trait(tiered = false) {
    const base = tiered ? 660 : 540;
    this.tone(base, 0.09, 0.05, 'sine', 180);
    setTimeout(() => this.tone(base * 1.5, 0.14, 0.045, 'triangle', 120), 70);
    if (!tiered) setTimeout(() => this.tone(base * 2, 0.18, 0.035, 'sine', 60), 145);
    this.noise(0.07, 0.02, 2600);
  }

  /** 升星：四连上行琶音，星级跃迁的庆祝感。 */
  star() {
    [523, 659, 784, 1046].forEach((freq, i) => {
      setTimeout(() => this.tone(freq, i === 3 ? 0.18 : 0.07, i === 3 ? 0.06 : 0.05, i === 3 ? 'sine' : 'triangle', i === 3 ? 80 : 100), i * 70);
    });
    this.noise(0.06, 0.02, 2800);
  }

  ready() {
    this.tone(392, 0.08, 0.055, 'triangle');
    setTimeout(() => this.tone(523, 0.08, 0.055, 'triangle'), 80);
    setTimeout(() => this.tone(784, 0.18, 0.06, 'sine'), 160);
  }

  place() {
    this.tone(330, 0.05, 0.035, 'sine', 30);
  }

  levelup() {
    [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => this.tone(f, 0.18, 0.06, 'triangle'), i * 80));
  }

  battleStart() {
    this.noise(0.3, 0.06, 500);
    [196, 261, 329, 392].forEach((f, i) => setTimeout(() => this.tone(f, 0.4, 0.035, 'sine'), i * 60));
  }

  battleCue(kind, ability = '') {
    if (!this.enabled) return;
    const now = performance.now();
    if (now - this.lastCue < 90) return;
    this.lastCue = now;
    if (ability || kind === 'ability') {
      this.tone(520 + Math.random() * 120, 0.12, 0.04, 'triangle', 160);
      return;
    }
    switch (kind) {
      case 'ice':
        this.tone(1200, 0.12, 0.03, 'sine', -500);
        break;
      case 'bomb':
        this.noise(0.32, 0.15, 500);
        this.tone(90, 0.28, 0.08, 'sawtooth', -30);
        break;
      case 'melon':
        this.tone(220, 0.09, 0.05, 'sine', -50);
        break;
      case 'fire':
        this.noise(0.25, 0.12, 1000);
        break;
      case 'hit':
        this.tone(160, 0.04, 0.02, 'square', -20);
        break;
      default:
        this.tone(300, 0.04, 0.018, 'triangle', 40);
    }
  }

  victory() {
    [523, 659, 784, 1046, 1318].forEach((f, i) =>
      setTimeout(() => this.tone(f, 0.5, 0.065, 'triangle'), i * 120),
    );
    setTimeout(() => this.tone(1046, 0.8, 0.05, 'sine'), 700);
  }

  defeat() {
    [392, 349, 294, 196].forEach((f, i) =>
      setTimeout(() => this.tone(f, 0.45, 0.055, 'sine', -20), i * 150),
    );
  }

  elimination() {
    [330, 294, 246, 174].forEach((f, i) =>
      setTimeout(() => this.tone(f, 0.35, 0.045, 'triangle', -10), i * 110),
    );
  }
}
