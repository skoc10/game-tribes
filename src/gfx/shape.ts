import * as THREE from 'three';
import { stream } from './noise';

/** What a face is coloured by: its own paint, the owner's colour, or the person's skin. */
export const PAINT = 0, TEAM = 1, SKIN = 2;

export interface Put {
  x?: number; y?: number; z?: number;
  rx?: number; ry?: number; rz?: number;
  sx?: number; sy?: number; sz?: number;
  /** PAINT, TEAM or SKIN. With TEAM the given colour acts as a shade (white keeps the pure team colour). */
  tint?: number;
  /** Above 0: bends in the wind like a tree. Below 0: flutters like cloth. */
  sway?: number;
  /** Shines by itself (windows, lanterns, crystals). */
  glow?: number;
  /** How much darker the lowest part is, faking the shade where things meet the ground. */
  ao?: number;
  /** Random brightness per face, so large surfaces do not look like plastic. */
  grain?: number;
  /** Keep rounded shading instead of flat facets. */
  round?: boolean;
  /** Light every face as if it lay flat, so grass takes the colour of the ground it grows from. */
  flat?: boolean;
}

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3();
const N3 = new THREE.Matrix3(), V = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
const COL = new THREE.Color();

const cache = new Map<string, THREE.BufferGeometry>();
function base(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = cache.get(key);
  if (!g) {
    g = make();
    if (g.index) g = g.toNonIndexed();
    cache.set(key, g);
  }
  return g;
}

/**
 * Builds one merged mesh out of simple solids. Everything in the game world is modelled with this:
 * no files to load, and every detail can be varied by people, by age or by chance.
 */
export class Shape {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private fx: number[] = [];
  private stack: THREE.Matrix4[] = [new THREE.Matrix4()];
  readonly rnd: () => number;

  constructor(seed = 1) { this.rnd = stream(seed); }

  get triangles(): number { return this.pos.length / 9; }

  /** Runs `draw` with everything it adds moved, turned and scaled as given. */
  group(put: Put, draw: () => void): this {
    this.stack.push(new THREE.Matrix4().multiplyMatrices(this.stack[this.stack.length - 1], this.matrix(put)));
    draw();
    this.stack.pop();
    return this;
  }

  private matrix(p: Put): THREE.Matrix4 {
    E.set(p.rx ?? 0, p.ry ?? 0, p.rz ?? 0, 'YXZ');
    return M.compose(P.set(p.x ?? 0, p.y ?? 0, p.z ?? 0), Q.setFromEuler(E), S.set(p.sx ?? 1, p.sy ?? 1, p.sz ?? 1));
  }

  add(g: THREE.BufferGeometry, color: number, p: Put = {}): this {
    const m = new THREE.Matrix4().multiplyMatrices(this.stack[this.stack.length - 1], this.matrix(p));
    N3.getNormalMatrix(m);
    const src = g.getAttribute('position'), nrm = g.getAttribute('normal');
    const tint = p.tint ?? PAINT, sway = p.sway ?? 0, glow = p.glow ?? 0, ao = p.ao ?? 0, grain = p.grain ?? 0.05;
    let lo = Infinity, hi = -Infinity;
    const y: number[] = [];
    const start = this.pos.length;
    for (let i = 0; i < src.count; i++) {
      V.fromBufferAttribute(src, i).applyMatrix4(m);
      this.pos.push(V.x, V.y, V.z);
      y.push(V.y);
      if (V.y < lo) lo = V.y;
      if (V.y > hi) hi = V.y;
    }
    COL.setHex(color);
    const flip = m.determinant() < 0;
    for (let i = 0; i < src.count; i += 3) {
      const at = start + i * 3;
      if (flip) for (let k = 0; k < 3; k++) { const t = this.pos[at + 3 + k]; this.pos[at + 3 + k] = this.pos[at + 6 + k]; this.pos[at + 6 + k] = t; }
      const f = 1 + (this.rnd() - 0.5) * 2 * grain;
      A.fromArray(this.pos, at); B.fromArray(this.pos, at + 3); C.fromArray(this.pos, at + 6);
      B.sub(A); C.sub(A); B.cross(C).normalize();
      for (let k = 0; k < 3; k++) {
        const v = i + (flip && k ? 3 - k : k);
        if (p.flat) this.nor.push(0, 1, 0);
        else if (p.round) { V.fromBufferAttribute(nrm, v).applyMatrix3(N3).normalize(); this.nor.push(V.x, V.y, V.z); }
        else this.nor.push(B.x, B.y, B.z);
        const shade = ao && hi > lo ? 1 - ao * (1 - (y[v] - lo) / (hi - lo)) : 1;
        this.col.push(COL.r * f * shade, COL.g * f * shade, COL.b * f * shade);
        this.fx.push(tint, sway, glow);
      }
    }
    return this;
  }

