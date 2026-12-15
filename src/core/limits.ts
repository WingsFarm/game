import { ResourceKind } from '../config/resources';
import { count, counter } from './counters';
import { emitGameEvent } from './events';
import { kindCap, kindStock } from './storage';
import { logsPiling } from './systems/cartSystem';
import { GameState } from './types';

/**
 * Capacity upgrades stay out of the shop until their limit first binds: storage full, the truck
 * leaving furniture behind, logs piling up at the cart. Until then they would add nothing. The first
 * time, a 'limit_hit' event lets the HUD say so ("Storage full!"); the save remembers it (counters).
 */
export const LIMIT_UPGRADES: Record<string, LimitId> = { warehouseCapacity: 'storage', truckLoad: 'truck', cartLoad: 'cart' };
export type LimitId = 'storage' | 'truck' | 'cart';

export const limitHit = (s: GameState, id: LimitId) => counter(s, `limit:${id}`) > 0;

export function noteLimit(s: GameState, id: LimitId) {
  if (limitHit(s, id)) return;
  count(s, `limit:${id}`);
  emitGameEvent('limit_hit', { limit: id });
}

const KINDS: ResourceKind[] = ['log', 'material', 'part', 'product'];

/** Storage and cart checks (the truck's is in truckSystem, when it leaves). Call every step. */
export function updateLimits(s: GameState) {
  if (!limitHit(s, 'storage') && KINDS.some((k) => kindStock(s, k) >= kindCap(s, k))) noteLimit(s, 'storage');
  if (!limitHit(s, 'cart') && logsPiling(s)) noteLimit(s, 'cart');
}
