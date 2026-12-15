/**
 * Headless progression check (npm run sim:progress): a bot plays a fresh save for `--days` days of
 * "normal play" and prints when it could afford (and bought) each worker, bed, plot and station, the
 * Village levels, the Giant Trees, and the income per day. Uses the game's own core: stepWorld while
 * the player is in the game, applyOfflineProgress for the gaps between sessions.
 *
 * Normal play = SESSIONS a day (the first one longer), the rest offline. While playing the bot taps
 * once a second (a grown tree, else the Giant), takes birds and Bonus Bushes, sells full shelves by
 * hand, delivers Village orders it happens to have stock for, keeps the Workbenches on the best
 * furniture it can make (switching benches between its parts by stock, like a player), and buys:
 * milestones (worker, bed, plot, saw, bench) as soon as affordable; other upgrades only when they cost
 * at most UPGRADE_SHARE of the next milestone.
 *
 * Before leaving, the bot sets a fixed layout for its best product (one station per recipe of the chain),
 * as a player would, so offline progress runs a balanced chain.
 *
 * Flags: --days N (default 7), --quiet (summary only), --json (events + days), --before (economy numbers
 * from before the 2026-12-15 pass), --sold (sales and upgrade levels per day), --orders (order board per
 * day), --no-daily (without market prices and Big Orders, to compare), --no-big (market prices only), --verbose-offline (each offline report). Runs are random (orders, crits): compare a few.
 */
import { createInitialState } from '../../src/core/GameState';
import { stepWorld } from '../../src/core/Simulation';
import { applyOfflineProgress } from '../../src/core/offline';
import { crewTotal } from '../../src/core/crew';
import { BotOptions, buyExpeditionUpgrades, openTrips, sendBeforeLeaving, sendGuided, TripLog, watchMap } from './expeditionBot';
import { tapPlot } from '../../src/core/actions';
import { buyStationUpgrade, buyUpgrade, canBuy, getCost, hasRoom, isMaxed, isVisible, stationUpgradeCost, stationMaxed } from '../../src/core/systems/upgradeSystem';
import { currentRecipe, setRecipe } from '../../src/core/systems/stationSystem';
import { sell } from '../../src/core/systems/truckSystem';
import { basePrice } from '../../src/core/prices';
import { addStock, kindCap, kindStock, stockOf } from '../../src/core/storage';
import { canDeliver, deliverOrder } from '../../src/core/city';
import { bigNeeds, bigProgress, deliverBig } from '../../src/core/bigOrder';
import { focusRate, refreshDaily } from '../../src/core/daily';
import { onGameEvent } from '../../src/core/events';
import { claimPage, foundCount, needed, updateCollection } from '../../src/core/collection';
import { PAGES } from '../../src/config/collection';
import { marketMult } from '../../src/core/market';
import { currentGiant, giantPlayable, tapGiant } from '../../src/core/giant';
import { changeRole } from '../../src/core/GameState';
import { crewSlots } from '../../src/core/stats';
import { isRecipeLocked } from '../../src/core/unlocks';
import { hasFreeBed } from '../../src/core/gear';
import { formatNum } from '../../src/core/format';
import { RECIPES, RECIPE_BY_ID, RecipeDef } from '../../src/config/recipes';
import { RESOURCE_BY_ID, RESOURCE_GROUPS, RESOURCES } from '../../src/config/resources';
import { UPGRADE_BY_ID, UPGRADES } from '../../src/config/upgrades';
import { BALANCE } from '../../src/config/balance';
import { TREES } from '../../src/config/trees';
import { PRODUCT_BY_ID } from '../../src/config/products';
import { GameState } from '../../src/core/types';

const arg = (name: string, def: number) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? Number(process.argv[i + 1]) : def;
};
const DAYS = arg('days', 7);
const QUIET = process.argv.includes('--quiet');
const JSON_OUT = process.argv.includes('--json');
const NO_DAILY = process.argv.includes('--no-daily');

