import { BALANCE } from '../config/balance';
import { ROLE_BY_ID } from '../config/roles';
import { UPGRADES, UpgradeEffect } from '../config/upgrades';
import { GameState, StationState, TaskKind, WorkerState } from './types';
import { critChance, getModifier, modMult } from './modifiers';

/** Sum of level * perLevel over every upgrade whose effect matches. */
function sumEffect(state: GameState, match: (e: UpgradeEffect) => boolean): number {
  let total = 0;
  for (const u of UPGRADES) {
    const level = state.upgrades[u.id] ?? 0;
    if (level > 0 && match(u.effect) && 'perLevel' in u.effect) total += level * u.effect.perLevel;
  }
  return total;
}

/** Multiplier on chop effort, for taps and workers. */
export const chopMult = (s: GameState) => 1 + sumEffect(s, (e) => e.type === 'chopSpeed');

/** Walk speed: coin upgrade x Shop Good Boots. */
export const workerSpeed = (s: GameState) =>
  BALANCE.worker.speed * (1 + sumEffect(s, (e) => e.type === 'workerSpeed')) * modMult(s, 'workerSpeed') * tutorialMult(s, 'walk');


/** Logs the Forest cart holds before it is pushed to the Sawmill. */
export const cartCapacity = (s: GameState) =>
  Math.round(BALANCE.cart.capacity + sumEffect(s, (e) => e.type === 'cartSize')) + (s.meta.tutorial.done ? 0 : BALANCE.tutorial.cartRoom);

/** Push speed multiplier of the Forest cart (Greased Wheels). */
export const cartSpeedMult = (s: GameState) => 1 + sumEffect(s, (e) => e.type === 'cartSpeed');
/** Seconds per log going into the cart while nobody hauls (Quick Loading; faster in the tutorial). */
export const cartLoadTime = (s: GameState) =>
  (BALANCE.forest.loadTime * Math.max(0.3, 1 - sumEffect(s, (e) => e.type === 'cartLoadTime'))) / tutorialMult(s, 'cartLoad');

export const growthMult = (s: GameState) => 1 + sumEffect(s, (e) => e.type === 'growthSpeed');
/** Extra regrow speed while the first-time tutorial runs (trees and watering taps only, not stats shown). */
export const tutorialGrowth = (s: GameState) => tutorialMult(s, 'growth');
/** A first-time tutorial speed-up (BALANCE.tutorial), 1 once it ends or is skipped. */
export const tutorialMult = (s: GameState, k: 'growth' | 'walk' | 'work' | 'cartLoad') => (s.meta.tutorial.done ? 1 : BALANCE.tutorial[k]);

export const buildingSpeedMult = (s: GameState, building: string) =>
  1 + sumEffect(s, (e) => e.type === 'buildingSpeed' && e.building === building);

/** Building upgrades x the station's own level. */
export const stationSpeed = (s: GameState, st: StationState) =>
  buildingSpeedMult(s, st.building) * (1 + st.level * BALANCE.stations.upgrade.perLevel) * tutorialMult(s, 'work');

/** Warehouse level from the storage upgrades. */
export const warehouseLevel = (s: GameState) => sumEffect(s, (e) => e.type === 'storage');

export const truckLoad = (s: GameState) => BALANCE.truck.load + sumEffect(s, (e) => e.type === 'truckLoad');

export const truckPriceMult = (s: GameState) => 1 + sumEffect(s, (e) => e.type === 'truckPrice');

// --- Giant Tree ---
/** Heavy Axe; on the first Giants of a town also the prestige bonus (Old Hands). */
export const giantDamageMult = (s: GameState) =>
  (1 + sumEffect(s, (e) => e.type === 'giantDamage')) * (s.giant.index < BALANCE.prestige.earlyGiants ? modMult(s, 'giantEarly') : 1);
export const giantSpeedMult = (s: GameState) => 1 + sumEffect(s, (e) => e.type === 'giantSpeed');
/** Sharpening (coins, up to 50%) + the Shop's Keen Eye, up to 75%. */
export const giantCritChance = (s: GameState) => Math.min(0.75, Math.min(0.5, sumEffect(s, (e) => e.type === 'giantCrit')) + critChance(s));
/** Workers that can be on the Giant Tree crew. */
export const crewSlots = (s: GameState) => BALANCE.giant.baseCrew + (s.upgrades.giantCrew ?? 0);

// --- Bonus Bush (coin levels; the Shop's premium levels are read in core/bush.ts) ---
export const bushDurationBonus = (s: GameState) => sumEffect(s, (e) => e.type === 'bushDuration');
export const bushCoinBonus = (s: GameState) => sumEffect(s, (e) => e.type === 'bushCoins');
export const bushFrequencyBonus = (s: GameState) => sumEffect(s, (e) => e.type === 'bushFrequency');

/** Active City order slots. */
export const orderSlots = (s: GameState) => BALANCE.city.startSlots + sumEffect(s, (e) => e.type === 'orderSlots') + getModifier(s, 'orderSlots');

/** Specialists get the bonus on their own tasks; generalists work at 1x. */
export const roleMult = (w: WorkerState, kind: TaskKind) =>
  w.role && ROLE_BY_ID[w.role]?.tasks.includes(kind) ? BALANCE.specialistBonus : 1;
