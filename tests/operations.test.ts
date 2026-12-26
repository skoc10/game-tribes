import { describe, expect, it } from 'vitest';
import { issue } from '../src/sim/commands';
import { planRoutes } from '../src/sim/operations';
import { addBuilding, addUnit } from '../src/sim/state';
import type { Game, OpKind, Unit } from '../src/sim/types';
import { newGame, run } from './helpers';

function field(peace = 0): Game {
  const s = newGame(1, ['sancak', 'sancak', 'sancak'], peace);
  s.units = []; s.camps = [];
  s.terrain.fill(0);
  for (const f of s.fog) f.explored.fill(1);
  return s;
}
const squad = (s: Game, owner: number, type: string, n: number, x: number, y: number): Unit[] =>
  Array.from({ length: n }, (_, i) => addUnit(s, owner, type, x + (i % 3) + 0.5, y + Math.floor(i / 3) + 0.5));
const ids = (units: Unit[]) => units.map((u) => u.id);
const said = (s: Game, text: string) => s.events.some((e) => e.kind === 'op' && e.text.includes(text));
const start = (s: Game, kind: OpKind, units: Unit[], x: number, y: number, lossLimit = 0) =>
  issue(s, 0, { type: 'launch', kind, units: ids(units), x, y, lossLimit });