const H = 3600;
const DT = 0.25;
/** [start hour, minutes]: a morning, lunch, evening and night session; the very first one is longer. */
const SESSIONS: [number, number][] = [
  [8, 30],
  [12.5, 20],
  [18, 30],
  [21.5, 20],
];
const FIRST_SESSION = 60;
const UPGRADE_SHARE = 0.25;
/** ...and all of them together at most this share of it between two milestones. */
const UPGRADE_TOTAL = 0.6;
let spentSince = 0;
const T0 = new Date(2026, 11, 14, 0, 0, 0).getTime();

const MILESTONES = ['hireWorker', 'addBed', 'addPlot', 'addSaw', 'addWorkshopStation'];
/** Incremental upgrades the bot buys when cheap (relative to the next milestone). */
const INCREMENTAL = UPGRADES.filter((u) => !MILESTONES.includes(u.id) && u.sheet !== 'trees' && !u.id.startsWith('tree_') && u.id !== 'specialization').map((u) => u.id);

// --- Before/after ----------------------------------------------------------------------------

/**
 * --before: the economy numbers as they were before the economy pass (2026-12-15), to compare the
 * same bot on both. Reputation can't be put back this way (its formula changed), so Village levels
 * are only meaningful without --before.
 */
if (process.argv.includes('--before')) {
  const old: Record<string, { cost: number; costScale: number; maxLevel: number }> = {
    hireWorker: { cost: 15, costScale: 1.6, maxLevel: 40 },
    addBed: { cost: 40, costScale: 1.75, maxLevel: 10 },
    addSaw: { cost: 10, costScale: 12, maxLevel: 3 },
    addWorkshopStation: { cost: 60, costScale: 1.6, maxLevel: 10 },
  };
  for (const [id, v] of Object.entries(old)) {
    const u = UPGRADE_BY_ID[id] as { costs?: readonly number[] };
    Object.assign(u, v);
    delete u.costs;
  }
  const prices: Record<string, number> = { chair: 16, stool: 10, table: 34, bench: 24, fence: 50, rockingChair: 42, roofKit: 80, bookshelf: 60, dresser: 110, cabinet: 130, picnicTable: 120, oakChair: 40, oakTable: 75, cherryDresser: 300 };
  for (const [id, price] of Object.entries(prices)) PRODUCT_BY_ID[id].price = price;
  Object.assign(BALANCE.giant.hp, { oak: 2200, birch: 60000, cherry: 550000, maple: 2600000, bolt: 1.5e7 });
  BALANCE.bush.frenzySeconds = 15;
}

// --- Log -------------------------------------------------------------------------------------

let clock = 0; // seconds since T0 (wall time)
let active = 0; // seconds actually played
const when = () => {
  const d = Math.floor(clock / 86400) + 1;
  const h = (clock % 86400) / 3600;
  return `day ${d} ${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;
};
const events: { t: number; active: number; what: string; cost?: number }[] = [];
const affordAt: Record<string, { t: number; active: number }> = {};
function log(what: string, cost?: number) {
  events.push({ t: clock, active, what, cost });
  if (!QUIET && !JSON_OUT) console.log(`${when().padEnd(13)} (played ${fmtDur(active).padStart(6)})  ${what}${cost !== undefined ? ` for ${formatNum(cost)}` : ''}`);
}
function fmtDur(s: number) {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}h${String(m).padStart(2, '0')}` : `${m}m`;
}

// --- Production choices ----------------------------------------------------------------------

/** Every input of a batch is on the warehouse shelves. */
const hasInputs = (s: GameState, r: RecipeDef) => Object.entries(r.input).every(([res, n]) => stockOf(s, res) >= n);
const isProduct = (res: string) => RESOURCE_BY_ID[res]?.kind === 'product';
const makerOf = (s: GameState, res: string, station?: string) =>
  RECIPES.filter((r) => res in r.output && (!station || r.station === station) && !isRecipeLocked(s, r));
