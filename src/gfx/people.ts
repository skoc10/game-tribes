import type * as THREE from 'three';
import type { RaceId } from '../sim/types';
import { SKIN, Shape, TEAM, darker, lighter } from './shape';

/** Colours and habits of dress. `team` cloth is always worn on the chest, so sides read at a glance. */
interface Dress { cloth: number; leather: number; metal: number; hair: number; trim: number }
const DRESS: Record<RaceId, Dress> = {
  sancak: { cloth: 0xd9cba6, leather: 0x8a5c38, metal: 0xc3c9cf, hair: 0x6b4427, trim: 0xe0b84a },
  kul: { cloth: 0xc79a5c, leather: 0x7a4a2e, metal: 0xb59a72, hair: 0x2f2320, trim: 0xe8dcc0 },
  yaprak: { cloth: 0x6f9a5a, leather: 0x6a5434, metal: 0xa9c29a, hair: 0xb9823f, trim: 0xbfe89a },
  tasocak: { cloth: 0x8a8d94, leather: 0x64503d, metal: 0x9aa3ad, hair: 0xb5562c, trim: 0xf0a63c },
};

/** Where each limb hangs, measured up from the ground. Every figure shares these joints. */
export const JOINT = { hip: 0.25, hipX: 0.055, shoulder: 0.245, shoulderX: 0.125, neck: 0.285, hand: -0.2 };
export type PartName = 'torso' | 'head' | 'arm' | 'leg' | 'main' | 'off' | 'hbody' | 'hhead' | 'hleg' | 'tail';
/** Pieces of one kind of figure, each modelled around its own joint. */
export type Figure = Partial<Record<PartName, THREE.BufferGeometry>>;

const H = Math.PI / 2;

function torso(race: RaceId, cls: string): THREE.BufferGeometry {
  const s = new Shape(cls.length * 13 + race.length), d = DRESS[race];
  const hero = cls === 'hero', plated = hero || cls === 'infantry' || cls === 'cavalry', stout = race === 'tasocak' ? 1.14 : race === 'yaprak' ? 0.92 : 1;
  // Hips and belt, then a chest that widens towards the shoulders.
  s.post(0.098 * stout, 0.105 * stout, 0.07, 8, plated ? d.leather : d.cloth, { y: -0.02, sz: 0.78 });
  s.post(0.132 * stout, 0.098 * stout, 0.2, 8, 0xf4f4f4, { y: 0.045, sz: 0.74, tint: TEAM, ao: 0.15 });
  s.post(0.106 * stout, 0.106 * stout, 0.032, 8, darker(d.leather, 0.2), { y: 0.035, sz: 0.8 }).box(0.045, 0.036, 0.02, d.trim, { y: 0.05, z: 0.085 * stout });
  // Skirt of the tunic.
  s.post(0.1 * stout, 0.135 * stout, 0.1, 8, 0xd8d8d8, { y: -0.075, sz: 0.8, tint: TEAM, ao: 0.2 });
  s.post(0.05, 0.062, 0.045, 7, 0xffffff, { y: 0.245, tint: SKIN });
  if (cls === 'villager') {
    s.box(0.13, 0.19, 0.02, lighter(d.cloth, 0.3), { y: 0.06, z: 0.088 * stout, rx: -0.06 }).box(0.2, 0.024, 0.16, d.leather, { y: 0.2, rz: 0.1 });
    if (race === 'kul') s.torus(0.1, 0.032, 0xe9dcc0, { y: 0.245, rx: H }, 6.283, 9);
    s.box(0.07, 0.08, 0.045, d.leather, { x: 0.105 * stout, y: 0.02, z: -0.02 });
  }
  if (plated) {
    s.post(0.137 * stout, 0.12 * stout, 0.115, 8, d.metal, { y: 0.125, sz: 0.77, grain: 0.1 });
    s.box(0.075, 0.12, 0.02, 0xffffff, { y: 0.17, z: 0.1 * stout, tint: TEAM });
    for (const e of [-1, 1]) s.ball(0.062, race === 'kul' ? d.leather : d.metal, { x: e * 0.135 * stout, y: 0.245, sy: 0.75, grain: 0.1 });
    if (race === 'kul') for (let i = 0; i < 5; i++) s.box(0.05, 0.05, 0.03, 0xd8c39a, { x: -0.1 + i * 0.05, y: 0.255, z: 0.05, rz: i });
    if (race === 'tasocak') s.box(0.2, 0.03, 0.17, d.trim, { y: 0.125 });
  }
  if (cls === 'archer') {
    s.bar([-0.11, 0.24, 0.07], [0.1, 0.05, 0.075], 0.013, d.leather);
    s.group({ x: 0.06, y: 0.14, z: -0.105, rz: -0.35 }, () => { s.post(0.04, 0.034, 0.21, 7, d.leather, { y: -0.08 }); for (let i = 0; i < 5; i++) s.bar([(i - 2) * 0.012, 0.1, (i % 2) * 0.014], [(i - 2) * 0.016, 0.2, (i % 2) * 0.018], 0.004, 0xc9a56b).box(0.02, 0.035, 0.004, i % 2 ? 0xffffff : 0xe0564a, { x: (i - 2) * 0.016, y: 0.205, z: (i % 2) * 0.018 }); });
    if (race === 'yaprak') s.post(0.09, 0.17, 0.17, 8, 0x3f7a45, { y: 0.09, z: -0.03, sz: 0.85, grain: 0.1 });
  }
  if (cls === 'scout') s.cloth(0.2, 0.28, 0xffffff, { x: 0.1, y: 0.25, z: -0.09, ry: Math.PI, rx: 0.25, tint: TEAM, sway: -0.7 }, 3, 3);
  if (hero) {
    // The cape hangs from both shoulders and stirs in the wind.
    s.box(0.24, 0.05, 0.06, race === 'kul' ? 0xcdb692 : 0xf3e9d2, { y: 0.262, z: -0.05, grain: 0.1 });
    for (let i = 0; i < 4; i++) s.box(0.062 + i * 0.002, 0.4, 0.016, 0xffffff, { x: -0.093 + i * 0.062, y: 0.055, z: -0.12 - (i % 2) * 0.01, rx: 0.16, tint: TEAM, sway: -0.35 });
    s.box(0.26, 0.026, 0.02, d.trim, { y: -0.14, z: -0.155, rx: 0.16, sway: -0.35 });
    s.ball(0.022, 0x9ff0e0, { y: 0.21, z: 0.115 * stout, glow: 0.8 }, 0);
  }
  return s.build();
}

