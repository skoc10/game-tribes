import { describe, expect, it } from 'vitest';
import { Battles } from '../src/game/battles';
import { Approach, shapeOf, twoSided, warning } from '../src/game/foe';
import { isFighter } from '../src/sim/combat';
import { CFG } from '../src/sim/data';
import { isVisible, updateFog } from '../src/sim/fog';
import { commonForm } from '../src/sim/formation';
import { runMatch } from '../src/sim/headless';
import { addBuilding, addUnit, createGame } from '../src/sim/state';
import { step } from '../src/sim/step';
import type { Craft, Difficulty, Form, Game, Policy, Unit } from '../src/sim/types';
import { bands, bestForm, choose, craftOf, drill, facing, lastCall, sortie, underway, worthOf } from '../src/sim/warcraft';
import { newGame, run, squad } from './helpers';

const LEVELS: Difficulty[] = ['cirak', 'kasif', 'komutan'];
/** Seat 1 is led by the computer, everyone is at war, and only the soldiers a test places are there. */
function field(difficulty: Difficulty = 'komutan', tactics?: Policy['tactics']): Game {
  const s = createGame({ seed: 5, peaceSeconds: 0, difficulty, players: [{ race: 'sancak', isAI: false }, { race: 'sancak', isAI: true, personality: 'expander', policy: { tactics } }] });
  s.units = s.units.filter((u) => !isFighter(u));
  s.war[0][1] = s.war[1][0] = true;
  return s;
}
/** Two forces some way apart in the open ground beside the ruin, close enough to see each other. */
function facingOff(s: Game, mine: [string, number][], theirs: [string, number][]): Unit[] {
  const x = Math.floor(s.relic.x), y = Math.floor(s.relic.y), out: Unit[] = [];
  mine.forEach(([t, n], i) => out.push(...squad(s, 1, t, n, x - 1 - i, y - 3)));
  theirs.forEach(([t, n], i) => squad(s, 0, t, n, x + 2 + i, y - 3));
  updateFog(s);
  return out;
}
const drilled = (theirs: [string, number][], mine: [string, number][] = [['infantry', 7]]): Form => {
  const s = field(), army = facingOff(s, mine, theirs);
  s.ai[1].nextDrill = 0;
  drill(s, 1, army);
  return commonForm(army);
};

describe('choosing a formation', () => {
  it('answers archers with shields, and swordsmen with a wedge', () => {
    expect(drilled([['archer', 6]])).toBe('shield');
    expect(drilled([['infantry', 6]])).toBe('wedge');
    expect(drilled([['archer', 6]], [['archer', 7]])).toBe('loose');
  });

  it('judges a formation the way the numbers do', () => {
    const s = field(), army = facingOff(s, [['infantry', 6]], [['archer', 6]]), foes = s.units.filter((u) => u.owner === 0 && isFighter(u));
    expect(worthOf(s, 'line', army, foes)).toBe(1);
    expect(worthOf(s, 'shield', army, foes)).toBeCloseTo(CFG.tactics.forms.shield.dealt / CFG.tactics.forms.shield.takenRanged);
    // Good enough is kept: soldiers do not reshuffle over a hair's breadth.
    expect(bestForm(s, army, foes, 'shield')).toBe('shield');
  });

  it('looks only at enemies its own soldiers can see', () => {
    const s = field(), army = facingOff(s, [['infantry', 7]], []);
    const hidden = squad(s, 0, 'archer', 6, 4, 4);
    updateFog(s);
    expect(hidden.some((u) => isVisible(s, 1, u.x, u.y))).toBe(false);
    expect(facing(s, 1, army)).toHaveLength(0);
  });

  it('treats two forces in two places as two', () => {
    const s = field();
    expect(bands([...squad(s, 1, 'infantry', 4, 10, 10), ...squad(s, 1, 'infantry', 5, 40, 40)]).map((b) => b.length)).toEqual([4, 5]);
  });

  it('leaves a handful alone, and leaves everyone alone where tactics are off', () => {
    expect(drilled([['archer', 6]], [['infantry', 3]])).toBe('line');
    const s = field('komutan', false), army = facingOff(s, [['infantry', 7]], [['archer', 6]]);
    expect(craftOf(s, 1)).toBeNull();
    drill(s, 1, army);
    expect(commonForm(army)).toBe('line');
  });

  it('sees a formation through before it takes up another', () => {
    const s = field(), army = facingOff(s, [['infantry', 7]], [['infantry', 6]]);
    drill(s, 1, army);
    expect(commonForm(army)).toBe('wedge');
    s.units = s.units.filter((u) => u.owner !== 0 || !isFighter(u));
    squad(s, 0, 'archer', 6, Math.floor(s.relic.x) + 2, Math.floor(s.relic.y) - 3);
    updateFog(s);
    s.time += 4; drill(s, 1, army);
    expect(commonForm(army)).toBe('wedge');
    s.time += CFG.warcraft.holdForm; drill(s, 1, army);
    expect(commonForm(army)).toBe('shield');
  });

  it('an easier level looks less often', () => {
    const every = LEVELS.map((l) => (CFG.difficulty[l].craft as Craft).drillEvery);
    expect(every[0]).toBeGreaterThan(every[1]);
    expect(every[1]).toBeGreaterThan(every[2]);
    const s = field('cirak'), army = facingOff(s, [['infantry', 7]], [['archer', 6]]);
    s.ai[1].nextDrill = 0;
    drill(s, 1, army);
    expect(s.ai[1].nextDrill).toBeGreaterThanOrEqual(s.time + every[0] - 0.2);
  });
});