const recipeFor = (s: GameState, res: string) => makerOf(s, res)[0] ?? null;

/** Every recipe in the chain below a product can be run now (logs are grown, not made). */
function producible(s: GameState, res: string, depth = 0): boolean {
  if (/Log$/.test(res)) return s.plots.some((p) => TREES[p.tree]?.log === res);
  if (depth > 4) return false;
  const r = recipeFor(s, res);
  return !!r && Object.keys(r.input).every((i) => producible(s, i, depth + 1));
}

/** Logs one product takes, all the way down (a rough cost, to rank products by value per log). */
function logsPer(s: GameState, res: string, depth = 0): number {
  if (/Log$/.test(res)) return 1;
  const r = recipeFor(s, res);
  if (!r || depth > 4) return Infinity;
  const out = r.output[res];
  return Object.entries(r.input).reduce((a, [i, n]) => a + n * logsPer(s, i, depth + 1), 0) / out;
}

/** Best furniture to make now: highest price per log among producible products. */
function bestProduct(s: GameState): string | null {
  let best: string | null = null;
  let score = 0;
  for (const r of RECIPES) {
    if (r.station !== 'bench' || isRecipeLocked(s, r)) continue;
    const res = Object.keys(r.output)[0];
    if (!isProduct(res) || !producible(s, res) || !layoutFor(s, res)) continue;
    // Like a player, follows today's market.
    const v = (basePrice(res) * marketMult(s, res)) / Math.max(0.5, logsPer(s, res));
    if (v > score) [best, score] = [res, v];
  }
  return best;
}

/** Recipes (with how many of each output one product needs) in the chain below a product. */
function chain(s: GameState, res: string, mult = 1, into: Map<string, number> = new Map(), depth = 0) {
  const r = recipeFor(s, res);
  if (!r || depth > 4) return into;
  into.set(r.id, (into.get(r.id) ?? 0) + mult / r.output[res]);
  for (const [i, n] of Object.entries(r.input)) if (!/Log$/.test(i)) chain(s, i, (mult * n) / r.output[res], into, depth + 1);
  return into;
}

/**
 * Point every station at the chains of the focus products (missing order items first, then the best
 * product). A station takes the recipe of its type with the lowest score: a focus product whose inputs
 * are in (orders first), else the input shortest in stock relative to what the focus needs.
 */
function assignStations(s: GameState, focus: { res: string; weight: number }[]) {
  const need = new Map<string, number>();
  for (const f of focus) for (const [id, n] of chain(s, f.res)) need.set(id, (need.get(id) ?? 0) + n * f.weight);
  const finals = new Map(focus.map((f, i) => [f.res, i]));
  for (const type of ['bench', 'saw']) {
    const stations = s.stations.filter((st) => st.type === type);
    const options = [...need.keys()].map((id) => RECIPE_BY_ID[id]).filter((r) => r.station === type);
    if (!options.length) continue;
    const taken = new Map<string, number>();
    for (const st of stations) {
      if (st.job) {
        taken.set(st.job.recipe, (taken.get(st.job.recipe) ?? 0) + 1);
        continue;
      }
      const score = (r: RecipeDef) => {
        const out = Object.keys(r.output)[0];
        if (finals.has(out)) return hasInputs(s, r) && !taken.get(r.id) ? -100 + finals.get(out)! : Infinity;
        return (stockOf(s, out) + (taken.get(r.id) ?? 0) * r.output[out]) / (need.get(r.id)! * r.output[out]);
      };
      const pick = [...options].sort((a, b) => score(a) - score(b))[0];
      if (currentRecipe(s, st)?.id !== pick.id) setRecipe(s, st.id, pick.id);
      taken.set(pick.id, (taken.get(pick.id) ?? 0) + 1);
    }
  }
}

