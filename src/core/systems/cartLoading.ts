import { BALANCE } from '../../config/balance';
import { cartLoadTime } from '../stats';
import { GameState, PlotState } from '../types';
import { cartFull, cartLoad, cartRoom, haulerAvailable, loadCart } from './cartSystem';
import { freeSpace } from './logistics';
import { lyingLog } from './treeSystem';

/**
 * Logs into the Forest cart while nobody hauls: one at a time, one every cartLoadTime seconds
 * (BALANCE.forest.loadTime, shortened by Quick Loading). A tap on the logs or the cart takes
 * BALANCE.forest.tapSkip seconds off the wait. With a hauler around, logistics.autoCollectLogs loads
 * them quickly instead and a tap throws a plot's logs in at once.
 */

/** The plot whose logs go in next (first bed in slot order holding logs the cart can take), or null. */
export function nextLogPlot(s: GameState): PlotState | null {
  if (cartRoom(s) <= 0) return null;
  for (const p of [...s.plots].sort((a, b) => a.slot - b.slot)) {
    if (p.logs > 0 && freeSpace(s, lyingLog(p)) >= 1) return p;
  }
  return null;
}

/** Load one log (from `plot` if it can, else the next in line). Marks the plot so the view animates it. */
function loadOne(s: GameState, plot: PlotState | null): boolean {
  let from = plot && plot.logs > 0 && loadCart(s, plot, 1) > 0 ? plot : null;
  if (!from) {
    const p = nextLogPlot(s);
    if (!p || loadCart(s, p, 1) <= 0) return false;
    from = p;
  }
  from.collected = (from.collected ?? 0) + 1;
  return true;
}

/** Seconds until the next log goes in (no hauler), or null when nothing is waiting to load. */
export function cartLoadLeft(s: GameState): number | null {
  if (!nextLogPlot(s)) return null;
  return s.cart.loadLeft ?? cartLoadTime(s);
}

/** Nobody who hauls: count down and load the next log. The wait starts over when nothing is left to load. */
export function slowLoad(s: GameState, dt: number) {
  const c = s.cart;
  if (!nextLogPlot(s)) {
    delete c.loadLeft;
    return;
  }
  c.loadLeft = (c.loadLeft ?? cartLoadTime(s)) - dt;
  if (c.loadLeft > 0) return;
  loadOne(s, null);
  c.loadLeft = cartLoadTime(s);
}

/**
 * Player taps the logs at a plot (plotId) or the cart (no plotId). With a hauler around, the logs go
 * in at once (up to BALANCE.click.haul); otherwise the tap takes tapSkip seconds off the wait and a log
 * goes in when it runs out. 'skip': time taken off; 'load': logs went in; null: nothing to load.
 */
export function tapLoad(s: GameState, plotId?: number): 'skip' | 'load' | null {
  const plot = plotId === undefined ? null : (s.plots.find((p) => p.id === plotId) ?? null);
  if (haulerAvailable(s)) {
    const p = plot && plot.logs > 0 ? plot : nextLogPlot(s);
    if (!p || loadCart(s, p, BALANCE.click.haul) <= 0) return null;
    p.collected = (p.collected ?? 0) + 1;
    return 'load';
  }
  if (!nextLogPlot(s)) return null;
  const c = s.cart;
  c.loadLeft = (c.loadLeft ?? cartLoadTime(s)) - BALANCE.forest.tapSkip;
  if (c.loadLeft > 0) return 'skip';
  loadOne(s, plot);
  c.loadLeft = cartLoadTime(s);
  return 'load';
}

/**
 * The "Go" button shows: at home with logs and not already sent, unless it is about to leave on its
 * own (full, with a hauler to push it, and not held by the tutorial).
 */
export const cartGoShown = (s: GameState) =>
  s.cart.where === 'home' && s.cart.pusher === null && !s.cart.sendNow && cartLoad(s) > 0 && !(cartFull(s) && !s.cart.hold && haulerAvailable(s));
