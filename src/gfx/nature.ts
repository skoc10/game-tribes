import * as THREE from 'three';
import { T_BUSH, T_CRYSTAL, T_TREE, type Game } from '../sim/types';
import { CFG } from '../sim/data';
import type { Land } from './ground';
import { matter } from './matter';
import { clamp, fbm, hash, lerp, noise, smooth, stream } from './noise';
import { Shape, darker, lighter } from './shape';

type TreeKind = 'oak' | 'pine' | 'birch' | 'amber' | 'elder';

/** A leafy crown made of a few chunky balls, lighter towards the top where the sun falls. */
function crown(s: Shape, greens: number[], y: number, r: number, blobs: number, detail = 1): void {
  for (let i = 0; i < blobs; i++) {
    const a = (i / blobs) * 6.28 + s.rnd(), ring = i === 0 ? 0 : r * (0.5 + s.rnd() * 0.25), up = i === 0 ? r * 0.55 : (s.rnd() - 0.35) * r * 0.7, size = r * (i === 0 ? 0.82 : 0.5 + s.rnd() * 0.22);
    s.ball(size, greens[i % greens.length], { x: Math.cos(a) * ring, y: y + up, z: Math.sin(a) * ring, rx: s.rnd() * 3, ry: s.rnd() * 3, sy: 0.86, sway: 1, ao: 0.42, grain: 0.1 }, detail);
  }
}

export function treeShape(kind: TreeKind, seed: number): THREE.BufferGeometry {
  const s = new Shape(seed);
  switch (kind) {
    case 'pine': {
      s.post(0.05, 0.1, 0.7, 6, 0x5d4430, { ao: 0.4 });
      const tiers = 5;
      for (let i = 0; i < tiers; i++) {
        const k = i / tiers, r = lerp(0.62, 0.16, k), y = 0.42 + i * 0.36;
        s.cone(r, 0.62, 8, i % 2 ? 0x3d6b3c : 0x346037, { y, ry: s.rnd() * 3, rx: (s.rnd() - 0.5) * 0.12, sway: 0.4 + k, ao: 0.5, grain: 0.1 });
      }
      break;
    }
    case 'birch':
      s.post(0.035, 0.06, 1.35, 6, 0xe6e1d4, { ao: 0.2 });
      for (let i = 0; i < 7; i++) s.box(0.05, 0.022, 0.02, 0x37332d, { y: 0.2 + i * 0.16, x: Math.cos(i * 2.1) * 0.045, z: Math.sin(i * 2.1) * 0.045, ry: -i * 2.1 + 1.57 });
      crown(s, [0x9dbb4c, 0x86a944, 0xb1c85c], 1.45, 0.46, 6);
      break;
    case 'amber':
      s.post(0.06, 0.11, 0.85, 6, 0x6a4a30, { ao: 0.4 }).bar([0, 0.6, 0], [0.28, 1.05, 0.08], 0.035, 0x6a4a30).bar([0, 0.55, 0], [-0.24, 0.98, -0.1], 0.03, 0x6a4a30);
      crown(s, [0xc98a34, 0xb8702c, 0xd9a845, 0xa95c2a], 1.25, 0.6, 7);
      break;
    case 'elder':
      // The old giants of the Yaprakdiller: thick, rooted, with a wide dark crown and lit fungus.
      s.post(0.12, 0.2, 1.1, 8, 0x5a4632, { ao: 0.45 });
      for (let i = 0; i < 5; i++) s.bar([Math.cos(i * 1.26) * 0.1, 0.22, Math.sin(i * 1.26) * 0.1], [Math.cos(i * 1.26) * 0.36, -0.02, Math.sin(i * 1.26) * 0.36], 0.05, 0x503d2b);
      s.bar([0, 0.8, 0], [0.4, 1.3, 0.1], 0.06, 0x5a4632).bar([0, 0.75, 0], [-0.36, 1.25, -0.16], 0.055, 0x5a4632);
      crown(s, [0x3c7a45, 0x2f6a42, 0x57924a, 0x4a8750], 1.55, 0.78, 9);
      for (let i = 0; i < 3; i++) s.disc(0.05, 0x9fe8c8, { x: 0.17 * Math.cos(i * 2), z: 0.17 * Math.sin(i * 2), y: 0.35 + i * 0.13, glow: 0.8 }, 6);
      break;
    default:
      s.post(0.07, 0.12, 0.9, 7, 0x6b4c33, { ao: 0.4 }).bar([0, 0.6, 0], [0.26, 1.05, 0.1], 0.04, 0x6b4c33).bar([0, 0.65, 0], [-0.25, 1.1, -0.05], 0.035, 0x6b4c33);
      crown(s, [0x5f9140, 0x4f8239, 0x78a548, 0x6b9a43], 1.32, 0.64, 8);
  }
  return s.build();
}

