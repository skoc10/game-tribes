import { World, HEX, type Scene } from './gfx/world';
import { buildingModel } from './gfx/buildings';
import { createGame } from './sim/state';
import { step } from './sim/step';
import { issue } from './sim/commands';
import { UNITS } from './sim/data';

const q = new URLSearchParams(location.search), races = (q.get('r') ?? 'sancak,tasocak,kul').split(',') as any[];
const s = createGame({ seed: Number(q.get('seed') ?? 42), difficulty: 'komutan', peaceSeconds: Number(q.get('peace') ?? 360), players: races.map((race) => ({ race, isAI: true })) });
const w = new World(document.getElementById('game')!, s, 0, () => {});
w.ghostModel = (t) => buildingModel(t, s.players[0].race, 1, HEX[0]).main;
const scene: Scene = { me: 0, units: new Set(), building: 0, hover: null, placing: null, drag: null, plan: null, bars: true, paused: false, verdict: null, nameOf: (u) => UNITS[u.type].name };
for (let i = Number(q.get('t') ?? 0) * 10; i > 0; i--) step(s);
let acc = 0, last = performance.now(), run = 1;
const loop = (): void => {
  const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now;
  acc += dt * run; while (acc >= 0.1) { step(s); w.feel(); acc -= 0.1; }
  scene.paused = run === 0;
  w.frame(dt, acc / 0.1, scene);
  requestAnimationFrame(loop);
};
w.reveal = q.get('see') !== '0';
if (w.reveal) for (const f of s.fog) { f.visible.fill(1); f.explored.fill(1); }
loop();
Object.assign(window, { L: { s, w, scene, step, issue, speed: (n: number) => { run = n; }, go: (x: number, z: number, d: number, yaw = 0) => { Object.assign(w.stage.want, { x, z, dist: d, yaw }); Object.assign(w.stage.at, { x, z, dist: d, yaw }); } } });
