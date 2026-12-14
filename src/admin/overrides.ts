import { BALANCE } from '../config/balance';
import { GLOBAL_UPGRADES } from '../config/globalUpgrades';
import { PRODUCTS } from '../config/products';
import { RECIPES } from '../config/recipes';
import { TREES } from '../config/trees';
import { UPGRADES } from '../config/upgrades';

/**
 * ADMIN: per-device balance overrides (developer / tester tool, no server). Stored in localStorage
 * as `balanceOverrides`, a flat map of balance.ts paths to numbers ("cart.capacity": 3,
 * "trees.pine.growTimes.0": 10). Applied at startup (main.ts, before the game starts) and live from
 * the admin panel: BALANCE is changed in place, and the tables built from it by spreading
 * (TREES, PRODUCTS, RECIPES, UPGRADES, GLOBAL_UPGRADES) are copied again, so almost everything picks
 * a change up at once. A few values are read only when something is created (RELOAD below).
 */

export const OVERRIDES_KEY = 'balanceOverrides';
export type Overrides = Record<string, number>;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null;

/** balance.ts as shipped (before any override), for defaults and resets. */
export const DEFAULTS: Obj = structuredClone(BALANCE) as unknown as Obj;

/** Paths read once when something is created: 'reload' = after a reload, 'newGame' = new saves only. */
const RELOAD: [string, 'reload' | 'newGame'][] = [
  ['tickRate', 'reload'],
  ['autosaveInterval', 'reload'],
  ['incomeWindow', 'reload'],
  // Material and part worth is worked out once at load (core/prices.ts WORTH).
  ['truck.raw.', 'reload'],
  ['truck.craftMarkup', 'reload'],
  ['start.', 'newGame'],
  ['house.startBeds', 'newGame'],
];
export function whenApplies(path: string): 'live' | 'reload' | 'newGame' {
  for (const [p, kind] of RELOAD) if (path === p || (p.endsWith('.') && path.startsWith(p))) return kind;
  return 'live';
}

function getAt(root: unknown, path: string): unknown {
  let o = root;
  for (const k of path.split('.')) {
    if (!isObj(o)) return undefined;
    o = o[k];
  }
  return o;
}

function setAt(root: unknown, path: string, value: number): boolean {
  const keys = path.split('.');
  let o = root;
  for (const k of keys.slice(0, -1)) {
    if (!isObj(o)) return false;
    o = o[k];
  }
  const last = keys[keys.length - 1];
  if (!isObj(o) || typeof o[last] !== 'number') return false;
  o[last] = value;
  return true;
}

export const defaultOf = (path: string) => getAt(DEFAULTS, path) as number | undefined;
export const currentOf = (path: string) => getAt(BALANCE, path) as number | undefined;

/** Every numeric leaf of balance.ts (arrays by index), in file order. */
export function numericPaths(root: unknown = DEFAULTS, prefix = ''): string[] {
  const out: string[] = [];
  if (!isObj(root)) return out;
  for (const [k, v] of Object.entries(root)) {
    const p = prefix ? `${prefix}.${k}` : k;
    if (typeof v === 'number') out.push(p);
    else if (isObj(v)) out.push(...numericPaths(v, p));
  }
  return out;
}

export function loadOverrides(): Overrides {
  try {
    const raw = localStorage.getItem(OVERRIDES_KEY);
    const o = raw ? (JSON.parse(raw) as unknown) : {};
    if (!isObj(o)) return {};
    return Object.fromEntries(Object.entries(o).filter(([p, v]) => typeof v === 'number' && Number.isFinite(v) && typeof defaultOf(p) === 'number')) as Overrides;
  } catch {
    return {};
  }
}

function store(o: Overrides) {
  try {
    if (Object.keys(o).length) localStorage.setItem(OVERRIDES_KEY, JSON.stringify(o));
    else localStorage.removeItem(OVERRIDES_KEY);
  } catch {
    // storage full / blocked: the change still applies until reload
  }
}