function head(race: RaceId, cls: string): THREE.BufferGeometry {
  const s = new Shape(cls.length * 7 + race.length * 3), d = DRESS[race], hero = cls === 'hero', helmed = cls === 'infantry' || cls === 'cavalry';
  s.orb(0.088, 0xffffff, { y: 0.085, sy: 1.08, sz: 0.98, tint: SKIN }).orb(0.017, 0xf2d8c8, { y: 0.075, z: 0.088, tint: SKIN });
  for (const e of [-1, 1]) {
    s.orb(0.0145, 0x241b16, { x: e * 0.033, y: 0.095, z: 0.077, sy: 1.35 }).orb(0.005, 0xffffff, { x: e * 0.033 + 0.004, y: 0.102, z: 0.09 });
    s.box(0.028, 0.008, 0.01, darker(d.hair, 0.2), { x: e * 0.034, y: 0.124, z: 0.082, rz: -e * 0.12 });
    if (race === 'yaprak') s.cone(0.018, 0.075, 5, 0xffffff, { x: e * 0.083, y: 0.09, rz: -e * 1.05, tint: SKIN }); else s.orb(0.018, 0xffffff, { x: e * 0.086, y: 0.085, tint: SKIN });
  }
  s.box(0.03, 0.006, 0.008, 0x9a5a4a, { y: 0.043, z: 0.083 });
  // Taşocaklılar are bearded to a man, and proud of it.
  if (race === 'tasocak') { s.ball(0.066, d.hair, { y: 0.02, z: 0.052, sy: 1.15, sz: 0.65, grain: 0.12 }).cone(0.03, 0.09, 5, d.hair, { y: 0, z: 0.065, rx: Math.PI - 0.1 }); s.torus(0.012, 0.005, d.trim, { y: -0.045, z: 0.068, rx: H }, 6.283, 6); }
  else if (hero || (race === 'kul' && cls !== 'villager')) s.box(0.055, 0.014, 0.014, d.hair, { y: 0.054, z: 0.086 }).box(0.022, 0.035, 0.014, d.hair, { y: 0.02, z: 0.08 });
  if (!helmed && !hero && cls !== 'archer') s.orb(0.093, d.hair, { y: 0.104, z: -0.014, sy: 0.95, sz: 0.96, round: false, grain: 0.1 });

  if (hero) {
    if (race === 'kul') { s.ball(0.1, 0x8a7a6a, { y: 0.13, z: -0.012, sy: 0.8, grain: 0.12 }).ball(0.045, 0x8a7a6a, { y: 0.17, z: 0.075, sz: 1.5, sy: 0.75 }, 0); for (const e of [-1, 1]) s.cone(0.026, 0.07, 4, 0x6d5f51, { x: e * 0.055, y: 0.19 }); s.box(0.2, 0.2, 0.03, 0x7d6d5d, { y: 0.03, z: -0.09, rx: 0.2, sway: -0.2 }); }
    else if (race === 'yaprak') { s.torus(0.09, 0.013, 0xe6d27a, { y: 0.135, rx: H, glow: 0.12 }, 6.283, 12); for (const e of [-1, 1]) { s.bar([e * 0.06, 0.15, 0], [e * 0.13, 0.27, -0.02], 0.009, 0xd9c17a).bar([e * 0.1, 0.215, -0.01], [e * 0.17, 0.25, 0.02], 0.007, 0xd9c17a); } s.orb(0.093, d.hair, { y: 0.1, z: -0.02, sz: 0.98, round: false }).box(0.15, 0.17, 0.03, d.hair, { y: 0, z: -0.085 }); }
    else { s.ball(0.1, race === 'tasocak' ? 0xb9a06a : 0xe3e7ea, { y: 0.125, sy: 0.88, grain: 0.08 }).torus(0.094, 0.013, 0xf0c04a, { y: 0.128, rx: H, glow: 0.1 }, 6.283, 12); for (let i = 0; i < 7; i++) s.cone(0.014, 0.05, 4, 0xf0c04a, { x: Math.sin(i * 0.9) * 0.092, z: Math.cos(i * 0.9) * 0.092, y: 0.135, glow: 0.1 }); if (race === 'sancak') s.box(0.02, 0.12, 0.13, 0xffffff, { y: 0.235, z: -0.03, tint: TEAM, sway: -0.15 }); }
    return s.build();
  }
  if (helmed) {
    if (race === 'kul') { s.ball(0.099, d.leather, { y: 0.128, sy: 0.85, grain: 0.1 }).torus(0.094, 0.024, 0xd9c6a0, { y: 0.115, rx: H, grain: 0.14 }, 6.283, 10).cone(0.03, 0.09, 6, d.metal, { y: 0.2 }).box(0.014, 0.075, 0.075, 0xffffff, { y: 0.28, z: -0.035, tint: TEAM, sway: -0.3 }); }
    else if (race === 'yaprak') { s.ball(0.1, 0x7fa06a, { y: 0.122, sy: 0.85 }); for (let i = 0; i < 5; i++) s.ball(0.045, i % 2 ? 0x5c8a4c : 0x79a85e, { x: Math.sin(i - 2) * 0.06, y: 0.18, z: -Math.cos(i - 2) * 0.05, sx: 0.4, sz: 1.5, sy: 0.35, ry: i - 2, rx: 0.4 }); s.box(0.018, 0.07, 0.02, d.trim, { y: 0.15, z: 0.09, tint: TEAM }); }
    else if (race === 'tasocak') { s.post(0.085, 0.102, 0.1, 8, d.metal, { y: 0.1, grain: 0.08 }).post(0.045, 0.085, 0.035, 8, darker(d.metal), { y: 0.2 }).box(0.024, 0.09, 0.022, d.trim, { y: 0.1, z: 0.093 }).torus(0.1, 0.012, d.trim, { y: 0.106, rx: H }, 6.283, 8); for (const e of [-1, 1]) s.box(0.02, 0.08, 0.055, d.metal, { x: e * 0.092, y: 0.06, z: 0.018 }); }
    else { s.ball(0.1, d.metal, { y: 0.125, sy: 0.92, grain: 0.08 }).torus(0.099, 0.012, lighter(d.metal, 0.3), { y: 0.115, rx: H }, 6.283, 10).box(0.018, 0.075, 0.016, d.metal, { y: 0.088, z: 0.099 }).box(0.022, 0.05, cls === 'cavalry' ? 0.17 : 0.13, 0xffffff, { y: 0.222, z: -0.01, tint: TEAM }); }
  } else if (cls === 'archer') {
    if (race === 'tasocak') s.ball(0.098, d.leather, { y: 0.125, sy: 0.8 }).torus(0.095, 0.016, d.cloth, { y: 0.112, rx: H }, 6.283, 9);
    else { s.orb(0.09, d.hair, { y: 0.1, z: -0.016, round: false }).ball(0.105, race === 'yaprak' ? 0x3f7a45 : race === 'kul' ? 0xb0733e : 0x5f7f4c, { y: 0.115, z: -0.022, sz: 1.06, grain: 0.06 }).cone(0.055, 0.14, 6, race === 'yaprak' ? 0x3f7a45 : race === 'kul' ? 0xb0733e : 0x5f7f4c, { y: 0.15, z: -0.07, rx: -0.95 }); s.orb(0.076, 0xffffff, { y: 0.082, z: 0.026, tint: SKIN }).bar([0.08, 0.14, -0.02], [0.13, 0.27, -0.09], 0.007, 0xffffff, { tint: TEAM }); }
  } else if (cls === 'scout') s.torus(0.093, 0.017, 0xffffff, { y: 0.135, rx: H, tint: TEAM }, 6.283, 10).cloth(0.13, 0.05, 0xffffff, { x: 0, y: 0.155, z: -0.09, ry: H, tint: TEAM, sway: -0.6 }, 3, 1);
  else if (race === 'sancak') s.cone(0.142, 0.085, 10, 0xdcbf72, { y: 0.14, grain: 0.1 }).torus(0.09, 0.012, 0xffffff, { y: 0.15, rx: H, tint: TEAM }, 6.283, 10);
  else if (race === 'kul') s.post(0.085, 0.1, 0.06, 9, 0xd6bd8c, { y: 0.13, grain: 0.12 }).cone(0.085, 0.06, 8, 0xffffff, { y: 0.185, tint: TEAM });
  else if (race === 'yaprak') for (let i = 0; i < 6; i++) s.ball(0.05, i % 2 ? 0x6fae58 : 0x58944a, { x: Math.sin(i * 1.05) * 0.075, y: 0.158, z: Math.cos(i * 1.05) * 0.075, ry: i * 1.05, rx: 0.5, sx: 0.55, sy: 0.22, sz: 1.3 });
  else s.ball(0.096, 0xc98d3a, { y: 0.128, sy: 0.72 }).torus(0.094, 0.011, 0xffffff, { y: 0.118, rx: H, tint: TEAM }, 6.283, 9).ball(0.02, 0xffe7a0, { y: 0.145, z: 0.094, glow: 0.8 }, 0);
  return s.build();
}

