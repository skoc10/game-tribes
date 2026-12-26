import { isFighter } from '../sim/combat';
import { BUILDINGS } from '../sim/data';
import { buildingById, isResource, unitById } from '../sim/state';
import type { Building, Unit } from '../sim/types';
import { MARK } from '../gfx/effects';
import { TALL } from '../gfx/town';
import type { Match } from './match';

const PAN: Record<string, [number, number]> = { KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };

/** Mouse and keyboard: turns what the hands do into selections, camera moves and orders. */
export class Input {
  mouse = { x: 0, y: 0, in: false };
  drag: { x0: number; y0: number; x1: number; y1: number; live: boolean } | null = null;
  private grab: { x: number; y: number } | null = null;
  private held = new Set<string>();
  private lastClick = { at: 0, id: 0 };
  private groups = new Map<string, number[]>();
  private off: (() => void)[] = [];

  constructor(private m: Match) {
    const el = m.world.host, on = <K extends keyof WindowEventMap>(t: EventTarget, k: K, f: (e: WindowEventMap[K]) => void, o?: AddEventListenerOptions) => { t.addEventListener(k, f as EventListener, o); this.off.push(() => t.removeEventListener(k, f as EventListener, o)); };
    on(el, 'pointerdown', (e) => this.down(e)); on(window, 'pointermove', (e) => this.move(e)); on(window, 'pointerup', (e) => this.up(e));
    on(el, 'contextmenu', (e) => e.preventDefault()); on(el, 'pointerenter', () => { this.mouse.in = true; }); on(el, 'pointerleave', () => { this.mouse.in = false; });
    on(el, 'wheel', (e) => { e.preventDefault(); const g = m.world.stage.groundAt(e.clientX, e.clientY); m.world.stage.zoom(Math.exp(Math.max(-60, Math.min(60, e.deltaY * (e.deltaMode ? 24 : 1))) * (e.ctrlKey ? 0.012 : 0.0032)), g.x, g.z); }, { passive: false });
    on(window, 'keydown', (e) => this.key(e)); on(window, 'keyup', (e) => { this.held.delete(e.code); });
    on(window, 'blur', () => { this.held.clear(); this.drag = null; this.grab = null; });
  }
  dispose(): void { for (const f of this.off) f(); }

  /** The unit nearest to the pointer on screen, so tall riders are caught where they are seen. */
  unitAt(px: number, py: number, pred: (u: Unit) => boolean): Unit | undefined {
    const st = this.m.world.stage, reach = Math.max(13, Math.min(46, 300 / st.at.dist));
    let best: Unit | undefined, d = reach;
    for (const a of this.m.world.crew.actors.values()) {
      if (!a.shown) continue;
      const p = st.project(a.x, a.y + (a.cls === 'cavalry' || a.type === 'scout' ? 0.55 : 0.36), a.z), n = Math.hypot(p.x - px, (p.y - py) * 0.8);
      if (n >= d) continue;
      const u = unitById(this.m.s, a.id);
      if (u && pred(u)) { best = u; d = n; }
    }
    return best;
  }
  /** The building under the pointer, walls and roof included. */
  buildingAt(px: number, py: number): Building | undefined {
    const { s, world } = this.m;
    for (let lift = 2.4; lift >= 0; lift -= 0.3) {
      const g = world.stage.groundAt(px, py, lift);
      if (g.x < 0 || g.z < 0 || g.x >= s.w || g.z >= s.h) continue;
      const id = s.occ[Math.floor(g.z) * s.w + Math.floor(g.x)], b = id ? buildingById(s, id) : undefined;
      if (b && world.knows(b) && (world.town.standing.get(b.id)?.model.height ?? 1) * TALL * 0.8 >= lift) return b;
    }
    return undefined;
  }
  tileAt(type: string): { tx: number; ty: number } {
    const g = this.m.world.stage.groundAt(this.mouse.x, this.mouse.y), n = BUILDINGS[type].size;
    return { tx: Math.floor(g.x - n / 2 + 0.5), ty: Math.floor(g.z - n / 2 + 0.5) };
  }

