import { BALANCE } from '../config/balance';
import { RESOURCE_BY_ID, RESOURCE_GROUPS, ResourceKind, RESOURCES } from '../config/resources';
import { addItems } from './GameState';
import { modMult } from './modifiers';
import { warehouseLevel } from './stats';
import { GameState } from './types';
import { isResourceUnlocked } from './unlocks';
import { lyingLog } from './systems/treeSystem';

/**
 * The warehouse stores by category, not per item: Logs, Boards (materials), Parts, Furniture
 * (RESOURCE_GROUPS). Every item of a category shares one capacity, e.g. pine and oak logs fill the
 * same Logs space.
 */
export const kindOf = (resource: string): ResourceKind => RESOURCE_BY_ID[resource]?.kind ?? 'material';

/** Capacity of a category at the current Warehouse level. */
export function kindCap(state: GameState, kind: ResourceKind): number {
  const base = BALANCE.storage.base[kind] ?? 0;
  return Math.floor(base * (1 + BALANCE.storage.perLevel * warehouseLevel(state)) * modMult(state, 'storage'));
}

/** Everything of a category in the warehouse. */
export const kindStock = (state: GameState, kind: ResourceKind) =>
  RESOURCES.reduce((n, r) => (r.kind === kind ? n + (state.stock[r.id] ?? 0) : n), 0);

/** Capacity shared by a resource's category (callers that think per item get the shared number). */
export const storageCap = (state: GameState, resource: string) => kindCap(state, kindOf(resource));

export const stockOf = (state: GameState, resource: string) => state.stock[resource] ?? 0;

/** The resource's category is at capacity. */
export const isFull = (state: GameState, resource: string) => kindStock(state, kindOf(resource)) >= storageCap(state, resource);

/** Items already produced but not stored yet: on docks, on the forest floor, being carried. */
export function pendingOf(state: GameState, resource: string): number {
  let n = 0;
  for (const b of Object.values(state.buildings)) n += b.dock[resource] ?? 0;
  for (const p of state.plots) if (lyingLog(p) === resource) n += p.logs;
  n += state.cart?.load[resource] ?? 0;
  // Loads on their way to a station tray aren't coming back to the warehouse.
  for (const w of state.workers) if (w.carrying?.resource === resource && !w.task?.toStation) n += w.carrying.amount;
  return n;
}

/**
 * Production of a resource stops while this is true ("storage full"). Counts items on their way to the
 * warehouse too, so whatever gets produced always has room — a dock can never clog with unstorable items.
 */
export const productionBlocked = (state: GameState, resource: string) =>
  kindStock(state, kindOf(resource)) + kindPending(state, kindOf(resource)) >= storageCap(state, resource);

/** Items of a category on their way to the warehouse. */
export const kindPending = (state: GameState, kind: ResourceKind) =>
  RESOURCES.reduce((n, r) => (r.kind === kind ? n + pendingOf(state, r.id) : n), 0);

export const addStock = (state: GameState, resource: string, amount: number) => addItems(state.stock, resource, amount);

/** Resources the warehouse has shelves for: everything something unlocked can produce. */
export const storedResources = (state: GameState) => RESOURCES.filter((r) => isResourceUnlocked(state, r.id));

/**
 * Measures how fast stock changes, to predict "Warehouse full in HH:MM".
 * Pure: the caller feeds samples (game seconds, stock) — e.g. once a second.
 */
export class StockSampler {
  private samples: { t: number; stock: Record<string, number> }[] = [];

  constructor(private windowSeconds = 30) {}

  push(t: number, stock: Record<string, number>) {
    this.samples.push({ t, stock: { ...stock } });
    while (this.samples.length > 2 && t - this.samples[0].t > this.windowSeconds) this.samples.shift();
  }

  /** Net change per second per resource over the window. */
  rates(): Record<string, number> {
    if (this.samples.length < 2) return {};
    const a = this.samples[0];
    const b = this.samples[this.samples.length - 1];
    const dt = b.t - a.t;
    if (dt <= 0) return {};
    const out: Record<string, number> = {};
    for (const r of RESOURCES) out[r.id] = ((b.stock[r.id] ?? 0) - (a.stock[r.id] ?? 0)) / dt;
    return out;
  }
}

/** The first category to fill at current rates: already full (seconds 0), filling, or null. */
export function timeToFull(state: GameState, rates: Record<string, number>): { kind: ResourceKind; label: string; seconds: number } | null {
  let best: { kind: ResourceKind; label: string; seconds: number } | null = null;
  const inPlay = new Set(storedResources(state).map((r) => r.kind));
  for (const g of RESOURCE_GROUPS) {
    if (!inPlay.has(g.kind)) continue;
    const left = kindCap(state, g.kind) - kindStock(state, g.kind);
    const rate = RESOURCES.reduce((sum, r) => (r.kind === g.kind ? sum + (rates[r.id] ?? 0) : sum), 0);
    const seconds = left <= 0 ? 0 : rate > 0.001 ? left / rate : Infinity;
    if (seconds < Infinity && (!best || seconds < best.seconds)) best = { kind: g.kind, label: g.label, seconds };
  }
  return best;
}

export const formatClock = (seconds: number) => {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s % 60)}` : `${pad(m)}:${pad(s % 60)}`;
};
