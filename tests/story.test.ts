import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Battles, OUTCOME, lostOf, tally, type Battle } from '../src/game/battles';
import { Chronicle } from '../src/game/chronicle';
import { Guide } from '../src/game/guide';
import { CLS_ICON, FORM, OP, PEOPLE, PHASE, PURPOSE, STANCE, nameOf } from '../src/game/lore';
import { issue } from '../src/sim/commands';
import { BUILDINGS, CFG, RACES } from '../src/sim/data';
import { addBuilding } from '../src/sim/state';
import { step } from '../src/sim/step';
import type { Game, Unit } from '../src/sim/types';
import { chart } from '../src/ui/chart';
import { clock, esc, tip } from '../src/ui/dom';
import { ICON_NAMES } from '../src/ui/icons';
import { freeSite, newGame, squad, unitsOf } from './helpers';

const ids = (l: Unit[]) => l.map((u) => u.id);

/** Two forces meet beside the ruin, watched from seat 0, until the fight is over. */
function fight(mine: [string, number], theirs: [string, number], before: (s: Game, a: Unit[], b: Unit[]) => void = () => {}): { s: Game; list: Battle[]; over: Battle[] } {
  const s = newGame(3), w = new Battles(s, 0), over: Battle[] = [], x = s.relic.x, y = s.relic.y;
  s.units = s.units.filter((u) => u.owner >= 0);
  const a = squad(s, 0, mine[0], mine[1], x - 4, y - 3), b = squad(s, 1, theirs[0], theirs[1], x + 4, y - 3);
  before(s, a, b);
  w.onOver = (z) => over.push(z);
  expect(issue(s, 0, { type: 'declareWar', on: 1 }).ok).toBe(true);
  issue(s, 0, { type: 'attackMove', units: ids(a), x: x + 4, y });
  issue(s, 1, { type: 'attackMove', units: ids(b), x: x - 4, y });
  for (let i = 0; i < 90 * CFG.tickRate && !over.length; i++) { step(s); w.watch(); }
  return { s, list: w.list, over };
}

it('the story of a match is told in order, although a battle is only noted once it is over', () => {
  const s = newGame(1), c = new Chronicle(s, 0);
  c.note(10, 'swords', 'bad', 'savaş'); c.note(40, 'flag', 'good', 'harekât'); c.note(25, 'swords', 'good', 'zafer');
  expect(c.moments.map((m) => m.t)).toEqual([10, 25, 40]);
});

describe('battle reports', () => {
  it('reports one fight once, names the place, counts the fallen and explains a win by the matchup', () => {
    const { s, over } = fight(['cavalry', 8], ['archer', 8]);
    expect(over).toHaveLength(1);
    const b = over[0];
    expect(b.outcome).toBe('won');
    expect(OUTCOME[b.outcome!].tone).toBe('good');
    expect(b.place).toBe('Kadim Harabe');
    expect(b.foe).toBe(1);
    expect(b.theirs.lost.get('archer')).toBe(8);
    expect(lostOf(b.mine)).toBe(8 - unitsOf(s, 0, 'cavalry').length);
    expect(b.reasons.length).toBeGreaterThan(0);
    expect(b.reasons.length).toBeLessThanOrEqual(3);
    expect(b.reasons.some((r) => r.good && r.text.startsWith('Süvarilerin okçulara karşı üstündü'))).toBe(true);
    expect(b.question).toMatch(/\?$/);
  });

  it('explains a defeat from the loser\'s side and asks about the counter', () => {
    const b = fight(['archer', 6], ['cavalry', 9]).over[0];
    expect(b.outcome).toBe('lost');
    expect(b.reasons[0].good).toBe(false);
    expect(b.reasons.some((r) => r.text.includes('Sayıca azdın: 6 askere karşı 9'))).toBe(true);
    expect(b.question).toContain('süvariler');
  });

  it('gives a formation its share of the credit only when one was used', () => {
    const wedge = fight(['infantry', 10], ['infantry', 6], (s, a) => { expect(issue(s, 0, { type: 'form', units: ids(a), form: 'wedge' }).ok).toBe(true); }).over[0];
    const plain = fight(['infantry', 10], ['infantry', 6]).over[0];
    const said = (b: Battle) => b.reasons.some((r) => r.icon === 'wedge');
    expect(said(wedge)).toBe(true);
    expect(said(plain)).toBe(false);
    expect(plain.reasons.some((r) => r.text.includes('Sayıca üstündün: 10 askere karşı 6'))).toBe(true);
  });

  it('only watches: a match with a reporter runs exactly like one without', () => {
    const play = (watched: boolean) => {
      const s = newGame(5), w = new Battles(s, 0), c = new Chronicle(s, 0), g = new Guide(s, 0);
      const a = squad(s, 0, 'infantry', 6, s.relic.x - 4, s.relic.y), b = squad(s, 1, 'archer', 6, s.relic.x + 4, s.relic.y);
      issue(s, 0, { type: 'attack', units: ids(a), target: b[0].id, building: false });
      for (let i = 0; i < 40 * CFG.tickRate; i++) { step(s); if (watched) { w.watch(); c.watch(); g.check(); g.hint(); } }
      return JSON.stringify([s.time, s.units.map((u) => [u.id, u.x, u.y, u.hp]), s.players.map((p) => p.res), s.diplo.relation]);
    };
    expect(play(true)).toBe(play(false));
  });

  it('writes a tally in words', () => {
    expect(tally(new Map([['infantry', 3], ['archer', 1]]))).toBe('3 piyade, 1 okçu');
    expect(tally(new Map())).toBe('kayıp yok');
  });
});

