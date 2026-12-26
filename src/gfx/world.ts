import * as THREE from 'three';
import { maxHp } from '../sim/combat';
import { BUILDINGS, CFG, RACES, UNITS } from '../sim/data';
import { allied, pactOf } from '../sim/diplomacy';
import { isExplored, isVisible } from '../sim/fog';
import { inPeace } from '../sim/relations';
import { buildingById, unitById } from '../sim/state';
import { T_TREE, type Building, type Game, type OpKind, type Point, type Unit } from '../sim/types';
import { Crew, type Act, type Actor } from './crew';
import { MARK, Marks, Ribbons, Sparks, Volley, heightTexture } from './effects';
import { Ground } from './ground';
import { matter, shared } from './matter';
import { Nature, relicHeart, relicShape } from './nature';
import { clamp, lerp, smooth } from './noise';
import { Overlay } from './overlay';
import type { Load } from './people';
import { Shape } from './shape';
import { Stage } from './stage';
import { TALL, Town } from './town';

/** The colours of the four seats, chosen to stay apart for colour-blind players; emblems and names back them up. */
export const HEX = [0x3f7fe0, 0xd8483a, 0xe0b52f, 0x9a55cf];
export type Side = 'mine' | 'war' | 'pact' | 'ally' | 'neutral' | 'beast';
/** Every kind of relation has its own ring shape and its own colour. */
export const SIDE: Record<Side, { mark: number; hex: number; css: string }> = {
  mine: { mark: MARK.ring, hex: 0xfff2c4, css: '#fff2c4' }, war: { mark: MARK.spikes, hex: 0xff5a45, css: '#ff6f5c' }, pact: { mark: MARK.double, hex: 0x6fdc8c, css: '#7fe09a' },
  ally: { mark: MARK.double, hex: 0x5ce0c0, css: '#6fe6cb' }, neutral: { mark: MARK.dots, hex: 0xf3ead2, css: '#f3ead2' }, beast: { mark: MARK.spikes, hex: 0xc79be8, css: '#cfa8ea' },
};

/** What the player is doing with the mouse and what they have picked: everything the picture needs beyond the game itself. */
export interface Scene {
  me: number; units: Set<number>; building: number; hover: { unit: number; building: number } | null;
  placing: { type: string; tx: number; ty: number; ok: boolean } | null;
  drag: { x0: number; y0: number; x1: number; y1: number } | null;
  /** An operation being drawn up: its arrows and target, before it is ordered. */
  plan: { kind: OpKind; x: number; y: number; routes: Point[][]; ok: boolean } | null;
  bars: boolean; paused: boolean;
  /** What to call a person when the camera is close enough to read a name. */
  nameOf(u: Unit): string; verdict: { x: number; y: number; z: number; v: 'strong' | 'even' | 'weak' } | null;
}

export type Cue = 'chop' | 'mine' | 'build' | 'pick' | 'farm' | 'clash' | 'thud' | 'bow' | 'hit' | 'fall' | 'step' | 'raze' | 'done' | 'spawn' | 'roar' | 'tree';
interface Ping { x: number; y: number; color: number; at: number; kind: number; size: number }

/** The whole visible world. It watches the simulation and never changes it. */
export class World {
  readonly stage: Stage;
  readonly ground: Ground;
  readonly nature: Nature;
  readonly crew: Crew;
  readonly town: Town;
  readonly sparks = new Sparks();
  readonly volley = new Volley();
  readonly marks: Marks;
  readonly ribbons: Ribbons;
  readonly over: Overlay;
  private relic: { stone: THREE.Mesh; heart: THREE.Mesh; beam: THREE.Mesh };
  private wagons: { group: THREE.Group; wheels: THREE.Mesh[]; a: number; b: number; x: number; z: number }[] = [];
  private birds: { mesh: THREE.InstancedMesh; seed: number }[] = [];
  private pings: Ping[] = [];
  private flashes = new Map<number, number>();
  private scene!: Scene;
  /** Show everything regardless of the fog (menu backdrop and replays of the end). */
  reveal = false;

