/**
 * Expeditions for the headless bots (progressSim.ts and playtest/bot.ts): open what came back, buy
 * expedition upgrades, do the guided first trip as soon as the Map opens, and send a crew at the end
 * of a session with the farthest place that is back by the next one.
 */
import { DESTINATION_BY_ID, EXPEDITION_UPGRADES } from '../../src/config/expeditions';
import {
  buyExpUpgrade, canSend, checkMapUnlock, destUnlocked, expTutorialStep, expUpgradeCost, freeSlots, mapUnlocked, maxCrew, OpenedLoot, openExpedition, runsBack,
  sendExpedition, TUTORIAL_DEST, tripSeconds, visibleDestinations,
} from '../../src/core/expeditions';
import { sellPrice } from '../../src/core/prices';
import { GameState } from '../../src/core/types';

export interface TripLog {
  t: number;
  dest: string;
  tier: string;
  workers: number;
  hours: number;
  coins: number;
  /** Logs kept on the shelves, at today's sell price. */
  logValue: number;
  diamonds: number;
  scraps: number;
  gifts: number;
  trees: number;
  gear: string[];
  items: number;
  newItems: number;
  level: number;
}

export interface BotOptions {
  /** Share of the workers at home sent on trips at session end (at least one). */
  crewShare: number;
  spendsDiamonds: boolean;
  /** Most of the bank one coin upgrade may cost. */
  coinShare: number;
}

/** Once a second: true at the moment the Map opens. */
export const watchMap = (s: GameState) => checkMapUnlock(s);

/** Open every trip that is back. */
export function openTrips(s: GameState, t: number): TripLog[] {
  return runsBack(s).map((run) => {
    const hours = run.duration / 3600;
    const workers = run.roles.length;
    const got = openExpedition(s, run.id) as OpenedLoot;
    return {
      t, dest: got.dest.id, tier: got.dest.tier, workers, hours, coins: got.loot.coins + got.logCoins,
      logValue: Math.round(Object.entries(got.logsStored).reduce((a, [res, n]) => a + n * sellPrice(s, res), 0)),
      diamonds: got.loot.diamonds, scraps: got.loot.scraps + got.spareScraps, gifts: got.loot.gifts, trees: got.treesGrown, gear: got.loot.gear, items: got.loot.collection.length,
      newItems: got.newItems.length, level: got.levelAfter,
    };
  });
}

/** Buy what fits; returns [id, cost, currency] per purchase. */
export function buyExpeditionUpgrades(s: GameState, o: BotOptions): { id: string; cost: number; currency: string }[] {
  const out: { id: string; cost: number; currency: string }[] = [];
  if (!mapUnlocked(s)) return out;
  for (const u of EXPEDITION_UPGRADES) {
    const cost = expUpgradeCost(s, u.id);
    if (cost === null) continue;
    if (u.currency === 'diamonds' ? !o.spendsDiamonds || cost > s.meta.diamonds : cost > s.coins * o.coinShare) continue;
    if (buyExpUpgrade(s, u.id)) out.push({ id: u.id, cost, currency: u.currency });
  }
  return out;
}

/** The guided first trip: one worker to the meadow, once. */
export function sendGuided(s: GameState): boolean {
  if (!expTutorialStep(s) || !destUnlocked(s, DESTINATION_BY_ID[TUTORIAL_DEST]) || canSend(s, TUTORIAL_DEST, 1)) return false;
  return !!sendExpedition(s, TUTORIAL_DEST, 1);
}

/** Session end: fill the free slots. `away` = seconds until the next session. */
export function sendBeforeLeaving(s: GameState, away: number, o: BotOptions) {
  if (!mapUnlocked(s)) return;
  let budget = Math.max(1, Math.floor(s.workers.length * o.crewShare));
  for (let slots = freeSlots(s); slots > 0 && budget > 0 && s.workers.length > 0; slots--) {
    const open = visibleDestinations(s).filter((d) => !d.tutorialOnly && destUnlocked(s, d));
    const fits = open.filter((d) => tripSeconds(s, d) <= away).sort((a, b) => b.coinRate - a.coinRate);
    const pick = fits[0] ?? [...open].sort((a, b) => a.hours - b.hours)[0];
    const n = Math.min(maxCrew(s), Math.max(1, Math.ceil(budget / slots)));
    if (!pick || !sendExpedition(s, pick.id, n)) return;
    budget -= n;
  }
}