/** Copy BALANCE values again into the tables that spread them at load time. */
function resyncDerived() {
  const B = BALANCE as unknown as Record<string, Record<string, Obj>>;
  for (const t of Object.values(TREES)) if (B.trees[t.id]) Object.assign(t, B.trees[t.id]);
  for (const p of PRODUCTS) if (B.products[p.id]) Object.assign(p, B.products[p.id]);
  for (const r of RECIPES) if (B.recipes[r.id]) Object.assign(r, B.recipes[r.id]);
  for (const u of UPGRADES) {
    const src = B.upgrades[u.id];
    if (!src) continue;
    Object.assign(u, src);
    const eff = u.effect as { perLevel?: number };
    if (u.id === 'cartSize') eff.perLevel = BALANCE.cart.perLevel;
    else if (typeof eff.perLevel === 'number' && typeof src.perLevel === 'number') eff.perLevel = src.perLevel;
  }
  for (const g of GLOBAL_UPGRADES) {
    const src = (B.shop as Record<string, Obj>)[g.modifier];
    if (src) Object.assign(g, src);
    if (g.also?.[0] && g.modifier === 'offlineHours') g.also[0].perLevel = BALANCE.shop.offlineEfficiency.perLevel;
  }
}

/** Put every stored override into BALANCE. Call once at startup, before the game is created. */
export function applyStoredOverrides(): number {
  const o = loadOverrides();
  for (const [p, v] of Object.entries(o)) setAt(BALANCE, p, v);
  resyncDerived();
  return Object.keys(o).length;
}

/** Change one value now (and keep it on this device). Equal to the default = override removed. */
export function setOverride(path: string, value: number): boolean {
  const def = defaultOf(path);
  if (typeof def !== 'number' || !Number.isFinite(value)) return false;
  if (!setAt(BALANCE, path, value)) return false;
  resyncDerived();
  const o = loadOverrides();
  if (value === def) delete o[path];
  else o[path] = value;
  store(o);
  return true;
}

export const resetOverride = (path: string) => setOverride(path, defaultOf(path) as number);

export function resetAllOverrides() {
  for (const p of Object.keys(loadOverrides())) setAt(BALANCE, p, defaultOf(p) as number);
  resyncDerived();
  store({});
}

/**
 * The overrides as a nested object shaped like balance.ts (to paste values back into it). An array
 * with a changed element comes out whole, with its current values ("growTimes": [10, 15]).
 */
export function exportNested(o: Overrides = loadOverrides()): Obj {
  const out: Obj = {};
  for (const path of Object.keys(o).sort()) {
    const keys = path.split('.');
    let cur = out;
    for (let i = 0; i < keys.length - 1; i++) {
      const sub = keys.slice(0, i + 1).join('.');
      const def = getAt(DEFAULTS, sub);
      if (Array.isArray(def)) {
        cur[keys[i]] = structuredClone(getAt(BALANCE, sub));
        break;
      }
      cur = (cur[keys[i]] ??= {}) as Obj;
      if (i === keys.length - 2) cur[keys[keys.length - 1]] = o[path];
    }
    if (keys.length === 1) out[path] = o[path];
  }
  return out;
}

/**
 * Import overrides from JSON: a flat {"a.b": n} map or a nested object like balance.ts (as exported).
 * Replaces the current overrides. Returns how many overrides are now set and which paths were unknown.
 */
export function importOverrides(json: string): { applied: number; unknown: string[] } {
  const data = JSON.parse(json) as unknown;
  if (!isObj(data)) throw new Error('Expected a JSON object');
  const flat: Overrides = {};
  const unknown: string[] = [];
  const walk = (o: Obj, prefix: string) => {
    for (const [k, v] of Object.entries(o)) {
      const p = prefix ? `${prefix}.${k}` : k;
      if (typeof v === 'number') (typeof defaultOf(p) === 'number' ? (flat[p] = v) : unknown.push(p));
      else if (isObj(v)) walk(v, p);
      else unknown.push(p);
    }
  };
  // A flat map has dotted keys at the top level.
  for (const [k, v] of Object.entries(data)) {
    if (k.includes('.') && typeof v === 'number') (typeof defaultOf(k) === 'number' ? (flat[k] = v) : unknown.push(k));
    else if (typeof v === 'number') (typeof defaultOf(k) === 'number' ? (flat[k] = v) : unknown.push(k));
    else if (isObj(v)) walk(v, k);
    else unknown.push(k);
  }
  resetAllOverrides();
  for (const [p, v] of Object.entries(flat)) setOverride(p, v);
  // Values equal to the default are not overrides (an exported array carries its unchanged elements too).
  return { applied: overrideCount(), unknown };
}

export const overrideCount = () => Object.keys(loadOverrides()).length;
