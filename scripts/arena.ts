/**
 * Four-tribe arena: all four peoples in one match, each played by a strategy written by a
 * different author (see docs/arena.md for the strategy format).
 *   npx tsx scripts/arena.ts <strategies.json> [matches=96] [seedBase=20000] [out.json]
 *   ARENA_SET="diplomacy.caravanPerMinute=0" npx tsx scripts/arena.ts ...   (what-if, this run only)
 *
 * Four series are played, because a tribe's win rate alone cannot tell a strong tribe from a
 * well-played one:
 *   own      — each tribe with its own author's strategy
 *   swapped  — the strategies dealt to the tribes at random each match, which separates the
 *              tribe's share of the result from the strategy's
 *   standard — the built-in AI with a random personality per tribe: the tribes alone
 *   shipped  — the built-in AI with the personalities the game gives each tribe by default
 * Seating (who neighbours whom), list position and start corner are drawn afresh every match.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { runMatch, type Seat } from '../src/sim/headless';
import { CFG, RACES as RACE_DATA } from '../src/sim/data';
import type { Personality, Policy, RaceId } from '../src/sim/types';

const RACES: RaceId[] = ['sancak', 'kul', 'yaprak', 'tasocak'];
interface Strategy { author?: string; personality: Personality; policy: Policy; notes?: string }

const [file, matchesArg, seedArg, outFile] = process.argv.slice(2);
// What-if runs: ARENA_SET="diplomacy.caravanPerMinute=0;races.yaprak.unitHp=1" changes values for this run only.
for (const pair of (process.env.ARENA_SET ?? '').split(';').filter(Boolean)) {
  const [path, value] = pair.split('=');
  const keys = path.split('.');
  let node = (keys[0] === 'races' ? RACE_DATA : CFG) as unknown as Record<string, unknown>;
  for (const k of keys.slice(keys[0] === 'races' ? 1 : 0, -1)) node = node[k] as Record<string, unknown>;
  const last = keys[keys.length - 1];
  if (!node || !(last in node)) throw new Error(`unknown setting ${path}`);
  if (typeof node[last] !== 'number' || value === undefined || value.trim() === '' || !Number.isFinite(Number(value)))
    throw new Error(`${path} must be set to a number (it is ${JSON.stringify(node[last])}; got "${value}")`);
  node[last] = Number(value);
}
if (!file) { console.error('usage: arena.ts <strategies.json> [matches] [seedBase] [out.json]'); process.exit(1); }
const strategies = JSON.parse(readFileSync(file, 'utf8')) as Record<RaceId, Strategy>;
const matches = matchesArg === undefined ? 96 : Number(matchesArg), seedBase = seedArg === undefined ? 20000 : Number(seedArg);
if (!Number.isInteger(matches) || matches < 1 || !Number.isInteger(seedBase)) throw new Error('matches and seedBase must be whole numbers');

const clamp = (v: unknown, lo: number, hi: number): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : undefined;
const flag = (v: unknown): boolean | undefined => (typeof v === 'boolean' ? v : undefined);
const oneOf = <T extends string>(v: unknown, options: T[]): T | undefined => (options.includes(v as T) ? (v as T) : undefined);

/** Keeps a strategy inside sane limits, whatever its author wrote. */
function clean(s: Strategy): Strategy {
  const p = (s.policy ?? {}) as Record<string, unknown>, mix = p.mix as Record<string, unknown> | undefined;
  const policy: Policy = {
    villagers: clamp(p.villagers, 5, 30), ageUpVillagers: clamp(p.ageUpVillagers, 5, 30),
    armyPeace: clamp(p.armyPeace, 0, 20), armyWar: clamp(p.armyWar, 4, 45),
    mix: mix ? { infantry: clamp(mix.infantry, 0, 10) ?? 0, archer: clamp(mix.archer, 0, 10) ?? 0, cavalry: clamp(mix.cavalry, 0, 10) ?? 0 } : undefined,
    counter: flag(p.counter), attackArmy: clamp(p.attackArmy, 3, 45), attackEdge: clamp(p.attackEdge, 0.5, 3),
    relicArmy: clamp(p.relicArmy, 3, 45), research: flag(p.research), hunt: flag(p.hunt),
    target: oneOf(p.target, ['weakest', 'strongest']), pacts: oneOf(p.pacts, ['default', 'never', 'always']),
  };
  for (const k of Object.keys(policy) as (keyof Policy)[]) if (policy[k] === undefined) delete policy[k];
  if (s.personality !== 'trader' && s.personality !== 'expander') throw new Error(`personality must be "trader" or "expander", not ${JSON.stringify(s.personality)}`);
  return { ...s, policy };
}
for (const r of RACES) { if (!strategies[r]) throw new Error(`no strategy for ${r}`); strategies[r] = clean(strategies[r]); }

interface Tally { played: number; wins: number; kinds: Record<string, number>; firstOut: number }
const tally = (): Tally => ({ played: 0, wins: 0, kinds: {}, firstOut: 0 });
/** Share with a 95% Wilson interval, which stays sensible at 0 and at small counts. */
const ci = (n: number, d: number): string => {
  if (!d) return '—';
  const z = 1.96, p = n / d, mid = (p + (z * z) / (2 * d)) / (1 + (z * z) / d);
  const half = (z * Math.sqrt((p * (1 - p)) / d + (z * z) / (4 * d * d))) / (1 + (z * z) / d);
  return `%${(100 * p).toFixed(0)} (%${(100 * Math.max(0, mid - half)).toFixed(0)}–${(100 * Math.min(1, mid + half)).toFixed(0)})`;
};