function arm(race: RaceId, cls: string): THREE.BufferGeometry {
  const s = new Shape(5), d = DRESS[race], armored = cls === 'infantry' || cls === 'cavalry' || cls === 'hero';
  s.post(0.034, 0.04, 0.1, 6, 0xffffff, { y: -0.1, tint: TEAM }).post(0.03, 0.026, 0.09, 6, armored ? d.metal : 0xffffff, { y: -0.185, tint: armored ? 0 : SKIN });
  if (!armored) s.torus(0.034, 0.008, d.cloth, { y: -0.1, rx: H }, 6.283, 7);
  return s.orb(0.031, armored ? d.leather : 0xffffff, { y: -0.2, tint: armored ? 0 : SKIN }).build();
}

function leg(race: RaceId, cls: string): THREE.BufferGeometry {
  const s = new Shape(6), d = DRESS[race], armored = cls === 'infantry' || cls === 'hero';
  s.post(0.042, 0.036, 0.14, 6, darker(d.cloth, 0.25), { y: -0.14 }).post(0.041, 0.034, 0.1, 6, armored ? d.metal : d.leather, { y: -0.235 });
  return s.block(0.064, 0.042, 0.105, darker(d.leather, 0.3), { y: -0.25, z: 0.016 }).build();
}

/** What a hand holds, gripped at the origin and pointing up. */
export type Tool = 'axe' | 'pick' | 'hammer' | 'scythe' | 'basket' | 'none';
export function toolModel(t: Tool): THREE.BufferGeometry {
  const s = new Shape(t.length), wood = 0xa87b4c, steel = 0xd2d8dc;
  if (t === 'basket') {
    s.post(0.075, 0.055, 0.075, 8, 0xc2934f, { y: -0.12, grain: 0.14 }).torus(0.076, 0.009, 0x9a6f37, { y: -0.045, rx: H }, 6.283, 9).torus(0.074, 0.007, 0x9a6f37, { y: -0.045 }, Math.PI, 8);
    for (let i = 0; i < 7; i++) s.ball(0.02, 0xd23750, { x: Math.sin(i * 1.7) * 0.042, z: Math.cos(i * 1.7) * 0.042, y: -0.04 }, 0);
    return s.build();
  }
  const len = t === 'scythe' ? 0.52 : t === 'hammer' ? 0.24 : 0.36;
  if (t !== 'none') s.post(0.011, 0.013, len, 5, wood, { y: -0.08 });
  const top = len - 0.08;
  if (t === 'axe') s.box(0.024, 0.075, 0.075, steel, { y: top - 0.045, z: 0.05 }).box(0.01, 0.1, 0.03, lighter(steel, 0.5), { y: top - 0.045, z: 0.096 }).box(0.03, 0.05, 0.04, darker(steel, 0.35), { y: top - 0.045, z: -0.005 });
  if (t === 'pick') s.torus(0.15, 0.015, steel, { y: top - 0.155, ry: H, rz: 0.62 }, 1.9, 8);
  if (t === 'hammer') s.box(0.055, 0.055, 0.12, darker(steel, 0.25), { y: top - 0.025 }).box(0.06, 0.06, 0.02, steel, { y: top - 0.025, z: 0.06 });
  if (t === 'scythe') s.torus(0.2, 0.013, steel, { y: top - 0.19, z: 0.02, ry: H, rz: 0.75 }, 1.15, 8).box(0.07, 0.014, 0.014, wood, { y: 0.12, x: 0.03 });
  return s.build();
}

