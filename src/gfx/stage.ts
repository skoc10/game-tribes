import * as THREE from 'three';
import { clamp, lerp } from './noise';
import { shared } from './matter';

export type Quality = 'low' | 'medium' | 'high';
const LEVEL: Record<Quality, { ratio: number; shadow: number }> = {
  low: { ratio: 1, shadow: 0 }, medium: { ratio: 1.5, shadow: 1024 }, high: { ratio: 2, shadow: 2048 },
};

export const NEAR = 4.5, FAR = 44;

/** Renderer, lights and the camera that swoops from a map view down to eye level. */
export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(34, 1, 0.3, 260);
  private sun = new THREE.DirectionalLight(0xfff0d2, 2.9);
  private sky = new THREE.HemisphereLight(0xbfd8ee, 0x6b6a45, 1.25);
  quality: Quality = 'high';

  /** Where the camera looks, how far away it is and from which side. `want` values are eased towards. */
  readonly at = { x: 32, z: 32, dist: 22, yaw: 0 };
  readonly want = { x: 32, z: 32, dist: 22, yaw: 0 };
  /** When set, the camera keeps this point in the middle of the screen. */
  follow: (() => { x: number; z: number } | null) | null = null;
  private shakeUntil = 0;
  private shakeSize = 0;
  private duskWant = 0;
  private dusk = 0;

  constructor(readonly host: HTMLElement, private size: number, private height: (x: number, z: number) => number) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    host.appendChild(this.renderer.domElement);
    this.scene.background = new THREE.Color(0x0d1218);
    this.scene.fog = new THREE.Fog(0x9fb4c4, 60, 190);
    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.035;
    this.scene.add(this.sun, this.sun.target, this.sky);
    this.setQuality('high');
    this.resize();
    window.addEventListener('resize', this.resize);
  }

  setQuality(q: Quality): void {
    this.quality = q;
    const l = LEVEL[q];
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, l.ratio));
    this.renderer.shadowMap.enabled = l.shadow > 0;
    this.sun.castShadow = l.shadow > 0;
    if (l.shadow) {
      this.sun.shadow.mapSize.set(l.shadow, l.shadow);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    this.scene.traverse((o) => { const m = (o as THREE.Mesh).material; if (m) for (const x of Array.isArray(m) ? m : [m]) x.needsUpdate = true; });
  }

  resize = (): void => {
    const w = this.host.clientWidth || window.innerWidth, h = this.host.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  /** 0 = morning, 1 = evening. The light changes slowly, like the mood of the match. */
  setDusk(v: number): void { this.duskWant = v; }

  jump(x: number, z: number, dist?: number): void {
    this.follow = null;
    this.want.x = x; this.want.z = z;
    if (dist !== undefined) this.want.dist = dist;
  }

  pan(right: number, forward: number): void {
    if (right || forward) this.follow = null;
    const c = Math.cos(this.want.yaw), s = Math.sin(this.want.yaw);
    this.want.x += right * c - forward * s;
    this.want.z += -right * s - forward * c;
  }

  /** Zooms towards a point on the ground, so the thing under the cursor stays under the cursor. */
  zoom(factor: number, x: number, z: number): void {
    const before = this.want.dist;
    this.want.dist = clamp(before * factor, NEAR, FAR);
    if (this.follow) return;
    const k = 1 - this.want.dist / before;
    this.want.x += (x - this.want.x) * k;
    this.want.z += (z - this.want.z) * k;
  }

  shake(size: number, seconds = 0.35): void { this.shakeSize = size; this.shakeUntil = performance.now() + seconds * 1000; }

  /** 0 when looking at the whole field, 1 when standing next to someone. */
  get closeness(): number { return clamp((20 - this.at.dist) / 12, 0, 1); }

  update(dt: number): void {
    const f = this.follow?.();
    if (f) { this.want.x = f.x; this.want.z = f.z; } else if (this.follow) this.follow = null;
    this.want.x = clamp(this.want.x, -2, this.size + 2);
    this.want.z = clamp(this.want.z, -2, this.size + 2);
    const k = 1 - Math.exp(-dt * 9), a = this.at, w = this.want;
    a.x = lerp(a.x, w.x, k); a.z = lerp(a.z, w.z, k); a.dist = lerp(a.dist, w.dist, k); a.yaw = lerp(a.yaw, w.yaw, k);
    // High up the camera looks down on a map; close in it drops towards eye level.
    const t = clamp((a.dist - NEAR) / (30 - NEAR), 0, 1), pitch = lerp(0.46, 1.02, Math.sqrt(t));
    const gy = this.height(a.x, a.z) + 0.35, flat = Math.cos(pitch) * a.dist;
    let y = gy + Math.sin(pitch) * a.dist;
    const cx = a.x + Math.sin(a.yaw) * flat, cz = a.z + Math.cos(a.yaw) * flat;
    y = Math.max(y, this.height(cx, cz) + 0.9);
    this.camera.position.set(cx, y, cz);
    const left = this.shakeUntil - performance.now();
    if (left > 0) {
      const s = this.shakeSize * Math.min(1, left / 200);
      this.camera.position.x += (Math.random() - 0.5) * s; this.camera.position.y += (Math.random() - 0.5) * s;
    }
    this.camera.lookAt(a.x, gy, a.z);
    this.light(dt);
  }

  private light(dt: number): void {
    this.dusk = lerp(this.dusk, this.duskWant, 1 - Math.exp(-dt * 0.35));
    const d = this.dusk;
    shared.uDusk.value = d;
    this.sun.color.setRGB(1, lerp(0.92, 0.66, d), lerp(0.78, 0.4, d));
    this.sun.intensity = lerp(2.9, 2.7, d);
    this.sky.color.setRGB(lerp(0.70, 0.60, d), lerp(0.82, 0.58, d), lerp(0.94, 0.74, d));
    this.sky.intensity = lerp(1.75, 1.55, d);
    (this.scene.fog as THREE.Fog).color.setRGB(lerp(0.36, 0.42, d), lerp(0.47, 0.30, d), lerp(0.55, 0.26, d));
    // The shadow map covers only what is on screen, so shadows stay sharp close up.
    const span = clamp(this.at.dist * 0.95, 9, 40), cam = this.sun.shadow.camera;
    if (Math.abs(cam.right - span) > span * 0.08) {
      cam.left = -span; cam.right = span; cam.top = span; cam.bottom = -span; cam.near = 1; cam.far = 140;
      cam.updateProjectionMatrix();
    }
    const texel = (cam.right * 2) / (this.sun.shadow.mapSize.x || 1024);
    const sx = Math.round(this.at.x / texel) * texel, sz = Math.round(this.at.z / texel) * texel, low = lerp(1, 0.62, d);
    this.sun.target.position.set(sx, 0, sz);
    this.sun.position.set(sx - 34, 52 * low, sz + 22);
  }

  private ray = new THREE.Raycaster();
  private ndc = new THREE.Vector2();
  private plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private hit = new THREE.Vector3();

  /** The spot on the ground under a point of the screen (in CSS pixels); `lift` looks for the spot that high above it instead. */
  groundAt(px: number, py: number, lift = 0): { x: number; z: number } {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.ndc.set(((px - r.left) / r.width) * 2 - 1, -((py - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(this.ndc, this.camera);
    let y = 0.1 + lift;
    for (let i = 0; i < 4; i++) {
      this.plane.constant = -y;
      if (!this.ray.ray.intersectPlane(this.plane, this.hit)) break;
      y = this.height(this.hit.x, this.hit.z) + lift;
    }
    return { x: this.hit.x, z: this.hit.z };
  }

  private v = new THREE.Vector3();
  /** Where a point of the world is on screen, in CSS pixels. `on` is false when it is out of view. */
  project(x: number, y: number, z: number): { x: number; y: number; on: boolean } {
    this.v.set(x, y, z).project(this.camera);
    const w = this.renderer.domElement.clientWidth, h = this.renderer.domElement.clientHeight;
    return { x: (this.v.x + 1) * 0.5 * w, y: (1 - this.v.y) * 0.5 * h, on: this.v.z < 1 && Math.abs(this.v.x) < 1.1 && Math.abs(this.v.y) < 1.1 };
  }

  render(): void { this.renderer.render(this.scene, this.camera); }

  dispose(): void {
    window.removeEventListener('resize', this.resize);
    // Models are shared between matches; letting go of them here keeps them from holding on to this renderer.
    this.scene.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    this.renderer.dispose(); this.renderer.forceContextLoss(); this.renderer.domElement.remove();
  }
}
