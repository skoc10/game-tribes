import { clsOf, isFighter } from '../sim/combat';
import { BUILDINGS, CFG, UNITS } from '../sim/data';
import { isVisible } from '../sim/fog';
import { forecast, type Forecast } from '../sim/forecast';
import { unitById } from '../sim/state';
import type { Form, Game, Unit } from '../sim/types';
import { shapeOf } from './foe';

const JOIN = 10, NEAR = 9, QUIET = 6, SURE = 3;
const ONE: Record<string, string> = { infantry: 'piyade', archer: 'okçu', cavalry: 'süvari', hero: 'kahraman', beast: 'yaratık', villager: 'köylü', scout: 'izci' };
const MANY: Record<string, string> = { infantry: 'piyadeler', archer: 'okçular', cavalry: 'süvariler', hero: 'kahraman', beast: 'yaratıklar', villager: 'köylüler', scout: 'izciler' };
const MINE: Record<string, string> = { infantry: 'Piyadelerin', archer: 'Okçuların', cavalry: 'Süvarilerin', hero: 'Kahramanın' };
const TO: Record<string, string> = { infantry: 'piyadelere', archer: 'okçulara', cavalry: 'süvarilere', hero: 'kahramana' };
const TO_YOURS: Record<string, string> = { infantry: 'piyadelerine', archer: 'okçularına', cavalry: 'süvarilerine', hero: 'kahramanına' };
const COUNTER: Record<string, string> = { infantry: 'okçular', archer: 'süvariler', cavalry: 'piyadeler' };

export interface Side {
  /** Everyone who took part: unit id -> class. */
  men: Map<number, string>;
  lost: Map<string, number>; razed: string[];
  dealt: number; pairs: Map<string, { dmg: number; mult: number }>;
  peak: number; now: number; forms: Map<Form, number>;
  /** Those who struck with the momentum of an operation. */
  surged: Set<number>;
}
export type Outcome = 'won' | 'lost' | 'held' | 'even';
export interface Reason { icon: string; good: boolean; text: string }
export interface Battle {
  id: number; foe: number; x: number; y: number; start: number; last: number; end: number;
  mine: Side; theirs: Side; live: Forecast | null; outcome: Outcome | null; reasons: Reason[]; question: string; place: string; seen: boolean;
  /** The shape the enemy fights in right now, and since when it has looked like another one. */
  foeForm: Form; turning: number;
  /** Damage our archers did to soldiers in a wedge, who stand too close together to dodge. */
  pierced: number;
}

const side = (): Side => ({ men: new Map(), lost: new Map(), razed: [], dealt: 0, pairs: new Map(), peak: 0, now: 0, forms: new Map(), surged: new Set() });
const sum = (m: Map<string, number>): number => [...m.values()].reduce((a, b) => a + b, 0);
export const lostOf = (x: Side): number => sum(x.lost);
const worth = (cls: string): number => { const c = UNITS[cls]?.cost ?? {}; return (c.food ?? 0) + (c.wood ?? 0) + (c.crystal ?? 0) || 60; };

/**
 * Follows the player's own fights from the blows that are struck, tells how they are going, and
 * afterwards says in plain words why they ended the way they did. It only watches.
 */
export class Battles {
  list: Battle[] = [];
  private next = 1;
  onOver: (b: Battle) => void = () => {};
  onStart: (b: Battle) => void = () => {};
  constructor(private s: Game, private me: number) {}

  get active(): Battle[] { return this.list.filter((b) => !b.outcome); }

