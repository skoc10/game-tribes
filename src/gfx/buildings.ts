import type * as THREE from 'three';
import type { RaceId } from '../sim/types';
import { Shape, darker, lighter, mixHex, type Put } from './shape';

/** What a people builds with. Every wall, roof and door below is painted from this. */
export interface Craft {
  wall: number; wall2: number; beam: number; stone: number; roof: number; roof2: number; door: number; cloth: number; light: number;
}
export const CRAFT: Record<RaceId, Craft> = {
  sancak: { wall: 0xe4d5b2, wall2: 0xd6c39a, beam: 0x8d6440, stone: 0xb3ac9a, roof: 0xb4492f, roof2: 0x983a26, door: 0x94633a, cloth: 0xf1e6cc, light: 0xffc65a },
  kul: { wall: 0xe2d0a8, wall2: 0xcdb583, beam: 0x80593a, stone: 0xa6947b, roof: 0xb98a52, roof2: 0x96683a, door: 0x8c3f2a, cloth: 0xd9b36a, light: 0xff9a45 },
  yaprak: { wall: 0xa88455, wall2: 0x8d6b42, beam: 0x7b5938, stone: 0x8d997f, roof: 0x4d8c46, roof2: 0x35713f, door: 0x7c5732, cloth: 0xcfe3b0, light: 0x9ff0c0 },
  tasocak: { wall: 0xa7a8a8, wall2: 0x8f9194, beam: 0x76624f, stone: 0x8d9095, roof: 0x55616f, roof2: 0x434d5a, door: 0x88613f, cloth: 0xc8b48a, light: 0xffb14d },
};

export interface Point3 { x: number; y: number; z: number }
export interface Model {
  main: THREE.BufferGeometry;
  /** Small things that only matter up close: pots, tools, laundry, hens. */
  near: THREE.BufferGeometry;
  height: number;
  /** Chimneys and hearths. */
  smoke: Point3[];
  /** Where sparks fly while something is being forged or raised. */
  spark: Point3;
}

interface Site { m: Shape; n: Shape; c: Craft; team: number; race: RaceId; age: number; smoke: Point3[]; top: number }

const HALF = Math.PI / 2;

// --- pieces shared by all peoples -----------------------------------------------------------

function footing(b: Site, w: number, d: number, h = 0.12, x = 0, z = 0): void {
  // Reaches well below the ground, so a building on a slope never shows a gap.
  b.m.block(w, h + 0.5, d, b.c.stone, { x, z, y: -0.5, ao: 0.15, grain: 0.08 });
  for (let i = 0; i < Math.round((w + d) * 3); i++) {
    const side = i % 4, k = b.n.rnd() - 0.5;
    const px = side < 2 ? k * w : (side === 2 ? -w / 2 : w / 2), pz = side < 2 ? (side ? d / 2 : -d / 2) : k * d;
    b.n.box(0.14 + b.n.rnd() * 0.1, 0.07, 0.07, b.c.stone, { x: x + px, z: z + pz, y: h * 0.5, ry: side < 2 ? 0 : HALF, grain: 0.22 });
  }
}

/** Rows of overlapping tiles on both slopes of a gable whose ridge runs along x. */
function tiledRoof(b: Site, w: number, d: number, rise: number, y: number, p: Put = {}): void {
  const over = 0.13, half = d / 2 + over, len = Math.hypot(half, rise), pitch = Math.atan2(rise, half), rows = Math.max(5, Math.round(len / 0.13)), cols = Math.max(4, Math.round((w + over * 2) / 0.2));
  b.m.group({ ...p, y: y + (p.y ?? 0) }, () => {
    b.m.ridge(w - 0.02, rise * 0.94, d, b.c.wall2, { grain: 0.03 });
    for (const side of [1, -1]) for (let r = 0; r < rows; r++) {
      const t = (r + 0.5) / rows, z = side * half * (1 - t), yy = rise * t + 0.015;
      for (let c = 0; c < cols; c++) {
        const cw = (w + over * 2) / cols, x = -(w / 2 + over) + cw * (c + 0.5);
        b.m.box(cw * 0.985, 0.035, len / rows + 0.045, mixHex(b.c.roof, b.c.roof2, b.m.rnd() ** 2 * 0.75), { x, y: yy, z, rx: side * (pitch + 0.09), grain: 0.08 });
      }
    }
    b.m.box(w + over * 2 + 0.04, 0.06, 0.09, b.c.roof2, { y: rise + 0.03 });
    // Barge boards close the gable ends.
    for (const e of [-1, 1]) for (const side of [1, -1]) b.m.box(0.045, 0.07, len + 0.06, b.c.beam, { x: e * (w / 2 + over), y: rise / 2 + 0.01, z: side * half / 2, rx: side * pitch });
  });
}

