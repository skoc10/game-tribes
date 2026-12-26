import { CFG, UNITS } from '../sim/data';
import type { Game } from '../sim/types';
import { faceShot } from '../gfx/portrait';
import { HEX } from '../gfx/world';
import { lostOf } from '../game/battles';
import type { Sample } from '../game/chronicle';
import { PEOPLE } from '../game/lore';
import type { Match } from '../game/match';
import { chart } from './chart';
import { clock, esc, node } from './dom';
import { CSS, short } from './hud';
import { emblem, icon } from './icons';

export type Rite = 'pact' | 'ally' | 'war' | 'betrayal';
const T = CFG.diplomacy;
/** The seat colours, a step darker where a thin line on a dark page needs it (checked for colour-blind readers). */
const SEAT = ['#4a86e4', '#d8483a', '#be9318', '#9a55cf'];

/** A treaty is a moment: two leaders, the terms in plain words, and two seals coming down. */
export function rite(s: Game, kind: Rite, a: number, b: number, sound: (n: 'seal' | 'drum') => void): void {
  document.querySelector('.rite')?.remove();
  const e = node(`rite ${kind}`), who = (p: number, side: string) => `<figure class="${side}" style="--c:${CSS[p]}"><img src="${faceShot(s.players[p].race, 'hero', HEX[p])}" alt=""><figcaption><b>${PEOPLE[s.players[p].race].leader}</b><small>${esc(short(s, p))}</small></figcaption></figure>`;
  const title = { pact: 'Saldırmazlık Paktı', ally: 'Askeri İttifak', war: 'Savaş ilanı', betrayal: 'Bozulan söz' }[kind];
  const terms = {
    pact: [`${T.pactSeconds / 60} dakika birbirinize saldıramazsınız`, 'Süre dolana kadar tutarsanız ikinizin de güvenilirliği artar', 'Habersiz bozan hain damgası taşır'],
    ally: ['Biriniz saldırıya uğrarsa öbürü yardıma gelir', 'Biriniz kazanırsa ikiniz kazanırsınız', `Yardım çağrısına ${T.callSeconds / 60} dakika içinde yanıt verilir`],
    war: ['Askerleriniz artık birbirine saldırabilir', 'Üssünü koru, sonra hedefini seç', 'Yeniden anlaşmak için ilişkiyi onarmak gerekir'],
    betrayal: ['Pakt haber verilmeden çiğnendi', `Hain damgası ${T.traitorSeconds / 60} dakika sürer`, 'Bütün halklar bunu duydu'],
  }[kind];
  const seal = (p: number, n: number) => `<span class="seal s${n}">${emblem(s.players[p].race, CSS[p], 58)}</span>`;
  e.innerHTML = `<div class="sheet"><h2>${title}</h2><div class="two">${who(a, 'l')}<div class="knot">${icon(kind === 'war' || kind === 'betrayal' ? 'swords' : kind === 'ally' ? 'shield' : 'hand', 54)}</div>${who(b, 'r')}</div><ul>${terms.map((t) => `<li>${t}</li>`).join('')}</ul>${kind === 'pact' || kind === 'ally' ? `<div class="seals">${seal(a, 1)}${seal(b, 2)}</div>` : ''}</div>`;
  const good = kind === 'pact' || kind === 'ally';
  if (good) { setTimeout(() => sound('seal'), 750); setTimeout(() => sound('seal'), 1250); } else sound('drum');
  const shut = () => { e.classList.add('gone'); setTimeout(() => e.remove(), 350); };
  e.addEventListener('pointerdown', shut);
  setTimeout(shut, good ? 6000 : 3800);
}

