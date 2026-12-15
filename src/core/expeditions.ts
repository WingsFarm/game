import { BALANCE } from '../config/balance';
import { STORAGE_ID } from '../config/buildings';
import {
  DESTINATION_BY_ID, DESTINATIONS, DestinationDef, EXPEDITION_UPGRADE_BY_ID, EXPEDITION_UPGRADES, ExpeditionUpgradeEffect, LootEntry,
} from '../config/expeditions';
import { GEAR, GEAR_BY_ID } from '../config/gear';
import { GROWN, TREES } from '../config/trees';
import { mapUnlocked } from './city';
import { count } from './counters';
import { awayCount, crewTotal } from './crew';
import { emitGameEvent } from './events';
import { applyRoles } from './GameState';
import { grantFreeGift } from './gear';
import { grantDiamonds, spendDiamonds } from './modifiers';
import { chainIncomePerSecond } from './offline';
import { addStock, kindCap, kindOf, kindStock } from './storage';
import { sellPrice } from './prices';
import { mapDoorX } from './street';
import { releaseTask } from './systems/taskSystem';
import { ExpeditionLoot, ExpeditionMeta, ExpeditionRun, ExpeditionState, GameState, Phase, WorkerState } from './types';

/**
 * Expeditions (Map tab). The player sends 1+ workers to a destination on the regional map: they leave
 * state.workers for the trip (out of production, roles kept aside) and come back after
 * `duration` seconds of real time, counted live (stepWorld) and while the game is closed
 * (applyOfflineProgress: the whole absence, uncapped). On return the loot is rolled and the crew goes
 * back to work; the loot waits on the map until the player opens it (reveal), which grants it and
 * Expedition XP. Upgrades, Level and collection live in meta.expedition (kept across runs).
 *
 * Pure and Phaser-free: the progression simulator sends expeditions with the same functions.
 */

const E = BALANCE.expeditions;

// --- State ------------------------------------------------------------------------------------------

export const expMeta = (s: GameState): ExpeditionMeta =>
  (s.meta.expedition ??= { level: 1, xp: 0, upgrades: {}, collection: {}, done: 0, tutorial: 0, seen: [] });
export const expState = (s: GameState): ExpeditionState => (s.expeditions ??= { runs: [], nextId: 1 });

export { mapUnlocked };

/** Giant Trees felled, for destination unlocks (any run). */
export const giantsFelled = (s: GameState) => Math.max(s.giant.felled.length, s.meta.giantsFelled ?? 0);

// --- Upgrades ---------------------------------------------------------------------------------------

export const expUpgradeLevel = (s: GameState, id: string) => expMeta(s).upgrades[id] ?? 0;

/** Total bonus of an upgrade effect (level x perLevel). */
export function expBonus(s: GameState, effect: ExpeditionUpgradeEffect): number {
  return EXPEDITION_UPGRADES.filter((u) => u.effect === effect).reduce((t, u) => t + expUpgradeLevel(s, u.id) * u.perLevel, 0);
}

export function expUpgradeCost(s: GameState, id: string): number | null {
  const u = EXPEDITION_UPGRADE_BY_ID[id];
  const lvl = expUpgradeLevel(s, id);
  if (!u || lvl >= u.maxLevel) return null;
  return u.costs?.[lvl] ?? Math.ceil(u.cost * Math.pow(u.costScale, lvl));
}

export function buyExpUpgrade(s: GameState, id: string): boolean {
  const u = EXPEDITION_UPGRADE_BY_ID[id];
  const cost = expUpgradeCost(s, id);
  if (!u || cost === null) return false;
  if (u.currency === 'coins') {
    if (s.coins < cost) return false;
    s.coins -= cost;
  } else if (!spendDiamonds(s, cost, 'expedition', id)) return false;
  const m = expMeta(s);
  m.upgrades[id] = (m.upgrades[id] ?? 0) + 1;
  emitGameEvent('expedition_upgrade_bought', { id, level: m.upgrades[id], cost, currency: u.currency });
  return true;
}

