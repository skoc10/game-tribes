import { clsOf } from '../sim/combat';
import { CFG } from '../sim/data';
import { canForm } from '../sim/tactics';
import type { Form, Point, Unit } from '../sim/types';
import { ANSWER } from './lore';

/**
 * What a commander can tell by looking at an enemy force: the shape it stands in and the sides it comes
 * from. It is given only the soldiers in sight, so it never gives away a plan the player could not see.
 */
export function shapeOf(seen: Unit[]): Form {
  const n: Record<Form, number> = { line: 0, wedge: 0, shield: 0, loose: 0 };
  let able = 0;
  for (const u of seen) if (u.form === 'line' || canForm(u.form, clsOf(u))) { able++; if (u.inForm) n[u.form]++; }
  const top = (['wedge', 'shield', 'loose'] as const).reduce((a, b) => (n[b] > n[a] ? b : a));
  return n[top] > CFG.tactics.formNeighbours && n[top] >= able * 0.4 ? top : 'line';
}

/** Soldiers this close to a place have arrived: the side they stand on says nothing about where they came from. */
const ARRIVED = 7;

/** Whether a force closes in on a place from two clearly different sides at once: two groups with open ground between them. */
export function twoSided(seen: Unit[], at: Point): boolean {
  const angles = seen.filter((u) => Math.hypot(u.x - at.x, u.y - at.y) >= ARRIVED).map((u) => Math.atan2(u.y - at.y, u.x - at.x)).sort((a, b) => a - b);
  if (angles.length < 6) return false;
  // Walk round the circle from the widest opening and cut the force wherever nobody stands for a good stretch.
  const gap = (i: number) => (i + 1 < angles.length ? angles[i + 1] - angles[i] : angles[0] + 2 * Math.PI - angles[i]);
  const start = angles.reduce((a, _, i) => (gap(i) > gap(a) ? i : a), 0);
  let run = 0, groups = 0;
  for (let k = 1; k <= angles.length; k++) { run++; if (gap((start + k) % angles.length) > 1) { if (run >= 3) groups++; run = 0; } }
  return groups >= 2;
}

/** What there is to say about an enemy force near the base. */
export interface Sighting { count: number; form: Form; two: boolean; there: boolean }

const SETTLE = 2.5, AGAIN = 5, QUIET = 40;

/**
 * Decides when a neighbour's approach is worth a word. The first over the hill are rarely all of them, so it
 * waits a moment before it counts, and speaks again before the usual silence is over if many more have come
 * into sight or they have taken up a formation.
 */
export class Approach {
  private since = -1; private told = -1e9; private count = 0; private form: Form = 'line';

  look(now: number, seen: Unit[], at: Point): Sighting | null {
    if (seen.length < 2) { this.since = -1; return null; }
    if (this.since < 0) this.since = now;
    const form = shapeOf(seen), quiet = now - this.told;
    const news = seen.length >= this.count * 2 || (form !== 'line' && this.form === 'line');
    if (quiet < QUIET ? !news || quiet < AGAIN : now - this.since < SETTLE) return null;
    this.told = now; this.count = seen.length; this.form = form;
    return { count: seen.length, form, two: twoSided(seen, at), there: seen.reduce((n, u) => n + Math.hypot(u.x - at.x, u.y - at.y), 0) / seen.length < ARRIVED };
  }
}

/** The warning itself. It counts only what is in sight, and says so. */
export function warning(who: string, x: Sighting): string {
  return `${who} ${x.there ? 'üssünde' : 'üssüne geliyor'}: en az ${x.count} asker${x.two ? ', iki yandan' : ''}. ${x.form === 'line' ? 'Savaştasınız!' : `${ANSWER[x.form].seen}: ${ANSWER[x.form].answer}.`}`;
}