/** A plastered wall in a timber frame. */
function framed(b: Site, w: number, h: number, d: number, y: number, x = 0, z = 0): void {
  const c = b.c;
  b.m.block(w, h, d, c.wall, { x, y, z, ao: 0.16, grain: 0.03 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.m.block(0.075, h, 0.075, c.beam, { x: x + sx * (w / 2 - 0.01), z: z + sz * (d / 2 - 0.01), y });
  for (const yy of [0.02, h - 0.04]) {
    for (const sz of [-1, 1]) b.m.box(w, 0.06, 0.05, c.beam, { x, z: z + sz * (d / 2 + 0.005), y: y + yy });
    for (const sx of [-1, 1]) b.m.box(0.05, 0.06, d, c.beam, { x: x + sx * (w / 2 + 0.005), z, y: y + yy });
  }
  for (const sz of [-1, 1]) for (const sx of [-1, 1]) b.m.box(0.045, h * 1.02, 0.03, c.beam, { x: x + sx * w * 0.36, z: z + sz * (d / 2 + 0.008), y: y + h / 2, rz: sx * 0.42 });
  for (const sx of [-1, 1]) b.m.block(0.03, h, 0.045, c.beam, { x: x + sx * (w / 2 + 0.008), z, y });
}

function windowAt(b: Site, x: number, y: number, z: number, ry = 0, w = 0.16, h = 0.19): void {
  b.m.group({ x, y, z, ry }, () => {
    b.m.box(w + 0.05, h + 0.05, 0.03, b.c.beam).box(w, h, 0.036, b.c.light, { glow: 0.55, grain: 0 });
    b.m.box(0.016, h, 0.044, b.c.beam).box(w, 0.016, 0.044, b.c.beam);
    b.n.box(0.07, h + 0.02, 0.02, b.team, { x: -(w / 2 + 0.06), z: 0.02 }).box(0.07, h + 0.02, 0.02, b.team, { x: w / 2 + 0.06, z: 0.02 });
    b.n.box(w + 0.06, 0.05, 0.06, b.c.door, { y: -h / 2 - 0.05, z: 0.04 });
    for (let i = 0; i < 4; i++) b.n.ball(0.024, [0xe85d5d, 0xf2c14e, 0xffffff, 0xd873c8][i], { x: -w / 2 + 0.03 + i * 0.045, y: -h / 2 - 0.015, z: 0.05 }, 0);
  });
}

function doorAt(b: Site, x: number, y: number, z: number, ry = 0, w = 0.24, h = 0.38): void {
  b.m.group({ x, y, z, ry }, () => {
    b.m.block(w + 0.08, h + 0.05, 0.04, b.c.beam).block(w, h, 0.05, b.c.door, { grain: 0.1 });
    b.m.block(w + 0.18, 0.05, 0.16, b.c.stone, { y: -0.03, z: 0.09, grain: 0.1 });
    b.n.box(w, 0.022, 0.056, 0x3f3b38, { y: h * 0.25 }).box(w, 0.022, 0.056, 0x3f3b38, { y: h * 0.75 }).orb(0.016, 0xd8b55a, { x: w * 0.32, y: h * 0.48, z: 0.032 });
  });
}

function chimney(b: Site, x: number, y: number, z: number, h: number, r = 0.1): void {
  b.m.block(r * 2, h, r * 2, b.c.stone, { x, y, z, grain: 0.1 }).block(r * 2.5, 0.05, r * 2.5, darker(b.c.stone), { x, y: y + h, z });
  b.smoke.push({ x, y: y + h + 0.1, z });
  b.top = Math.max(b.top, y + h);
}

/** A pole with the owner's colours on it. Who a building belongs to must never be in doubt. */
export function flagPole(m: Shape, x: number, y: number, z: number, h: number, team: number, w = 0.42): void {
  m.post(0.016, 0.022, h, 5, 0x5b4128, { x, y, z }).orb(0.032, 0xe0b84a, { x, y: y + h + 0.02, z });
  m.cloth(w, w * 0.62, team, { x: x + 0.015, y: y + h - 0.02, z, sway: -1 }, 5, 3);
  m.cloth(w * 0.92, w * 0.09, 0xf3e7c4, { x: x + 0.015, y: y + h - 0.02 - w * 0.27, z: z + 0.006, sway: -1 }, 5, 1);
}

/** The mark of a people, drawn on its banners and shields: a drawn bow, a sun, a leaf or an anvil. */
function tamga(b: Site, x: number, y: number, z: number, r: number): void {
  const c = 0xf7ebc8, o: Put = { grain: 0 };
  b.m.group({ x, y, z }, () => {
    if (b.race === 'kul') b.m.torus(r * 0.62, r * 0.16, c, o, 6.283, 10).box(r * 0.26, r * 1.9, 0.01, c, o).box(r * 0.9, r * 0.24, 0.01, c, { ...o, y: -r * 0.85 });
    else if (b.race === 'yaprak') b.m.ball(r * 0.95, c, { ...o, sx: 0.55, sz: 0.06, rz: 0.5 }).box(r * 0.16, r * 1.7, 0.01, c, { ...o, y: -r * 0.6, rz: 0.5 });
    else if (b.race === 'tasocak') b.m.box(r * 1.7, r * 0.5, 0.01, c, { ...o, y: r * 0.4 }).box(r * 0.6, r * 0.7, 0.01, c, o).box(r * 1.2, r * 0.32, 0.01, c, { ...o, y: -r * 0.5 });
    else { b.m.torus(r * 0.42, r * 0.18, c, o, 6.283, 10); for (let i = 0; i < 8; i++) b.m.box(r * 0.17, r * 0.42, 0.01, c, { ...o, x: Math.sin(i * 0.785) * r * 0.86, y: Math.cos(i * 0.785) * r * 0.86, rz: -i * 0.785 }); }
  });
}

/** A long banner hanging down a wall. */
function banner(b: Site, x: number, y: number, z: number, ry = 0, w = 0.2, h = 0.5): void {
  b.m.group({ x, y, z, ry }, () => {
    b.m.box(w + 0.08, 0.025, 0.03, b.c.beam).box(w, h, 0.014, b.team, { y: -h / 2, z: 0.012 });
    tamga(b, 0, -h * 0.42, 0.022, w * 0.3);
    b.m.box(w * 0.34, w * 0.34, 0.013, b.team, { y: -h, z: 0.012, rz: Math.PI / 4 });
  });
}

const barrel = (s: Shape, x: number, z: number, y = 0): void => {
  s.post(0.075, 0.066, 0.2, 8, 0x8a5f37, { x, y, z, grain: 0.1 }).torus(0.078, 0.008, 0x4b4640, { x, y: y + 0.05, z, rx: HALF }, 6.283, 8).torus(0.08, 0.008, 0x4b4640, { x, y: y + 0.15, z, rx: HALF }, 6.283, 8).disc(0.066, 0x6b4727, { x, y: y + 0.202, z }, 8);
};
const crate = (s: Shape, x: number, z: number, k = 0.17, ry = 0.3, y = 0): void => {
  s.block(k, k, k, 0xa67c4a, { x, y, z, ry, grain: 0.1 }).block(k * 1.06, k * 0.14, k * 1.06, 0x7d5932, { x, y, z, ry }).block(k * 1.06, k * 0.14, k * 1.06, 0x7d5932, { x, y: y + k * 0.86, z, ry });
};
const sack = (s: Shape, x: number, z: number): void => { s.ball(0.085, 0xcdb385, { x, y: 0.07, z, sy: 0.95 }).cone(0.035, 0.06, 5, 0xb89c6c, { x, y: 0.14, z }); };
const logs = (s: Shape, x: number, z: number, ry = 0, n = 3, len = 0.5): void => {
  s.group({ x, z, ry }, () => { for (let r = 0; r < n; r++) for (let i = 0; i < n - r; i++) s.cyl(0.05, 0.05, len, 7, 0x7c5735, { x: (i - (n - r - 1) / 2) * 0.105, y: 0.05 + r * 0.09, rx: HALF, grain: 0.1 }).cyl(0.04, 0.04, len + 0.01, 7, 0xd8b27c, { x: (i - (n - r - 1) / 2) * 0.105, y: 0.05 + r * 0.09, rx: HALF }); });
};
const pot = (s: Shape, x: number, z: number, color = 0xb8643c): void => { s.post(0.05, 0.035, 0.07, 7, color, { x, z }).post(0.035, 0.05, 0.03, 7, color, { x, z, y: 0.07 }); };
const lantern = (b: Site, x: number, y: number, z: number): void => { b.m.box(0.05, 0.07, 0.05, b.c.light, { x, y, z, glow: 1, grain: 0 }).cone(0.05, 0.04, 4, 0x3b332c, { x, y: y + 0.035, z, ry: Math.PI / 4 }); };
const hen = (s: Shape, x: number, z: number, ry: number): void => { s.group({ x, z, ry }, () => { s.ball(0.045, 0xf4efe2, { y: 0.06, sz: 1.3 }).ball(0.024, 0xf4efe2, { y: 0.115, z: 0.05 }).box(0.01, 0.02, 0.025, 0xd23f32, { y: 0.142, z: 0.05 }).cone(0.009, 0.025, 4, 0xe6a23c, { y: 0.112, z: 0.075, rx: HALF }).box(0.012, 0.05, 0.04, 0xe2dac6, { y: 0.09, z: -0.06, rx: -0.6 }).post(0.004, 0.004, 0.04, 3, 0xe6a23c, { x: 0.015 }).post(0.004, 0.004, 0.04, 3, 0xe6a23c, { x: -0.015 }); }); };

function fence(s: Shape, from: [number, number], to: [number, number], color = 0x8a6540): void {
  const len = Math.hypot(to[0] - from[0], to[1] - from[1]), n = Math.max(1, Math.round(len / 0.32)), ry = -Math.atan2(to[1] - from[1], to[0] - from[0]);
  for (let i = 0; i <= n; i++) { const t = i / n; s.post(0.02, 0.026, 0.27 + s.rnd() * 0.04, 5, color, { x: from[0] + (to[0] - from[0]) * t, z: from[1] + (to[1] - from[1]) * t, y: -0.04, ao: 0.3 }); }
  for (const y of [0.1, 0.2]) s.box(len, 0.024, 0.02, lighter(color, 0.1), { x: (from[0] + to[0]) / 2, z: (from[1] + to[1]) / 2, y, ry });
}

// --- how each people builds a hall -------------------------------------------------------------

/** Ox-hide and felt on a lattice: the round tents of the Külboyları. */
function yurt(b: Site, x: number, z: number, r: number, k = 1, door = true): void {
  const c = b.c, h = 0.42 * k, rise = 0.42 * k, seg = 14;
  b.m.group({ x, z }, () => {
    b.m.post(r + 0.05, r + 0.1, 0.56, seg, c.stone, { y: -0.5, ao: 0.2 }).post(r, r * 1.02, h, seg, c.wall, { y: 0.06, ao: 0.2, grain: 0.04 });
    // A woven band in the owner's colours, edged with rope.
    b.m.post(r * 1.012, r * 1.016, 0.085, seg, b.team, { y: h - 0.07 });
    for (let i = 0; i < seg; i++) b.m.box(0.06, 0.06, 0.02, 0xf4e8c8, { x: Math.sin((i + 0.5) / seg * 6.283) * r * 1.005, z: Math.cos((i + 0.5) / seg * 6.283) * r * 1.005, y: h - 0.028, ry: (i + 0.5) / seg * 6.283, rz: Math.PI / 4 });
    b.m.post(r * 0.6, r * 1.08, rise * 0.62, seg, c.roof, { y: h + 0.05, grain: 0.06 }).post(r * 0.18, r * 0.6, rise * 0.38, seg, c.roof2, { y: h + 0.05 + rise * 0.62, grain: 0.06 });
    b.m.torus(r * 0.18, 0.028, c.beam, { y: h + rise + 0.05, rx: HALF }, 6.283, 10);
    for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283 + 0.2; b.m.bar([Math.sin(a) * r * 0.2, h + rise + 0.05, Math.cos(a) * r * 0.2], [Math.sin(a) * r * 1.1, h + 0.05, Math.cos(a) * r * 1.1], 0.011, 0xcfb88a, {}, 4); }
    b.smoke.push({ x, y: h + rise + 0.15, z });
    b.top = Math.max(b.top, h + rise);
    if (!door) return;
    b.m.block(0.27 * k, 0.4 * k, 0.05, c.beam, { y: 0.05, z: r }).block(0.21 * k, 0.35 * k, 0.06, c.door, { y: 0.05, z: r + 0.005 });
    b.n.box(0.05, 0.05, 0.066, 0xf0d090, { y: 0.17 * k + 0.05, z: r + 0.006, rz: Math.PI / 4 }).block(0.34, 0.012, 0.3, 0xb04a34, { y: 0.005, z: r + 0.2 }).block(0.22, 0.014, 0.2, 0xe0b45c, { y: 0.006, z: r + 0.2 });
  });
}

/** Grown rather than built: a trunk with a door in it under a roof of great leaves. */
function bower(b: Site, x: number, z: number, r: number, k = 1, door = true): void {
  const c = b.c, h = 0.62 * k;
  b.m.group({ x, z }, () => {
    b.m.post(r * 0.9, r * 1.08, h + 0.5, 10, c.wall, { y: -0.5, ao: 0.25, grain: 0.08 });
    for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283; b.m.bar([Math.sin(a) * r * 1.0, 0.24 * k, Math.cos(a) * r], [Math.sin(a) * (r + 0.17), -0.05, Math.cos(a) * (r + 0.17)], 0.05, c.beam).bar([Math.sin(a) * r * 1.0, 0.1, Math.cos(a) * r * 1.0], [Math.sin(a + 0.12) * r * 0.92, h, Math.cos(a + 0.12) * r * 0.92], 0.028, c.wall2); }
    // Three rings of overlapping leaves.
    for (let ring = 0; ring < 3; ring++) {
      const n = 11 - ring * 2, R = r * (1.02 - ring * 0.37), y = h + 0.07 + ring * 0.19 * k;
      for (let i = 0; i < n; i++) {
        const a = (i + ring * 0.5) / n * 6.283;
        b.m.ball(0.27 * k * (1.08 - ring * 0.14) * (r / 0.6), ring % 2 ? c.roof2 : i % 3 ? c.roof : lighter(c.roof, 0.14), { x: Math.sin(a) * R, y, z: Math.cos(a) * R, ry: a, rx: 0.62, sx: 0.72, sy: 0.17, sz: 1.35, sway: 0.25, grain: 0.09 });
      }
    }
    b.m.cone(r * 0.62, 0.34 * k, 8, c.roof, { y: h + 0.42 * k, sway: 0.2, grain: 0.1 }).bar([0, h + 0.7 * k, 0], [0.05, h + 0.98 * k, 0.02], 0.022, c.beam);
    b.m.ball(0.075, 0x7fbf5a, { x: 0.05, y: h + k, z: 0.02, sx: 0.5, sway: 0.8 });
    b.top = Math.max(b.top, h + k);
    b.smoke.push({ x: x + r * 0.3, y: h + 0.75 * k, z });
    if (!door) return;
    b.m.block(0.26 * k, 0.34 * k, 0.09, c.beam, { y: 0.04, z: r * 1.0 }).cyl(0.13 * k, 0.13 * k, 0.09, 10, c.beam, { y: 0.38 * k, z: r, rx: HALF }).block(0.2 * k, 0.32 * k, 0.1, c.door, { y: 0.04, z: r + 0.004 }).cyl(0.1 * k, 0.1 * k, 0.1, 10, c.door, { y: 0.37 * k, z: r + 0.004, rx: HALF });
    b.m.orb(0.075 * k, c.light, { x: r * 0.62, y: h * 0.62, z: r * 0.78, sz: 0.4, glow: 0.7 }).orb(0.075 * k, c.light, { x: -r * 0.62, y: h * 0.62, z: r * 0.78, sz: 0.4, glow: 0.7 });
  });
  for (let i = 0; i < 3; i++) { b.n.post(0.012, 0.018, 0.07, 5, 0xe9e0c8, { x: x + r * 1.2 + i * 0.06, z: z + r * 0.6 - i * 0.1 }).cone(0.04, 0.035, 7, 0x79d6b4, { x: x + r * 1.2 + i * 0.06, z: z + r * 0.6 - i * 0.1, y: 0.06, glow: 0.4 }); }
}

