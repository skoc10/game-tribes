import * as THREE from 'three';
import type { RaceId } from '../sim/types';
import { buildingModel } from './buildings';
import { matter } from './matter';
import { HORSE, JOINT, SKINS, figure } from './people';
import { TALL } from './town';

/** Takes small pictures of the game's own models, so every button shows exactly what it makes. */
class Studio {
  private r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  private scene = new THREE.Scene();
  private cam = new THREE.PerspectiveCamera(24, 1, 0.1, 40);
  private crew = matter({ crew: true, plain: true });
  private solid = matter({ plain: true });
  constructor() {
    this.r.toneMapping = THREE.ACESFilmicToneMapping; this.r.toneMappingExposure = 1.2;
    const sun = new THREE.DirectionalLight(0xfff0d8, 3.1), rim = new THREE.DirectionalLight(0x8fd0e8, 1.3);
    sun.position.set(-2.5, 4, 3.5); rim.position.set(3, 2, -3);
    this.scene.add(sun, rim, new THREE.HemisphereLight(0xdfe9f2, 0x8a7a5c, 1.9));
  }

  private part(g: THREE.BufferGeometry, team: THREE.Color, skin: THREE.Color): THREE.InstancedMesh {
    const c = new THREE.BufferGeometry();
    for (const k of ['position', 'normal', 'color', 'aFx']) c.setAttribute(k, g.getAttribute(k));
    c.setAttribute('iTeam', new THREE.InstancedBufferAttribute(new Float32Array([team.r, team.g, team.b]), 3));
    c.setAttribute('iSkin', new THREE.InstancedBufferAttribute(new Float32Array([skin.r, skin.g, skin.b]), 3));
    c.setAttribute('iFlash', new THREE.InstancedBufferAttribute(new Float32Array([0]), 1));
    const m = new THREE.InstancedMesh(c, this.crew, 1);
    m.setMatrixAt(0, new THREE.Matrix4()); m.frustumCulled = false;
    return m;
  }

  private body(race: RaceId, cls: string, team: number, skinAt: number): THREE.Group {
    const f = figure(race, cls), t = new THREE.Color(team), k = new THREE.Color(SKINS[skinAt % SKINS.length]), g = new THREE.Group();
    const put = (geo: THREE.BufferGeometry | undefined, at: THREE.Object3D, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): THREE.Object3D => {
      const o = new THREE.Group(); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); at.add(o); if (geo) o.add(this.part(geo, t, k)); return o;
    };
    if (cls === 'beast') { put(f.hbody, g, 0, 0, 0); put(f.hhead, g, 0, 0.36, 0.22, 0.1); for (const [x, z] of [[-0.09, 0.17], [0.09, 0.17], [-0.09, -0.17], [0.09, -0.17]]) put(f.hleg, g, x, 0.28, z); return g; }
    const rides = !!f.hbody, seat = rides ? HORSE.seat - JOINT.hip + 0.02 : 0;
    if (rides) { put(f.hbody, g, 0, 0, 0); put(f.hhead, g, 0, HORSE.neckY, HORSE.neckZ, -0.05); put(f.tail, g, 0, 0.47, -0.26); for (const [x, z, a] of [[-1, 1, -0.35], [1, 1, 0.1], [-1, -1, 0.2], [1, -1, -0.1]]) put(f.hleg, g, x * HORSE.legX, HORSE.hip, z * HORSE.legZ, a); }
    for (const e of [-1, 1]) put(f.leg, g, e * JOINT.hipX, JOINT.hip + seat, 0, rides ? -0.55 : e * 0.12, 0, rides ? e * 0.62 : 0);
    const torso = put(f.torso, g, 0, JOINT.hip + seat, 0);
    put(f.head, torso, 0, JOINT.neck, 0, -0.02, 0.12);
    const ra = -0.6, la = cls === 'archer' ? -1.1 : -0.75, r = put(f.arm, torso, -JOINT.shoulderX, JOINT.shoulder, 0, ra, 0, -0.16), l = put(f.arm, torso, JOINT.shoulderX, JOINT.shoulder, 0, la, 0, 0.14);
    put(f.main, r, 0, JOINT.hand, 0.01, -ra + 0.05, 0, 0.16); put(f.off, l, 0.015, JOINT.hand + 0.04, 0.04, -la, 0.25, 0);
    return g;
  }

  private shoot(o: THREE.Object3D, size: number, from: [number, number, number], at: [number, number, number], fov: number): string {
    this.scene.add(o);
    this.r.setSize(size, size, false);
    this.cam.fov = fov; this.cam.updateProjectionMatrix(); this.cam.position.set(...from); this.cam.lookAt(...at);
    this.r.render(this.scene, this.cam);
    const url = this.r.domElement.toDataURL('image/webp', 0.9);
    this.scene.remove(o);
    return url;
  }

  face(race: RaceId, cls: string, team: number, skin: number): string {
    const rides = cls === 'cavalry' || cls === 'scout', y = JOINT.hip + JOINT.neck + 0.06 + (rides ? HORSE.seat - JOINT.hip : 0);
    return this.shoot(this.body(race, cls, team, skin), 192, [0.5, y + 0.12, 1.75], [0, y, 0], 16);
  }
  whole(race: RaceId, cls: string, team: number, skin: number): string {
    const rides = cls === 'cavalry' || cls === 'scout';
    return cls === 'beast' ? this.shoot(this.body(race, cls, team, 0), 160, [1.4, 0.9, 1.9], [0, 0.28, 0], 19)
      : rides ? this.shoot(this.body(race, cls, team, skin), 160, [1.7, 1.1, 2.3], [0, 0.56, 0.03], 21) : this.shoot(this.body(race, cls, team, skin), 160, [0.8, 0.75, 2.2], [0, 0.4, 0], 20);
  }
  house(type: string, race: RaceId, age: number, team: number): string {
    const m = buildingModel(type, race, age, team), g = new THREE.Group(), big = ['house', 'farm'].includes(type) ? 1 : 1.42;
    for (const x of [m.main, m.near]) { const o = new THREE.Mesh(x, this.solid); o.scale.y = TALL; g.add(o); }
    const high = Math.min(1.25, m.height * TALL * 0.36);
    return this.shoot(g, 176, [2.7 * big, 3.1 * big, 4.7 * big], [0, high * 0.8, 0], type === 'towncenter' ? 29 : 25);
  }
}

let studio: Studio | null = null;
const shots = new Map<string, string>();
function shot(key: string, take: (s: Studio) => string): string {
  let u = shots.get(key);
  if (u === undefined) { try { studio ??= new Studio(); u = take(studio); } catch { u = ''; } shots.set(key, u); }
  return u;
}
export const faceShot = (race: RaceId, cls: string, team: number, skin = 1): string => shot(`f${race}${cls}${team}${skin}`, (s) => s.face(race, cls, team, skin));
export const unitShot = (race: RaceId, cls: string, team: number, skin = 1): string => shot(`u${race}${cls}${team}${skin}`, (s) => s.whole(race, cls, team, skin));
export const houseShot = (type: string, race: RaceId, age: number, team: number): string => shot(`b${type}${race}${age}${team}`, (s) => s.house(type, race, age, team));