export function confirmHtml(m: Match): string {
  const c = m.ask;
  return c ? `<div class="veil"><div class="ask-card" role="alertdialog" aria-modal="true"><h2>${icon(c.icon, 30)} ${esc(c.title)}</h2><p>${esc(c.text)}</p>${c.points?.length ? `<ul>${c.points.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}<div class="row"><button class="bad" data-act="yes">${esc(c.yes)}</button><button data-act="no">Vazgeç</button></div></div></div>` : '';
}

const KEYS: [string, string][] = [['Sol tık / sürükle', 'Seç'], ['Sağ tık', 'Git, topla, kur, saldır'], ['Shift + sağ tık', 'Saldırarak ilerle'], ['Çift tık', 'Ekrandaki aynı türü seç'], ['Tekerlek', 'Yakınlaş / uzaklaş'], ['W A S D · oklar', 'Kamerayı gezdir'], ['Orta tuş', 'Kamerayı sürükle'], ['Boşluk', 'Duraklat'], ['1–9', 'Alttaki düğmeler'], ['Alt + 1–5', 'Seçimi gruba kaydet'], ['Shift + 1–5', 'Grubu çağır'], ['Q', 'Tüm askerler'], ['H', 'Kahraman'], ['.', 'Boşta köylü'], ['F', 'Seçileni izle'], ['G', 'Harekât masası'], ['T', 'Diplomasi'], ['B', 'Savaş raporları'], ['X', 'Dur'], ['J', 'Danışmana sor']];

export function menuHtml(m: Match): string {
  if (!m.menuOpen) return '';
  const v = m.sound.vol, slide = (k: string, n: string, x: number) => `<label>${n}<input type="range" min="0" max="100" value="${Math.round(x * 100)}" data-vol="${k}" data-keep></label>`, q = m.world.stage.quality;
  return `<div class="veil"><div class="settings"><header>${icon('gear', 24)}<h2>Ayarlar</h2><button class="x" data-act="menu" aria-label="Kapat">${icon('close', 15)}</button></header><div class="cols"><div>
    <h4>Ses</h4>${slide('effects', 'Efektler', v.effects)}${slide('music', 'Müzik', v.music)}${slide('voice', 'Sesli duyurular', v.voice)}
    <h4>Görüntü</h4><div class="seg small">${(['low', 'medium', 'high'] as const).map((k) => `<button class="${q === k ? 'on' : ''}" data-act="quality:${k}">${{ low: 'Hızlı', medium: 'Dengeli', high: 'Güzel' }[k]}</button>`).join('')}</div>
    <label class="check"><input type="checkbox" data-pref="edge" ${m.edge ? 'checked' : ''}> Fare kenara gelince kamera kaysın</label><label class="check"><input type="checkbox" data-pref="guide" ${m.guideOn ? 'checked' : ''}> Sıradaki adımı göster</label>
    <h4>Maç</h4><div class="row"><button data-act="menu">${icon('play', 15)} Oyuna dön</button><button data-act="askleave">Maçtan çık</button></div></div>
    <div><h4>Tuşlar</h4><dl>${KEYS.map(([k, t]) => `<dt>${k}</dt><dd>${t}</dd>`).join('')}</dl></div></div></div></div>`;
}

// --- end of the match ------------------------------------------------------------------------------------------

export function resultHtml(m: Match): string {
  const s = m.s, me = m.me, out = !s.players[me].alive, won = s.winner === me || s.coWinner === me, allyWin = won && s.coWinner >= 0;
  const how = s.winKind === 'relic' ? `Kadim Harabe'yi ${CFG.relic.holdToWin / 60} dakika elinde tuttu.` : 'ayakta kalan son halk oldu.';
  const line = s.winner === me && s.winKind === 'relic' ? `Kadim Harabe'yi ${CFG.relic.holdToWin / 60} dakika elinde tuttun.${s.coWinner >= 0 ? ` Müttefikin ${esc(short(s, s.coWinner))} de kazandı.` : ''}`
    : s.winner === me && s.coWinner < 0 ? 'Ayakta kalan son halk sensin.' : s.winner < 0 ? 'Ana Merkez\'in yıkıldı ve zamanında yenisini kuramadın.' : s.coWinner >= 0 && s.winKind === 'conquest' ? `${esc(short(s, s.winner))} ve ${esc(short(s, s.coWinner))} ayakta kalan son iki halk oldu.` : `${esc(short(s, s.winner))} ${how}${s.coWinner >= 0 ? ` Müttefiki ${esc(short(s, s.coWinner))} de kazandı.` : ''}`;
  const c = m.chron, sm: Sample[] = c.samples, times = sm.map((x) => x.t), rivals = s.players.map((p) => p.id);
  const res = chart({ title: 'Kaynakların', note: 'elindeki miktar, dakikalara göre', times, series: [{ name: 'Yiyecek', css: 'var(--s1)', values: sm.map((x) => x.food) }, { name: 'Odun', css: 'var(--s2)', values: sm.map((x) => x.wood), dash: '6 3' }, { name: 'Kristal', css: 'var(--s3)', values: sm.map((x) => x.crystal), dash: '2 3' }] });
  const army = chart({ title: 'Ordular', note: 'asker sayısı, dakikalara göre', times, series: rivals.map((p) => ({ name: p === me ? 'Sen' : short(s, p), css: SEAT[p], values: sm.map((x) => x.army[p] ?? 0), dash: ['', '6 3', '2 3', '8 3 2 3'][p] })) });
  const done = m.battles.list.filter((b) => b.outcome), fights = { won: done.filter((b) => b.outcome === 'won' || b.outcome === 'held').length, lost: done.filter((b) => b.outcome === 'lost').length }, fell = done.reduce((n, b) => n + lostOf(b.mine), 0);
  const badge = won ? (allyWin ? ['shield', 'Sadık Müttefik', 'Zaferi paylaştın.'] : ['flag', 'Tek Sancak', 'Zafer yalnız senin.']) : null;
  const born = Object.entries(c.trained).map(([k, n]) => `${n} ${UNITS[k].name.toLocaleLowerCase('tr')}`).join(', ');
  return `<div class="veil end"><div class="karne"><div class="khead ${won ? 'won' : 'lost'}">${emblem(s.players[me].race, CSS[me], 74)}<div><h1>${won ? 'Zafer!' : out ? 'Elendin' : 'Maç bitti'}</h1><p>${line} Süre ${clock(s.time)}.</p></div>${badge ? `<div class="badge">${icon(badge[0], 34)}<b>${badge[1]}</b><small>${badge[2]}</small></div>` : ''}</div>
    <h2>Strateji Karnesi</h2><div class="kgrid"><div>${res}${army}</div><div><h4>Dönüm noktaları</h4><ol class="moments">${c.moments.slice(-14).map((x) => `<li class="${x.tone}"><time>${clock(x.t)}</time>${icon(x.icon, 18)}<span>${esc(x.text)}</span></li>`).join('') || '<li><span>Sakin bir maçtı.</span></li>'}</ol>
    <p class="sumup">${done.length ? `${done.length} savaş: ${fights.won} üstünlük, ${fights.lost} yenilgi, ${fell} kayıp.` : 'Hiç savaşmadın.'}${born ? ` Yetiştirdiklerin: ${born}.` : ''}</p></div></div>
    <div class="thought"><img src="${faceShot(s.players[me].race, 'villager', 0x7a5a3a, 4)}" alt=""><div><small>${PEOPLE[s.players[me].race].advisor} soruyor</small><p>${esc(c.question(m.battles))}</p></div></div>
    <div class="row end"><button class="go" data-act="again">${icon('back', 18)} Aynı haritada yeniden dene</button><button data-act="leave">Ana menü</button><button data-act="look0">Haritaya bak</button></div></div></div>`;
}
