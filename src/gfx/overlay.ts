/** Crisp drawing over the 3D picture: bars, numbers and small labels that must stay readable at any distance. */
export interface Floater { x: number; y: number; z: number; text: string; color: string; size: number; at: number; life: number; dx: number }

export class Overlay {
  readonly canvas = document.createElement('canvas');
  readonly g: CanvasRenderingContext2D;
  private floaters: Floater[] = [];
  private ratio = 1;

  constructor(private host: HTMLElement) {
    this.canvas.className = 'overlay';
    host.appendChild(this.canvas);
    this.g = this.canvas.getContext('2d')!;
  }

  begin(): void {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    this.ratio = Math.min(2, window.devicePixelRatio);
    if (this.canvas.width !== Math.round(w * this.ratio) || this.canvas.height !== Math.round(h * this.ratio)) {
      this.canvas.width = Math.round(w * this.ratio); this.canvas.height = Math.round(h * this.ratio);
    }
    this.g.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    this.g.clearRect(0, 0, w, h);
  }

  /** A framed bar with segment marks, centred on x. */
  bar(x: number, y: number, w: number, frac: number, color: string, h = 5, ticks = 0): void {
    const g = this.g, l = Math.round(x - w / 2), t = Math.round(y);
    g.fillStyle = 'rgba(12,10,8,.82)'; g.beginPath(); g.roundRect(l - 1.5, t - 1.5, w + 3, h + 3, 2.5); g.fill();
    g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(l, t, w, h);
    const f = Math.max(0, Math.min(1, frac)) * w;
    g.fillStyle = color; g.fillRect(l, t, f, h);
    g.fillStyle = 'rgba(255,255,255,.28)'; g.fillRect(l, t, f, Math.max(1, h * 0.3));
    g.fillStyle = 'rgba(12,10,8,.65)';
    for (let i = 1; i < ticks; i++) g.fillRect(Math.round(l + (w * i) / ticks), t, 1, h);
  }

  label(x: number, y: number, text: string, color = '#f6ecd2', size = 12, weight = 700, plate = false): void {
    const g = this.g;
    g.font = `${weight} ${size}px "Alegreya Sans", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    if (plate) { const w = g.measureText(text).width + 14; g.fillStyle = 'rgba(22,17,12,.82)'; g.beginPath(); g.roundRect(x - w / 2, y - size * 0.8, w, size * 1.6, 5); g.fill(); }
    else { g.lineJoin = 'round'; g.lineWidth = 3.2; g.strokeStyle = 'rgba(14,10,7,.9)'; g.strokeText(text, x, y); }
    g.fillStyle = color; g.fillText(text, x, y);
  }

  float(x: number, y: number, z: number, text: string, color: string, size = 15, life = 1100): void {
    if (this.floaters.length > 120) this.floaters.shift();
    this.floaters.push({ x, y, z, text, color, size, at: performance.now(), life, dx: (Math.random() - 0.5) * 22 });
  }

  floats(now: number, project: (x: number, y: number, z: number) => { x: number; y: number; on: boolean }): void {
    this.floaters = this.floaters.filter((f) => now - f.at < f.life);
    for (const f of this.floaters) {
      const p = project(f.x, f.y, f.z);
      if (!p.on) continue;
      const t = (now - f.at) / f.life, pop = t < 0.12 ? 0.6 + (t / 0.12) * 0.6 : t < 0.22 ? 1.2 - ((t - 0.12) / 0.1) * 0.2 : 1;
      this.g.globalAlpha = 1 - Math.max(0, (t - 0.6) / 0.4);
      this.label(p.x + f.dx * t, p.y - 34 * (1 - (1 - t) ** 2), f.text, f.color, f.size * pop, 800);
    }
    this.g.globalAlpha = 1;
  }

  box(x0: number, y0: number, x1: number, y1: number): void {
    const g = this.g, x = Math.min(x0, x1), y = Math.min(y0, y1), w = Math.abs(x1 - x0), h = Math.abs(y1 - y0);
    g.fillStyle = 'rgba(240,208,130,.12)'; g.fillRect(x, y, w, h);
    g.strokeStyle = 'rgba(250,224,160,.95)'; g.lineWidth = 1.5; g.setLineDash([7, 4]); g.strokeRect(x, y, w, h); g.setLineDash([]);
  }

  /** Arrow up, arrow down or a flat bar: whether a fight looks good, bad or even. */
  verdict(x: number, y: number, v: 'strong' | 'even' | 'weak'): void {
    const g = this.g; g.lineWidth = 3; g.strokeStyle = 'rgba(14,10,7,.9)'; g.lineJoin = 'round'; g.beginPath();
    if (v === 'strong') { g.moveTo(x - 9, y + 6); g.lineTo(x + 9, y + 6); g.lineTo(x, y - 8); g.fillStyle = '#6fd07c'; }
    else if (v === 'weak') { g.moveTo(x - 9, y - 6); g.lineTo(x + 9, y - 6); g.lineTo(x, y + 8); g.fillStyle = '#f0725c'; }
    else { g.rect(x - 9, y - 3, 18, 6); g.fillStyle = '#e8d9a8'; }
    g.closePath(); g.stroke(); g.fill();
  }
}
