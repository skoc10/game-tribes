import { clsOf, isFighter, maxHp, multiplier, rangeOf } from './combat';
import { CFG, RACES, UNITS } from './data';
import { CFG_FORMS, canForm } from './tactics';
import type { Form, Game, Unit } from './types';

interface Squad { cls: string; hp: number; each: number; damage: number; armor: number; ranged: boolean; form: Form }
export interface Forecast {
  /** Share of the fight in our favour: above 0.5 we are expected to win. */
  edge: number;
  /** Share of each side's strength expected to be left standing. */
  mine: number; theirs: number;
  verdict: 'strong' | 'even' | 'weak';
  /** The single most useful reason, in words. */
  reason: string;
}

function squads(s: Game, units: Unit[]): Squad[] {
  const by = new Map<string, Squad>();
  for (const u of units) {
    if (!isFighter(u)) continue;
    const p = u.owner >= 0 ? s.players[u.owner] : undefined, cls = clsOf(u), form = canForm(u.form, cls) ? u.form : 'line', key = `${cls}:${u.scale}:${form}`;
    let q = by.get(key);
    if (!q) by.set(key, q = {
      cls, hp: 0, each: maxHp(u), form, ranged: rangeOf(s, u) > 0,
      damage: UNITS[u.type].damage * u.scale + (p?.upgrades.includes('weapon1') ? 1 : 0),
      armor: (p?.upgrades.includes('armor1') ? 1 : 0) + (p && cls === 'infantry' ? RACES[p.race].infantryArmor : 0),
    });
    q.hp += u.hp;
  }
  return [...by.values()];
}

const total = (side: Squad[]): number => side.reduce((n, q) => n + Math.max(0, q.hp), 0);
/** Soldiers still able to strike. A wounded soldier hits as hard as a fresh one. */
const heads = (q: Squad): number => (q.hp <= 0 ? 0 : Math.ceil(q.hp / q.each - 1e-6));

/** One exchange of blows: every squad spreads its strikes over the enemy squads by their numbers. */
function volley(from: Squad[], to: Squad[], share: number, meleeShare: number): number[] {
  const out = to.map(() => 0), all = to.reduce((n, q) => n + heads(q), 0);
  if (all === 0) return out;
  for (const a of from) {
    const n = heads(a) * (a.ranged ? share : meleeShare), dealt = a.form === 'line' ? 1 : CFG_FORMS[a.form].dealt;
    to.forEach((d, i) => {
      if (d.hp <= 0) return;
      const taken = d.form === 'line' ? 1 : a.ranged ? CFG_FORMS[d.form].takenRanged : CFG_FORMS[d.form].takenMelee;
      out[i] += n * (heads(d) / all) * Math.max(1, a.damage * multiplier(a.cls, d.cls) * dealt - d.armor) * taken;
    });
  }
  return out;
}

const NAME: Record<string, string> = { infantry: 'piyade', archer: 'okçu', cavalry: 'süvari', hero: 'kahraman', beast: 'yaratık' };
/** "piyadelere", "okçulara": the dative plural follows the vowels of the word. */
const TO: Record<string, string> = { infantry: 'piyadelere', archer: 'okçulara', cavalry: 'süvarilere', hero: 'kahramana', beast: 'yaratıklara' };
const MINE: Record<string, string> = { infantry: 'Piyadelerin', archer: 'Okçuların', cavalry: 'Süvarilerin', hero: 'Kahramanın', beast: 'Yaratıklar' };
const COUNTER_TO: Record<string, string> = { infantry: 'okçu', archer: 'süvari', cavalry: 'piyade' };

function explain(mine: Squad[], theirs: Squad[], edge: number): string {
  // Which pairing weighs most, for us or against us?
  let best = 0, text = '';
  for (const a of mine) for (const b of theirs) {
    const weight = Math.min(a.hp, b.hp), up = multiplier(a.cls, b.cls) - 1, down = multiplier(b.cls, a.cls) - 1;
    if (edge >= 0.5 && up > 0 && weight * up > best) { best = weight * up; text = `${MINE[a.cls]} ${TO[b.cls]} karşı üstün (×${1 + up})`; }
    if (edge < 0.5 && down > 0 && weight * down > best) { best = weight * down; text = `Rakip ${NAME[b.cls]} ${TO[a.cls]} karşı üstün; ${COUNTER_TO[b.cls] ?? 'daha çok asker'} gönder`; }
  }
  if (text) return text;
  const n = mine.reduce((x, q) => x + heads(q), 0), m = theirs.reduce((x, q) => x + heads(q), 0);
  if (n >= m * 1.3) return 'Sayıca üstünsün';
  if (m >= n * 1.3) return 'Sayıca azsın; takviye topla';
  return 'Güçler birbirine yakın';
}

/**
 * Plays the fight out on paper: squads trade blows until one side is gone. Archers open the fight
 * alone while melee closes the distance. A guide for the player, not a promise.
 */
export function forecast(s: Game, us: Unit[], them: Unit[]): Forecast {
  const mine = squads(s, us), theirs = squads(s, them), a0 = total(mine), b0 = total(theirs);
  if (a0 === 0 || b0 === 0) return { edge: a0 > 0 ? 1 : 0, mine: a0 > 0 ? 1 : 0, theirs: b0 > 0 ? 1 : 0, verdict: a0 > 0 ? 'strong' : 'weak', reason: '' };
  const m0 = mine.map((q) => ({ ...q })), t0 = theirs.map((q) => ({ ...q }));
  for (let round = 0; round < 120 && total(mine) > 0 && total(theirs) > 0; round++) {
    const melee = round < 2 ? 0 : 0.9;
    const onThem = volley(mine, theirs, 1, melee), onUs = volley(theirs, mine, 1, melee);
    theirs.forEach((q, i) => (q.hp -= onThem[i]));
    mine.forEach((q, i) => (q.hp -= onUs[i]));
  }
  const left = total(mine) / a0, right = total(theirs) / b0;
  const edge = Math.max(0.02, Math.min(0.98, 0.5 + (left - right) / 2));
  return { edge, mine: left, theirs: right, verdict: edge > 0.6 ? 'strong' : edge < 0.4 ? 'weak' : 'even', reason: explain(m0, t0, edge) };
}

/** Blow cooldown in seconds, for anyone pacing animations by it. */
export const COOLDOWN = CFG.combat.cooldown;
