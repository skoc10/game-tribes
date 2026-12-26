import * as THREE from 'three';
import { BUILDINGS, UNITS } from '../sim/data';
import { rangeOf } from '../sim/combat';
import { buildingById, unitById } from '../sim/state';
import { T_BUSH, T_CRYSTAL, T_TREE, type Fx, type Game, type RaceId, type Unit } from '../sim/types';
import { matter } from './matter';
import { clamp, hash, lerp, smooth } from './noise';
import { BEAST, HORSE, JOINT, SKINS, figure, loadModel, toolModel, type Load, type Tool } from './people';

/** What somebody is seen doing. Chosen from the simulation, never fed back into it. */
export type Act = 'idle' | 'walk' | 'chop' | 'mine' | 'pick' | 'farm' | 'build' | 'fight' | 'fall' | 'cheer';
const PERIOD: Partial<Record<Act, number>> = { chop: 1.25, mine: 1.15, pick: 1.7, farm: 1.5, build: 0.72 };
const TOOL: Partial<Record<Act, Tool>> = { chop: 'axe', mine: 'pick', pick: 'basket', farm: 'scythe', build: 'hammer' };
/** The part of each work cycle at which the tool lands. */
const IMPACT = 0.52;

export interface Actor {
  id: number; owner: number; type: string; cls: string; race: RaceId; scale: number;
  x: number; y: number; z: number; heading: number;
  /** Nudge that keeps people sharing a tile from standing inside each other. */
  ox: number; oz: number;
  speed: number; stride: number; act: Act; clock: number;
  strikeAt: number; hitAt: number; bornAt: number; fellAt: number; aimAt: number;
  /** What this villager has gathered since the last full load. */
  load: number; loadKind: Load | null;
  seen: number; shown: boolean;
}

export interface CrewEvents {
  /** A tool lands: chips, sparks, dust and a sound belong here. */
  work(act: Act, a: Actor, x: number, y: number, z: number): void;
  step(a: Actor): void;
  /** A villager has filled a load (about ten of something). */
  haul(a: Actor, kind: Load, amount: number): void;
}

const WHITE = new THREE.Color(1, 1, 1);

/** All copies of one body part, drawn in a single call. */
/** Paints people who stand behind something as a flat shape in their side's colour, so nobody is lost behind a tree or a roof. */
const BEHIND = new THREE.ShaderMaterial({
  // Drawn after the land and buildings but before the people, so it only ever compares with what hides them.
  depthFunc: THREE.GreaterDepth, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  vertexShader: 'attribute vec3 iTeam; attribute float iFlash; varying vec3 vTeam; void main() { vTeam = iTeam; gl_Position = iFlash < 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
  fragmentShader: 'varying vec3 vTeam; void main() { gl_FragColor = vec4(mix(vTeam, vec3(1.0), 0.22), 0.62); }',
});
const SHOWN_BEHIND = /:(torso|head|hbody|hhead)$/;

class Bucket {
  mesh: THREE.InstancedMesh;
  private behind: THREE.InstancedMesh | null = null;
  n = 0;
  private team!: THREE.InstancedBufferAttribute; private skin!: THREE.InstancedBufferAttribute; private flash!: THREE.InstancedBufferAttribute;
  constructor(private source: THREE.BufferGeometry, private material: THREE.Material, private home: THREE.Object3D, private ghost: boolean, private room = 16) { this.mesh = this.make(); }

  private make(): THREE.InstancedMesh {
    const g = new THREE.BufferGeometry();
    for (const k of ['position', 'normal', 'color', 'aFx']) g.setAttribute(k, this.source.getAttribute(k));
    this.team = new THREE.InstancedBufferAttribute(new Float32Array(this.room * 3), 3);
    this.skin = new THREE.InstancedBufferAttribute(new Float32Array(this.room * 3), 3);
    this.flash = new THREE.InstancedBufferAttribute(new Float32Array(this.room), 1);
    for (const a of [this.team, this.skin, this.flash]) a.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iTeam', this.team); g.setAttribute('iSkin', this.skin); g.setAttribute('iFlash', this.flash);
    const m = new THREE.InstancedMesh(g, this.material, this.room);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; m.count = 0; m.renderOrder = 1;
    this.home.add(m);
    if (this.ghost) {
      this.behind?.removeFromParent();
      const b = this.behind = new THREE.InstancedMesh(g, BEHIND, this.room);
      b.instanceMatrix = m.instanceMatrix; b.frustumCulled = false; b.count = 0; b.renderOrder = 0.5;
      this.home.add(b);
    }
    return m;
  }