/** Expeditions out at once. */
export const expSlots = (s: GameState) => E.baseSlots + Math.round(expBonus(s, 'slots'));

// --- Level --------------------------------------------------------------------------------------------

export const expXpToNext = (level: number) => Math.round(E.levelXp.base * Math.pow(E.levelXp.growth, level - 1));

function addExpXp(s: GameState, xp: number) {
  const m = expMeta(s);
  m.xp += xp;
  while (m.xp >= expXpToNext(m.level)) {
    m.xp -= expXpToNext(m.level);
    m.level++;
    emitGameEvent('expedition_level_up', { level: m.level });
  }
}

// --- Destinations ------------------------------------------------------------------------------------

/** The guided first trip is still to do (its destination shows only then). */
export const tutorialPending = (s: GameState) => expMeta(s).tutorial >= 0;

/** On the map at all (the tutorial-only meadow disappears once its trip is done). */
export const destVisible = (s: GameState, d: DestinationDef) =>
  !d.tutorialOnly || tutorialPending(s) || expState(s).runs.some((r) => r.dest === d.id);

export const destUnlocked = (s: GameState, d: DestinationDef) => expMeta(s).level >= d.level && giantsFelled(s) >= d.giants;

/** "Expedition Lv 3" / "Fell 1 Giant Tree" / both. */
export function unlockText(s: GameState, d: DestinationDef): string {
  const parts: string[] = [];
  if (expMeta(s).level < d.level) parts.push(`Expedition Lv ${d.level}`);
  const g = d.giants - giantsFelled(s);
  if (g > 0) parts.push(d.giants === 1 ? 'fell a Giant Tree' : `fell ${d.giants} Giant Trees`);
  return parts.join(' + ');
}

/** Trip length in seconds (Trail Maps shorten it). */
export const tripSeconds = (s: GameState, d: DestinationDef) => Math.round(d.hours * 3600 * Math.max(0.3, 1 - expBonus(s, 'speed')));

export const lootMult = (s: GameState) => 1 + expBonus(s, 'loot');

/**
 * What each of `workers` sent now is worth to the town per hour: an equal share of the hourly income
 * (at least shareFloor workers share it), or what the town really loses without them if that's more
 * (in a small town one worker can carry half the chain), but at most maxShare equal shares: the
 * estimate ignores full shelves and the truck, so it overstates the loss in a big town.
 */
function workerValue(s: GameState, workers: number): number {
  const income = chainIncomePerSecond(s) * 3600;
  const share = income / Math.max(E.shareFloor, s.workers.length + awayCount(s));
  const crew = new Set(pickCrew(s, workers));
  if (!crew.size) return share;
  const home = s.workers;
  s.workers = home.filter((w) => !crew.has(w));
  const without = chainIncomePerSecond(s) * 3600;
  s.workers = home;
  return Math.min(share * E.maxShare, Math.max(share, (income - without) / crew.size));
}

/** Small-town bonus on trip coins (BALANCE.expeditions.smallTown). */
export const smallTownMult = (s: GameState) => E.smallTown.find(([n]) => crewTotal(s) <= n)?.[1] ?? 1;

/**
 * Coins each worker of a crew earns per hour on a trip to `d`: their value to the town x the
 * destination's coinRate x the small-town bonus x Big Backpacks. Farther = higher rate.
 */
export function coinsPerWorkerHour(s: GameState, d: DestinationDef, workers: number, value = workerValue(s, workers)): number {
  if (d.coinRate <= 0) return 0;
  return Math.round(Math.max(E.minCoinsPerWorkerHour, value) * d.coinRate * E.coinMult * smallTownMult(s) * lootMult(s));
}

/** Expected coins of a trip (UI preview). */
export const expectedCoins = (s: GameState, d: DestinationDef, workers: number, perHour = coinsPerWorkerHour(s, d, workers)) => Math.round(perHour * d.hours * workers);

