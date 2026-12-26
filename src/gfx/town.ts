import * as THREE from 'three';
import { BUILDINGS } from '../sim/data';
import type { Building, Fx, Game } from '../sim/types';
import { buildingModel, flagPole, rubbleModel, siteModel, type Model, type Point3 } from './buildings';
import type { Crew } from './crew';
import type { Sparks } from './effects';
import { matter } from './matter';
import { clamp, hash, lerp, smooth } from './noise';
import { Shape } from './shape';

interface Standing {
  b: Building; model: Model; look: string; x: number; y: number; z: number; size: number;
  root: THREE.Group; main: THREE.Mesh; near: THREE.Mesh;
  site: { pegs: THREE.Mesh; scaffold: THREE.Mesh; pile: THREE.Mesh; cut: { value: number }; material: THREE.Material } | null;
  smokeAt: number; doneAt: number; bornAt: number;
}
interface Ruin { root: THREE.Group; main: THREE.Object3D; rubble: THREE.Mesh; at: number; y: number; dir: number }

/** Buildings are modelled a little squat; standing them up keeps doors in proportion to people. */
export const TALL = 1.22;

/** Every building on the map: going up plank by plank, working, burning and coming down. */
export class Town {
  readonly group = new THREE.Group();
  readonly standing = new Map<number, Standing>();
  private solid = matter();
  private ruins: Ruin[] = [];
  private banners = new Map<string, THREE.Mesh>();

  constructor(private s: Game, private height: (x: number, z: number) => number, private hex: number[], private sparks: Sparks, private tread: (x: number, z: number, amount: number, radius: number) => void) {}

  private mesh(g: THREE.BufferGeometry, m: THREE.Material = this.solid): THREE.Mesh {
    const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; return o;
  }