/** The same woods seen from far away: a few facets each, for the slopes nobody walks on. */
function farTree(kind: TreeKind, seed: number): THREE.BufferGeometry {
  const s = new Shape(seed);
  if (kind === 'pine') { for (let i = 0; i < 3; i++) s.cone(0.62 - i * 0.17, 0.85, 6, i % 2 ? 0x3d6b3c : 0x346037, { y: 0.35 + i * 0.52, ao: 0.5, grain: 0.1 }); return s.build(); }
  const paint: Record<string, number[]> = { oak: [0x5f9140, 0x4f8239, 0x78a548], birch: [0x9dbb4c, 0x86a944, 0xb1c85c], amber: [0xc98a34, 0xb8702c, 0xd9a845], elder: [0x3c7a45, 0x2f6a42, 0x57924a] };
  s.post(0.06, 0.1, 0.9, 4, kind === 'birch' ? 0xe6e1d4 : 0x6b4c33);
  crown(s, paint[kind], 1.3, kind === 'birch' ? 0.48 : 0.68, 4, 0);
  return s.build();
}

function stumpShape(): THREE.BufferGeometry {
  const s = new Shape(9);
  s.post(0.1, 0.14, 0.17, 8, 0x67492f, { ao: 0.4 }).disc(0.1, 0xd3ab72, { y: 0.172 }, 8).torus(0.06, 0.008, 0xb0875a, { y: 0.174, rx: Math.PI / 2 }, Math.PI * 2, 8);
  for (let i = 0; i < 5; i++) s.box(0.05, 0.012, 0.03, 0xdbb984, { x: Math.cos(i * 1.4) * (0.2 + i * 0.03), z: Math.sin(i * 1.4) * 0.24, y: 0.01, ry: i });
  return s.build();
}

function bushShape(): { leaves: THREE.BufferGeometry; berries: THREE.BufferGeometry } {
  const s = new Shape(12), b = new Shape(13), lobes: [number, number, number, number][] = [[-0.2, 0.2, 0.05, 0.25], [0.2, 0.19, -0.06, 0.24], [0.02, 0.32, -0.05, 0.27], [0.03, 0.16, 0.2, 0.22], [-0.05, 0.17, -0.22, 0.21]];
  lobes.forEach(([x, y, z, r], i) => s.ball(r, i % 2 ? 0x4d8038 : 0x5c9040, { x, y, z, ry: i, sy: 0.9, sway: 0.35, ao: 0.5, grain: 0.12 }));
  for (let i = 0; i < 26; i++) {
    const [x, y, z, r] = lobes[i % lobes.length], a = b.rnd() * 6.28, e = b.rnd() * 1.3;
    b.ball(0.036, i % 4 ? 0xd23750 : 0xef6a5a, { x: x + Math.cos(a) * Math.cos(e) * r, y: y + Math.sin(e) * r * 0.9, z: z + Math.sin(a) * Math.cos(e) * r, sway: 0.35, glow: 0.06 }, 0);
  }
  return { leaves: s.build(), berries: b.build() };
}

