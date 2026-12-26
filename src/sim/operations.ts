import { clsOf, isFighter } from './combat';
import { setOrder } from './commands';
import { BUILDINGS, CFG, DT, RACES, UNITS } from './data';
import { openHostilities, pactOf, type Answer } from './diplomacy';
import { isExplored, isVisible } from './fog';
import { formation } from './formation';
import { walkable } from './path';
import { hostile, inPeace } from './relations';
import { log, unitById } from './state';
import type { Building, Game, OpKind, OpPhase, Operation, Point, Unit, Wing } from './types';

const O = CFG.ops;
/** Ticks between looks at how an operation is going. */
const EVERY = 5;

export const OP_NAME: Record<OpKind, string> = {
  assault: 'Meydan Hücumu', pincer: 'Kıskaç Harekâtı', raid: 'Akın', siege: 'Kuşatma', defend: 'Savunma Hattı', patrol: 'Devriye',
};
/** Operations that go against someone, as opposed to standing guard. */
const HOSTILE_KINDS = new Set<OpKind>(['assault', 'pincer', 'raid', 'siege']);

const dist = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
const alive = (s: Game, ids: number[]): Unit[] => ids.map((id) => unitById(s, id)).filter((u): u is Unit => !!u);
const crew = (s: Game, op: Operation): Unit[] => op.wings.flatMap((w) => alive(s, w.units));

/** The walkable tile centre nearest to a point, searched outwards. */
function footing(s: Game, x: number, y: number): Point {
  const cx = Math.max(1, Math.min(s.w - 2, Math.floor(x))), cy = Math.max(1, Math.min(s.h - 2, Math.floor(y)));
  for (let r = 0; r < 8; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++)
    if (Math.max(Math.abs(dx), Math.abs(dy)) === r && walkable(s, cx + dx, cy + dy)) return { x: cx + dx + 0.5, y: cy + dy + 0.5 };
  return { x: cx + 0.5, y: cy + 0.5 };
}

/** Splits a force in two halves that each hold a fair share of every class. */
function halves(units: Unit[]): [Unit[], Unit[]] {
  const sorted = units.slice().sort((a, b) => clsOf(a).localeCompare(clsOf(b)) || a.id - b.id);
  return [sorted.filter((_, i) => i % 2 === 0), sorted.filter((_, i) => i % 2 === 1)];
}

/**
 * Lays out an operation without starting it: which units go which way. The planning table draws
 * exactly this, so what the player sees on the ground is what will be marched.
 */
export function planRoutes(s: Game, kind: OpKind, units: Unit[], x: number, y: number): Wing[] {
  if (units.length === 0) return [];
  const mid = { x: units.reduce((n, u) => n + u.x, 0) / units.length, y: units.reduce((n, u) => n + u.y, 0) / units.length };
  const target = footing(s, x, y), far = dist(mid, target);
  const dx = far > 0.1 ? (target.x - mid.x) / far : 1, dy = far > 0.1 ? (target.y - mid.y) / far : 0;
  const at = (along: number, side: number): Point => footing(s, mid.x + dx * along - dy * side, mid.y + dy * along + dx * side);
  const ids = (list: Unit[]) => list.map((u) => u.id);
  const stop = Math.max(far * 0.5, far - O.jumpOff);
  if (kind === 'defend') return [{ units: ids(units), route: [target], leg: 0 }];
  if (kind === 'patrol') return [{ units: ids(units), route: [at(0, 0), target], leg: 0 }];
  if (kind === 'pincer' && units.length >= 2) {
    const bow = Math.max(5, Math.min(13, far * 0.4)), [a, b] = halves(units);
    // Each half swings out to its own side and comes at the target from the flank.
    return ([[a, 1], [b, -1]] as const).map(([list, side]) => ({
      units: ids(list), leg: 0,
      route: [at(0, side * 2), at(far * 0.5, side * bow), at(far, side * O.jumpOff), target],
    }));
  }
  if (kind === 'raid') {
    // Round the side that lies further from the middle of the map, where armies meet.
    const bow = Math.max(4, Math.min(10, far * 0.3)), l = at(far * 0.55, bow), r = at(far * 0.55, -bow);
    const side = dist(l, s.center) >= dist(r, s.center) ? l : r;
    return [{ units: ids(units), route: [at(0, 0), side, target], leg: 0 }];
  }
  return [{ units: ids(units), route: [at(0, 0), at(stop, 0), target], leg: 0 }];
}

