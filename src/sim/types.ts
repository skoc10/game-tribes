export type ResourceKind = 'food' | 'wood' | 'crystal';
export type Resources = Record<ResourceKind, number>;
export type Cost = Partial<Resources>;
export type RaceId = 'sancak' | 'kul' | 'yaprak' | 'tasocak';

export const T_GRASS = 0;
export const T_TREE = 1;
export const T_BUSH = 2;
export const T_CRYSTAL = 3;

export interface UnitDef {
  name: string; cls: string; cost: Cost; hp: number; damage: number; range: number;
  speed: number; sight: number; trainTime: number; pop: number;
}
export interface BuildingDef {
  name: string; cost: Cost; hp: number; size: number; buildTime: number; pop: number;
  trains: string[]; age: number; sight: number;
}
export interface RaceDef {
  name: string; gather: Resources; farm: number; unitCost: Record<string, number>;
  trainTime: number; buildingHp: number; techCost: number; loot: boolean; caravan: boolean;
  /** Multipliers on unit hit points and movement speed; flat bonuses to archer range and infantry armour. */
  unitHp: number; speed: number; archerRange: number; infantryArmor: number;
}

export type Order =
  | { kind: 'idle' }
  | { kind: 'move'; x: number; y: number }
  | { kind: 'gather'; tile: number; terrain: number }
  | { kind: 'farm'; building: number }
  | { kind: 'build'; building: number }
  | { kind: 'attack'; target: number; building: boolean }
  | { kind: 'attackMove'; x: number; y: number }
  /** skip: tiles found unreachable, so the scout does not keep trying them. */
  | { kind: 'explore'; skip: number[] };

export interface Unit {
  id: number; owner: number; type: string; x: number; y: number; hp: number;
  /** Position at the start of the current tick. Combat decisions read these, so the order units are processed in cannot matter. */
  px: number; py: number;
  order: Order; path: number[] | null; pathIdx: number; pathKey: string;
  /** Seconds until the next attack. */
  cooldown: number;
  /** Unit id picked automatically to fight, 0 if none. */
  target: number;
  /** Multiplier on base hp and damage (hero level, camp tier). */
  scale: number;
  /** Index into Game.camps for neutral beasts, -1 otherwise. */
  camp: number;
  /** Race multiplier on hit points, fixed when the unit is created. */
  hpMult: number;
  /** How the soldier behaves when left to itself, and the shape it fights in. */
  stance: Stance; form: Form;
  /** Whether enough comrades stand close enough for the formation's effects to apply right now. */
  inForm: boolean;
  /** Where a defending soldier returns to after a fight. */
  postX: number; postY: number;
  /** Operation this unit belongs to, 0 if none. */
  op: number;
  /** Speed limit while marching with others, 0 for none. */
  pace: number;
  /** Momentum of a coordinated charge: ready from the signal, and from the first blow it lasts until surgeUntil. */
  charge: boolean; surgeUntil: number;
}

/** attack: chase what comes near. defend: fight nearby, then return to the post. hold: never leave the spot. */
export type Stance = 'attack' | 'defend' | 'hold';
/** line: the plain battle line. wedge: hits hard. shield: shrugs off arrows. loose: hard to hit from afar. */
export type Form = 'line' | 'wedge' | 'shield' | 'loose';

/**
 * What happened during the last tick, for whoever is watching (graphics, sound, battle reports).
 * Nothing in the simulation reads it back.
 */
export type Fx =
  | { kind: 'strike'; from: number; owner: number; cls: string; x: number; y: number; to: number; toOwner: number; toCls: string;
      building: boolean; tx: number; ty: number; dmg: number; mult: number; ranged: boolean; kill: boolean }
  | { kind: 'death'; id: number; owner: number; type: string; x: number; y: number }
  | { kind: 'razed'; id: number; owner: number; type: string; tx: number; ty: number }
  | { kind: 'spawn'; id: number; owner: number; type: string; x: number; y: number }
  | { kind: 'built'; id: number; owner: number; type: string };