  constructor(readonly host: HTMLElement, readonly s: Game, readonly me: number, private cue: (c: Cue, x: number, z: number, loud?: number) => void) {
    this.ground = new Ground(s, me);
    const h = this.ground.land.height;
    this.stage = new Stage(host, s.w, h);
    this.over = new Overlay(host);
    this.nature = new Nature(s, this.ground.land);
    const tex = heightTexture(s.w, h), solid = matter();
    this.marks = new Marks(tex); this.ribbons = new Ribbons(tex);
    this.crew = new Crew(s, h, HEX.map((c) => new THREE.Color(c)), { work: this.onWork, step: this.onStep, haul: this.onHaul });
    this.crew.rate = (u, act) => {
      const r = RACES[s.players[u.owner].race];
      return act === 'farm' ? (CFG.farmPerMinute / 60) * r.farm : act === 'chop' ? (CFG.gatherPerMinute.wood / 60) * r.gather.wood : act === 'mine' ? (CFG.gatherPerMinute.crystal / 60) * r.gather.crystal : (CFG.gatherPerMinute.food / 60) * r.gather.food;
    };
    this.crew.onPractice = (a) => { const now = performance.now(); if (this.stage.closeness > 0) this.volley.shoot(a.x, a.y + 0.4, a.z, a.x + (Math.random() - 0.5) * 0.16, a.y + 0.5, a.z - 2.15, now); };
    this.town = new Town(s, h, HEX, this.sparks, (x, z, n, r) => this.ground.tread(x, z, n, r));
    const { x, y } = s.relic, base = h(x, y);
    const stone = new THREE.Mesh(relicShape(), solid), heart = new THREE.Mesh(relicHeart(), solid);
    stone.castShadow = stone.receiveShadow = heart.castShadow = true;
    stone.position.set(x, base, y); heart.position.set(x, base + 1.35, y);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.75, 16, 20, 1, true).translate(0, 8, 0), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uTime: shared.uTime, uC: { value: new THREE.Color(0xfff0c0) }, uA: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform float uTime; uniform vec3 uC; uniform float uA; varying vec2 vUv; void main() { float s = 0.6 + 0.4 * sin(vUv.x * 44.0 + uTime * 1.4) * sin(vUv.x * 17.0 - uTime); gl_FragColor = vec4(uC, uA * pow(1.0 - vUv.y, 1.8) * s); }',
    }));
    beam.position.set(x, base, y);
    this.relic = { stone, heart, beam };
    this.stage.scene.add(this.ground.group, this.nature.group, this.town.group, this.crew.group, this.sparks.points, this.volley.mesh, this.marks.mesh, this.ribbons.group, stone, heart, beam);
    this.flock(solid);
  }

  height(x: number, z: number): number { return this.ground.land.height(x, z); }
  sees = (x: number, y: number): boolean => this.reveal || isVisible(this.s, this.me, x, y);
  /** What the player last saw of other people's buildings: they do not change on the map while nobody is looking. */
  private memory = new Map<number, { hp: number; progress: number }>();
  knows = (b: Building): boolean => this.reveal || b.owner === this.me || this.memory.has(b.id);
  /** Health and progress as the player knows them: live for what is in sight, otherwise as last seen. */
  known = (b: Building): { hp: number; progress: number } => (this.reveal || b.owner === this.me ? b : this.memory.get(b.id) ?? b);
  private remember(): void {
    for (const b of this.s.buildings) {
      if (b.owner === this.me) continue;
      const n = BUILDINGS[b.type].size - 0.5, h = BUILDINGS[b.type].size / 2;
      if ([[h, h], [0.5, 0.5], [n, 0.5], [0.5, n], [n, n]].some(([x, y]) => isVisible(this.s, this.me, b.tx + x, b.ty + y))) this.memory.set(b.id, { hp: b.hp, progress: b.progress });
    }
  }

  side(owner: number): Side {
    if (owner === this.me) return 'mine';
    if (owner < 0) return 'beast';
    const pact = pactOf(this.s, this.me, owner);
    if (pact) return allied(this.s, this.me, owner) ? 'ally' : 'pact';
    return this.s.war[this.me][owner] && !inPeace(this.s) ? 'war' : 'neutral';
  }

  ping(x: number, y: number, color: number, kind: number = MARK.pulse, size = 0.7): void { this.pings.push({ x, y, color, at: performance.now(), kind, size }); if (this.pings.length > 30) this.pings.shift(); }
  flash(ids: number[]): void { const t = performance.now(); for (const id of ids) this.flashes.set(id, t); }

  // --- things that happen ---------------------------------------------------------------------

  /** Call once after every simulation tick. */
  feel(): void {
    const s = this.s, now = performance.now(), h = this.height.bind(this);
    this.remember();
    for (const f of s.fx) {
      if (f.kind === 'strike') {
        const from = this.sees(f.x, f.y), to = this.sees(f.tx, f.ty);
        if (!from && !to) continue;
        const a = this.crew.actors.get(f.from), ax = a?.x ?? f.x, az = a?.z ?? f.y, b = f.building ? undefined : this.crew.actors.get(f.to);
        let bx = b?.x ?? f.tx, bz = b?.z ?? f.ty;
        const by = h(bx, bz) + (f.building ? 0.6 : 0.36);
        if (f.building) { const d = Math.hypot(ax - bx, az - bz) || 1, r = Math.min(d, 1.1); bx += ((ax - bx) / d) * r; bz += ((az - bz) / d) * r; }
        const land = (): void => this.blow(f, bx, by, bz, ax, az);
        if (f.ranged) { this.cue('bow', ax, az); this.volley.shoot(ax, h(ax, az) + 0.42, az, bx + (Math.random() - 0.5) * 0.14, by, bz + (Math.random() - 0.5) * 0.14, now, land); }
        else setTimeout(land, 90);
      } else if (f.kind === 'death' && this.sees(f.x, f.y)) {
        const a = this.crew.actors.get(f.id), x = a?.x ?? f.x, z = a?.z ?? f.y, y = h(x, z);
        this.cue(f.type === 'beast' ? 'roar' : 'fall', x, z);
        // Nobody bleeds: the beaten kneel and are carried off as motes of light.
        for (let i = 0; i < 16; i++) this.sparks.add({ x: x + (Math.random() - 0.5) * 0.3, y: y + 0.1 + Math.random() * 0.4, z: z + (Math.random() - 0.5) * 0.3, vy: 0.5 + Math.random() * 0.6, vx: (Math.random() - 0.5) * 0.3, life: 1.3, size: 0.075, color: f.owner >= 0 ? HEX[f.owner] : 0xb58be0, glow: 0.85, delay: 0.75 + Math.random() * 0.6, drag: 0.6 });
      } else if (f.kind === 'razed') { const n = BUILDINGS[f.type].size / 2; if (this.sees(f.tx + n, f.ty + n)) { this.cue('raze', f.tx + n, f.ty + n); if (this.stage.closeness > 0 && Math.hypot(this.stage.at.x - f.tx, this.stage.at.z - f.ty) < 14) this.stage.shake(0.22, 0.7); } }
      else if (f.kind === 'built') { const b = buildingById(s, f.id); if (b && this.sees(b.tx + 1, b.ty + 1)) this.cue('done', b.tx + 1, b.ty + 1); }
      else if (f.kind === 'spawn' && this.sees(f.x, f.y)) this.cue('spawn', f.x, f.y);
    }
    this.crew.feel(s.fx, now);
    this.town.feel(s.fx, now, this.sees);
  }

  private blow(f: Extract<Game['fx'][number], { kind: 'strike' }>, x: number, y: number, z: number, ax: number, az: number): void {
    if (!this.sees(x, z)) return;
    const dx = x - ax, dz = z - az, d = Math.hypot(dx, dz) || 1;
    this.cue(f.ranged ? 'hit' : f.building ? 'thud' : 'clash', x, z, f.mult > 1.1 ? 1 : 0.6);
    if (f.building) this.sparks.burst(7, { x, y, z, life: 0.8, size: 0.1, shape: 1, gravity: 6, drag: 0.4, color: 0xa08a6a }, 1.1, 1.4);
    else {
      this.sparks.burst(f.mult > 1.1 ? 9 : 5, { x, y, z, vx: (dx / d) * 0.6, vz: (dz / d) * 0.6, life: 0.32, size: 0.05, color: 0xfff0b8, glow: 1, gravity: 3 }, 1.5, 0.9, 0.04);
      this.sparks.add({ x, y: y - 0.25, z, vy: 0.25, life: 0.7, size: 0.24, grow: 1.6, color: 0xcab78f, alpha: 0.35 });
    }
    // Numbers for the player's own fights only; other people's battles would just be noise.
    if (this.stage.at.dist < 30 && (f.owner === this.me || f.toOwner === this.me)) {
      const mine = f.owner === this.me, strong = f.mult > 1.1, weak = f.mult < 0.9;
      this.over.float(x, y + 0.35, z, `${Math.max(1, Math.round(f.dmg))}${strong ? '!' : ''}`, mine ? (strong ? '#ffd45a' : weak ? '#c9c2b0' : '#fff6de') : '#ff8f7a', strong ? 19 : weak ? 12 : 15, 900);
    }
  }

  private onWork = (act: Act, a: Actor, x: number, y: number, z: number): void => {
    this.cue(act as Cue, x, z);
    const u = unitById(this.s, a.id), near = this.stage.closeness;
    if (act === 'chop' && u?.order.kind === 'gather') this.nature.shake(u.order.tile);
    if (near <= 0) return;
    const n = near > 0.5 ? 1 : 0.5;
    if (act === 'chop') { this.sparks.burst(Math.round(6 * n), { x, y, z, life: 0.75, size: 0.06, shape: 1, gravity: 6, drag: 0.5, color: 0xe0bb83 }, 0.9, 1.3); if (Math.random() < 0.5) this.sparks.add({ x: x + (Math.random() - 0.5) * 0.8, y: y + 1.2, z: z + (Math.random() - 0.5) * 0.8, vy: -0.25, vx: 0.2, life: 2.4, size: 0.07, shape: 2, color: 0x7fae48, drag: 0.2 }); }
    else if (act === 'mine') { this.sparks.burst(Math.round(6 * n), { x, y: y + 0.12, z, life: 0.5, size: 0.05, color: 0x9fe8ff, glow: 1, gravity: 5 }, 1.1, 1.4); this.sparks.burst(3, { x, y: y + 0.1, z, life: 0.8, size: 0.055, shape: 1, gravity: 6, color: 0x7ccfe8 }, 0.8, 1); }
    else if (act === 'build') { this.sparks.burst(Math.round(4 * n), { x, y, z, life: 0.6, size: 0.05, shape: 1, gravity: 5, color: 0xd9b27c }, 0.6, 0.8); if (Math.random() < 0.35) this.sparks.add({ x, y: y - 0.1, z, vy: 0.2, life: 1, size: 0.22, grow: 1.5, color: 0xd6c39a, alpha: 0.35 }); }
    else if (act === 'farm') this.sparks.burst(Math.round(4 * n), { x, y: y + 0.12, z, life: 0.9, size: 0.05, shape: 2, gravity: 1.5, color: 0xe6c65a }, 0.5, 0.7);
    else if (act === 'pick' && Math.random() < 0.6) this.sparks.burst(2, { x, y: y + 0.15, z, life: 0.8, size: 0.05, shape: 2, gravity: 2, color: 0x6fa54a }, 0.4, 0.5);
  };
  private onStep = (a: Actor): void => {
    const heavy = a.cls === 'cavalry' || a.type === 'scout' || a.cls === 'beast';
    this.ground.tread(a.x, a.z, heavy ? 0.022 : 0.013, 0.42);
    if (this.stage.closeness > 0.15 && (heavy || Math.random() < 0.35)) this.sparks.add({ x: a.x, y: a.y + 0.03, z: a.z, vy: 0.16, vx: -Math.sin(a.heading) * 0.25, vz: -Math.cos(a.heading) * 0.25, life: 0.75, size: heavy ? 0.17 : 0.1, grow: 1.7, color: 0xc9b58c, alpha: 0.3 });
    if (heavy) this.cue('step', a.x, a.z);
  };
  private onHaul = (a: Actor, kind: Load, n: number): void => {
    if (a.owner !== this.me || this.stage.closeness < 0.25) return;
    this.over.float(a.x, a.y + 0.75, a.z, `+${n} ${{ wood: 'odun', crystal: 'kristal', food: 'yiyecek' }[kind]}`, { wood: '#e3b77c', crystal: '#a6ecff', food: '#ffd27a' }[kind], 14, 1500);
  };

  // --- small life -------------------------------------------------------------------------------

  private flock(solid: THREE.Material): void {
    for (let f = 0; f < 3; f++) {
      const s = new Shape(f), c = f === 1 ? 0xf2efe6 : 0x3b3833;
      s.ball(0.05, c, { sz: 2.2, sy: 0.7 }).box(0.24, 0.012, 0.09, c, { x: 0.12, rz: 0.25 }).box(0.24, 0.012, 0.09, c, { x: -0.12, rz: -0.25 });
      const mesh = new THREE.InstancedMesh(s.build(), solid, 7);
      mesh.frustumCulled = false; mesh.castShadow = true;
      this.birds.push({ mesh, seed: f * 31 + 5 }); this.stage.scene.add(mesh);
    }
  }
  /** They belong to the wide view: close to the ground they would sweep past the lens as grey shapes. */
  private fly(time: number, near: number): void {
    const size = 0.75 * (1 - smooth(0.15, 0.45, near));
    for (const b of this.birds) b.mesh.visible = size > 0.05;
    if (size <= 0.05) return;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), k = new THREE.Vector3();
    for (const b of this.birds) {
      for (let i = 0; i < 7; i++) {
        const t = time * 0.075 + b.seed, a = t + i * 0.035, r = 15 + b.seed % 9, cx = this.s.w / 2 + Math.sin(t * 0.31) * 12, cz = this.s.h / 2 + Math.cos(t * 0.23) * 12, side = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.55;
        v.set(cx + Math.cos(a) * (r + side), 7.5 + Math.sin(time * 0.7 + i) * 0.25, cz + Math.sin(a) * (r + side));
        e.set(0, -a, 0.25); k.set(size, size * (1 + Math.sin(time * 9 + i * 1.7) * 2.4), size);
        b.mesh.setMatrixAt(i, m.compose(v, q.setFromEuler(e), k));
      }
      b.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  /** Sancak Kervanı: a wagon travelling between two halls for as long as their pact lasts. */
  private caravans(now: number): void {
    const s = this.s;
    for (const a of s.players) for (const b of s.players) {
      const on = a.id !== b.id && a.alive && b.alive && RACES[a.race].caravan && !!pactOf(s, a.id, b.id);
      let w = this.wagons.find((o) => o.a === a.id && o.b === b.id);
      if (!on) { if (w) { w.group.removeFromParent(); this.wagons.splice(this.wagons.indexOf(w), 1); } continue; }
      if (!w) { w = this.wagon(a.id, b.id); this.wagons.push(w); this.stage.scene.add(w.group); }
      const from = s.bases[a.id], to = s.bases[b.id], phase = ((s.time + a.id * 7) % 60) / 30, t = smooth(0, 1, phase < 1 ? phase : 2 - phase);
      // Keeps clear of both halls and swings around the ruin in the middle.
      const len = Math.hypot(to.x - from.x, to.y - from.y) || 1, k = lerp(3 / len, 1 - 3 / len, t), bend = Math.sin(k * Math.PI) * 5;
      const x = from.x + (to.x - from.x) * k - ((to.y - from.y) / len) * bend, z = from.y + (to.y - from.y) * k + ((to.x - from.x) / len) * bend;
      const dx = x - w.x, dz = z - w.z, moved = Math.hypot(dx, dz);
      if (moved > 0.0005) w.group.rotation.y = Math.atan2(dx, dz);
      w.x = x; w.z = z;
      const seen = this.sees(x, z);
      w.group.visible = seen; w.group.position.set(x, this.height(x, z), z);
      for (const o of w.wheels) o.rotation.x += moved * 5;
      if (seen) { const h = w.group.rotation.y; this.crew.guest(`wagon${a.id}:${b.id}`, a.id, 'scout', x + Math.sin(h) * 0.95, z + Math.cos(h) * 0.95, h, 'walk', now); if (moved > 0.004) this.ground.tread(x, z, 0.008, 0.45); }
    }
  }
  private wagon(a: number, b: number): (typeof this.wagons)[number] {
    const s = new Shape(12), wheel = new Shape(13), solid = matter(), group = new THREE.Group();
    s.box(0.44, 0.07, 0.8, 0x8a6540, { y: 0.24 }).box(0.03, 0.14, 0.8, 0x9b7248, { x: 0.22, y: 0.32 }).box(0.03, 0.14, 0.8, 0x9b7248, { x: -0.22, y: 0.32 }).bar([0.1, 0.24, 0.4], [0.07, 0.3, 0.85], 0.013, 0x7a5534).bar([-0.1, 0.24, 0.4], [-0.07, 0.3, 0.85], 0.013, 0x7a5534);
    for (let i = 0; i < 4; i++) s.torus(0.23, 0.012, 0xcdb385, { y: 0.36, z: -0.33 + i * 0.22 }, Math.PI, 8);
    s.cyl(0.235, 0.235, 0.7, 10, 0xf3e7c8, { y: 0.37, rx: Math.PI / 2, sy: 1, grain: 0.03 }).box(0.48, 0.035, 0.72, HEX[a], { y: 0.44 });
    for (let i = 0; i < 3; i++) s.post(0.02, 0.03, 0.1, 6, 0x7fd8f5, { x: -0.08 + i * 0.08, y: 0.28, z: -0.42, glow: 0.7 }).cone(0.02, 0.04, 6, 0xc6f2ff, { x: -0.08 + i * 0.08, y: 0.38, z: -0.42, glow: 0.7 });
    wheel.torus(0.13, 0.018, 0x5f4329, { ry: Math.PI / 2 }, 6.283, 12); for (let i = 0; i < 4; i++) wheel.box(0.012, 0.25, 0.018, 0x8a6540, { rx: i * 0.785 }); wheel.orb(0.026, 0x5f4329);
    const body = new THREE.Mesh(s.build(), solid); body.castShadow = true; group.add(body);
    const g = wheel.build(), wheels: THREE.Mesh[] = [];
    for (const [x, z] of [[0.25, 0.26], [-0.25, 0.26], [0.25, -0.26], [-0.25, -0.26]]) { const m = new THREE.Mesh(g, solid); m.castShadow = true; m.position.set(x, 0.14, z); group.add(m); wheels.push(m); }
    return { group, wheels, a, b, x: 0, z: 0 };
  }

  private ruin(now: number): void {
    const s = this.s, r = s.relic, peace = inPeace(s), { heart, beam } = this.relic, known = this.reveal || isExplored(s, this.me, r.x, r.y);
    heart.visible = known; beam.visible = known && !peace;
    heart.rotation.y = now / 1400; heart.position.y = this.height(r.x, r.y) + 1.35 + Math.sin(now / 900) * 0.07;
    heart.scale.setScalar(peace ? 0.8 : 1.05 + (r.counting ? Math.sin(now / 240) * 0.1 : 0));
    if (!known) return;
    const u = (beam.material as THREE.ShaderMaterial).uniforms;
    (u.uC.value as THREE.Color).setHex(r.owner >= 0 ? HEX[r.owner] : 0xffe9b0);
    u.uA.value = lerp(u.uA.value, r.owner >= 0 ? (r.counting ? 0.75 : 0.42) : 0.2, 0.04);
    this.marks.add(MARK.area, r.x, r.y, CFG.relic.radius, r.owner >= 0 ? HEX[r.owner] : 0xf1e2b8, peace ? 0.3 : 0.8);
    if (r.captor >= 0) this.marks.add(MARK.arc, r.x, r.y, CFG.relic.radius * 0.86, HEX[r.captor], 1, r.progress / CFG.relic.captureTime);
    if (!peace && this.sees(r.x, r.y) && Math.random() < 0.3) { const a = Math.random() * 6.28, d = 0.6 + Math.random() * 2; this.sparks.add({ x: r.x + Math.cos(a) * d, y: this.height(r.x, r.y) + 0.1, z: r.y + Math.sin(a) * d, vy: 0.6, life: 2.4, size: 0.06, color: r.owner >= 0 ? HEX[r.owner] : 0xffe39a, glow: 1, drag: 0.3 }); }
  }

  // --- the picture ------------------------------------------------------------------------------

  /** dt in seconds; alpha = how far we are between two simulation ticks. */
  frame(dt: number, alpha: number, scene: Scene): void {
    this.scene = scene;
    const now = performance.now(), st = this.stage, near = st.closeness;
    shared.uTime.value = now / 1000;
    st.setDusk(inPeace(this.s) ? 0 : Math.min(1, 0.35 + (this.s.time - this.s.peaceEnd) / 700));
    st.update(dt);
    const reach = st.at.dist * 1.25 + 5, inView = (x: number, y: number, z: number): boolean => {
      if (Math.abs(x - st.at.x) > reach * 1.4 || Math.abs(z - st.at.z) > reach * 1.4) return false;
      const p = st.project(x, y + 0.3, z); return p.on || Math.hypot(x - st.at.x, z - st.at.z) < 5;
    };
    this.ground.update(dt, near, st.quality !== 'low');
    for (const n of this.nature.update(dt, now)) if (n.terrain === T_TREE && this.sees(n.x, n.z)) { this.cue('tree', n.x, n.z); this.sparks.burst(10, { x: n.x, y: this.height(n.x, n.z) + 0.4, z: n.z, life: 1.6, size: 0.08, shape: 2, gravity: 0.8, color: 0x7fae48, delay: 0.5 }, 0.9, 1); }
    this.town.update(dt, now, near, this.knows, this.known, this.sees, inView, this.crew);
    this.caravans(now);
    this.crew.update(alpha, dt, now, this.sees, scene.paused);
    const glow = new Map<number, number>();
    for (const [id, at] of this.flashes) { const k = 1 - (now - at) / 380; if (k <= 0) this.flashes.delete(id); else glow.set(id, k * 0.5); }
    this.crew.draw(now, inView, glow);
    this.volley.update(now); this.fly(now / 1000, near);
    this.ruin(now); this.underfoot(now); this.operations();
    this.marks.flush(); this.ribbons.flush();
    this.sparks.density = st.quality === 'low' ? 0.4 : 1;
    this.sparks.update((st.renderer.domElement.height / 2) / Math.tan((st.camera.fov * Math.PI) / 360));
    this.over.begin(); this.hud2d(now, inView);
    st.render();
  }

  /** Rings, order marks and the ghost of a building about to be placed. */
  private underfoot(now: number): void {
    const s = this.s, sc = this.scene, hov = sc.hover;
    for (const a of this.crew.actors.values()) {
      if (!a.shown) continue;
      const mine = a.owner === this.me, sel = sc.units.has(a.id), big = a.cls === 'cavalry' || a.type === 'scout' ? 0.42 : a.cls === 'hero' ? 0.4 : a.cls === 'beast' ? 0.42 : 0.29;
      // Without shadow maps people still need something to stand on.
      if (this.stage.quality === 'low') this.marks.add(MARK.shade, a.x, a.z, big, 0x1a1408, 0.6);
      if (mine && !sel && a.cls !== 'hero' && hov?.unit !== a.id) continue;
      const side = this.side(a.owner), look = SIDE[side];
      this.marks.add(sel || !mine ? look.mark : MARK.dots, a.x, a.z, big, mine && !sel ? HEX[this.me] : look.hex, sel ? 1 : hov?.unit === a.id ? 1 : mine ? 0.6 : 0.75, 0, sel ? 0 : 0.4);
    }
    const target = new Set<string>();
    for (const id of sc.units) {
      const u = unitById(s, id);
      if (!u || u.op) continue;
      const o = u.order;
      if (o.kind === 'attack' && !o.building) { const t = this.crew.actors.get(o.target); if (t && t.shown && !target.has(`u${o.target}`)) { target.add(`u${o.target}`); this.marks.add(MARK.spikes, t.x, t.z, 0.52 + Math.sin(now / 160) * 0.03, 0xff5a45, 1, 0, 1.2); } }
      if ((o.kind === 'move' || o.kind === 'attackMove') && !u.target && target.size < 24) { const k = `${Math.floor(o.x * 2)},${Math.floor(o.y * 2)}`; if (!target.has(k)) { target.add(k); this.marks.add(MARK.flag, o.x, o.y, 0.13, o.kind === 'move' ? 0xbfe6a0 : 0xffb48a, 0.8); } }
    }
    for (const [id, ring] of [[sc.building, 1], [hov?.building ?? 0, 0.55]] as const) {
      const b = id ? buildingById(s, id) : undefined;
      if (!b) continue;
      const n = BUILDINGS[b.type].size, x = b.tx + n / 2, y = b.ty + n / 2;
      this.marks.add(b.owner === this.me ? MARK.ring : SIDE[this.side(b.owner)].mark, x, y, n * 0.78, SIDE[this.side(b.owner)].hex, ring);
      if (ring === 1 && b.owner === this.me && b.rallyTile >= 0) { const rx = (b.rallyTile % s.w) + 0.5, ry = Math.floor(b.rallyTile / s.w) + 0.5; this.ribbons.show('rally', [{ x, y: y + n / 2 }, { x: rx, y: ry }], 0xfff2c4, 0.07, 0.8, false); this.marks.add(MARK.double, rx, ry, 0.55, 0xfff2c4, 1); }
    }
    if (sc.placing) { const p = sc.placing, n = BUILDINGS[p.type].size; this.marks.add(MARK.square, p.tx + n / 2, p.ty + n / 2, n / 2, p.ok ? 0x8fe58a : 0xff6a55, 0.95, 0, 0, 0.05); if (!p.ok) this.marks.add(MARK.cross, p.tx + n / 2, p.ty + n / 2, n * 0.3, 0xff6a55, 0.9, 0, 0, 0.07); }
    this.ghost();
    this.pings = this.pings.filter((p) => now - p.at < 900);
    for (const p of this.pings) this.marks.add(p.kind, p.x, p.y, p.size, p.color, 1, (now - p.at) / 900);
  }

  private ghostMesh: { key: string; mesh: THREE.Mesh } | null = null;
  ghostModel: (type: string) => THREE.BufferGeometry = () => new THREE.BufferGeometry();
  private ghost(): void {
    const p = this.scene.placing, key = p ? p.type : '';
    if (this.ghostMesh && this.ghostMesh.key !== key) { this.ghostMesh.mesh.removeFromParent(); (this.ghostMesh.mesh.material as THREE.Material).dispose(); this.ghostMesh = null; }
    if (!p) return;
    if (!this.ghostMesh) { const mesh = new THREE.Mesh(this.ghostModel(p.type), matter({ transparent: true, opacity: 0.55 })); mesh.scale.y = TALL; this.stage.scene.add(mesh); this.ghostMesh = { key, mesh }; }
    const n = BUILDINGS[p.type].size, x = p.tx + n / 2, z = p.ty + n / 2;
    this.ghostMesh.mesh.position.set(x, this.height(x, z) + 0.03, z);
    (this.ghostMesh.mesh.material as THREE.MeshLambertMaterial).color.setHex(p.ok ? 0xffffff : 0xff8a78);
  }

  /** Operations are drawn the way a commander would draw them: broad arrows, a gathering point, a target. */
  private operations(): void {
    const plan = this.scene.plan;
    if (plan) {
      const c = plan.ok ? 0xffe08a : 0xff8a70;
      plan.routes.forEach((r, i) => { this.ribbons.show(`plan${i}`, r, c, 0.36, 0.85); if (r[0]) this.marks.add(MARK.double, r[0].x, r[0].y, 0.9, c, 0.9); });
      this.marks.add(plan.kind === 'defend' || plan.kind === 'patrol' ? MARK.double : MARK.area, plan.x, plan.y, plan.kind === 'defend' ? 2.4 : 2.8, c, 0.95);
    }
    for (const o of this.s.ops) {
      if (o.owner !== this.me || o.phase === 'done') continue;
      const picked = o.wings.some((w) => w.units.some((id) => this.scene.units.has(id))), a = plan ? 0.3 : picked ? 0.85 : 0.5;
      const color = { gather: 0xffe08a, march: 0xffc46a, strike: 0xff6a4a, hold: 0x8fe0a0, return: 0xb9d3e8, done: 0xffffff }[o.phase];
      o.wings.forEach((w, i) => {
        const men = w.units.map((id) => this.crew.actors.get(id)).filter((x): x is Actor => !!x);
        if (!men.length) return;
        const x = men.reduce((n, m) => n + m.x, 0) / men.length, y = men.reduce((n, m) => n + m.z, 0) / men.length;
        // Rounded so the arrow is not rebuilt for every step they take.
        const here = { x: Math.round(x * 1.5) / 1.5, y: Math.round(y * 1.5) / 1.5 }, rest = o.phase === 'return' ? [o.home] : w.route.slice(w.leg);
        if (rest.length) this.ribbons.show(`op${o.id}:${i}`, [here, ...rest], color, 0.3, a);
      });
      if (o.phase !== 'return') this.marks.add(o.kind === 'defend' || o.kind === 'patrol' ? MARK.double : MARK.area, o.x, o.y, 2.6, color, a);
    }
  }

  private hud2d(now: number, inView: (x: number, y: number, z: number) => boolean): void {
    const s = this.s, sc = this.scene, o = this.over, st = this.stage, near = st.closeness, zoom = clamp(16 / st.at.dist, 0.5, 2.4), proj = st.project.bind(st);
    for (const b of s.buildings) {
      if (!this.knows(b)) continue;
      const e = this.town.standing.get(b.id), n = BUILDINGS[b.type].size, { hp, progress } = this.known(b);
      if (!e || !inView(e.x, e.y, e.z)) continue;
      const p = proj(e.x, e.y + e.model.height * TALL + 0.35, e.z), w = clamp(n * 17 * zoom, 26, 120), hov = sc.building === b.id || sc.hover?.building === b.id;
      let y = p.y;
      if (progress < 1) { o.bar(p.x, y, w, progress, '#f2c14e', 6, 4); y -= 11; if (near > 0.2 || hov) o.label(p.x, y - 2, `İnşaat %${Math.floor(progress * 100)}`, '#ffe6a8', 13); y -= 14; }
      else if (hp < b.maxHp || hov) { o.bar(p.x, y, w, hp / b.maxHp, hp / b.maxHp > 0.5 ? '#79c96a' : hp / b.maxHp > 0.25 ? '#f0b04a' : '#ee6a50', 6, 5); y -= 12; }
      if (b.owner === this.me && b.progress >= 1) {
        const q = b.queue[0];
        if (q) { o.bar(p.x, y, w * 0.8, 1 - q.remaining / q.total, '#7cc4ee', 4); y -= 11; if (near > 0.35 || hov) { o.label(p.x, y, `${UNITS[q.unit].name}${b.queue.length > 1 ? ` +${b.queue.length - 1}` : ''}`, '#cfeaff', 12); y -= 14; } }
        if (b.research) { o.bar(p.x, y, w * 0.8, 1 - b.research.remaining / b.research.total, '#c79be8', 4); y -= 12; }
      }
      if (hov) o.label(p.x, y - 3, BUILDINGS[b.type].name, SIDE[this.side(b.owner)].css, 14);
    }
    for (const a of this.crew.actors.values()) {
      if (!a.shown || !inView(a.x, a.y, a.z)) continue;
      const u = unitById(s, a.id);
      if (!u) continue;
      const max = maxHp(u), sel = sc.units.has(a.id), hov = sc.hover?.unit === a.id, hurt = u.hp < max - 0.5, tall = a.cls === 'cavalry' || a.type === 'scout' ? 1.02 : a.cls === 'beast' ? 0.62 : 0.8;
      if (!(hurt || hov || (sel && sc.bars)) && !(near > 0.72 && a.owner === this.me)) continue;
      const p = proj(a.x, a.y + tall * a.scale + 0.12, a.z), w = clamp((a.cls === 'hero' ? 22 : 15) * zoom, 14, 52), f = u.hp / max;
      if (hurt || hov || sel) o.bar(p.x, p.y, w, f, a.owner === this.me ? (f > 0.5 ? '#79c96a' : f > 0.25 ? '#f0b04a' : '#ee6a50') : SIDE[this.side(a.owner)].css, near > 0.4 ? 4 : 3);
      if (hov || (near > 0.72 && a.owner === this.me && (a.cls === 'hero' || a.cls === 'villager' || (sel && sc.units.size <= 3)))) o.label(p.x, p.y - 10, hov && a.owner !== this.me ? UNITS[u.type].name : sc.nameOf(u), hov && a.owner !== this.me ? SIDE[this.side(a.owner)].css : '#fdf1d3', 12.5);
    }
    if (sc.verdict) { const p = proj(sc.verdict.x, sc.verdict.y, sc.verdict.z); if (p.on) o.verdict(p.x, p.y - 26, sc.verdict.v); }
    o.floats(now, proj);
    if (sc.drag) o.box(sc.drag.x0, sc.drag.y0, sc.drag.x1, sc.drag.y1);
  }

  dispose(): void { this.stage.dispose(); this.over.canvas.remove(); }
}