/**
 * A fixed layout for a product (what a player sets before leaving): one station per recipe of its
 * chain, spare stations on the recipes with the most work per product. Null when it doesn't fit.
 */
function layoutFor(s: GameState, product: string): Map<string, string> | null {
  const need = chain(s, product);
  const out = new Map<string, string>();
  for (const type of ['bench', 'saw']) {
    const stations = s.stations.filter((st) => st.type === type);
    const recipes = [...need.keys()].filter((id) => RECIPE_BY_ID[id].station === type);
    if (recipes.length > stations.length) return null;
    const count = new Map(recipes.map((id) => [id, 1]));
    for (let i = recipes.length; i < stations.length && recipes.length; i++) {
      const load = (id: string) => (need.get(id)! * RECIPE_BY_ID[id].time) / count.get(id)!;
      const top = [...recipes].sort((a, b) => load(b) - load(a))[0];
      count.set(top, count.get(top)! + 1);
    }
    let k = 0;
    for (const [id, n] of count) for (let i = 0; i < n; i++) out.set(stations[k++].id, id);
    // Saws with no recipe in the chain keep cutting boards.
    for (; k < stations.length; k++) out.set(stations[k].id, type === 'saw' ? 'board' : product);
  }
  return out;
}

function setOfflineLayout(s: GameState) {
  const p = bigFocus(s) ?? bestProduct(s);
  const lay = p ? layoutFor(s, p) : null;
  if (!lay) return;
  for (const [id, r] of lay) setRecipe(s, id, r);
}

// --- Buying -----------------------------------------------------------------------------------

function milestoneOptions(s: GameState) {
  return MILESTONES.map((id) => UPGRADE_BY_ID[id]).filter((u) => {
    if (!isVisible(s, u) || isMaxed(s, u)) return false;
    if (u.id === 'addBed') return !hasFreeBed(s) && !isMaxed(s, UPGRADE_BY_ID.hireWorker);
    return hasRoom(s, u);
  });
}

const milestoneName = (id: string, s: GameState) => {
  const n = (s.upgrades[id] ?? 0) + 1;
  return { hireWorker: `worker #${n}`, addBed: `bed #${s.house.beds + 1}`, addPlot: `plot #${s.plots.length + 1} (purchase ${n})`, addSaw: `saw #${n}`, addWorkshopStation: `bench #${s.stations.filter((x) => x.building === 'workshop').length + 1}` }[id] ?? id;
};

function buy(s: GameState) {
  for (let guard = 0; guard < 50; guard++) {
    const ms = milestoneOptions(s);
    for (const u of ms) {
      const key = `${u.id}:${s.upgrades[u.id] ?? 0}`;
      if (!affordAt[key] && s.coins >= getCost(s, u)) affordAt[key] = { t: clock, active };
    }
    const ready = ms.filter((u) => canBuy(s, u)).sort((a, b) => getCost(s, a) - getCost(s, b))[0];
    if (ready) {
      const name = milestoneName(ready.id, s);
      const cost = getCost(s, ready);
      buyUpgrade(s, ready.id);
      spentSince = 0;
      log(`bought ${name}`, cost);
      continue;
    }
    const target = Math.min(...ms.map((u) => getCost(s, u)), Infinity);
    const goal = Number.isFinite(target) ? target : s.coins * 4;
    const budget = Math.min(s.coins, goal * UPGRADE_SHARE, goal * UPGRADE_TOTAL - spentSince);
    // Recipe unlocks of better products, other upgrades, per-station levels: cheapest first.
    const opts: { cost: number; go: () => void; name: string }[] = [];
    for (const id of INCREMENTAL) {
      const u = UPGRADE_BY_ID[id];
      if (!u || !canBuy(s, u)) continue;
      if (u.effect.type === 'giantDamage' || u.effect.type === 'giantSpeed' || u.effect.type === 'giantCrit' || u.effect.type === 'giantCrew') {
        if (!giantPlayable(s) || (s.roles.giant ?? 0) === 0) continue;
      }
      opts.push({ cost: getCost(s, u), go: () => buyUpgrade(s, id), name: u.name });
    }
    for (const st of s.stations) if (!stationMaxed(st) && s.coins >= stationUpgradeCost(st)) opts.push({ cost: stationUpgradeCost(st), go: () => buyStationUpgrade(s, st.id), name: `${st.type} level` });
    const pick = opts.filter((o) => o.cost <= budget).sort((a, b) => a.cost - b.cost)[0];
    if (!pick) return;
    pick.go();
    spentSince += pick.cost;
    if (pick.name.startsWith('Unlock') || UPGRADES.find((u) => u.name === pick.name)?.effect.type === 'unlockRecipe') log(`unlocked ${pick.name}`, pick.cost);
  }
}

