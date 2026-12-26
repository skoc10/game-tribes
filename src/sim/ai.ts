import { clsOf, isFighter } from './combat';
import { agePrereqCount, issue } from './commands';
import { BUILDINGS, CFG, TECHS, canAfford, techCost, unitCost } from './data';
import { aiAccepts, allianceAllowed, allyOf, atWarWithThird, coalitionAgainst, endPact, openHostilities, pactAllowed, pactOf, power, proposeAlliance, proposePact } from './diplomacy';
import { isVisible } from './fog';
import { forecast } from './forecast';
import { walkable } from './path';
import { inPeace } from './relations';
import { relicCountdown } from './rules';
import { craftOf, drill, lastCall, sortie, underway } from './warcraft';
import { canPlace, log, nearestNode, popCap, popUsed } from './state';
import { T_BUSH, T_CRYSTAL, T_TREE, type Building, type Game, type Policy, type ResourceKind, type Unit } from './types';

const A = CFG.ai;
/** The level's settings: easier levels grow more slowly and keep smaller armies, with no change to the rules. */
const level = (s: Game) => CFG.difficulty[s.difficulty];
/** Army thresholds shrink with the level's army size, so a small army still does something with itself. */
const scaled = (s: Game, n: number) => Math.max(3, n * (level(s).armyWar / A.armyWar));
/** A seat's own strategy, where it has one; each field stands in for a built-in habit. */
const pol = (s: Game, me: number): Policy => s.players[me].policy ?? {};
const ageUpAt = (s: Game, me: number) => pol(s, me).ageUpVillagers ?? Math.min(12, level(s).villagers);
const TERRAIN: Record<ResourceKind, number> = { food: T_BUSH, wood: T_TREE, crystal: T_CRYSTAL };
const KIND_OF_TERRAIN: Record<number, ResourceKind> = { [T_BUSH]: 'food', [T_TREE]: 'wood', [T_CRYSTAL]: 'crystal' };
/** What to train against each enemy class. */
const COUNTER: Record<string, string> = { cavalry: 'infantry', archer: 'cavalry', infantry: 'archer' };
const TRAINED_AT: Record<string, string> = { infantry: 'barracks', archer: 'archery', cavalry: 'stable' };

interface View {
  s: Game; me: number; base: { x: number; y: number };
  villagers: Unit[]; soldiers: Unit[];
  /** Everyone who fights, and those of them who are not away on an operation. */
  field: Unit[]; army: Unit[];
  mine: Building[];
}

const has = (v: View, type: string, done = false): Building | undefined =>
  v.mine.find((b) => b.type === type && (!done || b.progress >= 1));

export function look(s: Game, me: number): View {
  const units = s.units.filter((u) => u.owner === me);
  return {
    s, me, base: s.bases[me],
    villagers: units.filter((u) => u.type === 'villager'),
    soldiers: units.filter((u) => isFighter(u) && u.type !== 'hero'),
    field: units.filter(isFighter),
    army: units.filter((u) => isFighter(u) && !u.op),
    mine: s.buildings.filter((b) => b.owner === me),
  };
}