  push(m: THREE.Matrix4, team: THREE.Color, skin: THREE.Color, flash: number): void {
    if (this.n >= this.room) {
      const old = this.mesh, t = this.team.array, k = this.skin.array, f = this.flash.array, mm = old.instanceMatrix.array;
      this.room *= 2;
      this.mesh = this.make();
      (this.team.array as Float32Array).set(t); (this.skin.array as Float32Array).set(k); (this.flash.array as Float32Array).set(f);
      (this.mesh.instanceMatrix.array as Float32Array).set(mm);
      this.home.remove(old); old.geometry.dispose(); old.dispose();
    }
    const i = this.n++;
    this.mesh.setMatrixAt(i, m);
    this.team.setXYZ(i, team.r, team.g, team.b); this.skin.setXYZ(i, skin.r, skin.g, skin.b); this.flash.setX(i, flash);
  }

  flush(): void {
    this.mesh.count = this.n; this.mesh.visible = this.n > 0;
    if (this.behind) { this.behind.count = this.n; this.behind.visible = this.n > 0; }
    if (this.n) { this.mesh.instanceMatrix.needsUpdate = true; this.team.needsUpdate = true; this.skin.needsUpdate = true; this.flash.needsUpdate = true; }
    this.n = 0;
  }
}

/** Joint angles of one figure at one moment. Reset before every use. */
class Pose {
  drop = 0; fwd = 0; lean = 0; twist = 0; roll = 0; nod = 0; look = 0;
  /** Swing (negative = forward and up) and spread of each arm; r is the hand with the weapon. */
  ra = 0; rs = 0; la = 0; ls = 0; rl = 0; ll = 0;
  /** Tilt of what each hand holds, measured from upright. */
  main = 0; mainRoll = 0; off = 0; offTurn = 0; offUp = 0;
  hop = 0;
  clear(): this { return Object.assign(this, REST); }
}
const REST = { drop: 0, fwd: 0, lean: 0, twist: 0, roll: 0, nod: 0, look: 0, ra: 0, rs: 0, la: 0, ls: 0, rl: 0, ll: 0, main: 0, mainRoll: 0, off: 0, offTurn: 0, offUp: 0, hop: 0 };

/** Fast down, slow up: the rhythm of anything swung by hand. Returns 0 at rest, 1 raised, dips below 0 on impact. */
function swing(t: number): number {
  if (t < 0.4) return smooth(0, 0.4, t);
  if (t < IMPACT) return 1 - smooth(0.4, IMPACT, t) * 1.15;
  return -0.15 * (1 - smooth(IMPACT, 1, t));
}

export const SCALE: Record<string, number> = { villager: 0.72, scout: 0.7, infantry: 0.78, archer: 0.76, cavalry: 0.8, hero: 0.98, beast: 0.95 };

/** Everyone alive on the map: moves them smoothly, works out what they are doing and draws them. */
export class Crew {
  readonly group = new THREE.Group();
  readonly actors = new Map<number, Actor>();
  private buckets = new Map<string, Bucket>();
  private material = matter({ crew: true });
  private skins = SKINS.map((c) => new THREE.Color(c));
  private pose = new Pose();
  private falling: Actor[] = [];
  private m = { root: new THREE.Matrix4(), body: new THREE.Matrix4(), part: new THREE.Matrix4(), hand: new THREE.Matrix4(), tmp: new THREE.Matrix4(), horse: new THREE.Matrix4() };
  private q = new THREE.Quaternion(); private e = new THREE.Euler(); private v = new THREE.Vector3(); private one = new THREE.Vector3(1, 1, 1);

  constructor(private s: Game, private height: (x: number, z: number) => number, private colors: THREE.Color[], private on: CrewEvents) {}

  /** Turns this tick's blows into movement: attackers swing, victims flinch, the fallen kneel. */
  feel(fx: Fx[], now: number): void {
    for (const f of fx) {
      if (f.kind === 'strike') {
        const a = this.actors.get(f.from), b = f.building ? undefined : this.actors.get(f.to);
        if (a) { a.strikeAt = now; a.aimAt = Math.atan2(f.tx - a.x, f.ty - a.z); }
        if (b) b.hitAt = now + (f.ranged ? 260 : 60);
      } else if (f.kind === 'death') {
        const a = this.actors.get(f.id);
        if (a) { a.fellAt = now; a.act = 'fall'; a.clock = 0; this.falling.push(a); this.actors.delete(f.id); }
      }
    }
  }

  /** Whoever the unit is fighting, in map coordinates. */
  private foe(u: Unit): { x: number; y: number } | null {
    const o = u.order;
    if (o.kind === 'attack' && o.building) {
      const b = buildingById(this.s, o.target);
      if (b) { const n = BUILDINGS[b.type].size - 0.3; return { x: clamp(u.x, b.tx + 0.3, b.tx + n), y: clamp(u.y, b.ty + 0.3, b.ty + n) }; }
    }
    const t = unitById(this.s, o.kind === 'attack' && !o.building ? o.target : u.target);
    return t ? { x: t.x, y: t.y } : null;
  }