/**
 * The rival whose known buildings or visible soldiers are at a point, or -1. Someone we already fight comes
 * before a neutral neighbour, and a partner comes last: helping an ally must not read as an attack on it.
 */
export function rivalAt(s: Game, player: number, x: number, y: number): number {
  let best = -1, bestRank = 9, bestD = 0;
  const offer = (owner: number, d: number, walls: number): void => {
    if (d >= O.targetRadius) return;
    // Among people we are not fighting, land speaks before a soldier who happens to pass by.
    const rank = s.war[player][owner] ? 0 : (pactOf(s, player, owner) ? 3 : 1) + (1 - walls);
    if (rank < bestRank || (rank === bestRank && d < bestD)) { best = owner; bestRank = rank; bestD = d; }
  };
  for (const b of s.buildings) {
    const half = BUILDINGS[b.type].size / 2;
    if (b.owner !== player && isExplored(s, player, b.tx + half, b.ty + half)) offer(b.owner, Math.hypot(b.tx + half - x, b.ty + half - y), 1);
  }
  for (const u of s.units)
    if (u.owner >= 0 && u.owner !== player && isFighter(u) && isVisible(s, player, u.x, u.y)) offer(u.owner, Math.hypot(u.x - x, u.y - y), 0);
  return best;
}

/** Orders a group to a point in its formation, fighting whatever it meets on the way. */
function send(s: Game, units: Unit[], p: Point, fight = true): void {
  if (units.length === 0) return;
  const places = formation(s, units, p.x, p.y);
  for (const u of units) setOrder(u, { kind: fight ? 'attackMove' : 'move', ...places.get(u.id)! });
}

/** Keeps a column together: everyone walks at the speed of its slowest member. */
function keepPace(s: Game, units: Unit[]): void {
  const speed = (u: Unit) => UNITS[u.type].speed * RACES[s.players[u.owner].race].speed;
  const slow = Math.min(...units.map(speed));
  for (const u of units) u.pace = slow / speed(u);
}

const say = (s: Game, op: Operation, text: string): void => log(s, op.owner, 'op', `${OP_NAME[op.kind]}: ${text}`, op.x, op.y);

function enter(s: Game, op: Operation, phase: OpPhase): void {
  op.phase = phase;
  op.since = s.time;
  op.quiet = op.still = 0;
}

function release(u: Unit): void { u.op = 0; u.pace = 0; u.charge = false; }

/** Takes a unit out of its operation, because the player has given it another order. */
export function detach(s: Game, u: Unit): void {
  if (!u.op) return;
  const op = s.ops.find((o) => o.id === u.op);
  release(u);
  if (!op) return;
  const n = crew(s, op).length;
  for (const w of op.wings) w.units = w.units.filter((id) => id !== u.id);
  // The guard's stance came with the operation, so it goes with it.
  if (op.kind === 'defend') u.stance = 'attack';
  // Soldiers called away are not losses: the share lost so far stays what it was.
  if (n > 1) op.start *= (n - 1) / n;
  else finish(s, op, 'stopped', 'askerlere başka emir verildi.');
}