/** A free site near the base with a clear ring around it, so buildings never seal anything in. */
export function findSite(v: View, type: string): { tx: number; ty: number } | null {
  const { s, base } = v, size = BUILDINGS[type].size;
  // Sites are ranked only by quantities that turn with the base (distance from the map centre, from
  // camps, and position relative to the base's own facing), never by scan order. Otherwise mirrored
  // bases build differently: one seat once put its barracks beside a camp and built farms more slowly.
  const campDistance = (x: number, y: number) => Math.min(...s.camps.map((c) => Math.hypot(c.x - x, c.y - y)));
  const bcx = base.x + 0.5, bcy = base.y + 0.5;
  const fx = s.center.x - bcx, fy = s.center.y - bcy, flen = Math.hypot(fx, fy) || 1;
  {
    let best: { tx: number; ty: number } | null = null, bestKey: number[] = [];
    for (let dy = -18; dy <= 18; dy++) for (let dx = -18; dx <= 18; dx++) {
      const tx = base.x + dx, ty = base.y + dy;
      if (!canPlace(s, type, tx, ty)) continue;
      let clear = true;
      for (let y = ty - 1; y <= ty + size && clear; y++) for (let x = tx - 1; x <= tx + size; x++) if (!walkable(s, x, y)) { clear = false; break; }
      const sx = tx + size / 2, sy = ty + size / 2;
      const camp = campDistance(sx, sy);
      // Stay out of reach of camps altogether.
      if (!clear || camp < CFG.camp.leash) continue;
      // Sideways offset from the base's facing line: positive on one hand, negative on the other.
      const side = ((sx - bcx) * fy - (sy - bcy) * fx) / flen;
      // Nearest ring first, measured from the site's centre so that mirrored sites share a ring
      // (measuring from a corner does not mirror).
      const ring = Math.ceil(Math.max(Math.abs(sx - bcx), Math.abs(sy - bcy)));
      if (ring < 3 + size / 2 || ring > 17) continue;
      const key = [-ring, Math.round(Math.hypot(sx - s.center.x, sy - s.center.y) * 2), Math.round(camp * 2), -Math.round(Math.abs(side) * 2), Math.sign(Math.round(side * 2))];
      let better = !best;
      for (let k = 0; k < key.length && !better; k++) { if (key[k] > bestKey[k]) better = true; else if (key[k] < bestKey[k]) break; }
      if (better) { best = { tx, ty }; bestKey = key; }
    }
    if (best) return best;
  }
  return null;
}

function build(v: View, type: string): boolean {
  const p = v.s.players[v.me];
  if (!canAfford(p, BUILDINGS[type].cost)) return false;
  // Easier levels pause between buildings. A lost Ana Merkez is replaced without waiting.
  const st = v.s.ai[v.me];
  if (type !== 'towncenter' && v.s.time - st.lastBuild < level(v.s).buildEvery) return false;
  const builder = v.villagers.find((u) => u.order.kind === 'idle')
    ?? v.villagers.find((u) => u.order.kind === 'gather' && u.order.terrain === T_TREE)
    ?? v.villagers.find((u) => u.order.kind !== 'build');
  const site = builder && findSite(v, type);
  if (!site || !issue(v.s, v.me, { type: 'build', units: [builder!.id], building: type, tx: site.tx, ty: site.ty }).ok) return false;
  st.lastBuild = v.s.time;
  return true;
}

const jobOf = (u: Unit): ResourceKind | null =>
  u.order.kind === 'gather' ? KIND_OF_TERRAIN[u.order.terrain] : u.order.kind === 'farm' ? 'food' : null;

function assign(v: View, u: Unit, kind: ResourceKind): boolean {
  const { s, me, base } = v;
  if (kind === 'food') {
    const farm = v.mine.find((b) => b.type === 'farm' && b.progress >= 1 && b.worker === 0);
    if (farm) return issue(s, me, { type: 'farm', units: [u.id], building: farm.id }).ok;
  }
  // Measured from the centre of the base tile: measuring from its corner is not the same for mirrored bases.
  const tile = nearestNode(s, TERRAIN[kind], base.x + 0.5, base.y + 0.5, kind === 'food' ? 14 : 24);
  if (tile >= 0) return issue(s, me, { type: 'gather', units: [u.id], tile }).ok;
  if (kind === 'food' && !v.mine.some((b) => b.type === 'farm' && b.progress < 1)) {
    const site = findSite(v, 'farm');
    if (site && issue(s, me, { type: 'build', units: [u.id], building: 'farm', tx: site.tx, ty: site.ty }).ok) return true;
  }
  return false;
}

