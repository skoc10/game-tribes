import { CFG_FORMS } from '../sim/tactics';
import type { Form, OpKind, OpPhase, Personality, RaceId, Stance } from '../sim/types';

export interface People { title: string; text: string; perks: [string, string][]; leader: string; advisor: string; note?: string }
export const PEOPLE: Record<RaceId, People> = {
  sancak: { title: 'Sancaklılar', leader: 'Alpagut Bey', advisor: 'Bilge Aysun', text: 'Ovaların dengeli halkı. Anlaşarak büyür.', perks: [['food', 'Çiftlikleri daha verimli'], ['horse', 'Süvarisi ucuz'], ['hand', 'Her pakt için kervan kristal getirir']] },
  kul: { title: 'Külboyları', leader: 'Börteçin Han', advisor: 'Toygar Ata', text: 'Bozkırın kalabalık göçebeleri. Avlanarak büyür.', perks: [['swords', 'Birimleri ucuz ve hızlı çıkar'], ['crystal', 'Kamp temizleyince ganimet alır'], ['torch', 'Binaları kırılgan']] },
  yaprak: { title: 'Yaprakdiller', leader: 'Sırma Hatun', advisor: 'Fısıltı Nine', text: 'Kadim ormanların okçu halkı.', perks: [['bow', 'Okçuları daha uzaktan vurur'], ['wood', 'Odunu hızlı toplar'], ['heart', 'Birimlerinin canı az']], note: 'Deneysel' },
  tasocak: { title: 'Taşocaklılar', leader: 'Demirkan Usta', advisor: 'Kaya Dede', text: 'Dağ içi ocakların sağlam ustaları.', perks: [['shield', 'Piyadesi zırhlı, binaları sağlam'], ['crystal', 'Kristali hızlı toplar'], ['clock', 'Birimleri yavaş, süvarisi pahalı']], note: 'Deneysel' },
};
export const TEMPER: Record<Personality, string> = { '': '', trader: 'Tüccar', expander: 'Yayılmacı' };

/** First names for villagers, so the people at work are somebody. */
const NAMES = 'Ayla,Bora,Ceren,Deniz,Ekin,Fidan,Gökçe,Ilgaz,İpek,Kuzey,Lale,Mete,Nehir,Onur,Pelin,Rüzgâr,Selin,Tuna,Umut,Yaman,Zeynep,Aras,Defne,Efe,Güneş,Işık,Kaan,Mira,Ozan,Pınar,Sarp,Toprak,Yağmur,Çınar,Ömür,Şimal,Alp,Buğra,Damla,Esen'.split(',');
export const nameOf = (id: number): string => NAMES[(Math.imul(id, 2654435761) >>> 0) % NAMES.length];