  private actOf(u: Unit, a: Actor, now: number): { act: Act; face: { x: number; y: number } | null; spot: { x: number; y: number } | null } {
    const s = this.s, o = u.order, there = !!u.path && u.pathIdx >= u.path.length;
    if (there && o.kind === 'gather') {
      const at = { x: (o.tile % s.w) + 0.5, y: Math.floor(o.tile / s.w) + 0.5 };
      // Step up to the trunk instead of swinging from a tile away.
      const reach = o.terrain === T_TREE ? 0.42 : 0.5, d = Math.hypot(at.x - u.x, at.y - u.y) || 1;
      return { act: o.terrain === T_TREE ? 'chop' : o.terrain === T_CRYSTAL ? 'mine' : o.terrain === T_BUSH ? 'pick' : 'idle', face: at, spot: { x: at.x - ((at.x - u.x) / d) * reach, y: at.y - ((at.y - u.y) / d) * reach } };
    }
    if (there && o.kind === 'farm') {
      const b = buildingById(s, o.building);
      if (b) {
        // Moves along the rows: a while in one place, then on to the next.
        const turn = Math.floor(now / 7000 + hash(u.id) * 9), at = (n: number) => ({ x: b.tx + 0.35 + hash(n, u.id) * 1.0, y: b.ty + 0.45 + hash(n, u.id + 9) * 1.25 });
        const p = at(turn), next = at(turn + 1);
        return { act: 'farm', face: { x: p.x + (next.x > p.x ? 1 : -1), y: p.y }, spot: p };
      }
    }
    if (there && o.kind === 'build') {
      const b = buildingById(s, o.building), size = b ? BUILDINGS[b.type].size : 2;
      if (b) {
        const c = { x: b.tx + size / 2, y: b.ty + size / 2 }, h = size / 2 + 0.16;
        // Works along the wall it stands at.
        const slide = (hash(Math.floor(now / 5200 + hash(u.id) * 7), u.id) - 0.5) * (size - 0.6);
        const side = Math.abs(u.x - c.x) > Math.abs(u.y - c.y);
        return { act: 'build', face: side ? { x: c.x, y: clamp(c.y + slide, b.ty, b.ty + size) } : { x: clamp(c.x + slide, b.tx, b.tx + size), y: c.y }, spot: side ? { x: c.x + Math.sign(u.x - c.x) * h, y: c.y + slide } : { x: c.x + slide, y: c.y + Math.sign(u.y - c.y) * h } };
      }
    }
    const foe = this.foe(u);
    if (foe && (now - a.strikeAt < 2200 || Math.hypot(foe.x - u.x, foe.y - u.y) < rangeOf(s, u) + 1.7)) return { act: 'fight', face: foe, spot: null };
    if (s.winner >= 0 && (u.owner === s.winner || u.owner === s.coWinner)) return { act: 'cheer', face: null, spot: null };
    return { act: 'idle', face: null, spot: null };
  }

  /** Moves everyone to where they are `alpha` of the way through the current tick. */
  update(alpha: number, dt: number, now: number, visible: (x: number, y: number) => boolean, paused: boolean): void {
    const s = this.s, cells = new Map<number, Actor[]>(), k = (r: number) => 1 - Math.exp(-dt * r);
    for (const u of s.units) {
      let a = this.actors.get(u.id);
      const ux = lerp(u.px, u.x, alpha), uz = lerp(u.py, u.y, alpha);
      if (!a) {
        const cls = UNITS[u.type].cls;
        a = { id: u.id, owner: u.owner, type: u.type, cls, race: u.owner >= 0 ? s.players[u.owner].race : 'kul', scale: 1, x: ux, z: uz, y: 0, heading: hash(u.id) * 6.28, ox: 0, oz: 0,
          speed: 0, stride: hash(u.id) * 6, act: 'idle', clock: hash(u.id, 3), strikeAt: -1e9, hitAt: -1e9, bornAt: s.tick < 5 ? -1e9 : now, fellAt: 0, aimAt: 0, load: hash(u.id, 5) * 8, loadKind: null, seen: 0, shown: true };
        this.actors.set(u.id, a);
      }
      a.seen = now; a.shown = visible(u.x, u.y);
      a.scale = (SCALE[a.cls] ?? 0.75) * (a.cls === 'beast' ? 0.86 + 0.16 * Math.sqrt(u.scale) : a.cls === 'hero' ? 0.96 + 0.05 * u.scale : 1);
      const { act, face, spot } = this.actOf(u, a, now);
      const wx = (spot?.x ?? ux) + a.ox, wz = (spot?.y ?? uz) + a.oz;
      let dx = wx - a.x, dz = wz - a.z;
      const far = Math.hypot(dx, dz);
      if (far > 3) { a.x = wx; a.z = wz; dx = dz = 0; } else {
        // Working people shuffle between spots at a walk; marching ones follow the simulation closely.
        const limit = spot ? 0.9 * dt : Infinity, step = Math.min(far * k(spot ? 6 : 16), limit) / (far || 1);
        dx *= step; dz *= step;
        a.x += dx; a.z += dz;
      }
      const v = dt > 0 ? Math.hypot(dx, dz) / dt : 0;
      a.speed = lerp(a.speed, paused ? 0 : v, k(10));
      a.y = this.height(a.x, a.z);
      const moving = a.speed > (spot ? 0.3 : 0.18);
      const next: Act = act === 'fight' ? 'fight' : moving ? 'walk' : act;
      if (next !== a.act) { a.act = next; if (next !== 'fight') a.clock = hash(a.id, now | 0) * 0.35; }
      const want = moving && act !== 'fight' ? Math.atan2(dx, dz) : act === 'fight' && face ? Math.atan2(face.x - a.x, face.y - a.z) : face ? Math.atan2(face.x - a.x, face.y - a.z) : a.heading;
      a.heading += Math.atan2(Math.sin(want - a.heading), Math.cos(want - a.heading)) * k(moving ? 11 : 8);
      const before = Math.floor(a.stride / Math.PI);
      a.stride += (paused ? 0 : v * dt) * (9.5 / a.scale) * (a.cls === 'cavalry' || a.type === 'scout' ? 0.62 : 1);
      if (moving && a.shown && Math.floor(a.stride / Math.PI) !== before) this.on.step(a);
      if (!paused) this.toil(a, u, dt);
      const c = Math.floor(a.x) + Math.floor(a.z) * 4096, list = cells.get(c);
      if (list) list.push(a); else cells.set(c, [a]);
    }
    for (const [id, a] of this.actors) if (a.seen !== now) this.actors.delete(id);
    this.spread(cells, dt);
    this.falling = this.falling.filter((a) => now - a.fellAt < 1900);
  }