/** What a villager carries home on the shoulder once the hands are full. */
export type Load = 'wood' | 'crystal' | 'food';
export function loadModel(l: Load): THREE.BufferGeometry {
  const s = new Shape(l.length + 3);
  if (l === 'wood') for (const [x, y] of [[-0.035, 0], [0.035, 0], [0, 0.055]]) s.cyl(0.032, 0.032, 0.36, 7, 0x8a623c, { x, y, rx: H, grain: 0.1 }).cyl(0.024, 0.024, 0.364, 7, 0xe0bb83, { x, y, rx: H });
  else if (l === 'crystal') for (let i = 0; i < 3; i++) s.post(0.02, 0.028, 0.11, 6, 0x6fd3f4, { x: (i - 1) * 0.045, rz: (1 - i) * 0.4, glow: 0.6 }).cone(0.02, 0.045, 6, 0xbdf0ff, { x: (i - 1) * 0.045 - (1 - i) * 0.043, y: 0.103, rz: (1 - i) * 0.4, glow: 0.7 });
  else s.ball(0.085, 0xd6bd8c, { sy: 1.05, grain: 0.1 }).cone(0.034, 0.06, 5, 0xc0a269, { y: 0.075 });
  return s.build();
}

function weapon(race: RaceId, cls: string): { main?: THREE.BufferGeometry; off?: THREE.BufferGeometry } {
  const m = new Shape(3), o = new Shape(4), d = DRESS[race], wood = 0xa1754a, steel = 0xdfe5e9;
  const spear = (len: number, w = 0.03) => { m.post(0.011, 0.012, len, 5, wood, { y: -len * 0.38 }).cone(w, 0.115, 4, steel, { y: len * 0.62 }).post(0.018, 0.014, 0.03, 5, d.trim, { y: len * 0.6 }); };
  const blade = (len: number, w: number, curve = 0) => { m.post(0.014, 0.014, 0.085, 6, d.leather, { y: -0.045 }).box(0.022, 0.02, 0.1, d.trim, { y: 0.046 }).orb(0.018, d.trim, { y: -0.055 }); for (let i = 0; i < 5; i++) { const t = i / 5; m.box(0.012, len / 5 + 0.012, w * (1 - t * 0.35), steel, { y: 0.055 + len * (t + 0.1), z: curve * t * t, rx: curve * t * 1.4, grain: 0.03 }); } m.cone(w * 0.36, 0.05, 4, steel, { y: 0.055 + len, z: curve, sx: 0.4, rx: curve * 1.4 }); };
  if (cls === 'archer') {
    // The bow: held in the off hand, its string towards the archer.
    const R = race === 'kul' ? 0.17 : race === 'yaprak' ? 0.24 : 0.2;
    o.torus(R, 0.012, race === 'yaprak' ? 0xb58a4f : 0x9a6638, { z: -R * 0.55, ry: -H, rz: -1.12 }, 2.24, 10).post(0.017, 0.017, 0.07, 6, d.leather, { y: -0.035, z: R * 0.44 });
    o.bar([0, R * 0.9, -R * 0.12], [0, -R * 0.9, -R * 0.12], 0.003, 0xf6f1e2, {}, 3);
    if (race === 'kul') for (const e of [-1, 1]) o.bar([0, e * R * 0.9, -R * 0.12], [0, e * R * 1.08, R * 0.12], 0.011, 0xe6dabb);
    return { off: o.build() };
  }
  if (cls === 'scout') { m.post(0.01, 0.012, 0.72, 5, wood, { y: -0.2 }).cloth(0.24, 0.13, 0xffffff, { x: 0, y: 0.5, ry: -H, tint: TEAM, sway: -1 }, 4, 2); return { main: m.build() }; }
  if (cls === 'infantry') {
    if (race === 'kul') { m.post(0.013, 0.014, 0.36, 5, wood, { y: -0.12 }).box(0.018, 0.12, 0.085, steel, { y: 0.17, z: 0.06 }).box(0.01, 0.15, 0.025, lighter(steel, 0.5), { y: 0.17, z: 0.112 }); }
    else if (race === 'tasocak') { m.post(0.016, 0.017, 0.36, 6, wood, { y: -0.12 }).box(0.085, 0.085, 0.17, 0xaab2ba, { y: 0.2, grain: 0.08 }).box(0.095, 0.095, 0.03, d.trim, { y: 0.2 }); }
    else spear(race === 'yaprak' ? 0.86 : 0.78);
    if (race === 'tasocak') { o.box(0.21, 0.31, 0.024, 0xffffff, { tint: TEAM }).box(0.235, 0.028, 0.032, d.metal, { y: 0.145 }).box(0.235, 0.028, 0.032, d.metal, { y: -0.145 }).box(0.028, 0.31, 0.032, d.metal, { x: 0.105 }).box(0.028, 0.31, 0.032, d.metal, { x: -0.105 }).box(0.085, 0.085, 0.03, d.trim, { z: 0.008, rz: 0.785 }); }
    else if (race === 'yaprak') { o.ball(0.15, 0xffffff, { sx: 0.72, sy: 1.15, sz: 0.14, tint: TEAM }).box(0.012, 0.3, 0.03, d.trim, { z: 0.012 }); for (const e of [-1, 1]) for (let i = 0; i < 3; i++) o.box(0.07, 0.009, 0.03, d.trim, { x: e * 0.035, y: -0.06 + i * 0.06, z: 0.012, rz: e * 0.6 }); }
    else { o.cyl(0.145, 0.145, 0.024, 14, 0xffffff, { rx: H, tint: TEAM }).torus(0.145, 0.014, race === 'kul' ? d.leather : d.metal, {}, 6.283, 14).orb(0.036, d.metal, { z: 0.014 }).torus(0.086, 0.008, 0xf5eacb, { z: 0.014 }, 6.283, 12); if (race === 'kul') for (let i = 0; i < 6; i++) o.orb(0.012, d.trim, { x: Math.cos(i * 1.047) * 0.112, y: Math.sin(i * 1.047) * 0.112, z: 0.015 }); }
    return { main: m.build(), off: o.build() };
  }
  if (cls === 'cavalry') {
    if (race === 'kul') blade(0.36, 0.036, 0.1); else spear(1.02, 0.034);
    if (race !== 'kul') m.cloth(0.16, 0.08, 0xffffff, { y: 0.6, ry: -H, tint: TEAM, sway: -1 }, 3, 1);
    o.cyl(0.1, 0.1, 0.02, 12, 0xffffff, { rx: H, tint: TEAM }).torus(0.1, 0.011, d.metal, {}, 6.283, 12).orb(0.026, d.metal, { z: 0.012 });
    return { main: m.build(), off: o.build() };
  }
  if (cls === 'hero') {
    if (race === 'tasocak') { m.post(0.018, 0.02, 0.56, 6, wood, { y: -0.2 }).box(0.12, 0.13, 0.25, 0xc2cad1, { y: 0.32, grain: 0.06 }).box(0.13, 0.14, 0.04, d.trim, { y: 0.32, z: 0.07 }).box(0.13, 0.14, 0.04, d.trim, { y: 0.32, z: -0.07 }).box(0.02, 0.06, 0.12, 0xffb14d, { x: 0.058, y: 0.32, glow: 0.9 }); }
    else if (race === 'yaprak') { spear(0.98, 0.042); m.ball(0.035, 0x9ff0c0, { y: 0.52, glow: 1 }, 0); }
    else blade(race === 'kul' ? 0.46 : 0.5, 0.052, race === 'kul' ? 0.13 : 0);
    if (race === 'sancak' || race === 'tasocak') o.cyl(0.13, 0.13, 0.026, 14, 0xffffff, { rx: H, tint: TEAM }).torus(0.13, 0.014, d.trim, {}, 6.283, 14).orb(0.034, d.trim, { z: 0.014 });
    return { main: m.build(), off: race === 'sancak' || race === 'tasocak' ? o.build() : undefined };
  }
  return {};
}