/** Chance (0..1) one worker rolls an entry, after Big Backpacks. */
export const entryChance = (s: GameState, e: LootEntry) => Math.min(1, e.chance * (e.chance >= 1 ? 1 : lootMult(s)));

/** Chance (0..1) that a crew of `workers` brings back at least one of this entry. */
export const crewChance = (s: GameState, e: LootEntry, workers: number) => 1 - Math.pow(1 - entryChance(s, e), workers);

export const tripXp = (s: GameState, d: DestinationDef, workers: number) => Math.round(d.xp * (1 + expBonus(s, 'xp')) * (1 + 0.1 * (workers - 1)));

// --- Crew ----------------------------------------------------------------------------------------------

export { awayCount, crewTotal };
export const runsOut = (s: GameState) => expState(s).runs.filter((r) => !r.loot);
export const runsBack = (s: GameState) => expState(s).runs.filter((r) => !!r.loot);
/** A free slot: trips out, plus trips back but not opened yet, take one each. */
export const freeSlots = (s: GameState) => Math.max(0, expSlots(s) - expState(s).runs.length);
export const maxCrew = (s: GameState) => Math.min(E.maxWorkers, s.workers.length);

/**
 * Who goes: generalists first, then specialists (Giant crew last), never the worker pushing the cart
 * unless there's nobody else; among equals the newest hire.
 */
function pickCrew(s: GameState, n: number): WorkerState[] {
  const rank = (w: WorkerState) => (w.task?.kind === 'cart' ? 100 : 0) + (w.role === null ? 0 : w.role === 'giant' ? 20 : 10);
  return [...s.workers].sort((a, b) => rank(a) - rank(b) || b.id - a.id).slice(0, n);
}

export type SendError = 'locked' | 'slots' | 'workers' | 'unknown';

export function canSend(s: GameState, destId: string, n: number): SendError | null {
  const d = DESTINATION_BY_ID[destId];
  if (!d || !destVisible(s, d)) return 'unknown';
  if (!mapUnlocked(s) || !destUnlocked(s, d)) return 'locked';
  if (freeSlots(s) <= 0) return 'slots';
  if (!(n >= 1) || n > maxCrew(s)) return 'workers';
  return null;
}

/** Send `n` workers to `destId`. Returns the trip, or null (see canSend). */
export function sendExpedition(s: GameState, destId: string, n: number): ExpeditionRun | null {
  if (canSend(s, destId, n)) return null;
  const d = DESTINATION_BY_ID[destId];
  const perHour = coinsPerWorkerHour(s, d, n);
  const crew = pickCrew(s, n);
  const roles: (string | null)[] = [];
  for (const w of crew) {
    releaseTask(s, w);
    roles.push(w.role);
    if (w.role && (s.roles[w.role] ?? 0) > 0) s.roles[w.role]--;
    Object.assign(w, { task: null, phase: Phase.IDLE, timer: 0, walking: false, at: null, ix: undefined });
  }
  const ids = new Set(crew.map((w) => w.id));
  s.workers = s.workers.filter((w) => !ids.has(w.id));
  applyRoles(s);
  const st = expState(s);
  const duration = tripSeconds(s, d);
  const run: ExpeditionRun = { id: st.nextId++, dest: d.id, crew, roles, duration, left: duration, coinsPerWorkerHour: perHour };
  st.runs.push(run);
  count(s, 'expeditions_sent');
  emitGameEvent('expedition_started', { dest: d.id, tier: d.tier, duration, workers: n, level: expMeta(s).level });
  return run;
}

