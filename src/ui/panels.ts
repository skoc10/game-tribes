import { clsOf, isFighter } from '../sim/combat';
import { CFG, UNITS } from '../sim/data';
import { aiAccepts, aiAcceptsAlliance, allianceAllowed, allyOf, atWarWithThird, coalitionAgainst, isTraitor, pactAllowed, pactOf } from '../sim/diplomacy';
import { inPeace } from '../sim/relations';
import { OP_NAME, launchable } from '../sim/operations';
import { unitById } from '../sim/state';
import type { Game, OpKind, OpPhase, Operation, Unit } from '../sim/types';
import { faceShot } from '../gfx/portrait';
import { HEX } from '../gfx/world';
import { OUTCOME, lostOf, tally, type Battle } from '../game/battles';
import { CLS_ICON, OP, PEOPLE, PHASE, TEMPER } from '../game/lore';
import type { Match } from '../game/match';
import { clock, esc, tip } from './dom';
import { CSS, short } from './hud';
import { emblem, icon } from './icons';

const T = CFG.diplomacy;
const head = (title: string, ic: string): string => `<header>${icon(ic, 24)}<h2>${title}</h2><button class="x" data-act="drawer:" aria-label="Kapat">${icon('close', 15)}</button></header>`;

/** How a rival feels, in a word and a sentence, so a number is never the only clue. */
function mood(s: Game, me: number, o: number): { word: string; tone: string; line: string } {
  const r = s.diplo.relation[me][o], pact = pactOf(s, me, o), who = PEOPLE[s.players[o].race].leader;
  if (pact?.allied && pact.endsAt < 0) return { word: 'Müttefik', tone: 'good', line: `${who} senin yanında: "Düşmanın düşmanımdır."` };
  if (s.war[me][o] && !pact) return { word: 'Savaşta', tone: 'bad', line: `${who} kılıcını çekti.` };
  if (isTraitor(s, me)) return { word: 'Küskün', tone: 'bad', line: `${who} verdiğin sözü tutmadığını biliyor.` };
  if (pact && pact.endsAt >= 0) return { word: 'Ayrılıyor', tone: 'mid', line: 'Pakt bitiyor. Sonrasında aranızda bir engel kalmayacak.' };
  if (pact) return { word: 'Anlaşmalı', tone: 'good', line: `${who} sözünde duruyor.` };
  if (r >= T.allianceRelation) return { word: 'Dostane', tone: 'good', line: `${who} seni dost görüyor.` };
  if (r >= T.pactRelation) return { word: 'Sıcak', tone: 'good', line: `${who} seninle konuşmaya hazır.` };
  if (r >= 0) return { word: 'Nötr', tone: 'mid', line: `${who} seni tartıyor.` };
  return { word: 'Şüpheli', tone: 'bad', line: `${who} sana güvenmiyor.` };
}

/** What the rival would answer right now, so an offer is a decision and not a lottery. */
function guess(s: Game, me: number, o: number, ally: boolean): { ok: boolean; text: string } {
  const may = ally ? allianceAllowed(s, me, o) : pactAllowed(s, me, o);
  if (!may.ok) return { ok: false, text: may.reason ?? '' };
  if (!s.players[o].isAI) return { ok: true, text: 'Yanıtını bekleyeceksin' };
  const yes = ally ? aiAcceptsAlliance(s, o, me) : aiAccepts(s, o, me);
  return yes.ok ? { ok: true, text: 'Kabul etmeye hazır' } : { ok: false, text: `Reddeder: "${yes.reason}"` };
}