  private toil(a: Actor, u: Unit, dt: number): void {
    const period = PERIOD[a.act];
    if (!period) { a.clock += dt; return; }
    const was = a.clock % 1;
    a.clock += dt / (period * (0.94 + hash(a.id, 7) * 0.12));
    const t = a.clock % 1;
    if (was < IMPACT && t >= IMPACT && a.shown) {
      const reach = 0.3 * a.scale + 0.12;
      this.on.work(a.act, a, a.x + Math.sin(a.heading) * reach, a.y + (a.act === 'chop' ? 0.24 : a.act === 'build' ? 0.3 : 0.1), a.z + Math.cos(a.heading) * reach);
    }
    const kind: Load | null = a.act === 'chop' ? 'wood' : a.act === 'mine' ? 'crystal' : a.act === 'pick' || a.act === 'farm' ? 'food' : null;
    if (!kind) return;
    if (a.loadKind !== kind) { a.loadKind = kind; a.load = 0; }
    a.load += this.rate(u, a.act) * dt;
    if (a.load >= 10) { a.load -= 10; if (a.shown) this.on.haul(a, kind, 10); }
  }
  /** What a villager earns per second at this work; supplied by the game so the numbers shown are the real ones. */
  rate: (u: Unit, act: Act) => number = () => 0.6;

  /** Nudges neighbours apart, so a crowd looks like a crowd and not like one soldier. */
  private spread(cells: Map<number, Actor[]>, dt: number): void {
    const relax = Math.exp(-dt * 1.2);
    for (const a of this.actors.values()) { a.ox *= relax; a.oz *= relax; }
    for (const [c, list] of cells) for (const a of list) for (const d of [0, 1, 4095, 4096, 4097]) {
      const other = d ? cells.get(c + d) : list;
      if (!other) continue;
      for (const b of other) {
        if (d === 0 && b.id <= a.id) continue;
        const need = (a.cls === 'cavalry' || b.cls === 'cavalry' ? 0.56 : 0.42) * (a.cls === 'beast' || b.cls === 'beast' ? 1.3 : 1);
        let dx = b.x - a.x, dz = b.z - a.z, dist = Math.hypot(dx, dz);
        if (dist >= need) continue;
        if (dist < 0.01) { const t = hash(a.id, b.id) * 6.28; dx = Math.sin(t); dz = Math.cos(t); dist = 1; }
        const f = Math.min(1, dt * 9) * (need - dist) * 0.5 / dist, lim = 0.55;
        a.ox = clamp(a.ox - dx * f, -lim, lim); a.oz = clamp(a.oz - dz * f, -lim, lim);
        b.ox = clamp(b.ox + dx * f, -lim, lim); b.oz = clamp(b.oz + dz * f, -lim, lim);
      }
    }
  }

