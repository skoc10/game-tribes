/**
 * Prints one line per AI match: who won, when, and a hash of the final state. Run it before and after
 * a change that must not touch the rules; identical output means identical matches.
 *
 * With a number (0, 1 or 2) only that line-up is played, so the three can run side by side:
 *   for i in 0 1 2; do npx tsx scripts/fingerprint.ts $i > part$i.txt & done; wait; cat part?.txt
 */
import { runMatch, type Seat } from '../src/sim/headless';

const LINEUPS: Seat[][] = [
  [{ race: 'sancak', personality: 'trader' }, { race: 'kul', personality: 'expander' }],
  [{ race: 'sancak', personality: 'trader' }, { race: 'kul', personality: 'expander' }, { race: 'tasocak', personality: 'trader' }],
  [{ race: 'yaprak', personality: 'expander' }, { race: 'tasocak', personality: 'trader' }, { race: 'kul', personality: 'expander' }, { race: 'sancak', personality: 'trader' }],
];

const only = process.argv[2];
for (const seats of only === undefined ? LINEUPS : [LINEUPS[Number(only)]]) for (const seed of [1, 2, 3, 4]) for (const level of ['komutan', 'cirak'] as const) {
  const r = runMatch(seed, seats, 40, undefined, level);
  let h = 2166136261;
  const mix = (v: number) => { h = Math.imul(h ^ (Math.round(v * 1000) | 0), 16777619) >>> 0; };
  for (const u of r.game.units) { mix(u.id); mix(u.owner); mix(u.x); mix(u.y); mix(u.hp); }
  for (const b of r.game.buildings) { mix(b.id); mix(b.tx); mix(b.ty); mix(b.hp); }
  for (const p of r.game.players) { mix(p.res.food); mix(p.res.wood); mix(p.res.crystal); }
  console.log(`${seats.map((x) => x.race).join('/')} seed ${seed} ${level}: ${r.winner} ${r.winKind || '-'} ${r.minutes.toFixed(2)} ${h.toString(16)}`);
}