/** Back home: roll the loot, the crew returns to work (by the Warehouse door), roles as they were. */
function returnRun(s: GameState, run: ExpeditionRun, rand: () => number) {
  const d = DESTINATION_BY_ID[run.dest];
  run.left = 0;
  run.loot = rollLoot(s, d, run, rand);
  const x = mapDoorX(s, STORAGE_ID);
  run.crew.forEach((w, i) => {
    Object.assign(w, { x, at: STORAGE_ID, ix: undefined, walking: false, task: null, phase: Phase.IDLE, timer: 0 });
    s.workers.push(w);
    const role = run.roles[i];
    if (role && role in s.roles) s.roles[role] = (s.roles[role] ?? 0) + 1;
  });
  s.workers.sort((a, b) => a.id - b.id);
  applyRoles(s);
  run.crew = [];
  const l = run.loot;
  emitGameEvent('expedition_completed', {
    dest: d.id, tier: d.tier, workers: run.roles.length, coins: l.coins, diamonds: l.diamonds, scraps: l.scraps, gifts: l.gifts, saplings: l.saplings,
    logs: Object.values(l.logs).reduce((a, b) => a + b, 0), gear: l.gear.join(','), collection: l.collection.join(','), xp: l.xp,
  });
  emitGameEvent('expedition_returned', { dest: d.id, name: d.name, id: run.id });
}

/** Count trips down; any that reach 0 come home. Live (stepWorld) and for time away (offline). */
export function updateExpeditions(s: GameState, dt: number, rand: () => number = Math.random) {
  const st = s.expeditions;
  if (!st || !(dt > 0)) return;
  for (const run of st.runs) {
    if (run.loot) continue;
    run.left -= dt;
    if (run.left <= 0) returnRun(s, run, rand);
  }
}

/** Trips still out, seconds until each is back (notifications). */
export const expeditionReturns = (s: GameState): { at: number; dest: string }[] =>
  runsOut(s).map((r) => ({ at: Math.max(0, r.left), dest: DESTINATION_BY_ID[r.dest]?.name ?? 'the wilds' }));

// --- Loot ----------------------------------------------------------------------------------------------

const roll = ([a, b]: [number, number], rand: () => number) => a + Math.floor(rand() * (b - a + 1));

/** The best log the player grows (latest species in the tree list that a plot has). */
export function bestLog(s: GameState): string {
  const grown = new Set(s.plots.map((p) => p.tree));
  const trees = Object.values(TREES).filter((t) => grown.has(t.id));
  return (trees[trees.length - 1] ?? TREES.pine).log;
}

export function rollLoot(s: GameState, d: DestinationDef, run: Pick<ExpeditionRun, 'coinsPerWorkerHour' | 'roles'>, rand: () => number): ExpeditionLoot {
  const n = Math.max(1, run.roles.length);
  const loot: ExpeditionLoot = { coins: Math.round(run.coinsPerWorkerHour * d.hours * n), diamonds: 0, scraps: 0, gifts: 0, saplings: 0, logs: {}, gear: [], collection: [], xp: tripXp(s, d, n) };
  const logMult = 1 + E.logsPerLevel * (expMeta(s).level - 1);
  for (let i = 0; i < n; i++) {
    for (const e of d.loot) {
      if (rand() >= entryChance(s, e)) continue;
      const amt = e.amount ? roll(e.amount, rand) : 1;
      if (e.kind === 'diamonds') loot.diamonds += amt;
      else if (e.kind === 'scraps') loot.scraps += amt;
      else if (e.kind === 'gift') loot.gifts += amt;
      else if (e.kind === 'sapling') loot.saplings += amt;
      else if (e.kind === 'logs') {
        const log = bestLog(s);
        loot.logs[log] = (loot.logs[log] ?? 0) + Math.round(amt * logMult);
      } else if (e.kind === 'gear') {
        const pool = GEAR.filter((g) => g.rarity === (e.rarity ?? 'common'));
        if (pool.length) loot.gear.push(pool[Math.floor(rand() * pool.length) % pool.length].id);
      } else if (e.kind === 'collection' && e.items?.length) loot.collection.push(e.items[Math.floor(rand() * e.items.length) % e.items.length]);
    }
  }
  return loot;
}