describe('the match summary', () => {
  it('samples the match every five seconds and counts who was trained', () => {
    const s = newGame(2), c = new Chronicle(s, 0);
    const at = freeSite(s, 0, 'barracks');
    const b = addBuilding(s, 0, 'barracks', at.tx, at.ty, true);
    s.players[0].res.food = 500; s.players[0].res.wood = 500;
    expect(issue(s, 0, { type: 'train', building: b.id, unit: 'infantry' }).ok).toBe(true);
    for (let i = 0; i < 60 * CFG.tickRate; i++) { step(s); c.watch(); }
    expect(c.samples).toHaveLength(12);
    expect(c.trained.infantry).toBe(1);
    expect(c.samples.at(-1)!.army[0]).toBeGreaterThan(0);
  });

  it('asks one question about what stood out', () => {
    const s = newGame(2), c = new Chronicle(s, 0), w = new Battles(s, 0);
    expect(c.question(w)).toContain('?');
    const quiet = { food: 200, wood: 200, crystal: 0, pop: 5, army: [0, 0, 0], idle: 0, full: false };
    for (let t = 5; t <= 600; t += 5) c.samples.push({ ...quiet, t, food: t > 240 && t <= 420 ? 5 : 200 });
    expect(c.question(w)).toBe('4. dakikada yiyeceğin bitti ve 3 dakika az kaldı. O sırada köylülerin neredeydi?');
    s.diplo.trust[0] = 10; c.samples.length = 0;
    expect(c.question(w)).toContain('Güvenilirliğin düştü');
  });

  it('draws a chart that survives short, flat and long matches', () => {
    const series = (n: number, v: number) => [{ name: 'A <b>', css: '#fff', values: Array(n).fill(v) }];
    expect(chart({ title: 'kısa', note: '', times: [5], series: series(1, 3) })).toContain('Çizecek kadar uzun sürmedi');
    for (const [n, v] of [[3, 0], [2000, 12345]]) {
      const html = chart({ title: 'x', note: '', times: Array.from({ length: n }, (_, i) => (i + 1) * 5), series: series(n, v) });
      expect(html).not.toMatch(/NaN|Infinity|undefined/);
      expect(html).toContain('A &lt;b&gt;');
      expect(html).toContain('<table>');
    }
  });
});

describe('the guide', () => {
  it('walks through the first match and ticks steps off once', () => {
    const s = newGame(1), g = new Guide(s, 0);
    expect(g.goals).toHaveLength(10);
    expect(g.check().map((x) => x.id)).not.toContain('house');
    const at = freeSite(s, 0, 'house');
    addBuilding(s, 0, 'house', at.tx, at.ty, true);
    expect(g.check().map((x) => x.id)).toContain('house');
    expect(g.check().map((x) => x.id)).not.toContain('house');
    expect(g.goals.find((x) => x.id === 'house')!.done).toBe(true);
  });

  it('asks questions, and does not nag', () => {
    const s = newGame(1), g = new Guide(s, 0);
    let said = 0;
    for (let i = 0; i < 60 * CFG.tickRate; i++) { step(s); const h = g.hint(); if (h) { said++; expect(h.text).toContain('?'); } }
    expect(said).toBeGreaterThan(0);
    expect(said).toBeLessThan(4);
    expect(g.hint(true)).not.toBeNull();
  });
});

describe('words and signs', () => {
  it('has a text for every people, building, order and phase', () => {
    for (const r of Object.keys(RACES)) expect(PEOPLE[r as keyof typeof PEOPLE].leader.length).toBeGreaterThan(2);
    for (const b of Object.keys(BUILDINGS)) expect(PURPOSE[b], b).toBeTruthy();
    for (const f of Object.keys(CFG.tactics.forms)) expect(FORM[f as keyof typeof FORM], f).toBeTruthy();
    expect(Object.keys(PHASE).sort()).toEqual(['done', 'gather', 'hold', 'march', 'return', 'strike']);
    expect(nameOf(7)).toBe(nameOf(7));
  });

  it('uses only signs that exist, so none falls back to a question mark', () => {
    const used = new Set<string>([...Object.values(CLS_ICON), ...Object.values(FORM).map((x) => x.icon), ...Object.values(STANCE).map((x) => x.icon), ...Object.values(OP).map((x) => x.icon), ...Object.values(PEOPLE).flatMap((p) => p.perks.map((k) => k[0]))]);
    for (const dir of ['src/ui', 'src/game']) for (const f of readdirSync(dir)) if (f.endsWith('.ts')) {
      const text = readFileSync(`${dir}/${f}`, 'utf8');
      for (const re of [/\bicon\('([a-z0-9]+)'/g, /\bicon: '([a-z0-9]+)'/g, /\btoast\([^\n]*?, '([a-z0-9]+)'(?:, '|\))/g, /\bsay\('[^']+', '([a-z0-9]+)'/g]) for (const m of text.matchAll(re)) used.add(m[1]);
    }
    expect(used.size).toBeGreaterThan(30);
    expect([...used].filter((n) => !ICON_NAMES.includes(n))).toEqual([]);
  });

  it('escapes what goes into the page', () => {
    expect(esc('<a "b" & c>')).toBe('&lt;a &quot;b&quot; &amp; c&gt;');
    expect(tip('A "b"', '<i>')).not.toMatch(/<i>/);
    expect(clock(125.9)).toBe('2:05');
  });
});
