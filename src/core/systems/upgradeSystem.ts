import { UPGRADE_BY_ID, UpgradeDef } from '../../config/upgrades';
import { addNode, addWorker, canAfford, freeSlot, spend } from '../GameState';
import { GameState } from '../types';

export const getLevel = (state: GameState, id: string) => state.upgrades[id] ?? 0;

/** Cost of the NEXT level. */
export function getCost(state: GameState, def: UpgradeDef): Record<string, number> {
  const level = getLevel(state, def.id);
  const out: Record<string, number> = {};
  for (const [r, base] of Object.entries(def.cost)) out[r] = Math.ceil(base * def.costScale ** level);
  return out;
}

export const isMaxed = (state: GameState, def: UpgradeDef) => getLevel(state, def.id) >= def.maxLevel;

/** Prerequisites met (controls whether the upgrade is shown at all). */
export const isVisible = (state: GameState, def: UpgradeDef) =>
  !def.requires || getLevel(state, def.requires.upgrade) >= def.requires.level;

/** False when the upgrade can't apply even if affordable (e.g. no free slot for a node). */
export function hasRoom(state: GameState, def: UpgradeDef) {
  return def.effect.type !== 'addNode' || freeSlot(state, def.effect.nodeType) >= 0;
}

export function canBuy(state: GameState, def: UpgradeDef) {
  return isVisible(state, def) && !isMaxed(state, def) && hasRoom(state, def) && canAfford(state, getCost(state, def));
}

export function buyUpgrade(state: GameState, id: string): boolean {
  const def = UPGRADE_BY_ID[id];
  if (!def || !canBuy(state, def)) return false;
  spend(state, getCost(state, def));
  state.upgrades[id] = getLevel(state, id) + 1;
  // Stat upgrades (speed, capacity, ...) are read from levels by stats.ts; only spawners act here.
  if (def.effect.type === 'addWorker') addWorker(state);
  if (def.effect.type === 'addNode') addNode(state, def.effect.nodeType);
  return true;
}
