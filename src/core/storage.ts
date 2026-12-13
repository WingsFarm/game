import { BALANCE } from '../config/balance';
import { RESOURCE_BY_ID, RESOURCES } from '../config/resources';
import { addItems } from './GameState';
import { modMult } from './modifiers';
import { warehouseLevel } from './stats';
import { GameState } from './types';
import { isResourceUnlocked } from './unlocks';
import { lyingLog } from './systems/treeSystem';

/** Max warehouse stock of a resource at the current Warehouse level. */
export function storageCap(state: GameState, resource: string): number {
  const base = BALANCE.storage.base[RESOURCE_BY_ID[resource]?.kind] ?? 0;
  return Math.floor(base * (1 + BALANCE.storage.perLevel * warehouseLevel(state)) * modMult(state, 'storage'));
}

export const stockOf = (state: GameState, resource: string) => state.stock[resource] ?? 0;

/** Warehouse shelf is at capacity. */
export const isFull = (state: GameState, resource: string) => stockOf(state, resource) >= storageCap(state, resource);

/** Items already produced but not stored yet: on docks, on the forest floor, being carried. */
export function pendingOf(state: GameState, resource: string): number {
  let n = 0;
  for (const b of Object.values(state.buildings)) n += b.dock[resource] ?? 0;
  for (const p of state.plots) if (lyingLog(p) === resource) n += p.logs;
  for (const w of state.workers) if (w.carrying?.resource === resource) n += w.carrying.amount;
  return n;
}

/**
 * Production of a resource stops while this is true ("storage full"). Counts items on their way to the
 * warehouse too, so whatever gets produced always has room — a dock can never clog with unstorable items.
 */
export const productionBlocked = (state: GameState, resource: string) =>
  stockOf(state, resource) + pendingOf(state, resource) >= storageCap(state, resource);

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

/** The first resource to hit its cap at current rates: already full (seconds 0), filling, or null. */
export function timeToFull(state: GameState, rates: Record<string, number>): { resource: string; seconds: number } | null {
  let best: { resource: string; seconds: number } | null = null;
  for (const r of storedResources(state)) {
    const cap = storageCap(state, r.id);
    const left = cap - stockOf(state, r.id);
    const seconds = left <= 0 ? 0 : (rates[r.id] ?? 0) > 0.001 ? left / rates[r.id] : Infinity;
    if (seconds < Infinity && (!best || seconds < best.seconds)) best = { resource: r.id, seconds };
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
