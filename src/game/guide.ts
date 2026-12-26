import { clsOf, isFighter } from '../sim/combat';
import { agePrereqCount } from '../sim/commands';
import { CFG } from '../sim/data';
import { aiAccepts, pactAllowed, pactOf } from '../sim/diplomacy';
import { isExplored, isVisible } from '../sim/fog';
import { inPeace } from '../sim/relations';
import { idleVillagers, popCap, popUsed } from '../sim/state';
import type { Game } from '../sim/types';
import { shapeOf } from './foe';
import { ANSWER } from './lore';

export interface Goal { id: string; title: string; how: string; why: string; have: number; need: number; done: boolean; show: string }
interface Step { id: string; title: string; how: string; why: string; need: number; count: (s: Game, me: number) => number; show: string }

const built = (s: Game, me: number, type: string): number => s.buildings.filter((b) => b.owner === me && b.type === type && b.progress >= 1).length;
const soldiers = (s: Game, me: number): number => s.units.filter((u) => u.owner === me && isFighter(u) && u.type !== 'hero').length;

/** The road through a first match. Each step names what to do, how, and what it is good for. */
const STEPS: Step[] = [
  { id: 'workers', title: 'Köylülerini çalıştır', how: 'Bir köylü seç, sonra ağaca ya da çalıya sağ tıkla.', why: 'Kaynak olmadan ne ev ne asker olur.', need: 4, show: 'villager', count: (s, me) => s.units.filter((u) => u.owner === me && ['gather', 'farm', 'build'].includes(u.order.kind)).length },
  { id: 'house', title: 'Bir ev kur', how: 'Bir köylü seç, alttaki Ev düğmesine bas, yer seç.', why: 'Her ev 5 kişilik yer açar.', need: 1, show: 'villager', count: (s, me) => built(s, me, 'house') },
  { id: 'farm', title: 'Bir çiftlik kur', how: 'Çalılar biter, çiftlik bitmez. Köylü seç ve Çiftlik kur.', why: 'Kale Çağı için de gerekir.', need: 1, show: 'villager', count: (s, me) => built(s, me, 'farm') },
  { id: 'barracks', title: 'Kışla kur', how: 'Köylü seç, Kışla düğmesine bas.', why: 'Üssünü koruyacak askerler burada yetişir.', need: 1, show: 'villager', count: (s, me) => built(s, me, 'barracks') },
  { id: 'soldiers', title: 'Üç piyade yetiştir', how: 'Kışlayı seç, Piyade düğmesine üç kez bas.', why: 'Üç asker bir düzen kurabilir ve harekâta çıkabilir.', need: 3, show: 'barracks', count: (s, me) => soldiers(s, me) },
  { id: 'scout', title: 'Komşularını bul', how: 'İzciyi seç ve Kendi keşfetsin düğmesine bas.', why: 'Kimin nerede olduğunu bilmeden plan yapılmaz.', need: 1, show: 'scout', count: (s, me) => s.players.filter((p) => p.id !== me && isExplored(s, me, s.bases[p.id].x, s.bases[p.id].y)).length },
  { id: 'pact', title: 'Bir komşuyla pakt yap', how: 'Diplomasi ekranını aç. İlişki 20 olunca pakt teklif et; hediye ilişkiyi yükseltir.', why: 'İki cephede birden savaşmak zordur.', need: 1, show: 'diplomacy', count: (s, me) => s.players.filter((p) => p.id !== me && pactOf(s, me, p.id)).length },
  { id: 'age', title: 'Kale Çağı\'na geç', how: 'İki farklı bina kur, 400 yiyecek ve 200 odun biriktir, Ana Merkez\'den çağ atla.', why: 'Okçu, süvari ve Demirci orada açılır.', need: 2, show: 'towncenter', count: (s, me) => s.players[me].age },
  { id: 'op', title: 'İlk harekâtını planla', how: 'Askerlerini seç, Harekât düğmesine bas (G), hedefi haritada göster.', why: 'Birlikte varan ordu, tek tek varandan güçlüdür.', need: 1, show: 'army', count: (s, me) => s.ops.filter((o) => o.owner === me).length },
  { id: 'relic', title: 'Kadim Harabe\'yi al', how: 'Barış bitince askerlerini haritanın ortasına götür, 20 saniye yalnız kal, sonra 3 dakika nöbet tut.', why: 'Nöbeti tamamlayan maçı kazanır.', need: 1, show: 'relic', count: (s, me) => (s.relic.owner === me ? 1 : 0) },
];

export interface Hint { id: string; text: string; icon: string }

/** The advisor: keeps the list of next steps and, now and then, asks a question instead of giving an order. */
export class Guide {
  private done = new Set<string>();
  private asked = new Map<string, number>();
  private idleSince = -1;
  constructor(private s: Game, private me: number) {}