  /** Call after every simulation tick. */
  watch(): void {
    const s = this.s, me = this.me;
    for (const f of s.fx) {
      if (f.kind === 'strike') {
        if (f.owner !== me && f.toOwner !== me) continue;
        const foe = f.owner === me ? f.toOwner : f.owner, b = this.at(foe, f.tx, f.ty) ?? this.open(foe, f.tx, f.ty);
        b.last = s.time; b.x += (f.tx - b.x) * 0.06; b.y += (f.ty - b.y) * 0.06;
        const from = f.owner === me ? b.mine : b.theirs, to = f.owner === me ? b.theirs : b.mine;
        from.men.set(f.from, f.cls); from.dealt += f.dmg;
        if (!f.building) {
          to.men.set(f.to, f.toCls);
          const k = `${f.cls}>${f.toCls}`, p = from.pairs.get(k) ?? { dmg: 0, mult: f.mult }; p.dmg += f.dmg; from.pairs.set(k, p);
        }
        const u = unitById(s, f.from);
        // A wedge shows in the blows it strikes, the other shapes in the blows they soften.
        if (u?.inForm && u.form === 'wedge') from.forms.set('wedge', (from.forms.get('wedge') ?? 0) + f.dmg);
        const v = f.building ? undefined : unitById(s, f.to);
        if (v?.inForm && (v.form === 'shield' || (v.form === 'loose' && f.ranged))) to.forms.set(v.form, (to.forms.get(v.form) ?? 0) + f.dmg);
        if (f.owner === me && f.ranged && v?.inForm && v.form === 'wedge') b.pierced += f.dmg;
        if (u && u.surgeUntil > s.time) from.surged.add(u.id);
      } else if (f.kind === 'death') {
        for (const b of this.list) if (!b.outcome) for (const x of [b.mine, b.theirs]) if (x.men.has(f.id)) { const c = x.men.get(f.id)!; x.lost.set(c, (x.lost.get(c) ?? 0) + 1); }
      } else if (f.kind === 'razed') {
        const n = BUILDINGS[f.type].size / 2;
        for (const b of this.list) if (!b.outcome && Math.hypot(b.x - f.tx - n, b.y - f.ty - n) < JOIN && (f.owner === me || f.owner === b.foe)) (f.owner === me ? b.mine : b.theirs).razed.push(f.type);
      }
    }
    for (const b of this.list) {
      if (b.outcome) continue;
      if (s.tick % 5 === 0) this.count(b);
      if (s.time - b.last > QUIET) this.close(b);
    }
    if (this.list.length > 60) this.list.splice(0, this.list.length - 60);
  }

  private at(foe: number, x: number, y: number): Battle | undefined { return this.list.find((b) => !b.outcome && b.foe === foe && Math.hypot(b.x - x, b.y - y) < JOIN); }

  private open(foe: number, x: number, y: number): Battle {
    const s = this.s, b: Battle = { id: this.next++, foe, x, y, start: s.time, last: s.time, end: 0, mine: side(), theirs: side(), live: null, outcome: null, reasons: [], question: '', place: this.place(x, y), seen: false, foeForm: 'line', turning: -1, pierced: 0 };
    this.list.push(b); this.count(b); this.onStart(b);
    return b;
  }

  /** Names the spot, so a report can be read without looking at the map. */
  private place(x: number, y: number): string {
    const s = this.s;
    if (Math.hypot(x - s.relic.x, y - s.relic.y) < 9) return 'Kadim Harabe';
    for (const p of s.players) if (Math.hypot(x - s.bases[p.id].x, y - s.bases[p.id].y) < 13) return p.id === this.me ? 'Üssün' : `${p.name.replace(/ \(.*/, '')} üssü`;
    return s.camps.some((c) => Math.hypot(x - c.x, y - c.y) < 9) ? 'Yaratık kampı' : 'Açık arazi';
  }

  private near(b: Battle, owner: number): Unit[] { return this.s.units.filter((u) => u.owner === owner && (isFighter(u) || (owner < 0)) && Math.hypot(u.x - b.x, u.y - b.y) < NEAR); }

  /** The match is decided: every fight still going on ends with it. */
  finish(): void { for (const b of this.active) this.close(b); }

  private count(b: Battle): void {
    // The panel knows no more than the player does: whoever stands in the fog is not counted.
    const us = this.near(b, this.me), them = this.near(b, b.foe).filter((u) => isVisible(this.s, this.me, u.x, u.y));
    for (const [x, list] of [[b.mine, us], [b.theirs, them]] as const) {
      x.now = list.length;
      // Only those who are in the thick of it count as taking part.
      for (const u of list) if (u.target || u.order.kind === 'attack' || b.foe < 0) x.men.set(u.id, clsOf(u));
      x.peak = Math.max(x.peak, list.length);
    }
    // In the press of a fight ranks open and close all the time: only a shape that lasts is worth telling.
    const shape = b.foe >= 0 ? shapeOf(them) : 'line';
    if (shape === b.foeForm) b.turning = -1;
    else if (b.turning < 0 && b.start < this.s.time) b.turning = this.s.time;
    if (shape !== b.foeForm && (b.start === this.s.time || this.s.time - b.turning >= SURE)) { b.foeForm = shape; b.turning = -1; }
    b.live = us.length && them.length ? forecast(this.s, us, them) : null;
  }