// --- Live play ------------------------------------------------------------------------------

function sellFullShelves(s: GameState) {
  for (const g of RESOURCE_GROUPS) {
    if (kindStock(s, g.kind) < kindCap(s, g.kind) * 0.9) continue;
    for (const r of RESOURCES) {
      const k = r.kind === g.kind ? Math.floor((s.stock[r.id] ?? 0) / 2) : 0;
      if (k <= 0) continue;
      addStock(s, r.id, -k);
      sell(s, basePrice(r.id) * (r.kind === 'product' ? 1 : BALANCE.truck.bulkRate), k, r.id);
    }
  }
}

/** New day: market prices, Big Order. */
const newDay = (s: GameState) => {
  updateCollection(s);
  for (const p of PAGES) claimPage(s, p.id);
  if (NO_DAILY) return;
  refreshDaily(s, T0 + clock * 1000);
  if (process.argv.includes('--no-big')) delete s.city.big;
};

/** Big Orders and in-demand sales, for the report. */
const big = { posted: 0, completed: 0, expired: 0, coins: 0, hours: 0, diamonds: 0, gear: 0, xp: 0, missed: [] as string[], demand: {} as Record<string, number> };
onGameEvent((name, d) => {
  if (name === 'market_demand_sold') big.demand[String(d.product)] = (big.demand[String(d.product)] ?? 0) + Number(d.qty);
  if (name === 'big_order_posted') {
    big.posted++;
    const o = s.city.big!;
    log(`Big Order ${o.template}: ${o.items.map((i) => `${i.qty} ${i.res} (${(focusRate(s, i.res) * H).toFixed(1)}/h)`).join(' + ')}, ${o.window / H}h, ${formatNum(o.reward)}`);
  }
  if (name === 'big_order_completed') {
    big.completed++;
    big.coins += Number(d.reward);
    big.hours += Number(d.hoursTaken);
    big.diamonds += Number(d.diamonds);
    big.xp += Number(d.xp);
    if (d.gear) big.gear++;
    log(`Big Order ${d.template} filled in ${d.hoursTaken}h for +${formatNum(Number(d.reward))}`);
  }
  if (name === 'big_order_expired') {
    big.expired++;
    big.missed.push(`${d.template} ${d.progress}%`);
    log(`Big Order ${d.template} expired at ${d.progress}%`);
  }
});

/** The Big Order's next unfinished item (most of it missing first). */
function bigFocus(s: GameState): string | null {
  const o = s.city.big;
  const open = (o?.items ?? []).filter((i) => i.got < i.qty && producible(s, i.res) && layoutFor(s, i.res));
  return open.sort((a, b) => a.got / a.qty - b.got / b.qty)[0]?.res ?? null;
}

