import * as THREE from 'three';
import { Shape } from './shape';
import { matter, shared } from './matter';

export interface Mote {
  x: number; y: number; z: number; vx?: number; vy?: number; vz?: number;
  life: number; size: number; grow?: number; color: number; alpha?: number;
  gravity?: number; drag?: number;
  /** 0 = soft puff, 1 = hard chip, 2 = leaf. */
  shape?: number;
  /** 0 = matter lit by the day, 1 = pure light. */
  glow?: number;
  delay?: number;
}

const ROOM = 4096;

/** Smoke, dust, sparks, chips, leaves and light. Written once, then moved entirely by the graphics card. */
export class Sparks {
  readonly points: THREE.Points;
  private at = 0;
  private data = { position: 3, aVel: 3, aLife: 4, aLook: 4, aColor: 3 };
  private attr: Record<string, THREE.BufferAttribute> = {};
  private mat: THREE.ShaderMaterial;
  private dirty = false;
  private c = new THREE.Color();
  /** Fewer particles on slower machines. */
  density = 1;

  constructor() {
    const g = new THREE.BufferGeometry();
    for (const [k, n] of Object.entries(this.data)) { const a = new THREE.BufferAttribute(new Float32Array(ROOM * n), n); a.setUsage(THREE.DynamicDrawUsage); this.attr[k] = a; g.setAttribute(k, a); }
    this.attr.aLife.array.fill(-100);
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { uTime: shared.uTime, uDusk: shared.uDusk, uScale: { value: 800 } },
      vertexShader: /* glsl */`
        attribute vec3 aVel; attribute vec4 aLife; attribute vec4 aLook; attribute vec3 aColor;
        uniform float uTime; uniform float uScale;
        varying vec3 vColor; varying float vAlpha; varying vec3 vLook;
        void main() {
          float age = uTime - aLife.x, t = age / max(aLife.y, 0.001);
          if (t < 0.0 || t > 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
          float drag = max(aLife.w, 0.001);
          vec3 p = position + aVel * (1.0 - exp(-drag * age)) / drag + vec3(0.0, -0.5 * aLife.z * age * age, 0.0);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = aLook.x * (1.0 + aLook.y * t) * uScale / -mv.z;
          vColor = aColor; vAlpha = aLook.z * smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(0.55, 1.0, t));
          vLook = vec3(floor(aLook.w), fract(aLook.w) / 0.9, age * 5.0 + aLife.x * 40.0);
        }`,
      fragmentShader: /* glsl */`
        uniform float uDusk; varying vec3 vColor; varying float vAlpha; varying vec3 vLook;
        void main() {
          vec2 p = gl_PointCoord * 2.0 - 1.0; float a;
          if (vLook.x < 0.5) a = pow(max(0.0, 1.0 - dot(p, p)), 1.4);
          else { float s = sin(vLook.z), c = cos(vLook.z); p = mat2(c, -s, s, c) * p; a = vLook.x < 1.5 ? step(max(abs(p.x), abs(p.y) * 1.7), 0.62) : step(length(vec2(p.x, p.y * 2.3)), 0.8); }
          a *= vAlpha; if (a < 0.01) discard;
          vec3 lit = vColor * mix(vec3(1.0), vec3(1.0, 0.76, 0.62), uDusk);
          gl_FragColor = vec4(mix(lit, vColor * 1.8, vLook.y), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - vLook.y));
        }`,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }

  add(m: Mote): void {
    if (this.density < 1 && Math.random() > this.density) return;
    const i = this.at; this.at = (this.at + 1) % ROOM;
    this.c.setHex(m.color);
    this.attr.position.setXYZ(i, m.x, m.y, m.z);
    this.attr.aVel.setXYZ(i, m.vx ?? 0, m.vy ?? 0, m.vz ?? 0);
    this.attr.aLife.setXYZW(i, shared.uTime.value + (m.delay ?? 0), m.life, m.gravity ?? 0, m.drag ?? 1.5);
    this.attr.aLook.setXYZW(i, m.size, m.grow ?? 0, m.alpha ?? 1, (m.shape ?? 0) + (m.glow ?? 0) * 0.9);
    this.attr.aColor.setXYZ(i, this.c.r, this.c.g, this.c.b);
    this.dirty = true;
  }

