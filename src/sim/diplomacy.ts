import { isFighter } from './combat';
import { CFG, DT, KINDS, RACES, UNITS } from './data';
import { log } from './state';
import type { Game, Pact, ResourceKind } from './types';

const D = CFG.diplomacy;
const BIAS = D.bias as Record<string, number>;
export interface Answer { ok: boolean; reason?: string; needsConfirm?: boolean }

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const signed = (v: number) => (v > 0 ? `+${v}` : `${v}`.replace('-', '−'));
const others = (s: Game, ...skip: number[]) => s.players.filter((p) => p.alive && !skip.includes(p.id));

export function initDiplo(s: Game): void {
  const n = s.players.length;
  const grid = <T>(make: (a: number, b: number) => T): T[][] => s.players.map((_, a) => s.players.map((_, b) => make(a, b)));
  s.diplo = {
    relation: grid((a, b) => (a === b ? 0 : (BIAS[s.players[a].personality] ?? 0) + (BIAS[s.players[b].personality] ?? 0))),
    trust: new Array(n).fill(D.startTrust),
    pacts: grid(() => null),
    traitorUntil: new Array(n).fill(-1),
    coalitionUntil: new Array(n).fill(-1),
    giftWindow: grid(() => ({ start: -999, relation: 0 })),
    giftTrustAt: new Array(n).fill(-999),
    offers: [],
    calls: [],
  };
}

export const relation = (s: Game, a: number, b: number): number => s.diplo.relation[a][b];
export const pactOf = (s: Game, a: number, b: number): Pact | null => (a < 0 || b < 0 ? null : s.diplo.pacts[a][b]);
/** A player's ally, or -1. Nobody has more than one. */
export function allyOf(s: Game, p: number): number {
  if (p < 0) return -1;
  const row = s.diplo.pacts[p];
  for (let o = 0; o < row.length; o++) if (allied(s, p, o) && s.players[o].alive) return o;
  return -1;
}
/** Allies until one of them gives notice: from that moment the alliance is over, though the pact runs out its notice. */
export function allied(s: Game, a: number, b: number): boolean {
  const pact = pactOf(s, a, b);
  return !!pact && pact.allied && pact.endsAt < 0;
}
export const isTraitor = (s: Game, p: number): boolean => s.time < s.diplo.traitorUntil[p];
export const coalitionAgainst = (s: Game, p: number): boolean => s.time < s.diplo.coalitionUntil[p];

/** Every change comes with its reason, shown in the "Neden?" log. */
export function addRelation(s: Game, a: number, b: number, delta: number, why: string): void {
  if (a === b || delta === 0) return;
  const before = s.diplo.relation[a][b];
  const v = clamp(before + delta, -100, 100);
  if (v === before) return;
  s.diplo.relation[a][b] = s.diplo.relation[b][a] = v;
  log(s, a, 'why', `${s.players[b].name} ile İlişki ${signed(v - before)} (şimdi ${v}) — ${why}`);
  log(s, b, 'why', `${s.players[a].name} ile İlişki ${signed(v - before)} (şimdi ${v}) — ${why}`);
}

export function addTrust(s: Game, p: number, delta: number, why: string): void {
  const before = s.diplo.trust[p];
  const v = clamp(before + delta, 0, 100);
  if (v === before) return;
  s.diplo.trust[p] = v;
  log(s, p, 'why', `Güvenilirlik ${signed(v - before)} (şimdi ${v}) — ${why}`);
  if (before >= D.coalitionTrust && v < D.coalitionTrust) formCoalition(s, p);
}

/** Total cost of a player's soldiers: the yardstick the AI uses to compare armies. */
export function power(s: Game, player: number): number {
  let total = 0;
  for (const u of s.units) {
    if (u.owner !== player || !isFighter(u)) continue;
    const c = UNITS[u.type].cost;
    total += (c.food ?? 0) + (c.wood ?? 0) + (c.crystal ?? 0) + (u.type === 'hero' ? 150 : 0);
  }
  return total;
}

