import { BUILDINGS } from '../config/buildings';
import { STATION_TYPES } from '../config/stations';
import { GROWN, STUMP, TREES } from '../config/trees';
import { UPGRADES } from '../config/upgrades';
import { stationsIn } from './GameState';
import { isFull, productionBlocked, storedResources } from './storage';
import { stationStatus } from './systems/stationSystem';
import { canBuy, canBuyStation } from './systems/upgradeSystem';
import { waitingAt } from './systems/logistics';
import { GameState } from './types';

/** Status icons above buildings on the map. */
export interface BuildingAlerts {
  /** Idle / bottleneck: a station waiting for input or without workers, trees nobody chops, stumps nobody replants, piles nobody hauls. */
  idle: boolean;
  /** Warehouse full: production stopped because the warehouse (or dock) is full. */
  full: boolean;
  /** An upgrade for this building is affordable. */
  upgrade: boolean;
}

export function buildingAlerts(state: GameState, id: string): BuildingAlerts {
  const def = BUILDINGS[id];
  // Screens that aren't buildings (the Giant Tree): only the upgrade alert.
  if (!def) return { idle: false, full: false, upgrade: UPGRADES.some((u) => u.sheet === id && canBuy(state, u)) };
  let idle = false;
  let full = false;
  if (def.kind === 'processor') {
    for (const st of stationsIn(state, id)) {
      const s = stationStatus(state, st);
      if (s.kind === 'waiting' || s.kind === 'fetch' || s.kind === 'noRecipe' || (s.kind === 'ready' && st.workers.length === 0 && !STATION_TYPES[st.type].auto)) idle = true;
      if (s.kind === 'full' || s.kind === 'dockFull') full = true;
    }
  } else if (def.kind === 'plots') {
    const plots = state.plots.filter((p) => TREES[p.tree].building === id);
    const grown = plots.filter((p) => p.stage === GROWN);
    full = grown.some((p) => productionBlocked(state, TREES[p.tree].log));
    const unplanted = plots.some((p) => p.stage === STUMP && p.claimedBy === null);
    idle = (!full && grown.some((p) => p.claimedBy === null)) || unplanted || waitingAt(state, id) >= 4;
  } else {
    full = storedResources(state).some((r) => isFull(state, r.id));
  }
  const upgrade =
    UPGRADES.some((u) => u.sheet === id && canBuy(state, u)) || stationsIn(state, id).some((st) => canBuyStation(state, st));
  return { idle, full, upgrade };
}