describe('operations led by the computer', () => {
  it('besieges a base, and strikes a guarded place from two sides when it has the men', () => {
    const s = field(), craft = craftOf(s, 1)!, tc = s.buildings.find((b) => b.owner === 0)!;
    expect(choose(s, 1, craft, 12, tc.tx, tc.ty, true, false)).toBe('siege');
    expect(choose(s, 1, craft, 12, s.relic.x, s.relic.y, false, true)).toBe('pincer');
    expect(choose(s, 1, craft, 6, s.relic.x, s.relic.y, false, true)).toBe('assault');
    expect(choose(field('cirak'), 1, craftOf(field('cirak'), 1)!, 12, tc.tx, tc.ty, true, false)).toBe('assault');
  });

  it('never starts a war by marching: a neighbour it is at peace with is not a target', () => {
    const s = field(), army = facingOff(s, [['infantry', 8]], [['infantry', 4]]);
    s.war[0][1] = s.war[1][0] = false;
    expect(sortie(s, 1, army, s.relic.x + 4, s.relic.y, false)).toBe(false);
    expect(s.war[1][0]).toBe(false);
    expect(underway(s, 1)).toHaveLength(0);
    s.war[0][1] = s.war[1][0] = true;
    expect(sortie(s, 1, army, s.relic.x + 4, s.relic.y, false)).toBe(true);
    expect(underway(s, 1)).toHaveLength(1);
  });

  it('the easiest level waits a long while between operations and does not know when to turn back', () => {
    const s = field('cirak'), army = facingOff(s, [['infantry', 8]], [['infantry', 4]]);
    expect(sortie(s, 1, army, s.relic.x + 4, s.relic.y, false)).toBe(true);
    expect(s.ai[1].nextOp).toBeGreaterThan(s.time + 300);
    expect(underway(s, 1)[0].lossLimit).toBe(0);
  });

  it('calls its men back from an operation when the base cannot hold without them', () => {
    const s = field(), base = s.bases[1], away = squad(s, 1, 'infantry', 8, Math.floor(s.relic.x), Math.floor(s.relic.y) - 4);
    expect(sortie(s, 1, away, s.relic.x, s.relic.y, false)).toBe(true);
    squad(s, 0, 'infantry', 6, base.x + 4, base.y + 4);
    run(s, 6);
    expect(away.every((u) => u.op === 0)).toBe(true);
  });

  it('breaks off a siege for the relic only when there is just time left to get there', () => {
    const siege = (held: number) => {
      const s = field(), tc = s.buildings.find((b) => b.owner === 0 && b.type === 'towncenter')!, men = squad(s, 1, 'infantry', 8, Math.floor((s.relic.x + tc.tx) / 2), Math.floor((s.relic.y + tc.ty) / 2));
      expect(sortie(s, 1, men, tc.tx + 1.5, tc.ty + 1.5, true)).toBe(true);
      expect(underway(s, 1)[0].kind).toBe('siege');
      Object.assign(s.relic, { owner: 0, held });
      Object.assign(s.ai[1], { goal: 'relic', enemy: 0, nextStrategy: s.time + 400 });
      run(s, 3);
      return men.filter((u) => u.op).length;
    };
    expect(siege(5)).toBe(8);
    expect(siege(CFG.relic.holdToWin - 25)).toBe(0);
  });

  it('knows when it is the last chance to set out', () => {
    const s = field(), far = { x: s.relic.x + 24, y: s.relic.y };
    expect(lastCall(s, [far])).toBe(false);
    s.relic.owner = 0; s.relic.held = CFG.relic.holdToWin - 45;
    expect(lastCall(s, [far])).toBe(true);
    expect(lastCall(s, [s.relic])).toBe(false);
  });

  it('sends raiders only to buildings its people have seen', () => {
    const s = field(), base = s.bases[1], tc = s.buildings.find((b) => b.owner === 0 && b.type === 'towncenter')!;
    const farm = addBuilding(s, 0, 'farm', tc.tx + 5, tc.ty, true);
    squad(s, 1, 'cavalry', 5, base.x + 4, base.y + 4); squad(s, 1, 'infantry', 6, base.x + 4, base.y + 6);
    s.camps.forEach((c) => (c.alive = 0));
    s.fog[1].explored.fill(1);
    Object.assign(s.ai[1], { goal: 'none', nextStrategy: s.time + 400 });
    run(s, 12);
    expect(underway(s, 1)).toHaveLength(0);
    s.ai[1].marks.push(farm.id);
    run(s, 12);
    expect(underway(s, 1).map((o) => [o.kind, o.x, o.y])).toEqual([['raid', farm.tx + 1, farm.ty + 1]]);
  });

  it('knows more on harder levels', () => {
    const [easy, mid, hard] = LEVELS.map((l) => CFG.difficulty[l].craft as Craft);
    expect(easy.ops).toEqual(['assault']);
    expect(mid.ops.length).toBeLessThan(hard.ops.length);
    expect(easy.opEvery).toBeGreaterThan(mid.opEvery);
    expect(mid.opEvery).toBeGreaterThan(hard.opEvery);
    expect(easy.muster).toBeLessThan(hard.muster);
  });

  it('plays whole matches with formations and operations, the same way for the same seed', () => {
    const seats = [{ race: 'sancak', personality: 'trader' }, { race: 'kul', personality: 'expander' }] as const;
    const s = createGame({ seed: 11, players: seats.map((x) => ({ ...x, isAI: true })) }), kinds = new Set<string>(), forms = new Set<Form>();
    while (s.winner < 0 && s.tick < 45 * 60 * CFG.tickRate) {
      step(s);
      // Nobody is ever attacked by an operation without a war.
      for (const o of s.ops) { kinds.add(o.kind); if (o.target >= 0 && o.phase === 'strike') expect(s.war[o.owner][o.target]).toBe(true); }
      if (s.tick % 100 === 0) for (const u of s.units) if (u.owner >= 0 && u.inForm) forms.add(u.form);
    }
    expect(s.winner).toBeGreaterThanOrEqual(0);
    expect(kinds.size).toBeGreaterThan(0);
    expect(forms.size).toBeGreaterThan(0);
    const again = runMatch(11, [...seats]);
    expect([again.winner, again.game.tick]).toEqual([s.winner, s.tick]);
  }, 60000);
});