function economy(v: View): void {
  const { s, me } = v, p = s.players[me];
  const tc = has(v, 'towncenter', true);
  if (!has(v, 'towncenter')) { build(v, 'towncenter'); return; }
  // Easier levels take their time between villagers: the slower start is the handicap, not cheaper or dearer goods.
  if (tc && tc.queue.length === 0 && v.villagers.length < (pol(s, me).villagers ?? level(s).villagers) && s.time - s.ai[me].lastVillager >= level(s).villagerEvery
    && issue(s, me, { type: 'train', building: tc.id, unit: 'villager' }).ok) s.ai[me].lastVillager = s.time;

  const share: Record<ResourceKind, number> = p.age >= 2 ? { food: 0.5, wood: 0.32, crystal: 0.18 } : { food: 0.55, wood: 0.45, crystal: 0 };
  // Do not keep mining what is already piling up (Sancaklılar also get crystal from caravans).
  if (p.res.crystal >= A.crystalEnough) { share.food += share.crystal * 0.6; share.wood += share.crystal * 0.4; share.crystal = 0; }
  if (p.res.wood > A.woodEnough && p.res.food < p.res.wood / 2) { share.food += share.wood * 0.5; share.wood *= 0.5; }
  const count: Record<ResourceKind, number> = { food: 0, wood: 0, crystal: 0 };
  for (const u of v.villagers) { const j = jobOf(u); if (j) count[j]++; }
  const need = (k: ResourceKind) => share[k] * v.villagers.length - count[k];
  const kinds: ResourceKind[] = ['food', 'wood', 'crystal'];
  const byNeed = () => kinds.slice().sort((a, b) => need(b) - need(a));
  for (const u of v.villagers) {
    if (u.order.kind !== 'idle') continue;
    for (const k of byNeed()) if (assign(v, u, k)) { count[k]++; break; }
  }
  // Shift one worker at a time from the most over-staffed job to the most under-staffed one.
  const order = byNeed(), want = order[0], spare = order[order.length - 1];
  if (need(want) >= 1.5 && need(spare) <= -1) {
    const mover = v.villagers.find((u) => jobOf(u) === spare);
    if (mover) assign(v, mover, want);
  }

  // Pick up any construction left without a builder, or it would block everything that waits on it.
  for (const b of v.mine) {
    if (b.progress >= 1 || v.villagers.some((u) => u.order.kind === 'build' && u.order.building === b.id)) continue;
    const helper = v.villagers.find((u) => u.order.kind !== 'build' && jobOf(u) !== 'crystal') ?? v.villagers[0];
    if (helper) issue(s, me, { type: 'assist', units: [helper.id], building: b.id });
  }

  const cap = popCap(s, me);
  if (cap < CFG.popMax && cap - popUsed(s, me) <= 3 && !v.mine.some((b) => b.type === 'house' && b.progress < 1)) build(v, 'house');
  if (!has(v, 'barracks') && v.villagers.length >= 7) build(v, 'barracks');
  if (p.age === 1 && tc && !tc.research && s.time >= level(s).ageUpAfter && v.villagers.length >= ageUpAt(s, me) && agePrereqCount(s, me) >= CFG.age2.prereq) issue(s, me, { type: 'ageUp', building: tc.id });
  if (p.age >= 2) {
    for (const type of ['archery', 'stable', 'blacksmith']) if (!has(v, type)) { build(v, type); break; }
    const smith = has(v, 'blacksmith', true);
    if (smith && !smith.research && pol(s, me).research !== false)
      for (const tech of Object.keys(TECHS))
        if (!p.upgrades.includes(tech) && canAfford(p, techCost(p, tech)) && issue(s, me, { type: 'research', building: smith.id, tech }).ok) break;
  }
}