  private down(e: PointerEvent): void {
    const m = this.m; m.sound.wake();
    (document.activeElement as HTMLElement | null)?.blur?.();
    this.mouse = { x: e.clientX, y: e.clientY, in: true };
    if (e.button === 1) { this.grab = { x: e.clientX, y: e.clientY }; e.preventDefault(); return; }
    if (e.button === 2) {
      if (m.placing) m.placing = null; else if (m.plan) m.act('planoff', ''); else this.order(e.clientX, e.clientY, e.shiftKey);
      return m.touch();
    }
    if (e.button !== 0) return;
    if (m.placing) { const t = this.tileAt(m.placing); if (m.cmd({ type: 'build', units: m.selUnits, building: m.placing, ...t }) && !e.shiftKey) m.placing = null; return m.touch(); }
    if (m.plan) { const g = m.world.stage.groundAt(e.clientX, e.clientY); return m.aim(g.x, g.z); }
    this.drag = { x0: e.clientX, y0: e.clientY, x1: e.clientX, y1: e.clientY, live: false };
  }

  private move(e: PointerEvent): void {
    this.mouse.x = e.clientX; this.mouse.y = e.clientY;
    if (this.grab) {
      const st = this.m.world.stage, a = st.groundAt(this.grab.x, this.grab.y), b = st.groundAt(e.clientX, e.clientY);
      st.follow = null; st.want.x += a.x - b.x; st.want.z += a.z - b.z; st.at.x += a.x - b.x; st.at.z += a.z - b.z; this.grab = { x: e.clientX, y: e.clientY };
    }
    if (this.drag) { this.drag.x1 = e.clientX; this.drag.y1 = e.clientY; if (Math.hypot(e.clientX - this.drag.x0, e.clientY - this.drag.y0) > 7) this.drag.live = true; }
  }

  private up(e: PointerEvent): void {
    if (e.button === 1) { this.grab = null; return; }
    const d = this.drag; if (e.button !== 0 || !d) return;
    this.drag = null;
    if (d.live) this.box(d, e.shiftKey); else this.click(e.clientX, e.clientY, e.shiftKey);
    this.m.touch();
  }

  private onScreen(x0: number, y0: number, x1: number, y1: number, pred: (u: Unit) => boolean): Unit[] {
    const w = this.m.world, out: Unit[] = [];
    for (const a of w.crew.actors.values()) {
      if (a.owner !== this.m.me) continue;
      const p = w.stage.project(a.x, a.y + 0.3, a.z), u = unitById(this.m.s, a.id);
      if (u && p.on && p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1 && pred(u)) out.push(u);
    }
    return out;
  }
  private box(d: { x0: number; y0: number; x1: number; y1: number }, add: boolean): void {
    const all = this.onScreen(Math.min(d.x0, d.x1), Math.min(d.y0, d.y1), Math.max(d.x0, d.x1), Math.max(d.y0, d.y1), () => true);
    // A box that catches soldiers should not also drag villagers off their work.
    const army = all.filter((u) => u.type !== 'villager');
    this.m.select((army.length ? army : all).map((u) => u.id), add);
  }
  private click(x: number, y: number, add: boolean): void {
    const m = this.m, u = this.unitAt(x, y, (o) => o.owner === m.me), now = performance.now();
    if (u) {
      if (this.lastClick.id === u.id && now - this.lastClick.at < 350) { m.select(this.onScreen(0, 0, window.innerWidth, window.innerHeight, (o) => o.type === u.type).map((o) => o.id), add); this.lastClick.id = 0; return; }
      this.lastClick = { at: now, id: u.id };
      return m.select([u.id], add);
    }
    const b = this.buildingAt(x, y);
    if (b) m.pick(b.id); else if (!add) m.select([]);
  }