export function launch(s: Game, player: number, kind: OpKind, units: Unit[], x: number, y: number, lossLimit: number, confirmed: boolean): Answer {
  if (!OP_NAME[kind]) return { ok: false, reason: 'Bilinmeyen harekât' };
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x >= s.w || y >= s.h) return { ok: false, reason: 'Hedef haritanın dışında' };
  if (units.length < O.minUnits) return { ok: false, reason: `Harekât için en az ${O.minUnits} asker gerekli` };
  const taken = new Set(units.map((u) => u.id)); // an operation whose whole force is taken over ends here
  if (s.ops.filter((o) => o.owner === player && o.phase !== 'done' && crew(s, o).some((u) => !taken.has(u.id))).length >= O.maxActive) return { ok: false, reason: `Aynı anda en fazla ${O.maxActive} harekât yürütebilirsin` };
  const rival = HOSTILE_KINDS.has(kind) ? rivalAt(s, player, x, y) : -1;
  if (rival >= 0) {
    // Marching on someone's ground is an act of war; the same questions are asked as for a direct attack.
    const allowed = openHostilities(s, player, rival, confirmed);
    if (!allowed.ok) return allowed;
  }
  for (const u of units) detach(s, u);
  const base = s.bases[player], dx = Math.sign(Math.round(s.center.x - base.x)), dy = Math.sign(Math.round(s.center.y - base.y));
  const op: Operation = {
    id: s.nextId++, owner: player, kind, x, y, target: rival, phase: 'gather', since: s.time, started: s.time,
    wings: planRoutes(s, kind, units, x, y), start: units.length,
    // Guards and patrols are never asked about losses, so they do not turn back because of them.
    lossLimit: HOSTILE_KINDS.has(kind) ? Math.max(0, Math.min(1, lossLimit)) : 0,
    home: footing(s, base.x + dx * 5 + 0.5, base.y + dy * 5 + 0.5), quiet: 0, still: 0, struck: false, result: '',
  };
  for (const u of units) { u.op = op.id; u.stance = kind === 'defend' ? 'defend' : 'attack'; }
  s.ops.push(op);
  for (const w of op.wings) { const list = alive(s, w.units); keepPace(s, list); send(s, list, w.route[0]); }
  if (kind === 'defend') { enter(s, op, 'march'); say(s, op, 'askerler hatta gidiyor.'); }
  else say(s, op, kind === 'pincer' ? 'iki kanat ayrılıp toplanıyor.' : 'askerler toplanıyor.');
  return { ok: true };
}

export function recall(s: Game, player: number, id: number): Answer {
  const op = s.ops.find((o) => o.id === id && o.owner === player && o.phase !== 'done');
  if (!op) return { ok: false, reason: 'Harekât bulunamadı' };
  // Guards and patrols are simply stood down; a force in the field walks home.
  if (!HOSTILE_KINDS.has(op.kind) || op.phase === 'return') finish(s, op, 'stopped', 'sona erdi.');
  else turnBack(s, op, 'geri çekiliyoruz.');
  return { ok: true };
}

function turnBack(s: Game, op: Operation, why: string, result: 'won' | 'stopped' = 'stopped'): void {
  enter(s, op, 'return');
  op.result = result;
  const list = crew(s, op);
  // The slow go first and the fast cover them, so nobody is left behind to be ridden down.
  for (const u of list) { u.pace = 0; u.charge = false; }
  send(s, list, op.home, false);
  say(s, op, why);
}

function finish(s: Game, op: Operation, result: Operation['result'], text: string): void {
  for (const u of crew(s, op)) { release(u); if (op.kind === 'defend') u.stance = 'attack'; }
  op.result = result;
  enter(s, op, 'done');
  say(s, op, text);
}

/** Share of a wing standing around a point. The room a formation takes grows with its size. */
function gathered(units: Unit[], p: Point): number {
  if (units.length === 0) return 1;
  const r = 3 + Math.sqrt(units.length) * 0.9;
  return units.filter((u) => dist(u, p) <= r).length / units.length;
}

/** Sends on whoever has stopped short of a point, for example after a skirmish on the way. */
function hurry(s: Game, units: Unit[], p: Point): void {
  const r = 3 + Math.sqrt(units.length) * 0.9;
  send(s, units.filter((u) => u.order.kind === 'idle' && !u.target && dist(u, p) > r), p);
}