export const HORSE = { hip: 0.36, seat: 0.5, neckY: 0.46, neckZ: 0.21, legX: 0.075, legZ: 0.19 };
function horse(race: RaceId, war: boolean): Figure {
  const coat = { sancak: 0xa8683a, kul: 0x8a6a4a, yaprak: 0xe6dcc8, tasocak: 0x5f544c }[race], mane = { sancak: 0x3d2516, kul: 0x2a201a, yaprak: 0xb9a57c, tasocak: 0xd8cbb0 }[race], k = race === 'tasocak' ? 1.12 : race === 'kul' ? 0.94 : 1;
  const b = new Shape(11), h = new Shape(12), l = new Shape(13), t = new Shape(14);
  b.orb(0.135, coat, { y: 0.4, z: 0.12, sz: 1.15, sx: k }).orb(0.13, coat, { y: 0.4, z: -0.1, sz: 1.3, sx: k }).orb(0.122, coat, { y: 0.39, z: 0.01, sz: 1.5, sx: k });
  b.box(0.2 * k, 0.028, 0.2, darker(coat, 0.6), { y: 0.525, z: -0.02 }).ball(0.075, 0x7a4a2a, { y: 0.545, z: -0.09, sy: 0.5, sz: 0.6 }).box(0.3 * k, 0.17, 0.24, 0xffffff, { y: 0.43, z: -0.03, tint: TEAM });
  b.box(0.31 * k, 0.022, 0.245, 0xf0dfae, { y: 0.35, z: -0.03 });
  if (war && race !== 'kul') { b.ball(0.142, race === 'yaprak' ? 0x8fae78 : 0xb8c0c7, { y: 0.41, z: 0.15, sz: 0.95, sx: k * 1.02, grain: 0.08 }); }
  h.bar([0, 0, 0], [0, 0.2, 0.13], 0.066 * k, coat, { grain: 0 }, 8).orb(0.062, coat, { y: 0.22, z: 0.18, sz: 1.35 }).orb(0.044, darker(coat, 0.15), { y: 0.185, z: 0.265, sz: 1.2 });
  for (const e of [-1, 1]) h.cone(0.018, 0.06, 4, coat, { x: e * 0.032, y: 0.265, z: 0.13 }).orb(0.011, 0x17110d, { x: e * 0.05, y: 0.235, z: 0.21 });
  for (let i = 0; i < 6; i++) h.box(0.024, 0.075, 0.055, mane, { y: 0.05 + i * 0.04, z: -0.045 + i * 0.026, rx: 0.55, sway: -0.1 });
  h.torus(0.05, 0.006, 0x4a2f1c, { y: 0.195, z: 0.24, rx: 0.4 }, 6.283, 8);
  if (war && race === 'sancak') h.box(0.055, 0.02, 0.13, 0xc7ced4, { y: 0.268, z: 0.21, rx: 0.42 });
  l.post(0.046 * k, 0.03 * k, 0.18, 6, coat, { y: -0.18 }).post(0.026 * k, 0.022 * k, 0.16, 6, darker(coat, 0.2), { y: -0.32 }).post(0.026, 0.034, 0.045, 6, 0x2a211b, { y: -0.36 });
  t.bar([0, 0, 0], [0, -0.1, -0.08], 0.03, mane, { grain: 0 }).bar([0, -0.09, -0.075], [0, -0.26, -0.1], 0.022, mane, { grain: 0 });
  return { hbody: b.build(), hhead: h.build(), hleg: l.build(), tail: t.build() };
}

