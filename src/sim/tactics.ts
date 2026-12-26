import { CFG, UNITS } from './data';
import type { Form, Game, Unit } from './types';

export interface FormEffect { dealt: number; takenMelee: number; takenRanged: number; speed: number; only?: string[] }
export const CFG_FORMS = CFG.tactics.forms as Record<Form, FormEffect>;
const T = CFG.tactics;
/** Ticks between checks of who stands close enough to count as being in formation. */
const EVERY = 5;

/** Whether soldiers of this class can take part in a formation: archers carry no shields and lead no charge. */
export const canForm = (form: Form, cls: string): boolean => CFG_FORMS[form].only?.includes(cls) ?? true;

/** Whether a soldier belongs to a formation at all. Everyone starts in the plain line, which changes nothing. */
const formed = (u: Unit): boolean => u.form !== 'line' && u.inForm;

/** Multiplier on the damage a unit deals: its formation, and the momentum of a coordinated charge. */
export function dealtBy(s: Game, u: Unit): number {
  return (formed(u) ? CFG_FORMS[u.form].dealt : 1) * (u.charge || s.time < u.surgeUntil ? T.surge : 1);
}

/** The momentum of a charge runs from a soldier's own first blow, so the way to the enemy does not use it up. */
export function spendCharge(s: Game, u: Unit): void {
  if (!u.charge) return;
  u.charge = false;
  u.surgeUntil = s.time + T.surgeSeconds;
}

/** Multiplier on the damage a unit takes from a melee or a ranged blow. */
export function takenBy(u: Unit, ranged: boolean): number {
  if (!formed(u)) return 1;
  const f = CFG_FORMS[u.form];
  return ranged ? f.takenRanged : f.takenMelee;
}

/** Multiplier on walking speed: the formation's own, and the pace of the column the unit marches in. */
export function marchFactor(_s: Game, u: Unit): number {
  return (formed(u) ? CFG_FORMS[u.form].speed : 1) * (u.pace > 0 ? u.pace : 1);
}

/**
 * A formation works only while it really is one: a wedge or a shield wall needs comrades shoulder to
 * shoulder, and a loose order needs room. Soldiers in the plain line are skipped, so this costs an
 * AI army nothing and changes nothing for it.
 */
export function stepTactics(s: Game): void {
  if (s.tick % EVERY !== 0) return;
  for (const u of s.units) {
    if (u.form === 'line' || !canForm(u.form, UNITS[u.type].cls)) { u.inForm = false; continue; }
    const loose = u.form === 'loose', r = loose ? T.looseRadius : T.formRadius;
    let near = 0;
    for (const o of s.units) if (o !== u && o.owner === u.owner && o.form === u.form && (o.x - u.x) ** 2 + (o.y - u.y) ** 2 <= r * r) near++;
    u.inForm = loose ? near <= T.looseMax : near >= T.formNeighbours;
  }
}
