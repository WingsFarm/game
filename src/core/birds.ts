import { BALANCE } from '../config/balance';
import { grantDiamonds } from './modifiers';
import { GameState } from './types';
import { startGiantBoost } from './giant';
import { count } from './counters';

/**
 * Birds: a bonus that flies across the screen now and then; tapping one drops a reward.
 * Timing and flight are visual (render/views/BirdFlyby.ts); kinds, rewards and the boost live here.
 */

export type BirdKind = 'blue' | 'golden';

/** What a caught bird drops: coins, a sales boost, or now and then diamonds (BALANCE.birds.diamondChance). */
export type BirdReward =
  | { kind: 'coins'; amount: number }
  | { kind: 'boost'; mult: number; seconds: number }
  | { kind: 'diamonds'; amount: number }
  | { kind: 'giantBoost'; seconds: number };

const B = BALANCE.birds;

/** Seconds until the next bird; `freq` = modMult(state, 'birdFrequency') (more often = shorter wait). */
export const nextBirdDelay = (rand = Math.random, freq = 1) => (B.minInterval + rand() * (B.maxInterval - B.minInterval)) / freq;

/** Which bird comes next: mostly bluebirds, now and then a golden one. `rare` = modMult(state, 'rareBird'). */
export const rollBirdKind = (rand = Math.random, rare = 1): BirdKind => (rand() < B.golden.chance * rare ? 'golden' : 'blue');

/**
 * Bluebird: coins worth rewardSeconds of recent income (at least minCoins).
 * Golden bird: a big pouch (coinSeconds of income) or a sales boost (boostChance).
 * value = modMult(state, 'birdValue') scales coin pouches; diamonds stay scarce and aren't scaled.
 * rare = modMult(state, 'rareBird') raises the odds of a diamond drop.
 */
export function rollBirdReward(bird: BirdKind, coinsPerSecond: number, rand = Math.random, value = 1, giantActive = false, rare = 1): BirdReward {
  const [dMin, dMax] = B.diamonds;
  if (rand() < B.diamondChance * rare) return { kind: 'diamonds', amount: dMin + Math.floor(rand() * (dMax - dMin + 1)) };
  // While a Giant Tree stands: now and then x2 crew damage instead.
  if (giantActive && rand() < BALANCE.giant.boost.birdChance) return { kind: 'giantBoost', seconds: BALANCE.giant.boost.birdSeconds };
  if (bird === 'golden') {
    const G = B.golden;
    if (rand() < G.boostChance) return { kind: 'boost', mult: G.boost.mult, seconds: G.boost.seconds };
    return { kind: 'coins', amount: Math.round(Math.max(G.minCoins, coinsPerSecond * G.coinSeconds) * value) };
  }
  return { kind: 'coins', amount: Math.round(Math.max(B.minCoins, coinsPerSecond * B.rewardSeconds) * value) };
}

/** Apply a caught bird's reward. */
export function collectBirdReward(state: GameState, reward: BirdReward): boolean {
  count(state, 'birds');
  switch (reward.kind) {
    case 'coins':
      state.coins += reward.amount;
      return true;
    case 'boost':
      startBoost(state, reward.mult, reward.seconds);
      return true;
    case 'diamonds':
      grantDiamonds(state, reward.amount, 'bird');
      return true;
    case 'giantBoost':
      startGiantBoost(state, reward.seconds);
      return true;
    default:
      return false;
  }
}

/** Start or refresh a sales boost: a running stronger boost keeps its multiplier; the timer takes the longer of the two. */
export function startBoost(state: GameState, mult: number, seconds: number) {
  const b = state.boost;
  if (b.left <= 0 || mult >= b.mult) b.mult = mult;
  b.left = Math.max(b.left, seconds);
}

/** Current sales multiplier (1 when no boost runs). */
export const boostMult = (state: GameState) => (state.boost.left > 0 ? state.boost.mult : 1);

/** Count the boost down; part of the simulation step, so it also runs (and ends) offline. */
export function updateBoost(state: GameState, dt: number) {
  const b = state.boost;
  if (b.left <= 0) return;
  b.left = Math.max(0, b.left - dt);
  if (b.left === 0) b.mult = 1;
}

/**
 * Average coins per second from sales over the last `window` seconds (from stats.earned samples).
 * Bird coins don't count as sales, so birds don't feed their own reward.
 */
export class EarningsSampler {
  private samples: { t: number; earned: number }[] = [];

  constructor(private window = B.averageWindow) {}

  push(t: number, earned: number) {
    this.samples.push({ t, earned });
    while (this.samples.length > 2 && t - this.samples[1].t >= this.window) this.samples.shift();
  }

  rate(): number {
    const a = this.samples[0];
    const b = this.samples[this.samples.length - 1];
    if (!a || !b || b.t - a.t < 1) return 0;
    return Math.max(0, (b.earned - a.earned) / (b.t - a.t));
  }
}