function makePact(s: Game, a: number, b: number): void {
  const existing = s.diplo.pacts[a][b];
  // Renewing a pact keeps the alliance built on it.
  const pact: Pact = { until: Math.max(s.time, existing?.until ?? 0) + D.pactSeconds, endsAt: -1, endedBy: -1, allied: existing?.allied ?? false };
  s.diplo.pacts[a][b] = s.diplo.pacts[b][a] = pact;
  s.war[a][b] = s.war[b][a] = false;
  s.diplo.offers = s.diplo.offers.filter((o) => o.alliance || !((o.from === a && o.to === b) || (o.from === b && o.to === a)));
  for (const [x, y] of [[a, b], [b, a]]) log(s, x, 'pact', `${s.players[y].name} ile Saldırmazlık Paktı yürürlükte (${D.pactSeconds / 60} dk).`);
}

function dropPact(s: Game, a: number, b: number): void {
  s.diplo.pacts[a][b] = s.diplo.pacts[b][a] = null;
}

/** Whether the rules allow a pact between two players right now. */
export function pactAllowed(s: Game, from: number, to: number): Answer {
  if (from === to || !s.players[to]?.alive) return { ok: false, reason: 'Geçersiz taraf' };
  const pact = pactOf(s, from, to);
  if (pact && pact.endsAt >= 0) return { ok: false, reason: 'Fesih bildirildi; pakt bitmeden yenisi yapılamaz' };
  if (pact && pact.until - s.time > D.noticeSeconds) return { ok: false, reason: 'Pakt zaten yürürlükte' };
  if (isTraitor(s, from)) return { ok: false, reason: 'Hain damgası taşırken anlaşma yapamazsın' };
  if (isTraitor(s, to)) return { ok: false, reason: `${s.players[to].name} hain damgası taşıyor` };
  if (relation(s, from, to) < D.pactRelation) return { ok: false, reason: `İlişki yeterli değil (${relation(s, from, to)}/${D.pactRelation}). Hediye göndererek yükseltebilirsin.` };
  if (s.diplo.trust[from] < D.pactTrust || s.diplo.trust[to] < D.pactTrust) return { ok: false, reason: `Güvenilirlik en az ${D.pactTrust} olmalı` };
  return { ok: true };
}

/** How an AI answers an offer that the rules allow. Each personality weighs it differently. */
export function aiAccepts(s: Game, ai: number, from: number): Answer {
  const me = s.players[ai];
  if (coalitionAgainst(s, from)) return { ok: false, reason: 'Sözünü tutmayanla anlaşmam' };
  if (s.relic.owner === from) return { ok: false, reason: 'Kadim Harabe elindeyken seninle anlaşamam' };
  if (me.policy?.pacts === 'never') return { ok: false, reason: 'Kimseyle anlaşma yapmıyorum' };
  if (me.policy?.pacts === 'always') return { ok: true };
  if (me.personality === 'trader') {
    if (s.diplo.trust[from] < 50) return { ok: false, reason: `Sana yeterince güvenmiyorum (Güvenilirlik ${s.diplo.trust[from]}/50)` };
    return { ok: true };
  }
  // The expander only wants peace while it is losing.
  if (power(s, ai) < power(s, from) * 0.7) return { ok: true };
  return { ok: false, reason: 'Güçlüyken anlaşmaya ihtiyacım yok' };
}

/** Whether the rules allow two players to become allies right now. */
export function allianceAllowed(s: Game, from: number, to: number): Answer {
  if (from === to || !s.players[to]?.alive) return { ok: false, reason: 'Geçersiz taraf' };
  const pact = pactOf(s, from, to);
  if (allied(s, from, to)) return { ok: false, reason: 'Zaten müttefiksiniz' };
  // With one rival left an alliance would simply end the match.
  if (others(s).length < 3) return { ok: false, reason: 'İttifak için en az üç halk ayakta olmalı' };
  if (!pact || pact.endsAt >= 0) return { ok: false, reason: 'İttifak için önce yürürlükte bir Saldırmazlık Paktı olmalı' };
  if (allyOf(s, from) >= 0) return { ok: false, reason: 'Zaten bir müttefikin var; en fazla bir müttefik olur' };
  if (allyOf(s, to) >= 0) return { ok: false, reason: `${s.players[to].name} zaten başkasıyla müttefik` };
  if (isTraitor(s, from) || isTraitor(s, to)) return { ok: false, reason: 'Hain damgası varken ittifak kurulamaz' };
  if (relation(s, from, to) < D.allianceRelation) return { ok: false, reason: `İttifak için İlişki yeterli değil (${relation(s, from, to)}/${D.allianceRelation}). Hediye göndererek yükseltebilirsin.` };
  if (s.diplo.trust[from] < D.allianceTrust || s.diplo.trust[to] < D.allianceTrust) return { ok: false, reason: `İttifak için Güvenilirlik en az ${D.allianceTrust} olmalı` };
  return { ok: true };
}