function crystalShape(): THREE.BufferGeometry {
  const s = new Shape(21);
  s.ball(0.32, 0x76757a, { y: 0.02, sy: 0.4, grain: 0.14, ao: 0.4 }, 1).ball(0.2, 0x64646b, { x: 0.27, z: 0.12, sy: 0.5, grain: 0.14 }, 0).ball(0.17, 0x6d6d74, { x: -0.27, z: -0.1, sy: 0.6, grain: 0.14 }, 0);
  const spikes: [number, number, number, number, number, number][] = [[0, 0, 0.82, 0.13, 0.05, 0.05], [0.17, 0.06, 0.52, 0.095, 0.1, -0.42], [-0.17, 0.05, 0.58, 0.1, 0.08, 0.4], [0.04, 0.18, 0.42, 0.085, 0.5, -0.08], [-0.05, -0.17, 0.48, 0.085, -0.45, 0.08], [0.24, -0.14, 0.3, 0.06, -0.3, -0.5]];
  spikes.forEach(([x, z, h, r, rx, rz], i) => s.group({ x, z, rx, rz, y: 0.06 }, () => {
    const c = [0x58c4ec, 0x7fdcf6, 0x3fa9dc][i % 3];
    s.post(r * 0.86, r, h * 0.72, 6, c, { glow: 0.45, ao: 0.35, grain: 0.12 }).cone(r * 0.86, h * 0.28, 6, lighter(c, 0.35), { y: h * 0.72, glow: 0.7, grain: 0.12 });
  }));
  return s.build();
}

/** Standing stones around a dais: the Kadim Harabe. The heart above it is a separate, moving piece. */
export function relicShape(): THREE.BufferGeometry {
  const s = new Shape(33), stone = 0xa9a28d, moss = 0x7f8f55;
  s.post(1.5, 1.62, 0.1, 12, 0x9c9582, { ao: 0.4, grain: 0.1 }).post(1.05, 1.15, 0.1, 12, 0xb0a992, { y: 0.1, grain: 0.1 }).post(0.42, 0.55, 0.32, 8, 0x8f8878, { y: 0.2, grain: 0.1 });
  s.torus(0.82, 0.025, 0x7fe8d0, { y: 0.205, rx: Math.PI / 2, glow: 0.9 }, Math.PI * 2, 24);
  for (let i = 0; i < 12; i++) s.box(0.12, 0.012, 0.035, 0x7fe8d0, { x: Math.cos(i * 0.524) * 0.93, z: Math.sin(i * 0.524) * 0.93, y: 0.207, ry: -i * 0.524, glow: 0.9 });
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.2, R = 3.25, broken = i % 3 === 1, h = broken ? 0.55 : 1.45 + s.rnd() * 0.4;
    s.group({ x: Math.cos(a) * R, z: Math.sin(a) * R, ry: -a + Math.PI / 2, rx: (s.rnd() - 0.5) * 0.12, rz: (s.rnd() - 0.5) * 0.14 }, () => {
      s.block(0.5, h, 0.26, stone, { y: -0.12, ao: 0.4, grain: 0.1 }).block(0.42, 0.1, 0.28, moss, { y: h - 0.16, grain: 0.15 });
      if (!broken) {
        s.block(0.56, 0.12, 0.31, 0xbab29b, { y: h - 0.06, grain: 0.1 });
        for (let k = 0; k < 3; k++) s.box(0.16 - k * 0.03, 0.035, 0.012, 0x7fe8d0, { y: h * 0.42 + k * 0.16, z: -0.135, rz: k % 2 ? 0.5 : -0.4, glow: 0.8 });
      } else s.block(0.44, 0.24, 0.24, stone, { x: 0.35, z: -0.35, y: -0.03, ry: 0.7, rz: 0.2, grain: 0.1 });
    });
  }
  return s.build();
}

export function relicHeart(): THREE.BufferGeometry {
  const s = new Shape(34);
  s.cone(0.2, 0.42, 6, 0x8ff5dd, { glow: 1.1 }).cone(0.2, 0.3, 6, 0x5fd8c0, { rx: Math.PI, glow: 1.1 });
  s.torus(0.36, 0.022, 0xe9d28a, { rx: 1.2, glow: 0.35 }).torus(0.44, 0.018, 0xe9d28a, { rx: 1.9, ry: 0.8, glow: 0.35 });
  return s.build();
}