export type OpKind = 'assault' | 'pincer' | 'raid' | 'siege' | 'defend' | 'patrol';
export type OpPhase = 'gather' | 'march' | 'strike' | 'hold' | 'return' | 'done';
export interface Point { x: number; y: number }
/** Part of an operation's force, with the points it passes through: assembly, way points, jump-off, target. */
export interface Wing { units: number[]; route: Point[]; leg: number }
export interface Operation {
  id: number; owner: number; kind: OpKind; x: number; y: number;
  /** Rival whose ground this operation goes to, -1 if none. */
  target: number;
  phase: OpPhase;
  /** Game time the current phase began, and the operation itself. */
  since: number; started: number;
  wings: Wing[];
  /** Soldiers at the start (scaled down when some are called away), and the share of losses at which the rest turn back (0 = never). */
  start: number; lossLimit: number;
  home: Point;
  /** Seconds since the last contact with an enemy around the target. */
  quiet: number;
  /** How long the strike has gone without a blow (slower while walking), and whether there has been one at all. */
  still: number; struck: boolean;
  result: '' | 'won' | 'lost' | 'stopped';
}

/** Owner id of neutral creatures. */
export const NEUTRAL = -1;

export interface Camp { x: number; y: number; tier: number; alive: number; respawnAt: number }
export interface Fog { explored: Uint8Array; visible: Uint8Array }

export interface QueueItem { unit: string; remaining: number; total: number }

export interface Building {
  id: number; owner: number; type: string; tx: number; ty: number; hp: number; maxHp: number;
  /** 0..1; a building works only when progress reaches 1. */
  progress: number;
  queue: QueueItem[];
  autoVillager: boolean;
  /** Where newly trained villagers go: a resource tile index, or -1. */
  rallyTile: number;
  /** Unit id working this farm, 0 if none. */
  worker: number;
  /** Age advance ('age2') or technology being researched here. */
  research: { id: string; remaining: number; total: number } | null;
}

export interface Player {
  id: number; race: RaceId; name: string; isAI: boolean;
  /** Overrides for the AI's habits; absent for the standard AI and for humans. */
  policy?: Policy;
  /** AI temperament; empty for a human. */
  personality: Personality; res: Resources; age: number; alive: boolean;
  heroLevel: number; heroXp: number;
  /** Game time at which a fallen hero returns, -1 while alive. */
  heroRespawn: number;
  upgrades: string[];
  /** Game time at which the last Ana Merkez was lost, -1 while one stands. */
  tcLostAt: number;
}

export interface GameEvent { time: number; player: number; kind: string; text: string; x?: number; y?: number }

export interface Game {
  seed: number; tick: number; time: number; w: number; h: number;
  terrain: Uint8Array; amount: Float32Array;
  /** Building id occupying each tile, 0 if none. */
  occ: Int32Array;
  mapVersion: number;
  units: Unit[]; buildings: Building[]; players: Player[];
  nextId: number; events: GameEvent[];
  /** Tile positions of each player's start, used by map generation and AI. */
  bases: { x: number; y: number }[];
  center: { x: number; y: number };
  difficulty: Difficulty;
  camps: Camp[];
  fog: Fog[];
  fogVersion: number;
  /** war[a][b] is true once a and b are fighting. */
  war: boolean[][];
  /** Game time at which the peace period ends. */
  peaceEnd: number;
  relic: Relic;
  /** Winning player once the match is decided, -1 before that. */
  winner: number;
  winKind: '' | 'conquest' | 'relic';
  /** The winner's ally, who wins with them; -1 if the victory is not shared. */
  coWinner: number;
  diplo: Diplo;
  ai: AIState[];
  /** Units brought to zero this tick; they are removed once every unit has acted. */
  fallen: { unit: Unit; killer: number }[];
  /** Emptied at the start of every tick. */
  fx: Fx[];
  ops: Operation[];
}

export interface Pact {
  until: number;
  /** Game time at which an announced termination takes effect, -1 if none. */
  endsAt: number;
  /** Player who gave notice, -1 if none. */
  endedBy: number;
  /** A Askeri İttifak on top of the pact: the two defend each other and win together. */
  allied: boolean;
}

export interface Diplo {
  /** Symmetric relation between two players, -100..100. */
  relation: number[][];
  /** Public trust score per player, 0..100. */
  trust: number[];
  pacts: (Pact | null)[][];
  /** Until when a player is branded a traitor and cannot make agreements. */
  traitorUntil: number[];
  /** Until when the others stand united against a player. */
  coalitionUntil: number[];
  giftWindow: { start: number; relation: number }[][];
  giftTrustAt: number[];
  /** Pact offers waiting for a human answer. */
  offers: { from: number; to: number; expires: number; alliance?: boolean }[];
  /** Calls to arms a human ally has yet to answer: join the war against the attacker before it is due. */
  calls: { ally: number; victim: number; attacker: number; due: number }[];
}