  box(w: number, h: number, d: number, color: number, p: Put = {}): this {
    return this.add(base('box', () => new THREE.BoxGeometry(1, 1, 1)), color, { ...p, sx: w * (p.sx ?? 1), sy: h * (p.sy ?? 1), sz: d * (p.sz ?? 1) });
  }
  /** A box standing on y instead of centred on it. */
  block(w: number, h: number, d: number, color: number, p: Put = {}): this {
    return this.box(w, h, d, color, { ...p, y: (p.y ?? 0) + h / 2 });
  }
  cyl(top: number, bottom: number, h: number, seg: number, color: number, p: Put = {}): this {
    const r = Math.max(top, bottom, 1e-6);
    const k = Math.round((top / r) * 40), j = Math.round((bottom / r) * 40);
    return this.add(base(`cyl${k},${j},${seg}`, () => new THREE.CylinderGeometry(k / 40, j / 40, 1, seg)), color, { ...p, sx: r * (p.sx ?? 1), sy: h * (p.sy ?? 1), sz: r * (p.sz ?? 1) });
  }
  /** A cylinder standing on y. */
  post(top: number, bottom: number, h: number, seg: number, color: number, p: Put = {}): this {
    return this.cyl(top, bottom, h, seg, color, { ...p, y: (p.y ?? 0) + h / 2 });
  }
  cone(r: number, h: number, seg: number, color: number, p: Put = {}): this { return this.post(0, r, h, seg, color, p); }
  /** A faceted ball; detail 0 is chunky, 2 is nearly round. */
  ball(r: number, color: number, p: Put = {}, detail = 1): this {
    return this.add(base(`ico${detail}`, () => new THREE.IcosahedronGeometry(1, detail)), color, { ...p, sx: r * (p.sx ?? 1), sy: r * (p.sy ?? 1), sz: r * (p.sz ?? 1) });
  }
  /** A round ball with smooth shading. */
  orb(r: number, color: number, p: Put = {}): this {
    return this.add(base('sphere', () => new THREE.SphereGeometry(1, 10, 8)), color, { round: true, grain: 0, ...p, sx: r * (p.sx ?? 1), sy: r * (p.sy ?? 1), sz: r * (p.sz ?? 1) });
  }
  torus(r: number, tube: number, color: number, p: Put = {}, arc = Math.PI * 2, seg = 16): this {
    return this.add(base(`tor${(tube / r).toFixed(2)},${arc.toFixed(2)},${seg}`, () => new THREE.TorusGeometry(1, tube / r, 5, seg, arc)), color, { ...p, sx: r * (p.sx ?? 1), sy: r * (p.sy ?? 1), sz: r * (p.sz ?? 1) });
  }
  /** A flat disc facing up. */
  disc(r: number, color: number, p: Put = {}, seg = 16): this {
    return this.add(base(`disc${seg}`, () => new THREE.CircleGeometry(1, seg).rotateX(-Math.PI / 2)), color, { ...p, sx: r * (p.sx ?? 1), sz: r * (p.sz ?? 1) });
  }
  /** A wedge like a tent or a simple gable: ridge along x, base w × d on y = 0. */
  ridge(w: number, h: number, d: number, color: number, p: Put = {}): this {
    return this.add(base('ridge', () => {
      const g = new THREE.BufferGeometry(), a = [-0.5, 0, 0.5], b = [0.5, 0, 0.5], c = [0.5, 0, -0.5], e = [-0.5, 0, -0.5], l = [-0.5, 1, 0], r = [0.5, 1, 0];
      g.setAttribute('position', new THREE.Float32BufferAttribute([a, b, r, a, r, l, c, e, l, c, l, r, b, c, r, e, a, l, e, c, b, e, b, a].flat(), 3));
      g.computeVertexNormals();
      return g;
    }), color, { ...p, sx: w * (p.sx ?? 1), sy: h * (p.sy ?? 1), sz: d * (p.sz ?? 1) });
  }
  /** A straight round bar between two points. */
  bar(a: [number, number, number], b: [number, number, number], r: number, color: number, p: Put = {}, seg = 5): this {
    A.fromArray(a); B.fromArray(b);
    const len = A.distanceTo(B), dir = new THREE.Vector3().subVectors(B, A).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir), e = new THREE.Euler().setFromQuaternion(q, 'YXZ');
    return this.cyl(r, r, len, seg, color, { ...p, x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, z: (a[2] + b[2]) / 2, rx: e.x, ry: e.y, rz: e.z });
  }
  /** A thin sheet of cloth hanging from its top edge, split into strips so it can flutter. */
  cloth(w: number, h: number, color: number, p: Put = {}, cols = 4, rows = 3): this {
    const key = `cloth${cols},${rows}`;
    const g = base(key, () => {
      const front = new THREE.PlaneGeometry(1, 1, cols, rows).translate(0.5, -0.5, 0).toNonIndexed(), n = front.getAttribute('position').count;
      const back = front.clone(), bp = back.getAttribute('position');
      for (let i = 0; i < n; i += 3) { const x = bp.getX(i + 1), y = bp.getY(i + 1), z = bp.getZ(i + 1); bp.setXYZ(i + 1, bp.getX(i + 2), bp.getY(i + 2), bp.getZ(i + 2)); bp.setXYZ(i + 2, x, y, z); }
      const out = new THREE.BufferGeometry();
      out.setAttribute('position', new THREE.Float32BufferAttribute([...front.getAttribute('position').array, ...bp.array], 3));
      out.computeVertexNormals();
      return out;
    });
    const at = this.fx.length, n = g.getAttribute('position').count;
    this.add(g, color, { grain: 0.02, ...p, sx: w * (p.sx ?? 1), sy: h * (p.sy ?? 1), sway: p.sway ?? -1 });
    // The edge at the pole stays put; the free edge moves the most.
    const src = g.getAttribute('position');
    for (let i = 0; i < n; i++) this.fx[at + i * 3 + 1] *= src.getX(i);
    return this;
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aFx', new THREE.Float32BufferAttribute(this.fx, 3));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

/** Mixes two paints, both given as 0xrrggbb. */
export function mixHex(a: number, b: number, t: number): number {
  const ch = (s: number) => Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}
export const darker = (c: number, t = 0.25): number => mixHex(c, 0x1a130d, t);
export const lighter = (c: number, t = 0.25): number => mixHex(c, 0xfff6e2, t);
