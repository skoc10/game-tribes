import { clsOf } from '../sim/combat';
import { CFG } from '../sim/data';
import { canForm } from '../sim/tactics';
import type { Form, Point, Unit } from '../sim/types';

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

/** Whether a force closes in on a place from two clearly different sides at once. */
export function twoSided(seen: Unit[], at: Point): boolean {
  if (seen.length < 6) return false;
  const lead = seen[0], a0 = Math.atan2(lead.y - at.y, lead.x - at.x);
  const far = seen.filter((u) => { const d = Math.abs(Math.atan2(u.y - at.y, u.x - at.x) - a0); return Math.min(d, 2 * Math.PI - d) > 1.2; });
  return far.length >= 3 && seen.length - far.length >= 3;
}
