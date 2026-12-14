import { BALANCE } from '../../config/balance';
import { BUILDINGS, STORAGE_ID } from '../../config/buildings';
import { mapDoorX } from '../street';
import { TREES } from '../../config/trees';
import { addItems } from '../GameState';
import { addStock, kindOf, kindStock, stockOf, storageCap } from '../storage';
import { currentRecipe, incomingTo, outputNeed, stationStatus, trayCap, trayOf } from './stationSystem';
import { lyingLog } from './treeSystem';
import { haulerAvailable, loadCart } from './cartSystem';
import { slowLoad } from './cartLoading';
import { GameState, Phase, Source } from '../types';

/**
 * Hauling: everything produced (logs on the forest floor, items on a building's dock) is carried
 * to the warehouse, and station inputs are carried from the warehouse to each station's tray
 * (stations only work from their tray).
 */
export interface HaulOption {
  from: Source;
  resource: string;
  to: string;
  /** Items at the source not yet reserved by another worker. */
  available: number;
  /** Free warehouse room for this resource after counting loads already on the way (tray room for tray runs). */
  space: number;
  /** Warehouse -> station tray run: the station. */
  toStation?: string;
  /** Tray runs only: the station can't start a batch until this arrives (haul it first). */
  urgent?: boolean;
  /** Tray runs only: weight from how short the chain is on what the station makes (stationSystem.outputNeed). */
  need?: number;
}

const sameSource = (a: Source, b: Source) => a.kind === b.kind && a.id === b.id;

/** Building a source belongs to (plots: the tree's building). */
export function sourceBuilding(state: GameState, source: Source): string {
  if (source.kind === 'dock') return source.id;
  if (source.kind === 'store') return STORAGE_ID;
  const plot = state.plots.find((p) => p.id === source.id);
  return plot ? TREES[plot.tree].building : STORAGE_ID;
}

/** Items currently lying at a source. */
export function sourceItems(state: GameState, source: Source): Record<string, number> {
  if (source.kind === 'plot') {
    const plot = state.plots.find((p) => p.id === source.id);
    return plot && plot.logs > 0 ? { [lyingLog(plot)]: plot.logs } : {};
  }
  if (source.kind === 'store') return state.stock;
  return state.buildings[source.id]?.dock ?? {};
}

/** Remove up to `amount` items from a source; returns how many were taken. */
export function takeFrom(state: GameState, source: Source, resource: string, amount: number): number {
  const have = sourceItems(state, source)[resource] ?? 0;
  const n = Math.min(have, amount);
  if (n <= 0) return 0;
  if (source.kind === 'plot') state.plots.find((p) => p.id === source.id)!.logs -= n;
  else if (source.kind === 'store') addStock(state, resource, -n);
  else addItems(state.buildings[source.id].dock, resource, -n);
  return n;
}

export const sourceX = (state: GameState, source: Source) => mapDoorX(state, sourceBuilding(state, source));
export const destinationX = (state: GameState, buildingId: string) => mapDoorX(state, buildingId);

/** Items reserved at a source by workers walking there to pick them up. */
function reservedAt(state: GameState, source: Source, resource: string): number {
  let n = 0;
  for (const w of state.workers) {
    const t = w.task;
    if (t?.kind === 'haul' && !w.carrying && t.from && t.resource === resource && sameSource(t.from, source)) n += t.amount ?? 0;
  }
  return n;
}

/** Warehouse room left in a resource's category, counting loads of that category already on their way. */
export function freeSpace(state: GameState, resource: string): number {
  const kind = kindOf(resource);
  let incoming = 0;
  // Logs in the Forest cart are on their way too.
  for (const [res, n] of Object.entries(state.cart?.load ?? {})) if (kindOf(res) === kind) incoming += n;
  for (const w of state.workers) {
    if (w.task?.kind === 'haul' && !w.task.toStation && w.task.resource && kindOf(w.task.resource) === kind) incoming += w.carrying?.amount ?? w.task.amount ?? 0;
  }
  return storageCap(state, resource) - kindStock(state, kind) - incoming;
}

