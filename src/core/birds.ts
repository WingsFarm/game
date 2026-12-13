import { BALANCE } from '../config/balance';
import { GameState } from './types';

/**
 * Birds: a bonus that flies across the screen now and then; tapping one drops a reward.
 * Timing and flight are visual (render/views/BirdFlyby.ts); the reward rules live here.
 */

/** What a caught bird drops. Diamonds are planned: rolled with BALANCE.birds.diamondChance (0 for now). */
export type BirdReward = { kind: 'coins'; amount: number } | { kind: 'diamonds'; amount: number };

const B = BALANCE.birds;

/** Seconds until the next bird. */
export const nextBirdDelay = (rand = Math.random) => B.minInterval + rand() * (B.maxInterval - B.minInterval);

/** Coins worth `rewardSeconds` of recent average income, at least `minCoins` (early game). */
export function rollBirdReward(coinsPerSecond: number, rand = Math.random): BirdReward {
  if (rand() < B.diamondChance) return { kind: 'diamonds', amount: B.diamonds };
  return { kind: 'coins', amount: Math.max(B.minCoins, Math.round(coinsPerSecond * B.rewardSeconds)) };
}

/** Apply a caught bird's reward. Returns false for a reward the game can't hold yet (diamonds). */
export function collectBirdReward(state: GameState, reward: BirdReward): boolean {
  if (reward.kind === 'coins') {
    state.coins += reward.amount;
    return true;
  }
  return false;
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