/** Hostile buildings the operation may go for, nearest to the target first; farms and houses first on a raid. */
function prey(s: Game, op: Operation, radius: number): Building[] {
  const soft = (b: Building) => (op.kind === 'raid' && (b.type === 'farm' || b.type === 'house') ? 0 : 1);
  const d = (b: Building) => Math.hypot(b.tx + BUILDINGS[b.type].size / 2 - op.x, b.ty + BUILDINGS[b.type].size / 2 - op.y);
  return s.buildings.filter((b) => hostile(s, op.owner, b.owner) && d(b) <= radius).sort((a, b) => soft(a) - soft(b) || d(a) - d(b) || a.id - b.id);
}

function strikePhase(s: Game, op: Operation, list: Unit[]): void {
  const at = { x: op.x, y: op.y }, ours = new Set(list.map((u) => u.id)), walls = op.kind === 'siege' || op.kind === 'raid';
  // The force searches the surroundings: soldiers around the target, and anyone who has turned on us. Creatures minding their own camp are left alone unless they are the target.
  const foes = s.units.filter((o) => isFighter(o) && hostile(s, op.owner, o.owner)
    && (ours.has(o.target) || (dist(o, at) <= O.engageRadius && (o.owner >= 0 || op.target < 0))));
  const targets = walls ? prey(s, op, O.targetRadius + 2) : [];
  let free = list.filter((u) => u.order.kind === 'idle' && !u.target);
  if (foes.length) {
    const nearest = (u: Unit): Unit => foes.reduce((a, b) => (dist(b, u) < dist(a, u) ? b : a));
    // Soldiers before walls: enough men leave the walls to deal with whoever comes, the rest go on with their work.
    const hands = [...free, ...list.filter((u) => u.order.kind === 'attack' && u.order.building)].sort((a, b) => dist(a, nearest(a)) - dist(b, nearest(b)) || a.id - b.id);
    const engaged = list.filter((u) => u.target || u.order.kind === 'attackMove').length;
    const sent = new Set(targets.length ? hands.slice(0, Math.max(0, foes.length * 2 + 1 - engaged)) : hands);
    for (const u of sent) { const f = nearest(u); setOrder(u, { kind: 'attackMove', x: f.x, y: f.y }); }
    free = free.filter((u) => !sent.has(u));
  }
  // Spread over the nearest few, so a large force does not queue at one wall; move on when a wall turns out to be out of reach.
  if (targets.length) free.forEach((u, i) => setOrder(u, { kind: 'attack', target: targets[(Math.floor(i / 6) + Math.floor(op.still / 8)) % targets.length].id, building: true }));
  if (foes.length || targets.length || list.some((u) => u.target)) op.quiet = 0;
  else { op.quiet += EVERY * DT; hurry(s, list, at); }
  // Walking counts for less than standing about: a long way round is no failure, but walking to and fro for minutes is.
  if (list.some((u) => u.cooldown > 0)) { op.still = 0; op.struck = true; } else op.still += EVERY * DT * (list.some((u) => u.x !== u.px || u.y !== u.py) ? 0.35 : 1);
  if (op.kind === 'raid' && s.time - op.since >= O.raidSeconds) return op.struck ? turnBack(s, op, 'vurduk, dönüyoruz.', 'won') : turnBack(s, op, 'vuracak bir şey bulamadık, dönüyoruz.');
  if (op.quiet >= O.quietSeconds && gathered(list, at) >= 0.5) return finish(s, op, 'won', walls ? 'hedef ele geçirildi!' : 'alan bizim, karşı koyan kalmadı!');
  if (op.still >= O.stallSeconds) turnBack(s, op, 'hedefe yol bulamadık, dönüyoruz.');
}