function rival(m: Match, o: number): string {
  const s = m.s, me = m.me, p = s.players[o], d = s.diplo, r = d.relation[me][o], pact = pactOf(s, me, o), md = mood(s, me, o), name = short(s, o);
  if (!p.alive) return `<section class="rival gone" data-key="r${o}">${emblem(p.race, '#77706a', 38)}<div><b>${esc(name)}</b><small>Elendi</small></div></section>`;
  const war = s.war[me][o] && !pact, seen = s.units.filter((u) => u.owner === o && isFighter(u) && m.world.sees(u.x, u.y)).length;
  const w = d.giftWindow[me][o], left = s.time - w.start >= T.giftWindow ? T.giftRelationMax : T.giftRelationMax - w.relation, gain = Math.min(left, Math.floor(T.giftAmount / T.giftPerRelation));
  const g1 = guess(s, me, o, false), g2 = guess(s, me, o, true), open = m.openRival === o;
  const pos = (v: number) => `${(v + 100) / 2}%`;
  const acts: string[] = [];
  if (!pact || pact.until - s.time <= T.noticeSeconds) acts.push(`<button class="full ${g1.ok ? 'good' : 'off'}" data-act="pact:${o}" ${tip(pact ? 'Paktı yenile' : 'Saldırmazlık Paktı', `${T.pactSeconds / 60} dakika birbirinize saldıramazsınız. Süresi dolunca ikinizin de güvenilirliği artar.`, g1.text)}>${icon('scroll', 20)}<span><b>${pact ? 'Paktı yenile' : 'Pakt teklif et'}</b><small>${esc(g1.text)}</small></span></button>`);
  if (pact && pact.endsAt < 0 && !pact.allied && allyOf(s, me) < 0) acts.push(`<button class="full ${g2.ok ? 'good' : 'off'}" data-act="ally:${o}" ${tip('Askeri İttifak', 'Biriniz saldırıya uğrarsa öbürü yardıma gelir. Biriniz kazanırsa ikiniz kazanırsınız. En fazla bir müttefikin olur.', g2.text)}>${icon('shield', 20)}<span><b>İttifak teklif et</b><small>${esc(g2.text)}</small></span></button>`);
  for (const k of ['food', 'wood'] as const) acts.push(`<button class="${s.players[me].res[k] < T.giftAmount ? 'off' : ''}" data-act="gift:${o}-${k}" ${tip('Hediye gönder', `${T.giftAmount} ${k === 'food' ? 'yiyecek' : 'odun'} gider. İlişki ${gain > 0 ? `+${gain}` : 'şimdilik artmaz'}.`, `${T.giftWindow / 60} dakikada en çok +${T.giftRelationMax} kazanılır; kalan: +${left}`)}>${icon('gift', 20)}<span><b>${T.giftAmount} ${k === 'food' ? 'yiyecek' : 'odun'}</b><small>${gain > 0 ? `İlişki +${gain}` : 'İlişki şu an artmaz'}</small></span></button>`);
  if (pact && pact.endsAt < 0) acts.push(`<button data-act="endpact:${o}" ${tip(pact.allied ? 'İttifakı bitir' : 'Paktı bitir', `${T.noticeSeconds} saniye önceden haber verirsin. Dürüst yol budur.`, `Güvenilirlik −${T.noticePenalty}`)}>${icon('back', 18)}<span><b>${pact.allied ? 'İttifakı bitir' : 'Paktı bitir'}</b><small>Güvenilirlik −${T.noticePenalty}</small></span></button>`);
  if (!pact && !war) acts.push(`<button class="bad ${inPeace(s) ? 'off' : ''}" data-act="askwar:${o}" ${tip('Savaş ilan et', `İlişki −${T.warRelation}. Müttefiki varsa o da sana karşı savaşa girer.`, inPeace(s) ? 'Barış bitmeden savaş ilan edilemez.' : '')}>${icon('swords', 20)}<span><b>Savaş ilan et</b><small>İlişki −${T.warRelation}</small></span></button>`);
  const facts: string[] = [];
  if (pact) facts.push(`<div class="treaty ${pact.allied ? 'ally' : ''}">${icon(pact.allied ? 'shield' : 'scroll', 20)}<div><b>${pact.allied ? 'Askeri İttifak' : 'Saldırmazlık Paktı'}</b><small>${pact.endsAt >= 0 ? `Bitiyor: ${clock(pact.endsAt - s.time)}` : `Kalan süre: ${clock(pact.until - s.time)}`}</small></div><i class="bar gold"><b style="width:${Math.min(100, ((pact.endsAt >= 0 ? pact.endsAt : pact.until) - s.time) / (pact.endsAt >= 0 ? T.noticeSeconds : pact.allied ? T.allianceSeconds : T.pactSeconds) * 100)}%"></b></i></div>`);
  if (atWarWithThird(s, o, me)) facts.push(`<small class="fact">${icon('swords', 14)} Şu an başka bir halkla savaşta.</small>`);
  const friend = allyOf(s, o); if (friend >= 0 && friend !== me) facts.push(`<small class="fact">${icon('shield', 14)} Müttefiki: ${esc(short(s, friend))}. Birine saldırırsan ikisi gelir.</small>`);
  if (coalitionAgainst(s, o)) facts.push(`<small class="fact">${icon('flag', 14)} Diğer halklar ona karşı birleşti.</small>`);
  if (isTraitor(s, o)) facts.push(`<small class="fact">${icon('close', 14)} Hain damgası taşıyor: ${clock(d.traitorUntil[o] - s.time)}</small>`);
  return `<section class="rival ${md.tone}" data-key="r${o}" style="--c:${CSS[o]}">
    <button class="top" data-act="rival:${o}"><img src="${faceShot(p.race, 'hero', HEX[o])}" alt=""><div><b>${PEOPLE[p.race].leader}</b><small>${esc(name)}${p.personality ? ` · ${TEMPER[p.personality]}` : ''}</small><span class="mood ${md.tone}">${md.word}</span></div>${emblem(p.race, CSS[o], 34)}</button>
    <p class="line">${md.line}</p>
    <div class="rel" ${tip('İlişki', `Şu an ${r}. ${T.pactRelation} olunca pakt, ${T.allianceRelation} olunca ittifak konuşulabilir.`, 'Hediye yükseltir; savaş ve bozulan sözler düşürür.')}><i style="left:${pos(Math.min(0, r))};width:${Math.abs(r) / 2}%" class="${r < 0 ? 'neg' : ''}"></i><u style="left:50%"></u><u class="mark" style="left:${pos(T.pactRelation)}"><em>pakt</em></u><u class="mark" style="left:${pos(T.allianceRelation)}"><em>ittifak</em></u><b style="left:${pos(r)}">${r > 0 ? '+' : ''}${r}</b></div>
    <div class="nums"><span ${tip('Güvenilirlik', 'Sözünü ne kadar tuttuğunu gösterir; herkes görür.')}>${icon('star', 15)} Güvenilirlik ${d.trust[o]}</span><span>${icon('eye', 15)} Gördüğün asker: ${seen}</span></div>
    ${facts.join('')}
    ${open ? `<div class="acts">${acts.join('')}</div>` : `<button class="more" data-act="rival:${o}">Ne yapabilirim?</button>`}</section>`;
}