export const STANCE: Record<Stance, { name: string; icon: string; text: string }> = {
  attack: { name: 'Saldır', icon: 'attack', text: 'Yaklaşan düşmanı kovalar.' },
  defend: { name: 'Savun', icon: 'defend', text: 'Yakınına gelenle dövüşür, sonra yerine döner.' },
  hold: { name: 'Yerini koru', icon: 'hold', text: 'Kıpırdamaz; yalnızca menziline girene vurur.' },
};
const F = CFG_FORMS, pc = (v: number): string => (v > 1 ? `+%${Math.round((v - 1) * 100)}` : `−%${Math.round((1 - v) * 100)}`);
export const FORM: Record<Form, { name: string; icon: string; text: string; use: string }> = {
  line: { name: 'Saf', icon: 'line', text: 'Etkisi yok: ne artı ne eksi.', use: 'Emin olmadığında.' },
  wedge: { name: 'Kama', icon: 'wedge', text: `Verdiği hasar ${pc(F.wedge.dealt)}; oklardan aldığı hasar ${pc(F.wedge.takenRanged)}. Okçular katılmaz.`, use: 'Yakın dövüşte, karşında az okçu varken.' },
  shield: { name: 'Kalkan duvarı', icon: 'shieldform', text: `Oklardan aldığı hasar ${pc(F.shield.takenRanged)}, yakın dövüşten ${pc(F.shield.takenMelee)}; verdiği hasar ${pc(F.shield.dealt)}, hız ${pc(F.shield.speed)}. Yalnızca piyade ve kahraman kurar.`, use: 'Piyaden okçulara karşıyken.' },
  loose: { name: 'Dağınık', icon: 'loose', text: `Oklardan aldığı hasar ${pc(F.loose.takenRanged)}; yakın dövüşten aldığı hasar ${pc(F.loose.takenMelee)}.`, use: 'Karşında çok okçu varken; süvari ve piyadeye karşı değil.' },
};
/** What an enemy formation means, as plain facts: what to do about it is for the player to decide. */
export const ANSWER: Record<Form, { seen: string; answer: string; ask: string }> = {
  line: { seen: '', answer: '', ask: '' },
  wedge: { seen: 'Kama düzenindeler', answer: 'sert vururlar, oklara zayıflar', ask: 'Rakip kama düzeninde. Sert vurur ama oklara dayanamaz. Okçuların nerede durmalı?' },
  shield: { seen: 'Kalkan duvarı kurmuşlar', answer: 'oklara dayanırlar, zayıf vururlar', ask: 'Rakip kalkan duvarı kurmuş. Oklar az işliyor. Onlara başka nasıl yaklaşırsın?' },
  loose: { seen: 'Dağınık düzendeler', answer: 'oklardan korunurlar, yakın dövüşte zayıflar', ask: 'Rakip oklardan korunmak için dağılmış. Yakın dövüşte zayıflar. Kimi gönderirsin?' },
};
export const OP: Record<OpKind, { icon: string; text: string; use: string }> = {
  assault: { icon: 'assault', text: 'Toplanır, hep birlikte yürür ve aynı anda vurur.', use: 'Sayıca üstünken.' },
  pincer: { icon: 'pincer', text: 'Ordu ikiye ayrılır, iki yandan aynı anda vurur.', use: 'Rakip bir yere yığılmışken.' },
  raid: { icon: 'raid', text: 'Dolanarak vurur, yarım dakika sonra geri döner.', use: 'Az askerle rahatsız etmek için.' },
  siege: { icon: 'siege', text: 'Önce askerlerle, sonra binalarla uğraşır; hedefe en yakın binadan başlar.', use: 'Bir üssü yıkmak için.' },
  defend: { icon: 'defendop', text: 'Hedefe yerleşir, gelenle dövüşür, yerine döner.', use: 'Harabe ya da üssün için.' },
  patrol: { icon: 'patrol', text: 'İki nokta arasında gider gelir.', use: 'Geleni erken görmek için.' },
};
export const PHASE: Record<OpPhase, string> = { gather: 'Toplanıyor', march: 'Yürüyor', strike: 'Vuruyor', hold: 'Tutuyor', return: 'Dönüyor', done: 'Bitti' };

/** What each building is for, in one line. */
export const PURPOSE: Record<string, string> = {
  towncenter: 'Halkının kalbi. Köylü ve izci yetiştirir; yıkılırsa oyundan düşersin.', house: 'Nüfus sınırını 5 artırır.', farm: 'Bir köylüyü bitmeyen yiyecekle doyurur.', barracks: 'Piyade yetiştirir.',
  archery: 'Okçu yetiştirir.', stable: 'Süvari yetiştirir.', blacksmith: 'Bütün askerlerini güçlendiren gelişmeler.',
};
export const BEATS: Record<string, string> = { infantry: 'Süvariye üstün, okçuya zayıf.', archer: 'Piyadeye üstün, süvariye zayıf. Uzaktan vurur.', cavalry: 'Okçuya üstün, piyadeye zayıf. Hızlıdır.', scout: 'Savaşmaz; hızlıdır ve uzağı görür.', villager: 'Toplar ve kurar.', hero: 'Savaştıkça seviye atlar; düşerse Ana Merkez\'de geri döner.' };
export const CLS_ICON: Record<string, string> = { infantry: 'shield', archer: 'bow', cavalry: 'horse', hero: 'crown', villager: 'hammer', scout: 'compass', beast: 'torch' };