/** Trains whatever counters the enemy soldiers this AI can currently see. */
function recruit(v: View): void {
  const { s, me } = v, p = s.players[me];
  const queued = v.mine.reduce((n, b) => n + b.queue.filter((q) => q.unit !== 'villager').length, 0);
  if (v.soldiers.length + queued >= (inPeace(s) ? pol(s, me).armyPeace ?? level(s).armyPeace : pol(s, me).armyWar ?? level(s).armyWar)) return;
  // While saving for the next age, keep enough aside to pay for it.
  const saving = p.age === 1 && v.villagers.length >= ageUpAt(s, me);
  const seen: Record<string, number> = {};
  for (const u of s.units)
    if (u.owner >= 0 && u.owner !== me && isFighter(u) && isVisible(s, me, u.x, u.y)) seen[clsOf(u)] = (seen[clsOf(u)] ?? 0) + 1;
  const top = Object.keys(COUNTER).sort((a, b) => (seen[b] ?? 0) - (seen[a] ?? 0))[0];
  let rotation = ['infantry', 'archer', 'cavalry'][(v.soldiers.length + queued) % 3];
  const mix = pol(s, me).mix;
  if (mix) {
    // Train whichever class is furthest below its share of the army.
    const have: Record<string, number> = { infantry: 0, archer: 0, cavalry: 0 };
    for (const u of v.soldiers) have[u.type]++;
    for (const b of v.mine) for (const q of b.queue) if (q.unit in have) have[q.unit]++;
    const total = (mix.infantry ?? 0) + (mix.archer ?? 0) + (mix.cavalry ?? 0) || 1, n = v.soldiers.length + queued + 1;
    let gap = -Infinity;
    for (const k of ['infantry', 'archer', 'cavalry'] as const) {
      const g = ((mix[k] ?? 0) / total) * n - have[k];
      if (g > gap) { gap = g; rotation = k; }
    }
  }
  // Spare crystal is best spent on cavalry.
  const rich = p.res.crystal >= A.crystalEnough ? ['cavalry'] : [];
  for (const type of [(seen[top] ?? 0) > 0 && pol(s, me).counter !== false ? COUNTER[top] : rotation, ...rich, 'infantry']) {
    const b = has(v, TRAINED_AT[type], true);
    if (!b || b.queue.length >= 2) continue;
    const cost = unitCost(p, type);
    if (saving && (p.res.food - (cost.food ?? 0) < CFG.age2.cost.food || p.res.wood - (cost.wood ?? 0) < CFG.age2.cost.wood)) continue;
    if (issue(s, me, { type: 'train', building: b.id, unit: type }).ok) return;
  }
}

const dist = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by);
const free = (u: Unit) => u.order.kind === 'idle' && u.target === 0;

/** A full army standing in ranks is this wide; anyone closer than this has arrived and is not ordered again. */
const ARRIVED = 5.5;

function sendArmy(v: View, x: number, y: number, onlyFree = true, army = v.army): void {
  const ids = army.filter((u) => (!onlyFree || free(u)) && dist(u.x, u.y, x, y) > ARRIVED).map((u) => u.id);
  if (ids.length) issue(v.s, v.me, { type: 'attackMove', units: ids, x, y });
}

/**
 * Moves the army to a target in groups. Recruits sent one at a time just feed the enemy (and, on the
 * relic, keep interrupting its timer without ever threatening it), so fresh units wait at the rally
 * point until enough have gathered; fewer are needed to reinforce a fight already under way.
 */
function marchTogether(v: View, x: number, y: number, first: number, reach: number, plan?: { walls: boolean; guarded: boolean }): void {
  const { s, me, base } = v;
  const dx = Math.sign(Math.round(s.center.x - base.x)), dy = Math.sign(Math.round(s.center.y - base.y));
  const rallyX = base.x + dx * 5 + 0.5, rallyY = base.y + dy * 5 + 0.5;
  const there = v.field.filter((u) => dist(u.x, u.y, x, y) < reach).length;
  const waiting = v.army.filter((u) => free(u) && dist(u.x, u.y, rallyX, rallyY) <= 4);
  // A planned march waits for most of the army, then goes as one; whoever comes later simply follows.
  const craft = plan ? craftOf(s, me) : null;
  const planned = !!plan && !!craft && s.time >= s.ai[me].nextOp && there === 0 && !underway(s, me).some((o) => o.kind !== 'raid');
  const enough = there > 0 ? A.campReinforce : planned ? Math.max(first, Math.ceil(v.army.length * craft.muster)) : first;
  if (waiting.length >= enough && !(planned && sortie(s, me, waiting, x, y, plan.walls, plan.guarded)))
    issue(s, me, { type: 'attackMove', units: waiting.map((u) => u.id), x, y });
  // Units already out in the field rejoin the fight rather than walk home through the enemy;
  // only those still near home gather at the rally point.
  const loose = v.army.filter((u) => free(u) && dist(u.x, u.y, rallyX, rallyY) > 4 && dist(u.x, u.y, x, y) >= reach);
  const forward = loose.filter((u) => dist(u.x, u.y, x, y) < dist(u.x, u.y, rallyX, rallyY)).map((u) => u.id);
  const home = loose.filter((u) => dist(u.x, u.y, x, y) >= dist(u.x, u.y, rallyX, rallyY)).map((u) => u.id);
  if (forward.length && there > 0) issue(s, me, { type: 'attackMove', units: forward, x, y });
  else if (forward.length) home.push(...forward);
  if (home.length) issue(s, me, { type: 'move', units: home, x: rallyX, y: rallyY });
}

