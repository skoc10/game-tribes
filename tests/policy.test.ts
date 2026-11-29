import { describe, expect, it } from 'vitest';
import { aiAccepts } from '../src/sim/diplomacy';
import { createGame } from '../src/sim/state';
import type { Game, Policy } from '../src/sim/types';
import { run, unitsOf } from './helpers';

const game = (policy?: Policy, personality: 'trader' | 'expander' = 'trader'): Game => createGame({
  seed: 5, peaceSeconds: 9999,
  players: [{ race: 'sancak', isAI: true, personality, policy }, { race: 'kul', isAI: true, personality: 'expander' }],
});

describe('AI strategies', () => {
  it('an empty strategy changes nothing (the comparison with the previous AI was done across branches, see the PR)', () => {
    const a = game(), b = game({});
    run(a, 300); run(b, 300);
    const shape = (s: Game) => s.units.map((u) => `${u.owner}${u.type}${u.x.toFixed(2)}${u.y.toFixed(2)}`).join('|') + s.players.map((p) => Math.round(p.res.food)).join(',');
    expect(shape(b)).toBe(shape(a));
  });

  it('villager and army sizes follow the strategy', () => {
    const s = game({ villagers: 9, armyPeace: 2 });
    run(s, 420);
    expect(unitsOf(s, 0, 'villager')).toHaveLength(9);
    expect(unitsOf(s, 0, 'infantry').length + unitsOf(s, 0, 'archer').length + unitsOf(s, 0, 'cavalry').length).toBeLessThanOrEqual(2);
  });

  it('the army follows the class mix', () => {
    const s = game({ armyPeace: 12, mix: { infantry: 0, archer: 1, cavalry: 0 }, counter: false });
    run(s, 720);
    expect(s.players[0].age).toBe(2);
    expect(unitsOf(s, 0, 'archer').length).toBeGreaterThan(4);
    expect(unitsOf(s, 0, 'cavalry')).toHaveLength(0);
  });

  it('pacts: never refuses everyone, always accepts whoever it may', () => {
    expect(aiAccepts(game({ pacts: 'never' }), 0, 1).ok).toBe(false);
    expect(aiAccepts(game({ pacts: 'always' }, 'expander'), 0, 1).ok).toBe(true);
    expect(aiAccepts(game(undefined, 'expander'), 0, 1).ok).toBe(false);
  });

  it('a human seat never carries a strategy', () => {
    const s = createGame({ seed: 5, players: [{ race: 'sancak', isAI: false, policy: { villagers: 9 } }, { race: 'kul', isAI: true }] });
    expect(s.players[0].policy).toBeUndefined();
  });
});