/** Whether a is in an open war with anyone other than b. */
export const atWarWithThird = (s: Game, a: number, b: number): boolean =>
  s.players.some((o) => o.alive && o.id !== a && o.id !== b && s.war[a][o.id] && !pactOf(s, a, o.id));

/** An AI ties itself to someone only if it would not rather be fighting them. */
export function aiAcceptsAlliance(s: Game, ai: number, from: number): Answer {
  const me = s.players[ai];
  if (coalitionAgainst(s, from)) return { ok: false, reason: 'Sözünü tutmayanla ittifak kurmam' };
  if (s.relic.owner === from) return { ok: false, reason: 'Kadim Harabe elindeyken seninle ittifak kurmam' };
  if (me.policy?.pacts === 'never') return { ok: false, reason: 'Kimseyle anlaşma yapmıyorum' };
  if (me.policy?.pacts === 'always') return { ok: true };
  const threatened = atWarWithThird(s, ai, from) || atWarWithThird(s, from, ai);
  // Between two AIs an alliance answers a threat: one of them must be at war with a third. Otherwise
  // two friendly AI neighbours simply pool their armies, walk to the relic and end the match early.
  if (s.players[from].isAI) return threatened ? { ok: true } : { ok: false, reason: 'Kimse bizi tehdit etmiyorken ittifaka gerek görmüyorum' };
  // A human who has earned the relation may have a trader's alliance in peacetime too.
  if (me.personality === 'trader' || threatened || power(s, ai) < power(s, from)) return { ok: true };
  return { ok: false, reason: 'Şimdilik kimseye bağlanmak istemiyorum' };
}

function makeAlliance(s: Game, a: number, b: number): void {
  const pact = s.diplo.pacts[a][b]!;
  pact.allied = true;
  pact.until = Math.max(pact.until, s.time + D.allianceSeconds);
  s.diplo.offers = s.diplo.offers.filter((o) => !((o.from === a && o.to === b) || (o.from === b && o.to === a)));
  for (const [x, y] of [[a, b], [b, a]]) log(s, x, 'ally', `${s.players[y].name} ile Askeri İttifak kuruldu: biriniz saldırıya uğrarsa diğeri yardıma gelir, biriniz kazanırsa ikiniz kazanırsınız.`);
  for (const o of others(s, a, b)) log(s, o.id, 'why', `${s.players[a].name} ve ${s.players[b].name} Askeri İttifak kurdu.`);
  // Wars already under way count too: each partner is called on against whoever is fighting the other.
  for (const x of [a, b])
    for (const e of others(s, a, b)) if (s.war[x][e.id] && !pactOf(s, x, e.id)) callAlly(s, e.id, x);
}

export function proposeAlliance(s: Game, from: number, to: number): Answer {
  const allowed = allianceAllowed(s, from, to);
  if (!allowed.ok) return allowed;
  const target = s.players[to];
  if (!target.isAI) {
    if (!s.diplo.offers.some((o) => o.from === from && o.to === to && o.alliance))
      s.diplo.offers.push({ from, to, expires: s.time + D.offerSeconds, alliance: true });
    log(s, to, 'offer', `${s.players[from].name} Askeri İttifak teklif ediyor.`);
    return { ok: true };
  }
  const answer = aiAcceptsAlliance(s, to, from);
  if (!answer.ok) {
    log(s, from, 'why', `${target.name} ittifakı reddetti — ${answer.reason}`);
    return answer;
  }
  makeAlliance(s, from, to);
  return { ok: true };
}

/**
 * Someone has gone to war with a player who has an ally. An AI ally joins the war (a pact with the
 * attacker is ended with notice first, never broken); a human ally is called on and has a while to answer.
 */