interface SeriesResult { title: string; games: number; undecided: number; minutes: number; byRace: Record<string, Tally>; byStrategy: Record<string, Tally> }

/** A small seeded generator for the draw of seats and pairings; the matches themselves use the game's own. */
function draws(seed: number): () => number {
  let a = (seed ^ 0x9e3779b9) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffled<T>(list: T[], rnd: () => number): T[] {
  const out = list.slice();
  for (let k = out.length - 1; k > 0; k--) { const j = Math.floor(rnd() * (k + 1)); [out[k], out[j]] = [out[j], out[k]]; }
  return out;
}

interface Entry { race: RaceId; strategy: RaceId | null; personality: Personality }

/**
 * lineFor returns the four entries of a match. Who sits in which list position (which decides
 * neighbours, since seats go round a circle) and which corner the circle starts from are drawn
 * afresh for every match, so no tribe keeps the same neighbour, list position or corner.
 */
function series(title: string, lineFor: (i: number, rnd: () => number) => Entry[]): SeriesResult {
  const out: SeriesResult = { title, games: 0, undecided: 0, minutes: 0, byRace: {}, byStrategy: {} };
  for (let i = 0; i < matches; i++) {
    const rnd = draws(seedBase * 7919 + i);
    const order = shuffled(lineFor(i, rnd), rnd);
    const seats: Seat[] = order.map((x) => ({ race: x.race, personality: x.personality, policy: x.strategy ? strategies[x.strategy].policy : undefined }));
    const r = runMatch(seedBase + i, seats, 60, undefined, 'komutan', Math.floor(rnd() * order.length));
    out.games++;
    if (r.winner < 0) out.undecided++; else out.minutes += r.minutes;
    const g = r.game;
    // Whoever lost their last Ana Merkez earliest among those eliminated (not the moment of removal:
    // a rebuild in progress can delay that).
    const fell = order.map((_, p) => (g.players[p].alive ? Infinity : g.players[p].tcLostAt));
    const firstOut = fell.indexOf(Math.min(...fell));
    order.forEach((x, p) => {
      for (const [map, key] of [[out.byRace, x.race], [out.byStrategy, x.strategy ?? x.personality]] as const) {
        const t = (map[key] ??= tally());
        t.played++;
        if (r.winner === p) { t.wins++; t.kinds[r.winKind] = (t.kinds[r.winKind] ?? 0) + 1; }
        if (Number.isFinite(fell[firstOut]) && firstOut === p) t.firstOut++;
      }
    });
  }
  return out;
}

function print(r: SeriesResult): void {
  const decided = r.games - r.undecided;
  console.log(`\n## ${r.title}\n${r.games} maç (tohum ${seedBase}–${seedBase + r.games - 1}); sonuçsuz ${r.undecided}; ortalama süre ${decided ? (r.minutes / decided).toFixed(1) : '—'} dk; beklenen pay %25`);
  for (const [label, map] of [['Halk', r.byRace], ['Strateji', r.byStrategy]] as const) {
    if (Object.keys(map).length < 2) continue;
    console.log(`\n| ${label} | Galibiyet | Pay (%95 aralık) | Harabe / Fetih | İlk elenen |\n|---|---|---|---|---|`);
    for (const k of Object.keys(map).sort()) {
      const t = map[k];
      console.log(`| ${k} | ${t.wins}/${t.played} | ${ci(t.wins, t.played)} | ${t.kinds.relic ?? 0} / ${t.kinds.conquest ?? 0} | ${ci(t.firstOut, t.played)} |`);
    }
  }
}

const DEFAULT: Record<RaceId, Personality> = { sancak: 'trader', tasocak: 'trader', kul: 'expander', yaprak: 'expander' };
const own = series('Kendi stratejisiyle', () => RACES.map((race) => ({ race, strategy: race, personality: strategies[race].personality })));
// Each match deals the four strategies to the four tribes at random, so over the series every
// strategy plays every tribe about equally often and against every mix of the others.
const swapped = series('Stratejiler halklara rastgele dağıtılarak', (_, rnd) => {
  const deal = shuffled(RACES, rnd);
  return RACES.map((race, j) => ({ race, strategy: deal[j], personality: strategies[deal[j]].personality }));
});
const standard = series('Yerleşik yapay zekâ, her halka rastgele kişilik', (_, rnd) => RACES.map((race) => ({ race, strategy: null, personality: (rnd() < 0.5 ? 'trader' : 'expander') as Personality })));
const shipped = series('Yerleşik yapay zekâ, oyundaki varsayılan kişilikler', () => RACES.map((race) => ({ race, strategy: null, personality: DEFAULT[race] })));

console.log(`# Arena — ${file}`);
if (process.env.ARENA_SET) console.log(`Deneme ayarı: ${process.env.ARENA_SET}`);
for (const r of RACES) console.log(`- ${r}: ${strategies[r].personality} ${JSON.stringify(strategies[r].policy)}${strategies[r].notes ? ` — ${strategies[r].notes}` : ''}`);
for (const r of [own, swapped, standard, shipped]) print(r);
if (outFile) {
  const slim = (r: SeriesResult) => ({ ...r, byRace: strip(r.byRace), byStrategy: strip(r.byStrategy) });
  const strip = (m: Record<string, Tally>) => Object.fromEntries(Object.entries(m).map(([k, t]) => [k, { played: t.played, wins: t.wins, kinds: t.kinds, firstOut: t.firstOut }]));
  writeFileSync(outFile, JSON.stringify({ set: process.env.ARENA_SET ?? '', strategies, own: slim(own), swapped: slim(swapped), standard: slim(standard), shipped: slim(shipped) }, null, 2));
}