export function diplomacyHtml(m: Match): string {
  const s = m.s, d = s.diplo, t = d.trust[m.me], why = s.events.filter((e) => e.player === m.me && e.kind === 'why').slice(-8).reverse();
  return `${head('Diplomasi', 'hand')}<div class="body">
    <div class="trust" ${tip('Güvenilirliğin', `Bütün halklar görür. ${T.pactTrust} altında pakt, ${T.allianceTrust} altında ittifak yapamazsın. ${T.coalitionTrust} altına düşersen sana karşı birleşirler.`, 'Süren anlaşma, tutulan söz ve hediye yükseltir.')}><div><b>Güvenilirliğin</b><span>${t}</span></div><i class="bar ${t < 30 ? 'red' : t < 50 ? 'gold' : 'teal'}"><b style="width:${t}%"></b><u style="left:${T.pactTrust}%"></u><u style="left:${T.allianceTrust}%"></u></i>${isTraitor(s, m.me) ? `<small class="bad">Hain damgası: ${clock(d.traitorUntil[m.me] - s.time)} boyunca anlaşma yapamazsın.</small>` : ''}</div>
    ${s.players.filter((p) => p.id !== m.me).map((p) => rival(m, p.id)).join('')}
    <h4>Neden değişti?</h4>${why.length ? why.map((e) => `<div class="log"><time>${clock(e.time)}</time><span>${esc(e.text)}</span></div>`).join('') : '<p class="empty">Henüz bir değişiklik yok. İlişkileri değiştiren her şey nedeniyle burada yazar.</p>'}</div>`;
}

// --- operations --------------------------------------------------------------------------------------------

const STEPS: Record<OpKind, OpPhase[]> = { assault: ['gather', 'march', 'strike', 'return'], pincer: ['gather', 'march', 'strike', 'return'], raid: ['gather', 'march', 'strike', 'return'], siege: ['gather', 'march', 'strike', 'return'], defend: ['march', 'hold'], patrol: ['gather', 'march'] };
const SHORT: Record<OpPhase, string> = { gather: 'Toplan', march: 'Yürü', strike: 'Vur', hold: 'Tut', return: 'Dön', done: 'Bitti' };
const LOSS = [[0.25, 'Dörtte biri'], [0.5, 'Yarısı'], [0.75, 'Dörtte üçü'], [0, 'Dönmesin']] as const;