function callAlly(s: Game, attacker: number, victim: number): void {
  const ally = allyOf(s, victim);
  if (ally < 0 || ally === attacker) return;
  const a = s.players[attacker].name, v = s.players[victim].name;
  // Already in that war: nothing to ask.
  if (s.war[ally][attacker] && !pactOf(s, ally, attacker)) return;
  if (!s.players[ally].isAI) {
    s.diplo.calls = s.diplo.calls.filter((c) => !(c.ally === ally && c.attacker === attacker));
    s.diplo.calls.push({ ally, victim, attacker, due: s.time + D.callSeconds });
    log(s, ally, 'ally', `Müttefikin ${v} saldırıya uğradı! ${D.callSeconds / 60} dakika içinde ${a} ile savaşa girmezsen aranız bozulur.`);
    return;
  }
  const pact = pactOf(s, ally, attacker);
  if (pact) { if (pact.endsAt < 0) endPact(s, ally, attacker); return; }
  addRelation(s, ally, attacker, -D.warRelation, `${s.players[ally].name} müttefiki ${v} için savaşa girdi.`);
  s.war[ally][attacker] = s.war[attacker][ally] = true;
  log(s, ally, 'war', `${a} ile savaştasın.`);
  log(s, attacker, 'war', `${s.players[ally].name}, müttefiki ${v} için sana savaş ilan etti.`);
  log(s, victim, 'ally', `Müttefikin ${s.players[ally].name} senin için ${a} ile savaşa girdi.`);
}

export function proposePact(s: Game, from: number, to: number): Answer {
  const allowed = pactAllowed(s, from, to);
  if (!allowed.ok) return allowed;
  const target = s.players[to];
  if (!target.isAI) {
    if (!s.diplo.offers.some((o) => o.from === from && o.to === to && !o.alliance))
      s.diplo.offers.push({ from, to, expires: s.time + D.offerSeconds });
    log(s, to, 'offer', `${s.players[from].name} Saldırmazlık Paktı teklif ediyor.`);
    return { ok: true };
  }
  const answer = aiAccepts(s, to, from);
  if (!answer.ok) {
    log(s, from, 'why', `${target.name} paktı reddetti — ${answer.reason}`);
    return answer;
  }
  makePact(s, from, to);
  return { ok: true };
}

export function answerOffer(s: Game, to: number, from: number, accept: boolean, alliance?: boolean): Answer {
  // Two offers from one player can be pending at once; the answer says which one it is for.
  const offer = s.diplo.offers.find((o) => o.from === from && o.to === to && (alliance === undefined || !!o.alliance === alliance));
  if (!offer) return { ok: false, reason: 'Teklif artık geçerli değil' };
  s.diplo.offers = s.diplo.offers.filter((o) => o !== offer);
  if (!accept) return { ok: true };
  if (offer.alliance) {
    const may = allianceAllowed(s, from, to);
    if (!may.ok) return may;
    makeAlliance(s, from, to);
    return { ok: true };
  }
  const allowed = pactAllowed(s, from, to);
  if (!allowed.ok) return allowed;
  // Things may have changed since the offer was made; the AI must still want it.
  // Offers made to close ranks against a common enemy stand regardless of temperament.
  const closingRanks = s.players.some((p) => p.id !== to && p.id !== from && coalitionAgainst(s, p.id));
  if (s.players[from].isAI && !closingRanks) {
    const still = aiAccepts(s, from, to);
    if (!still.ok) return { ok: false, reason: `${s.players[from].name} teklifini geri çekti — ${still.reason}` };
  }
  makePact(s, from, to);
  return { ok: true };
}

/** The honest way out: announce it, and the pact ends after the notice period. */
export function endPact(s: Game, by: number, other: number): Answer {
  const pact = pactOf(s, by, other);
  if (!pact) return { ok: false, reason: 'Aranızda pakt yok' };
  if (pact.endsAt >= 0) return { ok: false, reason: 'Fesih zaten bildirildi' };
  // Never later than the pact's own end, so notice cannot be turned into a "kept to the end" bonus.
  pact.endsAt = Math.min(s.time + D.noticeSeconds, pact.until);
  pact.endedBy = by;
  addTrust(s, by, -D.noticePenalty, `${s.players[other].name} ile paktı önceden bildirerek bitirdin.`);
  log(s, other, 'pact', `${s.players[by].name} ${pact.allied ? 'ittifakı bitirdi; pakt da' : 'paktı'} ${D.noticeSeconds} saniye sonra ${pact.allied ? 'bitecek' : 'bitireceğini bildirdi'}.`);
  log(s, by, 'pact', `${s.players[other].name} ile pakt ${D.noticeSeconds} saniye sonra bitecek.`);
  return { ok: true };
}