  private close(b: Battle): void {
    this.count(b);
    b.end = b.last;
    const mine = lostOf(b.mine), theirs = lostOf(b.theirs), cost = (x: Side) => [...x.lost].reduce((n, [c, k]) => n + worth(c) * k, 0) + x.razed.length * 150;
    const a = cost(b.mine), c = cost(b.theirs);
    // Who held the field is settled by who is really there, seen or not: nobody sees a field they have left.
    const left = this.near(b, b.foe).length;
    if (left === 0 && b.mine.now > 0 && theirs > 0) b.outcome = 'won';
    else if (b.mine.now === 0 && left > 0 && mine > 0) b.outcome = 'lost';
    else if (c > a * 1.4) b.outcome = b.place === 'Üssün' ? 'held' : 'won';
    else if (a > c * 1.4) b.outcome = 'lost';
    else b.outcome = 'even';
    this.explain(b);
    // A single blow in passing is not a battle.
    if (mine + theirs + b.mine.razed.length + b.theirs.razed.length === 0 || b.mine.men.size === 0) { this.list = this.list.filter((o) => o !== b); return; }
    this.onOver(b);
  }

  private explain(b: Battle): void {
    const good = b.outcome === 'won' || b.outcome === 'held', out: (Reason & { weight: number })[] = [];
    const add = (weight: number, icon: string, ok: boolean, text: string) => { if (weight > 0) out.push({ weight, icon, good: ok, text }); };
    const best = (x: Side, up: boolean) => [...x.pairs].filter(([, p]) => (up ? p.mult > 1.1 : p.mult < 0.9)).sort((p, q) => q[1].dmg - p[1].dmg)[0];
    const our = best(b.mine, true), their = best(b.theirs, true), poor = best(b.mine, false);
    if (our && b.mine.dealt > 0) { const [x, y] = our[0].split('>'); add((our[1].dmg / b.mine.dealt) * 1.2, 'sword', true, `${MINE[x] ?? x} ${TO[y] ?? y} karşı üstündü: verdiğin hasarın %${Math.round((our[1].dmg / b.mine.dealt) * 100)}'i buradan geldi.`); }
    if (their && b.theirs.dealt > 0) { const [x, y] = their[0].split('>'); add((their[1].dmg / b.theirs.dealt) * 1.2, 'sword', false, `Rakip ${MANY[x] ?? x} ${TO_YOURS[y] ?? y} üstündü: aldığın hasarın %${Math.round((their[1].dmg / b.theirs.dealt) * 100)}'i buradan geldi.`); }
    if (poor && b.mine.dealt > 0) { const [x, y] = poor[0].split('>'); add((poor[1].dmg / b.mine.dealt) * 0.6, 'sword', false, `${MINE[x] ?? x} ${TO[y] ?? y} karşı zayıftı; vuruşları az iş gördü.`); }
    const m = b.mine.peak, t = b.theirs.peak;
    if (m >= t * 1.3 && t > 0) add(Math.min(1.1, m / t - 0.8), 'pop', true, `Sayıca üstündün: ${m} askere karşı ${t}.`);
    if (t >= m * 1.3 && m > 0) add(Math.min(1.1, t / m - 0.8), 'pop', false, `Sayıca azdın: ${m} askere karşı ${t}.`);
    const FORM_TEXT: Record<string, string> = { wedge: `Kama düzenin vuruşlarını güçlendirdi (+%${Math.round((CFG.tactics.forms.wedge.dealt - 1) * 100)}).`, shield: 'Kalkan duvarın aldığın hasarı azalttı.', loose: 'Dağınık düzen okların etkisini düşürdü.', line: '' };
    for (const [f, d] of b.mine.forms) add(d > 20 ? 0.55 : 0, f === 'shield' ? 'shieldform' : f, true, FORM_TEXT[f]);
    const FOE_TEXT: Record<string, string> = { wedge: `Rakip kama düzeniyle daha sert vurdu (+%${Math.round((CFG.tactics.forms.wedge.dealt - 1) * 100)}).`, shield: 'Rakibin kalkan duvarı vuruşlarını hafifletti; en çok da okları.', loose: 'Rakip dağılıp oklarının etkisini düşürdü.', line: '' };
    for (const [f, d] of b.theirs.forms) add(d > 20 ? 0.5 : 0, f === 'shield' ? 'shieldform' : f, false, FOE_TEXT[f]);
    if (b.mine.dealt > 0) add(b.pierced > 20 ? 0.4 + b.pierced / b.mine.dealt : 0, 'bow', true, `Okçuların rakibin kama düzenini cezalandırdı: oradaki her ok %${Math.round((CFG.tactics.forms.wedge.takenRanged - 1) * 100)} daha etkiliydi.`);
    // One rider with momentum is not an army striking as one: it takes at least half of those who fought.
    const together = (x: Side) => x.surged.size * 2 >= x.men.size;
    if (b.theirs.surged.size >= 5 && together(b.theirs)) add(0.6, 'assault', false, 'Rakip ordusunu toplayıp hep birlikte vurdu; ilk saniyeler bu yüzden ağır geçti.');
    if (b.mine.surged.size >= 3 && together(b.mine)) add(0.75, 'pincer', true, `Harekât düzenli vurdu: ilk saniyelerde hasarın %${Math.round((CFG.tactics.surge - 1) * 100)} arttı.`);
    const hero = [...b.mine.men.values()].includes('hero');
    if (hero) add(b.mine.lost.has('hero') ? 0.5 : 0.35, 'crown', !b.mine.lost.has('hero'), b.mine.lost.has('hero') ? 'Kahramanın düştü; bir süre onsuz kalacaksın.' : 'Kahramanın da savaştı.');
    if (b.mine.razed.length) add(0.9, 'torch', false, `Yıkılan binan: ${b.mine.razed.map((r) => BUILDINGS[r].name).join(', ')}.`);
    if (b.theirs.razed.length) add(0.9, 'torch', true, `Yıktığın bina: ${b.theirs.razed.map((r) => BUILDINGS[r].name).join(', ')}.`);
    out.sort((p, q) => (q.good === good ? 1 : 0) * 2 + q.weight - ((p.good === good ? 1 : 0) * 2 + p.weight));
    b.reasons = out.slice(0, 3).map(({ icon, good: g, text }) => ({ icon, good: g, text }));
    const top = b.outcome === 'lost' ? their?.[0].split('>')[0] : undefined;
    const shape = b.outcome === 'lost' && (b.theirs.forms.get('wedge') ?? 0) > b.theirs.dealt * 0.4;
    b.question = shape && ![...b.mine.men.values()].includes('archer') ? 'Rakip kama düzenindeydi ve hiç okçun yoktu. Bir dahaki sefere yanına kimi alırsın?'
      : top && COUNTER[top] ? `Rakibin ${MANY[top]} seni zorladı. Onlara karşı en iyi kim dayanır?`
      : b.outcome === 'lost' && t > m ? 'Takviye bekleseydin ne değişirdi?'
      : b.outcome === 'lost' ? 'Bu savaştan ne zaman çekilmek iyi olurdu?'
      : b.outcome === 'even' ? 'Bir sonraki karşılaşmada neyi farklı yaparsın?'
      : good && lostOf(b.mine) === 0 ? 'Hiç kayıp vermedin. Hangi kararın bunu sağladı?' : 'Kaybettiklerin olmadan da kazanabilir miydin?';
  }
}

/** "3 piyade, 1 okçu" */
export function tally(m: Map<string, number>): string { return [...m].map(([c, n]) => `${n} ${ONE[c] ?? c}`).join(', ') || 'kayıp yok'; }
export const OUTCOME: Record<Outcome, { text: string; tone: string }> = { won: { text: 'Zafer', tone: 'good' }, held: { text: 'Püskürttün', tone: 'good' }, lost: { text: 'Yenilgi', tone: 'bad' }, even: { text: 'Sonuçsuz', tone: 'mid' } };