/** What opening a trip gave (the reveal shows it). */
export interface OpenedLoot {
  dest: DestinationDef;
  loot: ExpeditionLoot;
  /** Gear: new items, and duplicates turned into scraps. */
  gear: { id: string; dup: boolean; scraps: number }[];
  /** Logs that fit on the shelves; the rest is sold on the spot for logCoins. */
  logsStored: Record<string, number>;
  logCoins: number;
  /** Saplings that grew a tree; with no plot to grow, each is worth a few scraps instead. */
  treesGrown: number;
  spareScraps: number;
  levelBefore: number;
  levelAfter: number;
  /** Collection items found for the first time. */
  newItems: string[];
}

/** Open a trip that came back: grant its loot and XP, free its slot. */
export function openExpedition(s: GameState, runId: number): OpenedLoot | null {
  const st = expState(s);
  const run = st.runs.find((r) => r.id === runId);
  if (!run?.loot) return null;
  const d = DESTINATION_BY_ID[run.dest];
  const l = run.loot;
  const m = expMeta(s);
  const levelBefore = m.level;
  if (l.coins > 0) {
    // Not in stats.earned (like orders): birds and bushes pay by recent earnings, and a bag would inflate them.
    s.coins += l.coins;
    count(s, 'earned', l.coins);
  }
  if (l.diamonds > 0) grantDiamonds(s, l.diamonds, 'expedition');
  s.meta.scraps += l.scraps;
  if (l.gifts > 0) grantFreeGift(s, l.gifts);
  // Magic saplings: the youngest growing (or stump) plots grow up at once.
  let treesGrown = 0;
  const young = s.plots.filter((p) => p.stage < GROWN && p.claimedBy === null).sort((a, b) => a.stage - b.stage);
  for (let i = 0; i < l.saplings && i < young.length; i++) {
    Object.assign(young[i], { stage: GROWN, growTime: 0, replant: 0, chop: 0 });
    treesGrown++;
  }
  const spareScraps = (l.saplings - treesGrown) * E.spareSaplingScraps;
  s.meta.scraps += spareScraps;
  const logsStored: Record<string, number> = {};
  let logCoins = 0;
  for (const [res, n] of Object.entries(l.logs)) {
    const room = Math.max(0, kindCap(s, kindOf(res)) - kindStock(s, kindOf(res)));
    const k = Math.min(n, Math.floor(room));
    if (k > 0) {
      addStock(s, res, k);
      logsStored[res] = k;
    }
    logCoins += (n - k) * sellPrice(s, res);
  }
  logCoins = Math.round(logCoins);
  if (logCoins > 0) {
    s.coins += logCoins;
    count(s, 'earned', logCoins);
  }
  const gear: OpenedLoot['gear'] = [];
  for (const id of l.gear) {
    const def = GEAR_BY_ID[id];
    if (!def) continue;
    if ((s.meta.gear[id] ?? 0) === 0) {
      s.meta.gear[id] = 1;
      gear.push({ id, dup: false, scraps: 0 });
    } else {
      const sc = BALANCE.gear.dupScraps[def.rarity];
      s.meta.scraps += sc;
      gear.push({ id, dup: true, scraps: sc });
    }
  }
  const newItems: string[] = [];
  for (const id of l.collection) {
    if (!m.collection[id]) newItems.push(id);
    m.collection[id] = (m.collection[id] ?? 0) + 1;
  }
  m.done++;
  // The guided trip is a one-off: its meadow goes away once its loot is opened.
  if (d.tutorialOnly) setExpTutorial(s, 'done');
  count(s, 'expeditions');
  addExpXp(s, l.xp);
  st.runs = st.runs.filter((r) => r !== run);
  emitGameEvent('expedition_opened', { dest: d.id, coins: l.coins, diamonds: l.diamonds });
  return { dest: d, loot: l, gear, logsStored, logCoins, treesGrown, spareScraps, levelBefore, levelAfter: m.level, newItems };
}

