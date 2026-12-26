import { clsOf, isFighter, rangeOf } from './combat';
import { issue } from './commands';
import { CFG } from './data';
import { pactOf } from './diplomacy';
import { isVisible } from './fog';
import { rivalAt } from './operations';
import { hostile } from './relations';
import { relicCountdown } from './rules';
import { CFG_FORMS, canForm } from './tactics';
import type { Craft, Form, Game, OpKind, Unit } from './types';

/**
 * How a computer-led people fights. It gives the same orders a player can give, answers only the
 * enemies its own people can see, and gets nothing for free: an easier level looks less often and knows fewer operations.
 */
const W = CFG.warcraft;
const FORMS: Form[] = ['line', 'wedge', 'shield', 'loose'];

const dist = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.hypot(a.x - b.x, a.y - b.y);

/** The seat's tactical skill, or null where tactics are switched off. */
export function craftOf(s: Game, me: number): Craft | null {
  const own = s.players[me].policy?.tactics;
  if (own === false) return null;
  return { ...(CFG.difficulty[s.difficulty].craft as Craft), ...own };
}

/** Soldiers standing or marching together, so that two armies in two places are not treated as one. */
export function bands(army: Unit[]): Unit[][] {
  const out: Unit[][] = [];
  let rest = army;
  while (rest.length) {
    const lead = rest[0];
    out.push(rest.filter((u) => dist(u, lead) <= W.bandRadius));
    rest = rest.filter((u) => dist(u, lead) > W.bandRadius);
  }
  return out;
}

/** Enemies a band can see and will have to deal with. Creatures count only once they have turned on it. */
export function facing(s: Game, me: number, band: Unit[]): Unit[] {
  const ours = new Set(band.map((u) => u.id));
  return s.units.filter((o) => isFighter(o) && hostile(s, me, o.owner) && isVisible(s, me, o.x, o.y)
    && (o.owner < 0 ? ours.has(o.target) : band.some((u) => dist(u, o) <= W.sight)));
}

/**
 * What a formation is worth to a band against these enemies: damage dealt over damage taken, averaged over
 * its soldiers. Loose order costs melee soldiers their closed ranks, which the numbers alone do not show.
 */
export function worthOf(s: Game, form: Form, band: Unit[], foes: Unit[]): number {
  const bows = foes.length ? foes.filter((o) => rangeOf(s, o) > 0).length / foes.length : 0, f = CFG_FORMS[form];
  let sum = 0;
  for (const u of band) {
    const cls = clsOf(u);
    if (!canForm(form, cls)) { sum += 1; continue; }
    sum += (f.dealt / (f.takenMelee * (1 - bows) + f.takenRanged * bows)) * (form === 'loose' && cls !== 'archer' ? W.looseMelee : 1);
  }
  return sum / band.length;
}

/** The formation that suits a band best. It keeps the one it has unless another is clearly better. */
export function bestForm(s: Game, band: Unit[], foes: Unit[], now: Form): Form {
  let best = now, top = worthOf(s, now, band, foes) * W.keepForm;
  for (const f of FORMS) { const v = worthOf(s, f, band, foes); if (f !== now && v > top) { best = f; top = v; } }
  return best;
}

/** Every so often each band looks at who stands before it and changes its formation to suit. */
export function drill(s: Game, me: number, army: Unit[]): void {
  const craft = craftOf(s, me), st = s.ai[me];
  if (!craft || craft.drillEvery <= 0 || s.time < st.nextDrill) return;
  st.nextDrill = s.time + craft.drillEvery;
  for (const band of bands(army)) {
    // Too few to stand shoulder to shoulder: a formation would do nothing.
    if (band.length <= CFG.tactics.formNeighbours) continue;
    const foes = facing(s, me, band);
    if (!foes.length && !craft.ready) continue;
    // Soldiers who have only just changed see it through, and the others fall in with them.
    const fresh = band.filter((u) => s.time - (st.formedAt[u.id] ?? -W.holdForm) < W.holdForm);
    const form = fresh.length * 2 >= band.length ? fresh[0].form : bestForm(s, band, foes, band[0].form), change = band.filter((u) => u.form !== form);
    if (change.length && issue(s, me, { type: 'form', units: change.map((u) => u.id), form }).ok) for (const u of change) st.formedAt[u.id] = s.time;
  }
}

/**
 * Whether a rival's watch over the relic will be complete unless men standing at these places set out now.
 * Until then there is time to finish a siege or to wait for the rest of the army.
 */
export function lastCall(s: Game, from: { x: number; y: number }[]): boolean {
  return s.relic.owner >= 0 && relicCountdown(s) <= Math.max(0, ...from.map((p) => dist(p, s.relic))) / W.relicPace + W.relicMargin;
}

/** Operations of this people that are still in the field. */
export const underway = (s: Game, me: number) => s.ops.filter((o) => o.owner === me && o.phase !== 'done');

/** The operation that suits a target: walls call for a siege, a crowd of defenders for blows from two sides. */
export function choose(s: Game, me: number, craft: Craft, size: number, x: number, y: number, walls: boolean, guarded: boolean): OpKind | null {
  const seen = s.units.filter((o) => o.owner >= 0 && isFighter(o) && hostile(s, me, o.owner) && Math.hypot(o.x - x, o.y - y) <= CFG.ops.engageRadius && isVisible(s, me, o.x, o.y)).length;
  if (craft.ops.includes('pincer') && size >= W.pincerArmy && (guarded || seen >= W.pincerFoes)) return 'pincer';
  if (walls && craft.ops.includes('siege')) return 'siege';
  return craft.ops.includes('assault') ? 'assault' : null;
}

/** Sends a group on an operation. False if it cannot be one, and the group should simply march. */
export function sortie(s: Game, me: number, units: Unit[], x: number, y: number, walls: boolean, guarded = false): boolean {
  const craft = craftOf(s, me);
  if (!craft || units.length < CFG.ops.minUnits) return false;
  // Never by accident: an operation is only aimed at people already at war, or at nobody's ground.
  const rival = rivalAt(s, me, x, y);
  if (rival >= 0 && (!s.war[me][rival] || pactOf(s, me, rival))) return false;
  const kind = choose(s, me, craft, units.length, x, y, walls, guarded);
  if (!kind || !issue(s, me, { type: 'launch', kind, units: units.map((u) => u.id), x, y, lossLimit: craft.lossLimit }).ok) return false;
  s.ai[me].nextOp = s.time + craft.opEvery;
  return true;
}
