import { describe, expect, it } from 'vitest';
import { issue } from '../src/sim/commands';
import { forecast } from '../src/sim/forecast';
import { slots } from '../src/sim/formation';
import { addUnit } from '../src/sim/state';
import type { Form, Game, Unit } from '../src/sim/types';
import { newGame, run } from './helpers';

/** An empty field with two sides at war, so only the soldiers placed by a test matter. */
function field(): Game {
  const s = newGame(1, ['sancak', 'sancak']);
  s.units = []; s.camps = [];
  s.terrain.fill(0);
  s.war[0][1] = s.war[1][0] = true;
  return s;
}
const block = (s: Game, owner: number, type: string, n: number, x: number, y: number): Unit[] =>
  Array.from({ length: n }, (_, i) => addUnit(s, owner, type, x + (i % 2) + 0.5, y + Math.floor(i / 2) + 0.5));
const ids = (units: Unit[]) => units.map((u) => u.id);
const health = (s: Game, owner: number) => s.units.filter((u) => u.owner === owner).reduce((n, u) => n + u.hp, 0);

describe('stances', () => {
  it('a soldier holding its ground never walks after an enemy', () => {
    const s = field(), [u] = block(s, 0, 'infantry', 1, 20, 40), foe = addUnit(s, 1, 'villager', 23.5, 40.5);
    issue(s, 0, { type: 'stance', units: [u.id], stance: 'hold' });
    run(s, 8);
    expect([u.x, u.y]).toEqual([20.5, 40.5]);
    expect(s.units).toContain(foe);
  });

  it('a defender fights what comes near and then returns to its post', () => {
    const s = field(), [u] = block(s, 0, 'infantry', 1, 20, 40);
    issue(s, 0, { type: 'stance', units: [u.id], stance: 'defend' });
    const foe = addUnit(s, 1, 'villager', 23.5, 40.5);
    run(s, 25);
    expect(s.units).not.toContain(foe);
    expect(Math.hypot(u.x - 20.5, u.y - 40.5)).toBeLessThan(1);
  });
});

describe('formations', () => {
  it('gives every shape distinct places', () => {
    for (const form of ['line', 'wedge', 'shield', 'loose'] as Form[]) {
      const places = slots(form, 12).slice(0, 12).map(([r, c]) => `${r},${c}`);
      expect(new Set(places).size, form).toBe(12);
    }
  });

  it('a shield wall loses less to archers than a line, and only while it stands together', () => {
    const under = (form: Form) => {
      const s = field(), wall = block(s, 0, 'infantry', 6, 20, 40);
      for (const u of wall) { u.form = form; u.stance = 'hold'; }
      block(s, 1, 'archer', 4, 26, 40);
      run(s, 6);
      return health(s, 0);
    };
    expect(under('shield')).toBeGreaterThan(under('line'));
    const s = field(), lone = addUnit(s, 0, 'infantry', 20.5, 40.5);
    lone.form = 'shield';
    run(s, 1);
    expect(lone.inForm).toBe(false);
  });

  it('soldiers in the plain line are never changed by the formation rules', () => {
    const s = field(), line = block(s, 0, 'infantry', 6, 20, 40);
    run(s, 2);
    expect(line.every((u) => !u.inForm)).toBe(true);
  });
});

describe('forecast', () => {
  const sides: [string, number, string, number][] = [
    ['archer', 6, 'infantry', 6], ['infantry', 8, 'cavalry', 5], ['cavalry', 5, 'archer', 6],
    ['infantry', 9, 'infantry', 5], ['infantry', 4, 'archer', 9],
  ];
  it.each(sides)('%s x%i against %s x%i: the paper battle names the side that wins the real one', (a, n, b, m) => {
    const s = field(), us = block(s, 0, a, n, 20, 38), them = block(s, 1, b, m, 27, 38);
    const f = forecast(s, us, them);
    issue(s, 0, { type: 'attackMove', units: ids(us), x: 27.5, y: 40.5 });
    issue(s, 1, { type: 'attackMove', units: ids(them), x: 21.5, y: 40.5 });
    run(s, 60);
    expect(f.edge > 0.5).toBe(health(s, 0) > health(s, 1));
    expect(f.reason).not.toBe('');
  });

  it('calls an even fight even: six infantry and six riders fell each other in the same number of blows', () => {
    const s = field(), f = forecast(s, block(s, 0, 'infantry', 6, 20, 38), block(s, 1, 'cavalry', 6, 27, 38));
    expect(f.verdict).toBe('even');
  });
});
