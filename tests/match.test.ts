import { describe, expect, it } from 'vitest';
import { Battles } from '../src/game/battles';
import { Chronicle } from '../src/game/chronicle';
import { Match } from '../src/game/match';
import { issue } from '../src/sim/commands';
import { addUnit } from '../src/sim/state';
import type { Difficulty, Game } from '../src/sim/types';
import { newGame, squad, unitsOf } from './helpers';

/** The real match controller with its picture and sound left out: only decisions, no drawing. */
function control(difficulty: Difficulty): { m: Match; s: Game } {
  const s = newGame(1), nop = () => {}, m = Object.create(Match.prototype);
  s.difficulty = difficulty;
  squad(s, 0, 'infantry', 6, 30, 20);
  Object.assign(m, {
    s, me: 0, stopped: false, thinking: false, speed: 1, acc: 0, nextWatch: Infinity, selUnits: [], selBuilding: 0, placing: null, drawer: '', openRival: -1, openReport: 0,
    plan: null, hint: null, menuOpen: false, resultOpen: false, ask: null, over: false, alerts: new Map(), seenEvents: 0,
    world: { feel: nop, flash: nop, stage: { jump: nop, want: { dist: 20 } }, crew: { actors: new Map() } }, sound: { play: nop }, shell: { toast: nop },
    battles: new Battles(s, 0), chron: new Chronicle(s, 0), hear: nop,
  });
  return { m, s };
}

describe('the clock', () => {
  it('runs again after a plan was left by choosing a building', () => {
    const { m, s } = control('cirak');
    m.selUnits = unitsOf(s, 0, 'villager').map((u) => u.id);
    m.act('plan', '');
    expect(m.paused).toBe(true);
    m.act('build', 'house');
    expect([m.placing, m.plan, m.paused]).toEqual(['house', null, false]);
  });

  it('keeps running while planning on the hardest level, also after a look at the menu', () => {
    const { m } = control('komutan');
    m.act('plan', '');
    expect(m.paused).toBe(false);
    m.act('menu', '');
    expect(m.paused).toBe(true);
    m.act('menu', '');
    expect(m.paused).toBe(false);
  });

  it('runs after a question asked by an operation was answered with yes', () => {
    for (const level of ['cirak', 'komutan'] as const) {
      const { m, s } = control(level);
      s.diplo.pacts[0][1] = s.diplo.pacts[1][0] = { until: 999, endsAt: -1, endedBy: -1, allied: false };
      s.fog[0].explored.fill(1);
      m.act('plan', '');
      m.plan!.target = { ...s.bases[1] };
      m.act('launch', '');
      expect([!!m.ask, m.paused, s.ops.length]).toEqual([true, true, 0]);
      m.act('yes', '');
      expect([m.ask, m.plan, m.paused, s.ops.length]).toEqual([null, null, false, 1]);
    }
  });

  it('lets the player run the game while planning, and remembers a pause of their own', () => {
    const { m } = control('cirak');
    m.act('plan', ''); m.act('pause', '');
    expect(m.paused).toBe(false);
    m.act('menu', ''); m.act('menu', ''); m.act('planoff', '');
    expect(m.paused).toBe(false);
    m.act('pause', ''); m.act('plan', ''); m.act('planoff', '');
    expect(m.paused).toBe(true);
  });
});

describe('the end of a match', () => {
  it('plays the last tick once and writes the report of the last fight', () => {
    const { m, s } = control('cirak');
    issue(s, 0, { type: 'declareWar', on: 1 });
    const x = s.relic.x, y = s.relic.y;
    squad(s, 0, 'infantry', 6, x - 2, y - 3); squad(s, 1, 'infantry', 4, x, y - 3);
    for (let i = 0; i < 400 && m.battles.active.every((b) => b.theirs.lost.size === 0); i++) m.tick(0.1);
    expect(m.battles.active).toHaveLength(1);
    let heard = 0;
    m.world.feel = () => { heard++; };
    s.relic.owner = 0; s.relic.held = 1e6;
    for (let i = 0; i < 50 && s.winner < 0; i++) m.tick(0.1);
    expect(s.winner).toBe(0);
    const ticks = heard, b = m.battles.list[0], dealt = b.mine.dealt;
    for (let i = 0; i < 50; i++) m.tick(0.1);
    expect(heard).toBe(ticks);
    expect(b.mine.dealt).toBe(dealt);
    expect(b.outcome).not.toBeNull();
  });
});

describe('what the battle panel tells', () => {
  it('counts only the enemies the player can see', () => {
    const { m, s } = control('cirak');
    s.units = [];
    issue(s, 0, { type: 'declareWar', on: 1 });
    const x = Math.floor(s.relic.x), y = Math.floor(s.relic.y);
    s.terrain.fill(0); s.mapVersion++;
    const post = addUnit(s, 0, 'infantry', x + 0.5, y + 0.5);
    post.stance = 'hold'; post.hp = 900;
    addUnit(s, 1, 'infantry', x + 1.5, y + 0.5).hp = 900;
    for (const u of squad(s, 1, 'archer', 5, x + 8, y - 2)) u.stance = 'hold';
    for (let i = 0; i < 20; i++) m.tick(0.1);
    expect(m.battles.active[0].theirs.now).toBe(1);
  });
});