describe('operations', () => {
  it('needs a few soldiers and refuses to march on a people during peace', () => {
    const s = field(600), army = squad(s, 0, 'infantry', 4, 30, 30), b = s.bases[1];
    expect(start(s, 'assault', army.slice(0, 2), 40, 40).ok).toBe(false);
    expect(start(s, 'assault', army, b.x, b.y)).toMatchObject({ ok: false });
    expect(s.ops).toHaveLength(0);
    expect(start(s, 'defend', army, 32.5, 36.5).ok).toBe(true);
  });

  it('an assault gathers, marches, strikes and reports the win', () => {
    const s = field(), army = squad(s, 0, 'infantry', 8, 20, 44);
    s.war[0][1] = s.war[1][0] = true;
    squad(s, 1, 'infantry', 2, 40, 44);
    expect(start(s, 'assault', army, 41, 45).ok).toBe(true);
    // A force already standing together may leave within the first second, so note the opening phase now.
    const seen = new Set<string>([s.ops[0].phase]);
    for (let i = 0; i < 90 && s.ops.length; i++) { run(s, 1); if (s.ops[0]) seen.add(s.ops[0].phase); }
    expect([...seen]).toEqual(['gather', 'march', 'strike', 'done']);
    expect(said(s, 'alan bizim')).toBe(true);
    expect(s.units.every((u) => u.op === 0 && u.pace === 0)).toBe(true);
  });

  it('a pincer sends two halves round opposite sides', () => {
    const s = field(), army = [...squad(s, 0, 'infantry', 4, 20, 44), ...squad(s, 0, 'archer', 4, 20, 46)];
    const wings = planRoutes(s, 'pincer', army, 44, 45);
    expect(wings.map((w) => w.units.length)).toEqual([4, 4]);
    const side = (y: number) => Math.sign(y - 45);
    expect(side(wings[0].route[1].y)).toBe(-side(wings[1].route[1].y));
    expect(wings[0].route.at(-1)).toEqual(wings[1].route.at(-1));
  });

  it('turns back once losses pass the limit, and brings the rest home', () => {
    const s = field(), army = squad(s, 0, 'infantry', 6, 24, 44);
    s.war[0][1] = s.war[1][0] = true;
    squad(s, 1, 'infantry', 14, 38, 42);
    start(s, 'assault', army, 40, 45, 0.3);
    run(s, 60);
    expect(said(s, 'sınır aşıldı')).toBe(true);
  });

  it('a siege pulls down the building it was aimed at', () => {
    const s = field(), army = squad(s, 0, 'infantry', 10, 24, 44);
    s.war[0][1] = s.war[1][0] = true;
    const house = addBuilding(s, 1, 'house', 38, 44, true);
    start(s, 'siege', army, 39, 45);
    run(s, 80);
    expect(s.buildings).not.toContain(house);
  });

  it('marching on a pact partner asks first, exactly like a direct attack', () => {
    const s = field(), army = squad(s, 0, 'infantry', 5, 24, 44), b = s.bases[1];
    s.diplo.pacts[0][1] = s.diplo.pacts[1][0] = { until: 999, endsAt: -1, endedBy: -1, allied: false };
    expect(start(s, 'siege', army, b.x, b.y)).toMatchObject({ ok: false, needsConfirm: true });
    expect(s.ops).toHaveLength(0);
  });

  it('a manual order takes a soldier out, and calling off a guard frees everyone', () => {
    const s = field(), army = squad(s, 0, 'infantry', 5, 30, 44);
    start(s, 'defend', army, 34.5, 45.5);
    issue(s, 0, { type: 'move', units: [army[0].id], x: 20.5, y: 44.5 });
    expect(army[0].op).toBe(0);
    expect(s.ops[0].wings[0].units).not.toContain(army[0].id);
    issue(s, 0, { type: 'recall', op: s.ops[0].id });
    expect(army.every((u) => u.op === 0 && u.stance === 'attack')).toBe(true);
  });

  it('a column marches at the pace of its slowest member', () => {
    const s = field(), army = [...squad(s, 0, 'infantry', 3, 20, 44), ...squad(s, 0, 'cavalry', 3, 20, 46)];
    start(s, 'assault', army, 50, 45);
    expect(army[0].pace).toBe(1);
    expect(army[3].pace).toBeCloseTo(1 / 1.5);
  });

  it('goes for the enemies standing a little way off instead of waiting beside them', () => {
    for (const off of [5, 6, 7]) {
      const s = field(), army = squad(s, 0, 'infantry', 8, 20, 44);
      s.war[0][1] = s.war[1][0] = true;
      squad(s, 1, 'infantry', 2, 41 + off, 44);
      start(s, 'assault', army, 41, 45);
      run(s, 90);
      expect(s.units.some((u) => u.owner === 1), `foes ${off} tiles from the target`).toBe(false);
      expect(said(s, 'alan bizim')).toBe(true);
    }
  });

  it('a siege is not held up by creatures minding their own camp', () => {
    const s = field(), army = squad(s, 0, 'infantry', 10, 24, 44), house = addBuilding(s, 1, 'house', 38, 44, true);
    s.war[0][1] = s.war[1][0] = true;
    s.camps = [{ x: 46.5, y: 45, tier: 1, alive: 2, respawnAt: 0 }];
    for (const b of squad(s, -1, 'beast', 2, 46, 44)) b.camp = 0;
    start(s, 'siege', army, 39, 45);
    run(s, 80);
    expect(s.buildings).not.toContain(house);
  });

  it('besiegers turn on soldiers who come to the rescue', () => {
    const s = field(), army = squad(s, 0, 'infantry', 10, 24, 44);
    s.war[0][1] = s.war[1][0] = true;
    addBuilding(s, 1, 'barracks', 38, 44, true);
    start(s, 'siege', army, 39, 45);
    while (!s.fx.some((f) => f.kind === 'strike' && f.building) && s.time < 60) run(s, 0.1);
    const help = squad(s, 1, 'infantry', 5, 47, 44);
    issue(s, 1, { type: 'attackMove', units: ids(help), x: 39, y: 46 });
    run(s, 40);
    expect(s.units.filter((u) => u.owner === 1)).toHaveLength(0);
    expect(s.units.filter((u) => u.owner === 0).length).toBeGreaterThanOrEqual(8);
  });

  it('gives up on a building nobody can get to', () => {
    const s = field(), army = squad(s, 0, 'infantry', 6, 24, 44);
    s.war[0][1] = s.war[1][0] = true;
    addBuilding(s, 1, 'house', 38, 44, true);
    for (let y = 41; y < 50; y++) for (let x = 35; x < 44; x++) if (x === 35 || y === 41 || x === 43 || y === 49) s.terrain[y * s.w + x] = 1;
    s.mapVersion++;
    start(s, 'siege', army, 39, 45);
    run(s, 240);
    expect(s.ops).toHaveLength(0);
    expect(said(s, 'yol bulamadık')).toBe(true);
  });

  it('attacking an enemy beside an ally\'s house is not a betrayal of the ally', () => {
    const s = field(), army = squad(s, 0, 'infantry', 5, 24, 44);
    addBuilding(s, 2, 'house', 38, 44, true);
    s.diplo.pacts[0][2] = s.diplo.pacts[2][0] = { until: 999, endsAt: -1, endedBy: -1, allied: true };
    s.war[0][1] = s.war[1][0] = true;
    squad(s, 1, 'infantry', 3, 41, 44);
    for (const f of s.fog) f.visible.fill(1);
    expect(start(s, 'assault', army, 40, 45).ok).toBe(true);
    expect(s.ops[0].target).toBe(1);
  });

  it('a refused order leaves the soldiers where they were', () => {
    const s = field(), army = squad(s, 0, 'infantry', 5, 30, 44), farm = addBuilding(s, 0, 'farm', 20, 40, true), theirs = addBuilding(s, 2, 'house', 38, 44, true);
    s.diplo.pacts[0][2] = s.diplo.pacts[2][0] = { until: 999, endsAt: -1, endedBy: -1, allied: true };
    start(s, 'defend', army, 34.5, 45.5);
    expect(issue(s, 0, { type: 'attack', units: ids(army), target: theirs.id, building: true }).ok).toBe(false);
    issue(s, 0, { type: 'assist', units: ids(army), building: farm.id });
    expect(army.every((u) => u.op === s.ops[0].id && u.stance === 'defend')).toBe(true);
  });

  it('counts only the fallen as losses, however many are called away', () => {
    const s = field(), army = squad(s, 0, 'infantry', 12, 20, 44);
    start(s, 'assault', army, 55, 45, 0.5);
    run(s, 6);
    s.units = s.units.filter((u) => !army.slice(0, 3).includes(u));
    run(s, 1);
    issue(s, 0, { type: 'move', units: ids(army.slice(3, 9)), x: 20, y: 50 });
    run(s, 2);
    expect(s.ops[0].phase).toBe('march');
    expect(1 - 3 / s.ops[0].start).toBeCloseTo(0.25);
  });

  it('guards and patrols do not go home because of losses', () => {
    const s = field(), army = squad(s, 0, 'infantry', 6, 20, 44);
    start(s, 'patrol', army, 40, 45, 0.5);
    run(s, 5);
    s.units = s.units.filter((u) => !army.slice(0, 4).includes(u));
    run(s, 5);
    expect(s.ops[0].phase).toBe('march');
  });

  it('runs four operations at most, even when a fifth borrows a soldier from one of them', () => {
    const s = field(), groups = Array.from({ length: 5 }, (_, i) => squad(s, 0, 'infantry', 4, 20 + i * 5, 44));
    for (const g of groups.slice(0, 4)) expect(start(s, 'defend', g, 30, 36).ok).toBe(true);
    expect(start(s, 'defend', [...groups[4], groups[0][0]], 30, 36).ok).toBe(false);
    expect(start(s, 'defend', [...groups[4], ...groups[0]], 30, 36).ok).toBe(true);
  });

  it('the momentum of a charge lasts from the first blow, not from the signal', () => {
    const s = field(), army = squad(s, 0, 'infantry', 6, 24, 44), blows: number[] = [];
    s.war[0][1] = s.war[1][0] = true;
    addBuilding(s, 1, 'towncenter', 38, 44, true);
    start(s, 'siege', army, 39, 45);
    for (let i = 0; i < 600; i++) { run(s, 0.1); for (const f of s.fx) if (f.kind === 'strike' && f.from === army[0].id) blows.push(f.dmg); }
    const plain = Math.min(...blows);
    expect(blows[0] / plain).toBeCloseTo(1.2);
    expect(blows.filter((d) => d > plain * 1.1).length).toBeGreaterThanOrEqual(6);
    expect(blows.at(-1)).toBeCloseTo(plain);
  });
});