/** The dressing of a creatures' camp: gnawed logs, scratched rocks and old bones. */
export function denShape(seed: number): THREE.BufferGeometry {
  const s = new Shape(seed);
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05 + 0.4, R = 1.9 + s.rnd() * 0.5, r = 0.24 + s.rnd() * 0.26;
    s.ball(r, 0x7c756b, { x: Math.cos(a) * R, z: Math.sin(a) * R, y: r * 0.3, ry: s.rnd() * 3, sy: 0.8 + s.rnd() * 0.6, ao: 0.45, grain: 0.14 }, 0);
  }
  s.bar([-1.5, 0.12, -1.2], [-0.4, 0.17, -1.8], 0.11, 0x5b4633, { grain: 0.1 }, 7);
  s.post(0.05, 0.13, 1.7, 6, 0x584a3e, { x: 1.7, z: -1.3, rz: 0.14, ao: 0.4 }).bar([1.55, 1.1, -1.3], [1.1, 1.6, -1.1], 0.035, 0x584a3e).bar([1.5, 1.3, -1.3], [1.85, 1.85, -1.5], 0.03, 0x584a3e);
  for (let i = 0; i < 4; i++) s.bar([0.9 + i * 0.13, 0.02, 1.3], [0.95 + i * 0.13, 0.26, 1.24], 0.016, 0xe6dfc8).bar([0.95 + i * 0.13, 0.26, 1.24], [1.02 + i * 0.13, 0.2, 1.05], 0.014, 0xe6dfc8);
  s.orb(0.09, 0xe6dfc8, { x: 0.7, y: 0.07, z: 1.32, sz: 1.3 });
  return s.build();
}

interface Leaning { slot: number; kind: number; since: number; dir: number }
const dummy = new THREE.Object3D();

/** Forests, berry bushes and crystals, one instance per tile of the simulation, plus the scenery outside. */
export class Nature {
  readonly group = new THREE.Group();
  private kinds: { mesh: THREE.InstancedMesh; tiles: number[] }[] = [];
  private stumps: THREE.InstancedMesh;
  private bushes: THREE.InstancedMesh;
  private berries: THREE.InstancedMesh;
  private crystals: THREE.InstancedMesh;
  /** tile -> where its instance lives. */
  private slot = new Map<number, { kind: number; i: number }>();
  private known: Uint8Array;
  private shakes = new Map<number, number>();
  private falling: Leaning[] = [];
  private seenMap = -1;
  private amountClock = 0;

  constructor(private s: Game, private land: Land) {
    this.known = s.terrain.slice();
    const names: TreeKind[] = ['oak', 'pine', 'birch', 'amber', 'elder'];
    const lists: number[][] = names.map(() => []);
    const bush: number[] = [], crystal: number[] = [];
    for (let i = 0; i < s.terrain.length; i++) {
      const t = s.terrain[i];
      if (t === T_TREE) lists[names.indexOf(this.species(i))].push(i);
      else if (t === T_BUSH) bush.push(i);
      else if (t === T_CRYSTAL) crystal.push(i);
    }
    const mat = matter();
    const make = (g: THREE.BufferGeometry, n: number): THREE.InstancedMesh => {
      const m = new THREE.InstancedMesh(g, mat, Math.max(1, n));
      m.count = n; m.castShadow = m.receiveShadow = true; m.frustumCulled = false;
      this.group.add(m);
      return m;
    };
    const rim = this.rim(names);
    names.forEach((name, k) => {
      const mesh = make(treeShape(name, 40 + k), lists[k].length);
      lists[k].forEach((tile, i) => { this.slot.set(tile, { kind: k, i }); this.place(mesh, i, tile); });
      const far = make(farTree(name, 50 + k), rim[k].length);
      far.castShadow = false;
      rim[k].forEach(([x, z, scale], j) => {
        dummy.position.set(x, this.land.height(x, z) - 0.06, z); dummy.rotation.set(0, hash(j, k) * 6.28, 0); dummy.scale.setScalar(scale);
        dummy.updateMatrix(); far.setMatrixAt(j, dummy.matrix);
      });
      this.kinds.push({ mesh, tiles: lists[k] });
    });
    this.stumps = make(stumpShape(), this.slot.size);
    dummy.scale.setScalar(0); dummy.updateMatrix();
    for (let i = 0; i < this.stumps.count; i++) this.stumps.setMatrixAt(i, dummy.matrix);
    this.stumps.count = 0;
    const b = bushShape();
    this.bushes = make(b.leaves, bush.length);
    this.berries = make(b.berries, bush.length);
    this.crystals = make(crystalShape(), crystal.length);
    bush.forEach((tile, i) => { this.slot.set(tile, { kind: -1, i }); this.place(this.bushes, i, tile); this.place(this.berries, i, tile); });
    crystal.forEach((tile, i) => { this.slot.set(tile, { kind: -2, i }); this.place(this.crystals, i, tile); });

    const dens = s.camps.map((c, i) => {
      const m = new THREE.Mesh(denShape(60 + i), mat);
      m.position.set(c.x, this.land.height(c.x, c.y), c.y); m.rotation.y = hash(i, 4) * 6.28; m.castShadow = m.receiveShadow = true;
      return m;
    });
    if (dens.length) this.group.add(...dens);
    this.group.add(this.boulders(mat));
  }

