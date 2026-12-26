import { describe, expect, it } from 'vitest';
import { issue } from '../src/sim/commands';
import { CFG } from '../src/sim/data';
import { aiAcceptsAlliance, allianceAllowed, allyOf, pactOf } from '../src/sim/diplomacy';
import { addUnit, createGame } from '../src/sim/state';
import type { Game } from '../src/sim/types';
import { run, squad, tcOf } from './helpers';

const D = CFG.diplomacy;
/** Seat 0 is human; 1 and 2 are AI traders, 3 an AI expander. Peace is already over. */
const game = (humans: number[] = [0]): Game => createGame({
  seed: 9, peaceSeconds: 0,
  players: [0, 1, 2, 3].map((i) => ({ race: (['sancak', 'tasocak', 'sancak', 'kul'] as const)[i], isAI: !humans.includes(i), personality: i === 3 ? 'expander' as const : 'trader' as const })),
});
const pact = (s: Game, a: number, b: number) => { s.diplo.pacts[a][b] = s.diplo.pacts[b][a] = { until: s.time + 300, endsAt: -1, endedBy: -1, allied: false }; };
const friends = (s: Game, a: number, b: number) => { pact(s, a, b); s.diplo.relation[a][b] = s.diplo.relation[b][a] = 60; };

describe('Askeri İttifak', () => {
  it('needs a pact, enough relation and trust, and allows one ally only', () => {
    const s = game();
    s.diplo.relation[0][1] = s.diplo.relation[1][0] = 60;
    expect(allianceAllowed(s, 0, 1).ok).toBe(false);
    pact(s, 0, 1);
    s.diplo.relation[0][1] = s.diplo.relation[1][0] = D.allianceRelation - 1;
    expect(allianceAllowed(s, 0, 1).ok).toBe(false);
    s.diplo.relation[0][1] = s.diplo.relation[1][0] = 60;
    expect(issue(s, 0, { type: 'proposeAlliance', to: 1 }).ok).toBe(true);
    expect(allyOf(s, 0)).toBe(1);
    expect(pactOf(s, 0, 1)!.until).toBeGreaterThanOrEqual(s.time + D.allianceSeconds);
    friends(s, 0, 2);
    expect(issue(s, 0, { type: 'proposeAlliance', to: 2 }).ok).toBe(false);
    friends(s, 1, 2);
    expect(allianceAllowed(s, 2, 1).ok).toBe(false);
  });

  it('an AI ally goes to war with whoever attacks its ally, and sends soldiers to the ally\'s base', () => {
    const s = game();
    s.players.forEach((p) => { if (p.id !== 1) s.units = s.units.filter((u) => u.owner !== p.id || u.type !== 'hero'); });
    friends(s, 0, 1);
    expect(issue(s, 0, { type: 'proposeAlliance', to: 1 }).ok).toBe(true);
    const mine = squad(s, 1, 'infantry', 8, s.bases[1].x + 4, s.bases[1].y - 4);
    const tc = tcOf(s, 0);
    const raiders = squad(s, 3, 'infantry', 3, tc.tx + 5, tc.ty);
    expect(issue(s, 3, { type: 'attack', units: raiders.map((u) => u.id), target: tc.id, building: true }).ok).toBe(true);
    expect(s.war[1][3]).toBe(true);
    expect(s.events.some((e) => e.player === 0 && e.kind === 'ally')).toBe(true);
    run(s, 6);
    const marching = mine.filter((u) => u.order.kind === 'attackMove' && Math.hypot(u.order.x - tc.tx, u.order.y - tc.ty) < 12);
    expect(marching.length).toBeGreaterThanOrEqual(3);
    expect(marching.length).toBeLessThanOrEqual(Math.ceil(9 * D.aidShare));
    // Looking again must not send another share: half the army stays at home.
    run(s, 8);
    expect(mine.filter((u) => Math.hypot(u.x - s.bases[1].x, u.y - s.bases[1].y) > 12).length).toBeLessThanOrEqual(Math.ceil(9 * D.aidShare));
    expect(s.events.some((e) => e.player === 0 && e.kind === 'ally' && e.text.includes('asker gönderiyor'))).toBe(true);
  });

  it('an AI ally that has a pact with the attacker ends it with notice instead of breaking it', () => {
    const s = game();
    friends(s, 0, 1);
    issue(s, 0, { type: 'proposeAlliance', to: 1 });
    pact(s, 1, 3);
    const raiders = squad(s, 3, 'infantry', 2, tcOf(s, 0).tx + 5, tcOf(s, 0).ty);
    issue(s, 3, { type: 'attack', units: raiders.map((u) => u.id), target: tcOf(s, 0).id, building: true });
    expect(s.war[1][3]).toBe(false);
    expect(pactOf(s, 1, 3)!.endsAt).toBeGreaterThan(s.time);
    expect(s.diplo.trust[1]).toBe(D.startTrust - D.noticePenalty);
  });

  it('a human ally is called on, and pays in relation and trust for not answering', () => {
    const s = game([0, 3]);
    friends(s, 0, 1);
    issue(s, 0, { type: 'proposeAlliance', to: 1 });
    const raiders = squad(s, 3, 'infantry', 1, 2, 2);
    issue(s, 3, { type: 'attack', units: raiders.map((u) => u.id), target: tcOf(s, 1).id, building: true });
    expect(s.diplo.calls).toHaveLength(1);
    const before = s.diplo.relation[0][1], trust = s.diplo.trust[0];
    s.units = s.units.filter((u) => u.owner !== 3 || u.type === 'villager');
    run(s, D.callSeconds + 1);
    expect(s.diplo.calls).toHaveLength(0);
    expect(s.diplo.relation[0][1]).toBe(before - D.callRelation);
    expect(s.diplo.trust[0]).toBeLessThan(trust);
  });

  it('answering the call by joining the war costs nothing', () => {
    const s = game([0, 3]);
    friends(s, 0, 1);
    issue(s, 0, { type: 'proposeAlliance', to: 1 });
    const raiders = squad(s, 3, 'infantry', 1, 2, 2);
    issue(s, 3, { type: 'attack', units: raiders.map((u) => u.id), target: tcOf(s, 1).id, building: true });
    const before = s.diplo.relation[0][1];
    const me = squad(s, 0, 'infantry', 1, 4, 4);
    expect(issue(s, 0, { type: 'attack', units: [me[0].id], target: raiders[0].id, building: false }).ok).toBe(true);
    run(s, 1);
    expect(s.diplo.calls).toHaveLength(0);
    run(s, D.callSeconds + 1);
    expect(s.diplo.relation[0][1]).toBeGreaterThanOrEqual(before);
  });

  it('turning on an ally costs more trust than breaking a pact', () => {
    const s = game([0, 1]);
    friends(s, 0, 1);
    issue(s, 0, { type: 'proposeAlliance', to: 1 });
    issue(s, 1, { type: 'answerPact', from: 0, accept: true });
    expect(allyOf(s, 0)).toBe(1);
    const me = squad(s, 0, 'infantry', 1, 4, 4);
    expect(issue(s, 0, { type: 'attack', units: [me[0].id], target: tcOf(s, 1).id, building: true }).needsConfirm).toBe(true);
    issue(s, 0, { type: 'attack', units: [me[0].id], target: tcOf(s, 1).id, building: true, confirm: true });
    expect(s.diplo.trust[0]).toBe(D.startTrust - D.betrayalAllyTrust);
    expect(allyOf(s, 0)).toBe(-1);
  });

  it('allies share the relic: neither blocks the other and both win', () => {
    const s = game([0, 1]);
    s.units = s.units.filter((u) => u.type === 'villager');
    friends(s, 0, 1);
    issue(s, 0, { type: 'proposeAlliance', to: 1 });
    issue(s, 1, { type: 'answerPact', from: 0, accept: true });
    addUnit(s, 0, 'infantry', s.relic.x + 0.5, s.relic.y + 0.5);
    addUnit(s, 1, 'infantry', s.relic.x - 0.5, s.relic.y - 0.5);
    run(s, CFG.relic.captureTime + 2);
    expect(s.relic.owner).toBe(0);
    s.units = s.units.filter((u) => !(u.owner === 0 && u.type === 'infantry'));
    run(s, 5);
    expect(s.relic.counting).toBe(true);
    run(s, CFG.relic.holdToWin);
    expect(s.winner).toBe(0);
    expect(s.coWinner).toBe(1);
  });

  it('when the last two standing are allies the match ends in a shared victory', () => {
    const s = game([0, 1]);
    friends(s, 0, 1);
    issue(s, 0, { type: 'proposeAlliance', to: 1 });
    issue(s, 1, { type: 'answerPact', from: 0, accept: true });
    for (const p of [2, 3]) { s.players[p].alive = false; s.units = s.units.filter((u) => u.owner !== p); }
    run(s, 1);
    expect(s.winner).toBe(0);
    expect(s.coWinner).toBe(1);
  });

  it('two AI traders ally only once one of them is at war with a third', () => {
    const s = game([]);
    s.ai.forEach((st) => { st.nextThink = st.nextStrategy = 1e9; });
    friends(s, 1, 2);
    // Asked directly, in either direction: no threat, no alliance.
    expect(aiAcceptsAlliance(s, 1, 2).ok).toBe(false);
    expect(aiAcceptsAlliance(s, 2, 1).ok).toBe(false);
    expect(issue(s, 1, { type: 'proposeAlliance', to: 2 }).ok).toBe(false);
    expect(allyOf(s, 1)).toBe(-1);
    // The expander attacks one of them: now both the attacked and its friend will agree.
    const raiders = squad(s, 3, 'infantry', 1, 2, 2);
    expect(issue(s, 3, { type: 'attack', units: [raiders[0].id], target: tcOf(s, 2).id, building: true }).ok).toBe(true);
    expect(aiAcceptsAlliance(s, 1, 2).ok).toBe(true);
    expect(aiAcceptsAlliance(s, 2, 1).ok).toBe(true);
    // Left to themselves they then propose it.
    s.ai.forEach((st) => { st.nextStrategy = 0; });
    run(s, 1);
    expect(allyOf(s, 1)).toBe(2);
  });

  it('a strategy that always takes pacts does not exempt an AI pair from needing a threat', () => {
    const s = game([]);
    s.ai.forEach((st) => { st.nextThink = st.nextStrategy = 1e9; });
    s.players[1].policy = { pacts: 'always' };
    friends(s, 1, 2);
    expect(aiAcceptsAlliance(s, 1, 2).ok).toBe(false);
  });

  it('a war that began before the alliance still brings the new ally in', () => {
    const s = game();
    const raiders = squad(s, 3, 'infantry', 3, tcOf(s, 0).tx + 5, tcOf(s, 0).ty);
    issue(s, 3, { type: 'attack', units: raiders.map((u) => u.id), target: tcOf(s, 0).id, building: true });
    expect(s.war[1][3]).toBe(false);
    friends(s, 0, 1);
    expect(issue(s, 0, { type: 'proposeAlliance', to: 1 }).ok).toBe(true);
    expect(s.war[1][3]).toBe(true);
    squad(s, 1, 'infantry', 6, s.bases[1].x + 4, s.bases[1].y - 4);
    run(s, 6);
    expect(s.events.some((e) => e.player === 0 && e.text.includes('asker gönderiyor'))).toBe(true);
  });

  it('an AI ally arriving on the relic does not turn on its ally', () => {
    const s = game();
    s.units = s.units.filter((u) => u.type === 'villager');
    friends(s, 0, 1);
    issue(s, 0, { type: 'proposeAlliance', to: 1 });
    s.relic.owner = 0;
    for (let i = 0; i < 4; i++) addUnit(s, 0, 'infantry', s.relic.x + 0.5, s.relic.y + 0.5);
    for (let i = 0; i < 4; i++) addUnit(s, 1, 'infantry', s.relic.x - 0.5, s.relic.y - 0.5);
    s.ai[1].goal = 'relic';
    run(s, CFG.ai.strategySeconds * 3 + 2);
    expect(allyOf(s, 0)).toBe(1);
    expect(pactOf(s, 0, 1)!.endsAt).toBe(-1);
    expect(s.relic.counting).toBe(true);
  });

  it('giving notice ends the alliance at once, though the pact runs out its notice', () => {
    const s = game([0, 1]);
    friends(s, 0, 1);
    issue(s, 0, { type: 'proposeAlliance', to: 1 });
    issue(s, 1, { type: 'answerPact', from: 0, accept: true, alliance: true });
    expect(allyOf(s, 0)).toBe(1);
    issue(s, 0, { type: 'endPact', other: 1 });
    expect(allyOf(s, 0)).toBe(-1);
    expect(pactOf(s, 0, 1)).not.toBeNull();
    for (const p of [2, 3]) { s.players[p].alive = false; s.units = s.units.filter((u) => u.owner !== p); }
    run(s, 1);
    expect(s.winner).toBe(-1);
  });

  it('no alliance with the last rival standing', () => {
    const s = game();
    friends(s, 0, 1);
    for (const p of [2, 3]) s.players[p].alive = false;
    expect(issue(s, 0, { type: 'proposeAlliance', to: 1 }).ok).toBe(false);
  });

  it('an AI will not ally with whoever holds the relic', () => {
    const s = game();
    friends(s, 0, 1);
    s.relic.owner = 0;
    expect(issue(s, 0, { type: 'proposeAlliance', to: 1 }).ok).toBe(false);
  });

  it('a call lapses without penalty when the war it was about ends', () => {
    const s = game([0, 3]);
    friends(s, 0, 1);
    issue(s, 0, { type: 'proposeAlliance', to: 1 });
    const raiders = squad(s, 3, 'infantry', 1, 2, 2);
    issue(s, 3, { type: 'attack', units: raiders.map((u) => u.id), target: tcOf(s, 1).id, building: true });
    expect(s.diplo.calls).toHaveLength(1);
    const before = s.diplo.relation[0][1], trust = s.diplo.trust[0];
    pact(s, 3, 1);
    run(s, D.callSeconds + 1);
    expect(s.diplo.calls).toHaveLength(0);
    expect(s.diplo.relation[0][1]).toBe(before);
    expect(s.diplo.trust[0]).toBeGreaterThanOrEqual(trust);
  });

  it('a human can answer a call by declaring war without a target in sight', () => {
    const s = game([0, 3]);
    friends(s, 0, 1);
    issue(s, 0, { type: 'proposeAlliance', to: 1 });
    const raiders = squad(s, 3, 'infantry', 1, 2, 2);
    issue(s, 3, { type: 'attack', units: raiders.map((u) => u.id), target: tcOf(s, 1).id, building: true });
    expect(issue(s, 0, { type: 'declareWar', on: 3 }).ok).toBe(true);
    expect(s.war[0][3]).toBe(true);
    run(s, 1);
    expect(s.diplo.calls).toHaveLength(0);
  });

  it('a pact offer and an alliance offer from one player are answered separately', () => {
    const s = game([0, 1]);
    friends(s, 0, 1);
    s.diplo.pacts[0][1]!.until = s.time + 30;
    s.diplo.pacts[1][0]!.until = s.time + 30;
    expect(issue(s, 0, { type: 'proposeAlliance', to: 1 }).ok).toBe(true);
    expect(issue(s, 0, { type: 'proposePact', to: 1 }).ok).toBe(true);
    expect(s.diplo.offers).toHaveLength(2);
    expect(issue(s, 1, { type: 'answerPact', from: 0, accept: true, alliance: false }).ok).toBe(true);
    expect(allyOf(s, 0)).toBe(-1);
    expect(issue(s, 1, { type: 'answerPact', from: 0, accept: true, alliance: true }).ok).toBe(true);
    expect(allyOf(s, 0)).toBe(1);
  });

  it('an ally arriving does not restart a capture already under way', () => {
    const s = game([0, 1]);
    s.units = s.units.filter((u) => u.type === 'villager');
    friends(s, 0, 1);
    issue(s, 0, { type: 'proposeAlliance', to: 1 });
    issue(s, 1, { type: 'answerPact', from: 0, accept: true, alliance: true });
    addUnit(s, 1, 'infantry', s.relic.x + 0.5, s.relic.y + 0.5);
    run(s, 10);
    addUnit(s, 0, 'infantry', s.relic.x - 0.5, s.relic.y - 0.5);
    run(s, 5);
    expect(s.relic.captor).toBe(1);
    expect(s.relic.progress).toBeGreaterThan(14);
  });
});