let crewWanted = 0;
function manage(s: GameState) {
  newDay(s);
  deliverBig(s);
  for (const o of [...s.city.orders]) if (canDeliver(s, o)) deliverOrder(s, o.id);
  // Orders first (they pay 1.5-3x and bring reputation), then the best product.
  const focus: { res: string; weight: number }[] = [];
  for (const r of Object.keys(s.reserve)) delete s.reserve[r];
  for (const o of [...s.city.orders].sort((a, b) => (a.deadline ? a.left : 1e9) - (b.deadline ? b.left : 1e9))) {
    for (const it of o.items) {
      const short = it.qty - stockOf(s, it.res);
      // Held back from the truck only while the order is short (it's delivered as soon as it can be).
      if (short > 0) s.reserve[it.res] = true;
      if (short > 0 && producible(s, it.res)) focus.push({ res: it.res, weight: 3 });
    }
  }
  const b = bigFocus(s);
  if (b) focus.push({ res: b, weight: 2 });
  const p = bestProduct(s);
  if (p) {
    focus.push({ res: p, weight: 1 });
    s.autoSell[p] = true;
  }
  if (focus.length) assignStations(s, focus);
  // Like a player: every piece of furniture and the spare logs and boards go on the truck.
  for (const r of RESOURCES) if (r.kind === 'product' || r.id === 'pineLog' || r.id === 'board') s.autoSell[r.id] = true;
  // Giant crew: one per three workers once the giant can be chopped, up to the crew slots.
  crewWanted = giantPlayable(s) ? Math.min(crewSlots(s), Math.floor(s.workers.length / 3)) : 0;
  while ((s.roles.giant ?? 0) < crewWanted && changeRole(s, 'giant', 1));
  while ((s.roles.giant ?? 0) > crewWanted && changeRole(s, 'giant', -1));
  buy(s);
}

const earnedLog: number[] = [];
let lastLevel = 1;
let lastGiant = 0;
/** Expeditions: half the crew goes out at the end of every session (--no-trips: never). */
const TRIPS: BotOptions | null = process.argv.includes('--no-trips') ? null : { crewShare: 0.5, spendsDiamonds: true, coinShare: 0.25 };
const trips: TripLog[] = [];
function expeditions(s: GameState) {
  if (watchMap(s)) log('unlocked the Map');
  if (!TRIPS) return;
  trips.push(...openTrips(s, clock));
  sendGuided(s);
  for (const u of buyExpeditionUpgrades(s, TRIPS)) log(`bought ${u.id} (${u.currency})`, u.cost);
}

function watch(s: GameState) {
  expeditions(s);
  if (s.city.level > lastLevel) {
    lastLevel = s.city.level;
    log(`Village level ${s.city.level}`);
  }
  if (s.giant.felled.length > lastGiant) {
    lastGiant = s.giant.felled.length;
    log(`felled ${s.giant.felled[lastGiant - 1]}`);
  }
}

function playSession(s: GameState, minutes: number) {
  const steps = Math.round((minutes * 60) / DT);
  for (let i = 0; i < steps; i++) {
    stepWorld(s, DT);
    clock += DT;
    active += DT;
    if (i % Math.round(1 / DT) !== 0) continue;
    const sec = Math.round(active);
    earnedLog.push(s.stats.earned);
    // One tap a second: a grown tree, else the Giant.
    const grown = s.plots.find((p) => p.stage === 2 && p.logs === 0);
    if (grown) tapPlot(s, grown.id, Math.random);
    else if (giantPlayable(s)) tapGiant(s, Math.random);
    if (sec % 5 === 0) manage(s);
    if (sec % 60 === 0) sellFullShelves(s);
    const perSec = () => {
      const w = Math.min(300, earnedLog.length - 1);
      return w > 0 ? (earnedLog[earnedLog.length - 1] - earnedLog[earnedLog.length - 1 - w]) / w : 0;
    };
    const B = BALANCE.birds;
    if (sec % Math.round((B.minInterval + B.maxInterval) / 2) === 0) {
      const pouch = Math.max(B.minCoins, Math.round(perSec() * B.rewardSeconds));
      s.coins += pouch;
      s.stats.earned += pouch;
    }
    // A Bonus Bush every ~15 min of play: frenzySeconds x 6 taps, each tapShare of a minute's income.
    if (sec % 900 === 0) {
      const taps = BALANCE.bush.frenzySeconds * 6;
      const coins = Math.round(taps * Math.max(BALANCE.bush.minTapCoins, perSec() * 60 * BALANCE.bush.tapShare));
      s.coins += coins;
      s.stats.earned += coins;
    }
    watch(s);
  }
}

