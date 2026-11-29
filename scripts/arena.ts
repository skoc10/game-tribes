/**
 * Four-tribe arena: all four peoples in one match, each played by a strategy written by a
 * different author (see docs/arena.md for the strategy format).
 *   npx tsx scripts/arena.ts <strategies.json> [matches=60] [seedBase=20000] [out.json]
 *   ARENA_SET="diplomacy.caravanPerMinute=0" npx tsx scripts/arena.ts ...   (what-if, this run only)
 *
 * Three series are played, because a tribe's win rate alone cannot tell a strong tribe from a
 * well-played one:
 *   own      — each tribe with its own author's strategy
 *   swapped  — every strategy plays every tribe equally often (a Latin square), which separates
 *              the tribe's share of the result from the strategy's
 *   standard — all four tribes with the same built-in AI: the tribes alone
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { runMatch, type Seat } from '../src/sim/headless';
import { isFighter } from '../src/sim/combat';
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
  if (!(last in node)) throw new Error(`unknown setting ${path}`);
  node[last] = Number(value);
}
if (!file) { console.error('usage: arena.ts <strategies.json> [matches] [seedBase] [out.json]'); process.exit(1); }
const strategies = JSON.parse(readFileSync(file, 'utf8')) as Record<RaceId, Strategy>;
const matches = Number(matchesArg) || 60, seedBase = Number(seedArg) || 20000;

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
  return { ...s, personality: s.personality === 'trader' ? 'trader' : 'expander', policy };
}
for (const r of RACES) { if (!strategies[r]) throw new Error(`no strategy for ${r}`); strategies[r] = clean(strategies[r]); }

interface Tally { played: number; wins: number; kinds: Record<string, number>; place: number; firstOut: number; snap: number[][] }
const tally = (): Tally => ({ played: 0, wins: 0, kinds: {}, place: 0, firstOut: 0, snap: [] });
const ci = (n: number, d: number): string => {
  if (!d) return '—';
  const p = n / d, half = 1.96 * Math.sqrt((p * (1 - p)) / d);
  return `%${(100 * p).toFixed(0)} ±${(100 * half).toFixed(0)}`;
};

interface SeriesResult { title: string; games: number; undecided: number; minutes: number; byRace: Record<string, Tally>; byStrategy: Record<string, Tally> }

/** seatsFor returns, per seat, the tribe and which author's strategy (if any) plays it. */
function series(title: string, seatsFor: (i: number) => { race: RaceId; strategy: RaceId | null; personality: Personality }[]): SeriesResult {
  const out: SeriesResult = { title, games: 0, undecided: 0, minutes: 0, byRace: {}, byStrategy: {} };
  for (let i = 0; i < matches; i++) {
    const line = seatsFor(i);
    // Seat order and start corner both rotate, so no tribe keeps one list position or one corner.
    const order = line.map((_, k) => line[(k + i) % line.length]);
    const seats: Seat[] = order.map((x) => ({ race: x.race, personality: x.personality, policy: x.strategy ? strategies[x.strategy].policy : undefined }));
    const r = runMatch(seedBase + i, seats, 60, undefined, 'komutan', Math.floor(i / line.length) % line.length);
    out.games++;
    if (r.winner < 0) out.undecided++; else out.minutes += r.minutes;
    const g = r.game;
    // Order of elimination: whoever lost their last Ana Merkez earliest placed last.
    const fell = order.map((_, p) => (g.players[p].alive ? Infinity : g.players[p].tcLostAt));
    const firstOut = fell.indexOf(Math.min(...fell));
    order.forEach((x, p) => {
      for (const [map, key] of [[out.byRace, x.race], [out.byStrategy, x.strategy ?? 'standart']] as const) {
        const t = (map[key] ??= tally());
        t.played++;
        if (r.winner === p) { t.wins++; t.kinds[r.winKind] = (t.kinds[r.winKind] ?? 0) + 1; }
        if (Number.isFinite(fell[firstOut]) && firstOut === p) t.firstOut++;
        t.snap.push([
          g.units.filter((u) => u.owner === p && u.type === 'villager').length,
          g.units.filter((u) => u.owner === p && isFighter(u) && u.type !== 'hero').length,
          g.buildings.filter((b) => b.owner === p).length,
        ]);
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
    console.log(`\n| ${label} | Galibiyet | Pay (±%95) | Harabe / Fetih | İlk elenen |\n|---|---|---|---|---|`);
    for (const k of Object.keys(map).sort()) {
      const t = map[k];
      console.log(`| ${k} | ${t.wins}/${t.played} | ${ci(t.wins, t.played)} | ${t.kinds.relic ?? 0} / ${t.kinds.conquest ?? 0} | ${ci(t.firstOut, t.played)} |`);
    }
  }
}

const own = series('Kendi stratejisiyle', () => RACES.map((race) => ({ race, strategy: race, personality: strategies[race].personality })));
// Rotation k gives tribe j the strategy written for tribe j+k; over four rotations every pairing occurs equally.
const swapped = series('Stratejiler halklar arasında döndürülerek', (i) => RACES.map((race, j) => {
  const strategy = RACES[(j + (i % 4)) % 4];
  return { race, strategy, personality: strategies[strategy].personality };
}));
const standard = series('Hepsi aynı yerleşik yapay zekâyla', (i) => RACES.map((race) => ({ race, strategy: null, personality: (i % 2 ? 'trader' : 'expander') as Personality })));

console.log(`# Arena — ${file}`);
if (process.env.ARENA_SET) console.log(`Deneme ayarı: ${process.env.ARENA_SET}`);
for (const r of RACES) console.log(`- ${r}: ${strategies[r].personality} ${JSON.stringify(strategies[r].policy)}${strategies[r].notes ? ` — ${strategies[r].notes}` : ''}`);
for (const r of [own, swapped, standard]) print(r);
if (outFile) {
  const slim = (r: SeriesResult) => ({ ...r, byRace: strip(r.byRace), byStrategy: strip(r.byStrategy) });
  const strip = (m: Record<string, Tally>) => Object.fromEntries(Object.entries(m).map(([k, t]) => [k, { played: t.played, wins: t.wins, kinds: t.kinds, firstOut: t.firstOut }]));
  writeFileSync(outFile, JSON.stringify({ strategies, own: slim(own), swapped: slim(swapped), standard: slim(standard) }, null, 2));
}