/**
 * An ally under attack gets part of the army: the share nearest to hand marches to the ally's base
 * and fights whoever is raiding it, while the rest carry on. The ally is told that help is coming.
 */
function aidAlly(v: View): void {
  const { s, me } = v, st = s.ai[me], ally = allyOf(s, me);
  if (ally < 0) return;
  // Where the ally lives now, which is not always where it started.
  const tc = s.buildings.find((b) => b.owner === ally && b.type === 'towncenter');
  const home = tc ? { x: tc.tx + 1, y: tc.ty + 1 } : s.bases[ally];
  const raider = s.units.find((u) => u.owner >= 0 && u.owner !== me && u.owner !== ally && s.war[me][u.owner] && !pactOf(s, me, u.owner)
    && isFighter(u) && dist(u.x, u.y, home.x + 0.5, home.y + 0.5) < A.defendRadius);
  if (!raider) return;
  // Whoever is already helping counts towards the share, or every look would send another share. After them
  // come soldiers with nothing to do, so a guard, a siege or an operation is not pulled apart before it has to be.
  const helping = (u: Unit) => dist(u.x, u.y, raider.x, raider.y) <= ARRIVED
    || (u.order.kind === 'attackMove' && dist(u.order.x, u.order.y, home.x + 0.5, home.y + 0.5) < A.defendRadius + ARRIVED);
  const rank = (u: Unit) => (helping(u) ? 0 : free(u) && !u.op ? 1 : u.op ? 3 : 2);
  const share = v.field.slice().sort((a, b) => rank(a) - rank(b) || a.id - b.id).slice(0, Math.ceil(v.field.length * CFG.diplomacy.aidShare));
  const ids = share.filter((u) => !helping(u)).map((u) => u.id);
  if (ids.length) issue(s, me, { type: 'attackMove', units: ids, x: raider.x, y: raider.y });
  if (ids.length && s.time - st.lastAid >= CFG.diplomacy.aidNoticeSeconds) {
    st.lastAid = s.time;
    log(s, ally, 'ally', `Müttefikin ${s.players[me].name} yardıma ${ids.length} asker gönderiyor!`, raider.x, raider.y);
  }
}

/** Whether those at home can deal with the raiders in sight, so that the army in the field need not turn round. */
function holdsAlone(v: View): boolean {
  if (v.army.length === v.field.length) return true;
  const { s, me, base } = v;
  const raiders = s.units.filter((u) => u.owner >= 0 && u.owner !== me && s.war[me][u.owner] && isFighter(u)
    && dist(u.x, u.y, base.x + 0.5, base.y + 0.5) < A.defendRadius && isVisible(s, me, u.x, u.y));
  return forecast(s, v.army, raiders).edge >= 0.6;
}

/** Raiders go only for what their own people have seen: a farm built since then behind the fog is not known. */
function remember(v: View): void {
  const { s, me } = v, marks = s.ai[me].marks;
  if (!craftOf(s, me)?.ops.includes('raid')) return;
  for (const b of s.buildings) {
    if (b.owner === me || (b.type !== 'farm' && b.type !== 'house') || marks.includes(b.id)) continue;
    const n = BUILDINGS[b.type].size;
    let seen = false;
    for (let y = b.ty; y < b.ty + n && !seen; y++) for (let x = b.tx; x < b.tx + n && !seen; x++) seen = isVisible(s, me, x + 0.5, y + 0.5);
    if (seen) marks.push(b.id);
  }
}

