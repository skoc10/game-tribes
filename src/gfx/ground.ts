import * as THREE from 'three';
import { T_CRYSTAL, T_GRASS, T_TREE, type Game } from '../sim/types';
import { groundMatter, matter, shared, waterMatter } from './matter';
import { clamp, fbm, hash, lerp, noise, smooth, stream } from './noise';
import { Shape } from './shape';

/** How far the scenery reaches beyond the playable field. */
const RIM = 34;
const WATER = -1.25;

/** The lie of the land. The simulation is flat; hills are for the eye, and everything stands on them. */
export class Land {
  constructor(readonly size: number, private seed: number, private flats: { x: number; z: number; r: number }[]) {}

  /** Distance outside the playable field, 0 within it. */
  outside(x: number, z: number): number {
    return Math.hypot(Math.max(0, -x, x - this.size), Math.max(0, -z, z - this.size));
  }

  height = (x: number, z: number): number => {
    let h = (fbm(x * 0.075, z * 0.075, this.seed, 3) - 0.5) * 1.5;
    for (const f of this.flats) {
      const d = Math.hypot(x - f.x, z - f.z);
      if (d < f.r) h *= smooth(f.r * 0.45, f.r, d);
    }
    const out = this.outside(x, z);
    if (out > 0) {
      const hills = fbm(x * 0.052 + 40, z * 0.052, this.seed + 5, 4), ridge = 1 - Math.abs(noise(x * 0.09, z * 0.09, this.seed + 9) - 0.5) * 2;
      h += smooth(0.5, 24, out) * (hills * 17 - 5.6 + ridge * ridge * 4.5) + smooth(0, 3, out) * 0.35;
    }
    return h;
  };
}

const canvas = (size: number, draw: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture => {
  const el = document.createElement('canvas');
  el.width = el.height = size;
  draw(el.getContext('2d')!);
  const t = new THREE.CanvasTexture(el);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
};

/** A tile of tangled blades. Red and green carry two different patterns; the shader mixes paint through them. */
function bladeTexture(): THREE.CanvasTexture {
  return canvas(512, (c) => {
    c.fillStyle = 'rgb(118,118,118)';
    c.fillRect(0, 0, 512, 512);
    const r = stream(77);
    const wrap = (draw: () => void) => { for (const ox of [-512, 0, 512]) for (const oy of [-512, 0, 512]) { c.save(); c.translate(ox, oy); draw(); c.restore(); } };
    for (let i = 0; i < 90; i++) {
      const x = r() * 512, y = r() * 512, s = 20 + r() * 60, v = Math.round(90 + r() * 70), w = Math.round(90 + r() * 70);
      wrap(() => { const g = c.createRadialGradient(x, y, 0, x, y, s); g.addColorStop(0, `rgba(${v},${w},${v},.35)`); g.addColorStop(1, `rgba(${v},${w},${v},0)`); c.fillStyle = g; c.fillRect(x - s, y - s, s * 2, s * 2); });
    }
    c.lineCap = 'round';
    for (let i = 0; i < 5200; i++) {
      const x = r() * 512, y = r() * 512, len = 5 + r() * 13, a = -Math.PI / 2 + (r() - 0.5) * 1.5, v = Math.round(60 + r() * 150), w = Math.round(60 + r() * 150);
      const near = x < 20 || y < 20 || x > 492 || y > 492;
      const blade = () => { c.strokeStyle = `rgba(${v},${w},${v},.5)`; c.lineWidth = 0.8 + r() * 1.3; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + Math.cos(a) * len * 0.5 + 1.5, y + Math.sin(a) * len * 0.5, x + Math.cos(a) * len, y + Math.sin(a) * len); c.stroke(); };
      if (near) wrap(blade); else blade();
    }
  });
}

const MEADOW = [0x74a03e, 0x5f9438, 0x86a745, 0x4d8234].map((c) => new THREE.Color(c));
const tone = (hex: number) => new THREE.Color(hex);
const DRY = tone(0xa9a052), WOOD = tone(0x4c5a2b), SCREE = tone(0x82807a), ROCK = tone(0x77705f), ROCK2 = tone(0x5d584e), SNOW = tone(0xe9eef0), SAND = tone(0xb39b6b), DUST = tone(0xa79d82);