  private guests = new Map<string, Actor>();
  /** Somebody who belongs to a building rather than to an army: a recruit at the dummy, a smith at the anvil. */
  guest(key: string, owner: number, cls: string, x: number, z: number, heading: number, act: Act, now: number): void {
    let a = this.guests.get(key);
    if (!a) {
      const n = Math.abs(key.split('').reduce((h, c) => Math.imul(h, 31) + c.charCodeAt(0), 7)) % 9999;
      a = { id: n, owner, type: cls, cls, race: this.s.players[owner].race, scale: (SCALE[cls] ?? 0.75) * 0.94, x, z, y: 0, heading, ox: 0, oz: 0, speed: 0, stride: 0, act, clock: hash(n), strikeAt: now + hash(n) * 1200, hitAt: -1e9, bornAt: now, fellAt: 0, aimAt: 0, load: 0, loadKind: null, seen: now, shown: true };
      this.guests.set(key, a);
    }
    const v = Math.hypot(x - a.x, z - a.z) / Math.max(0.001, (now - a.seen) / 1000);
    a.speed = lerp(a.speed, Math.min(v, 4), 0.1); a.stride += Math.hypot(x - a.x, z - a.z) * 7;
    a.x = x; a.z = z; a.y = this.height(x, z) + 0.02; a.heading = heading; a.seen = now;
    if (act === 'fight' && now - a.strikeAt > 1500) { a.strikeAt = now; if (cls === 'archer') this.onPractice(a); }
    if (act !== 'fight') a.clock += 0.016 / 0.8;
  }
  /** An archer looses at a target on the range. */
  onPractice: (a: Actor) => void = () => {};

  // --- drawing -------------------------------------------------------------------------------

  private bucket(key: string, make: () => THREE.BufferGeometry | undefined): Bucket | null {
    let b = this.buckets.get(key);
    if (!b) { const g = make(); if (!g) return null; b = new Bucket(g, this.material, this.group, SHOWN_BEHIND.test(key)); this.buckets.set(key, b); }
    return b;
  }

  private place(out: THREE.Matrix4, parent: THREE.Matrix4, x: number, y: number, z: number, rx: number, ry: number, rz: number, order: THREE.EulerOrder = 'YXZ'): THREE.Matrix4 {
    this.e.set(rx, ry, rz, order);
    this.m.tmp.compose(this.v.set(x, y, z), this.q.setFromEuler(this.e), this.one);
    return out.multiplyMatrices(parent, this.m.tmp);
  }

  /** Works out the joint angles for what an actor is doing right now. */
  private strikePose(p: Pose, a: Actor, u: Unit | undefined, now: number): void {
    const since = (now - a.strikeAt) / 1000, wait = u ? u.cooldown : Math.max(0, 1.5 - since), sword = this.style(a);
    // Draws back as the next blow comes due, then lands it.
    const wind = since > 0.35 ? 1 - smooth(0.02, 0.42, wait) : 0, hit = since < 0.35 ? Math.sin(Math.min(1, since / 0.13) * (Math.PI / 2)) * (1 - smooth(0.16, 0.35, since)) : 0;
    p.drop = 0.022; p.rl = 0.32; p.ll = -0.34; p.twist = -0.3; p.la = -0.95; p.ls = 0.1; p.offTurn = 0.3; p.offUp = 0.02;
    if (sword === 'bow') {
      // Side-on to the target, bow arm out, the other hand at the cheek.
      p.twist = -1.0; p.look = 1.0; p.la = -1.5; p.ls = 0; p.off = 0; p.offTurn = 1.0;
      p.ra = -1.35 - 0.1 * wind; p.rs = lerp(-0.65, 0.95, wind) - hit * 0.5;
      p.lean = -0.05 * wind;
    } else if (sword === 'thrust') {
      p.ra = lerp(-0.55, 0.35, wind) - hit * 1.25; p.main = lerp(1.15, 1.42, Math.max(wind, hit)); p.fwd = hit * 0.13 - wind * 0.03; p.lean = hit * 0.28 - wind * 0.08; p.twist = lerp(-0.3, -0.55, wind) + hit * 0.7;
    } else {
      p.ra = lerp(-1.0, -2.75, wind) + hit * 0.45; p.main = lerp(0.35, -0.55, wind) + hit * 1.55; p.rs = -0.15 - 0.25 * wind; p.fwd = hit * 0.11; p.lean = hit * 0.3 - wind * 0.1; p.twist = lerp(-0.25, -0.6, wind) + hit * 0.85;
    }
  }
  private style(a: Actor): 'bow' | 'thrust' | 'slash' {
    if (a.cls === 'archer') return 'bow';
    if (a.cls === 'infantry') return a.race === 'sancak' || a.race === 'yaprak' ? 'thrust' : 'slash';
    if (a.cls === 'cavalry') return a.race === 'kul' ? 'slash' : 'thrust';
    return a.cls === 'hero' && a.race === 'yaprak' ? 'thrust' : 'slash';
  }