  /** Each people's homeland has its own trees; between them the woods mix. */
  private species(tile: number): TreeKind {
    const s = this.s, x = tile % s.w, y = Math.floor(tile / s.w);
    let best = 0, bestD = Infinity;
    s.bases.forEach((b, i) => { const d = Math.hypot(b.x - x, b.y - y) + (hash(tile, i) - 0.5) * 7; if (d < bestD) { bestD = d; best = i; } });
    const r = hash(tile, 3), wild = bestD > 15 + hash(tile, 8) * 5;
    if (wild) return r < 0.4 ? 'pine' : r < 0.75 ? 'oak' : 'birch';
    switch (s.players[best].race) {
      case 'yaprak': return r < 0.72 ? 'elder' : r < 0.9 ? 'birch' : 'oak';
      case 'kul': return r < 0.7 ? 'amber' : r < 0.88 ? 'birch' : 'oak';
      case 'tasocak': return r < 0.82 ? 'pine' : 'birch';
      default: return r < 0.72 ? 'oak' : r < 0.9 ? 'birch' : 'pine';
    }
  }

  private place(mesh: THREE.InstancedMesh, i: number, tile: number, lean = 0, dir = 0, scale = 1, sink = 0): void {
    const s = this.s, x = (tile % s.w) + 0.5 + (hash(tile, 1) - 0.5) * 0.34, z = Math.floor(tile / s.w) + 0.5 + (hash(tile, 2) - 0.5) * 0.34;
    dummy.position.set(x, this.land.height(x, z) - 0.03 - sink, z);
    dummy.rotation.set(Math.cos(dir) * lean, hash(tile, 5) * 6.28 * (lean ? 0 : 1), -Math.sin(dir) * lean, 'XYZ');
    if (lean) { const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(Math.cos(dir), 0, -Math.sin(dir)), lean); dummy.quaternion.copy(q).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), hash(tile, 5) * 6.28)); }
    dummy.scale.setScalar((0.82 + hash(tile, 6) * 0.42) * scale);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.instanceMatrix.needsUpdate = true;
  }

  /** A belt of trees on the slopes outside the field, thinning out with height. */
  private rim(names: TreeKind[]): [number, number, number][][] {
    const out: [number, number, number][][] = names.map(() => []), s = this.s, r = stream(s.seed % 7919);
    for (let i = 0; i < 2600; i++) {
      const x = -22 + r() * (s.w + 44), z = -22 + r() * (s.w + 44), d = this.land.outside(x, z);
      if (d < 0.9 || d > 21) continue;
      const y = this.land.height(x, z);
      if (y < -0.75 || y > 6 || noise(x * 0.14, z * 0.14, 5) < 0.36) continue;
      const tile = clamp(Math.floor(z), 0, s.h - 1) * s.w + clamp(Math.floor(x), 0, s.w - 1);
      const kind = y > 2.6 ? 'pine' : this.species(tile + (i % 3));
      out[names.indexOf(kind)].push([x, z, 0.85 + r() * 0.65]);
    }
    return out;
  }

  private boulders(mat: THREE.Material): THREE.InstancedMesh {
    const s = new Shape(71);
    s.ball(0.55, 0x868077, { sy: 0.75, ao: 0.4, grain: 0.12 }, 0).ball(0.34, 0x78726a, { x: 0.5, z: 0.2, sy: 0.7, ry: 1, grain: 0.12 }, 0).ball(0.3, 0x7d8a52, { x: -0.1, y: 0.3, sy: 0.35, grain: 0.15 }, 0);
    const r = stream(this.s.seed % 6151), spots: [number, number, number][] = [];
    for (let i = 0; i < 700 && spots.length < 190; i++) {
      const x = -14 + r() * (this.s.w + 28), z = -14 + r() * (this.s.w + 28), d = this.land.outside(x, z);
      if (d < 0.5 || fbm(x * 0.2, z * 0.2, 3, 2) < 0.4) continue;
      spots.push([x, z, 0.4 + r() * smooth(0, 8, d) * 2 + r() * 0.5]);
    }
    const m = new THREE.InstancedMesh(s.build(), mat, spots.length);
    spots.forEach(([x, z, k], i) => {
      dummy.position.set(x, this.land.height(x, z) - 0.05, z); dummy.rotation.set((r() - 0.5) * 0.5, r() * 6.28, (r() - 0.5) * 0.5); dummy.scale.setScalar(k);
      dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix);
    });
    m.castShadow = m.receiveShadow = true; m.frustumCulled = false;
    return m;
  }

  /** The exact spot the plant or crystal on a tile stands on. */
  spot(tile: number): { x: number; z: number } {
    return { x: (tile % this.s.w) + 0.5 + (hash(tile, 1) - 0.5) * 0.34, z: Math.floor(tile / this.s.w) + 0.5 + (hash(tile, 2) - 0.5) * 0.34 };
  }

  /** An axe has just landed on this tile's tree. */
  shake(tile: number): void { this.shakes.set(tile, performance.now()); }

  /** Tiles whose tree came down since the last call, so the caller can add sound and leaves. */
  update(dt: number, now: number): { x: number; z: number; terrain: number }[] {
    const s = this.s, gone: { x: number; z: number; terrain: number }[] = [];
    if (this.seenMap !== s.mapVersion) {
      this.seenMap = s.mapVersion;
      for (const [tile, at] of this.slot) {
        if (s.terrain[tile] === this.known[tile]) continue;
        gone.push({ ...this.spot(tile), terrain: this.known[tile] });
        this.known[tile] = s.terrain[tile];
        this.shakes.delete(tile);
        if (at.kind >= 0) {
          this.falling.push({ slot: tile, kind: at.kind, since: now, dir: hash(tile, 9) * 6.28 });
          this.place(this.stumps, this.stumps.count++, tile);
        } else if (at.kind === -1) { this.place(this.bushes, at.i, tile, 0, 0, 0); this.place(this.berries, at.i, tile, 0, 0, 0); } else this.place(this.crystals, at.i, tile, 0, 0, 0);
      }
    }
    for (const f of this.falling) {
      const at = this.slot.get(f.slot)!, mesh = this.kinds[f.kind].mesh, t = (now - f.since) / 1000;
      // Tips slowly, then crashes, lies for a moment and is carried off.
      const lean = Math.min(1.5, 0.12 * t + 1.5 * Math.pow(Math.min(1, t / 1.15), 3));
      this.place(mesh, at.i, f.slot, lean, f.dir, t > 3.2 ? 0 : 1, smooth(2.2, 3.2, t) * 0.5);
    }
    this.falling = this.falling.filter((f) => now - f.since < 3300);
    for (const [tile, since] of this.shakes) {
      const at = this.slot.get(tile), t = (now - since) / 1000;
      if (!at || t > 0.45) { this.shakes.delete(tile); if (at && at.kind >= 0) this.place(this.kinds[at.kind].mesh, at.i, tile); continue; }
      if (at.kind >= 0) this.place(this.kinds[at.kind].mesh, at.i, tile, Math.sin(t * 34) * 0.05 * (1 - t / 0.45) || 1e-4, hash(tile, 9) * 6.28);
    }
    // Picked bushes carry fewer berries, mined crystals shrink.
    this.amountClock -= dt;
    if (this.amountClock <= 0) {
      this.amountClock = 1;
      for (const [tile, at] of this.slot) {
        if (at.kind === -1 && s.terrain[tile] === T_BUSH) this.place(this.berries, at.i, tile, 0, 0, lerp(0.72, 1, s.amount[tile] / CFG.nodeAmount.bush));
        else if (at.kind === -2 && s.terrain[tile] === T_CRYSTAL) this.place(this.crystals, at.i, tile, 0, 0, lerp(0.5, 1, s.amount[tile] / CFG.nodeAmount.crystal));
      }
    }
    return gone;
  }
}

export const barkOf = (c: number): number => darker(c, 0.2);
