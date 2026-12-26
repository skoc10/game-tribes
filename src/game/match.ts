import { isFighter } from '../sim/combat';
import { agePrereqCount, issue, type Command } from '../sim/commands';
import { BUILDINGS, CFG, DT, RACES, UNITS, canAfford } from '../sim/data';
import { pactOf } from '../sim/diplomacy';
import { isExplored, isVisible } from '../sim/fog';
import { forecast, type Forecast } from '../sim/forecast';
import { launchable, planRoutes } from '../sim/operations';
import { inPeace } from '../sim/relations';
import { buildingById, canPlace, createGame, idleVillagers, unitById } from '../sim/state';
import { step } from '../sim/step';
import { T_CRYSTAL, T_TREE, type Form, type Game, type GameOptions, type OpKind, type Point, type ResourceKind, type Stance, type Unit } from '../sim/types';
import { buildingModel } from '../gfx/buildings';
import type { Quality } from '../gfx/stage';
import { HEX, World, type Scene } from '../gfx/world';
import { CSS } from '../ui/hud';
import { prefs } from '../ui/dom';
import { icon } from '../ui/icons';
import { Minimap } from '../ui/minimap';
import { rite, type Rite } from '../ui/modals';
import { Shell, savedQuality, type Tone } from '../ui/shell';
import { Battles, OUTCOME, lostOf, tally } from './battles';
import { Chronicle } from './chronicle';
import { Guide, type Hint } from './guide';
import { Input } from './input';
import { Approach, warning } from './foe';
import { PEOPLE, nameOf } from './lore';
import type { Sound } from './sound';

export interface Plan { kind: OpKind; units: number[]; target: Point | null; loss: number; view: { forecast: Forecast | null; foes: number; dark: boolean } | null }
export interface Ask { icon: string; title: string; text: string; points?: string[]; yes: string; run: () => void }
interface Target extends Point { name: string; icon: string }
const LEVELS: Quality[] = ['high', 'medium', 'low'];
const D = CFG.diplomacy;

/** One match being played: the simulation, its picture, its interface and everything the player has in hand. */
export class Match {
  readonly s: Game;
  readonly me = 0;
  readonly world: World;
  readonly battles: Battles;
  readonly chron: Chronicle;
  readonly guide: Guide;
  readonly shell: Shell;
  private input: Input;
  private minimap: Minimap;

  /** The player's own pause, and the one that comes with drawing up a plan. An open question or menu stops the clock by itself. */
  private stopped = false; private thinking = false; speed = 1;
  get paused(): boolean { return this.stopped || this.thinking || !!this.ask || this.menuOpen; }
  selUnits: number[] = []; selBuilding = 0; placing: string | null = null;
  drawer: '' | 'diplomacy' | 'ops' | 'battles' = ''; openRival = -1; openReport = 0;
  plan: Plan | null = null;
  hint: Hint | null = null; guideOn: boolean; goalsOpen = false;
  menuOpen = false; resultOpen = false; ask: Ask | null = null; edge = prefs.get('edge', false);
  over = false;

  private acc = 0; private last = performance.now(); private raf = 0;
  private dirty = true; private nextUi = 0; private nextWatch = 0; private hintUntil = 0; private hintNext = 0;
  private seenEvents = 0; private alerts = new Map<string, number>(); private coming = new Map<number, Approach>();
  private hpBefore = new Map<number, number>();
  private ties: string[];
  private slow = { sum: 0, n: 0, bad: 0, before: 0 };