  /** What a right click means here, for the current selection. Also used from the minimap. */
  order(px: number, py: number, sweep: boolean): void {
    const m = this.m, g = m.world.stage.groundAt(px, py);
    this.orderAt(g.x, g.z, sweep, this.unitAt(px, py, (o) => o.owner !== m.me && m.world.sees(o.x, o.y)), this.buildingAt(px, py));
  }
  orderAt(x: number, y: number, sweep: boolean, foe?: Unit, b?: Building): void {
    const m = this.m, s = m.s;
    if (x < 0 || y < 0 || x >= s.w || y >= s.h) return;
    const tile = Math.floor(y) * s.w + Math.floor(x), units = m.selUnits, w = m.world;
    if (m.selBuilding && isResource(s.terrain[tile]) && buildingById(s, m.selBuilding)?.owner === m.me) {
      if (m.cmd({ type: 'rally', building: m.selBuilding, tile })) { m.shell.toast('Yeni köylüler buraya gidecek.', 'flag', 'good'); w.ping(x, y, 0xfff2c4, MARK.double); }
      return;
    }
    if (!units.length) return;
    const canFight = units.some((id) => { const u = unitById(s, id); return !!u && isFighter(u); }), n = b ? BUILDINGS[b.type].size : 0;
    if (canFight && foe) { if (m.cmd({ type: 'attack', units, target: foe.id, building: false })) { w.flash([foe.id]); w.ping(foe.x, foe.y, 0xff5a45, MARK.spikes); } }
    else if (canFight && b && b.owner !== m.me) { if (m.cmd({ type: 'attack', units, target: b.id, building: true })) w.ping(b.tx + n / 2, b.ty + n / 2, 0xff5a45, MARK.spikes, n * 0.7); }
    else if (b && b.owner === m.me && (b.progress < 1 || b.type === 'farm')) { if (m.cmd({ type: 'assist', units, building: b.id })) w.ping(b.tx + n / 2, b.ty + n / 2, 0xffe08a, MARK.double, n * 0.7); }
    else if (!foe && isResource(s.terrain[tile])) { if (m.cmd({ type: 'gather', units, tile })) w.ping(Math.floor(x) + 0.5, Math.floor(y) + 0.5, 0xffe08a, MARK.double); }
    else if (m.cmd({ type: sweep ? 'attackMove' : 'move', units, x, y })) w.ping(x, y, sweep ? 0xffa27a : 0xbfe6a0);
  }

  private key(e: KeyboardEvent): void {
    const m = this.m, t = e.target as HTMLElement;
    m.sound.wake();
    if (t.matches?.('input, select, textarea') && e.key !== 'Escape') return;
    if (e.key === 'Escape') { m.act('escape', ''); return; }
    if (m.ask || m.menuOpen || m.resultOpen) return;
    if (e.metaKey || e.ctrlKey) return;
    const digit = /^Digit([1-9])$/.exec(e.code)?.[1];
    if (digit) {
      if (e.altKey) { if (Number(digit) < 6 && m.selUnits.length) { this.groups.set(digit, m.selUnits.slice()); m.shell.toast(`${m.selUnits.length} birlik ${digit}. gruba kaydedildi. Shift + ${digit} ile çağır.`, 'flag', 'good'); } e.preventDefault(); return; }
      if (e.shiftKey) { const ids = (this.groups.get(digit) ?? []).filter((id) => unitById(m.s, id)); if (ids.length) { if (ids.join() === m.selUnits.join()) m.focus(ids); m.select(ids); } return; }
      // The panel may still show the previous selection if the last frame was slow.
      m.shell.render();
      document.querySelectorAll<HTMLElement>('.bottom .card')[Number(digit) - 1]?.click();
      return;
    }
    if (PAN[e.code]) { this.held.add(e.code); e.preventDefault(); return; }
    if (e.repeat) return;
    const act: Record<string, [string, string]> = { ' ': ['pause', ''], '.': ['idle', ''], q: ['army', ''], h: ['hero', ''], g: ['drawer', 'ops'], t: ['drawer', 'diplomacy'], b: ['drawer', 'battles'], x: ['halt', ''], f: ['follow', ''], j: ['advice', ''] };
    const a = act[e.key.toLocaleLowerCase('en')];
    if (a) { e.preventDefault(); m.act(...a); }
  }

  /** Moves the camera with held keys and, when switched on, with the pointer at the edge of the window. */
  steer(dt: number): void {
    let r = 0, f = 0;
    for (const k of this.held) { r += PAN[k][0]; f += PAN[k][1]; }
    const { x, y } = this.mouse, W = window.innerWidth, H = window.innerHeight;
    if (this.m.edge && this.mouse.in && !this.drag && document.hasFocus()) { if (x < 6) r--; if (x > W - 6) r++; if (y < 6) f++; if (y > H - 6) f--; }
    if (r || f) { const v = dt * (6 + this.m.world.stage.at.dist * 0.95); this.m.world.stage.pan(r * v, f * v); }
  }
}
