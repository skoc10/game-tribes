import { clsOf, isFighter, maxHp, rangeOf } from '../sim/combat';
import { agePrereqCount } from '../sim/commands';
import { BUILDINGS, CFG, RACES, TECHS, UNITS, canAfford, techCost, unitCost } from '../sim/data';
import { commonForm } from '../sim/formation';
import { inPeace } from '../sim/relations';
import { relicCountdown } from '../sim/rules';
import { canForm } from '../sim/tactics';
import { buildingById, idleVillagers, popCap, popUsed, unitById } from '../sim/state';
import { T_BUSH, T_CRYSTAL, T_TREE, type Building, type Cost, type Form, type Game, type Stance, type Unit } from '../sim/types';
import { faceShot, houseShot, unitShot } from '../gfx/portrait';
import { HEX } from '../gfx/world';
import { lostOf } from '../game/battles';
import { ANSWER, BEATS, FORM, PEOPLE, PHASE, PURPOSE, STANCE, nameOf } from '../game/lore';
import type { Match } from '../game/match';
import { OP_NAME } from '../sim/operations';
import { clock, esc, tip } from './dom';
import { emblem, icon } from './icons';

export const CSS = HEX.map((c) => '#' + c.toString(16).padStart(6, '0'));
const KIND = ['food', 'wood', 'crystal'] as const;
const KIND_NAME = { food: 'Yiyecek', wood: 'Odun', crystal: 'Kristal' };
export const short = (s: Game, p: number): string => s.players[p].name.replace(/ \(.*/, '');

export function costHtml(cost: Cost, have?: { food: number; wood: number; crystal: number }): string {
  const out = KIND.filter((k) => cost[k]).map((k) => `<span class="cost ${have && have[k] < cost[k]! ? 'lack' : ''}">${icon(k, 14)}${cost[k]}</span>`);
  return out.length ? out.join('') : '<span class="cost">ücretsiz</span>';
}
export const costWords = (cost: Cost): string => KIND.filter((k) => cost[k]).map((k) => `${cost[k]} ${KIND_NAME[k].toLocaleLowerCase('tr')}`).join(', ');
const bar = (f: number, cls = ''): string => `<i class="bar ${cls}"><b style="width:${Math.round(Math.max(0, Math.min(1, f)) * 100)}%"></b></i>`;
export const hpBar = (f: number): string => bar(f, f > 0.5 ? 'hp' : f > 0.25 ? 'hp mid' : 'hp low');

/** What this person is doing right now, in words. */
export function doing(m: Match, u: Unit): string {
  const s = m.s, there = !!u.path && u.pathIdx >= u.path.length, o = u.order;
  if (u.target) return 'Dövüşüyor';
  if (u.op) { const op = s.ops.find((x) => x.id === u.op); if (op) return `${OP_NAME[op.kind]} · ${PHASE[op.phase]}`; }
  switch (o.kind) {
    case 'gather': return o.terrain === T_TREE ? (there ? 'Ağaç kesiyor' : 'Ağaca gidiyor') : o.terrain === T_BUSH ? (there ? 'Meyve topluyor' : 'Çalılara gidiyor') : o.terrain === T_CRYSTAL ? (there ? 'Kristal kazıyor' : 'Kristale gidiyor') : 'Yolda';
    case 'farm': return there ? 'Tarlada çalışıyor' : 'Tarlaya gidiyor';
    case 'build': { const b = buildingById(s, o.building); return `${b ? BUILDINGS[b.type].name : 'Bina'} ${there ? 'kuruyor' : 'kurmaya gidiyor'}`; }
    case 'move': return 'Yürüyor'; case 'attackMove': return 'Saldırarak ilerliyor'; case 'attack': return 'Hedefe gidiyor'; case 'explore': return 'Keşfediyor';
    default: return u.stance === 'hold' && isFighter(u) ? 'Yerini koruyor' : 'Bekliyor';
  }
}

export function topHtml(m: Match): string {
  const s = m.s, p = s.players[m.me], inc = m.income(), idle = idleVillagers(s, m.me).length, used = popUsed(s, m.me), cap = popCap(s, m.me);
  const res = KIND.map((k) => `<div class="res" ${tip(KIND_NAME[k], inc[k].men ? `${inc[k].men} köylün topluyor: dakikada yaklaşık ${Math.round(inc[k].rate)}.` : 'Şu an kimse toplamıyor.', k === 'crystal' ? 'Süvari ve Demirci gelişmeleri kristal ister.' : k === 'wood' ? 'Binalar ve okçular odun ister.' : 'Köylüler ve askerler yiyecek ister.')}>${icon(k, 24)}<div><b>${Math.floor(p.res[k])}</b><small>${inc[k].rate >= 0.5 ? `+${Math.round(inc[k].rate)}/dk` : '–'}</small></div></div>`).join('');
  return `<div class="crest" ${tip(PEOPLE[p.race].title, PEOPLE[p.race].text)}>${emblem(p.race, CSS[m.me], 44)}<div><b>${PEOPLE[p.race].title}</b><small>${p.age >= 2 ? 'Kale Çağı' : 'Kuruluş Çağı'}</small></div></div>
    <div class="stock">${res}<div class="res ${used >= cap && cap < CFG.popMax ? 'warn' : ''}" ${tip('Nüfus', `${used} kişi, ${cap} kişilik yer.`, cap < CFG.popMax ? 'Her ev 5 kişilik yer açar.' : 'En yüksek sınırdasın.')}>${icon('pop', 24)}<div><b>${used}/${cap}</b><small>nüfus</small></div></div></div>
    ${ageHtml(m)}
    <div class="grow"></div>
    ${skyHtml(m)}
    <div class="grow"></div>
    ${idle ? `<button class="chip alert" data-act="idle" ${tip('Boşta köylü', 'Sıradaki boş köylüye git.', 'Kısayol: nokta (.)')}>${icon('idle', 17)}${idle}</button>` : ''}
    <button class="chip" data-act="hero" ${tip(PEOPLE[p.race].leader, p.heroRespawn >= 0 ? 'Kahramanın Ana Merkez\'de toparlanıyor.' : `Seviye ${p.heroLevel} · ${p.heroXp} deneyim. Savaştıkça güçlenir.`, 'Kısayol: H')}>${icon('crown', 17)}${p.heroRespawn >= 0 ? `${Math.max(0, Math.ceil(p.heroRespawn - s.time))} sn` : `Sv. ${p.heroLevel}`}</button>
    <button class="chip" data-act="army" ${tip('Tüm askerler', 'Bütün askerlerini seçer.', 'Kısayol: Q')}>${icon('swords', 17)}${s.units.filter((u) => u.owner === m.me && isFighter(u)).length}</button>
    <div class="pace"><button data-act="pause" class="${m.paused ? 'on' : ''}" ${tip(m.paused ? 'Devam et' : 'Duraklat', 'Duraklatınca da emir verebilir, plan yapabilirsin.', 'Kısayol: boşluk')}>${icon(m.paused ? 'play' : 'pause', 16)}</button>${[0.5, 1, 1.5].map((n) => `<button data-act="speed:${n}" class="${!m.paused && m.speed === n ? 'on' : ''}">${n}×</button>`).join('')}</div>
    <button class="chip" data-act="menu" ${tip('Ayarlar', 'Ses, görüntü ve tuşlar.')}>${icon('gear', 17)}</button>`;
}

function ageHtml(m: Match): string {
  const s = m.s, p = s.players[m.me];
  if (p.age >= 2) return '';
  const busy = s.buildings.find((b) => b.owner === m.me && b.research?.id === 'age2');
  if (busy) { const f = 1 - busy.research!.remaining / busy.research!.total; return `<div class="age" ${tip('Kale Çağı\'na geçiliyor', 'Bitince okçu, süvari ve Demirci açılır.')}>${icon('up', 22)}<div><b>Kale Çağı</b>${bar(f, 'gold')}</div></div>`; }
  const have = agePrereqCount(s, m.me), rich = canAfford(p, CFG.age2.cost), ok = have >= CFG.age2.prereq;
  return `<button class="age ${ok && rich ? 'ready' : ''}" data-act="ageTop" ${tip('Kale Çağı', `Okçu, süvari ve Demirci açılır. Gereken: ${costWords(CFG.age2.cost)} ve Ev, Çiftlik, Kışla'dan ${CFG.age2.prereq} farklı bina.`)}>${icon('up', 22)}<div><b>${ok && rich ? 'Kale Çağı\'na geç!' : 'Kale Çağı'}</b><small>${ok ? costHtml(CFG.age2.cost, p.res) : `${have}/${CFG.age2.prereq} farklı bina`}</small></div></button>`;
}

/** The two clocks every player must be able to see: peace and the relic. */
function skyHtml(m: Match): string {
  const s = m.s, r = s.relic, peace = inPeace(s), D = CFG.difficulty[s.difficulty].peaceSeconds;
  if (peace) { const left = s.peaceEnd - s.time; return `<div class="sky" ${tip('Barış süresi', 'Bu süre bitene kadar kimse kimseye saldıramaz. Üssünü kur, keşfet, kamp avla.', 'Barış bitince Kadim Harabe uyanır.')}>${icon('dove', 24)}<div><b>Barış ${clock(left)}</b>${bar(left / Math.max(1, D), left < 60 ? 'red' : 'teal')}</div></div>`; }
  const own = r.owner >= 0, css = own ? CSS[r.owner] : r.captor >= 0 ? CSS[r.captor] : '#cbbd98';
  const line = own ? `${r.owner === m.me ? 'Senin' : short(s, r.owner)} · zafere ${clock(relicCountdown(s))}` : r.captor >= 0 ? `${r.captor === m.me ? 'Ele geçiriyorsun' : `${short(s, r.captor)} ele geçiriyor`}` : 'Sahipsiz';
  const f = own ? r.held / CFG.relic.holdToWin : r.captor >= 0 ? r.progress / CFG.relic.captureTime : 0;
  return `<button class="sky ${own && r.owner !== m.me ? 'danger' : ''}" data-act="relic" ${tip('Kadim Harabe', own ? (r.counting ? 'Nöbet sürüyor; süre işliyor.' : 'Süre durdu: başında asker yok ya da yakında düşman var.') : `Askerlerinle ${CFG.relic.captureTime} saniye yalnız kal, sonra ${CFG.relic.holdToWin / 60} dakika nöbet tut: maçı kazanırsın.`, 'Tıkla: oraya bak')}>${icon('relic', 24)}<div><b>${line}${own && !r.counting ? ' · durdu' : ''}</b><i class="bar"><b style="width:${Math.round(f * 100)}%;background:${css}"></b></i></div></button>`;
}

// --- what is selected, and what it can do ------------------------------------------------------------

interface Card { act: string; img?: string; ic?: string; name: string; foot?: string; tip: string; cls?: string }
const cards = (list: Card[]): string => `<div class="cards">${list.map((c, i) => `<button class="card ${c.cls ?? ''}" data-act="${c.act}" data-key="${c.act}" ${c.tip}>${c.img ? `<img src="${c.img}" alt="">` : icon(c.ic ?? 'why', 34)}<b>${c.name}</b>${c.foot ? `<small>${c.foot}</small>` : ''}${i < 9 ? `<kbd>${i + 1}</kbd>` : ''}</button>`).join('')}</div>`;

export function bottomHtml(m: Match): string {
  const s = m.s;
  if (m.placing) return `<div class="note">${icon('hammer', 26)}<div><b>${BUILDINGS[m.placing].name} için yer seç</b><small>Sol tık: kur · Shift: arka arkaya kur · Sağ tık ya da Esc: vazgeç</small></div></div>`;
  const b = m.selBuilding ? buildingById(s, m.selBuilding) : undefined;
  if (b) return buildingHtml(m, b);
  const units = m.selUnits.map((id) => unitById(s, id)).filter((u): u is Unit => !!u);
  return units.length ? unitsHtml(m, units) : '';
}

function buildingHtml(m: Match, b: Building): string {
  const s = m.s, def = BUILDINGS[b.type], owner = s.players[b.owner], mine = b.owner === m.me, p = s.players[m.me], done = b.progress >= 1, { hp } = m.world.known(b);
  const head = `<div class="who"><img class="shot" src="${houseShot(b.type, owner.race, owner.age, HEX[b.owner])}" alt=""><div class="facts"><h3 style="--c:${CSS[b.owner]}">${def.name}</h3><small>${mine ? PURPOSE[b.type] : esc(owner.name)}</small>${hpBar(hp / b.maxHp)}<small class="num">${Math.ceil(hp)} / ${b.maxHp} can</small></div></div>`;
  if (!mine) return head;
  if (!done) return head + `<div class="work"><b>İnşaat %${Math.floor(b.progress * 100)}</b>${bar(b.progress, 'gold')}<small>${s.units.filter((u) => u.owner === m.me && u.order.kind === 'build' && u.order.building === b.id).length} köylü çalışıyor. Daha çok köylü daha çabuk bitirir.</small></div>${cards([{ act: 'cancel', ic: 'close', name: 'İptal', foot: 'kaynak geri gelir', tip: tip('İnşaatı iptal et', 'Harcadığın kaynağın tamamı geri gelir.') }])}`;
  const list: Card[] = def.trains.map((u) => ({ act: `train:${u}`, img: unitShot(p.race, UNITS[u].cls, HEX[m.me]), name: UNITS[u].name, foot: costHtml(unitCost(p, u), p.res), cls: canAfford(p, unitCost(p, u)) ? '' : 'poor', tip: tip(UNITS[u].name, `${BEATS[u]} Can ${UNITS[u].hp}, hasar ${UNITS[u].damage}${UNITS[u].range ? `, menzil ${UNITS[u].range + RACES[p.race].archerRange}` : ''}.`, `${UNITS[u].trainTime} saniyede yetişir · ${UNITS[u].pop} nüfus`) }));
  if (b.type === 'towncenter') {
    list.push({ act: 'auto', ic: 'pop', name: 'Köylü üretimi', foot: b.autoVillager ? 'sürüyor' : 'kapalı', cls: b.autoVillager ? 'on' : '', tip: tip('Köylü üretimini sürdür', 'Yiyecek ve yer oldukça kendiliğinden köylü yetiştirir.') });
    if (p.age < 2 && !b.research) list.push({ act: 'ageUp', ic: 'up', name: 'Kale Çağı', foot: costHtml(CFG.age2.cost, p.res), cls: canAfford(p, CFG.age2.cost) && agePrereqCount(s, m.me) >= CFG.age2.prereq ? 'gold' : 'poor', tip: tip('Kale Çağı\'na geç', `Okçu, süvari ve Demirci açılır; binaların büyür. ${agePrereqCount(s, m.me)}/${CFG.age2.prereq} farklı bina kurdun.`) });
  }
  if (b.type === 'blacksmith' && !b.research) for (const id of Object.keys(TECHS)) { const own = p.upgrades.includes(id); list.push({ act: own ? 'none' : `research:${id}`, ic: id.startsWith('weapon') ? 'sword' : 'shield', name: TECHS[id].name, foot: own ? 'tamam' : costHtml(techCost(p, id), p.res), cls: own ? 'done' : canAfford(p, techCost(p, id)) ? '' : 'poor', tip: tip(TECHS[id].name, `${TECHS[id].text}. Bütün askerlerine, hemen.`, `${TECHS[id].time} saniye sürer`) }); }
  const q = b.queue.length || b.research ? `<div class="queue">${b.research ? `<div class="job"><b>${b.research.id === 'age2' ? 'Kale Çağı' : TECHS[b.research.id].name}</b>${bar(1 - b.research.remaining / b.research.total, 'violet')}<small>${Math.ceil(b.research.remaining)} sn</small></div>` : ''}${b.queue.map((x, i) => `<div class="job ${i ? 'wait' : ''}"><img src="${unitShot(p.race, UNITS[x.unit].cls, HEX[m.me])}" alt="">${i ? '' : bar(1 - x.remaining / x.total, 'blue')}</div>`).join('')}</div>` : '';
  const rally = def.trains.includes('villager') ? `<small class="hint">${b.rallyTile >= 0 ? 'Yeni köylüler işaretli kaynağa gider.' : 'Bir kaynağa sağ tıkla: yeni köylüler oraya gider.'}</small>` : '';
  return head + (list.length || q ? `<div class="work">${q}${list.length ? cards(list) : ''}${rally}</div>` : '');
}

function unitsHtml(m: Match, units: Unit[]): string {
  const s = m.s, p = s.players[m.me], by = new Map<string, Unit[]>();
  for (const u of units) (by.get(u.type) ?? by.set(u.type, []).get(u.type)!).push(u);
  const army = units.filter(isFighter), one = units.length === 1 ? units[0] : undefined;
  let head: string;
  if (one) {
    const cls = clsOf(one), title = cls === 'hero' ? PEOPLE[p.race].leader : cls === 'villager' ? nameOf(one.id) : UNITS[one.type].name, dmg = UNITS[one.type].damage * one.scale + (p.upgrades.includes('weapon1') && isFighter(one) ? 1 : 0);
    head = `<div class="who"><img class="shot face" src="${faceShot(p.race, cls, HEX[m.me], cls === 'hero' ? 1 : one.id % 6)}" alt=""><div class="facts"><h3 style="--c:${CSS[m.me]}">${title}</h3><small>${cls === 'villager' ? 'Köylü' : cls === 'hero' ? `Kahraman · Seviye ${p.heroLevel}` : BEATS[one.type]}</small>${hpBar(one.hp / maxHp(one))}<small class="num">${Math.ceil(one.hp)} / ${maxHp(one)} can${isFighter(one) ? ` · ${Math.round(dmg * 10) / 10} hasar${rangeOf(s, one) > 0 ? ` · ${rangeOf(s, one)} menzil` : ''}` : ''}</small><em>${doing(m, one)}</em></div></div>`;
  } else {
    const hp = units.reduce((n, u) => n + u.hp, 0) / units.reduce((n, u) => n + maxHp(u), 0);
    head = `<div class="who crowd"><div class="types">${[...by].map(([t, l]) => `<button data-act="only:${t}" ${tip(`${l.length} ${UNITS[t].name}`, BEATS[t] ?? '', 'Tıkla: yalnızca bunları seç')}><img src="${unitShot(p.race, UNITS[t].cls, HEX[m.me])}" alt=""><b>${l.length}</b></button>`).join('')}</div><div class="facts"><small class="num">${units.length} birlik</small>${hpBar(hp)}</div></div>`;
  }
  const out = [head];
  if (army.length) out.push(tacticsHtml(m, army));
  const list: Card[] = [];
  if (by.has('scout')) list.push({ act: 'explore', ic: 'compass', name: 'Kendi keşfetsin', foot: 'kamplara girmez', tip: tip('Kendi keşfetsin', 'İzci görülmemiş yerleri sırayla gezer, yaratık kamplarından uzak durur.') });
  if (by.has('villager') && !army.length) for (const [id, def] of Object.entries(BUILDINGS)) {
    const locked = def.age > p.age;
    list.push({ act: locked ? 'locked' : `build:${id}`, img: houseShot(id, p.race, p.age, HEX[m.me]), name: def.name, foot: locked ? `${icon('lock', 12)} Kale Çağı` : costHtml(def.cost, p.res), cls: locked ? 'locked' : canAfford(p, def.cost) ? '' : 'poor', tip: tip(def.name, PURPOSE[id], locked ? 'Kale Çağı\'nda açılır.' : `${def.buildTime} saniyede kurulur`) });
  }
  if (list.length) out.push(`<div class="work">${cards(list)}</div>`);
  return out.join('');
}

/** Stance, formation and the way to the planning table. */
function tacticsHtml(m: Match, army: Unit[]): string {
  const st = army.every((u) => u.stance === army[0].stance) ? army[0].stance : null, fm = army.every((u) => u.form === army[0].form) ? commonForm(army) : null;
  const men = army.filter((u) => u.type !== 'hero').length, on = army.filter((u) => u.inForm).length, able = army.filter((u) => canForm(u.form, clsOf(u))).length;
  return `<div class="tactics"><div><h4>Duruş</h4><div class="seg">${(Object.keys(STANCE) as Stance[]).map((k) => `<button class="${st === k ? 'on' : ''}" data-act="stance:${k}" ${tip(STANCE[k].name, STANCE[k].text)}>${icon(STANCE[k].icon, 22)}<span>${STANCE[k].name}</span></button>`).join('')}</div></div>
    <div><h4>Düzen${fm && fm !== 'line' ? ` <em>${on ? `etkin: ${on}/${able}` : 'askerler toplanınca etkinleşir'}</em>` : ''}</h4><div class="seg">${(Object.keys(FORM) as Form[]).map((k) => `<button class="${fm === k ? 'on' : ''}" data-act="form:${k}" ${tip(FORM[k].name, FORM[k].text, `Ne zaman: ${FORM[k].use}${k === 'line' ? '' : k === 'loose' ? ' Askerler aralıklı durunca işler.' : ' En az dört asker yan yana durunca işler.'}`)}>${icon(FORM[k].icon, 22)}<span>${FORM[k].name}</span></button>`).join('')}</div></div>
    <div class="go"><button class="big" data-act="plan" ${tip('Harekât planla', 'Hedefi ve yolu haritada görerek birlikte hareket et.', men < CFG.ops.minUnits ? `En az ${CFG.ops.minUnits} asker gerekir.` : 'Kısayol: G')}>${icon('map', 24)}<span>Harekât</span></button><button data-act="halt" ${tip('Dur', 'Oldukları yerde dururlar.', 'Kısayol: X')}>${icon('stop', 20)}</button></div></div>`;
}

// --- cards on the left: next step, envoys, calls -----------------------------------------------------------

export function leftHtml(m: Match): string {
  const s = m.s, out: string[] = [], T = CFG.diplomacy;
  for (const o of s.diplo.offers.filter((x) => x.to === m.me)) {
    const p = s.players[o.from], k = `${o.from}-${o.alliance ? 'a' : 'p'}`;
    out.push(`<div class="envoy" data-key="offer${k}"><div class="ehead"><img src="${faceShot(p.race, 'hero', HEX[o.from])}" alt=""><div><small>${esc(short(s, o.from))} elçisi</small><b>${o.alliance ? 'Askeri İttifak' : 'Saldırmazlık Paktı'}</b></div></div>
      <p>${o.alliance ? 'Birimiz saldırıya uğrarsa öbürü yardıma gelir. Birimiz kazanırsa ikimiz kazanırız.' : `${T.pactSeconds / 60} dakika birbirimize saldırmayalım.`}</p>${bar((o.expires - s.time) / T.offerSeconds, 'gold')}
      <div class="row"><button class="good" data-act="accept:${k}">${icon('check', 15)} Kabul et</button><button data-act="reject:${k}">Reddet</button></div></div>`);
  }
  for (const c of s.diplo.calls.filter((x) => x.ally === m.me)) out.push(`<div class="envoy call" data-key="call${c.attacker}"><div class="ehead">${icon('horse', 34)}<div><small>Müttefikin yardım istiyor</small><b>${esc(short(s, c.victim))}</b></div></div><p>${esc(short(s, c.attacker))} ona saldırdı. Süre dolmadan savaşa girmezsen aranız bozulur.</p>${bar((c.due - s.time) / T.callSeconds, 'red')}<div class="row"><button class="bad" data-act="war:${c.attacker}">${icon('swords', 15)} Savaşa gir</button></div></div>`);
  if (m.hint) out.push(`<div class="advice" data-key="hint"><img src="${faceShot(s.players[m.me].race, 'villager', 0x7a5a3a, 4)}" alt=""><div><small>${PEOPLE[s.players[m.me].race].advisor}</small><p>${esc(m.hint.text)}</p></div><button class="x" data-act="hintOff" aria-label="Kapat">${icon('close', 13)}</button></div>`);
  if (m.guideOn) {
    const goals = m.guide.goals, next = goals.filter((g) => !g.done).slice(0, m.goalsOpen ? 10 : 1);
    if (next.length) out.push(`<div class="goals" data-key="goals"><button class="ghead" data-act="goals"><b>Sıradaki adım</b><small>${m.guide.finished}/${goals.length}</small></button>${next.map((g, i) => `<div class="goal ${i ? '' : 'now'}"><span class="tick">${g.need > 1 ? `${g.have}/${g.need}` : ''}</span><div><b>${g.title}</b>${i ? '' : `<p>${g.how}</p><p class="why">${icon('why', 14)} ${g.why}</p>`}</div>${i ? '' : `<button data-act="show:${g.show}">Göster</button>`}</div>`).join('')}</div>`);
  }
  return out.join('');
}

/** The fight going on right now: who is stronger, why, and the two things worth doing about it. */
export function battleHtml(m: Match): string {
  const s = m.s, list = m.battles.active.filter((b) => b.mine.now + b.theirs.now > 2 || b.mine.razed.length || (b.mine.now === 0 && b.theirs.now > 0));
  if (!list.length) return '';
  const b = list.sort((x, y) => y.mine.now + y.theirs.now - x.mine.now - x.theirs.now)[0], f = b.live, foe = b.foe >= 0 ? short(s, b.foe) : 'Yaratıklar', edge = f ? f.edge : b.mine.now ? 1 : 0;
  const word = !f ? (b.mine.now ? 'Alan senin' : 'Savunan asker yok') : f.verdict === 'strong' ? 'Üstünsün' : f.verdict === 'weak' ? 'Zorlanıyorsun' : 'Başa baş';
  return `<div class="fight ${f?.verdict ?? ''}"><div class="sides"><div>${emblem(s.players[m.me].race, CSS[m.me], 30)}<b>${b.mine.now}</b><small>${lostOf(b.mine) ? `−${lostOf(b.mine)}` : ''}</small></div><div class="mid"><span>${esc(b.place)}</span><i class="edge"><b style="width:${Math.round(edge * 100)}%;background:${CSS[m.me]}"></b><u style="background:${b.foe >= 0 ? CSS[b.foe] : '#8d6aa8'}"></u></i><strong>${word}</strong></div><div><small>${lostOf(b.theirs) ? `−${lostOf(b.theirs)}` : ''}</small><b>${b.theirs.now}</b>${b.foe >= 0 ? emblem(s.players[b.foe].race, CSS[b.foe], 30) : icon('torch', 28)}</div></div>
    <p>${f?.reason ? `${icon('why', 14)} ${f.reason}` : esc(foe)}</p>${b.foeForm === 'line' ? '' : `<p class="shape" ${tip(FORM[b.foeForm].name, FORM[b.foeForm].text)}>${icon(FORM[b.foeForm].icon, 18)} ${ANSWER[b.foeForm].seen}: ${ANSWER[b.foeForm].answer}.</p>`}<div class="row"><button data-act="look:${b.id}">${icon('eye', 15)} Göster</button><button data-act="retreat:${b.id}" ${tip('Geri çekil', 'Bu savaştaki askerlerin üssüne döner. Bazen en iyi karar budur.')}>${icon('back', 15)} Geri çekil</button>${list.length > 1 ? `<small>+${list.length - 1} savaş daha</small>` : ''}</div></div>`;
}

export function dockHtml(m: Match): string {
  const s = m.s, news = s.diplo.offers.some((o) => o.to === m.me) || s.diplo.calls.some((c) => c.ally === m.me), ops = s.ops.filter((o) => o.owner === m.me && o.phase !== 'done').length, unread = m.battles.list.filter((b) => b.outcome && !b.seen).length;
  const btn = (id: string, ic: string, name: string, key: string, badge: string) => `<button data-act="drawer:${id}" class="${m.drawer === id ? 'on' : ''}" ${tip(name, '', `Kısayol: ${key}`)}>${icon(ic, 28)}<span>${name}</span>${badge ? `<i>${badge}</i>` : ''}</button>`;
  return btn('diplomacy', 'hand', 'Diplomasi', 'T', news ? '!' : '') + btn('ops', 'map', 'Harekât', 'G', ops ? String(ops) : '') + btn('battles', 'scroll', 'Savaşlar', 'B', unread ? String(unread) : '') + `<button data-act="advice" ${tip('Danışman', 'Şu an neye bakmanı önerdiğini sorar.', 'Kısayol: J')}>${icon('why', 28)}<span>Danışman</span></button>` + (m.over && !m.resultOpen ? `<button class="on" data-act="karne">${icon('star', 28)}<span>Karne</span></button>` : '');
}