/** A hunched wolf-like creature of the valley: the neutral camps' guardians. */
function beast(): Figure {
  const b = new Shape(21), h = new Shape(22), l = new Shape(23), t = new Shape(24), fur = 0x6f6478, dark = 0x4d4458;
  b.ball(0.17, fur, { y: 0.33, z: 0.1, sz: 1.1, grain: 0.1 }).ball(0.135, fur, { y: 0.29, z: -0.13, sz: 1.3, grain: 0.1 });
  for (let i = 0; i < 7; i++) b.cone(0.035, 0.12, 4, i % 2 ? 0x8f7fa6 : dark, { y: 0.42 - i * 0.016, z: 0.2 - i * 0.075, rx: -0.55 });
  h.ball(0.105, fur, { y: 0.03, z: 0.07, grain: 0.1 }).ball(0.06, dark, { y: -0.005, z: 0.17, sz: 1.35 }).box(0.075, 0.018, 0.1, 0x3a3142, { y: -0.052, z: 0.165, rx: 0.2 });
  for (const e of [-1, 1]) { h.cone(0.035, 0.11, 4, dark, { x: e * 0.062, y: 0.1, z: 0.03, rz: -e * 0.25 }).orb(0.017, 0xffb347, { x: e * 0.045, y: 0.05, z: 0.158, glow: 1.2 }).cone(0.011, 0.04, 4, 0xf3ecd8, { x: e * 0.028, y: -0.03, z: 0.215, rx: Math.PI }); }
  l.post(0.05, 0.034, 0.15, 6, fur, { y: -0.14 }).post(0.032, 0.04, 0.13, 6, dark, { y: -0.27 }).block(0.07, 0.03, 0.1, dark, { y: -0.275, z: 0.02 });
  t.bar([0, 0, 0], [0, 0.06, -0.16], 0.04, fur).bar([0, 0.055, -0.15], [0, 0.16, -0.24], 0.028, dark);
  return { hbody: b.build(), hhead: h.build(), hleg: l.build(), tail: t.build() };
}
export const BEAST = { hip: 0.28, neckY: 0.36, neckZ: 0.22, legX: 0.09, legZ: 0.17 };

const figures = new Map<string, Figure>();
/** All pieces of one people's villager, soldier, rider or hero. Built once and shared by every unit of the kind. */
export function figure(race: RaceId, cls: string): Figure {
  const key = cls === 'beast' ? 'beast' : `${race}:${cls}`;
  let f = figures.get(key);
  if (!f) {
    if (cls === 'beast') f = beast();
    else {
      const w = weapon(race, cls);
      f = { torso: torso(race, cls), head: head(race, cls), arm: arm(race, cls), leg: leg(race, cls), main: w.main, off: w.off };
      if (cls === 'cavalry' || cls === 'scout') Object.assign(f, horse(race, cls === 'cavalry'));
    }
    figures.set(key, f);
  }
  return f;
}

export const SKINS = [0xf2c9a0, 0xe3b083, 0xc98f62, 0xa9714a, 0xf6d5b4, 0x8a5a3c];
