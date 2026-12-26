import { isFighter } from '../sim/combat';
import { BUILDINGS } from '../sim/data';
import { T_BUSH, T_CRYSTAL, T_TREE, type Game, type Point } from '../sim/types';
import type { World } from '../gfx/world';

export type PingTone = 'red' | 'green' | 'gold' | 'grey';
const TONE: Record<PingTone, string> = { red: '#ff6a55', green: '#7fe09a', gold: '#ffd45a', grey: '#f3ead2' };

/** The whole valley in the corner: where everyone is, where the fighting is, and a way to jump there. */
export class Minimap {
  readonly canvas = document.createElement('canvas');
  private g: CanvasRenderingContext2D;
  private land = document.createElement('canvas');
  private landMap = -1;
  private fog = document.createElement('canvas');
  private fogV = -1;
  private pings: { x: number; y: number; c: string; at: number }[] = [];
  private k: number;
  private down = false;

  constructor(private size: number, private s: Game, private me: number, private css: string[], jump: (x: number, y: number) => void, order: (x: number, y: number) => void) {
    const r = Math.min(2, window.devicePixelRatio);
    this.canvas.width = this.canvas.height = Math.round(size * r); this.canvas.style.width = this.canvas.style.height = `${size}px`;
    this.g = this.canvas.getContext('2d')!; this.g.scale(r, r);
    this.k = size / s.w;
    this.land.width = this.land.height = this.fog.width = this.fog.height = s.w;
    const at = (e: PointerEvent): Point => { const b = this.canvas.getBoundingClientRect(); return { x: ((e.clientX - b.left) / b.width) * s.w, y: ((e.clientY - b.top) / b.height) * s.h }; };
    this.canvas.addEventListener('pointerdown', (e) => { const p = at(e); if (e.button === 2) order(p.x, p.y); else { this.down = true; this.canvas.setPointerCapture(e.pointerId); jump(p.x, p.y); } e.stopPropagation(); });
    this.canvas.addEventListener('pointermove', (e) => { if (this.down) { const p = at(e); jump(p.x, p.y); } });
    this.canvas.addEventListener('pointerup', () => { this.down = false; });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  ping(x: number, y: number, tone: PingTone): void { this.pings.push({ x, y, c: TONE[tone], at: performance.now() }); if (this.pings.length > 12) this.pings.shift(); }

  private paint(): void {
    const s = this.s, c = this.land.getContext('2d')!, d = c.createImageData(s.w, s.h);
    for (let i = 0; i < s.w * s.h; i++) {
      const t = s.terrain[i], n = ((Math.imul(i + 7, 2654435761) >>> 0) % 100) / 100;
      const [r, g, b] = t === T_TREE ? [52 + n * 14, 88 + n * 16, 46] : t === T_BUSH ? [176, 88, 74] : t === T_CRYSTAL ? [122, 214, 240] : [122 + n * 10, 152 + n * 10, 74];
      d.data.set([r, g, b, 255], i * 4);
    }
    c.putImageData(d, 0, 0); this.landMap = s.mapVersion;
  }
  private mist(): void {
    const s = this.s, f = s.fog[this.me], c = this.fog.getContext('2d')!, d = c.createImageData(s.w, s.h);
    for (let i = 0; i < s.w * s.h; i++) d.data.set(f.visible[i] ? [0, 0, 0, 0] : f.explored[i] ? [16, 20, 28, 120] : [16, 20, 28, 250], i * 4);
    c.putImageData(d, 0, 0); this.fogV = s.fogVersion;
  }

  draw(w: World, marks: Point[][], selected: Set<number>): void {
    const s = this.s, g = this.g, k = this.k, now = performance.now();
    if (this.landMap !== s.mapVersion) this.paint();
    if (this.fogV !== s.fogVersion) this.mist();
    g.imageSmoothingEnabled = true;
    g.clearRect(0, 0, this.size, this.size);
    g.drawImage(this.land, 0, 0, this.size, this.size);
    g.drawImage(this.fog, 0, 0, this.size, this.size);
    const r = s.relic;
    g.strokeStyle = r.owner >= 0 ? this.css[r.owner] : '#f1e2b8'; g.lineWidth = 1.6; g.beginPath(); g.arc(r.x * k, r.y * k, 3 * k + 1, 0, 7); g.stroke();
    g.fillStyle = '#9ff5e2'; g.beginPath(); g.moveTo(r.x * k, r.y * k - 4); g.lineTo(r.x * k + 3, r.y * k); g.lineTo(r.x * k, r.y * k + 4); g.lineTo(r.x * k - 3, r.y * k); g.fill();
    for (const b of s.buildings) {
      if (!w.knows(b)) continue;
      const n = BUILDINGS[b.type].size;
      g.fillStyle = 'rgba(15,11,8,.85)'; g.fillRect(b.tx * k - 0.8, b.ty * k - 0.8, n * k + 1.6, n * k + 1.6);
      g.fillStyle = this.css[b.owner]; g.fillRect(b.tx * k, b.ty * k, n * k, n * k);
      if (b.type === 'towncenter') { g.fillStyle = '#fff4d6'; g.fillRect((b.tx + 1) * k, (b.ty + 1) * k, k, k); }
    }
    for (const u of s.units) {
      if (!w.sees(u.x, u.y)) continue;
      g.fillStyle = selected.has(u.id) ? '#ffffff' : u.owner >= 0 ? this.css[u.owner] : '#c79be8';
      const a = isFighter(u) ? 1.7 : 1.15;
      g.beginPath(); g.arc(u.x * k, u.y * k, a, 0, 7); g.fill();
    }
    g.lineWidth = 2; g.strokeStyle = '#ffd98a'; g.lineJoin = 'round';
    for (const m of marks) { if (m.length < 2) continue; g.beginPath(); m.forEach((p, i) => (i ? g.lineTo(p.x * k, p.y * k) : g.moveTo(p.x * k, p.y * k))); g.stroke(); const e = m[m.length - 1]; g.fillStyle = '#ffd98a'; g.beginPath(); g.arc(e.x * k, e.y * k, 3, 0, 7); g.fill(); }
    // What the camera sees, as the slanted shape it really is.
    const h = w.host.clientWidth, v = w.host.clientHeight, q = [[0, 0], [h, 0], [h, v], [0, v]].map(([x, y]) => w.stage.groundAt(x, y));
    g.strokeStyle = 'rgba(255,248,225,.95)'; g.lineWidth = 1.4; g.beginPath(); q.forEach((p, i) => (i ? g.lineTo(p.x * k, p.z * k) : g.moveTo(p.x * k, p.z * k))); g.closePath(); g.stroke();
    this.pings = this.pings.filter((p) => now - p.at < 4200);
    for (const p of this.pings) { const t = ((now - p.at) % 1050) / 1050; g.strokeStyle = p.c; g.globalAlpha = 1 - t; g.lineWidth = 2.4; g.beginPath(); g.arc(p.x * k, p.y * k, 3 + t * 15, 0, 7); g.stroke(); g.globalAlpha = 1; }
  }
}
