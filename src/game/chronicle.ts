import { isFighter } from '../sim/combat';
import { CFG, UNITS } from '../sim/data';
import { idleVillagers, popCap, popUsed } from '../sim/state';
import type { Game } from '../sim/types';
import type { Battles } from './battles';

export interface Sample { t: number; food: number; wood: number; crystal: number; pop: number; army: number[]; idle: number; full: boolean }
export interface Moment { t: number; icon: string; tone: 'good' | 'bad' | 'mid'; text: string }
const EVERY = 5;

/** Keeps the story of a match for the report card at its end. Stays on this device. */
export class Chronicle {
  samples: Sample[] = [];
  moments: Moment[] = [];
  private seen = new Set<string>();
  trained: Record<string, number> = {};
  constructor(private s: Game, private me: number) {}

  note(t: number, icon: string, tone: Moment['tone'], text: string, once = ''): void {
    if (once) { if (this.seen.has(once)) return; this.seen.add(once); }
    // A battle is noted when it ends but told from when it began, so it may belong before the last entry.
    let i = this.moments.length;
    while (i > 0 && this.moments[i - 1].t > t) i--;
    this.moments.splice(i, 0, { t, icon, tone, text });
  }

  watch(): void {
    const s = this.s, p = s.players[this.me];
    for (const f of s.fx) if (f.kind === 'spawn' && f.owner === this.me) this.trained[f.type] = (this.trained[f.type] ?? 0) + 1;
    if (s.tick % (EVERY * CFG.tickRate) !== 0) return;
    const army = s.players.map(() => 0);
    for (const u of s.units) if (u.owner >= 0 && isFighter(u) && u.type !== 'hero') army[u.owner] += UNITS[u.type].pop;
    this.samples.push({ t: s.time, food: p.res.food, wood: p.res.wood, crystal: p.res.crystal, pop: popUsed(s, this.me), army, idle: idleVillagers(s, this.me).length, full: popUsed(s, this.me) >= popCap(s, this.me) && popCap(s, this.me) < CFG.popMax });
  }

  /** Seconds spent with a condition true, and when the longest stretch began. */
  private stretch(test: (x: Sample) => boolean): { total: number; from: number; longest: number } {
    let total = 0, from = 0, longest = 0, run = 0, start = 0;
    for (const x of this.samples) {
      if (test(x)) { if (run === 0) start = x.t; run += EVERY; total += EVERY; if (run > longest) { longest = run; from = start; } } else run = 0;
    }
    return { total, from, longest };
  }

  /** One question worth thinking about, drawn from what actually happened. No marks, no lesson. */
  question(battles: Battles): string {
    const min = (t: number) => `${Math.max(1, Math.round(t / 60))}. dakikada`, won = this.s.winner === this.me || this.s.coWinner === this.me;
    const long = (n: number) => (n < 90 ? `${Math.round(n)} saniye` : `${Math.round(n / 60)} dakika`);
    const starved = this.stretch((x) => x.t > 90 && x.food < 40), idle = this.stretch((x) => x.idle >= 2), full = this.stretch((x) => x.full), rich = this.stretch((x) => x.food + x.wood > 1500);
    const lost = battles.list.filter((b) => b.outcome === 'lost').sort((a, b) => b.mine.men.size - a.mine.men.size)[0];
    const pick: [number, string][] = [
      [starved.longest / 45, `${min(starved.from)} yiyeceğin bitti ve ${long(starved.longest)} az kaldı. O sırada köylülerin neredeydi?`],
      [full.longest / 60, `${min(full.from)} nüfus sınırın doldu ve ${long(full.longest)} öyle kaldı. Yeni bir ev neyi değiştirirdi?`],
      [idle.longest / 60, `${min(idle.from)} köylülerin bir süre boş kaldı. Onlara hangi işi verirdin?`],
      [rich.longest / 100, `${min(rich.from)} çok kaynağın birikmişti. Onu neye harcasaydın maç nasıl giderdi?`],
      [lost ? 1.4 : 0, lost ? `${min(lost.start)} ${lost.place.toLocaleLowerCase('tr')} çevresinde yenildin. ${lost.question}` : ''],
      [this.s.diplo.trust[this.me] < 40 ? 1.6 : 0, 'Güvenilirliğin düştü ve komşuların bunu gördü. Hangi kararın bunu başlattı?'],
      [won ? 0.9 : 0.5, won ? 'Kazandın. Maçı hangi an senin yaptı?' : 'Aynı haritada yeniden başlasan ilk beş dakikada neyi değiştirirdin?'],
    ];
    return pick.sort((a, b) => b[0] - a[0])[0][1];
  }
}