/** Once a player's trust falls below the threshold, the others close ranks against them for a while. */
function formCoalition(s: Game, target: number): void {
  s.diplo.coalitionUntil[target] = s.time + D.coalitionSeconds;
  const name = s.players[target].name;
  for (const p of s.players) if (p.alive) log(s, p.id, 'why', `${name} artık güvenilmez (Güvenilirlik ${s.diplo.trust[target]}): diğer halklar ona karşı birleşiyor.`);
  const rest = others(s, target);
  for (const a of rest) for (const b of rest) {
    if (a.id >= b.id || isTraitor(s, a.id) || isTraitor(s, b.id)) continue;
    // A common enemy brings the others close enough for a pact.
    const gap = D.pactRelation - relation(s, a.id, b.id);
    if (gap > 0) addRelation(s, a.id, b.id, gap, `${name} ortak düşmanınız oldu.`);
    if (a.isAI && b.isAI) makePact(s, a.id, b.id);
    else if (a.isAI !== b.isAI && !pactOf(s, a.id, b.id)) {
      // A human is only ever offered a pact, never signed up to one.
      const [ai, human] = a.isAI ? [a.id, b.id] : [b.id, a.id];
      if (!s.diplo.offers.some((o) => o.from === ai && o.to === human)) s.diplo.offers.push({ from: ai, to: human, expires: s.time + D.offerSeconds });
      log(s, human, 'offer', `${s.players[ai].name} Saldırmazlık Paktı teklif ediyor.`);
    }
  }
}

/** Attacking a pact partner without notice: a lasting cost, and everyone hears about it. */
export function betray(s: Game, traitor: number, victim: number): void {
  const wasAlly = allied(s, traitor, victim);
  dropPact(s, traitor, victim);
  const name = s.players[traitor].name;
  s.diplo.traitorUntil[traitor] = s.time + D.traitorSeconds;
  addRelation(s, traitor, victim, -D.betrayalVictim, `${name} paktı çiğnedi.`);
  for (const o of others(s, traitor, victim)) addRelation(s, traitor, o.id, -D.betrayalOthers, `${name} bir paktı çiğnedi; herkes bunu duydu.`);
  for (const o of others(s, traitor)) log(s, o.id, 'betrayal', `${name} bir paktı çiğnedi ve hain damgası yedi.`);
  // Turning on an ally costs more than breaking a pact.
  if (wasAlly) addTrust(s, traitor, -D.betrayalAllyTrust, `Müttefikin ${s.players[victim].name}'a haber vermeden saldırdın.`);
  else addTrust(s, traitor, -D.betrayalTrust, `${s.players[victim].name} ile paktın varken haber vermeden saldırdın.`);
}

/** Called when a attacks b. Returns whether the attack may go ahead and applies its diplomatic cost. */
export function openHostilities(s: Game, a: number, b: number, confirmed: boolean): Answer {
  if (s.time < s.peaceEnd) return { ok: false, reason: 'Barış süresi bitmeden başka bir halka saldıramazsın' };
  const pact = pactOf(s, a, b);
  if (pact) {
    if (!confirmed) return { ok: false, needsConfirm: true, reason: `${s.players[b].name} ile paktın var. Saldırırsan bu bir ihanet olur ve herkes bunu bilir.` };
    betray(s, a, b);
  } else if (!s.war[a][b]) {
    addRelation(s, a, b, -D.warRelation, `${s.players[a].name} savaş ilan etti.`);
  }
  if (!s.war[a][b]) {
    s.war[a][b] = s.war[b][a] = true;
    log(s, a, 'war', `${s.players[b].name} ile savaştasın.`);
    log(s, b, 'war', `${s.players[a].name} sana savaş ilan etti.`);
    callAlly(s, a, b);
  }
  return { ok: true };
}