  private human(p: Pose, a: Actor, u: Unit | undefined, now: number): void {
    const t = a.clock % 1, time = now / 1000, calm = Math.sin(time * 1.7 + a.id) * 0.5 + 0.5;
    const armed = a.cls !== 'villager' && a.type !== 'scout';
    p.la = 0.06; p.ra = 0.04; p.rs = -0.12; p.ls = 0.12;
    p.main = armed ? 0.04 : 0; p.offTurn = 0.7; p.off = 0;
    switch (a.act) {
      case 'walk': {
        const f = Math.sin(a.stride), run = clamp(a.speed / 1.6, 0.35, 1);
        p.rl = f * 0.75 * run; p.ll = -f * 0.75 * run; p.ra = -f * 0.55 * run; p.la = f * 0.55 * run;
        p.drop = -Math.abs(Math.cos(a.stride)) * 0.02 * run; p.lean = 0.1 * run; p.twist = -f * 0.12;
        if (a.load > 4 && a.cls === 'villager' && a.loadKind) p.lean += 0.12;
        if (armed) { p.ra = -0.75 + f * 0.08; p.main = a.cls === 'archer' ? 0 : 0.3; p.la = lerp(p.la, -0.55, 0.6); }
        if (u?.form === 'shield' && u.inForm) { p.la = -1.25; p.offTurn = 0.05; }
        if (u?.form === 'wedge' && u.inForm) { p.main = 1.1; p.lean += 0.08; }
        break;
      }
      case 'chop': case 'mine': {
        const w = swing(t), side = a.act === 'chop' ? 0.5 : 0.12;
        p.ra = -1.15 - w * 1.45; p.la = -1.05 - w * 1.4; p.rs = 0.3; p.ls = -0.35; p.main = 1.2 - w * 1.75; p.mainRoll = a.act === 'chop' ? 0.75 : 0;
        p.lean = 0.3 - w * 0.38; p.twist = -side * w - 0.1; p.rl = 0.28; p.ll = -0.3; p.drop = 0.02 + (1 - Math.max(0, w)) * 0.018; p.nod = 0.15;
        break;
      }
      case 'pick': {
        const f = Math.sin(t * Math.PI * 2);
        p.drop = 0.1; p.rl = -1.25; p.ll = 0.75; p.lean = 0.45 + f * 0.08; p.ra = -1.35 - f * 0.35; p.rs = 0.25 + f * 0.15; p.la = -0.5; p.ls = 0.28; p.nod = 0.25; p.twist = f * 0.12;
        break;
      }
      case 'farm': {
        const f = Math.sin(t * Math.PI * 2);
        p.twist = f * 0.62; p.lean = 0.34; p.ra = -0.95; p.la = -0.85; p.rs = 0.35; p.ls = -0.35; p.main = 2.25; p.mainRoll = f * 0.35; p.rl = 0.2; p.ll = -0.22; p.nod = 0.2; p.drop = 0.015;
        break;
      }
      case 'build': {
        const w = swing(t);
        p.ra = -1.35 - w * 1.0; p.main = 1.35 - w * 1.5; p.la = -1.3; p.ls = -0.15; p.lean = 0.13 - w * 0.1; p.rl = 0.2; p.ll = -0.2; p.twist = -w * 0.25; p.nod = -0.05;
        break;
      }
      case 'fight': {
        this.strikePose(p, a, u, now);
        if (a.speed > 0.35) { const f = Math.sin(a.stride); p.rl = f * 0.7; p.ll = -f * 0.7; }
        if (u?.form === 'shield' && u.inForm) { p.la = -1.4; p.offTurn = 0.12; p.drop += 0.02; }
        break;
      }
      case 'cheer': {
        const j = Math.abs(Math.sin(time * 4.2 + a.id));
        p.hop = j * 0.09; p.ra = -2.75 - j * 0.2; p.la = -2.6; p.rs = -0.25; p.ls = 0.3; p.main = -0.1; p.nod = -0.25; p.rl = j * 0.3; p.ll = -j * 0.3;
        break;
      }
      case 'fall': {
        const k = smooth(0, 0.4, (now - a.fellAt) / 1000);
        p.drop = 0.125 * k; p.rl = -1.35 * k; p.ll = 0.95 * k; p.lean = 0.42 * k; p.nod = 0.5 * k; p.ra = -0.5 * k; p.la = -0.25 * k; p.main = 0.15 * k; p.offTurn = 0.5;
        break;
      }
      default: {
        // Standing about: breathing, a glance to one side, a shift of weight.
        const glance = Math.sin(time * 0.37 + a.id * 1.7), g = Math.sign(glance) * smooth(0.55, 0.85, Math.abs(glance));
        p.look = g * 0.75; p.drop = calm * 0.004; p.lean = -0.01 + calm * 0.012; p.roll = g * 0.02; p.rl = 0.05; p.ll = -0.06; p.rs = -0.14 - calm * 0.02;
        if (armed) { p.ra = -0.45; p.main = 0.02; p.la = -0.35; }
        if (a.cls === 'hero') { p.ra = -0.25; p.main = a.race === 'yaprak' ? 0 : 2.75; p.nod = -0.06; }
        if (u?.stance === 'hold' && armed) { p.la = -0.95; p.offTurn = 0.1; p.rl = 0.22; p.ll = -0.24; p.drop = 0.012; }
        if (u?.form === 'shield' && u.inForm) { p.la = -1.35; p.offTurn = 0.05; p.drop = 0.03; }
      }
    }
    const hurt = 1 - smooth(0, 0.32, (now - a.hitAt) / 1000);
    if (now > a.hitAt && hurt > 0 && a.act !== 'fall') { p.lean -= 0.34 * hurt; p.fwd -= 0.06 * hurt; p.nod -= 0.2 * hurt; }
  }