describe('reading the enemy', () => {
  it('names the shape most of them stand in, and nothing when it is not one', () => {
    const s = newGame(1), group = squad(s, 1, 'infantry', 6, 30, 20);
    expect(shapeOf(group)).toBe('line');
    for (const u of group) u.form = 'wedge';
    // Ordered but not yet drawn up: there is nothing to see.
    expect(shapeOf(group)).toBe('line');
    for (const u of group) u.inForm = true;
    expect(shapeOf(group)).toBe('wedge');
    expect(shapeOf(group.slice(0, 3))).toBe('line');
  });

  it('tells an attack from two sides from a column', () => {
    const s = newGame(1), at = { x: 30, y: 30 }, east = squad(s, 1, 'infantry', 4, 40, 28), west = squad(s, 1, 'infantry', 4, 20, 28);
    expect(twoSided([...east, ...west], at)).toBe(true);
    expect(twoSided([...east, ...squad(s, 1, 'infantry', 4, 42, 28)], at)).toBe(false);
    expect(twoSided([...east, west[0]], at)).toBe(false);
    // Standing all over the base is not coming from two sides.
    expect(twoSided([...squad(s, 1, 'infantry', 4, 33, 28), ...squad(s, 1, 'infantry', 4, 26, 28)], at)).toBe(false);
  });

  it('counts a force once it has come into sight, and speaks again when there is more to say', () => {
    const s = newGame(1), at = { x: 30, y: 30 }, men = squad(s, 1, 'infantry', 12, 40, 28), a = new Approach();
    expect(a.look(100, men.slice(0, 2), at)).toBeNull();
    expect(a.look(103, men.slice(0, 5), at)).toMatchObject({ count: 5, form: 'line', two: false, there: false });
    expect(a.look(110, men.slice(0, 7), at)).toBeNull();
    expect(a.look(112, men, at)?.count).toBe(12);
    for (const u of men) { u.form = 'wedge'; u.inForm = true; }
    const x = a.look(120, men, at)!;
    expect(warning('Külboyları', x)).toBe('Külboyları üssüne geliyor: en az 12 asker. Kama düzenindeler: sert vururlar, oklara zayıflar.');
    expect(a.look(130, men, at)).toBeNull();
    expect(a.look(161, men, at)?.count).toBe(12);
  });

  it('says the enemy struck as one only when it did', () => {
    const told = (charging: number) => {
      const s = newGame(3), w = new Battles(s, 0), x = Math.floor(s.relic.x), y = Math.floor(s.relic.y);
      s.units = s.units.filter((u) => u.owner >= 0 && !isFighter(u));
      squad(s, 0, 'infantry', 4, x - 3, y - 4);
      const foe = squad(s, 1, 'infantry', 8, x + 2, y - 4);
      s.war[0][1] = s.war[1][0] = true;
      foe.forEach((u, i) => { u.order = { kind: 'attackMove', x: x - 3, y: u.y }; if (i < charging) u.surgeUntil = s.time + 60; });
      for (let i = 0; i < 60 * CFG.tickRate && !w.list.some((b) => b.outcome); i++) { step(s); w.watch(); }
      return w.list[0].reasons.some((r) => r.text.startsWith('Rakip ordusunu'));
    };
    expect(told(1)).toBe(false);
    expect(told(8)).toBe(true);
  });

  it('tells the player about the enemy formation while it matters, and credits the archers who punished a wedge', () => {
    const s = newGame(3), w = new Battles(s, 0), x = Math.floor(s.relic.x), y = Math.floor(s.relic.y);
    s.units = s.units.filter((u) => u.owner >= 0 && !isFighter(u));
    const bows = squad(s, 0, 'archer', 9, x - 5, y - 4), foe = squad(s, 1, 'infantry', 6, x + 4, y - 3);
    addUnit(s, 0, 'infantry', x - 3.5, y);
    for (const u of foe) u.form = 'wedge';
    s.war[0][1] = s.war[1][0] = true;
    for (const u of foe) u.order = { kind: 'attackMove', x: x - 5, y: u.y };
    const shapes = new Set<Form>();
    for (let i = 0; i < 60 * CFG.tickRate && !w.list.some((b) => b.outcome); i++) { step(s); w.watch(); for (const b of w.active) shapes.add(b.foeForm); }
    expect(bows.length).toBe(9);
    expect(shapes.has('wedge')).toBe(true);
    expect(w.list[0].pierced).toBeGreaterThan(0);
    expect(w.list[0].reasons.some((r) => r.text.includes('kama'))).toBe(true);
  });
});