export function gift(s: Game, from: number, to: number, kind: ResourceKind, amount: number): Answer {
  const p = s.players[from], q = s.players[to];
  if (!q || !q.alive || from === to) return { ok: false, reason: 'Geçersiz taraf' };
  if (!KINDS.includes(kind) || !Number.isInteger(amount) || amount < D.giftPerRelation) return { ok: false, reason: `Hediye en az ${D.giftPerRelation} olmalı` };
  if (p.res[kind] < amount) return { ok: false, reason: 'Yeterli kaynak yok' };
  p.res[kind] -= amount;
  q.res[kind] += amount;
  // İlişki is one shared number per pair, so the cap is per pair too: both directions use one window.
  const w = s.diplo.giftWindow[from][to];
  if (s.time - w.start >= D.giftWindow) { w.start = s.time; w.relation = 0; }
  const gain = Math.min(Math.floor(amount / D.giftPerRelation), D.giftRelationMax - w.relation);
  w.relation += gain;
  s.diplo.giftWindow[to][from] = w;
  if (gain > 0) addRelation(s, from, to, gain, `${p.name} hediye gönderdi.`);
  else log(s, from, 'why', `Hediye ulaştı ama İlişki değişmedi — ${D.giftWindow / 60} dakikada en çok +${D.giftRelationMax} kazanılır.`);
  if (s.time - s.diplo.giftTrustAt[from] >= D.giftWindow) {
    s.diplo.giftTrustAt[from] = s.time;
    addTrust(s, from, D.giftTrust, 'Hediye gönderdin.');
  }
  return { ok: true };
}

export function stepDiplomacy(s: Game): void {
  const d = s.diplo;
  const minute = Math.abs((s.time % 60) - 0) < DT / 2 && s.time > 0;
  for (const a of s.players) {
    let active = 0;
    for (const b of s.players) {
      const pact = a.id === b.id ? null : d.pacts[a.id][b.id];
      if (!pact) continue;
      if (!a.alive || !b.alive) { dropPact(s, a.id, b.id); continue; }
      active++;
      // Sancak Kervanı: steady crystal for every pact in force.
      if (RACES[a.race].caravan) a.res.crystal += (D.caravanPerMinute / 60) * DT;
      if (a.id > b.id) continue;
      if (pact.endsAt >= 0 && s.time >= pact.endsAt - 1e-9) {
        dropPact(s, a.id, b.id);
        for (const [x, y] of [[a.id, b.id], [b.id, a.id]]) log(s, x, 'pact', `${s.players[y].name} ile pakt sona erdi.`);
      } else if (s.time >= pact.until) {
        if (pact.allied) for (const [x, y] of [[a.id, b.id], [b.id, a.id]]) log(s, x, 'pact', `${s.players[y].name} ile Askeri İttifak'ın süresi doldu. Yenilemek için önce pakt teklif et.`);
        dropPact(s, a.id, b.id);
        for (const x of [a.id, b.id]) addTrust(s, x, D.pactKeptTrust, 'Bir paktı süresinin sonuna kadar tuttun.');
      }
    }
    if (minute && active > 0 && a.alive) addTrust(s, a.id, D.trustPerMinute, 'Yürürlükte anlaşman var.');
  }
  d.offers = d.offers.filter((o) => s.time < o.expires && s.players[o.from].alive);
  // Calls to arms: answered by being at war with the attacker (or having given notice on a pact with them).
  d.calls = d.calls.filter((c) => {
    // The call lapses with the alliance, with any of the three, and with the war it was about.
    const still = allied(s, c.ally, c.victim) && s.players[c.attacker].alive && s.players[c.victim].alive && s.players[c.ally].alive
      && s.war[c.attacker][c.victim] && !pactOf(s, c.attacker, c.victim);
    if (!still) return false;
    const pact = pactOf(s, c.ally, c.attacker);
    if ((s.war[c.ally][c.attacker] && !pact) || (pact && pact.endsAt >= 0)) return false;
    if (s.time < c.due) return true;
    addRelation(s, c.ally, c.victim, -D.callRelation, `${s.players[c.ally].name} müttefikinin yardım çağrısına gelmedi.`);
    addTrust(s, c.ally, -D.callTrust, 'Müttefikinin yardım çağrısını yanıtsız bıraktın.');
    return false;
  });
}