  constructor(host: HTMLElement, readonly options: GameOptions, readonly sound: Sound, private leave: (again: GameOptions | null) => void) {
    const s = this.s = createGame(options), me = this.me;
    this.world = new World(host, s, me, (c, x, z, l) => sound.cue(c, x, z, l));
    this.world.ghostModel = (t) => buildingModel(t, s.players[me].race, s.players[me].age, HEX[me]).main;
    const q = savedQuality(); if (q !== 'auto') this.world.stage.setQuality(q);
    this.battles = new Battles(s, me); this.chron = new Chronicle(s, me); this.guide = new Guide(s, me);
    this.guideOn = prefs.get('guide', CFG.difficulty[s.difficulty].helper);
    this.ties = s.players.map((p) => this.tie(p.id));
    this.shell = new Shell(this);
    this.input = new Input(this);
    this.minimap = new Minimap(188, s, me, CSS, (x, y) => this.world.stage.jump(x, y), (x, y) => { this.input.orderAt(x, y, false); this.touch(); });
    this.shell.map.appendChild(this.minimap.canvas);
    this.battles.onStart = (b) => { if (b.foe >= 0) { this.minimap.ping(b.x, b.y, 'red'); } };
    this.battles.onOver = (b) => {
      const o = OUTCOME[b.outcome!], foe = b.foe >= 0 ? s.players[b.foe].name.replace(/ \(.*/, '') : 'yaratıklar';
      if (b.foe >= 0 || lostOf(b.mine) > 1) this.shell.toast(`${o.text} · ${b.place}: senden ${tally(b.mine.lost)}, ${foe} ${tally(b.theirs.lost)}. Nedenini Savaşlar'da oku.`, 'scroll', o.tone);
      if (b.foe >= 0 && b.mine.men.size + b.theirs.men.size >= 6) this.chron.note(b.start, 'swords', o.tone as 'good', `${b.place}: ${foe} ile savaş. ${o.text}.`);
      this.touch();
    };
    const b = s.bases[me], st = this.world.stage;
    Object.assign(st.at, { x: b.x, z: b.y, dist: 34 }); st.jump(b.x, b.y + 1, 17);
    if (!inPeace(s)) this.nextWatch = 0;
    sound.play('horn');
    this.raf = requestAnimationFrame(this.loop);
  }

  dispose(): void { cancelAnimationFrame(this.raf); this.sound.heat = 0; this.input.dispose(); this.shell.dispose(); this.world.dispose(); if ('speechSynthesis' in window) speechSynthesis.cancel(); }

  /** Something the player sees has changed: draw the interface on the next frame instead of the next tenth of a second. */
  touch(): void { this.dirty = true; }

  // --- running ------------------------------------------------------------------------------------

  private loop = (): void => {
    this.raf = requestAnimationFrame(this.loop);
    const now = performance.now(), gap = now - this.last, dt = Math.min(0.1, gap / 1000);
    this.last = now;
    this.tick(Math.min(gap, 250) / 1000);
    this.input.steer(dt);
    const st = this.world.stage;
    this.sound.ear = { x: st.at.x, z: st.at.z, dist: st.at.dist };
    const war = this.battles.active.filter((b) => b.foe >= 0).reduce((n, b) => Math.max(n, b.mine.now + b.theirs.now), 0);
    this.sound.heat += ((this.paused ? 0 : Math.min(1, war / 14)) - this.sound.heat) * 0.02;
    this.sound.music(this.paused);
    if (now >= this.nextUi || this.dirty) { this.nextUi = now + 100; this.dirty = false; this.tidy(); this.look(); this.shell.render(); this.minimap.draw(this.world, this.routes(), new Set(this.selUnits)); }
    this.world.frame(dt, this.paused ? 1 : this.acc / DT, this.scene());
    this.ease(gap);
  };

  /** Runs the simulation for this many real seconds. */
  tick(seconds: number): void {
    if (!this.paused) {
      this.acc += seconds * this.speed;
      while (this.acc >= DT && this.s.winner < 0) {
        step(this.s); this.world.feel(); this.battles.watch(); this.chron.watch(); this.acc -= DT;
        // The last fight has no quiet spell after it, so its report is written here.
        if (this.s.winner >= 0) this.battles.finish();
      }
      // Once it is decided nothing moves any more; without this the last blows would be played over and over.
      if (this.s.winner >= 0) this.acc = DT;
    }
    this.hear();
    if (!this.paused && performance.now() >= this.nextWatch) { this.nextWatch = performance.now() + 1000; this.watch(); }
  }

  /**
   * On a slow machine the picture gives way before the game does. It takes two slow spells in a row, and if the
   * simpler picture is no faster (a 30 Hz screen, a browser that rations frames) the better one comes back for good.
   */
  private ease(gap: number): void {
    const w = this.slow, st = this.world.stage;
    if (gap > 200 || document.hidden || !document.hasFocus() || savedQuality() !== 'auto') { w.sum = w.n = w.bad = 0; return; }
    w.sum += gap;
    if (++w.n < 150 || w.before < 0) return;
    const mean = w.sum / w.n, i = LEVELS.indexOf(st.quality);
    w.sum = w.n = 0;
    if (w.before > 0) {
      const helped = mean < w.before * 0.88;
      w.before = helped ? 0 : -1;
      if (!helped) { st.setQuality(LEVELS[i - 1]); return; }
    }
    w.bad = mean > 28 ? w.bad + 1 : 0;
    if (w.bad >= 2 && i < LEVELS.length - 1) { w.bad = 0; w.before = mean; st.setQuality(LEVELS[i + 1]); }
  }

  /** Drops whatever has gone from the player's hands. */
  private tidy(): void {
    const s = this.s;
    if (this.selUnits.some((id) => !unitById(s, id))) this.selUnits = this.selUnits.filter((id) => unitById(s, id));
    if (this.selBuilding && !buildingById(s, this.selBuilding)) this.selBuilding = 0;
    if (this.placing && !this.selUnits.length) this.placing = null;
    if (this.plan) this.plan.units = this.plan.units.filter((id) => unitById(s, id));
    if (this.hint && performance.now() > this.hintUntil) this.hint = null;
  }

  // --- the picture's needs --------------------------------------------------------------------------

  private hover: Scene['hover'] = null;
  private verdict: Scene['verdict'] = null;
  private arrows: Point[][] = [];
  private planAt: Point | null = null;

  /** What is under the pointer, and what it would mean to act on it. Looked up ten times a second. */
  private look(): void {
    const { x, y, in: inside } = this.input.mouse, s = this.s, w = this.world;
    this.hover = null; this.verdict = null; this.arrows = []; this.planAt = null;
    if (this.plan) {
      const p = this.plan, g = w.stage.groundAt(x, y), at = p.target ?? (inside && g.x > 0 && g.z > 0 && g.x < s.w && g.z < s.h ? { x: g.x, y: g.z } : null), men = p.units.map((id) => unitById(s, id)).filter((u): u is Unit => !!u);
      if (at && men.length) { this.planAt = at; this.arrows = planRoutes(s, p.kind, men, at.x, at.y).map((r) => r.route); }
      if (p.target) p.view = this.scout(men, p.target);
      return;
    }
    if (!inside || this.input.drag?.live || this.placing) return;
    const u = this.input.unitAt(x, y, (o) => w.sees(o.x, o.y)), b = u ? undefined : this.input.buildingAt(x, y);
    if (u || b) this.hover = { unit: u?.id ?? 0, building: b?.id ?? 0 };
    w.host.style.cursor = u || b ? 'pointer' : '';
    if (!u || u.owner === this.me) return;
    const mine = this.selUnits.map((id) => unitById(s, id)).filter((o): o is Unit => !!o && isFighter(o));
    if (!mine.length) return;
    // The question a commander has is not "can I beat this one" but "can we beat the group it stands in".
    const f = forecast(s, mine, s.units.filter((o) => o.owner === u.owner && isFighter(o) && Math.hypot(o.x - u.x, o.y - u.y) < 6 && w.sees(o.x, o.y))), a = w.crew.actors.get(u.id);
    if (a) this.verdict = { x: a.x, y: a.y + 1, z: a.z, v: f.verdict };
  }

  private scout(men: Unit[], at: Point): Plan['view'] {
    const s = this.s, me = this.me, foes = s.units.filter((u) => u.owner !== me && isFighter(u) && (u.owner < 0 || !pactOf(s, me, u.owner)) && Math.hypot(u.x - at.x, u.y - at.y) < 9 && isVisible(s, me, u.x, u.y));
    return { foes: foes.length, dark: !isVisible(s, me, at.x, at.y), forecast: foes.length && men.length ? forecast(s, men, foes) : null };
  }

  private routes(): Point[][] {
    if (this.arrows.length) return this.arrows;
    return this.s.ops.filter((o) => o.owner === this.me && o.phase !== 'done' && o.phase !== 'return').flatMap((o) => o.wings.filter((w) => w.units.length).map((w) => w.route));
  }

  private scene(): Scene {
    const { drag } = this.input, t = this.placing ? this.input.tileAt(this.placing) : null;
    return {
      me: this.me, units: new Set(this.plan ? this.plan.units : this.selUnits), building: this.selBuilding, hover: this.hover, bars: true, paused: this.paused, verdict: this.verdict,
      drag: drag?.live ? drag : null, placing: this.placing && t ? { type: this.placing, ...t, ok: canPlace(this.s, this.placing, t.tx, t.ty) } : null,
      plan: this.plan && this.planAt ? { kind: this.plan.kind, x: this.planAt.x, y: this.planAt.y, routes: this.arrows, ok: this.plan.units.length >= CFG.ops.minUnits } : null,
      nameOf: (u) => (u.type === 'villager' ? nameOf(u.id) : u.type === 'hero' && u.owner >= 0 ? PEOPLE[this.s.players[u.owner].race].leader : UNITS[u.type].name),
    };
  }

  income(): Record<ResourceKind, { men: number; rate: number }> {
    const s = this.s, p = s.players[this.me], r = RACES[p.race], out = { food: { men: 0, rate: 0 }, wood: { men: 0, rate: 0 }, crystal: { men: 0, rate: 0 } };
    for (const u of s.units) {
      if (u.owner !== this.me || (u.order.kind !== 'gather' && u.order.kind !== 'farm')) continue;
      const k: ResourceKind = u.order.kind === 'farm' ? 'food' : u.order.terrain === T_TREE ? 'wood' : u.order.terrain === T_CRYSTAL ? 'crystal' : 'food', there = !!u.path && u.pathIdx >= u.path.length;
      out[k].men++;
      if (there) out[k].rate += u.order.kind === 'farm' ? CFG.farmPerMinute * r.farm : CFG.gatherPerMinute[k] * r.gather[k];
    }
    if (r.caravan) for (const o of s.players) if (o.id !== this.me && pactOf(s, this.me, o.id)) out.crystal.rate += D.caravanPerMinute;
    return out;
  }

  /** Places worth pointing an operation at, as far as the player knows them. */
  targets(): Target[] {
    const s = this.s, me = this.me, out: Target[] = [], guard = this.plan?.kind === 'defend' || this.plan?.kind === 'patrol';
    if (guard) out.push({ name: 'Üssün', icon: icon('shield', 16), ...s.bases[me] });
    for (const p of guard ? [] : s.players) if (p.id !== me && p.alive) {
      const tc = s.buildings.find((b) => b.owner === p.id && b.type === 'towncenter' && isExplored(s, me, b.tx + 1.5, b.ty + 1.5));
      if (tc) out.push({ name: `${p.name.replace(/ \(.*/, '')} üssü`, icon: `<i class="dot" style="background:${CSS[p.id]}"></i>`, x: tc.tx + 1.5, y: tc.ty + 1.5 });
    }
    out.push({ name: 'Kadim Harabe', icon: icon('relic', 16), x: s.relic.x, y: s.relic.y });
    const home = s.bases[me], camp = s.camps.filter((c) => isExplored(s, me, c.x, c.y) && s.units.some((u) => u.owner < 0 && Math.hypot(u.x - c.x, u.y - c.y) < 7 && isVisible(s, me, u.x, u.y))).sort((a, b) => Math.hypot(a.x - home.x, a.y - home.y) - Math.hypot(b.x - home.x, b.y - home.y))[0];
    if (camp && !guard) out.push({ name: 'Yaratık kampı', icon: icon('torch', 16), x: camp.x, y: camp.y });
    return out;
  }
  aim(x: number, y: number): void { if (this.plan) { this.plan.target = { x: Math.max(0, Math.min(this.s.w - 1, x)), y: Math.max(0, Math.min(this.s.h - 1, y)) }; this.sound.play('page'); this.touch(); } }

  // --- what the player does ----------------------------------------------------------------------------

  /** Sends an order. A refusal is explained; one that would break a promise is asked about first. */
  cmd(c: Command): boolean {
    // One stray click must not start a war: the first blow against a neighbour is a question, not an order.
    if (c.type === 'attack' && !c.confirm) {
      const o = (c.building ? buildingById(this.s, c.target) : unitById(this.s, c.target))?.owner ?? -1;
      if (o >= 0 && o !== this.me && this.firstBlow(o)) { this.askWar(o, () => this.cmd({ ...c, confirm: true })); return false; }
    }
    const r = issue(this.s, this.me, c);
    this.touch();
    if (r.ok) return true;
    if (r.needsConfirm && (c.type === 'attack' || c.type === 'launch')) {
      const o = c.type === 'launch' ? launchable(this.s, this.me, c.kind, c.x, c.y).rival : (c.building ? buildingById(this.s, c.target) : unitById(this.s, c.target))?.owner ?? -1;
      const allied = o >= 0 && pactOf(this.s, this.me, o)?.allied;
      this.question({
      icon: 'swords', title: 'Verdiğin sözü bozmak üzeresin', text: r.reason ?? '', yes: 'Yine de saldır',
      points: [`Güvenilirliğin ${allied ? D.betrayalAllyTrust : D.betrayalTrust} düşer`, `${D.traitorSeconds / 60} dakika hain damgası taşırsın ve kimse seninle anlaşmaz`, `Dürüst yol: Diplomasi ekranından anlaşmayı bitir, ${D.noticeSeconds} saniye bekle`],
      run: () => { if (this.cmd({ ...c, confirm: true }) && c.type === 'launch') this.march(c.units); },
      });
    } else if (r.reason) this.shell.toast(r.reason, 'close', 'bad');
    return false;
  }

  /** Whether striking this people now would start a new war (rather than continue one, or break a pact). */
  firstBlow(o: number): boolean { return !inPeace(this.s) && !this.s.war[this.me][o] && !pactOf(this.s, this.me, o); }
  private askWar(o: number, run: () => void): void {
    const s = this.s, name = (i: number) => s.players[i].name.replace(/ \(.*/, ''), friend = s.players.find((p) => p.id !== this.me && p.id !== o && pactOf(s, o, p.id)?.allied);
    this.question({
      icon: 'swords', title: `${name(o)} ile savaş`, text: 'Şu an savaşta değilsiniz. Savaş ilan edersen askerleriniz birbirine saldırabilir.', yes: 'Savaş ilan et', run,
      points: [`İlişkiniz ${D.warRelation} düşer`, ...(friend ? [`Müttefiki ${name(friend.id)} de sana karşı savaşa girer`] : []), 'Barışmak için sonradan pakt teklif edebilirsin'],
    });
  }

  private question(a: Ask): void { this.ask = a; this.touch(); }

  select(ids: number[], add = false): void {
    this.selUnits = add ? [...new Set([...this.selUnits, ...ids])] : ids; this.selBuilding = 0; this.placing = null;
    if (ids.length) { this.world.flash(ids); this.sound.play('click'); }
    this.touch();
  }
  pick(b: number): void { this.selBuilding = b; this.selUnits = []; this.placing = null; this.sound.play('click'); this.touch(); }
  focus(ids: number[]): void { const l = ids.map((id) => unitById(this.s, id)).filter((u): u is Unit => !!u); if (l.length) this.world.stage.jump(l.reduce((n, u) => n + u.x, 0) / l.length, l.reduce((n, u) => n + u.y, 0) / l.length); }
  private army(): number[] { return this.s.units.filter((u) => u.owner === this.me && isFighter(u)).map((u) => u.id); }

  private openPlan(): void {
    if (this.plan) return;
    const chosen = this.selUnits.filter((id) => { const u = unitById(this.s, id); return u && isFighter(u); });
    // Planning is thinking time; only the hardest level keeps the clock running.
    this.thinking = this.s.difficulty !== 'komutan';
    this.plan = { kind: 'assault', units: chosen.length ? chosen : this.army().filter((id) => !unitById(this.s, id)!.op), target: null, loss: 0.5, view: null };
    this.drawer = 'ops'; this.placing = null; this.selBuilding = 0; this.sound.play('page');
  }
  /** The order is given: put the map away and watch them go. */
  private march(units: number[]): void { this.sound.play('horn'); this.closePlan(); this.drawer = ''; this.select(units); this.focus(units); }
  private closePlan(): void { if (!this.plan) return; this.plan = null; this.thinking = false; this.touch(); }

  pref(k: string, on: boolean): void { prefs.set(k, on); if (k === 'edge') this.edge = on; if (k === 'guide') this.guideOn = on; this.touch(); }

  act(a: string, arg: string): void {
    const s = this.s, me = this.me, w = this.world, st = w.stage, n = Number(arg);
    this.touch();
    switch (a) {
      case 'escape':
        if (this.ask) return this.act('no', ''); if (this.menuOpen) return this.act('menu', ''); if (this.resultOpen) return this.act('look0', '');
        if (this.placing) this.placing = null; else if (this.plan) this.act('planoff', ''); else if (this.drawer) this.drawer = ''; else this.select([]);
        return;
      case 'pause': this.stopped = !this.paused; this.thinking = false; return;
      case 'speed': this.speed = n; this.stopped = this.thinking = false; return;
      case 'menu': this.menuOpen = !this.menuOpen; return;
      case 'quality': prefs.set('quality', arg); st.setQuality(arg as Quality); return;
      case 'idle': {
        const idle = idleVillagers(s, me); if (!idle.length) { this.shell.toast('Bütün köylülerin çalışıyor.', 'check', 'good'); return; }
        const u = idle[(idle.findIndex((x) => x.id === this.selUnits[0]) + 1) % idle.length]; this.select([u.id]); st.jump(u.x, u.y, Math.min(st.want.dist, 13)); return;
      }
      case 'army': { const all = this.army(); if (!all.length) this.shell.toast('Henüz askerin yok. Kışla kur ve piyade yetiştir.', 'swords'); else { if (all.join() === this.selUnits.join()) this.focus(all); this.select(all); } return; }
      case 'hero': { const h = s.units.find((u) => u.owner === me && u.type === 'hero'); if (!h) this.shell.toast('Kahramanın Ana Merkez\'de toparlanıyor.', 'crown'); else { this.select([h.id]); st.jump(h.x, h.y); } return; }
      case 'only': this.select(this.selUnits.filter((id) => unitById(s, id)?.type === arg)); return;
      case 'relic': st.jump(s.relic.x, s.relic.y); return;
      case 'follow': {
        if (st.follow) { st.follow = null; return; }
        const id = this.selUnits[0]; if (!id) { this.shell.toast('İzlemek için önce birini seç.', 'eye'); return; }
        st.want.dist = Math.min(st.want.dist, 8); st.follow = () => { const x = w.crew.actors.get(id); return x ? { x: x.x, z: x.z } : null; };
        this.shell.toast('Kamera onu izliyor. Bırakmak için F ya da ok tuşları.', 'eye'); return;
      }
      // Orders
      case 'train': this.cmd({ type: 'train', building: this.selBuilding, unit: arg }); return;
      case 'auto': { const b = buildingById(s, this.selBuilding); if (b) this.cmd({ type: 'autoVillager', building: b.id, on: !b.autoVillager }); return; }
      case 'ageUp': if (this.cmd({ type: 'ageUp', building: this.selBuilding })) this.sound.play('chime'); return;
      case 'ageTop': { const tc = s.buildings.find((b) => b.owner === me && b.type === 'towncenter' && b.progress >= 1); if (!tc) this.shell.toast('Önce Ana Merkez gerekli.', 'close', 'bad'); else if (this.cmd({ type: 'ageUp', building: tc.id })) this.sound.play('chime'); return; }
      case 'research': this.cmd({ type: 'research', building: this.selBuilding, tech: arg }); return;
      case 'cancel': this.cmd({ type: 'cancel', building: this.selBuilding }); return;
      case 'build': this.closePlan(); this.placing = arg; return;
      case 'locked': this.shell.toast('Bu bina Kale Çağı\'nda açılır. Üstteki Kale Çağı düğmesine bak.', 'lock'); return;
      case 'explore': if (this.cmd({ type: 'explore', units: this.selUnits })) this.shell.toast('İzci yola çıktı.', 'compass', 'good'); return;
      case 'stance': this.cmd({ type: 'stance', units: this.selUnits, stance: arg as Stance }); return;
      case 'form': this.cmd({ type: 'form', units: this.selUnits, form: arg as Form }); return;
      case 'halt': for (const id of this.selUnits) { const u = unitById(s, id); if (u) this.cmd({ type: 'move', units: [id], x: u.x, y: u.y }); } return;
      // Diplomacy
      case 'drawer': if (this.plan && arg !== 'ops') this.closePlan(); this.drawer = this.drawer === arg ? '' : (arg as typeof this.drawer); if (this.plan && !this.drawer) this.closePlan(); if (this.drawer) this.sound.play('page'); if (this.drawer === 'ops' && !this.plan && this.army().length >= CFG.ops.minUnits && !s.ops.some((o) => o.owner === me && o.phase !== 'done')) this.openPlan(); if (this.drawer === 'battles') for (const b of this.battles.list) b.seen = true; if (this.drawer === 'diplomacy' && this.openRival < 0) this.openRival = s.players.find((p) => p.id !== me && p.alive)?.id ?? -1; return;
      case 'rival': this.openRival = this.openRival === n ? -1 : n; return;
      case 'accept': case 'reject': { const [from, kind] = arg.split('-'); this.cmd({ type: 'answerPact', from: Number(from), accept: a === 'accept', alliance: kind === 'a' }); return; }
      case 'pact': if (this.cmd({ type: 'proposePact', to: n })) this.sound.play('page'); return;
      case 'ally': if (this.cmd({ type: 'proposeAlliance', to: n })) this.sound.play('page'); return;
      case 'endpact': this.cmd({ type: 'endPact', other: n }); return;
      case 'gift': { const [to, kind] = arg.split('-'); if (this.cmd({ type: 'gift', to: Number(to), kind: kind as ResourceKind, amount: D.giftAmount })) this.sound.play('coin'); return; }
      case 'war': this.cmd({ type: 'declareWar', on: n }); return;
      case 'askwar':
        if (inPeace(s)) { this.shell.toast('Barış süresi bitmeden savaş ilan edilemez.', 'dove', 'bad'); return; }
        this.askWar(n, () => this.cmd({ type: 'declareWar', on: n })); return;
      // Operations
      case 'plan': this.openPlan(); return;
      case 'planall': if (this.plan) this.plan.units = this.army(); return;
      case 'opkind': if (this.plan) { this.plan.kind = arg as OpKind; this.sound.play('page'); } return;
      case 'aim': { const t = this.targets()[n]; if (t) { this.aim(t.x, t.y); st.jump(t.x, t.y, Math.max(st.want.dist, 26)); } return; }
      case 'loss': if (this.plan) this.plan.loss = n; return;
      case 'planoff': this.closePlan(); return;
      case 'launch': {
        const p = this.plan; if (!p) return;
        if (!p.target) { this.shell.toast('Önce haritada bir hedef seç.', 'flag'); return; }
        if (this.cmd({ type: 'launch', kind: p.kind, units: p.units, x: p.target.x, y: p.target.y, lossLimit: p.loss })) this.march(p.units);
        return;
      }
      case 'recall': this.cmd({ type: 'recall', op: n }); return;
      case 'opsee': case 'opsel': { const o = s.ops.find((x) => x.id === n); if (o) { const ids = o.wings.flatMap((x) => x.units); if (a === 'opsel') this.select(ids); this.focus(o.wings[0]?.units ?? ids); } return; }
      // Battles
      case 'report': {
        // The newest report stands open until another one is chosen.
        const open = this.openReport || this.battles.list.filter((b) => b.outcome).at(-1)?.id;
        this.openReport = open === n ? -1 : n; return;
      }
      case 'look': { const b = this.battles.list.find((x) => x.id === n); if (b) { st.jump(b.x, b.y, 11); this.minimap.ping(b.x, b.y, 'red'); } return; }
      case 'retreat': {
        const b = this.battles.list.find((x) => x.id === n), h = s.bases[me], dx = Math.sign(s.center.x - h.x), dy = Math.sign(s.center.y - h.y);
        const ids = b ? [...b.mine.men.keys()].filter((id) => { const u = unitById(s, id); return u && Math.hypot(u.x - b.x, u.y - b.y) < 14; }) : [];
        if (ids.length && this.cmd({ type: 'move', units: ids, x: h.x + dx * 4, y: h.y + dy * 4 })) { this.sound.play('horn'); this.shell.toast(`${ids.length} asker üsse çekiliyor. Çekilmek de bir plandır.`, 'back'); this.select(ids); }
        return;
      }
      // Guide
      case 'goals': this.goalsOpen = !this.goalsOpen; return;
      case 'hintOff': this.hint = null; return;
      case 'advice': this.hint = this.guide.hint(true) ?? { id: 'none', icon: 'check', text: 'Şu an acil bir şey görmüyorum. Sıradaki hedefin ne: büyümek mi, savunmak mı, anlaşmak mı?' }; this.hintUntil = performance.now() + 15000; return;
      case 'show': return this.point(arg);
      // Windows
      case 'yes': { const q = this.ask; this.ask = null; q?.run(); return; }
      case 'no': this.ask = null; return;
      case 'askleave': this.menuOpen = false; this.ask = { icon: 'back', title: 'Maçtan çık', text: 'Bu maç kaydedilmez. Ana menüye dönmek istiyor musun?', yes: 'Maçtan çık', run: () => this.leave(null) }; return;
      case 'leave': this.leave(null); return;
      case 'again': this.leave(this.options); return;
      case 'karne': this.resultOpen = true; return;
      case 'look0': this.resultOpen = false; return;
    }
  }

  /** Shows the player where the next step starts. */
  private point(what: string): void {
    const s = this.s, me = this.me, st = this.world.stage, unit = (t: string) => s.units.find((u) => u.owner === me && u.type === t && (t !== 'villager' || u.order.kind === 'idle')) ?? s.units.find((u) => u.owner === me && u.type === t), b = s.buildings.find((x) => x.owner === me && x.type === what);
    if (what === 'diplomacy') { if (this.drawer !== 'diplomacy') this.act('drawer', 'diplomacy'); return; }
    if (what === 'relic') return st.jump(s.relic.x, s.relic.y);
    if (what === 'army') return this.act('plan', '');
    if (b) { this.pick(b.id); st.jump(b.tx + 1.5, b.ty + 1.5, Math.min(st.want.dist, 14)); return; }
    const u = unit(what);
    if (u) { this.select([u.id]); st.jump(u.x, u.y, Math.min(st.want.dist, 13)); } else this.shell.toast(`Önce ${BUILDINGS[what]?.name ?? UNITS[what]?.name ?? 'bunu'} gerekli.`, 'why');
  }

  // --- news --------------------------------------------------------------------------------------------------

  private announce(text: string, tone: Tone, ic: string, at?: Point, key?: string, every = 0): boolean {
    const now = performance.now();
    if (key) { if (now - (this.alerts.get(key) ?? -1e9) < every * 1000) return false; this.alerts.set(key, now); }
    if (at) this.minimap.ping(at.x, at.y, tone);
    this.shell.announce(text, tone, ic);
    return true;
  }

  private tie(o: number): string { const s = this.s, me = this.me; if (o === me) return ''; const p = pactOf(s, me, o); return p ? (p.allied ? 'ally' : 'pact') : s.war[me][o] ? 'war' : ''; }

  /** Turns what the simulation reports into banners, sounds and entries in the match's story. */
  private hear(): void {
    const s = this.s, me = this.me, c = this.chron, n = this.sound, over = this.world.over;
    for (; this.seenEvents < s.events.length; this.seenEvents++) {
      const e = s.events[this.seenEvents];
      if (e.player !== me) continue;
      const at = e.x !== undefined && e.y !== undefined ? { x: e.x, y: e.y } : undefined, up = (color: string, size: number) => { if (at) over.float(at.x, this.world.height(at.x, at.y) + 1.1, at.y, e.text, color, size, 2600); };
      switch (e.kind) {
        case 'loot': up('#ffd45a', 18); n.play('coin'); if (at) this.world.sparks.burst(22, { x: at.x, y: this.world.height(at.x, at.y) + 0.5, z: at.y, life: 1.2, size: 0.08, color: 0xffd45a, glow: 1, gravity: 5 }, 1.8, 2.6); break;
        case 'level': up('#a6ecff', 18); n.play('chime'); c.note(e.time, 'crown', 'good', e.text); break;
        case 'peace': this.announce(e.text, 'gold', 'dove'); if (e.text.startsWith('Boru')) { n.play('horn'); c.note(e.time, 'clock', 'mid', 'Barış bitti.', 'peace'); } break;
        // Declarations and treaties get their own ceremony below; here only the words are kept.
        case 'war': n.speak(e.text); break;
        case 'betrayal': this.announce(e.text, 'red', 'close', at); n.play('alarm'); c.note(e.time, 'close', 'bad', e.text); break;
        case 'danger': this.announce(e.text, 'red', 'torch', at); n.play('alarm'); c.note(e.time, 'torch', 'bad', 'Ana Merkez\'in yıkıldı.'); break;
        case 'offer': this.announce(e.text, 'green', 'scroll'); n.play('chime'); break;
        case 'pact': if (!e.text.includes('yürürlükte')) { this.announce(e.text, 'grey', 'scroll'); n.play('page'); } break;
        case 'ally': if (!e.text.includes('kuruldu')) { this.announce(e.text, 'green', 'shield', at); n.play('horn'); } break;
        case 'relic': this.announce(e.text, 'gold', 'relic', s.relic); n.play('drum'); c.note(e.time, 'relic', 'mid', e.text); break;
        case 'age': this.announce(e.text, 'gold', 'up'); n.play('chime'); c.note(e.time, 'up', 'good', 'Kale Çağı\'na ulaştın.'); break;
        case 'tech': this.announce(e.text, 'gold', 'hammer'); n.play('chime'); c.note(e.time, 'hammer', 'good', e.text); break;
        case 'eliminated': this.announce(e.text, 'grey', 'flag'); n.play('sad'); c.note(e.time, 'flag', 'mid', e.text); break;
        case 'lost': this.shell.toast(e.text, 'torch', 'bad'); if (at) this.minimap.ping(at.x, at.y, 'red'); c.note(e.time, 'torch', 'bad', e.text); break;
        case 'hero': this.shell.toast(e.text, 'crown', 'bad'); c.note(e.time, 'crown', 'bad', 'Kahramanın yenildi.'); break;
        case 'op': this.shell.toast(e.text, 'map'); if (/ele geçirildi|alan bizim|vurduk/.test(e.text)) c.note(e.time, 'flag', 'good', e.text); break;
        // Reasons live in the diplomacy screen; with it closed they still have to reach the player.
        case 'why': if (this.drawer !== 'diplomacy') this.shell.toast(e.text, 'why'); break;
        default: this.shell.toast(e.text);
      }
    }
    for (const p of s.players) {
      if (p.id === me) continue;
      const now = this.tie(p.id), was = this.ties[p.id];
      if (now === was) continue;
      this.ties[p.id] = now;
      const who = p.name.replace(/ \(.*/, '');
      const kind: Rite | null = now === 'ally' ? 'ally' : now === 'pact' && was !== 'ally' ? 'pact' : now === 'war' ? (s.diplo.traitorUntil[p.id] - s.time > D.traitorSeconds - 2 || s.diplo.traitorUntil[me] - s.time > D.traitorSeconds - 2 ? 'betrayal' : 'war') : null;
      if (!kind) continue;
      rite(s, kind, me, p.id, (x) => n.play(x));
      c.note(s.time, { pact: 'scroll', ally: 'shield', war: 'swords', betrayal: 'close' }[kind], kind === 'pact' || kind === 'ally' ? 'good' : 'bad', { pact: `${who} ile Saldırmazlık Paktı.`, ally: `${who} ile Askeri İttifak.`, war: `${who} ile savaş başladı.`, betrayal: `${who} ile verilen söz bozuldu, savaş başladı.` }[kind]);
    }
    if (!this.over && (s.winner >= 0 || !s.players[me].alive)) {
      this.over = true;
      const won = s.winner === me || s.coWinner === me;
      n.play(won ? 'win' : 'sad'); this.closePlan(); this.placing = null; this.ask = null; this.menuOpen = false;
      setTimeout(() => { this.resultOpen = true; this.touch(); }, 2200);
    }
  }

  /** Once a second: is there something at home the player should know about? */
  private watch(): void {
    const s = this.s, me = this.me, base = s.bases[me], p = s.players[me];
    if (!p.alive || s.winner >= 0) return;
    for (const g of this.guide.check()) if (this.guideOn && s.time > 3) { this.shell.toast(`Tamam: ${g.title}`, 'check', 'good'); this.sound.play('chime'); }
    const now = performance.now();
    if (CFG.difficulty[s.difficulty].helper && now > this.hintNext && !this.hint) { const h = this.guide.hint(); if (h) { this.hint = h; this.hintUntil = now + 14000; this.hintNext = now + (s.difficulty === 'cirak' ? 22000 : 45000); this.sound.speak(h.text); } }
    if (p.age < 2 && agePrereqCount(s, me) >= CFG.age2.prereq && canAfford(p, CFG.age2.cost) && !s.buildings.some((b) => b.owner === me && b.research)) this.announce('Kale Çağı\'na geçebilirsin! Üstteki düğmeye bas.', 'gold', 'up', undefined, 'age-ready', 1e9);
    for (const o of s.players) {
      if (o.id === me || !o.alive) continue;
      const near = s.units.filter((u) => u.owner === o.id && isFighter(u) && u.type !== 'hero' && Math.hypot(u.x - base.x, u.y - base.y) < 13 && isVisible(s, me, u.x, u.y));
      const coming = this.coming.get(o.id) ?? new Approach(); this.coming.set(o.id, coming);
      if (near.length < 2) coming.look(s.time, near, base);
      // A lone patrol is not news; in peace, when nothing can happen, only a real army is.
      if (near.length < (inPeace(s) ? 4 : 2)) continue;
      const at = { x: near[0].x, y: near[0].y }, side = this.world.side(o.id), who = o.name.replace(/ \(.*/, '');
      if (side === 'war') { const x = coming.look(s.time, near, base); if (x) { this.announce(warning(who, x), 'red', 'swords', at); this.sound.play('alarm'); } }
      else if (side === 'ally') this.announce(`Müttefikin ${who} üssünde. Senin tarafındalar.`, 'green', 'shield', at, `ally${o.id}`, 120);
      else if (side === 'pact') this.announce(`${who} askerleri yakından geçiyor. Aranızda pakt var; saldıramazlar.`, 'green', 'scroll', at, `pact${o.id}`, 90);
      else if (inPeace(s)) this.announce(`${who} askerleri yakında. Barış sürüyor; kimse saldıramaz.`, 'grey', 'dove', at, `calm${o.id}`, 240);
      else this.announce(`${who} askerleri üssünün yakınında. Aranızda anlaşma yok: saldırabilirler!`, 'gold', 'eye', at, `near${o.id}`, 60);
    }
    for (const id of this.hpBefore.keys()) if (!buildingById(s, id)) this.hpBefore.delete(id);
    for (const b of s.buildings) {
      if (b.owner !== me) continue;
      const was = this.hpBefore.get(b.id); this.hpBefore.set(b.id, b.hp);
      if (was !== undefined && b.hp < was - 0.5 && b.progress >= 1) { const k = BUILDINGS[b.type].size / 2; if (this.announce(`${BUILDINGS[b.type].name} saldırı altında!`, 'red', 'torch', { x: b.tx + k, y: b.ty + k }, 'hit', 20)) this.sound.play('alarm'); }
    }
  }
}