function stepOne(s: Game, op: Operation): void {
  for (const w of op.wings) w.units = w.units.filter((id) => unitById(s, id));
  const list = crew(s, op);
  if (list.length === 0) return finish(s, op, 'lost', 'birlik düştü, kimse dönemedi.');
  const lost = 1 - list.length / op.start;
  if (op.lossLimit > 0 && lost >= op.lossLimit && (op.phase === 'march' || op.phase === 'strike'))
    return turnBack(s, op, `kayıplar %${Math.round(lost * 100)} oldu, sınır aşıldı. Geri çekiliyoruz.`);
  // A pact or an alliance signed on the way ends an operation against that side.
  if (op.target >= 0 && op.phase !== 'return' && (!s.players[op.target].alive || !hostile(s, op.owner, op.target))) {
    if (!s.players[op.target].alive) return finish(s, op, 'won', 'rakip artık yok.');
    return turnBack(s, op, 'artık savaşta değiliz, dönüyoruz.');
  }
  const waited = s.time - op.since;
  switch (op.phase) {
    case 'gather': {
      const ready = op.wings.every((w) => gathered(alive(s, w.units), w.route[0]) >= 0.8);
      if (!ready && waited < O.gatherTimeout) { for (const w of op.wings) hurry(s, alive(s, w.units), w.route[0]); return; }
      enter(s, op, 'march');
      for (const w of op.wings) { w.leg = 1; send(s, alive(s, w.units), w.route[1]); }
      say(s, op, op.kind === 'pincer' ? 'kanatlar yola çıktı.' : op.kind === 'patrol' ? 'devriye yola çıktı.' : 'yola çıktık.');
      return;
    }
    case 'march': {
      if (op.kind === 'defend') {
        if (gathered(list, op.wings[0].route[0]) >= 0.7 || waited > O.legTimeout) { enter(s, op, 'hold'); for (const u of list) u.pace = 0; say(s, op, 'hat kuruldu, nöbetteyiz.'); }
        else hurry(s, list, op.wings[0].route[0]);
        return;
      }
      if (op.kind === 'patrol') {
        const w = op.wings[0], units = alive(s, w.units);
        if (gathered(units, w.route[w.leg]) >= 0.7) { w.leg = 1 - w.leg; send(s, units, w.route[w.leg]); }
        else hurry(s, units, w.route[w.leg]);
        return;
      }
      let ready = true;
      for (const w of op.wings) {
        const units = alive(s, w.units), last = w.route.length - 2;
        if (gathered(units, w.route[w.leg]) >= 0.7) { if (w.leg < last) { w.leg++; send(s, units, w.route[w.leg]); ready = false; } }
        else { hurry(s, units, w.route[w.leg]); ready = false; }
      }
      // Wings wait for each other: the charge begins when all stand ready, or when waiting has gone on too long.
      if (!ready && waited < O.legTimeout) return;
      enter(s, op, 'strike');
      for (const w of op.wings) {
        w.leg = w.route.length - 1;
        const units = alive(s, w.units);
        for (const u of units) { u.pace = 0; u.charge = true; }
        send(s, units, w.route[w.leg]);
      }
      say(s, op, op.kind === 'pincer' ? 'iki kanat yerini aldı. Hücum!' : op.kind === 'siege' ? 'kuşatma başladı!' : 'hücum!');
      return;
    }
    case 'strike': return strikePhase(s, op, list);
    case 'hold': return hurry(s, list.filter((u) => dist(u, { x: u.postX, y: u.postY }) > 3), op.wings[0].route[0]);
    case 'return':
      if (gathered(list, op.home) >= 0.7 || waited > O.legTimeout) finish(s, op, op.result || 'stopped', `${list.length} asker eve döndü.`);
      else for (const u of list) if (u.order.kind === 'idle' && dist(u, op.home) > 5) send(s, [u], op.home, false);
  }
}

export function stepOperations(s: Game): void {
  if (s.ops.length === 0 || s.tick % EVERY !== 0) return;
  for (const op of s.ops) if (op.phase !== 'done') stepOne(s, op);
  // Finished operations stay on the list for a while, so the player can read how they ended.
  s.ops = s.ops.filter((o) => o.phase !== 'done' || s.time - o.since < 12);
}

/** Whether an operation of this kind may be aimed at a point right now, and if not, why. `rival` is the people it would be an act of war against, or -1. */
export function launchable(s: Game, player: number, kind: OpKind, x: number, y: number): Answer & { rival: number } {
  const rival = HOSTILE_KINDS.has(kind) ? rivalAt(s, player, x, y) : -1;
  if (rival >= 0 && inPeace(s)) return { ok: false, rival, reason: 'Barış sürerken bir halkın toprağına harekât yapılamaz' };
  return { ok: true, rival };
}
