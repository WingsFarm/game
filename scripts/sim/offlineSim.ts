/**
 * Headless balance check for offline progress (npm run sim:offline). Uses the game's own core:
 * stepWorld for live play and applyOfflineProgress / simulateOffline for time away.
 *
 * 1. Calibration: the throughput model vs the live simulation over the same hours, per scenario.
 * 2. Idle vs active over 24 h: a player who only comes back every k hours (offline progress +
 *    Overnight Bonus at max level, Night Shift at max level) must never out-earn one who stays
 *    online with the same setup. The active player here is a modest one: lets the chain run, sells a
 *    full shelf by hand now and then, and taps the birds (no chop taps, bushes or orders).
 *    Exits 1 if idle ever wins.
 */
import { addPlot, addWorker, buildNextStation, createInitialState, stationsIn } from '../../src/core/GameState';
import { stepWorld } from '../../src/core/Simulation';
import { applyOfflineProgress, estimatedDailyIncome, simulateOffline } from '../../src/core/offline';
import { setRecipe } from '../../src/core/systems/stationSystem';
import { sell } from '../../src/core/systems/truckSystem';
import { basePrice } from '../../src/core/prices';
import { addStock, kindCap, kindStock } from '../../src/core/storage';
import { RESOURCE_GROUPS, RESOURCES } from '../../src/config/resources';
import { BALANCE } from '../../src/config/balance';
import { GameState } from '../../src/core/types';

const H = 3600;
const T0 = new Date(2026, 11, 14, 22, 0, 0).getTime();
const DT = 0.25;

interface Scenario {
  name: string;
  make: () => GameState;
}

function base(workers: number, plots: number, upgrades: Record<string, number> = {}): GameState {
  const s = createInitialState(T0);
  s.meta.tutorial.done = true;
  s.tutorial.step = 'done';
  s.city.level = 1;
  while (s.plots.length < plots) addPlot(s, 'pine', 2);
  Object.assign(s.upgrades, upgrades);
  for (let i = 0; i < workers; i++) addWorker(s);
  s.house.beds = Math.max(s.house.beds, workers);
  return s;
}

function chairs(workers: number, plots: number, upgrades: Record<string, number> = {}): GameState {
  const s = base(workers, plots, upgrades);
  buildNextStation(s, 'sawmill');
  for (let i = 0; i < 3; i++) buildNextStation(s, 'workshop'); // the Chair line needs 3+ benches
  const benches = stationsIn(s, 'workshop');
  ['leg', 'seat', 'backrest', 'chair'].forEach((r, i) => setRecipe(s, benches[i].id, r));
  s.autoSell.chair = true;
  return s;
}

/** The first chain: one saw, the starting Workbench on Stools. */
function stools(workers: number, plots: number, upgrades: Record<string, number> = {}): GameState {
  const s = base(workers, plots, upgrades);
  buildNextStation(s, 'sawmill');
  s.autoSell.stool = true;
  return s;
}

const SCENARIOS: Scenario[] = [
  { name: 'early: 2 workers, 2 plots, logs on auto-sell', make: () => Object.assign(base(2, 2), { autoSell: { pineLog: true } }) },
  { name: 'forest: 4 workers, 4 plots, logs on auto-sell', make: () => Object.assign(base(4, 4, { cartSize: 2 }), { autoSell: { pineLog: true } }) },
  { name: 'stools: 2 workers, 3 plots', make: () => stools(2, 3, { cartSize: 1 }) },
  { name: 'chairs: 6 workers, 6 plots', make: () => chairs(6, 6, { cartSize: 3, warehouseCapacity: 4 }) },
  { name: 'chairs+: 10 workers, 8 plots, upgrades', make: () => chairs(10, 8, { cartSize: 4, warehouseCapacity: 8, treeGrowth: 6, chopSpeed: 6, sawmillSpeed: 6, workshopSpeed: 6, truckLoad: 3 }) },
];

const made = (s: GameState, res: string) => s.meta.counters[`made:${res}`] ?? 0;
const fmt = (n: number) => (Math.abs(n) >= 100 ? Math.round(n).toLocaleString('en-US') : n.toFixed(1));

/** A shelf category at 90%+: sell half of each of its items by hand (full price). */
function sellFullShelves(s: GameState) {
  for (const g of RESOURCE_GROUPS) {
    if (kindStock(s, g.kind) < kindCap(s, g.kind) * 0.9) continue;
    for (const r of RESOURCES) {
      const k = r.kind === g.kind ? Math.floor((s.stock[r.id] ?? 0) / 2) : 0;
      if (k <= 0) continue;
      addStock(s, r.id, -k);
      sell(s, basePrice(r.id), k, r.id);
    }
  }
}