  /** Several at once, thrown outwards from one spot. */
  burst(n: number, m: Mote, speed: number, up = speed, spread = 0.06): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, r = Math.random();
      this.add({ ...m, x: m.x + Math.cos(a) * spread * r, z: m.z + Math.sin(a) * spread * r, vx: (m.vx ?? 0) + Math.cos(a) * speed * (0.35 + r * 0.65), vz: (m.vz ?? 0) + Math.sin(a) * speed * (0.35 + r * 0.65), vy: (m.vy ?? 0) + up * (0.4 + Math.random() * 0.6), life: m.life * (0.7 + Math.random() * 0.5), size: m.size * (0.7 + Math.random() * 0.6) });
    }
  }

  update(pixels: number): void {
    this.mat.uniforms.uScale.value = pixels;
    if (this.dirty) { for (const a of Object.values(this.attr)) a.needsUpdate = true; this.dirty = false; }
  }
}

interface Flight { a: THREE.Vector3; b: THREE.Vector3; start: number; time: number; arc: number; land: () => void; landed: boolean }

/** Arrows: they climb, fall, and stay stuck where they land for a moment. */
export class Volley {
  readonly mesh: THREE.InstancedMesh;
  private flights: Flight[] = [];
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private p = new THREE.Vector3(); private d = new THREE.Vector3(); private s = new THREE.Vector3(1, 1, 1); private up = new THREE.Vector3(0, 0, 1);

  constructor() {
    const s = new Shape(9);
    s.bar([0, 0, -0.17], [0, 0, 0.15], 0.009, 0xc9a56b, {}, 4).cone(0.02, 0.06, 4, 0xe6ebee, { z: 0.15, rx: Math.PI / 2 });
    for (let i = 0; i < 3; i++) s.box(0.004, 0.05, 0.08, i ? 0xf6f3e8 : 0xe2574c, { z: -0.14, rz: i * 2.094 });
    this.mesh = new THREE.InstancedMesh(s.build(), matter(), 256);
    this.mesh.frustumCulled = false; this.mesh.castShadow = true; this.mesh.count = 0;
  }

  shoot(ax: number, ay: number, az: number, bx: number, by: number, bz: number, now: number, land: () => void = () => {}): number {
    const dist = Math.hypot(bx - ax, bz - az), time = 170 + dist * 62;
    if (this.flights.length < 250) this.flights.push({ a: new THREE.Vector3(ax, ay, az), b: new THREE.Vector3(bx, by, bz), start: now, time, arc: 0.12 + dist * 0.1, land, landed: false });
    return time;
  }