  /** Where a building sits: the middle of its footprint, on the average height of its corners. */
  private seat(x: number, z: number, half: number): number {
    let y = 0;
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]]) y += this.height(x + i * half * 0.7, z + j * half * 0.7);
    return y / 5;
  }

  private raise(b: Building, now: number): Standing {
    const p = this.s.players[b.owner], size = BUILDINGS[b.type].size, x = b.tx + size / 2, z = b.ty + size / 2, y = this.seat(x, z, size / 2) + 0.01;
    const model = buildingModel(b.type, p.race, p.age, this.hex[b.owner]), root = new THREE.Group();
    root.position.set(x, y, z);
    const main = this.mesh(model.main), near = this.mesh(model.near);
    main.scale.y = near.scale.y = TALL;
    root.add(main, near);
    const e: Standing = { b, model, look: `${p.race}${p.age}`, x, y, z, size, root, main, near, site: null, smokeAt: 0, doneAt: b.progress >= 1 ? -1e9 : 0, bornAt: now };
    if (b.progress < 1) {
      const m = matter({ rising: true }), k = siteModel(size, model.height * TALL, this.hex[b.owner]);
      main.material = m;
      const pegs = this.mesh(k.pegs), scaffold = this.mesh(k.scaffold), pile = this.mesh(k.pile);
      root.add(pegs, scaffold, pile);
      e.site = { pegs, scaffold, pile, cut: m.userData.cut as { value: number }, material: m };
      near.visible = false;
    }
    this.group.add(root);
    this.standing.set(b.id, e);
    for (let i = 0; i < 14; i++) { const a = i / 14 * 6.283; this.tread(x + Math.cos(a) * size * 0.56, z + Math.sin(a) * size * 0.56, 0.34, 0.75); }
    return e;
  }

  feel(fx: Fx[], now: number, seen: (x: number, y: number) => boolean): void {
    for (const f of fx) {
      if (f.kind === 'razed') this.collapse(f.id, now, seen);
      if (f.kind === 'built') { const e = this.standing.get(f.id); if (e && seen(e.x, e.z)) this.celebrate(e); }
      if (f.kind === 'spawn') { const n = seen(f.x, f.y); if (n) this.sparks.burst(7, { x: f.x, y: this.height(f.x, f.y) + 0.08, z: f.y, life: 0.8, size: 0.2, grow: 1.4, color: 0xcbb68c, alpha: 0.5 }, 0.5, 0.3); }
    }
  }

  /** Dust rolls off and light rises: the moment the scaffolding comes away. */
  private celebrate(e: Standing): void {
    for (let i = 0; i < 26; i++) { const a = i / 26 * 6.283, r = e.size * 0.52; this.sparks.add({ x: e.x + Math.cos(a) * r, y: e.y + 0.1, z: e.z + Math.sin(a) * r, vx: Math.cos(a) * 0.9, vz: Math.sin(a) * 0.9, vy: 0.35 + Math.random() * 0.4, life: 1.3, size: 0.5, grow: 1.6, color: 0xd6c39a, alpha: 0.55 }); }
    for (let i = 0; i < 30; i++) this.sparks.add({ x: e.x + (Math.random() - 0.5) * e.size, y: e.y + Math.random() * e.model.height, z: e.z + (Math.random() - 0.5) * e.size, vy: 0.7 + Math.random() * 0.8, life: 1.4, size: 0.09, color: 0xffd97a, glow: 1, delay: Math.random() * 0.4 });
  }

  private collapse(id: number, now: number, seen: (x: number, y: number) => boolean): void {
    const e = this.standing.get(id);
    if (!e) return;
    this.standing.delete(id);
    const rubble = this.mesh(rubbleModel(e.size));
    rubble.position.set(e.x, e.y, e.z); rubble.rotation.y = hash(id) * 6.28;
    this.group.add(rubble);
    // Bare, trodden earth under the stones, which follows the ground where a flat plate would cut into it.
    this.tread(e.x, e.z, 0.95, e.size * 0.5);
    this.ruins.push({ root: e.root, main: e.main, rubble, at: now, y: e.y, dir: hash(id, 2) - 0.5 });
    if (!seen(e.x, e.z)) return;
    for (let i = 0; i < 60; i++) { const a = Math.random() * 6.283, r = Math.random() * e.size * 0.55; this.sparks.add({ x: e.x + Math.cos(a) * r, y: e.y + Math.random() * e.model.height, z: e.z + Math.sin(a) * r, vx: Math.cos(a) * 1.3, vz: Math.sin(a) * 1.3, vy: Math.random() * 0.9, life: 1.8 + Math.random(), size: 0.6, grow: 1.8, color: i % 3 ? 0xb9a686 : 0x6d6358, alpha: 0.6, delay: Math.random() * 0.7 }); }
    for (let i = 0; i < 34; i++) this.sparks.add({ x: e.x, y: e.y + e.model.height * 0.6, z: e.z, vx: (Math.random() - 0.5) * 4, vz: (Math.random() - 0.5) * 4, vy: 2 + Math.random() * 2, gravity: 7, drag: 0.4, life: 1.2, size: 0.12, shape: 1, color: i % 2 ? 0x8a6540 : 0x9b9488 });
  }

  update(dt: number, now: number, closeness: number, known: (b: Building) => boolean, last: (b: Building) => { progress: number }, seen: (x: number, y: number) => boolean, inView: (x: number, y: number, z: number) => boolean, crew: Crew): void {
    const s = this.s, live = new Set<number>();
    for (const b of s.buildings) {
      live.add(b.id);
      let e = this.standing.get(b.id);
      const p = s.players[b.owner];
      if (e && e.look !== `${p.race}${p.age}` && (seen(e.x, e.z) || !known(b))) {
        // A new age: the same building, rebuilt grander.
        const old = e; e.root.removeFromParent(); this.standing.delete(b.id);
        e = this.raise(b, now); e.bornAt = old.bornAt;
        if (known(b) && seen(e.x, e.z)) this.celebrate(e);
      }
      e ??= this.raise(b, now);
      e.b = b;
      e.root.visible = known(b);
      if (!e.root.visible) continue;
      e.near.visible = !e.site && closeness > 0.02;
      if (e.site) this.rise(e, last(b).progress, now);
      const on = seen(e.x, e.z) && inView(e.x, e.y, e.z);
      if (on) this.breathe(e, now, crew, closeness);
    }
    // Gone without a blow (cancelled, or its people were eliminated).
    for (const [id, e] of this.standing) if (!live.has(id)) { e.root.removeFromParent(); this.standing.delete(id); }
    this.ruins = this.ruins.filter((r) => {
      const t = (now - r.at) / 1000, k = smooth(0, 1.5, t);
      r.root.position.y = r.y - k * k * 2.6; r.root.rotation.z = r.dir * k * 0.5; r.root.rotation.x = r.dir * k * 0.3; r.root.visible = t < 1.6;
      r.rubble.position.y = r.y - 0.4 * (1 - k) - smooth(38, 46, t) * 0.7;
      if (t < 46) return true;
      r.root.removeFromParent(); r.rubble.removeFromParent();
      return false;
    });
    this.flags();
  }

  private rise(e: Standing, t: number, now: number): void {
    const site = e.site!, H = e.model.height * TALL;
    // Pegs first, then poles, then the walls climb behind them; the poles come away at the end.
    site.scaffold.scale.y = clamp(smooth(0.02, 0.2, t), 0.02, 1);
    site.scaffold.visible = t > 0.02;
    site.scaffold.position.y = -smooth(0.95, 1, t) * 0.4;
    site.cut.value = e.y + lerp(-0.1, H + 0.6, smooth(0.08, 0.97, t));
    e.main.visible = t > 0.07;
    site.pile.scale.set(1, clamp(1 - t * 0.85, 0.15, 1), 1);
    site.pile.visible = t < 0.96;
    if (t < 1) return;
    e.root.remove(site.pegs, site.scaffold, site.pile);
    e.main.material = this.solid; e.main.visible = true; site.material.dispose(); e.site = null; e.doneAt = now;
  }

  /** Smoke, sparks, fire and the people who work inside. */
  private breathe(e: Standing, now: number, crew: Crew, closeness: number): void {
    const b = e.b, at = (p: Point3) => ({ x: e.x + p.x, y: e.y + p.y * TALL, z: e.z + p.z }), busy = b.queue.length > 0 || !!b.research;
    if (b.progress < 1) return;
    if (now >= e.smokeAt) {
      e.smokeAt = now + (busy ? 230 : 620) * (0.7 + Math.random() * 0.6);
      for (const q of e.model.smoke) { const p = at(q); this.sparks.add({ ...p, vx: 0.16, vy: 0.42 + Math.random() * 0.16, vz: 0.05, drag: 0.35, life: 3.4, size: busy ? 0.26 : 0.18, grow: 3, color: busy ? 0x8f8a84 : 0xd9d6d0, alpha: busy ? 0.42 : 0.26 }); }
      const hurt = 1 - b.hp / b.maxHp;
      if (hurt > 0.3) for (let i = 0; i < Math.ceil(hurt * 4); i++) {
        const x = e.x + (Math.random() - 0.5) * e.size * 0.7, z = e.z + (Math.random() - 0.5) * e.size * 0.6, y = e.y + e.model.height * TALL * (0.35 + Math.random() * 0.45);
        this.sparks.add({ x, y, z, vy: 0.7, vx: 0.2, life: 2.6, size: 0.36, grow: 2.4, color: 0x35302d, alpha: 0.5, drag: 0.4 });
        if (hurt > 0.55) for (let k = 0; k < 4; k++) this.sparks.add({ x: x + (Math.random() - 0.5) * 0.2, y, z: z + 0.1, vy: 0.9 + Math.random() * 0.5, life: 0.55, size: 0.28, grow: -0.6, color: k % 2 ? 0xff8a2a : 0xffc24a, glow: 0.9, alpha: 0.85, delay: k * 0.06 });
      }
    }
    if (!busy || closeness < 0.05) return;
    const guest = (n: number, cls: string, x: number, z: number, heading: number, act: 'fight' | 'build') => crew.guest(`${b.id}:${n}`, b.owner, cls, e.x + x, e.z + z, heading, act, now);
    if (b.type === 'barracks') { guest(0, 'infantry', -0.6, 1.28, Math.PI, 'fight'); guest(1, 'infantry', 0.62, 1.3, Math.PI, 'fight'); }
    else if (b.type === 'archery') { guest(0, 'archer', 0.35, 1.05, Math.PI, 'fight'); guest(1, 'archer', 0.95, 1.05, Math.PI, 'fight'); }
    else if (b.type === 'stable') guest(0, 'cavalry', Math.sin(now / 1500) * 0.55, 0.85 + Math.cos(now / 1500) * 0.28, now / 1500 + Math.PI / 2, 'fight');
    else if (b.type === 'blacksmith') { guest(0, 'villager', 0.62, 0.5, Math.PI, 'build'); if (Math.random() < 0.06) this.sparks.burst(7, { ...at(e.model.spark), life: 0.5, size: 0.05, color: 0xffb648, glow: 1, gravity: 4 }, 1.1, 1.3, 0.02); }
  }

  /** A partner's flag flies in front of each hall while a pact lasts; an ally's has a golden sun above it. */
  private flags(): void {
    const s = this.s, want = new Set<string>();
    for (const e of this.standing.values()) {
      if (e.b.type !== 'towncenter' || e.b.progress < 1 || !e.root.visible) continue;
      let n = 0;
      for (const o of s.players) {
        const pact = o.id !== e.b.owner && o.alive ? s.diplo.pacts[e.b.owner][o.id] : null;
        if (!pact) continue;
        const key = `${e.b.id}:${o.id}:${pact.allied ? 1 : 0}`;
        want.add(key);
        if (!this.banners.has(key)) {
          const m = new Shape(5); flagPole(m, 0, -0.1, 0, 1.55, this.hex[o.id], 0.46);
          if (pact.allied) { m.torus(0.1, 0.02, 0xffd45a, { y: 1.62, glow: 0.5 }, 6.283, 12); for (let i = 0; i < 8; i++) m.box(0.02, 0.07, 0.02, 0xffd45a, { x: Math.sin(i * 0.785) * 0.16, y: 1.62 + Math.cos(i * 0.785) * 0.16, rz: -i * 0.785, glow: 0.5 }); }
          const f = this.mesh(m.build()); f.position.set(e.x + 0.62 + n * 0.5, this.height(e.x + 0.62 + n * 0.5, e.z + 1.75), e.z + 1.75);
          this.group.add(f); this.banners.set(key, f);
        }
        n++;
      }
    }
    for (const [k, f] of this.banners) if (!want.has(k)) { f.removeFromParent(); f.geometry.dispose(); this.banners.delete(k); }
  }
}