/** A handful of riders goes for a rival's outlying farms and houses while the army stays at home. */
function raid(v: View): void {
  const { s, me } = v, st = s.ai[me], W = CFG.warcraft;
  if (inPeace(s) || s.time < st.nextRaid || !craftOf(s, me)?.ops.includes('raid') || v.army.length < W.raidArmy) return;
  const riders = v.army.filter((u) => clsOf(u) === 'cavalry' && free(u)).slice(0, W.raidRiders);
  if (riders.length < W.raidRiders) return;
  const from = riders[0], mark = s.buildings.filter((b) => b.owner !== me && s.war[me][b.owner] && !pactOf(s, me, b.owner) && st.marks.includes(b.id))
    .sort((a, b) => dist(a.tx, a.ty, from.x, from.y) - dist(b.tx, b.ty, from.x, from.y) || a.id - b.id)[0];
  if (mark && issue(s, me, { type: 'launch', kind: 'raid', units: riders.map((u) => u.id), x: mark.tx + 1, y: mark.ty + 1, lossLimit: W.raidLoss }).ok) st.nextRaid = s.time + W.raidEvery;
}

function command(v: View): void {
  const { s, me, base } = v, st = s.ai[me];
  const scout = s.units.find((u) => u.owner === me && u.type === 'scout');
  if (scout && scout.order.kind === 'idle' && s.time < 5) issue(s, me, { type: 'explore', units: [scout.id] });

  remember(v);

  // Defend the base first.
  const raider = s.units.find((u) => u.owner >= 0 && u.owner !== me && s.war[me][u.owner] && isFighter(u)
    && dist(u.x, u.y, base.x + 0.5, base.y + 0.5) < A.defendRadius && isVisible(s, me, u.x, u.y));
  if (raider) return sendArmy(v, raider.x, raider.y, false, holdsAlone(v) ? v.army : v.field);
  aidAlly(v);
  const craft = craftOf(s, me), away = craft ? underway(s, me) : [];
  // An operation that was beaten back ends the campaign: the next one starts with a fresh look at the odds. Raiders coming home change nothing.
  if (st.goal === 'attack' && away.some((o) => o.kind !== 'raid' && o.phase === 'return' && o.result === 'stopped')) st.goal = 'none';

  // War is only ever declared in strategy(); marching orders follow it.
  if (st.goal === 'attack' && st.enemy >= 0 && s.players[st.enemy].alive && s.war[me][st.enemy] && !pactOf(s, me, st.enemy)) {
    if (v.soldiers.length < A.retreatArmy) {
      st.goal = 'none';
      const hx = Math.sign(Math.round(s.center.x - base.x)), hy = Math.sign(Math.round(s.center.y - base.y));
      return sendArmy(v, base.x + hx * 5 + 0.5, base.y + hy * 5 + 0.5, false, v.field);
    }
    const targets = s.buildings.filter((b) => b.owner === st.enemy);
    const tc = targets.find((b) => b.type === 'towncenter') ?? targets[0];
    if (!tc) return;
    marchTogether(v, tc.tx + 1.5, tc.ty + 1.5, A.campReinforce, 9, craft ? { walls: true, guarded: false } : undefined);
    for (const u of v.army) {
      if (!free(u)) continue;
      if (dist(u.x, u.y, tc.tx + 1.5, tc.ty + 1.5) > 9) continue;
      {
        let best = tc, bestD = Infinity;
        for (const b of targets) { const d = dist(u.x, u.y, b.tx, b.ty); if (d < bestD) { best = b; bestD = d; } }
        issue(s, me, { type: 'attack', units: [u.id], target: best.id, building: true });
      }
    }
    return;
  }
  if (st.goal === 'relic') {
    const rival = s.relic.owner >= 0 && s.relic.owner !== me;
    // Nothing matters more than a rival about to win. Once there is just time to get there, everyone who is
    // elsewhere is called, those walking home from a lost fight included: there will be no later chance.
    if (rival) for (const o of away) {
      if (o.phase !== 'return' && dist(o.x, o.y, s.relic.x, s.relic.y) <= CFG.relic.radius + 2) continue;
      const men = v.field.filter((u) => u.op === o.id);
      if (men.length && lastCall(s, men)) issue(s, me, { type: 'attackMove', units: men.map((u) => u.id), x: s.relic.x, y: s.relic.y });
    }
    // Nor is there time then to wait for the whole army.
    return marchTogether(v, s.relic.x, s.relic.y, A.campReinforce, CFG.relic.radius + 2, craft && !(rival && lastCall(s, [base])) ? { walls: false, guarded: rival } : undefined);
  }
  if (craft) raid(v);

  // Otherwise hunt the nearest camp the army can handle, or wait in front of the base.
  let camp = -1, campD = Infinity;
  s.camps.forEach((c, i) => {
    const d = dist(c.x, c.y, base.x + 0.5, base.y + 0.5);
    if (pol(s, me).hunt !== false && c.alive > 0 && v.army.length >= A.campArmy[c.tier - 1] && d < campD) { camp = i; campD = d; }
  });
  if (camp >= 0) return marchTogether(v, s.camps[camp].x, s.camps[camp].y, A.campArmy[s.camps[camp].tier - 1], CFG.camp.leash);
  const dx = Math.sign(Math.round(s.center.x - base.x)), dy = Math.sign(Math.round(s.center.y - base.y));
  sendArmy(v, base.x + dx * 5 + 0.5, base.y + dy * 5 + 0.5);
}