/** Squared blocks, thick corners and a stepped slate roof: the Taşocaklılar build to outlast mountains. */
function vault(b: Site, w: number, d: number, h: number, x = 0, z = 0): void {
  const c = b.c;
  footing(b, w + 0.12, d + 0.12, 0.12, x, z);
  b.m.block(w, h, d, c.wall, { x, z, y: 0.1, ao: 0.18, grain: 0.05 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (let i = 0; i < Math.ceil(h / 0.16); i++) b.m.block(i % 2 ? 0.2 : 0.15, 0.145, i % 2 ? 0.15 : 0.2, c.wall2, { x: x + sx * (w / 2 - 0.03), z: z + sz * (d / 2 - 0.03), y: 0.1 + i * 0.16, grain: 0.09 });
  for (let i = 0; i < Math.round(w * 9); i++) b.n.box(0.13, 0.07, 0.02, i % 2 ? c.wall2 : lighter(c.wall, 0.12), { x: x + (b.n.rnd() - 0.5) * (w - 0.4), y: 0.18 + b.n.rnd() * (h - 0.2), z: z + d / 2 + 0.002, grain: 0.1 });
  // Four stone steps of slate, each smaller than the last.
  for (let i = 0; i < 4; i++) { const k = 1 - i * 0.22; b.m.block((w + 0.22) * (1 - i * 0.1), 0.115, (d + 0.22) * k, i % 2 ? c.roof2 : c.roof, { x, z, y: 0.1 + h + i * 0.105, grain: 0.07 }); }
  b.m.block(w * 0.7, 0.06, 0.12, 0xc99a45, { x, z, y: 0.1 + h + 0.42 });
  b.top = Math.max(b.top, h + 0.6);
  // A line of runes that never goes out.
  for (let i = 0; i < Math.floor(w / 0.2); i++) b.m.box(0.07, 0.035, 0.012, c.light, { x: x - w / 2 + 0.2 + i * 0.2, y: h - 0.02, z: z + d / 2 + 0.006, rz: i % 2 ? 0.5 : -0.5, glow: 0.8, grain: 0 });
}

function cottage(b: Site, w: number, d: number, h: number, rise: number, x = 0, z = 0, ry = 0): void {
  footing(b, w + 0.1, d + 0.1, 0.12, x, z);
  b.m.group({ x, z, ry }, () => { framed(b, w, h, d, 0.12); });
  tiledRoof(b, w, d, rise, 0.12 + h, { x, z, ry });
  b.top = Math.max(b.top, h + rise + 0.12);
}

/** The main room of any building, in the manner of its people. Returns the height of the eaves. */
function hall(b: Site, w: number, d: number, x = 0, z = 0): number {
  switch (b.race) {
    case 'kul': yurt(b, x, z, Math.min(w, d) * 0.52, 1.12); return 0.5;
    case 'yaprak': bower(b, x, z, Math.min(w, d) * 0.46, 1.1); return 0.62;
    case 'tasocak': vault(b, w, d, 0.62, x, z); doorAt(b, x, 0.1, z + d / 2 + 0.01, 0, 0.26, 0.42); windowAt(b, x - w * 0.32, 0.44, z + d / 2 + 0.01, 0, 0.12, 0.16); windowAt(b, x + w * 0.32, 0.44, z + d / 2 + 0.01, 0, 0.12, 0.16); return 0.72;
    default: cottage(b, w, d, 0.56, 0.6, x, z); doorAt(b, x, 0.12, z + d / 2 + 0.02); windowAt(b, x - w * 0.31, 0.44, z + d / 2 + 0.02); windowAt(b, x + w * 0.31, 0.44, z + d / 2 + 0.02); windowAt(b, x + w / 2 + 0.02, 0.44, z, HALF); return 0.68;
  }
}

/** A tower with battlements, used on keeps from the Kale Çağı on and by the main halls throughout. */
function tower(b: Site, x: number, z: number, w: number, h: number, roofed: boolean): void {
  const c = b.c, stone = b.race === 'kul' ? c.wall2 : b.race === 'yaprak' ? c.wall : lighter(c.stone, 0.12);
  if (b.race === 'yaprak') {
    b.m.post(w * 0.42, w * 0.6, h + 0.5, 9, stone, { x, z, y: -0.5, ao: 0.2, grain: 0.08 }).post(w * 0.72, w * 0.5, 0.16, 9, c.wall2, { x, z, y: h - 0.05 });
    for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283; b.m.block(0.04, 0.17, 0.04, c.beam, { x: x + Math.sin(a) * w * 0.68, z: z + Math.cos(a) * w * 0.68, y: h + 0.1 }); }
    b.m.torus(w * 0.68, 0.018, c.beam, { x, z, y: h + 0.27, rx: HALF });
  } else {
    b.m.block(w, h + 0.5, w, stone, { x, z, y: -0.5, ao: 0.14, grain: 0.06 }).block(w + 0.12, 0.1, w + 0.12, darker(stone, 0.12), { x, z, y: h });
    for (let i = 0; i < Math.round(h * 16); i++) { const s = i % 4, k = (b.n.rnd() - 0.5) * (w - 0.12), y = 0.1 + b.n.rnd() * (h - 0.15), o = w / 2 + 0.003; b.n.box(0.12, 0.065, 0.016, i % 3 ? darker(stone, 0.1) : lighter(stone, 0.14), { x: x + (s < 2 ? k : s === 2 ? o : -o), z: z + (s < 2 ? (s ? -o : o) : k), y, ry: s < 2 ? 0 : HALF, grain: 0.1 }); }
    const n = 3, step = (w + 0.06) / (n - 1);
    for (let i = 0; i < n; i++) for (const e of [-1, 1]) { b.m.block(0.1, 0.13, 0.1, stone, { x: x - (w + 0.06) / 2 + i * step, z: z + e * (w + 0.06) / 2, y: h + 0.1 }); if (i === 1) b.m.block(0.1, 0.13, 0.1, stone, { x: x + e * (w + 0.06) / 2, z, y: h + 0.1 }); }
  }
  if (roofed) {
    b.m.block(w * 0.66, 0.26, w * 0.66, c.beam, { x, z, y: h + 0.08 });
    for (let i = 0; i < 3; i++) b.m.cone(w * (0.78 - i * 0.2), 0.34, 8, i % 2 ? c.roof2 : c.roof, { x, z, y: h + 0.33 + i * 0.19, grain: 0.09, ry: i * 0.3 });
    b.top = Math.max(b.top, h + 1.05);
  } else b.top = Math.max(b.top, h + 0.3);
  windowAt(b, x, h * 0.72, z + w / 2 + (b.race === 'yaprak' ? 0.02 : 0.012), 0, 0.1, 0.2);
}

// --- the seven buildings ---------------------------------------------------------------------------

function house(b: Site): void {
  const { m, n, race, c } = b;
  if (race === 'kul') {
    yurt(b, -0.1, -0.15, 0.66);
    fence(m, [-0.85, 0.82], [-0.3, 0.86]); fence(m, [0.3, 0.86], [0.86, 0.8]);
    m.post(0.02, 0.024, 0.66, 5, c.beam, { x: 0.72, z: 0.3 }).post(0.02, 0.024, 0.66, 5, c.beam, { x: 0.72, z: -0.5 }).bar([0.72, 0.62, 0.3], [0.72, 0.62, -0.5], 0.008, 0xd8c79c);
    n.box(0.02, 0.24, 0.2, 0xb7553a, { x: 0.72, y: 0.5, z: 0.1 }).box(0.02, 0.2, 0.18, 0xe0c080, { x: 0.72, y: 0.52, z: -0.2 });
    pot(n, 0.5, 0.62); pot(n, 0.6, 0.7, 0x8f5a3a); sack(n, -0.7, 0.55);
  } else if (race === 'yaprak') {
    bower(b, 0, -0.12, 0.6);
    m.post(0.035, 0.05, 0.75, 6, c.beam, { x: 0.76, z: 0.42 }); lantern(b, 0.76, 0.8, 0.42);
    for (let i = 0; i < 6; i++) n.ball(0.05, i % 2 ? 0xe07bb0 : 0xf2d060, { x: -0.75 + i * 0.09, y: 0.05, z: 0.66 + (i % 2) * 0.1 }, 0);
    n.box(0.34, 0.03, 0.12, c.wall2, { x: -0.62, y: 0.16, z: 0.42 }).block(0.04, 0.15, 0.1, c.beam, { x: -0.74, z: 0.42 }).block(0.04, 0.15, 0.1, c.beam, { x: -0.5, z: 0.42 });
  } else if (race === 'tasocak') {
    vault(b, 1.3, 1.05, 0.56, 0, -0.14);
    doorAt(b, -0.2, 0.1, 0.4, 0, 0.26, 0.4); windowAt(b, 0.34, 0.42, 0.4, 0, 0.14, 0.15);
    chimney(b, 0.42, 0.6, -0.3, 0.55);
    m.block(0.3, 0.12, 0.24, c.stone, { x: 0.62, z: 0.68, grain: 0.1 }); crate(n, -0.68, 0.62); n.ball(0.07, 0x5a5a5e, { x: 0.6, y: 0.15, z: 0.68 }, 0).ball(0.06, 0x4c4c50, { x: 0.7, y: 0.14, z: 0.66 }, 0); barrel(n, 0.84, 0.3);
  } else {
    cottage(b, 1.28, 0.98, 0.5, 0.56, 0, -0.14);
    doorAt(b, -0.2, 0.12, 0.37); windowAt(b, 0.32, 0.42, 0.37); windowAt(b, 0.66, 0.42, -0.14, HALF); windowAt(b, -0.66, 0.42, -0.14, -HALF); windowAt(b, 0, 0.84, 0.29, 0, 0.12, 0.12);
    chimney(b, 0.4, 0.62, -0.36, 0.66, 0.085);
    fence(m, [0.2, 0.88], [0.88, 0.88]); fence(m, [0.88, 0.88], [0.88, 0.3]);
    barrel(n, -0.76, 0.34); logs(n, 0.72, -0.72, 0.2); hen(n, 0.5, 0.62, 0.8); hen(n, 0.7, 0.52, -1.4); pot(n, -0.5, 0.5); pot(n, 0.02, 0.5, 0x9a6040);
  }
  // The family's colours, small but always there.
  flagPole(m, race === 'kul' ? -0.78 : -0.84, 0, race === 'kul' ? 0.3 : -0.72, 1.12, b.team, 0.3);
}

function towncenter(b: Site): void {
  const { m, n, race, c } = b, high = b.age >= 2;
  if (race === 'kul') {
    yurt(b, 0, -0.1, 0.95, 1.55);
    yurt(b, -1.05, 0.62, 0.36, 0.72); yurt(b, 1.05, 0.62, 0.36, 0.72);
    for (let i = 0; i < 2; i++) { const e = i ? 1 : -1; m.post(0.03, 0.04, 1.5, 6, c.beam, { x: e * 0.55, z: 1.12 }).ball(0.075, 0xe8dcc0, { x: e * 0.55, y: 1.55, z: 1.12, sz: 1.2 }).bar([e * 0.55 - 0.05, 1.6, 1.12], [e * 0.55 - 0.2, 1.74, 1.12], 0.018, 0xe8dcc0).bar([e * 0.55 + 0.05, 1.6, 1.12], [e * 0.55 + 0.2, 1.74, 1.12], 0.018, 0xe8dcc0); banner(b, e * 0.55, 1.38, 1.15); }
    if (high) { tower(b, -1.1, -1.05, 0.44, 1.5, true); tower(b, 1.1, -1.05, 0.44, 1.5, true); fence(m, [-0.85, -1.25], [0.85, -1.25], 0x6b4a2d); }
    // The council fire.
    for (let i = 0; i < 8; i++) n.ball(0.05, 0x7a7064, { x: Math.cos(i * 0.785) * 0.16, y: 0.02, z: 1.22 + Math.sin(i * 0.785) * 0.12 }, 0);
    m.cone(0.07, 0.2, 5, 0xff8a2a, { x: 0, z: 1.22, glow: 1.4, grain: 0 }); b.smoke.push({ x: 0, y: 0.3, z: 1.22 });
  } else if (race === 'yaprak') {
    bower(b, 0, -0.15, 0.82, 1.5);
    // A living tree carries the hall.
    m.post(0.2, 0.3, 2.5, 8, c.wall2, { x: -0.15, z: -0.6, ao: 0.2, grain: 0.08 });
    for (let i = 0; i < 7; i++) { const a = i * 0.9; m.ball(0.5 - (i % 3) * 0.07, i % 2 ? 0x4a8c4c : 0x63a552, { x: -0.15 + Math.cos(a) * 0.56, y: 2.55 + (i % 3) * 0.24, z: -0.6 + Math.sin(a) * 0.5, sway: 0.8, ao: 0.4, grain: 0.1 }); }
    for (const e of [-1, 1]) { m.post(0.05, 0.08, 1.05, 6, c.beam, { x: e * 0.95, z: 0.95 }); lantern(b, e * 0.95, 1.1, 0.95); banner(b, e * 0.95, 0.96, 1.02, 0, 0.18, 0.45); }
    if (high) { tower(b, 1.02, -0.85, 0.46, 1.7, true); tower(b, -1.1, 0.1, 0.4, 1.25, false); for (let i = 0; i < 5; i++) n.disc(0.05, c.light, { x: 0.5 + i * 0.1, y: 1.2 + i * 0.12, z: -0.1 - i * 0.12, glow: 1 }, 6); }
    b.top = Math.max(b.top, 3);
  } else {
    if (race === 'tasocak') { vault(b, 2.3, 1.5, 0.8, 0, -0.25); chimney(b, 0.85, 0.9, -0.5, 0.75, 0.12); }
    else { cottage(b, 2.3, 1.42, 0.66, 0.74, 0, -0.25); chimney(b, 0.8, 0.8, -0.55, 0.85); }
    const zf = race === 'tasocak' ? 0.51 : 0.48;
    windowAt(b, -0.72, 0.5, zf); windowAt(b, 0.72, 0.5, zf); windowAt(b, 1.17, 0.5, -0.25, HALF); windowAt(b, -1.17, 0.5, -0.25, -HALF);
    tower(b, 0, 0.16, 0.78, high ? 1.95 : 1.55, true);
    doorAt(b, 0, 0.08, 0.57, 0, 0.34, 0.5);
    banner(b, -0.27, 1.2, 0.565, 0, 0.13, 0.4); banner(b, 0.27, 1.2, 0.565, 0, 0.13, 0.4);
    if (high) { tower(b, -1.15, 0.72, 0.46, 1.15, race === 'sancak'); tower(b, 1.15, 0.72, 0.46, 1.15, race === 'sancak'); for (const e of [-1, 1]) m.block(0.6, 0.55, 0.16, lighter(c.stone, 0.1), { x: e * 0.72, z: 0.84, y: -0.1, grain: 0.08 }); }
    lantern(b, -0.24, 0.62, 0.64); lantern(b, 0.24, 0.62, 0.64);
  }
  flagPole(m, race === 'yaprak' ? 0.35 : 0, b.top - (race === 'yaprak' ? 0.9 : 0.12), race === 'yaprak' ? -0.15 : race === 'kul' ? -0.1 : 0.16, 0.75, b.team, 0.58);
  // A market corner: the heart of the settlement is never empty.
  m.post(0.018, 0.022, 0.52, 5, c.beam, { x: -1.35, z: 1.32 }).post(0.018, 0.022, 0.52, 5, c.beam, { x: -0.8, z: 1.32 }).post(0.018, 0.022, 0.62, 5, c.beam, { x: -1.35, z: 0.98 }).post(0.018, 0.022, 0.62, 5, c.beam, { x: -0.8, z: 0.98 });
  for (let i = 0; i < 4; i++) m.box(0.16, 0.02, 0.48, i % 2 ? b.team : 0xf3e7c4, { x: -1.31 + i * 0.155, y: 0.58, z: 1.15, rx: 0.24 });
  n.block(0.5, 0.2, 0.2, 0x8a6540, { x: -1.08, z: 1.2 });
  for (let i = 0; i < 9; i++) n.ball(0.034, [0xd8433a, 0xe8a23a, 0x7fae3c][i % 3], { x: -1.28 + (i % 5) * 0.1, y: 0.22, z: 1.15 + Math.floor(i / 5) * 0.09 }, 0);
  barrel(n, 1.28, 1.2); barrel(n, 1.14, 1.34); crate(n, 0.9, 1.3); sack(n, 1.32, 0.98); logs(n, 1.3, -1.25, 0.2, 4, 0.55); hen(n, 0.5, 1.35, 2.2);
}

function farm(b: Site): void {
  const { m, n, c } = b, soil = 0x6d4b2d;
  m.block(1.88, 0.5, 1.88, soil, { y: -0.47, grain: 0.06 });
  for (let r = 0; r < 6; r++) {
    const z = -0.78 + r * 0.31, corn = r % 3 !== 2;
    m.block(1.7, 0.05, 0.17, darker(soil, 0.12), { z, y: 0.01, grain: 0.1 });
    for (let i = 0; i < 13; i++) {
      const x = -0.8 + i * 0.133 + (m.rnd() - 0.5) * 0.04;
      // Leave a corner for the shed.
      if (x > 0.32 && z < -0.3) continue;
      if (corn) {
        const h = 0.24 + m.rnd() * 0.12;
        m.cone(0.024, h, 4, 0xd9b545, { x, z: z + (m.rnd() - 0.5) * 0.06, y: 0.04, sway: 0.5, grain: 0.12, ao: 0.4 }).ball(0.03, 0xecca62, { x, z, y: h, sy: 1.8, sway: 0.55, grain: 0.12 }, 0);
      } else if (i % 2) m.ball(0.075, i % 4 === 1 ? 0x7fb04a : 0x9cc862, { x, z, y: 0.07, sy: 0.75, grain: 0.14 }, 0);
    }
  }
  fence(m, [-0.94, 0.94], [0.94, 0.94]); fence(m, [-0.94, -0.94], [0.94, -0.94]); fence(m, [-0.94, -0.94], [-0.94, 0.94]); fence(m, [0.94, -0.94], [0.94, 0.3]);
  // Tool shed.
  if (b.race === 'kul') yurt(b, 0.62, -0.6, 0.26, 0.6);
  else if (b.race === 'yaprak') bower(b, 0.62, -0.6, 0.24, 0.6);
  else { m.block(0.46, 0.34, 0.4, b.race === 'tasocak' ? c.wall : c.wall2, { x: 0.62, z: -0.62, grain: 0.05 }).ridge(0.6, 0.24, 0.54, c.roof, { x: 0.62, y: 0.34, z: -0.62 }).block(0.16, 0.25, 0.03, c.door, { x: 0.62, z: -0.41 }); b.top = 0.6; }
  // The scarecrow wears the owner's colours.
  m.post(0.018, 0.022, 0.62, 5, c.beam, { x: -0.25, z: 0.02 }).bar([-0.47, 0.45, 0.02], [-0.03, 0.45, 0.02], 0.014, c.beam).block(0.17, 0.2, 0.08, b.team, { x: -0.25, y: 0.28, z: 0.02 }).orb(0.065, 0xe4c78c, { x: -0.25, y: 0.58, z: 0.02 }).cone(0.12, 0.1, 7, 0xc99a4a, { x: -0.25, y: 0.61, z: 0.02 });
  n.bar([0.32, 0, -0.35], [0.36, 0.5, -0.42], 0.012, 0x8a6540).box(0.12, 0.02, 0.02, 0x6a6a6a, { x: 0.36, y: 0.5, z: -0.42 }); sack(n, 0.28, -0.7); pot(n, 0.75, 0.6); hen(n, 0.55, 0.05, 1.1); n.ball(0.11, 0xe28a35, { x: 0.72, y: 0.07, z: 0.3, sy: 0.75 }).ball(0.09, 0xd87a28, { x: 0.8, y: 0.05, z: 0.14, sy: 0.75 });
  b.smoke.length = 0;
}

/** A stand of spears, axes and shields. */
function weaponRack(b: Site, x: number, z: number, ry = 0): void {
  b.m.group({ x, z, ry }, () => {
    b.m.block(0.03, 0.4, 0.03, b.c.beam, { x: -0.3 }).block(0.03, 0.4, 0.03, b.c.beam, { x: 0.3 }).box(0.66, 0.03, 0.03, b.c.beam, { y: 0.36 }).box(0.66, 0.03, 0.03, b.c.beam, { y: 0.14 });
    for (let i = 0; i < 5; i++) b.m.bar([-0.24 + i * 0.12, 0, 0.09], [-0.24 + i * 0.12, 0.62, -0.02], 0.011, 0x8b6a42).cone(0.024, 0.09, 4, 0xd6dadd, { x: -0.24 + i * 0.12, y: 0.61, z: -0.02 });
  });
}
function dummyAt(b: Site, x: number, z: number): void {
  b.m.post(0.025, 0.03, 0.55, 5, b.c.beam, { x, z }).post(0.085, 0.075, 0.26, 8, 0xd1b070, { x, z, y: 0.24, grain: 0.12 }).orb(0.07, 0xd9bb7e, { x, y: 0.58, z }).bar([x - 0.2, 0.42, z], [x + 0.2, 0.42, z], 0.018, b.c.beam);
  b.n.torus(0.082, 0.01, 0x7a5a34, { x, y: 0.3, z, rx: HALF }, 6.283, 8).torus(0.085, 0.01, 0x7a5a34, { x, y: 0.44, z, rx: HALF }, 6.283, 8);
}
/** A round shield with a boss and a cross, hung on a wall or stand. */
function shieldAt(b: Site, x: number, y: number, z: number, r = 0.13, ry = 0): void {
  b.m.group({ x, y, z, ry }, () => { b.m.cyl(r, r, 0.03, 12, b.team, { rx: HALF }).torus(r, 0.016, 0xc9ccd0, {}, 6.283, 12).torus(r * 0.6, 0.007, 0xf3e7c4, { z: 0.016 }, 6.283, 12); tamga(b, 0, 0, 0.018, r * 0.42); });
}

function barracks(b: Site): void {
  const { m, n } = b;
  hall(b, 1.9, 1.05, 0, -0.75);
  if (b.race === 'kul') yurt(b, -1.02, -0.42, 0.36, 0.75);
  if (b.age >= 2 || b.race === 'tasocak') { tower(b, 1.12, -1.0, 0.5, 1.3, b.race === 'sancak'); }
  m.block(2.72, 0.5, 1.42, 0xa98b5d, { y: -0.45, z: 0.7, grain: 0.05 });
  fence(m, [-1.36, 1.38], [-0.4, 1.38], 0x6f4d2f); fence(m, [0.4, 1.38], [1.36, 1.38], 0x6f4d2f); fence(m, [-1.36, 1.38], [-1.36, 0.1], 0x6f4d2f); fence(m, [1.36, 1.38], [1.36, 0.1], 0x6f4d2f);
  // Crossed swords over the gate: this is where soldiers are made.
  for (const e of [-1, 1]) m.block(0.09, 0.78, 0.09, b.c.beam, { x: e * 0.36, z: 1.38 });
  m.box(0.95, 0.09, 0.1, b.c.beam, { y: 0.8, z: 1.38 }); shieldAt(b, 0, 0.82, 1.45, 0.17);
  for (const e of [-1, 1]) m.box(0.03, 0.62, 0.02, 0xdfe3e6, { x: 0, y: 0.84, z: 1.44, rz: e * 0.85 });
  weaponRack(b, -0.95, 0.35); weaponRack(b, 0.95, 0.35);
  dummyAt(b, -0.6, 0.95); dummyAt(b, 0.62, 0.98);
  flagPole(m, -1.36, 0, 1.38, 1.35, b.team, 0.44); flagPole(m, 1.36, 0, 1.38, 1.35, b.team, 0.44);
  crate(n, 1.15, 0.7); barrel(n, 1.2, 0.98); n.block(0.5, 0.1, 0.14, 0x8a6540, { x: -1.08, z: 0.78 }); sack(n, -1.18, 1.12);
}

function targetAt(b: Site, x: number, z: number, r = 0.26, ry = 0): void {
  b.m.group({ x, z, ry }, () => {
    b.m.bar([-0.2, 0, 0.1], [0, 0.72, -0.03], 0.018, b.c.beam).bar([0.2, 0, 0.1], [0, 0.72, -0.03], 0.018, b.c.beam).bar([0, 0, -0.3], [0, 0.66, -0.05], 0.018, b.c.beam);
    b.m.group({ y: 0.45, z: 0.06, rx: -0.12 }, () => {
      b.m.cyl(r, r, 0.08, 16, 0xd8bd7c, { rx: HALF, grain: 0.1 });
      ([[0.9, 0xf4efe2], [0.68, 0x3f7fc0], [0.46, 0xd23f3a], [0.22, 0xf2cc4c]] as const).forEach(([k, col], i) => b.m.cyl(r * k, r * k, 0.084 + i * 0.006, 16, col, { rx: HALF, grain: 0 }));
      for (let i = 0; i < 3; i++) b.n.bar([(i - 1) * 0.08, (i % 2) * 0.09 - 0.03, 0.04], [(i - 1) * 0.1, (i % 2) * 0.1, 0.3], 0.007, 0x9a7446).box(0.03, 0.03, 0.05, 0xf0f0ea, { x: (i - 1) * 0.1, y: (i % 2) * 0.1, z: 0.29, rz: 0.7 });
    });
  });
}

function archery(b: Site): void {
  const { m, n } = b;
  hall(b, 1.15, 1.0, -0.72, -0.72);
  m.block(1.56, 0.5, 2.76, 0x93a857, { x: 0.62, y: -0.45, z: 0, grain: 0.05 });
  targetAt(b, 0.35, -1.0); targetAt(b, 0.95, -1.05, 0.22); targetAt(b, 1.28, -0.55, 0.17, -0.3);
  // The shooting stand.
  m.box(1.2, 0.05, 0.05, b.c.beam, { x: 0.65, y: 0.32, z: 0.85 }).block(0.05, 0.34, 0.05, b.c.beam, { x: 0.08, z: 0.85 }).block(0.05, 0.34, 0.05, b.c.beam, { x: 0.65, z: 0.85 }).block(0.05, 0.34, 0.05, b.c.beam, { x: 1.22, z: 0.85 });
  fence(m, [-1.36, 1.36], [1.36, 1.36]); fence(m, [1.4, 1.36], [1.4, -1.36]);
  // Bows on a stand, quivers beneath.
  m.block(0.03, 0.55, 0.03, b.c.beam, { x: -1.15, z: 0.4 }).block(0.03, 0.55, 0.03, b.c.beam, { x: -0.45, z: 0.4 }).box(0.76, 0.03, 0.03, b.c.beam, { x: -0.8, y: 0.52, z: 0.4 });
  for (let i = 0; i < 4; i++) m.torus(0.2, 0.012, 0x8a5a30, { x: -1.05 + i * 0.17, y: 0.32, z: 0.44, rz: -HALF + 0.35, ry: HALF * 0.9 }, 2.4, 10);
  for (let i = 0; i < 3; i++) n.post(0.04, 0.034, 0.2, 7, 0x7a4c2c, { x: -1.0 + i * 0.2, z: 0.62, rx: 0.2 }).cone(0.03, 0.09, 5, 0xf0ece0, { x: -1.0 + i * 0.2, y: 0.2, z: 0.66 });
  if (b.race !== 'yaprak') tower(b, -1.12, 1.0, 0.34, 1.05, true);
  else { m.post(0.1, 0.16, 1.5, 7, b.c.wall2, { x: -1.1, z: 1.0 }); for (let i = 0; i < 5; i++) m.ball(0.3, i % 2 ? 0x4a8c4c : 0x63a552, { x: -1.1 + Math.cos(i * 1.3) * 0.25, y: 1.6 + (i % 2) * 0.16, z: 1 + Math.sin(i * 1.3) * 0.25, sway: 0.8, ao: 0.4 }); b.top = Math.max(b.top, 2); }
  flagPole(m, 0.65, 0.3, 0.85, 0.9, b.team, 0.4);
  barrel(n, 0.1, 1.1); logs(n, -0.5, 1.12, HALF, 3, 0.4);
}

/** A standing horse, head over the rail. */
function pony(s: Shape, x: number, z: number, ry: number, coat: number): void {
  s.group({ x, z, ry }, () => {
    s.orb(0.15, coat, { y: 0.4, sz: 1.75, sy: 0.95 }).bar([0, 0.46, 0.18], [0, 0.68, 0.36], 0.07, coat, {}, 7).orb(0.065, coat, { y: 0.68, z: 0.46, sz: 1.7, rx: 0.4 });
    s.box(0.02, 0.2, 0.05, darker(coat, 0.55), { y: 0.62, z: 0.23, rx: 0.7 }).cone(0.02, 0.06, 4, coat, { x: 0.035, y: 0.72, z: 0.37 }).cone(0.02, 0.06, 4, coat, { x: -0.035, y: 0.72, z: 0.37 }).bar([0, 0.48, -0.24], [0, 0.2, -0.33], 0.026, darker(coat, 0.55));
    for (const [lx, lz] of [[0.08, 0.17], [-0.08, 0.17], [0.08, -0.17], [-0.08, -0.17]]) s.post(0.032, 0.024, 0.34, 5, darker(coat, 0.15), { x: lx, z: lz }).post(0.028, 0.03, 0.04, 5, 0x2c241d, { x: lx, z: lz });
  });
}

function stable(b: Site): void {
  const { m, n, c } = b;
  footing(b, 2.5, 1.2, 0.08, 0, -0.75);
  const wall = b.race === 'tasocak' ? c.wall : c.wall2;
  m.block(2.4, 0.72, 0.08, wall, { y: 0.06, z: -1.28, grain: 0.05 });
  for (const x of [-1.2, -0.4, 0.4, 1.2]) m.block(0.07, 0.74, 1.0, c.beam, { x, y: 0.06, z: -0.78, grain: 0.05 });
  if (b.race === 'kul') { for (let i = 0; i < 4; i++) m.ridge(0.66, 0.5, 1.35, i % 2 ? c.roof : c.roof2, { x: -0.96 + i * 0.64, y: 0.76, z: -0.76, grain: 0.06 }); b.top = 1.3; }
  else if (b.race === 'yaprak') { for (let r = 0; r < 3; r++) for (let i = 0; i < 9; i++) m.ball(0.26, (i + r) % 3 ? c.roof : c.roof2, { x: -1.24 + i * 0.31, y: 0.86 + r * 0.13, z: -0.2 - r * 0.42, sx: 0.75, sy: 0.18, sz: 1.35, rx: 0.4 - r * 0.35, sway: 0.2, grain: 0.1 }); b.top = 1.3; }
  else tiledRoof(b, 2.44, 1.12, 0.52, 0.8, { z: -0.76 }), b.top = 1.45;
  pony(m, -0.8, -0.72, 0, 0x8d5c34); pony(m, 0, -0.72, 0, 0x5a3b26); pony(m, 0.8, -0.72, 0, 0xc9ab7e);
  for (const x of [-0.8, 0, 0.8]) m.box(0.72, 0.035, 0.03, lighter(c.beam, 0.2), { x, y: 0.4, z: -0.28 });
  m.block(2.76, 0.5, 1.5, 0xa58a5b, { y: -0.45, z: 0.63, grain: 0.05 });
  fence(m, [-1.38, 1.38], [-0.35, 1.38]); fence(m, [0.35, 1.38], [1.38, 1.38]); fence(m, [-1.38, 1.38], [-1.38, -0.1]); fence(m, [1.38, 1.38], [1.38, -0.1]);
  // Hay, water and saddles.
  m.block(0.42, 0.26, 0.3, 0xdcbb56, { x: -1.0, z: 0.45, grain: 0.14 }).block(0.36, 0.22, 0.28, 0xe5c767, { x: -0.98, y: 0.26, z: 0.44, ry: 0.2, grain: 0.14 });
  m.block(0.62, 0.17, 0.24, 0x7d5932, { x: 0.95, z: 0.42 }).block(0.54, 0.03, 0.17, 0x5fb0cc, { x: 0.95, y: 0.15, z: 0.42, glow: 0.1 });
  for (let i = 0; i < 24; i++) n.box(0.16, 0.006, 0.008, 0xe5c767, { x: -1 + (n.rnd() - 0.5) * 0.9, y: 0.03, z: 0.55 + (n.rnd() - 0.5) * 0.6, ry: n.rnd() * 3 });
  n.bar([-0.2, 0, 0.9], [-0.2, 0.3, 0.9], 0.02, c.beam).bar([0.2, 0, 0.9], [0.2, 0.3, 0.9], 0.02, c.beam).bar([-0.25, 0.3, 0.9], [0.25, 0.3, 0.9], 0.02, c.beam).ball(0.13, 0x8a4a2a, { y: 0.35, z: 0.9, sy: 0.6 }).box(0.24, 0.02, 0.26, b.team, { y: 0.32, z: 0.9 });
  barrel(n, 1.2, 0.85); pot(n, 1.15, 1.12);
  flagPole(m, -0.35, 0, 1.38, 1.25, b.team, 0.42);
  for (const x of [-1.2, 1.2]) banner(b, x, 0.72, -0.24, 0, 0.14, 0.34);
}

function blacksmith(b: Site): void {
  const { m, n, c } = b;
  hall(b, 1.2, 1.1, -0.62, -0.66);
  // The open forge: a stone hearth under a roof on four posts.
  m.block(1.35, 0.06, 1.7, darker(c.stone, 0.1), { x: 0.66, z: 0.0, y: -0.02, grain: 0.08 });
  for (const [x, z] of [[0.08, -0.72], [1.24, -0.72], [0.08, 0.72], [1.24, 0.72]]) m.block(0.075, 0.95, 0.075, c.beam, { x, z });
  if (b.race === 'yaprak') { for (let r = 0; r < 2; r++) for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283 + r * 0.4; m.ball(0.34, i % 2 ? c.roof : c.roof2, { x: 0.66 + Math.sin(a) * (0.62 - r * 0.34), y: 1 + r * 0.16, z: Math.cos(a) * (0.72 - r * 0.4), ry: a, rx: 0.45, sx: 0.8, sy: 0.18, sz: 1.3, sway: 0.2, grain: 0.1 }); } }
  else if (b.race === 'tasocak') { m.block(1.5, 0.12, 1.8, c.roof, { x: 0.66, y: 0.95, grain: 0.06 }).block(1.2, 0.12, 1.4, c.roof2, { x: 0.66, y: 1.07, grain: 0.06 }); }
  else tiledRoof(b, 1.3, 1.6, 0.42, 0.95, { x: 0.66 });
  m.block(0.6, 0.42, 0.46, c.stone, { x: 0.72, z: -0.5, grain: 0.12, ao: 0.2 }).block(0.46, 0.05, 0.32, 0xff7a22, { x: 0.72, y: 0.4, z: -0.48, glow: 1.5, grain: 0.3 });
  for (let i = 0; i < 9; i++) m.ball(0.05, i % 2 ? 0xffb040 : 0x3a2a24, { x: 0.55 + (i % 3) * 0.16, y: 0.46, z: -0.58 + Math.floor(i / 3) * 0.1, glow: i % 2 ? 1.4 : 0 }, 0);
  m.block(0.3, 1.15, 0.24, c.stone, { x: 0.72, y: 0.42, z: -0.74, grain: 0.1 }); b.smoke.push({ x: 0.72, y: 1.72, z: -0.74 }, { x: 0.72, y: 1.76, z: -0.74 });
  b.top = Math.max(b.top, 1.6);
  // Anvil on its block, hammer resting on it.
  m.post(0.11, 0.13, 0.2, 8, 0x6b4c30, { x: 0.62, z: 0.2 }).block(0.12, 0.07, 0.1, 0x3e4248, { x: 0.62, y: 0.2, z: 0.2 }).block(0.3, 0.07, 0.13, 0x53585f, { x: 0.62, y: 0.27, z: 0.2 }).cone(0.05, 0.13, 6, 0x53585f, { x: 0.77, y: 0.305, z: 0.2, rz: -HALF });
  n.bar([0.52, 0.36, 0.24], [0.7, 0.37, 0.12], 0.011, 0x8a6540).box(0.06, 0.05, 0.05, 0x7a8087, { x: 0.52, y: 0.375, z: 0.24, ry: 0.5 });
  m.post(0.13, 0.12, 0.2, 10, 0x7d5932, { x: 1.05, z: 0.35 }).disc(0.11, 0x4f9ab5, { x: 1.05, y: 0.19, z: 0.35 }, 10);
  shieldAt(b, 0.1, 0.55, 0.76, 0.12); shieldAt(b, 1.24, 0.55, 0.76, 0.12);
  for (let i = 0; i < 3; i++) n.box(0.03, 0.4, 0.012, 0xdde1e4, { x: 0.45 + i * 0.16, y: 0.62, z: -0.745 + 0.5, rz: 0.05 }).box(0.09, 0.02, 0.02, 0xc79b43, { x: 0.45 + i * 0.16, y: 0.8, z: -0.245 });
  for (let i = 0; i < 14; i++) n.ball(0.05 + n.rnd() * 0.03, 0x2e2b2b, { x: 1.05 + (n.rnd() - 0.5) * 0.35, y: 0.04 + n.rnd() * 0.08, z: 1.1 + (n.rnd() - 0.5) * 0.3, grain: 0.3 }, 0);
  crate(n, -0.1, 1.1); barrel(n, -0.4, 1.15); logs(n, -1.05, 0.95, 0.1, 3, 0.45);
  flagPole(m, -1.32, 0, 0.35, 1.3, b.team, 0.42);
}