  private drawHuman(a: Actor, u: Unit | undefined, now: number, base: THREE.Matrix4, seat: number, team: THREE.Color, skin: THREE.Color, flash: number): void {
    const f = figure(a.race, a.cls), p = this.pose.clear(), key = `${a.race}:${a.cls}`, m = this.m;
    this.human(p, a, u, now);
    const riding = seat > 0;
    if (riding) { p.rl = p.ll = -0.55; p.drop = 0; if (a.act === 'walk') { p.lean = 0.12 + clamp(a.speed / 3, 0, 1) * 0.16; p.ra = a.cls === 'cavalry' ? -0.55 : -0.35; p.la = -0.75; p.main = a.cls === 'cavalry' ? (a.race === 'kul' ? 0.15 : 0.5) : 0.06; p.hop = Math.abs(Math.sin(a.stride)) * 0.022; } else if (a.act === 'idle') { p.la = -0.6; p.ra = -0.4; } }
    const put = (part: string, g: THREE.BufferGeometry | undefined, mat: THREE.Matrix4) => { if (g) this.bucket(`${key}:${part}`, () => g)?.push(mat, team, skin, flash); };
    const hip = JOINT.hip - p.drop + p.hop + seat;
    for (const e of [-1, 1]) put('leg', f.leg, this.place(m.part, base, e * JOINT.hipX, hip, p.fwd, e < 0 ? p.rl : p.ll, 0, riding ? e * 0.62 : 0, 'XYZ'));
    this.place(m.body, base, 0, hip, p.fwd, p.lean, p.twist, p.roll);
    put('torso', f.torso, m.body);
    put('head', f.head, this.place(m.part, m.body, 0, JOINT.neck, 0, p.nod, p.look, 0));
    // Load on the back, once there is something worth showing.
    if (a.cls === 'villager' && a.loadKind && a.load > 2.5) {
      this.place(m.part, m.body, 0, a.loadKind === 'wood' ? 0.2 : 0.12, -0.13, 0.12, a.loadKind === 'wood' ? Math.PI / 2 : 0, 0);
      const k = a.loadKind; this.bucket(`load:${k}`, () => loadModel(k))?.push(m.part, team, skin, 0);
    }
    this.place(m.hand, m.body, -JOINT.shoulderX, JOINT.shoulder, 0, p.ra, 0, p.rs, 'XYZ');
    put('arm', f.arm, m.hand);
    const tool = a.cls === 'villager' ? TOOL[a.act] : undefined;
    if (tool && tool !== 'basket') this.bucket(`tool:${tool}`, () => toolModel(tool))?.push(this.place(m.part, m.hand, 0, JOINT.hand, 0, p.main - p.ra - p.lean, 0, p.mainRoll), team, skin, 0);
    else put('main', f.main, this.place(m.part, m.hand, 0, JOINT.hand, 0.01, p.main - p.ra - p.lean, 0, p.mainRoll - p.rs));
    this.place(m.hand, m.body, JOINT.shoulderX, JOINT.shoulder, 0, p.la, 0, p.ls, 'XYZ');
    put('arm', f.arm, m.hand);
    if (tool === 'basket') this.bucket('tool:basket', () => toolModel('basket'))?.push(this.place(m.part, m.hand, 0, JOINT.hand, 0, -p.la - p.lean, 0, 0), team, skin, 0);
    else if (f.off) put('off', f.off, this.place(m.part, m.hand, 0.015, JOINT.hand + (a.cls === 'archer' ? 0 : 0.045) + p.offUp, a.cls === 'archer' ? 0 : 0.04, p.off - p.la - p.lean, p.offTurn - (a.act === 'fight' ? p.twist * (a.cls === 'archer' ? 0 : 1) : 0), 0));
  }