export interface AIState {
  nextThink: number; nextStrategy: number;
  /** Player this AI is marching against, -1 if none. */
  enemy: number;
  goal: 'none' | 'attack' | 'relic';
  /** Per-match temperament, 0.8..1.2: scales how large an army this AI wants before it moves. */
  nerve: number;
  lastVillager: number; lastBuild: number; lastAid: number; lastOffer: number[];
  /** Player seen blocking the relic at the previous strategy tick, -1 if none. */
  blocker: number;
  /** When it next looks at its formations, and when it may next start an operation or send raiders. */
  nextDrill: number; nextOp: number; nextRaid: number;
  /** Farms and houses of others that its own people have laid eyes on: raiders are sent only to these. */
  marks: number[];
  /** Unit id -> when it was last told to change formation. */
  formedAt: Record<number, number>;
}

export interface Relic {
  x: number; y: number;
  /** Player holding the relic, -1 if nobody. */
  owner: number;
  /** Player currently capturing, -1 if nobody. */
  captor: number;
  progress: number;
  /** Seconds the current owner's hold has counted towards victory. */
  held: number;
  /** Whether the hold timer is advancing this tick (the owner is on guard and unchallenged). */
  counting: boolean;
}

export type Personality = '' | 'trader' | 'expander';
/**
 * A strategy for an AI seat: every field replaces one of the AI's built-in habits, and a field left
 * out keeps the habit. Used to let different authors play the same rules in different ways.
 */
export interface Policy {
  /** Villagers to train before stopping. */
  villagers?: number;
  /** Villagers needed before advancing to the Kale Çağı. */
  ageUpVillagers?: number;
  /** Soldiers to keep during the peace period, and once it is over. */
  armyPeace?: number;
  armyWar?: number;
  /** Shares of each class to aim for, e.g. { infantry: 2, archer: 1, cavalry: 1 }. */
  mix?: { infantry?: number; archer?: number; cavalry?: number };
  /** Train the counter to enemy soldiers in sight instead of following the mix. */
  counter?: boolean;
  /** Soldiers needed before marching on a base, and how much stronger than the target to be. */
  attackArmy?: number;
  attackEdge?: number;
  /** Soldiers needed before marching on the relic. */
  relicArmy?: number;
  /** Buy Demirci upgrades. */
  research?: boolean;
  /** Hunt neutral camps when there is nothing else to do. */
  hunt?: boolean;
  /** Which neighbour an expander marches on. */
  target?: 'weakest' | 'strongest';
  /** 'never' refuses and offers no pacts, 'always' offers them to everyone and accepts any it is allowed to. */
  pacts?: 'default' | 'never' | 'always';
  /** Changes to the level's tactical skill, or false to fight in the plain line and without operations. */
  tactics?: Partial<Craft> | false;
}
/** Tactical skill of a computer-led people. */
export interface Craft {
  /** Seconds between looks at which formation suits the enemy in sight; 0 = never. */
  drillEvery: number;
  /** Whether it takes up a formation before any enemy is in sight. */
  ready: boolean;
  /** Operations it knows. */
  ops: OpKind[];
  /** Share of the army it waits for before an operation sets out: the impatient go with a handful. */
  muster: number;
  /** Seconds between operations; in between it simply marches. */
  opEvery: number;
  /** Share of losses at which its operations turn back. */
  lossLimit: number;
}
export interface PlayerSetup { race: RaceId; isAI: boolean; name?: string; personality?: Personality; policy?: Policy }
export type Difficulty = 'cirak' | 'kasif' | 'komutan';
export interface GameOptions {
  seed: number; players: PlayerSetup[]; peaceSeconds?: number;
  /** How fast the AI neighbours grow and how much help human players get. Defaults to 'komutan' (full speed, no help). */
  difficulty?: Difficulty;
  /** Rotates which start position each seat gets (0 = seat 0 at the top). */
  seatOffset?: number;
}