/** Every pile with something that can be hauled right now (Forest logs go by cart instead: cartSystem). */
export function haulOptions(state: GameState): HaulOption[] {
  const sources: Source[] = [
    ...Object.keys(state.buildings)
      .filter((id) => BUILDINGS[id]?.kind === 'processor')
      .map((id): Source => ({ kind: 'dock', id })),
  ];
  const out: HaulOption[] = [];
  for (const from of sources) {
    for (const [resource, count] of Object.entries(sourceItems(state, from))) {
      const available = count - reservedAt(state, from, resource);
      const space = freeSpace(state, resource);
      if (available > 0 && space > 0) out.push({ from, resource, to: STORAGE_ID, available, space });
    }
  }
  // Station trays: top up each input of the current recipe from the warehouse.
  const store: Source = { kind: 'store', id: STORAGE_ID };
  for (const st of state.stations) {
    if (st.off) continue;
    const r = currentRecipe(state, st);
    if (!r) continue;
    // Its output has nowhere to go (warehouse share full, dock full): don't feed it.
    const status = stationStatus(state, st).kind;
    if (status === 'full' || status === 'dockFull') continue;
    const need = outputNeed(state, st);
    for (const [resource, batch] of Object.entries(r.input)) {
      const have = trayOf(st, resource) + incomingTo(state, st.id, resource);
      const space = trayCap(r, resource) - have;
      const available = stockOf(state, resource) - reservedAt(state, store, resource);
      if (space > 0 && available > 0) out.push({ from: store, resource, to: st.building, toStation: st.id, available, space, urgent: have < batch, need });
    }
  }
  return out;
}

/** Drop items at a building. The storage building adds them to stock; a tray run fills the station's tray. */
export function deliver(state: GameState, buildingId: string, resource: string, amount: number, toStation?: string) {
  const st = toStation ? state.stations.find((s) => s.id === toStation) : undefined;
  if (st) {
    // Recipe changed on the way: the load goes back on the shelf instead.
    const r = currentRecipe(state, st);
    if (r && resource in r.input) addItems((st.tray ??= {}), resource, amount);
    else addStock(state, resource, amount);
    return;
  }
  if (BUILDINGS[buildingId]?.kind === 'storage') addStock(state, resource, amount);
  else addItems(state.buildings[buildingId].dock, resource, amount);
}

/**
 * Player tap on a pile (or logs rolling in on their own): move items straight to the warehouse.
 * Logs first top up the trays of saws that are short on them, so a lone early worker doesn't have
 * to carry every log twice. Returns items moved.
 */
export function instantHaul(state: GameState, from: Source): number {
  let moved = 0;
  for (const opt of haulOptions(state).filter((o) => sameSource(o.from, from) && !o.toStation)) {
    const n = takeFrom(state, from, opt.resource, Math.min(BALANCE.click.haul, opt.available, opt.space + trayRoomFor(state, opt.resource)));
    if (n <= 0) continue;
    const rest = from.kind === 'plot' ? fillTrays(state, opt.resource, n) : n;
    if (rest > 0) deliver(state, opt.to, opt.resource, rest);
    moved += n;
  }
  return moved;
}

/** Stations whose next batch uses this resource and can store their output (shortest tray first). */
function traysWanting(state: GameState, resource: string) {
  const out: { st: (typeof state.stations)[number]; room: number }[] = [];
  for (const st of state.stations) {
    if (st.off) continue;
    const r = currentRecipe(state, st);
    if (!r || !(resource in r.input)) continue;
    const k = stationStatus(state, st).kind;
    if (k === 'full' || k === 'dockFull') continue;
    const room = trayCap(r, resource) - trayOf(st, resource) - incomingTo(state, st.id, resource);
    if (room > 0) out.push({ st, room });
  }
  return out.sort((a, b) => trayOf(a.st, resource) - trayOf(b.st, resource));
}

export const trayRoomFor = (state: GameState, resource: string) => traysWanting(state, resource).reduce((n, t) => n + t.room, 0);

/** Put up to n items into wanting trays; returns what's left for the warehouse. */
export function fillTrays(state: GameState, resource: string, n: number): number {
  let left = n;
  for (const { st, room } of traysWanting(state, resource)) {
    const k = Math.min(room, left);
    addItems((st.tray ??= {}), resource, k);
    left -= k;
    if (left <= 0) break;
  }
  return left;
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

/** Items on the ground / docks of a building (for alerts and haul backlog). */
export function waitingAt(state: GameState, building: string): number {
  if (BUILDINGS[building]?.kind === 'processor') return Object.values(state.buildings[building].dock).reduce((a, b) => a + b, 0);
  return state.plots.filter((p) => TREES[p.tree].building === building).reduce((a, p) => a + p.logs, 0);
}

/** Phase helper used by views: is this worker walking with a load? */
export const isCarrying = (phase: Phase) => phase === Phase.CARRYING || phase === Phase.DELIVERING;
