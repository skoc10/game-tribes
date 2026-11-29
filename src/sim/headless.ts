import { CFG } from './data';
import { createGame } from './state';
import { step } from './step';
import type { Difficulty, Game, Personality, Policy, RaceId } from './types';

export interface Seat { race: RaceId; personality: Personality; policy?: Policy }
export interface MatchResult { winner: number; winKind: string; minutes: number; game: Game }

/** Plays a whole match between AIs with no rendering. Used for balance checks. */
export function runMatch(seed: number, seats: Seat[], maxMinutes = 60, peaceSeconds?: number, difficulty: Difficulty = 'komutan', seatOffset = 0): MatchResult {
  const game = createGame({ seed, peaceSeconds, difficulty, seatOffset, players: seats.map((p) => ({ race: p.race, isAI: true, personality: p.personality, policy: p.policy })) });
  const limit = maxMinutes * 60 * CFG.tickRate;
  while (game.winner < 0 && game.tick < limit) step(game);
  return { winner: game.winner, winKind: game.winKind, minutes: game.time / 60, game };
}