/** Opens hostilities the honest way: a pact partner first gets the notice period. */
function declare(s: Game, me: number, target: number): boolean {
  if (s.war[me][target] && !pactOf(s, me, target)) return true;
  const r = openHostilities(s, me, target, false);
  if (r.ok) return true;
  const pact = pactOf(s, me, target);
  if (r.needsConfirm && pact && pact.endsAt < 0) endPact(s, me, target);
  return false;
}

function offer(s: Game, me: number, to: number): void {
  const st = s.ai[me];
  // No offers to the player it is marching against, or to whoever holds the relic.
  if (to === st.enemy && st.goal !== 'none') return;
  if (s.relic.owner === to) return;
  if (s.time - st.lastOffer[to] < 60 || !pactAllowed(s, me, to).ok) return;
  // Never offer what it would itself refuse if asked.
  if (!aiAccepts(s, me, to).ok) return;
  st.lastOffer[to] = s.time;
  proposePact(s, me, to);
}

/**
 * Armies of two players standing on a relic neither owns block each other forever. End it openly:
 * turn on whoever has the most soldiers there (a pact partner first gets the notice period).
 */
function breakStandOff(v: View): void {
  const { s, me } = v, st = s.ai[me];
  const seenBefore = st.blocker;
  st.blocker = -1;
  // Applies whoever owns the relic: an absent owner's relic can be deadlocked by two visiting armies too.
  if (s.relic.owner === me) return;
  const near = (u: Unit) => isFighter(u) && dist(u.x, u.y, s.relic.x, s.relic.y) <= CFG.relic.radius;
  if (!v.field.some(near)) return;
  const count = new Map<number, number>();
  // An ally on the relic is sharing it, not blocking it.
  const ally = allyOf(s, me);
  for (const u of s.units) if (u.owner >= 0 && u.owner !== me && u.owner !== ally && near(u)) count.set(u.owner, (count.get(u.owner) ?? 0) + 1);
  // Ties go to the lower player id so the choice does not depend on unit order.
  const rival = [...count].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
  if (!rival || rival[1] < 2) return;
  // Someone merely passing through is not a stand-off: act only if they are still there a tick later.
  st.blocker = rival[0];
  if (seenBefore !== rival[0]) return;
  st.enemy = rival[0];
  declare(s, me, rival[0]);
}