const DRAW: Record<string, (b: Site) => void> = { house, towncenter, farm, barracks, archery, stable, blacksmith };

const models = new Map<string, Model>();
/** The finished building of one people in one owner's colours. Built once and shared. */
export function buildingModel(type: string, race: RaceId, age: number, team: number): Model {
  const key = `${type}:${race}:${age}:${team}`;
  let out = models.get(key);
  if (!out) {
    const b: Site = { m: new Shape(type.length * 31 + age), n: new Shape(type.length * 17 + 5), c: CRAFT[race], team, race, age, smoke: [], top: 0.8 };
    (DRAW[type] ?? house)(b);
    out = { main: b.m.build(), near: b.n.build(), height: b.top, smoke: b.smoke, spark: type === 'blacksmith' ? { x: 0.62, y: 0.36, z: 0.2 } : { x: 0, y: b.top, z: 0 } };
    models.set(key, out);
  }
  return out;
}

export interface SiteModel { pegs: THREE.BufferGeometry; scaffold: THREE.BufferGeometry; pile: THREE.BufferGeometry }
const sites = new Map<string, SiteModel>();
/** What stands around a building while it goes up: pegs and rope, timber, poles, ladders and a hoist. Built once and shared. */
export function siteModel(size: number, height: number, team: number): SiteModel {
  const key = `${size}:${height.toFixed(2)}:${team}`, had = sites.get(key);
  if (had) return had;
  const half = size / 2 - 0.08, wood = 0xc49a5e, rope = 0xe2d2a6;
  const pegs = new Shape(3), s = new Shape(4), pile = new Shape(5);
  pegs.block(size - 0.25, 0.05, size - 0.25, 0x77532f, { y: -0.035, grain: 0.1 });
  for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283; pegs.ball(0.13, 0x6a4828, { x: Math.cos(a) * half, z: Math.sin(a) * half, y: 0.01, sy: 0.5, grain: 0.16 }, 0); }
  const corner: [number, number][] = [[-half, -half], [half, -half], [half, half], [-half, half]];
  corner.forEach(([x, z], i) => { const [x2, z2] = corner[(i + 1) % 4]; pegs.post(0.02, 0.03, 0.3, 5, wood, { x, z }).box(0.05, 0.05, 0.05, team, { x, z, y: 0.3 }).bar([x, 0.24, z], [x2, 0.24, z2], 0.009, rope, {}, 4); });
  const H = height + 0.25, floors = Math.max(1, Math.round(H / 0.62));
  corner.forEach(([x, z], i) => {
    const [x2, z2] = corner[(i + 1) % 4], n = size > 2 ? 3 : 2;
    for (let k = 0; k < n; k++) { const t = k / n; s.post(0.024, 0.03, H, 5, wood, { x: x + (x2 - x) * t, z: z + (z2 - z) * t, y: -0.03, grain: 0.1 }); }
    for (let f = 1; f <= floors; f++) { const y = (f / floors) * (H - 0.12); s.bar([x, y, z], [x2, y, z2], 0.018, darker(wood, 0.12)); if (i !== 2 || f > 1) s.box(Math.abs(x2 - x) + 0.1 || 0.15, 0.025, Math.abs(z2 - z) + 0.1 || 0.15, mixHex(wood, 0xffffff, 0.1), { x: (x + x2) / 2, z: (z + z2) / 2, y: y + 0.03, grain: 0.12 }); }
    s.bar([x, 0.05, z], [x + (x2 - x) * 0.5, H * 0.7, z + (z2 - z) * 0.5], 0.014, darker(wood, 0.2));
  });
  // Ladder at the front, hoist at the back corner.
  s.group({ x: half * 0.35, z: half + 0.1, rx: -0.16 }, () => { s.post(0.013, 0.013, H * 0.9, 4, wood, { x: -0.09 }).post(0.013, 0.013, H * 0.9, 4, wood, { x: 0.09 }); for (let i = 0; i < H * 6; i++) s.box(0.18, 0.016, 0.016, wood, { y: 0.1 + i * 0.14 }); });
  s.post(0.035, 0.045, H + 0.6, 6, darker(wood, 0.2), { x: -half, z: -half }).bar([-half, H + 0.5, -half], [-half * 0.1, H + 0.62, -half * 0.1], 0.026, darker(wood, 0.2)).bar([-half * 0.15, H + 0.6, -half * 0.15], [-half * 0.15, H * 0.62, -half * 0.15], 0.008, rope, {}, 4).block(0.2, 0.14, 0.2, 0xa8a090, { x: -half * 0.15, y: H * 0.5, z: -half * 0.15, grain: 0.1 });
  logs(pile, -half * 0.55, half + 0.22, HALF, 4, 0.6);
  for (let i = 0; i < 9; i++) pile.block(0.16, 0.09, 0.11, 0xaaa393, { x: half * 0.72 + (i % 3) * 0.12 - 0.1, y: Math.floor(i / 6) * 0.09, z: half + 0.16 + (Math.floor(i / 3) % 2) * 0.13, ry: (i % 2) * 0.1, grain: 0.1 });
  const out = { pegs: pegs.build(), scaffold: s.build(), pile: pile.build() };
  sites.set(key, out);
  return out;
}