function active(m: Match, o: Operation): string {
  const s = m.s, left = o.wings.flatMap((w) => w.units).filter((id) => unitById(s, id)).length, steps = STEPS[o.kind], at = steps.indexOf(o.phase);
  const over = o.phase === 'done';
  return `<section class="op ${over ? `over ${o.result}` : ''}" data-key="op${o.id}"><div class="ohead">${icon(OP[o.kind].icon, 26)}<div><b>${OP_NAME[o.kind]}</b><small>${over ? { won: 'Başarıldı', lost: 'Birlik düştü', stopped: 'Sona erdi', '': 'Bitti' }[o.result] : PHASE[o.phase]} · ${left}/${Math.round(o.start)} asker</small></div></div>
    <ol>${steps.map((x, i) => `<li class="${over || i < at ? 'past' : i === at ? 'now' : ''}">${SHORT[x]}</li>`).join('')}</ol>
    <i class="bar ${left / o.start < 0.5 ? 'red' : 'teal'}"><b style="width:${(left / Math.max(1, o.start)) * 100}%"></b></i>
    ${over ? '' : `<div class="row"><button data-act="opsee:${o.id}">${icon('eye', 15)} Göster</button><button data-act="opsel:${o.id}">Seç</button>${o.phase === 'return' ? '' : `<button data-act="recall:${o.id}" ${tip('Geri çağır', o.kind === 'defend' || o.kind === 'patrol' ? 'Görev biter; askerler bulundukları yerde kalır.' : 'Herkes üsse döner.')}>${icon('back', 15)} Geri çağır</button>`}</div>`}</section>`;
}

export function opsHtml(m: Match): string {
  const s = m.s, pl = m.plan, mine = s.ops.filter((o) => o.owner === m.me), men = pl ? pl.units.map((id) => unitById(s, id)).filter((u): u is Unit => !!u) : [];
  const by = new Map<string, number>(); for (const u of men) by.set(clsOf(u), (by.get(clsOf(u)) ?? 0) + 1);
  let desk = '';
  if (pl) {
    const target = pl.target, may = target ? launchable(s, m.me, pl.kind, target.x, target.y) : null, f = pl.view?.forecast, few = men.length < CFG.ops.minUnits, war = !!may && may.rival >= 0 && m.firstBlow(may.rival);
    const tone = f ? { strong: 'good', even: 'mid', weak: 'bad' }[f.verdict] : 'mid', word = f ? { strong: 'Üstünsün', even: 'Başa baş', weak: 'Riskli' }[f.verdict] : '';
    desk = `<div class="desk">
      <h4>1 · Kimler gidiyor?</h4><div class="force">${[...by].map(([c, n]) => `<span>${icon(CLS_ICON[c], 18)}${n} ${UNITS[c]?.name ?? c}</span>`).join('') || '<span>Asker seçilmedi</span>'}<button data-act="planall">Hepsi</button></div>${few ? `<small class="bad">En az ${CFG.ops.minUnits} asker gerekir.</small>` : ''}
      <h4>2 · Nasıl?</h4><div class="kinds">${(Object.keys(OP) as OpKind[]).map((k) => `<button class="${pl.kind === k ? 'on' : ''}" data-act="opkind:${k}" ${tip(OP_NAME[k], OP[k].text, `Ne zaman: ${OP[k].use}`)}>${icon(OP[k].icon, 34)}<b>${OP_NAME[k]}</b></button>`).join('')}</div><p class="say">${OP[pl.kind].text} <em>${OP[pl.kind].use}</em></p>
      <h4>3 · Nereye?</h4><div class="aims"><small>Haritaya tıkla ya da seç:</small>${m.targets().map((x, i) => `<button class="${target && Math.hypot(target.x - x.x, target.y - x.y) < 2 ? 'on' : ''}" data-act="aim:${i}">${x.icon} ${esc(x.name)}</button>`).join('')}</div>
      ${target ? `<div class="guess ${tone}">${pl.view!.foes ? `<div><b>${word}</b><i class="edge"><b style="width:${Math.round((f?.edge ?? 0.5) * 100)}%"></b></i></div><p>${icon('why', 14)} ${esc(f?.reason || 'Güçler birbirine yakın')} · gördüğün ${pl.view!.foes} rakip</p>` : `<div><b>${pl.view!.dark ? 'Orayı görmüyorsun' : 'Orada düşman görünmüyor'}</b></div><p>${icon('eye', 14)} ${pl.view!.dark ? 'Tahmin yapılamaz. Önce bir izci gönderirsen neyle karşılaşacağını bilirsin.' : 'Yine de yolda biriyle karşılaşabilirsin.'}</p>`}</div>` : ''}
      ${pl.kind === 'defend' || pl.kind === 'patrol' ? '' : `<h4>4 · Ne zaman dönsünler?</h4><div class="seg small">${LOSS.map(([v, n]) => `<button class="${pl.loss === v ? 'on' : ''}" data-act="loss:${v}" ${tip('Kayıp sınırı', v ? `Askerlerin ${n.toLocaleLowerCase('tr')} düşünce kalanlar geri döner.` : 'Sonuna kadar dövüşürler.')}>${n}</button>`).join('')}</div>`}
      ${may && !may.ok && !may.needsConfirm ? `<small class="bad">${esc(may.reason ?? '')}</small>` : ''}${war ? `<p class="towar">${icon('swords', 18)}<span><b>${esc(short(s, may!.rival))} ile savaşta değilsin.</b> Bu harekât savaş ilanı sayılır: İlişki ${T.warRelation} düşer.</span></p>` : ''}
      <div class="row"><button class="go ${!target || few || (may && !may.ok && !may.needsConfirm) ? 'off' : ''}" data-act="launch">${war ? `${icon('swords', 20)} Savaş ilan et ve başlat` : `${icon('flag', 20)} Harekâtı başlat`}</button><button data-act="planoff">Vazgeç</button></div></div>`;
  } else desk = `<button class="go wide" data-act="plan">${icon('map', 22)} Yeni harekât planla</button><p class="empty">Bir harekâtta askerlerin önce toplanır, sonra birlikte yürür ve aynı anda vurur. Hücumda her asker, ilk vuruşundan sonra ${CFG.tactics.surgeSeconds} saniye boyunca %${Math.round((CFG.tactics.surge - 1) * 100)} fazla hasar verir.</p>`;
  return `${head('Harekât masası', 'map')}<div class="body">${desk}${mine.length ? `<h4>Süren harekâtlar</h4>${mine.map((o) => active(m, o)).join('')}` : ''}</div>`;
}