/** Nav / street badge: a trip is back and waiting to be opened. */
export const expeditionBadge = (s: GameState) => mapUnlocked(s) && !!s.expeditions?.runs.some((r) => r.loot);

/** Report map_unlocked once (call every so often; the HUD does). True the moment it unlocks. */
export function checkMapUnlock(s: GameState): boolean {
  if (!mapUnlocked(s)) return false;
  const m = expMeta(s);
  if (m.unlockedSent) return false;
  m.unlockedSent = true;
  const via = s.city.level >= BALANCE.city.mapUnlockLevel ? 'village' : 'giant';
  emitGameEvent('map_unlocked', { via, village: s.city.level, giants: giantsFelled(s), played: Math.round(s.city.played ?? 0) });
  return true;
}

// --- Guided first expedition -----------------------------------------------------------------------

/**
 * Steps of the one-time Map tutorial (TutorialScene draws them, same spotlight look as the main one):
 * open the Map, pick Sunny Meadow, send (a ~2 minute trip), a card explaining the wait (then the
 * player is free to play on), and once the crew is back: open the loot, which ends it
 * (openExpedition). meta.expedition.tutorial = the furthest step reached; -1 = done or skipped.
 */
export const EXP_TUTORIAL = ['map', 'dest', 'send', 'wait', 'back'] as const;
export type ExpTutorialStep = (typeof EXP_TUTORIAL)[number];
export const TUTORIAL_DEST = 'meadow';

export const expTutorialStep = (s: GameState): ExpTutorialStep | null => EXP_TUTORIAL[s.meta.expedition?.tutorial ?? 0] ?? null;

/** Record the step reached (analytics once per step; stepping back, e.g. closing the card, isn't one). */
export function setExpTutorial(s: GameState, step: ExpTutorialStep | 'done') {
  const m = expMeta(s);
  const i = step === 'done' ? -1 : EXP_TUTORIAL.indexOf(step);
  if (m.tutorial < 0 || (i >= 0 && i <= m.tutorial)) return;
  m.tutorial = i;
  emitGameEvent(step === 'done' ? 'expedition_tutorial_done' : 'expedition_tutorial_step', { step });
}

/**
 * The step to show now, or null: not unlocked yet, the main tutorial still runs, nobody home or no free
 * slot to send with, or the crew is out and its card was read. `onMap` = the Map is open, `card` = the
 * destination whose card is open on it.
 */
export function expTutorialNow(s: GameState, onMap: boolean, card: string | null): ExpTutorialStep | null {
  if (!mapUnlocked(s) || !s.meta.tutorial.done || expMeta(s).tutorial < 0) return null;
  const run = expState(s).runs.find((r) => r.dest === TUTORIAL_DEST);
  let step: ExpTutorialStep;
  if (run?.loot) step = 'back';
  else if (run) {
    if (expMeta(s).tutorial > EXP_TUTORIAL.indexOf('wait')) return null;
    step = 'wait';
  } else if (!s.workers.length || freeSlots(s) <= 0) return null;
  else step = !onMap ? 'map' : card === TUTORIAL_DEST ? 'send' : 'dest';
  setExpTutorial(s, step);
  return step;
}

/** The "they're on their way" card was read: nothing more until they're back. */
export const ackExpTutorial = (s: GameState) => setExpTutorial(s, 'back');

/** Skip the guided trip: the meadow goes away (a crew already out still comes home with its loot). */
export function skipExpTutorial(s: GameState) {
  const m = expMeta(s);
  if (m.tutorial < 0) return;
  emitGameEvent('expedition_tutorial_skipped', { step: expTutorialStep(s) ?? '' });
  m.tutorial = -1;
}

/** Every destination the player can see, in tier order. */
export const visibleDestinations = (s: GameState) => DESTINATIONS.filter((d) => destVisible(s, d));