const rubble = new Map<number, THREE.BufferGeometry>();
/** What is left after a building has come down. Built once and shared. */
export function rubbleModel(size: number): THREE.BufferGeometry {
  const had = rubble.get(size);
  if (had) return had;
  const s = new Shape(size * 7), half = size / 2;
  s.disc(half * 0.95, 0x4a3b2e, { y: 0.02, grain: 0.1 }, 12);
  for (let i = 0; i < size * 16; i++) {
    const a = s.rnd() * 6.283, r = Math.sqrt(s.rnd()) * half * 0.85, k = 0.08 + s.rnd() * 0.16;
    if (i % 3) s.box(k * 1.4, k, k, i % 2 ? 0x8d877b : 0x6e685f, { x: Math.cos(a) * r, y: k * 0.3 + (half - r) * 0.12, z: Math.sin(a) * r, rx: s.rnd() * 2, ry: s.rnd() * 3, grain: 0.16 });
    else s.box(0.05, 0.05, 0.4 + s.rnd() * 0.5, 0x33271e, { x: Math.cos(a) * r, y: 0.1 + (half - r) * 0.12, z: Math.sin(a) * r, rx: (s.rnd() - 0.5) * 0.9, ry: s.rnd() * 3, grain: 0.1 });
  }
  const out = s.build();
  rubble.set(size, out);
  return out;
}
