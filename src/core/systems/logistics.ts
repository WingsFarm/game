import { BALANCE } from '../../config/balance';
import { TREES } from '../../config/trees';
import { kindOf, kindStock, storageCap } from '../storage';
import { haulerAvailable, loadCart } from './cartSystem';
import { slowLoad } from './cartLoading';
import { GameState } from '../types';

/**
 * The only hauling left: logs on the forest floor roll into the Forest cart, and the cart goes to the
 * Sawmill, where the logs go on the warehouse shelves (cartSystem). Stations take their inputs from
 * the warehouse and put their output there at once: nothing waits between buildings.
 */

/** Warehouse room left in a resource's category, counting logs already in the cart. */
export function freeSpace(state: GameState, resource: string): number {
  const kind = kindOf(resource);
  let incoming = 0;
  for (const [res, n] of Object.entries(state.cart?.load ?? {})) if (kindOf(res) === kind) incoming += n;
  return storageCap(state, resource) - kindStock(state, kind) - incoming;
}

/**
 * Logs on the forest floor roll into the cart on their own BALANCE.forest.autoCollect seconds after
 * they land, while a worker who hauls is around; with nobody who hauls, one at a time every
 * cartLoadTime seconds (cartLoading.slowLoad). While the cart is full or away they wait on the ground.
 */
export function autoCollectLogs(state: GameState, dt: number) {
  if (!haulerAvailable(state)) {
    for (const plot of state.plots) plot.collectIn = 0;
    slowLoad(state, dt);
    return;
  }
  delete state.cart.loadLeft;
  for (const plot of state.plots) {
    if (plot.logs <= 0) {
      plot.collectIn = 0;
      continue;
    }
    plot.collectIn = (plot.collectIn ?? 0) + dt;
    if (plot.collectIn < BALANCE.forest.autoCollect) continue;
    plot.collectIn = 0;
    if (loadCart(state, plot) > 0) plot.collected = (plot.collected ?? 0) + 1;
  }
}

/** Logs lying on the ground of a plots building (alerts, the cart's "logs piling up"). */
export function waitingAt(state: GameState, building: string): number {
  return state.plots.filter((p) => TREES[p.tree].building === building).reduce((a, p) => a + p.logs, 0);
}