/**
 * Live play for `seconds`; returns coins earned and units made. active: sell full shelves every 5 min
 * and tap every bird (a pouch of rewardSeconds of the last few minutes' income, at least minCoins).
 */
function live(s: GameState, seconds: number, active = true) {
  const coins0 = s.coins;
  const fell0 = s.meta.counters.fell ?? 0;
  const chairs0 = made(s, 'chair');
  const stools0 = made(s, 'stool');
  const boards0 = made(s, 'board');
  const B = BALANCE.birds;
  const birdEvery = (B.minInterval + B.maxInterval) / 2;
  const earned: number[] = [];
  for (let t = 0, i = 0; t < seconds; t += DT, i++) {
    stepWorld(s, DT);
    if (!active || i % Math.round(1 / DT) !== 0) continue;
    const sec = Math.round(t);
    earned.push(s.stats.earned);
    if (sec % 300 === 0) sellFullShelves(s);
    if (sec > 0 && sec % birdEvery === 0) {
      const w = Math.min(B.averageWindow, earned.length - 1);
      const perSec = w > 0 ? (earned[earned.length - 1] - earned[earned.length - 1 - w]) / w : 0;
      const pouch = Math.max(B.minCoins, Math.round(perSec * B.rewardSeconds));
      s.coins += pouch;
      s.stats.earned += pouch;
    }
  }
  return { coins: s.coins - coins0, logs: ((s.meta.counters.fell ?? 0) - fell0) * 2, chairs: made(s, 'chair') - chairs0, stools: made(s, 'stool') - stools0, boards: made(s, 'board') - boards0 };
}

let failed = false;

console.log('\n== 1. Calibration: throughput model vs live simulation, 2 h after a 1 h warm-up ==');
for (const sc of SCENARIOS) {
  const warm = sc.make();
  live(warm, H); // settle into steady state
  const a = structuredClone(warm);
  const b = structuredClone(warm);
  const l = live(a, 2 * H);
  const ledger = simulateOffline(b, 2 * H);
  const pct = (m: number, r: number) => (r > 0 ? `${Math.round((m / r) * 100)}%` : m > 0 ? 'inf' : '-');
  console.log(`\n${sc.name}`);
  console.log(`  logs   live ${fmt(l.logs)}  model ${fmt(ledger.produced.pineLog ?? 0)}  (${pct(ledger.produced.pineLog ?? 0, l.logs)})`);
  console.log(`  boards live ${fmt(l.boards)}  model ${fmt(ledger.produced.board ?? 0)}  (${pct(ledger.produced.board ?? 0, l.boards)})`);
  console.log(`  stools live ${fmt(l.stools)}  model ${fmt(ledger.produced.stool ?? 0)}  (${pct(ledger.produced.stool ?? 0, l.stools)})`);
  console.log(`  chairs live ${fmt(l.chairs)}  model ${fmt(ledger.produced.chair ?? 0)}  (${pct(ledger.produced.chair ?? 0, l.chairs)})`);
}

if (process.argv.includes('--calibrate')) process.exit(0);

console.log('\n== 2. Idle vs active over 24 h (Overnight Bonus 5/5, Night Shift 8/8 for the idle player) ==');
for (const sc of SCENARIOS) {
  const warm = sc.make();
  live(warm, H);
  const active = structuredClone(warm);
  const a = live(active, 24 * H);
  const daily = estimatedDailyIncome(warm);
  console.log(`\n${sc.name}: active ${fmt(a.coins)} coins/day (model estimate ${fmt(daily)})`);
  for (const k of [6, 8, 12, 16, 24]) {
    const idle = structuredClone(warm);
    idle.meta.global.g_overnight = 5;
    idle.meta.global.g_offline = 8;
    const coins0 = idle.coins;
    let bonus = 0;
    let now = T0;
    for (let away = 0; away < 24; away += k) {
      const hours = Math.min(k, 24 - away);
      now += hours * H * 1000;
      const r = applyOfflineProgress(idle, hours * H, now);
      bonus += r?.bonus?.coins ?? 0;
    }
    const earned = idle.coins - coins0;
    const ok = earned <= a.coins;
    if (!ok) failed = true;
    console.log(`  back every ${String(k).padStart(2)}h: ${fmt(earned).padStart(8)} coins (bonus ${fmt(bonus)}) = ${Math.round((earned / Math.max(1, a.coins)) * 100)}% of active ${ok ? 'ok' : 'FAIL: idle out-earns active'}`);
  }
}

console.log(failed ? '\nFAIL: an idle-only player out-earned an active one.' : '\nOK: idle-only never out-earns active.');
process.exit(failed ? 1 : 0);
