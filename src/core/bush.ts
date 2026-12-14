import { BALANCE } from '../config/balance';
import { emitGameEvent } from './events';
import { getModifier, grantDiamonds, modMult } from './modifiers';
import { bushCoinBonus, bushDurationBonus, bushFrequencyBonus } from './stats';
import { BushState, GameState } from './types';

/**
 * Bonus Bush: a golden bush shows up on Base or Forest now and then and stays a minute. Tapping it starts
 * a frenzy: for a few seconds every tap pays coins (a small share of the coins earned per minute, so it
 * scales with the game), with a small chance per tap of a diamond (at most a couple per frenzy). Counted
 * taps are capped per second, so an autoclicker gains nothing over fast fingers.
 *
 * Driven by real play time from the HUD (updateBush), not by the simulation step: no bush spawns or
 * expires during offline catch-up. Phaser-free; the view is render/views/BonusBush.ts.
 */

const B = BALANCE.bush;
const roll = ([a, b]: readonly [number, number], rand: () => number) => a + rand() * (b - a);

/** Where a bush can appear (screen ids). */
export type BushSpot = 'map' | 'forest';

/** What a finished frenzy paid (for the end screen and the ad double). */
export interface FrenzyResult {
  taps: number;
  coins: number;
  diamonds: number;
}

/** The bush part of the save; created on first use (older saves have none). */
export function bushOf(state: GameState): BushState {
  if (!state.bush) state.bush = { next: roll(B.firstInterval, Math.random), at: null, left: 0, frenzy: null };
  return state.bush;
}

// --- Numbers (coin upgrades + Shop upgrades) -------------------------------------------------

/** Frenzy length in seconds: base + upgrades, within BALANCE.bush.frenzyRange. */
export const frenzySeconds = (state: GameState) =>
  Math.min(B.frenzyRange[1], Math.max(B.frenzyRange[0], B.frenzySeconds + bushDurationBonus(state) + getModifier(state, 'bushTime')));
/** Multiplier on coins per tap. */
export const bushCoinMult = (state: GameState) => (1 + bushCoinBonus(state)) * modMult(state, 'bushYield');
/** Bushes come this many times as often. */
export const bushFrequency = (state: GameState) => (1 + bushFrequencyBonus(state)) * modMult(state, 'bushGrowth');
/** Chance per counted tap of a diamond (capped). */
export const bushDiamondChance = (state: GameState) => Math.min(B.diamonds.maxChance, B.diamonds.chance + getModifier(state, 'bushLuck'));

/** Coins one counted tap pays: `tapShare` of the coins earned per minute, at least minTapCoins. */
export const tapCoins = (state: GameState, coinsPerSecond: number) =>
  Math.max(B.minTapCoins, coinsPerSecond * 60 * B.tapShare) * bushCoinMult(state);

/** Seconds until the next bush after one leaves (frequency upgrades make it shorter). */
export const nextBushDelay = (state: GameState, rand = Math.random) => roll(B.interval, rand) / bushFrequency(state);

// --- Life cycle --------------------------------------------------------------------------------

/**
 * Advance the bush by `dt` real seconds. Spawns one when the timer runs out (on a random spot), lets an
 * untapped one wilt after `stay` seconds (bush_missed), and ends a frenzy when its time is up.
 * Returns the frenzy result the moment a frenzy ends (the HUD shows the end screen), else null.
 */
export function updateBush(state: GameState, dt: number, rand = Math.random): FrenzyResult | null {
  const b = bushOf(state);
  if (b.frenzy) {
    b.frenzy.time += dt;
    if (b.frenzy.time < b.frenzy.duration) return null;
    return endFrenzy(state);
  }
  if (b.at) {
    b.left -= dt;
    if (b.left <= 0) {
      emitGameEvent('bush_missed', { at: b.at });
      b.at = null;
      b.next = nextBushDelay(state, rand);
    }
    return null;
  }
  b.next -= dt;
  if (b.next <= 0) spawnBush(state, rand);
  return null;
}

/** Put a bush on a spot now (also the dev helper). */
export function spawnBush(state: GameState, rand = Math.random, at?: BushSpot): BushSpot {
  const b = bushOf(state);
  b.at = at ?? (B.spots[Math.floor(rand() * B.spots.length)] as BushSpot);
  b.left = B.stay;
  b.frenzy = null;
  emitGameEvent('bush_spawned', { at: b.at });
  return b.at;
}

/** First tap on the bush: the frenzy starts. Coins per tap are fixed now from the recent income. */
export function startFrenzy(state: GameState, coinsPerSecond: number): boolean {
  const b = bushOf(state);
  if (!b.at || b.frenzy) return false;
  b.frenzy = { time: 0, duration: frenzySeconds(state), tapValue: tapCoins(state, coinsPerSecond), taps: 0, coins: 0, diamonds: 0, recent: [], combo: 0, lastTap: -1 };
  return true;
}

/** What one tap did, for the view. counted false = over the taps-per-second cap (no reward). */
export interface FrenzyTap {
  counted: boolean;
  coins: number;
  diamond: boolean;
  combo: number;
}

/**
 * A tap during a frenzy. At most maxTapsPerSecond taps count in any one second (the rest pay nothing).
 * Each counted tap pays the frenzy's tap value, and may drop a diamond until maxPerFrenzy dropped.
 * Taps less than comboGap apart build the combo.
 */
export function frenzyTap(state: GameState, rand = Math.random): FrenzyTap | null {
  const f = bushOf(state).frenzy;
  if (!f) return null;
  const now = f.time;
  f.recent = f.recent.filter((t) => now - t < 1);
  f.combo = f.lastTap >= 0 && now - f.lastTap <= B.comboGap ? f.combo + 1 : 1;
  f.lastTap = now;
  if (f.recent.length >= B.maxTapsPerSecond) return { counted: false, coins: 0, diamond: false, combo: f.combo };
  f.recent.push(now);
  f.taps++;
  const coins = Math.round(f.tapValue);
  f.coins += coins;
  state.coins += coins;
  const diamond = f.diamonds < B.diamonds.maxPerFrenzy && rand() < bushDiamondChance(state);
  if (diamond) {
    f.diamonds++;
    grantDiamonds(state, 1, 'bush');
  }
  return { counted: true, coins, diamond, combo: f.combo };
}

/** The frenzy is over: the bush is gone, the next one is scheduled. */
function endFrenzy(state: GameState): FrenzyResult {
  const b = bushOf(state);
  const f = b.frenzy!;
  const result = { taps: f.taps, coins: f.coins, diamonds: f.diamonds };
  emitGameEvent('bush_frenzy', { ...result, at: b.at ?? '' });
  b.frenzy = null;
  b.at = null;
  b.next = nextBushDelay(state, Math.random);
  return result;
}

/** Rewarded ad on the end screen: the frenzy's coins once more (diamonds aren't doubled). */
export function doubleFrenzyCoins(state: GameState, result: FrenzyResult) {
  state.coins += result.coins;
  emitGameEvent('bush_frenzy_doubled', { coins: result.coins });
}

/**
 * A save loaded while a bush or frenzy was up: drop it and schedule a fresh one (the moment has passed).
 * Call once at boot.
 */
export function resetBushOnLoad(state: GameState) {
  const b = bushOf(state);
  if (b.at || b.frenzy) {
    b.at = null;
    b.frenzy = null;
    b.next = nextBushDelay(state, Math.random);
  }
}
