/**
 * Does the AI's tactical skill help it? Plays mirror matches (same people, same personality on both sides)
 * in which one side fights with the first setting and the other with the second, seats swapped every match.
 *   npx tsx scripts/duel.ts '<A>' '<B>' [matches=240] [seedBase=40000] [level=komutan] [mirror|game]
 * A setting is the policy's `tactics` as JSON: false = plain line and no operations, {} = the level's own skill,
 * {"ops":["siege"]} = the level's own skill with one thing changed.
 * With "game" the line-up is the one the menu sets up: A sits in the player's seat, both neighbours fight with B.
 * An even share there is a third.
 * Work is spread over the processor's cores; the same arguments always give the same result.
 */
import { fork } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { runMatch, type Seat } from '../src/sim/headless';
import type { Difficulty, Personality, Policy, RaceId } from '../src/sim/types';

const [aArg = '{}', bArg = 'false', matchesArg = '240', seedArg = '40000', level = 'komutan', mode = 'mirror'] = process.argv.slice(2);
const matches = Number(matchesArg), seedBase = Number(seedArg);
if (!Number.isInteger(matches) || matches < 1 || !Number.isInteger(seedBase)) throw new Error('matches and seedBase must be whole numbers');
const RACES: RaceId[] = ['sancak', 'kul', 'yaprak', 'tasocak'], KINDS: Personality[] = ['expander', 'trader'];
interface Row { key: string; won: number; minutes: number; kind: string }

if (process.send) {
  const [part, parts] = process.env.DUEL_PART!.split('/').map(Number), a = JSON.parse(aArg) as Policy['tactics'], b = JSON.parse(bArg) as Policy['tactics'], rows: Row[] = [];
  // The same neighbours the menu picks: the first other people of each personality.
  const neighbours = (race: RaceId): Seat[] => (['trader', 'expander'] as const).map((personality) => ({ race: RACES.find((r) => r !== race && (r === 'kul' || r === 'yaprak' ? 'expander' : 'trader') === personality)!, personality, policy: { tactics: b } }));
  for (let i = part; i < matches; i += parts) {
    // Each pair of matches shares a seed and swaps the seats, so neither corner of the map favours a setting.
    const pair = i >> 1, race = RACES[pair % 4], personality = KINDS[(pair >> 2) % 2], mine = i % 2;
    const seats: Seat[] = mode === 'game' ? [{ race, personality, policy: { tactics: a } }, ...neighbours(race)] : [0, 1].map((k) => ({ race, personality, policy: { tactics: k === mine ? a : b } }));
    const me = mode === 'game' ? 0 : mine, r = runMatch(seedBase + (mode === 'game' ? i : pair), seats, 60, undefined, level as Difficulty, mode === 'game' ? i % 3 : 0);
    rows.push({ key: `${race}/${personality}`, won: r.winner < 0 ? -1 : r.winner === me || r.game.coWinner === me ? 1 : 0, minutes: r.minutes, kind: r.winKind });
  }
  process.send!(rows);
  process.disconnect!();
} else {
  const parts = Math.min(matches, Math.max(1, availableParallelism() - 2));
  const all = (await Promise.all(Array.from({ length: parts }, (_, k) => new Promise<Row[]>((done, fail) => {
    const p = fork(process.argv[1], process.argv.slice(2), { execArgv: process.execArgv, env: { ...process.env, DUEL_PART: `${k}/${parts}` } });
    let rows: Row[] | null = null;
    p.on('message', (m) => { rows = m as Row[]; });
    p.on('exit', (code) => (rows ? done(rows) : fail(new Error(`part ${k} stopped with code ${code}`))));
  })))).flat();
  const share = (rows: Row[]): string => {
    const d = rows.filter((r) => r.won >= 0), n = d.filter((r) => r.won === 1).length, p = d.length ? n / d.length : 0;
    return d.length ? `%${(100 * p).toFixed(0)} (±${(196 * Math.sqrt((p * (1 - p)) / d.length)).toFixed(0)})` : '—';
  };
  const decided = all.filter((r) => r.won >= 0), by = [...new Set(all.map((r) => r.key))].sort();
  console.log(`${level}/${mode} | A ${aArg} — B ${bArg} | A'nın payı ${share(all)} | ${(decided.reduce((n, r) => n + r.minutes, 0) / Math.max(1, decided.length)).toFixed(1)} dk, fetih ${decided.filter((r) => r.kind !== 'relic').length}/${decided.length}, sonuçsuz ${all.length - decided.length}`);
  if (process.env.DUEL_DETAIL) for (const k of by) console.log(`   ${k}: ${share(all.filter((r) => r.key === k))}`);
}
