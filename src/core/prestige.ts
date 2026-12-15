import { BALANCE } from '../config/balance';
import { GIANT_BY_ID } from '../config/giantTrees';
import { PRESTIGE_UPGRADE_BY_ID, townFor } from '../config/prestige';
import { emitGameEvent } from './events';
import { addPlot, addWorker } from './GameState';
import { newRun } from './meta';
import { GameState, PrestigeMeta } from './types';

const P = BALANCE.prestige;

/**
 * Prestige ("Move to a new town"): ends the run for Craftsman Stars. The run is everything in
 * GameState except `meta` (diamonds, Shop upgrades, outfits, collection, statistics, stars) and
 * `events` (a timed event goes on across a move). Pure: dates come in as ms.
 */

/** Prestige progress (created on first use; absent in older saves). */
export const prestigeOf = (s: GameState): PrestigeMeta => (s.meta.prestige ??= { stars: 0, total: 0, moves: 0, upgrades: {} });

export const currentTown = (s: GameState) => townFor(s.meta.prestige?.moves ?? 0);
export const nextTown = (s: GameState) => townFor((s.meta.prestige?.moves ?? 0) + 1);
export const prestigeGiant = () => GIANT_BY_ID[P.unlockGiant];

/** The unlock Giant fell in this run. */
export const prestigeUnlocked = (s: GameState) => s.giant.felled.includes(P.unlockGiant);

/** Why the player can't move right now (null = they can). */
export function prestigeBlocked(s: GameState): 'giant' | 'expedition' | null {
  if (!prestigeUnlocked(s)) return 'giant';
  // Crews on a trip (or finds not opened yet) belong to this run: bring them home first.
  if (s.expeditions?.runs.length) return 'expedition';
  return null;
}

export interface StarParts {
  coins: number;
  giants: number;
  village: number;
  total: number;
}

/** Stars for moving now. Coins count with diminishing returns: 10x the coins is about 2.5x the stars. */
export function prestigeStars(s: GameState): StarParts {
  const coins = Math.floor(P.stars.coins.mult * Math.pow(Math.max(0, s.stats.earned) / P.stars.coins.per, P.stars.coins.power));
  const giants = P.stars.giant * s.giant.felled.length;
  const village = P.stars.village * Math.max(0, s.city.level - 1);
  return { coins, giants, village, total: coins + giants + village };
}

/** Seconds since this run started (wall clock). */
export const runSeconds = (s: GameState, now: number) => Math.max(0, (now - (s.startedAt ?? now)) / 1000);

/**
 * Expected seconds to get back to this point in the next town: this run's length x the share of it
 * the second run took in the simulator (BALANCE.prestige.comeback).
 */
export const comebackSeconds = (s: GameState, now: number, doubled: boolean) => runSeconds(s, now) * (doubled ? P.comeback.doubled : P.comeback.plain);

/** Report (once per run) that the move is on offer. True the first time. */
export function offerPrestige(s: GameState): boolean {
  if (!prestigeUnlocked(s)) return false;
  const p = prestigeOf(s);
  if (p.offeredIn === p.moves) return false;
  p.offeredIn = p.moves;
  emitGameEvent('prestige_offered', { run: p.moves + 1, stars: prestigeStars(s).total });
  return true;
}

/**
 * Move: pays the stars and starts a new run inside the same state object (everything that holds the
 * state keeps working; screens must be rebuilt by the caller). Returns the stars paid, 0 if blocked.
 */
export function doPrestige(s: GameState, doubled: boolean, now: number): number {
  if (prestigeBlocked(s)) return 0;
  const p = prestigeOf(s);
  const stars = prestigeStars(s).total * (doubled ? P.adMult : 1);
  const data = { run: p.moves + 1, stars, doubled: doubled ? 1 : 0, runSeconds: Math.round(runSeconds(s, now)), earned: Math.round(s.stats.earned), giants: s.giant.felled.length, village: s.city.level };
  p.stars += stars;
  p.total += stars;
  p.moves++;
  p.welcome = true;
  const next = newRun(s.meta, now);
  next.coins = P.startCoins;
  // One Big Order per local day, also across a move.
  next.city.bigDay = s.city.bigDay;
  next.city.bigLast = s.city.bigLast;
  if (s.events) next.events = s.events;
  for (const k of Object.keys(s)) delete (s as unknown as Record<string, unknown>)[k];
  Object.assign(s, next);
  emitGameEvent('prestige_done', data);
  return stars;
}

// --- Upgrades --------------------------------------------------------------------------------------

export const prestigeLevel = (s: GameState, id: string) => s.meta.prestige?.upgrades[id] ?? 0;

/** Stars for the next level, null at the top. */
export function prestigeUpgradeCost(s: GameState, id: string): number | null {
  const u = PRESTIGE_UPGRADE_BY_ID[id];
  const level = prestigeLevel(s, id);
  if (!u || level >= u.maxLevel) return null;
  return Math.ceil(u.cost * Math.pow(u.costScale, level));
}

/**
 * Buy a level. Stars arrive with the move, after the new town has started, so a starting worker or
 * plot joins this town at once too (and every later one through newRun).
 */
export function buyPrestigeUpgrade(s: GameState, id: string): boolean {
  const cost = prestigeUpgradeCost(s, id);
  const p = prestigeOf(s);
  if (cost === null || p.stars < cost) return false;
  p.stars -= cost;
  p.upgrades[id] = prestigeLevel(s, id) + 1;
  const mod = PRESTIGE_UPGRADE_BY_ID[id].modifier;
  if (mod === 'startWorkers') {
    s.house.beds++;
    addWorker(s);
  }
  if (mod === 'startPlots') addPlot(s, BALANCE.start.plots[0].tree);
  emitGameEvent('prestige_upgrade_bought', { id, level: p.upgrades[id], cost });
  return true;
}

/** An affordable upgrade is waiting. */
export const prestigeBadge = (s: GameState) =>
  Object.keys(PRESTIGE_UPGRADE_BY_ID).some((id) => {
    const c = prestigeUpgradeCost(s, id);
    return c !== null && c <= (s.meta.prestige?.stars ?? 0);
  });
