import type { Cue } from '../gfx/world';
import { prefs } from '../ui/dom';

export interface Volumes { effects: number; music: number; voice: number }
type Note = 'horn' | 'chime' | 'alarm' | 'coin' | 'win' | 'seal' | 'click' | 'drum' | 'page' | 'sad';

/** Every sound is made on the spot: struck wood, plucked strings, horns and drums. Nothing is loaded. */
export class Sound {
  vol: Volumes = prefs.get('volume', { effects: 0.7, music: 0.35, voice: 0.9 });
  private ctx: AudioContext | null = null;
  private fx!: GainNode; private mus!: GainNode; private hiss!: AudioBuffer;
  private last = new Map<string, number>();
  private strings = new Map<number, AudioBuffer>();
  private beatAt = 0; private step = 0;
  /** 0 = calm, 1 = battle: the drums come in with it. */
  heat = 0;
  /** Where the listener stands: camera position and distance. */
  ear = { x: 32, z: 32, dist: 22 };

  /** Browsers only allow sound after the first click. */
  wake(): void {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return; }
    try { this.ctx = new AudioContext(); } catch { return; }
    const c = this.ctx, out = c.createDynamicsCompressor(); out.connect(c.destination);
    this.fx = c.createGain(); this.mus = c.createGain(); this.fx.connect(out); this.mus.connect(out);
    this.hiss = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = this.hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.set(this.vol);
    this.beatAt = c.currentTime + 0.6;
  }
  set(v: Volumes): void {
    this.vol = v; prefs.set('volume', v);
    if (this.ctx) { this.fx.gain.value = v.effects; this.mus.gain.value = v.music * 0.55; }
    if (!v.voice && 'speechSynthesis' in window) speechSynthesis.cancel();
  }

  private noise(at: number, len: number, freq: number, q: number, gain: number, to: AudioNode, type: BiquadFilterType = 'bandpass'): void {
    const c = this.ctx!, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.hiss; f.type = type; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(gain, at); g.gain.exponentialRampToValueAtTime(0.0008, at + len);
    s.connect(f).connect(g).connect(to); s.start(at, Math.random() * 0.8, len + 0.02);
  }
  private tone(at: number, len: number, freq: number, gain: number, to: AudioNode, type: OscillatorType = 'sine', end = freq, attack = 0.004): void {
    const c = this.ctx!, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, at); if (end !== freq) o.frequency.exponentialRampToValueAtTime(end, at + len);
    g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(gain, at + attack); g.gain.exponentialRampToValueAtTime(0.0008, at + len);
    o.connect(g).connect(to); o.start(at); o.stop(at + len + 0.02);
  }

  /** A sound from a place on the map: quieter with distance, panned to its side of the screen. */
  cue(k: Cue, x: number, z: number, loud = 1): void {
    const c = this.ctx;
    if (!c || !this.vol.effects || c.state !== 'running') return;
    const now = c.currentTime, gap = { step: 0.05, chop: 0.05, mine: 0.05, build: 0.05, clash: 0.045, hit: 0.045, bow: 0.04 }[k as string] ?? 0.03;
    if (now - (this.last.get(k) ?? -1) < gap) return;
    const dx = x - this.ear.x, d = Math.hypot(dx, z - this.ear.z), reach = this.ear.dist * 0.75 + 5, near = Math.max(0, 1 - d / reach) * Math.min(1, 13 / this.ear.dist), v = near * near * loud * 0.9;
    if (v < 0.012) return;
    this.last.set(k, now);
    const p = c.createStereoPanner(); p.pan.value = Math.max(-0.8, Math.min(0.8, dx / (this.ear.dist * 0.6))); p.connect(this.fx);
    const r = 0.92 + Math.random() * 0.16, t = now + 0.005;
    switch (k) {
      case 'chop': this.noise(t, 0.07, 1500 * r, 1.2, 0.5 * v, p); this.tone(t, 0.12, 210 * r, 0.42 * v, p, 'triangle', 120); break;
      case 'mine': this.tone(t, 0.22, 2350 * r, 0.13 * v, p, 'triangle'); this.tone(t, 0.3, 3520 * r, 0.07 * v, p); this.noise(t, 0.04, 3200, 1, 0.3 * v, p); break;
      case 'build': this.noise(t, 0.045, 2100 * r, 2, 0.4 * v, p); this.tone(t, 0.08, 420 * r, 0.3 * v, p, 'triangle', 280); break;
      case 'farm': case 'pick': this.noise(t, 0.13, 3600 * r, 0.6, 0.09 * v, p); break;
      case 'clash': this.tone(t, 0.16, 1850 * r, 0.12 * v, p, 'square', 1500); this.tone(t, 0.28, 2900 * r, 0.09 * v, p, 'triangle'); this.noise(t, 0.06, 4200, 0.8, 0.32 * v, p); break;
      case 'thud': this.tone(t, 0.18, 130 * r, 0.6 * v, p, 'sine', 62); this.noise(t, 0.1, 620, 0.8, 0.4 * v, p); break;
      case 'bow': this.tone(t, 0.09, 320 * r, 0.2 * v, p, 'sawtooth', 150); this.noise(t + 0.02, 0.18, 2700, 0.7, 0.13 * v, p); break;
      case 'hit': this.noise(t, 0.05, 1100 * r, 1.4, 0.42 * v, p); this.tone(t, 0.07, 260 * r, 0.24 * v, p, 'triangle', 150); break;
      case 'fall': this.tone(t, 0.3, 240 * r, 0.16 * v, p, 'triangle', 105); this.noise(t + 0.06, 0.22, 420, 0.7, 0.3 * v, p); break;
      case 'step': this.noise(t, 0.04, 380 * r, 1.4, 0.16 * v, p); break;
      case 'raze': for (let i = 0; i < 6; i++) this.noise(t + i * 0.09, 0.5, 240 + Math.random() * 400, 0.6, 0.6 * v, p, 'lowpass'); this.tone(t, 0.9, 82, 0.7 * v, p, 'sine', 36); break;
      case 'done': [523, 659, 784].forEach((f, i) => this.tone(t + i * 0.09, 0.5, f, 0.15 * v, p, 'triangle')); break;
      case 'spawn': this.tone(t, 0.16, 392 * r, 0.13 * v, p, 'triangle', 523); break;
      case 'roar': this.tone(t, 0.42, 155 * r, 0.22 * v, p, 'sawtooth', 68); this.noise(t, 0.3, 520, 0.8, 0.2 * v, p); break;
      case 'tree': this.noise(t, 0.35, 900, 0.8, 0.22 * v, p); this.noise(t + 0.55, 0.5, 260, 0.6, 0.5 * v, p, 'lowpass'); break;
    }
  }

  /** Interface and event sounds, heard the same everywhere. */
  play(n: Note): void {
    const c = this.ctx;
    if (!c || !this.vol.effects || c.state !== 'running') return;
    const t = c.currentTime + 0.01, o = this.fx;
    const horn = (at: number, f: number, len: number, g = 0.16) => { for (const [k, a] of [[1, 1], [2, 0.42], [3, 0.2], [1.005, 0.7]]) this.tone(at, len, f * k, g * a, o, k === 1 ? 'sawtooth' : 'sine', f * k, 0.09); };
    switch (n) {
      case 'click': this.tone(t, 0.045, 620, 0.09, o, 'triangle', 480); break;
      case 'page': this.noise(t, 0.16, 2600, 0.5, 0.1, o); break;
      case 'coin': [1318, 1760, 2093].forEach((f, i) => this.tone(t + i * 0.055, 0.22, f, 0.09, o, 'triangle')); break;
      case 'chime': [523, 784, 1046].forEach((f, i) => this.tone(t + i * 0.1, 0.7, f, 0.11, o)); break;
      case 'seal': this.tone(t, 0.16, 110, 0.55, o, 'sine', 55); this.noise(t, 0.08, 900, 0.8, 0.3, o); [659, 988].forEach((f, i) => this.tone(t + 0.18 + i * 0.1, 0.9, f, 0.09, o)); break;
      case 'horn': horn(t, 196, 0.7); horn(t + 0.62, 293.7, 1.5); break;
      case 'alarm': [0, 0.2, 0.4].forEach((d) => { this.tone(t + d, 0.15, 494, 0.1, o, 'square', 440); }); this.tone(t, 0.3, 82, 0.5, o, 'sine', 48); break;
      case 'drum': [0, 0.18, 0.36].forEach((d, i) => this.tone(t + d, 0.24, 112, 0.5 + i * 0.12, o, 'sine', 48)); break;
      case 'win': horn(t, 262, 0.5); horn(t + 0.4, 330, 0.5); horn(t + 0.8, 392, 0.5); horn(t + 1.2, 523, 2); break;
      case 'sad': horn(t, 220, 0.8, 0.11); horn(t + 0.75, 174.6, 1.6, 0.11); break;
    }
  }

  /** A plucked string, the way a kopuz is played: noise let ring through a short delay. */
  private pluck(freq: number): AudioBuffer {
    const key = Math.round(freq * 10), had = this.strings.get(key);
    if (had) return had;
    const c = this.ctx!, len = Math.floor(c.sampleRate * 1.9), b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0), n = Math.max(2, Math.round(c.sampleRate / freq)), ring = new Float32Array(n);
    for (let i = 0; i < n; i++) ring[i] = (Math.random() * 2 - 1) * (i < n * 0.5 ? 1 : 0.35);
    for (let i = 0; i < len; i++) { const j = i % n, v = ring[j]; d[i] = v * 0.5; ring[j] = (v + ring[(j + 1) % n]) * 0.4978; }
    this.strings.set(key, b);
    return b;
  }

  /** Writes a few notes ahead. A slow melody over a drone; drums join when there is fighting. */
  music(paused: boolean): void {
    const c = this.ctx;
    if (!c || !this.vol.music || c.state !== 'running') return;
    if (this.beatAt < c.currentTime) this.beatAt = c.currentTime + 0.05;
    const beat = 0.34 - this.heat * 0.07, SCALE = [0, 2, 3, 7, 9, 12, 14, 15], root = 146.8;
    while (this.beatAt < c.currentTime + 0.35) {
      const t = this.beatAt, i = this.step++, bar = Math.floor(i / 8), spot = i % 8, h = (n: number) => { const x = Math.sin((bar % 16) * 91.7 + n * 47.3) * 43758.5; return x - Math.floor(x); };
      const note = (semi: number, g: number, at = t) => { const s = c.createBufferSource(), a = c.createGain(); s.buffer = this.pluck(root * 2 ** (semi / 12)); a.gain.value = g; s.connect(a).connect(this.mus); s.start(at); };
      if (!paused) {
        if (spot === 0) { note(-12, 0.55); if (bar % 2 === 0) note(-5, 0.3, t + 0.03); }
        if (spot % 2 === 0 ? h(spot) > 0.32 : h(spot) > 0.72 - this.heat * 0.25) note(SCALE[Math.floor(h(spot + 20) * 6)] + (h(30) > 0.75 ? 12 : 0), 0.3 + h(spot + 9) * 0.2);
        if (this.heat > 0.15 && (spot === 0 || spot === 3 || spot === 6)) this.tone(t, 0.26, spot === 0 ? 92 : 128, 0.75 * this.heat, this.mus, 'sine', 46);
        if (this.heat > 0.45 && spot % 2 === 1) this.noise(t, 0.05, 2600, 1, 0.14 * this.heat, this.mus);
      }
      this.beatAt += beat;
    }
  }

  /** Reads announcements aloud, for players who read slowly. The menu has a slider that turns it off. */
  speak(text: string): void {
    if (!this.vol.voice || !('speechSynthesis' in window)) return;
    const u = new SpeechSynthesisUtterance(text.replace(/[^\p{L}\p{N}\p{P}\p{Z}]/gu, '')); u.lang = 'tr-TR'; u.rate = 1.05; u.volume = this.vol.voice;
    speechSynthesis.cancel(); speechSynthesis.speak(u);
  }
}