  private drawBeast(a: Actor, u: Unit | undefined, now: number, base: THREE.Matrix4, flash: number, horse: boolean, team: THREE.Color): void {
    const m = this.m, race = a.race, J = horse ? HORSE : BEAST, f = figure(race, horse ? a.cls : 'beast'), key = horse ? `${race}:${a.cls}` : 'beast';
    const time = now / 1000, run = clamp(a.speed / (horse ? 2.6 : 1.8), 0, 1), moving = a.act === 'walk' || a.speed > 0.35, s = Math.sin(a.stride), since = (now - a.strikeAt) / 1000;
    const lunge = since < 0.4 ? Math.sin((since / 0.4) * Math.PI) : 0, fall = a.act === 'fall' ? smooth(0, 0.5, (now - a.fellAt) / 1000) : 0;
    const pitch = moving ? Math.cos(a.stride) * 0.07 * run : 0, bob = moving ? Math.abs(s) * 0.035 * run : Math.sin(time * 1.6 + a.id) * 0.004;
    const rear = horse ? lunge * 0.26 : 0;
    this.place(m.horse, base, 0, bob - fall * (horse ? 0.16 : 0.12), lunge * (horse ? 0.1 : 0.2), pitch - rear, 0, fall * 0.12);
    const put = (part: string, g: THREE.BufferGeometry | undefined, mat: THREE.Matrix4) => { if (g) this.bucket(`${key}:${part}`, () => g)?.push(mat, team, WHITE, flash); };
    put('hbody', f.hbody, m.horse);
    const graze = !moving && a.act === 'idle' ? smooth(0.6, 0.9, Math.sin(time * 0.31 + a.id * 2.1)) : 0;
    put('hhead', f.hhead, this.place(m.part, m.horse, 0, J.neckY, J.neckZ, (moving ? s * 0.09 : Math.sin(time + a.id) * 0.03) + graze * (horse ? 1.5 : 0.55) + lunge * (horse ? -0.2 : 0.35), graze ? Math.sin(time * 0.9 + a.id) * 0.1 : 0, 0));
    put('tail', f.tail, this.place(m.part, m.horse, 0, horse ? 0.47 : 0.33, horse ? -0.26 : -0.28, moving ? -0.4 * run : 0, Math.sin(time * 2.1 + a.id) * 0.35, 0));
    for (const [sx, sz, ph] of [[-1, 1, 0], [1, 1, 0.5], [-1, -1, Math.PI], [1, -1, Math.PI + 0.5]]) {
      const swingLeg = moving ? Math.sin(a.stride + ph) * (0.42 + 0.38 * run) : fall * sz * -1.2;
      put('hleg', f.hleg, this.place(m.part, m.horse, sx * J.legX, J.hip, sz * J.legZ, swingLeg - (sz > 0 ? rear * 2.4 : -rear), 0, 0));
    }
  }

  /** Draws everyone in sight of the player and of the camera. */
  draw(now: number, inView: (x: number, y: number, z: number) => boolean, flashes: Map<number, number>): void {
    const byId = new Map(this.s.units.map((u) => [u.id, u]));
    const one = (a: Actor, guest = false) => {
      if (!a.shown || !inView(a.x, a.y, a.z)) return;
      const u = byId.get(a.id), born = clamp((now - a.bornAt) / 450, 0, 1), age = a.act === 'fall' ? (now - a.fellAt) / 1000 : 0;
      const gone = smooth(0.75, 1.75, age), size = a.scale * (0.35 + 0.65 * smooth(0, 1, born)) * (1 - gone * 0.75);
      const hurt = now > a.hitAt ? 1 - smooth(0, 0.22, (now - a.hitAt) / 1000) : 0;
      // Below zero means: no outline through walls. People who belong to a building are not lost behind it.
      const flash = guest ? -1 : Math.max(hurt * 0.55, gone * 0.95, flashes.get(a.id) ?? 0), team = this.colors[a.owner] ?? WHITE, skin = this.skins[Math.floor(hash(a.id, 11) * this.skins.length)];
      this.e.set(0, a.heading, 0);
      this.m.root.compose(this.v.set(a.x, a.y + gone * 0.35, a.z), this.q.setFromEuler(this.e), new THREE.Vector3(size, size, size));
      if (a.cls === 'beast') return this.drawBeast(a, u, now, this.m.root, flash, false, team);
      const riding = a.cls === 'cavalry' || a.type === 'scout';
      if (riding) { this.drawBeast(a, u, now, this.m.root, flash, true, team); this.drawHuman(a, u, now, this.m.horse, HORSE.seat - JOINT.hip + 0.02, team, skin, flash); }
      else this.drawHuman(a, u, now, this.m.root, 0, team, skin, flash);
    };
    for (const a of this.actors.values()) one(a);
    for (const a of this.falling) one(a);
    for (const [k, a] of this.guests) if (now - a.seen > 400) this.guests.delete(k); else one(a, true);
    for (const b of this.buckets.values()) b.flush();
  }
}