  update(now: number): void {
    let n = 0;
    this.flights = this.flights.filter((f) => now - f.start < f.time + 1500);
    for (const f of this.flights) {
      const k = Math.min(1, (now - f.start) / f.time);
      if (k < 0) continue;
      if (k >= 1 && !f.landed) { f.landed = true; f.land(); }
      this.p.lerpVectors(f.a, f.b, k); this.p.y += Math.sin(k * Math.PI) * f.arc;
      this.d.subVectors(f.b, f.a); this.d.y += Math.cos(k * Math.PI) * Math.PI * f.arc; this.d.normalize();
      const fade = Math.min(1, (f.start + f.time + 1500 - now) / 300);
      this.m.compose(this.p, this.q.setFromUnitVectors(this.up, this.d), this.s.setScalar(fade));
      this.mesh.setMatrixAt(n++, this.m);
    }
    this.mesh.count = n; this.mesh.visible = n > 0;
    if (n) this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** Marks drawn on the ground. Every meaning has its own shape, so colour is never the only clue. */
export const MARK = { ring: 0, spikes: 1, double: 2, dots: 3, pulse: 4, area: 5, arc: 6, square: 7, shade: 8, cross: 9, flag: 10 } as const;
const DECALS = 640;

const DRAPE = /* glsl */`
  uniform sampler2D uHeight; uniform float uMap;
  float drape(vec2 p) { return texture2D(uHeight, (p + 8.0) / (uMap + 16.0)).r; }`;

/** The shape of the land as a picture, so marks can lie on it without asking the processor. */
export function heightTexture(size: number, height: (x: number, z: number) => number): THREE.DataTexture {
  const n = (size + 16) * 3, d = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) d[j * n + i] = height((i + 0.5) / 3 - 8, (j + 0.5) / 3 - 8);
  const t = new THREE.DataTexture(THREE.DataUtils ? Uint16Array.from(d, (v) => THREE.DataUtils.toHalfFloat(v)) : d, n, n, THREE.RedFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

export class Marks {
  readonly mesh: THREE.InstancedMesh;
  private put!: THREE.InstancedBufferAttribute; private look!: THREE.InstancedBufferAttribute; private col!: THREE.InstancedBufferAttribute;
  private n = 0;
  private c = new THREE.Color();

  constructor(height: THREE.Texture) {
    const g = new THREE.PlaneGeometry(2, 2, 12, 12).rotateX(-Math.PI / 2);
    this.put = new THREE.InstancedBufferAttribute(new Float32Array(DECALS * 4), 4);
    this.look = new THREE.InstancedBufferAttribute(new Float32Array(DECALS * 4), 4);
    this.col = new THREE.InstancedBufferAttribute(new Float32Array(DECALS * 3), 3);
    for (const a of [this.put, this.look, this.col]) a.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aPut', this.put); g.setAttribute('aLook', this.look); g.setAttribute('aTone', this.col);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      uniforms: { uTime: shared.uTime, uMap: shared.uMap, uHeight: { value: height } },
      vertexShader: /* glsl */`
        attribute vec4 aPut; attribute vec4 aLook; attribute vec3 aTone; ${DRAPE}
        varying vec2 vP; varying vec4 vL; varying vec3 vC; varying float vR;
        void main() {
          vec2 w = aPut.xy + position.xz * aPut.z;
          vP = position.xz; vL = aLook; vC = aTone; vR = aPut.z;
          gl_Position = projectionMatrix * viewMatrix * vec4(w.x, drape(w) + 0.035 + aPut.w, w.y, 1.0);
        }`,
      fragmentShader: /* glsl */`
        uniform float uTime; varying vec2 vP; varying vec4 vL; varying vec3 vC; varying float vR;
        // aLook: kind, amount, opacity, spin
        float band(float r, float at, float w) { float aa = fwidth(r) * 1.2; return smoothstep(at - w - aa, at - w, r) * (1.0 - smoothstep(at + w, at + w + aa, r)); }
        void main() {
          float r = length(vP), th = atan(vP.y, vP.x) + vL.w * uTime, a = 0.0, k = vL.x, px = clamp(0.028 / max(vR, 0.05), 0.0, 0.034);
          if (k < 0.5) a = band(r, 0.86, px * 1.6) + (1.0 - smoothstep(0.0, 0.86, r)) * 0.16 * step(r, 0.86);
          else if (k < 1.5) { float t = abs(fract(th * 8.0 / 6.2832) - 0.5) * 2.0; a = band(r, 0.76, px * 1.7) + step(0.78, r) * step(r, 0.78 + 0.2 * (1.0 - t)); }
          else if (k < 2.5) a = band(r, 0.88, px) + band(r, 0.66, px);
          else if (k < 3.5) { a = band(r, 0.84, px * 1.8) * smoothstep(0.42, 0.5, abs(fract(th * 9.0 / 6.2832) - 0.5) * 2.0); }
          else if (k < 4.5) { float g = vL.y; a = band(r, 0.15 + g * 0.8, 0.05 + 0.05 * (1.0 - g)) * (1.0 - g); a += band(r, 0.12 * (1.0 - g), 0.1) * (1.0 - g) * 0.8; }
          else if (k < 5.5) { a = band(r, 0.95, px * 1.6) * step(0.35, fract(th * 18.0 / 6.2832)) + step(r, 0.95) * 0.10 + step(r, 0.95) * 0.12 * step(0.86, fract((vP.x + vP.y) * vR * 1.1 + uTime * 0.12)); }
          else if (k < 6.5) { float g = fract((atan(vP.x, -vP.y) / 6.2832) + 1.0); a = band(r, 0.9, 0.045) * step(g, vL.y) + band(r, 0.9, 0.05) * 0.18; }
          else if (k < 7.5) { vec2 q = abs(vP); float e = max(q.x, q.y); a = smoothstep(0.93, 0.95, e) * step(e, 1.0) * 0.95 + 0.2 * step(e, 0.95) + 0.12 * step(0.94, fract(vP.x * vR + 0.5)) + 0.12 * step(0.94, fract(vP.y * vR + 0.5)); }
          else if (k < 8.5) a = pow(max(0.0, 1.0 - r), 1.2) * 0.8;
          else if (k < 9.5) { vec2 q = abs(vP); a = smoothstep(0.2, 0.15, abs(q.x - q.y)) * step(max(q.x, q.y), 0.72); }
          else { a = band(r, 0.8, 0.09) + step(r, 0.32); }
          a = clamp(a, 0.0, 1.0) * vL.z; if (a < 0.01) discard;
          gl_FragColor = vec4(vC, a);
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.InstancedMesh(g, mat, DECALS);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 2;
  }

  /** amount: how far a pulse has spread or an arc is filled, 0..1. */
  add(kind: number, x: number, z: number, radius: number, color: number, alpha = 1, amount = 0, spin = 0, lift = 0): void {
    if (this.n >= DECALS) return;
    this.c.setHex(color);
    this.put.setXYZW(this.n, x, z, radius, lift); this.look.setXYZW(this.n, kind, amount, alpha, spin); this.col.setXYZ(this.n, this.c.r, this.c.g, this.c.b);
    this.n++;
  }

  flush(): void {
    this.mesh.count = this.n; this.mesh.visible = this.n > 0;
    if (this.n) { this.put.needsUpdate = true; this.look.needsUpdate = true; this.col.needsUpdate = true; }
    this.n = 0;
  }
}

/** Broad arrows on the ground that flow in the direction of march: the picture everyone knows from a battle map. */
export class Ribbons {
  readonly group = new THREE.Group();
  private live = new Map<string, { mesh: THREE.Mesh; key: string; seen: number }>();
  private frame = 0;
  constructor(private height: THREE.Texture) {}

  /** Call every frame for each arrow that should exist; arrows no longer mentioned disappear. */
  show(id: string, points: { x: number; y: number }[], color: number, width = 0.34, alpha = 0.8, head = true): void {
    const key = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(';') + color + width + head;
    let r = this.live.get(id);
    if (r && r.key !== key) { this.drop(r.mesh); this.live.delete(id); r = undefined; }
    if (!r) {
      const mesh = this.make(points, color, width, head);
      if (!mesh) return;
      this.group.add(mesh);
      this.live.set(id, r = { mesh, key, seen: 0 });
    }
    (r.mesh.material as THREE.ShaderMaterial).uniforms.uAlpha.value = alpha;
    r.seen = this.frame;
  }

  flush(): void {
    for (const [id, r] of this.live) if (r.seen !== this.frame) { this.drop(r.mesh); this.live.delete(id); }
    this.frame++;
  }
  private drop(m: THREE.Mesh): void { this.group.remove(m); m.geometry.dispose(); (m.material as THREE.Material).dispose(); }

  private make(raw: { x: number; y: number }[], color: number, width: number, head: boolean): THREE.Mesh | null {
    // Round the corners, then lay a strip along the line.
    const pts = raw.filter((p, i) => i === 0 || Math.hypot(p.x - raw[i - 1].x, p.y - raw[i - 1].y) > 0.05);
    if (pts.length < 2) return null;
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p.x, 0, p.y)), false, 'centripetal');
    const len = curve.getLength(), n = Math.max(6, Math.min(140, Math.round(len * 2.2)));
    if (len < 0.4) return null;
    const pos: number[] = [], uv: number[] = [], idx: number[] = [], tip = head ? Math.min(len * 0.45, width * 3.2) : 0;
    for (let i = 0; i <= n; i++) {
      const at = (i / n) * (len - tip), p = curve.getPointAt(at / len), t = curve.getTangentAt(at / len), w = width * (0.55 + 0.45 * (i / n));
      pos.push(p.x - t.z * w, 0, p.z + t.x * w, p.x + t.z * w, 0, p.z - t.x * w); uv.push(at, -1, at, 1);
      if (i) { const a = i * 2; idx.push(a - 2, a - 1, a, a - 1, a + 1, a); }
    }
    if (head) {
      const p = curve.getPointAt((len - tip) / len), e = curve.getPointAt(1), t = new THREE.Vector3().subVectors(e, p).normalize(), w = width * 2.1, a = pos.length / 3;
      for (let i = 0; i <= 4; i++) { const k = i / 4, x = p.x + (e.x - p.x) * k, z = p.z + (e.z - p.z) * k, ww = w * (1 - k); pos.push(x - t.z * ww, 0, z + t.x * ww, x + t.z * ww, 0, z - t.x * ww); uv.push(-1, -1, -1, 1); if (i) { const b = a + i * 2; idx.push(b - 2, b - 1, b, b - 1, b + 1, b); } }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    const c = new THREE.Color(color);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5,
      uniforms: { uTime: shared.uTime, uMap: shared.uMap, uHeight: { value: this.height }, uC: { value: c }, uAlpha: { value: 0.8 }, uW: { value: width } },
      vertexShader: `${DRAPE} varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * viewMatrix * vec4(position.x, drape(position.xz) + 0.07, position.z, 1.0); }`,
      fragmentShader: /* glsl */`
        uniform float uTime; uniform vec3 uC; uniform float uAlpha; uniform float uW; varying vec2 vUv;
        void main() {
          float a = 0.95;
          if (vUv.x >= 0.0) {
            float s = fract((vUv.x + abs(vUv.y) * uW * 0.9) * 0.9 - uTime * 0.85);
            float edge = smoothstep(0.70, 0.86, abs(vUv.y));
            a = max(edge * 0.9, 0.26 + 0.6 * smoothstep(0.42, 0.5, s) * (1.0 - smoothstep(0.92, 1.0, s)));
          }
          gl_FragColor = vec4(uC * 1.1, a * uAlpha);
          #include <colorspace_fragment>
        }`,
    });
    const m = new THREE.Mesh(g, mat);
    m.frustumCulled = false; m.renderOrder = 3;
    return m;
  }
}