function strategy(v: View): void {
  const { s, me } = v, st = s.ai[me], p = s.players[me];
  const rivals = s.players.filter((o) => o.alive && o.id !== me);
  if (st.enemy >= 0 && !s.players[st.enemy].alive) { st.enemy = -1; st.goal = 'none'; }
  // A pact with the current target calls the march off.
  const truce = st.enemy >= 0 ? pactOf(s, me, st.enemy) : null;
  if (truce && truce.endsAt < 0) { st.enemy = -1; st.goal = 'none'; }

  const pacts = pol(s, me).pacts;
  if (pacts !== 'never' && (p.personality === 'trader' || pacts === 'always')) for (const o of rivals) offer(s, me, o.id);
  // A trader under threat, or whose friend is, ties itself to its best friend among its pact partners.
  if (pacts !== 'never' && (p.personality === 'trader' || pacts === 'always') && allyOf(s, me) < 0) {
    // Not to whoever holds the relic, and not again for a while after an offer.
    const friend = rivals.filter((o) => o.id !== s.relic.owner && (!o.isAI || atWarWithThird(s, me, o.id) || atWarWithThird(s, o.id, me)) && allianceAllowed(s, me, o.id).ok && s.time - st.lastOffer[o.id] >= 180)
      .sort((a, b) => s.diplo.relation[me][b.id] - s.diplo.relation[me][a.id] || a.id - b.id)[0];
    if (friend) { st.lastOffer[friend.id] = s.time; proposeAlliance(s, me, friend.id); }
  }
  if (inPeace(s)) return;

  // Everyone turns on a proven traitor, and on whoever is about to win with the relic.
  const traitor = rivals.find((o) => coalitionAgainst(s, o.id));
  const holder = s.relic.owner;
  if (traitor) {
    st.enemy = traitor.id;
    if (declare(s, me, traitor.id) && v.soldiers.length >= A.retreatArmy + 2) st.goal = 'attack';
    return;
  }
  const ally = allyOf(s, me);
  // An ally holding the relic is a shared victory in the making, not a threat.
  if (holder >= 0 && holder !== me && holder !== ally && relicCountdown(s) < A.relicAlarm) {
    st.enemy = holder;
    declare(s, me, holder);
    st.goal = 'relic';
    // Others who came for the same relic stand in the way just as much as its owner does.
    breakStandOff(v);
    return;
  }

  // Easier levels leave the player alone for a while after the horn: no march of its own choosing yet.
  if (s.time < s.peaceEnd + level(s).quietAfterPeace) { st.goal = 'none'; return; }

  const relicArmy = pol(s, me).relicArmy ?? scaled(s, A.relicArmy), attackArmy = pol(s, me).attackArmy ?? scaled(s, A.attackArmy);
  if (p.personality === 'trader') {
    // The trader wants the relic, and fights only those already at war with it.
    st.enemy = -1;
    st.goal = v.soldiers.length >= relicArmy * st.nerve || holder === me ? 'relic' : 'none';
    if (st.goal === 'relic') breakStandOff(v);
    return;
  }

  // The expander marches on the weakest neighbour once its army is ready, and sues for peace when losing.
  const strength = (id: number) => power(s, id) + s.buildings.filter((b) => b.owner === id).length * 50;
  const pick = pol(s, me).target === 'strongest' ? -1 : 1;
  if (st.enemy === ally) st.enemy = -1;
  if (st.enemy < 0) st.enemy = rivals.filter((o) => o.id !== ally).sort((a, b) => pick * (strength(a.id) - strength(b.id)) || a.id - b.id)[0]?.id ?? -1;
  if (st.enemy < 0) return;
  if (s.war[me][st.enemy] && power(s, me) < power(s, st.enemy) * 0.6) { if (pacts !== 'never') offer(s, me, st.enemy); st.goal = 'none'; return; }
  // Marching on a base favours the defender, so attack only with a clear edge; otherwise go for the relic.
  const edge = power(s, me) >= power(s, st.enemy) * (pol(s, me).attackEdge ?? A.attackEdge);
  if (v.soldiers.length >= attackArmy * st.nerve && edge) {
    if (declare(s, me, st.enemy)) st.goal = 'attack';
  } else if (st.goal !== 'attack' && v.soldiers.length >= relicArmy * st.nerve) {
    st.goal = 'relic';
    breakStandOff(v);
  } else if (st.goal === 'relic' && s.relic.owner !== me && v.soldiers.length < A.retreatArmy) {
    // Too few left to hold anything: fall back and rebuild.
    st.goal = 'none';
  }
}

export function stepAI(s: Game): void {
  for (const p of s.players) {
    if (!p.isAI || !p.alive) continue;
    const st = s.ai[p.id];
    const think = s.time >= st.nextThink, plan = s.time >= st.nextStrategy;
    if (!think && !plan) continue;
    const v = look(s, p.id);
    if (plan) { st.nextStrategy = s.time + A.strategySeconds; strategy(v); }
    if (think) {
      st.nextThink = s.time + level(s).think;
      economy(v);
      recruit(v);
      drill(s, p.id, v.field);
      command(v);
    }
  }
}