  /** Marks what has been reached. Returns the steps finished just now. */
  check(): Step[] {
    const fresh = STEPS.filter((x) => !this.done.has(x.id) && x.count(this.s, this.me) >= x.need);
    for (const x of fresh) this.done.add(x.id);
    return fresh;
  }
  get goals(): Goal[] { return STEPS.map((x) => ({ ...x, have: Math.min(x.need, x.count(this.s, this.me)), done: this.done.has(x.id) })); }
  get finished(): number { return this.done.size; }

  /** At most one thought at a time, and never the same one twice in a short while, unless the player asks for it. */
  hint(asked = false): Hint | null {
    if (asked) this.asked.clear();
    const s = this.s, me = this.me, p = s.players[me], say = (id: string, icon: string, text: string, again = 240): Hint | null => {
      if (s.time < (this.asked.get(id) ?? -1)) return null;
      this.asked.set(id, s.time + again);
      return { id, icon, text };
    };
    if (!p.alive || s.winner >= 0) return null;
    const idle = idleVillagers(s, me).length;
    if (idle === 0) this.idleSince = -1; else if (this.idleSince < 0) this.idleSince = s.time;
    if (this.idleSince >= 0 && s.time - this.idleSince > 20) { const h = say('idle', 'idle', `${idle} köylün boş duruyor. En çok hangi kaynağa ihtiyacın var?`, 120); if (h) return h; }
    if (popCap(s, me) > 0 && popCap(s, me) < CFG.popMax && popUsed(s, me) >= popCap(s, me) && !s.buildings.some((b) => b.owner === me && b.type === 'house' && b.progress < 1)) { const h = say('pop', 'pop', 'Nüfus sınırın doldu. Yeni gelenler nerede yaşayacak?', 150); if (h) return h; }
    const seen = new Map<string, number>();
    for (const u of s.units) if (u.owner >= 0 && u.owner !== me && isFighter(u) && u.type !== 'hero' && isVisible(s, me, u.x, u.y)) seen.set(clsOf(u), (seen.get(clsOf(u)) ?? 0) + 1);
    for (const o of s.players) if (o.id !== me && s.war[me][o.id]) {
      const form = shapeOf(s.units.filter((u) => u.owner === o.id && isFighter(u) && isVisible(s, me, u.x, u.y)));
      if (form !== 'line') { const h = say(`form-${form}`, form === 'shield' ? 'shieldform' : form, form === 'wedge' && !s.units.some((u) => u.owner === me && clsOf(u) === 'archer') ? 'Rakip kama düzeninde. Sert vurur ama oklara dayanamaz. Orduna kimi katmak işe yarar?' : ANSWER[form].ask, 300); if (h) return h; }
    }
    const top = [...seen].sort((a, b) => b[1] - a[1])[0];
    if (top && top[1] >= 4) { const h = say(`mass-${top[0]}`, 'eye', { archer: 'Rakibin okçu yığıyor. Okçulara karşı en iyi kim dayanır?', infantry: 'Karşında çok piyade var. Onlara uzaktan kim vurabilir?', cavalry: 'Rakip süvarileri hızlı geliyor. Süvariyi kim durdurur?' }[top[0]] ?? '', 420); if (h?.text) return h; }
    if (s.time > 200) for (const o of s.players) if (o.id !== me && o.alive && !pactOf(s, me, o.id) && pactAllowed(s, me, o.id).ok && aiAccepts(s, o.id, me).ok) { const h = say(`pact-${o.id}`, 'hand', `${o.name} şu an anlaşmaya sıcak bakıyor. Bir pakt sana ne kazandırır?`, 500); if (h) return h; }
    if (p.age < 2 && agePrereqCount(s, me) >= CFG.age2.prereq && p.res.food >= 400 && p.res.wood >= 200 && !s.buildings.some((b) => b.owner === me && b.research)) { const h = say('age', 'up', 'Kale Çağı için her şeyin hazır. Şimdi mi geçersin, yoksa önce asker mi?', 180); if (h) return h; }
    if (inPeace(s) && s.peaceEnd - s.time < 100 && soldiers(s, me) < 4) { const h = say('peace', 'shield', 'Barış bitmek üzere ve az askerin var. Üssünü kim koruyacak?', 1e6); if (h) return h; }
    if (!inPeace(s) && s.relic.owner >= 0 && s.relic.owner !== me && !pactOf(s, me, s.relic.owner)?.allied && s.relic.held > 60) { const h = say('relic', 'relic', `${s.players[s.relic.owner].name} harabede nöbet tutuyor. Onu durdurmak için tek başına mı gidersin, yoksa bir müttefikle mi?`, 200); if (h) return h; }
    if (p.res.crystal > 120 && p.age >= 2 && !p.upgrades.length && !s.buildings.some((b) => b.owner === me && b.type === 'blacksmith')) { const h = say('smith', 'hammer', 'Kristalin birikti. Demirci bütün askerlerini güçlendirir; ona yer var mı?', 400); if (h) return h; }
    return null;
  }
}
