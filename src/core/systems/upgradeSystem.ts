import { emitGameEvent } from '../events';
import { LIMIT_UPGRADES, limitHit } from '../limits';
import { BALANCE } from '../../config/balance';
import { UPGRADE_BY_ID, UpgradeDef } from '../../config/upgrades';
import { addPlot, addWorker, applyRoles, buildNextFloor, buildNextStation, findStation, freePlotSlot, unbuiltSlots } from '../GameState';
import { GameState, StationState } from '../types';
import { isRecipeLocked, recipeUnlockReady } from '../unlocks';
import { chainIncomePerSecond } from '../offline';
import { recipesFor } from '../../config/recipes';
import { STATION_TYPES } from '../../config/stations';
import { bedsMaxed, hasFreeBed } from '../gear';
import { count } from '../counters';

export const getLevel = (state: GameState, id: string) => state.upgrades[id] ?? 0;

/**
 * Coins for a level (0 = the first purchase): the explicit price list, else cost x costScale^level.
 * Past the end of a price list, each level costs costScale x the one before (the list's last price
 * x costScale^extra levels), so hand-tuned curves keep climbing.
 */
export function costAt(def: { cost: number; costScale: number; costs?: readonly number[] }, level: number): number {
  if (!def.costs?.length) return Math.ceil(def.cost * def.costScale ** level);
  const last = def.costs.length - 1;
  if (level <= last) return def.costs[level];
  return Math.ceil(def.costs[last] * def.costScale ** (level - last));
}

/**
 * First-time tutorial: a building's first station (the first Saw, the first Workbench if there is none)
 * costs BALANCE.tutorial.buildPrice, so the first cart's delivery pays for it. Null otherwise.
 */
export function tutorialCost(state: GameState, def: UpgradeDef): number | null {
  const e = def.effect;
  if (state.meta.tutorial.done || e.type !== 'addStation') return null;
  return state.stations.some((s) => s.building === e.building) ? null : BALANCE.tutorial.buildPrice;
}

/** Coins for the NEXT level. */
export const getCost = (state: GameState, def: UpgradeDef) => tutorialCost(state, def) ?? costAt(def, getLevel(state, def.id));

export const isMaxed = (state: GameState, def: UpgradeDef) => getLevel(state, def.id) >= def.maxLevel;

/** Prerequisites met (controls whether the upgrade is shown at all). */
export const isVisible = (state: GameState, def: UpgradeDef) =>
  (!def.requires || getLevel(state, def.requires.upgrade) >= def.requires.level) &&
  // Capacity upgrades: once their limit has bound (or one was bought already).
  (!LIMIT_UPGRADES[def.id] || limitHit(state, LIMIT_UPGRADES[def.id]) || getLevel(state, def.id) > 0);

/** False when the upgrade can't apply even if affordable (no free plot / station slot). */
export function hasRoom(state: GameState, def: UpgradeDef): boolean {
  const e = def.effect;
  if (e.type === 'addPlot') return freePlotSlot(state) >= 0;
  if (e.type === 'addStation' || e.type === 'addFloor') return unbuiltSlots(state, e.building) > 0;
  if (e.type === 'unlockRecipe') return recipeUnlockReady(state, e.recipe);
  if (e.type === 'addWorker') return hasFreeBed(state);
  if (e.type === 'addBed') return !bedsMaxed(state);
  return true;
}

export const canBuy = (state: GameState, def: UpgradeDef) =>
  isVisible(state, def) && !isMaxed(state, def) && hasRoom(state, def) && state.coins >= getCost(state, def);

export function buyUpgrade(state: GameState, id: string): boolean {
  const def = UPGRADE_BY_ID[id];
  if (!def || !canBuy(state, def)) return false;
  state.coins -= getCost(state, def);
  state.upgrades[id] = getLevel(state, id) + 1;
  count(state, 'upgrades');
  // Stat upgrades are read from levels by stats.ts; only builders / unlocks act here.
  const e = def.effect;
  if (e.type === 'addWorker') addWorker(state);
  if (e.type === 'addBed') state.house.beds++;
  if (e.type === 'addPlot') addPlot(state, e.tree);
  if (e.type === 'addStation') addStation(state, e.building);
  if (e.type === 'addFloor') buildNextFloor(state, e.building);
  if (e.type === 'unlockRoles') applyRoles(state);
  emitGameEvent('upgrade_bought', { id, level: state.upgrades[id] });
  return true;
}

/** Build the next station, on the recipe pickStartRecipe finds. */
export function addStation(state: GameState, building: string) {
  const st = buildNextStation(state, building);
  if (st) pickStartRecipe(state, st);
}

/**
 * A station the player just bought starts on the recipe that earns the chain the most (measured with
 * the offline model), so it supports the line already set up instead of taking its boards. Ties keep
 * the default (GameState buildNextStation).
 */
function pickStartRecipe(state: GameState, st: StationState) {
  if (!STATION_TYPES[st.type].choosable || !state.meta.tutorial.done) return;
  const first = st.recipe;
  let best = { recipe: first, income: chainIncomePerSecond(state) };
  for (const r of recipesFor(st.type)) {
    if (r.id === first || isRecipeLocked(state, r)) continue;
    st.recipe = r.id;
    const income = chainIncomePerSecond(state);
    if (income > best.income * 1.001) best = { recipe: r.id, income };
  }
  st.recipe = best.recipe;
}

// --- Per-station upgrade (speed) ---------------------------------------------------------

const SU = BALANCE.stations.upgrade;
export const stationUpgradeCost = (st: StationState) => Math.ceil(SU.cost * SU.costScale ** st.level);
export const stationMaxed = (st: StationState) => st.level >= SU.maxLevel;
export const canBuyStation = (state: GameState, st: StationState) => !stationMaxed(st) && state.coins >= stationUpgradeCost(st);

export function buyStationUpgrade(state: GameState, stationId: string): boolean {
  const st = findStation(state, stationId);
  if (!st || !canBuyStation(state, st)) return false;
  state.coins -= stationUpgradeCost(st);
  st.level++;
  return true;
}