/** One leaf of grass: a single triangle seen from both sides. */
function blade(h: number): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(), w = 0.017;
  g.setAttribute('position', new THREE.Float32BufferAttribute([-w, 0, 0, w, 0, 0, 0, h, 0, w, 0, 0, -w, 0, 0, 0, h, 0], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  return g;
}

export class Ground {
  readonly land: Land;
  readonly group = new THREE.Group();
  private fowData: Uint8Array<ArrayBuffer>;
  private fowNow: Float32Array;
  private soft: Float32Array;
  private fowTex: THREE.DataTexture;
  private wearData: Uint8Array<ArrayBuffer>;
  private wearTex: THREE.DataTexture;
  private wearDirty = false;
  private readonly wearRes: number;
  private grass!: THREE.InstancedMesh;
  private flowers!: THREE.InstancedMesh;
  private pebbles!: THREE.InstancedMesh;
  private grassTile: number[] = [];
  private flowerTile: number[] = [];
  private pebbleTile: number[] = [];
  private litterMap = -1;

  constructor(private s: Game, private me: number) {
    const flats = s.bases.map((b) => ({ x: b.x + 0.5, z: b.y + 0.5, r: 7 }));
    flats.push({ x: s.relic.x, z: s.relic.y, r: 7 });
    this.land = new Land(s.w, s.seed % 1000, flats);

    const n = s.w * s.h;
    this.fowNow = new Float32Array(n * 2);
    this.soft = new Float32Array(n);
    this.fowData = new Uint8Array(n * 4);
    this.fowTex = new THREE.DataTexture(this.fowData, s.w, s.h, THREE.RGBAFormat);
    this.fowTex.magFilter = this.fowTex.minFilter = THREE.LinearFilter;
    this.wearRes = s.w * 2;
    this.wearData = new Uint8Array(this.wearRes * this.wearRes * 4);
    this.wearTex = new THREE.DataTexture(this.wearData, this.wearRes, this.wearRes, THREE.RGBAFormat);
    this.wearTex.magFilter = this.wearTex.minFilter = THREE.LinearFilter;
    shared.uFow.value = this.fowTex;
    shared.uMap.value = s.w;
    this.startingWear();
    this.updateFog(1e3);
    this.group.add(this.surface(), this.water());
    this.litter();
  }

  /** The meadow, its forest floors and scree, and the hills around it as one mesh. */
  private surface(): THREE.Mesh {
    const s = this.s, lo = -RIM, span = s.w + RIM * 2, step = 0.5, n = Math.round(span / step);
    const pos = new Float32Array((n + 1) * (n + 1) * 3), col = new Float32Array((n + 1) * (n + 1) * 3), idx: number[] = [];
    // How much forest, crystal or ruin lies around each tile, so the paint under them changes softly.
    const near = (x: number, z: number, terrain: number, r: number): number => {
      let sum = 0;
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        const tx = Math.floor(x) + dx, ty = Math.floor(z) + dy;
        if (tx < 0 || ty < 0 || tx >= s.w || ty >= s.h || s.terrain[ty * s.w + tx] !== terrain) continue;
        sum += Math.max(0, 1 - Math.hypot(tx + 0.5 - x, ty + 0.5 - z) / (r + 0.4));
      }
      return sum;
    };
    const c = new THREE.Color(), seed = s.seed % 997;
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
      const x = lo + i * step, z = lo + j * step, k = (j * (n + 1) + i) * 3, y = this.land.height(x, z), out = this.land.outside(x, z);
      pos[k] = x; pos[k + 1] = y; pos[k + 2] = z;
      const a = fbm(x * 0.11, z * 0.11, seed, 3), b = noise(x * 0.31, z * 0.31, seed + 3);
      c.copy(MEADOW[0]).lerp(MEADOW[1], smooth(0.35, 0.6, a)).lerp(MEADOW[2], smooth(0.55, 0.85, b) * 0.7).lerp(MEADOW[3], smooth(0.6, 0.8, a) * 0.8);
      c.lerp(DRY, smooth(0.58, 0.78, fbm(x * 0.06 + 9, z * 0.06, seed + 31, 3)) * 0.36);
      if (out < 2) {
        c.lerp(WOOD, clamp(near(x, z, T_TREE, 2) * 0.42, 0, 0.85));
        c.lerp(SCREE, clamp(near(x, z, T_CRYSTAL, 2) * 0.55, 0, 0.85));
        for (const camp of s.camps) c.lerp(DUST, 0.55 * smooth(3.4, 0.8, Math.hypot(x - camp.x, z - camp.y) + (b - 0.5) * 1.6));
        c.lerp(DUST, 0.7 * smooth(5.4, 2.2, Math.hypot(x - s.relic.x, z - s.relic.y) + (b - 0.5) * 2.2));
      }
      if (out > 0) {
        const slope = Math.abs(this.land.height(x + 0.6, z) - y) + Math.abs(this.land.height(x, z + 0.6) - y);
        c.lerp(b > 0.5 ? ROCK : ROCK2, smooth(0.35, 0.95, slope + (b - 0.5) * 0.3));
        c.lerp(SAND, smooth(WATER + 0.75, WATER + 0.1, y));
        c.lerp(SNOW, smooth(6.6, 8.6, y + (b - 0.5) * 2.4));
      }
      const f = 0.94 + hash(i, j, 5) * 0.12;
      col[k] = c.r * f; col[k + 1] = c.g * f; col[k + 2] = c.b * f;
      if (i < n && j < n) {
        const p = j * (n + 1) + i;
        idx.push(p, p + n + 1, p + 1, p + 1, p + n + 1, p + n + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, groundMatter(bladeTexture(), { value: this.wearTex }));
    mesh.receiveShadow = true;
    return mesh;
  }

  private water(): THREE.Mesh {
    const size = this.s.w + RIM * 2;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2), waterMatter());
    m.position.set(this.s.w / 2, WATER, this.s.w / 2);
    return m;
  }

  /** Grass tufts, flowers and pebbles: only worth drawing when the camera is close enough to see them. */
  private litter(): void {
    const s = this.s, rnd = stream(s.seed % 9973);
    const tuft = new Shape(3);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + rnd(), r = 0.03 + rnd() * 0.11, h = 0.08 + rnd() * 0.13;
      tuft.add(blade(h), i % 3 ? 0x7dab42 : 0x9dbb55, { x: Math.cos(a) * r, z: Math.sin(a) * r, ry: a * 2.7, rx: Math.sin(a) * 0.35, rz: -Math.cos(a) * 0.35, sway: 0.5, ao: 0.3, flat: true });
    }
    const flower = new Shape(5);
    flower.add(new THREE.CylinderGeometry(0.007, 0.009, 0.16, 3).translate(0, 0.08, 0), 0x6f9340, { sway: 0.4 });
    for (let i = 0; i < 5; i++) flower.box(0.05, 0.012, 0.028, 0xffffff, { x: Math.cos(i * 1.257) * 0.032, z: Math.sin(i * 1.257) * 0.032, y: 0.165, ry: -i * 1.257, sway: 0.5 });
    flower.ball(0.018, 0xf0c040, { y: 0.172, sway: 0.5 }, 0);
    const stone = new Shape(7);
    stone.ball(0.1, 0x9a958a, { sy: 0.6, y: 0.02, grain: 0.14 }, 0).ball(0.055, 0x86817a, { x: 0.12, z: 0.05, sy: 0.7, y: 0.01, grain: 0.14 }, 0);

    const open: number[] = [];
    for (let i = 0; i < s.w * s.h; i++) if (s.terrain[i] === T_GRASS) open.push(i);
    const scatter = (count: number, shape: Shape, tiles: number[], colors: number[] | null, scale: [number, number], pick: (i: number) => boolean): THREE.InstancedMesh => {
      const mesh = new THREE.InstancedMesh(shape.build(), matter(), count), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
      let n = 0;
      for (let tries = 0; n < count && tries < count * 6; tries++) {
        const tile = open[Math.floor(rnd() * open.length)];
        if (!pick(tile)) continue;
        const x = (tile % s.w) + rnd(), z = Math.floor(tile / s.w) + rnd(), k = lerp(scale[0], scale[1], rnd());
        // Nothing grows on the paving of the ruin or on a beaten path.
        if (Math.hypot(x - s.relic.x, z - s.relic.y) < 3 || this.wornAt(x, z) > 90) continue;
        m.compose(new THREE.Vector3(x, this.land.height(x, z) - 0.01, z), q.setFromAxisAngle(up, rnd() * 6.28), new THREE.Vector3(k, k * (0.8 + rnd() * 0.5), k));
        mesh.setMatrixAt(n, m);
        if (colors) mesh.setColorAt(n, c.setHex(colors[Math.floor(rnd() * colors.length)]));
        tiles[n++] = tile;
      }
      mesh.count = n;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      return mesh;
    };
    const lush = (i: number, lo: number, seed: number) => noise((i % s.w) * 0.22, Math.floor(i / s.w) * 0.22, seed) > lo;
    this.grass = scatter(19000, tuft, this.grassTile, [0xffffff, 0xe8f0c8, 0xd8e8b0, 0xfff2c4], [0.75, 1.5], (i) => lush(i, 0.3, 11));
    this.flowers = scatter(1500, flower, this.flowerTile, [0xffffff, 0xffd166, 0xf28fb0, 0xb79cf0, 0xff8a66], [0.8, 1.3], (i) => lush(i, 0.6, 21));
    this.pebbles = scatter(700, stone, this.pebbleTile, null, [0.5, 1.5], (i) => lush(i, 0.45, 31));
    this.pebbles.castShadow = true;
  }

  /** Clears grass from under new buildings. */
  private clearLitter(): void {
    if (this.litterMap === this.s.mapVersion) return;
    this.litterMap = this.s.mapVersion;
    const m = new THREE.Matrix4();
    for (const [mesh, tiles] of [[this.grass, this.grassTile], [this.flowers, this.flowerTile], [this.pebbles, this.pebbleTile]] as const) {
      let changed = false;
      for (let i = 0; i < mesh.count; i++) if (tiles[i] >= 0 && this.s.occ[tiles[i]]) { m.makeScale(0, 0, 0); mesh.setMatrixAt(i, m); tiles[i] = -1; changed = true; }
      if (changed) mesh.instanceMatrix.needsUpdate = true;
    }
  }

  private thinAt = 0;
  /** Grass gives way where people walk. A slice of the tufts is checked each frame. */
  private thin(): void {
    const g = this.grass, m = new THREE.Matrix4(), end = Math.min(g.count, this.thinAt + 320);
    let changed = false;
    for (let i = this.thinAt; i < end; i++) {
      if (this.grassTile[i] < 0) continue;
      g.getMatrixAt(i, m);
      if (this.wornAt(m.elements[12], m.elements[14]) > 112) { this.grassTile[i] = -1; g.setMatrixAt(i, m.makeScale(0, 0, 0)); changed = true; }
    }
    if (changed) g.instanceMatrix.needsUpdate = true;
    this.thinAt = end >= g.count ? 0 : end;
  }

  /** The yard in front of each home, and a track leading to the middle of the valley. */
  private startingWear(): void {
    const s = this.s;
    for (const b of s.bases) {
      this.tread(b.x + 0.5, b.y + 0.5, 0.95, 2.6);
      const dx = s.center.x - b.x, dz = s.center.y - b.y, len = Math.hypot(dx, dz);
      for (let d = 2; d < len - 4; d += 0.4) {
        const bend = Math.sin(d * 0.35 + b.x) * 1.1;
        this.tread(b.x + 0.5 + (dx / len) * d - (dz / len) * bend, b.y + 0.5 + (dz / len) * d + (dx / len) * bend, 0.42, 0.8);
      }
    }
    this.wearTex.needsUpdate = true;
  }

  /** Wears the grass down around a point. Feet, hooves and building sites leave their mark here. */
  tread(x: number, z: number, amount: number, radius = 0.45): void {
    const R = this.wearRes, k = R / this.s.w, r = radius * k, cx = x * k - 0.5, cz = z * k - 0.5;
    for (let j = Math.max(0, Math.floor(cz - r)); j <= Math.min(R - 1, Math.ceil(cz + r)); j++)
      for (let i = Math.max(0, Math.floor(cx - r)); i <= Math.min(R - 1, Math.ceil(cx + r)); i++) {
        const d = Math.hypot(i - cx, j - cz) / (r + 0.001);
        if (d >= 1) continue;
        const at = (j * R + i) * 4;
        this.wearData[at] = Math.min(235, this.wearData[at] + amount * 255 * (1 - d * d));
      }
    this.wearDirty = true;
  }

  private wornAt(x: number, z: number): number {
    const k = this.wearRes / this.s.w;
    return this.wearData[(clamp(Math.floor(z * k), 0, this.wearRes - 1) * this.wearRes + clamp(Math.floor(x * k), 0, this.wearRes - 1)) * 4];
  }

  private wearClock = 0;
  /** Eases the fog towards what the player sees now, and uploads fresh tracks now and then. */
  update(dt: number, closeness: number, detailed: boolean): void {
    this.updateFog(dt);
    this.wearClock += dt;
    if (this.wearDirty && this.wearClock > 0.5) { this.wearClock = 0; this.wearDirty = false; this.wearTex.needsUpdate = true; }
    this.clearLitter();
    if (closeness > 0) this.thin();
    this.grass.visible = this.flowers.visible = detailed && closeness > 0.02;
    this.pebbles.visible = closeness > 0;
  }

  private updateFog(dt: number): void {
    const s = this.s, fog = s.fog[this.me], k = 1 - Math.exp(-dt * 4), now = this.fowNow, data = this.fowData;
    for (let i = 0; i < s.w * s.h; i++) {
      now[i * 2] += (fog.visible[i] - now[i * 2]) * k;
      now[i * 2 + 1] += (fog.explored[i] - now[i * 2 + 1]) * k;
    }
    // Sight is counted in whole tiles; blurring it turns the staircase at its edge into a soft line.
    for (let c = 0; c < 2; c++) {
      const a = this.soft;
      for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) { const i = y * s.w + x; a[i] = (now[(x ? i - 1 : i) * 2 + c] + now[i * 2 + c] * 2 + now[(x < s.w - 1 ? i + 1 : i) * 2 + c]) / 4; }
      for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) { const i = y * s.w + x; data[i * 4 + c] = ((a[y ? i - s.w : i] + a[i] * 2 + a[y < s.h - 1 ? i + s.w : i]) / 4) * 255; }
    }
    this.fowTex.needsUpdate = true;
  }
}
