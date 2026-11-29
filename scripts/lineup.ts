/**
 * Measures fixed line-ups of the built-in AI, the way the game seats them.
 *   npx tsx scripts/lineup.ts '<line-ups>' [matches=120] [seedBase=30000] ['<json overrides>']
 * A line-up is tribe/personality per seat, e.g. "sancak/t kul/e tasocak/t"; several are separated by ";".
 * Overrides use dotted keys: {"RACES.tasocak.speed": 1, "CFG.diplomacy.caravanPerMinute": 12}.
 * List position, and with it who neighbours whom, and the start corner are drawn afresh every match.
 */
import { CFG, RACES } from '../src/sim/data';
import { runMatch, type Seat } from '../src/sim/headless';
import type { RaceId } from '../src/sim/types';

const [linesArg, matchesArg, seedArg, overridesArg] = process.argv.slice(2);
if (!linesArg) { console.error('usage: lineup.ts "<tribe/p tribe/p ...>[; ...]" [matches] [seedBase] [overrides]'); process.exit(1); }
const matches = matchesArg === undefined ? 120 : Number(matchesArg), seedBase = seedArg === undefined ? 30000 : Number(seedArg);
// Line-ups take seed blocks of 1000, so more matches than that would make them share seeds.
if (!Number.isInteger(matches) || matches < 1 || matches > 1000 || seedArg === '' || !Number.isInteger(seedBase)) throw new Error('matches (1–1000) and seedBase must be whole numbers');

for (const [key, value] of Object.entries(JSON.parse(overridesArg || '{}') as Record<string, unknown>)) {
  const path = key.split('.');
  if (path[0] !== 'RACES' && path[0] !== 'CFG') throw new Error(`Override "${key}" must start with RACES. or CFG.`);
  let node = (path[0] === 'RACES' ? RACES : CFG) as unknown as Record<string, unknown>;
  for (const part of path.slice(1, -1)) node = (node && typeof node === 'object' ? node[part] : undefined) as Record<string, unknown>;
  const leaf = path[path.length - 1];
  // Only single numbers and switches: replacing a whole object would not reach code that already holds the old one.
  const plain = typeof value === 'number' || typeof value === 'boolean';
  if (!node || typeof node !== 'object' || !Object.hasOwn(node, leaf) || !plain || typeof node[leaf] !== typeof value)
    throw new Error(`Override "${key}" must name an existing number or true/false value and give one of the same kind`);
  node[leaf] = value;
}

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

const share = (n: number, d: number): string => {
  if (!d) return '—';
  const z = 1.96, p = n / d, mid = (p + (z * z) / (2 * d)) / (1 + (z * z) / d);
  const half = (z * Math.sqrt((p * (1 - p)) / d + (z * z) / (4 * d * d))) / (1 + (z * z) / d);
  return `%${(100 * p).toFixed(0)} (${(100 * Math.max(0, mid - half)).toFixed(0)}–${(100 * Math.min(1, mid + half)).toFixed(0)})`;
};

if (overridesArg) console.log(`Deneme ayarı: ${overridesArg}`);
linesArg.split(';').map((l) => l.trim()).filter(Boolean).forEach((text, li) => {
  const line: Seat[] = text.split(/\s+/).map((part) => {
    const [race, p] = part.split('/');
    if (!Object.hasOwn(RACES, race) || (p !== 't' && p !== 'e')) throw new Error(`bad seat "${part}": use tribe/t or tribe/e`);
    return { race: race as RaceId, personality: p === 't' ? 'trader' : 'expander' };
  });
  const wins = line.map(() => 0), first = line.map(() => 0);
  let undecided = 0, relic = 0, minutes = 0, shared = 0;
  for (let i = 0; i < matches; i++) {
    const rnd = draws(seedBase * 7919 + li * 104729 + i);
    const order = line.map((_, k) => k);
    for (let k = order.length - 1; k > 0; k--) { const j = Math.floor(rnd() * (k + 1)); [order[k], order[j]] = [order[j], order[k]]; }
    const r = runMatch(seedBase + li * 1000 + i, order.map((k) => line[k]), 60, undefined, 'komutan', Math.floor(rnd() * line.length));
    const fell = order.map((_, p) => (r.game.players[p].alive ? Infinity : r.game.players[p].tcLostAt));
    const out = fell.indexOf(Math.min(...fell));
    if (Number.isFinite(fell[out])) first[order[out]]++;
    if (r.winner < 0) { undecided++; continue; }
    wins[order[r.winner]]++; minutes += r.minutes;
    // A shared victory counts for both allies, so shares can add up to more than 100%.
    if (r.game.coWinner >= 0) { wins[order[r.game.coWinner]]++; shared++; }
    if (r.winKind === 'relic') relic++;
  }
  const decided = matches - undecided;
  console.log(`${text} | ${line.map((_, k) => share(wins[k], decided)).join(' | ')} | ilk elenen ${first.map((n) => `%${(100 * n / matches).toFixed(0)}`).join(' ')} | Harabe ${relic}/${decided}, ${decided ? (minutes / decided).toFixed(0) : '—'} dk, ortak zafer ${shared}, sonuçsuz ${undecided}`);
});