// --- Run -------------------------------------------------------------------------------------

const s = createInitialState(T0);
const tut = s.meta.tutorial as unknown as Record<string, unknown>;
tut.done = true;
tut.skipped = true;
(s.tutorial as Record<string, unknown>).step = 'done';
(s.tutorial as Record<string, unknown>).goal = 'done';

const daily: { day: number; earned: number; offline: number; coins: number; workers: number; plots: number; level: number }[] = [];
let earnedDayStart = 0;
let offlineEarned = 0;
let soldPrev: Record<string, number> = {};
let offlineDayStart = 0;
let lastEnd = 0;
for (let day = 0; day < DAYS; day++) {
  SESSIONS.forEach(([hour, minutes], i) => {
    const start = day * 86400 + hour * H;
    if (lastEnd > 0) {
      const away = start - clock;
      const r = applyOfflineProgress(s, away, T0 + start * 1000);
      offlineEarned += r?.coins ?? 0;
      if (process.argv.includes('--verbose-offline') && r) console.log(`  offline ${fmtDur(r.seconds)}: +${formatNum(r.coins)} (truck ${formatNum(r.truck.coins)}, night ${formatNum(r.overflow.coins)}, bonus ${formatNum(r.bonus?.coins ?? 0)}) sold ${JSON.stringify(Object.fromEntries(Object.entries(r.truck.items).map(([k, v]) => [k, Math.round(v as number)])))}`);
      clock = start;
      manage(s);
      watch(s);
    } else clock = start;
    playSession(s, day === 0 && i === 0 ? FIRST_SESSION : minutes);
    for (const r of Object.keys(s.reserve)) delete s.reserve[r];
    setOfflineLayout(s);
    if (TRIPS) sendBeforeLeaving(s, ((SESSIONS[i + 1]?.[0] ?? 24 + SESSIONS[0][0]) - hour) * H - (day === 0 && i === 0 ? FIRST_SESSION : minutes) * 60, TRIPS);
    lastEnd = clock;
  });
  // Close the day at midnight (offline until then counts toward the next session's gap).
  daily.push({ day: day + 1, earned: s.stats.earned - earnedDayStart, offline: offlineEarned - offlineDayStart, coins: s.coins, workers: crewTotal(s), plots: s.plots.length, level: s.city.level });
  earnedDayStart = s.stats.earned;
  if (process.argv.includes('--orders')) console.log(`day ${day + 1} orders: delivered ${s.city.delivered}, board ${s.city.orders.map((o) => `${o.template}[${o.items.map((i) => `${i.res} ${Math.floor(stockOf(s, i.res))}/${i.qty}`).join(', ')}] ${Math.round(o.left)}s`).join(' | ')}`);
  if (process.argv.includes('--sold')) {
    const sold = Object.entries(s.meta.counters).filter(([k]) => k.startsWith('sold:')).map(([k, v]) => `${k.slice(5)} ${Math.round(v - (soldPrev[k] ?? 0))}`).filter((x) => !x.endsWith(' 0'));
    console.log(`day ${day + 1} sold: ${sold.join(', ')}  | upgrades ${JSON.stringify(Object.fromEntries(Object.entries(s.upgrades).filter(([, v]) => v > 0)))}`);
    soldPrev = Object.fromEntries(Object.entries(s.meta.counters).filter(([k]) => k.startsWith('sold:')));
  }
  offlineDayStart = offlineEarned;
}

// --- Report ------------------------------------------------------------------------------------