// --- battle reports -------------------------------------------------------------------------------------------

export function reportHtml(m: Match, b: Battle, full: boolean): string {
  const s = m.s, o = OUTCOME[b.outcome ?? 'even'], foe = b.foe >= 0 ? short(s, b.foe) : 'Yaratıklar', all = Math.max(1, b.mine.dealt + b.theirs.dealt);
  return `<section class="report ${o.tone}" data-key="b${b.id}"><button class="rhead" data-act="report:${b.id}"><b>${o.text}</b><span>${esc(b.place)}</span><time>${clock(b.start)}</time></button>
    <div class="vs"><div>${emblem(s.players[m.me].race, CSS[m.me], 26)}<b>${b.mine.men.size}</b><small>${tally(b.mine.lost)}${lostOf(b.mine) ? ' düştü' : ''}</small></div><span>karşı</span><div>${b.foe >= 0 ? emblem(s.players[b.foe].race, CSS[b.foe], 26) : icon('torch', 24)}<b>${b.theirs.men.size}</b><small>${tally(b.theirs.lost)}${lostOf(b.theirs) ? ' düştü' : ''}</small></div></div>
    ${full ? `<div class="dealt" ${tip('Verilen hasar', `Sen ${Math.round(b.mine.dealt)}, ${foe} ${Math.round(b.theirs.dealt)}.`)}><small>Verilen hasar</small><i class="edge"><b style="width:${(b.mine.dealt / all) * 100}%;background:${CSS[m.me]}"></b><u style="background:${b.foe >= 0 ? CSS[b.foe] : '#8d6aa8'}"></u></i></div>
    <h5>Neden böyle bitti?</h5><ul>${b.reasons.map((r) => `<li class="${r.good ? 'good' : 'bad'}">${icon(r.icon, 18)}<span>${esc(r.text)}</span></li>`).join('') || '<li>Kısa bir karşılaşmaydı; iki taraf da ayrıldı.</li>'}</ul><p class="ask">${icon('why', 16)} ${esc(b.question)}</p><div class="row"><button data-act="look:${b.id}">${icon('eye', 15)} Yerini göster</button></div>` : ''}</section>`;
}

export function battlesHtml(m: Match): string {
  const list = m.battles.list.filter((b) => b.outcome).slice().reverse();
  return `${head('Savaş raporları', 'scroll')}<div class="body">${list.length ? list.slice(0, 20).map((b, i) => reportHtml(m, b, m.openReport ? m.openReport === b.id : i === 0)).join('') : '<p class="empty">Henüz savaşmadın. Her savaştan sonra burada kimin neden kazandığını okuyabilirsin.</p>'}</div>`;
}