const firstBuy = (prefix: string) => events.filter((e) => e.what.startsWith(`bought ${prefix}`));
const row = (e: (typeof events)[number]) => `${e.what.replace('bought ', '').padEnd(24)} ${formatNum(e.cost ?? 0).padStart(6)}   ${whenAt(e.t).padEnd(13)} played ${fmtDur(e.active)}`;
function whenAt(t: number) {
  const c = clock;
  clock = t;
  const w = when();
  clock = c;
  return w;
}

if (JSON_OUT) {
  console.log(JSON.stringify({ events, daily }, null, 1));
} else {
  console.log(`\n== Progression (${DAYS} days; sessions ${SESSIONS.map(([h, m]) => `${h}h/${m}m`).join(', ')}, first ${FIRST_SESSION}m) ==`);
  console.log('\nWorkers');
  firstBuy('worker').forEach((e) => console.log('  ' + row(e)));
  console.log('Beds');
  firstBuy('bed').forEach((e) => console.log('  ' + row(e)));
  console.log('Plots');
  firstBuy('plot').forEach((e) => console.log('  ' + row(e)));
  console.log('Stations');
  [...firstBuy('saw'), ...firstBuy('bench')].sort((a, b) => a.t - b.t).forEach((e) => console.log('  ' + row(e)));
  console.log('Village / Giants / recipes');
  events.filter((e) => /^(Village|felled|unlocked)/.test(e.what)).forEach((e) => console.log(`  ${e.what.padEnd(31)} ${whenAt(e.t).padEnd(13)} played ${fmtDur(e.active)}`));
  console.log('\nPer day: earned, coins at midnight, workers, plots, Village level');
  for (const d of daily) console.log(`  day ${d.day}: earned ${formatNum(d.earned).padStart(6)} (offline ${formatNum(d.offline).padStart(6)})  bank ${formatNum(d.coins).padStart(6)}  workers ${d.workers}  plots ${d.plots}  village ${d.level}`);
  console.log(`  orders delivered ${s.city.delivered}`);
  console.log(`  Collection Book: ${PAGES.map((p) => `${p.id} ${foundCount(s, p)}/${needed(p).length}`).join(', ')}`);
  if (!NO_DAILY) {
    console.log(`  Big Orders: posted ${big.posted}, filled ${big.completed} (avg ${(big.hours / Math.max(1, big.completed)).toFixed(1)}h), expired ${big.expired}${big.missed.length ? ` (${big.missed.join(', ')})` : ''}${s.city.big ? `, open at ${Math.round(bigProgress(s.city.big) * 100)}%` : ''}; paid ${formatNum(big.coins)} coins, ${big.xp} rep, ${big.diamonds} diamonds, ${big.gear} rare items`);
    console.log(`  sold in demand: ${Object.entries(big.demand).map(([k, v]) => `${k} ${v}`).join(', ') || '-'}`);
  }
  console.log('\nExpeditions per day: trips, coins + logs, diamonds, outfits, finds');
  for (let d = 0; d < DAYS; d++) {
    const ts = trips.filter((t) => Math.floor(t.t / 86400) === d);
    const of = (f: (t: TripLog) => number) => ts.reduce((a, t) => a + f(t), 0);
    console.log(`  day ${d + 1}: ${ts.length} trips (${ts.map((t) => `${t.dest}x${t.workers}`).join(' ')})  ${formatNum(of((t) => t.coins))} + ${formatNum(of((t) => t.logValue))}  ${of((t) => t.diamonds)} diamonds  ${of((t) => t.gear.length)} outfits  ${of((t) => t.items)} finds  Exp. Lv ${ts.at(-1)?.level ?? '-'}`);
  }
  console.log(`  best product now: ${bestProduct(s)}; stations ${s.stations.map((x) => `${x.type}:${x.recipe ?? '-'}`).join(' ')}; giant ${currentGiant(s).id} ${Math.round(s.giant.hp)} hp left`);
}
