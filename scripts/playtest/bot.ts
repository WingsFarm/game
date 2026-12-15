/**
 * One automated playthrough (npm run playtest runs many of these in parallel, see playtest.ts).
 *
 * A bot persona plays a FRESH save with the game's own core (GameState + systems, no Phaser): the
 * first-time tutorial step by step, then sessions of live play (stepWorld at a fixed step) with the
 * real offline-progress function (applyOfflineProgress) for the gaps between them. Birds and Bonus
 * Bushes use the real reward rolls (core/birds.ts, core/bush.ts) on the same timers the views use.
 *
 * Determinism: Math.random is a seeded generator and Date.now follows the simulated clock, so a
 * (persona, run) pair always plays the same game.
 *
 * Everything measured goes into one RunResult (JSON), aggregated by playtest.ts.
 */
import { createInitialState, stationsIn, changeRole } from '../../src/core/GameState';
import { stepWorld } from '../../src/core/Simulation';
import { applyOfflineProgress, chainIncomePerSecond } from '../../src/core/offline';
import { tapPlot, tapStation } from '../../src/core/actions';
import { buyStationUpgrade, buyUpgrade, canBuy, getCost, hasRoom, isMaxed, isVisible, stationMaxed, stationUpgradeCost } from '../../src/core/systems/upgradeSystem';
import { currentRecipe, setRecipe, stationStatus } from '../../src/core/systems/stationSystem';
import { sell, sellNow } from '../../src/core/systems/truckSystem';
import { sendCart } from '../../src/core/systems/cartSystem';
import { basePrice } from '../../src/core/prices';
import { addStock, kindCap, kindStock, stockOf } from '../../src/core/storage';
import { canDeliver, canProduce, cityOpened, deliverOrder, orderPayout } from '../../src/core/city';
import { crewDps, currentGiant, giantPlayable, tapGiant } from '../../src/core/giant';
import { crewSlots } from '../../src/core/stats';
import { isRecipeLocked, isResourceUnlocked } from '../../src/core/unlocks';
import { hasFreeBed } from '../../src/core/gear';
import { ackTutorialStep, currentTutorialStep, tutorialActive, updateTutorial } from '../../src/core/tutorial';
import { collectBirdReward, EarningsSampler, nextBirdDelay, rollBirdKind, rollBirdReward } from '../../src/core/birds';
import { bushOf, frenzyTap, startFrenzy, updateBush } from '../../src/core/bush';
import { buyGlobalUpgrade, globalUpgradeCost, modMult } from '../../src/core/modifiers';
import { claimChest, claimMilestone, claimTask, milestoneReady, refreshMissions, taskReady, tasksOf } from '../../src/core/missions';
import { claimDaily, dateKey } from '../../src/core/meta';
import { bottlenecks } from '../../src/core/advice';
import { taskInfo } from '../../src/core/systems/taskSystem';
import { isNight } from '../../src/core/systems/daySystem';
import { onGameEvent } from '../../src/core/events';
import { SaveManager } from '../../src/platform/SaveManager';
import { StorageAdapter } from '../../src/platform/StorageAdapter';
import { RECIPES, RECIPE_BY_ID, RecipeDef } from '../../src/config/recipes';
import { RESOURCE_BY_ID, RESOURCE_GROUPS, RESOURCES } from '../../src/config/resources';
import { UPGRADE_BY_ID, UPGRADES, UpgradeDef } from '../../src/config/upgrades';
import { BALANCE } from '../../src/config/balance';
import { TREES, GROWN } from '../../src/config/trees';
import { GIANTS } from '../../src/config/giantTrees';
import { GLOBAL_UPGRADES } from '../../src/config/globalUpgrades';
import { MILESTONES } from '../../src/config/missions';
import { GameState } from '../../src/core/types';
import { crewTotal } from '../../src/core/crew';
import { expMeta } from '../../src/core/expeditions';
import { EventLog, playEvent, RunLog, spendStars, startEventFor, tryPrestige } from '../sim/prestigeBot';
import { BotOptions, buyExpeditionUpgrades, openTrips, sendBeforeLeaving, sendGuided, TripLog, watchMap } from '../sim/expeditionBot';


// --- Personas --------------------------------------------------------------------------------

export type PersonaId = 'active' | 'casual' | 'idle' | 'diamond';

export interface Persona {
  id: PersonaId;
  name: string;
  /** [start hour, minutes] per day. */
  sessions: [number, number][];
  /** Taps per second on trees / the Giant while playing. */
  tapRate: number;
  /** Share of birds / bushes caught. */
  catchRate: number;
  buy: 'roi' | 'cheapest';
  /** Re-points stations at orders and the best product, sets the offline layout, staffs the Giant crew. */
  manages: boolean;
  /** Sells by hand when a shelf is nearly full. */
  sellsByHand: boolean;
  spendsDiamonds: boolean;
}

export const PERSONAS: Record<PersonaId, Persona> = {
  active: { id: 'active', name: 'Active optimizer', sessions: [[8, 15], [12.5, 15], [18, 15], [21.5, 15]], tapRate: 1, catchRate: 0.9, buy: 'roi', manages: true, sellsByHand: true, spendsDiamonds: false },
  casual: { id: 'casual', name: 'Casual', sessions: [[9, 5], [20, 5]], tapRate: 0.5, catchRate: 0.5, buy: 'cheapest', manages: false, sellsByHand: false, spendsDiamonds: false },
  idle: { id: 'idle', name: 'Idle-only', sessions: [[19, 2]], tapRate: 0.3, catchRate: 0.5, buy: 'cheapest', manages: false, sellsByHand: false, spendsDiamonds: false },
  diamond: { id: 'diamond', name: 'Diamond spender', sessions: [[8, 15], [12.5, 15], [18, 15], [21.5, 15]], tapRate: 1, catchRate: 0.9, buy: 'roi', manages: true, sellsByHand: true, spendsDiamonds: true },
};

// --- Result shape ----------------------------------------------------------------------------

export interface Stamp {
  /** Wall seconds since the save was created. */
  t: number;
  /** Seconds of active play so far. */
  a: number;
}

export interface RunResult {
  persona: PersonaId;
  run: number;
  seed: number;
  days: number;
  ms: number;
  milestones: Record<string, Stamp>;
  /** Per giant: wall / active seconds from the previous one falling (or the start) to this one falling. */
  giants: { id: string; wall: number; active: number; t: number }[];
  events: { t: number; a: number; kind: string; what: string; cost?: number }[];
  purchases: Record<string, number>;
  /** When each upgrade first became affordable (not bought): for "always ignored" analysis. */
  affordable: Record<string, number>;
  stalls: { from: Stamp; to: Stamp; gap: number; scope: 'hour1' | 'later'; affordableMeaningful: boolean }[];
  runaways: { at: Stamp; events: string[] }[];
  softlocks: { at: Stamp; what: string }[];
  stuckStations: { station: string; status: string; activeSeconds: number; at: Stamp }[];
  /** One sample per wall hour: coins, earned, diamonds, workers, plots, level, income per minute. */
  hourly: { t: number; a: number; coins: number; earned: number; diamonds: number; diamondsEarned: number; diamondsSpent: number; workers: number; plots: number; level: number; nextMilestoneCost: number; chainPerMin: number }[];
  /** Active-play samples per minute (aggregated): bottleneck ids, station status seconds, worker idle seconds. */
  bottleneckByHour: Record<string, Record<string, number>>;
  stationStatus: Record<string, Record<string, number>>;
  workerSeconds: { awake: number; idle: number };
  coins: { sources: Record<string, number>; sinks: Record<string, number>; residual: number };
  diamonds: { sources: Record<string, number>; sinks: Record<string, number> };
  orders: { offered: number; delivered: number; expired: number; declined: number; lockedItems: { t: number; res: string }[]; deliveredBeforeDeadline: number };
  offline: { coins: number; seconds: number; reports: number };
  activeCoins: number;
  /** Every trip opened, and the Expedition Level at the end. */
  expeditions: { trips: TripLog[]; level: number; items: number };
  daily: { day: number; earned: number; offline: number; diamondsEarned: number; diamondsSpent: number; workers: number; plots: number; level: number; giants: number }[];
  badNumbers: { at: Stamp; path: string; value: string }[];
  saveDiffs: { at: Stamp; paths: string[] }[];
  /** End-of-run probe: income change from one more level of each coin upgrade (same state, coins given). */
  upgradeEffect: Record<string, { incomePct: number; giantDpsPct: number; cost: number }>;
  final: { coins: number; earned: number; diamonds: number; workers: number; plots: number; level: number; giantIndex: number; product: string | null; stations: string[] };
  tutorial: { done: boolean; seconds: number; activeSeconds: number };
  errors: string[];
  /** --prestige: every town of this save (the last one unfinished). */
  towns: RunLog[];
  /** --event: how far the event went. */
  event: EventLog | null;
}

// --- Helpers ---------------------------------------------------------------------------------

/** Small fast seeded generator (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class MemStorage implements StorageAdapter {
  data = new Map<string, string>();
  async load(k: string) {
    return this.data.get(k) ?? null;
  }
  async save(k: string, v: string) {
    this.data.set(k, v);
  }
  async remove(k: string) {
    this.data.delete(k);
  }
}

const MILESTONE_UPGRADES = ['hireWorker', 'addBed', 'addPlot', 'addSaw', 'addWorkshopStation'];
const isMeaningful = (u: UpgradeDef) =>
  MILESTONE_UPGRADES.includes(u.id) || u.effect.type === 'unlockRecipe' || u.effect.type === 'unlockTree' || u.id === 'specialization';

const T0 = new Date(2026, 11, 14, 0, 0, 0).getTime();

// --- The bot ---------------------------------------------------------------------------------

/** playtest --no-trips: nobody goes on expeditions (the baseline to compare their value with). */
const NO_TRIPS = process.env.PLAYTEST_NO_TRIPS === '1';
/** playtest --prestige plain|x2: the bots move to a new town as soon as they can (x2: with the ad). */
const PRESTIGE = process.env.PLAYTEST_PRESTIGE ?? '';
/** playtest --event <id>: that event starts on the second morning. */
const EVENT = process.env.PLAYTEST_EVENT ?? '';

export async function playRun(personaId: PersonaId, run: number, days: number, dt = 0.25): Promise<RunResult> {
  const P = PERSONAS[personaId];
  const seed = (run + 1) * 7919 + personaId.length * 104729;
  const rand = rng(seed);
  const realRandom = Math.random;
  const realNow = Date.now;
  let clock = 0; // wall seconds since T0
  let active = 0; // seconds of live play
  Math.random = rand;
  Date.now = () => T0 + Math.round(clock * 1000);
  const started = realNow();
  const stamp = (): Stamp => ({ t: Math.round(clock), a: Math.round(active) });

  const R: RunResult = {
    persona: personaId, run, seed, days, ms: 0, milestones: {}, giants: [], events: [], purchases: {}, affordable: {}, stalls: [], runaways: [], softlocks: [], stuckStations: [],
    hourly: [], bottleneckByHour: {}, stationStatus: {}, workerSeconds: { awake: 0, idle: 0 },
    coins: { sources: {}, sinks: {}, residual: 0 }, diamonds: { sources: {}, sinks: {} },
    orders: { offered: 0, delivered: 0, expired: 0, declined: 0, lockedItems: [], deliveredBeforeDeadline: 0 },
    offline: { coins: 0, seconds: 0, reports: 0 }, activeCoins: 0, expeditions: { trips: [], level: 1, items: 0 }, daily: [], badNumbers: [], saveDiffs: [], upgradeEffect: {},
    final: { coins: 0, earned: 0, diamonds: 0, workers: 0, plots: 0, level: 0, giantIndex: 0, product: null, stations: [] },
    tutorial: { done: false, seconds: 0, activeSeconds: 0 }, errors: [], towns: [], event: null,
  };
  const add = (bag: Record<string, number>, k: string, n: number) => {
    if (n) bag[k] = (bag[k] ?? 0) + n;
  };

  const s: GameState = createInitialState(T0);
  const saves = new SaveManager(new MemStorage());

  // Events from the core (orders, levels, giants, diamonds).
  const offerChecks: number[] = [];
  const unsub = onGameEvent((name, d) => {
    switch (name) {
      case 'diamonds_earned':
        add(R.diamonds.sources, String(d.source), Number(d.amount));
        break;
      case 'diamonds_spent':
        add(R.diamonds.sinks, `${d.sink}:${d.item}`, Number(d.amount));
        break;
      case 'order_offered':
        R.orders.offered++;
        offerChecks.push(Math.round(clock));
        break;
      case 'order_delivered':
        R.orders.delivered++;
        break;
      case 'order_expired':
        R.orders.expired++;
        break;
      case 'order_declined':
        R.orders.declined++;
        break;
      case 'map_unlocked':
        mark('mapUnlock');
        log('map', `Map unlocked (${d.via})`);
        break;
      case 'expedition_level_up':
        mark(`expLevel${d.level}`);
        break;
      case 'city_level_up':
        log('village', `Village level ${d.level}`);
        break;
      case 'giant_felled':
        log('giant', `felled ${d.id}`);
        break;
      case 'tutorial_gift':
        add(R.coins.sources, 'tutorialGift', Number(d.coins));
        break;
    }
  });
  function log(kind: string, what: string, cost?: number) {
    R.events.push({ t: Math.round(clock), a: Math.round(active), kind, what, ...(cost !== undefined ? { cost: Math.round(cost) } : {}) });
  }
  const mark = (id: string) => {
    if (!R.milestones[id]) R.milestones[id] = stamp();
  };

  // --- Milestones ------------------------------------------------------------------------------
  let giantsSeen = 0;
  let giantFrom = { t: 0, a: 0 };
  function checkMilestones() {
    if (s.stats.earned > 0) mark('firstCoin');
    for (let n = 1; n <= 8; n++) if (crewTotal(s) >= n) mark(`worker${n}`);
    for (let n = 2; n <= 8; n++) if (s.plots.length >= n) mark(`plot${n}`);
    if (stationsIn(s, 'sawmill').length >= 1) mark('sawmill');
    for (let n = 1; n <= 6; n++) if (stationsIn(s, 'workshop').length >= n) mark(`bench${n}`);
    for (const r of ['board', 'stool', 'chair', 'table', 'rockingChair']) if ((s.meta.counters[`made:${r}`] ?? 0) > 0) mark(`first_${r}`);
    for (let n = 2; n <= 8; n++) if (s.city.level >= n) mark(`village${n}`);
    if (Object.values(s.meta.global).some((v) => v > 0)) mark('firstShopPurchase');
    if (s.meta.tutorial.done) mark('tutorialDone');
    while (s.giant.felled.length > giantsSeen) {
      const id = s.giant.felled[giantsSeen++];
      mark(`giant_${id}`);
      R.giants.push({ id, wall: Math.round(clock - giantFrom.t), active: Math.round(active - giantFrom.a), t: Math.round(clock) });
      giantFrom = { t: clock, a: active };
      const town = R.towns.at(-1);
      if (town) town.giants[id] = { wall: Math.round(clock - town.at), active: Math.round(active - town.atActive) };
    }
  }

  // --- Prestige -----------------------------------------------------------------------------------
  const newTown = (): RunLog => ({ run: R.towns.length + 1, at: Math.round(clock), atActive: Math.round(active), giants: {}, done: false, wall: 0, active: 0, earned: 0, stars: 0 });
  R.towns.push(newTown());
  /** Move when possible; true if the run started over. */
  function prestige(): boolean {
    if (!PRESTIGE) return false;
    const earned = Math.round(s.stats.earned);
    const bank = s.coins;
    const stars = tryPrestige(s, PRESTIGE === 'x2', Date.now());
    if (!stars) return false;
    Object.assign(R.towns.at(-1)!, { done: true, wall: Math.round(clock - R.towns.at(-1)!.at), active: Math.round(active - R.towns.at(-1)!.atActive), earned, stars });
    add(R.coins.sinks, 'prestige', bank);
    log('prestige', `moved for ${stars} stars: ${spendStars(s).join(' ')}`);
    R.towns.push(newTown());
    giantsSeen = 0;
    giantFrom = { t: clock, a: active };
    layoutKey = '';
    ordersChecked = 0;
    dayStart.earned -= earned;
    return true;
  }

  // --- Production choices (like a player who reads the recipe list) -------------------------------
  const hasInputs = (r: RecipeDef) => Object.entries(r.input).every(([res, n]) => stockOf(s, res) >= n);
  const isProduct = (res: string) => RESOURCE_BY_ID[res]?.kind === 'product';
  const recipeFor = (res: string) => RECIPES.find((r) => res in r.output && !isRecipeLocked(s, r)) ?? null;
  function producible(res: string, depth = 0): boolean {
    if (/Log$/.test(res)) return s.plots.some((p) => TREES[p.tree]?.log === res);
    if (depth > 4) return false;
    const r = recipeFor(res);
    return !!r && Object.keys(r.input).every((i) => producible(i, depth + 1));
  }
  function logsPer(res: string, depth = 0): number {
    if (/Log$/.test(res)) return 1;
    const r = recipeFor(res);
    if (!r || depth > 4) return Infinity;
    return Object.entries(r.input).reduce((a, [i, n]) => a + n * logsPer(i, depth + 1), 0) / r.output[res];
  }
  function chain(res: string, mult = 1, into: Map<string, number> = new Map(), depth = 0) {
    const r = recipeFor(res);
    if (!r || depth > 4) return into;
    into.set(r.id, (into.get(r.id) ?? 0) + mult / r.output[res]);
    for (const [i, n] of Object.entries(r.input)) if (!/Log$/.test(i)) chain(i, (mult * n) / r.output[res], into, depth + 1);
    return into;
  }
  function layoutFor(product: string): Map<string, string> | null {
    const need = chain(product);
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
      for (; k < stations.length; k++) out.set(stations[k].id, type === 'saw' ? 'board' : product);
    }
    return out;
  }
  function bestProduct(): string | null {
    let best: string | null = null;
    let score = 0;
    for (const r of RECIPES) {
      if (r.station !== 'bench' || isRecipeLocked(s, r)) continue;
      const res = Object.keys(r.output)[0];
      if (!isProduct(res) || !producible(res) || !layoutFor(res)) continue;
      const v = basePrice(res) / Math.max(0.5, logsPer(res));
      if (v > score) [best, score] = [res, v];
    }
    return best;
  }
  function assignStations(focus: { res: string; weight: number }[]) {
    const need = new Map<string, number>();
    for (const f of focus) for (const [id, n] of chain(f.res)) need.set(id, (need.get(id) ?? 0) + n * f.weight);
    const finals = new Map(focus.map((f, i) => [f.res, i]));
    for (const type of ['bench', 'saw']) {
      const options = [...need.keys()].map((id) => RECIPE_BY_ID[id]).filter((r) => r.station === type);
      if (!options.length) continue;
      const taken = new Map<string, number>();
      for (const st of s.stations.filter((x) => x.type === type)) {
        if (st.job) {
          taken.set(st.job.recipe, (taken.get(st.job.recipe) ?? 0) + 1);
          continue;
        }
        const score = (r: RecipeDef) => {
          const out = Object.keys(r.output)[0];
          if (finals.has(out)) return hasInputs(r) && !taken.get(r.id) ? -100 + finals.get(out)! : Infinity;
          return (stockOf(s, out) + (taken.get(r.id) ?? 0) * r.output[out]) / (need.get(r.id)! * r.output[out]);
        };
        const pick = [...options].sort((a, b) => score(a) - score(b))[0];
        if (currentRecipe(s, st)?.id !== pick.id) setRecipe(s, st.id, pick.id);
        taken.set(pick.id, (taken.get(pick.id) ?? 0) + 1);
      }
    }
  }
  function setOfflineLayout() {
    const p = bestProduct();
    const lay = p ? layoutFor(p) : null;
    if (lay) for (const [id, r] of lay) setRecipe(s, id, r);
  }

  // --- Buying ----------------------------------------------------------------------------------
  function milestoneOptions() {
    return MILESTONE_UPGRADES.map((id) => UPGRADE_BY_ID[id]).filter((u) => {
      if (!u || !isVisible(s, u) || isMaxed(s, u)) return false;
      if (u.id === 'addBed') return !hasFreeBed(s) && !isMaxed(s, UPGRADE_BY_ID.hireWorker);
      return hasRoom(s, u);
    });
  }
  const meaningfulAffordable = () => UPGRADES.some((u) => isMeaningful(u) && canBuy(s, u));
  const nextMilestoneCost = () => Math.min(...milestoneOptions().map((u) => getCost(s, u)), Infinity);

  function doBuy(u: UpgradeDef): boolean {
    const cost = getCost(s, u);
    if (!buyUpgrade(s, u.id)) return false;
    add(R.purchases, u.id, 1);
    add(R.coins.sinks, isMeaningful(u) ? `upgrade:${u.id}` : `upgrade:${u.sheet}`, cost);
    if (isMeaningful(u)) log('buy', u.id, cost);
    else log('upgrade', u.id, cost);
    return true;
  }
  function noteAffordable() {
    for (const u of UPGRADES) if (!R.affordable[u.id] && isVisible(s, u) && canBuy(s, u)) R.affordable[u.id] = Math.round(clock);
  }

  /** Giant upgrades help only once there is a crew. */
  const giantUpgrade = (u: UpgradeDef) => ['giantDamage', 'giantSpeed', 'giantCrit', 'giantCrew'].includes(u.effect.type);

  /**
   * Best ROI: for every affordable upgrade, buy it on a copy of the state and measure the chain's
   * income per second (core/offline.ts chainIncomePerSecond; Giant upgrades: crew DPS converted at
   * the Giant's coin value). Highest gain per coin wins; with no measurable gain, milestones by price
   * (a bed counts with the worker it makes room for), then recipe unlocks of better products.
   */
  function buyRoi() {
    for (let guard = 0; guard < 12; guard++) {
      const options = UPGRADES.filter((u) => isVisible(s, u) && canBuy(s, u) && !(giantUpgrade(u) && (!giantPlayable(s) || (s.roles.giant ?? 0) === 0)));
      const stationOpts = s.stations.filter((st) => !stationMaxed(st) && s.coins >= stationUpgradeCost(st));
      if (!options.length && !stationOpts.length) return;
      const base = chainIncomePerSecond(s);
      const baseDps = crewDps(s);
      let best: { score: number; go: () => boolean } | null = null;
      const consider = (score: number, go: () => boolean) => {
        if (score > 0 && (!best || score > best.score)) best = { score, go };
      };
      for (const u of options) {
        const cost = getCost(s, u);
        const c = structuredClone(s);
        buyUpgrade(c, u.id);
        // A new station is idle until it gets a recipe: lay the chain out on the copy too.
        if (u.id === 'addSaw' || u.id === 'addWorkshopStation') {
          const p = bestProduct();
          if (p) for (const [id, r] of layoutForState(c, p) ?? []) setRecipe(c, id, r);
        }
        let gain = chainIncomePerSecond(c) - base;
        if (giantUpgrade(u)) gain += (crewDps(c) - baseDps) * 0.5; // a little Giant progress is worth coins too
        if (u.id === 'hireWorker') gain = Math.max(gain, base * 0.15);
        consider(gain / cost, () => doBuy(u));
      }
      for (const st of stationOpts) {
        const cost = stationUpgradeCost(st);
        const c = structuredClone(s);
        buyStationUpgrade(c, st.id);
        consider((chainIncomePerSecond(c) - base) / cost, () => {
          const ok = buyStationUpgrade(s, st.id);
          if (ok) {
            add(R.purchases, `station:${st.type}`, 1);
            add(R.coins.sinks, `station:${st.type}`, cost);
          }
          return ok;
        });
      }
      const pick = best as { score: number; go: () => boolean } | null;
      if (pick) {
        if (!pick.go()) return;
        continue;
      }
      // Nothing measurable: milestones by price, then recipe unlocks.
      const ms = milestoneOptions().filter((u) => canBuy(s, u)).sort((a, b) => getCost(s, a) - getCost(s, b))[0];
      if (ms && doBuy(ms)) continue;
      const unlock = options.filter((u) => u.effect.type === 'unlockRecipe' || u.effect.type === 'unlockTree' || u.id === 'specialization').sort((a, b) => getCost(s, a) - getCost(s, b))[0];
      if (unlock && getCost(s, unlock) <= s.coins * 0.6 && doBuy(unlock)) continue;
      return;
    }
  }
  /** layoutFor on another state (the ROI copy). */
  function layoutForState(c: GameState, product: string) {
    const saved = s.stations;
    try {
      (s as { stations: GameState['stations'] }).stations = c.stations;
      return layoutFor(product);
    } finally {
      (s as { stations: GameState['stations'] }).stations = saved;
    }
  }

  /** Casual / idle: the cheapest thing it can afford, now (any visible upgrade or station level). */
  function buyCheapest() {
    for (let guard = 0; guard < 20; guard++) {
      const opts: { cost: number; go: () => boolean }[] = [];
      for (const u of UPGRADES) if (isVisible(s, u) && canBuy(s, u)) opts.push({ cost: getCost(s, u), go: () => doBuy(u) });
      for (const st of s.stations)
        if (!stationMaxed(st) && s.coins >= stationUpgradeCost(st))
          opts.push({
            cost: stationUpgradeCost(st),
            go: () => {
              const c = stationUpgradeCost(st);
              const ok = buyStationUpgrade(s, st.id);
              if (ok) (add(R.purchases, `station:${st.type}`, 1), add(R.coins.sinks, `station:${st.type}`, c));
              return ok;
            },
          });
      const pick = opts.sort((a, b) => a.cost - b.cost)[0];
      if (!pick || !pick.go()) return;
    }
  }

  function spendDiamondsAll() {
    for (let guard = 0; guard < 30; guard++) {
      const opts = GLOBAL_UPGRADES.filter((u) => !u.placeholder)
        .map((u) => ({ id: u.id, cost: globalUpgradeCost(s, u.id) }))
        .filter((o): o is { id: string; cost: number } => o.cost !== null && o.cost <= s.meta.diamonds)
        .sort((a, b) => a.cost - b.cost);
      if (!opts.length || !buyGlobalUpgrade(s, opts[0].id)) return;
      add(R.purchases, `shop:${opts[0].id}`, 1);
      log('shop', opts[0].id, opts[0].cost);
    }
  }

  // --- Managing ---------------------------------------------------------------------------------
  function deliverOrders() {
    for (const o of [...s.city.orders]) {
      if (!canDeliver(s, o)) continue;
      const pay = orderPayout(s, o);
      const before = o.deadline ? o.left > 0 : true;
      if (deliverOrder(s, o.id)) {
        add(R.coins.sources, 'orders', pay);
        if (before) R.orders.deliveredBeforeDeadline++;
      }
    }
  }
  /**
   * Active play: one stable layout for the best product (re-laid only when the product or the station
   * count changes: switching recipes every few seconds strands half-made parts), one bench lent to the
   * most urgent order whose item a bench makes straight from stock items, and the Giant crew.
   * Raw materials are never auto-sold (that starves the saws). Tested against "no managing at all".
   */
  let layoutKey = '';
  function manage() {
    deliverOrders();
    for (const r of RESOURCES) if (r.kind === 'product') s.autoSell[r.id] = true;
    if (!P.manages) return;
    for (const r of Object.keys(s.reserve)) delete s.reserve[r];
    const benches = s.stations.filter((x) => x.type === 'bench');
    let orderRecipe: RecipeDef | null = null;
    if (benches.length >= 2)
      for (const o of [...s.city.orders].sort((a, b) => (a.deadline ? a.left : 1e9) - (b.deadline ? b.left : 1e9))) {
        const it = o.items.find((i) => i.qty > stockOf(s, i.res));
        if (!it || o.items.some((i) => i.qty > stockOf(s, i.res) && i !== it)) continue;
        const r = recipeFor(it.res);
        if (r && r.station === 'bench' && Object.keys(r.input).every((i) => producible(i))) {
          orderRecipe = r;
          s.reserve[it.res] = true;
          break;
        }
      }
    const p = bestProduct();
    const key = `${p}|${s.stations.length}|${orderRecipe?.id ?? ''}`;
    if (key !== layoutKey) {
      layoutKey = key;
      setOfflineLayout();
      if (orderRecipe) setRecipe(s, benches[benches.length - 1].id, orderRecipe.id);
    }
    const want = giantPlayable(s) ? Math.min(crewSlots(s), Math.floor(s.workers.length / 3)) : 0;
    while ((s.roles.giant ?? 0) < want && changeRole(s, 'giant', 1));
    while ((s.roles.giant ?? 0) > want && changeRole(s, 'giant', -1));
  }
  /** Casual: points a new bench at the best product once in a while (players do find the recipe list). */
  function casualTidy() {
    deliverOrders();
    for (const r of RESOURCES) if (r.kind === 'product') s.autoSell[r.id] = true;
    const p = bestProduct();
    if (p && rand() < 0.5) {
      const lay = layoutFor(p);
      if (lay) for (const [id, r] of lay) setRecipe(s, id, r);
    }
  }
  function sellFullShelves() {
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
  function claimEverything() {
    const today = dateKey(new Date(Date.now()));
    refreshMissions(s, today);
    claimDaily(s, today);
    for (const type of ['daily', 'weekly'] as const) for (const t of tasksOf(s, type)) if (taskReady(s, t)) claimTask(s, type, t.id);
    claimChest(s);
    for (const m of MILESTONES) if (milestoneReady(s, m)) claimMilestone(s, m.id);
  }

  // --- Expeditions ------------------------------------------------------------------------------
  // Optimizers send half the crew, the others a third (always at least one worker).
  const trips: BotOptions = { crewShare: P.manages ? 0.5 : 0.34, spendsDiamonds: P.spendsDiamonds, coinShare: P.buy === 'roi' ? 0.25 : 1 };
  /** Open what came back, buy upgrades, and do the guided first trip. */
  function expeditions() {
    watchMap(s);
    if (NO_TRIPS) return;
    for (const t of openTrips(s, Math.round(clock))) {
      R.expeditions.trips.push(t);
      add(R.coins.sources, 'expedition', t.coins);
      mark('firstExpedition');
    }
    if (tutorialActive(s)) return;
    sendGuided(s);
    for (const u of buyExpeditionUpgrades(s, trips)) {
      add(R.purchases, `exp:${u.id}`, 1);
      if (u.currency === 'coins') add(R.coins.sinks, `exp:${u.id}`, u.cost);
      log('exp', u.id, u.cost);
    }
    R.expeditions.level = expMeta(s).level;
    R.expeditions.items = Object.keys(expMeta(s).collection).length;
  }

  // --- Tutorial ---------------------------------------------------------------------------------
  let screen = 'map';
  function driveTutorial() {
    const view = { screen, sheet: null as string | null };
    updateTutorial(s, view, Date.now());
    const step = currentTutorialStep(s);
    if (!step) return;
    switch (step.id) {
      case 'chop': {
        screen = 'forest';
        const g = s.plots.find((p) => p.stage === GROWN);
        if (g) tapPlot(s, g.id, rand);
        break;
      }
      case 'cart':
        screen = 'forest';
        for (const p of s.plots) if (p.logs > 0) tapPlot(s, p.id, rand);
        if (s.plots.every((p) => p.logs === 0)) sendCart(s);
        break;
      case 'build':
        screen = 'sawmill';
        if (!stationsIn(s, 'sawmill').length) doBuy(UPGRADE_BY_ID.addSaw);
        if (!stationsIn(s, 'workshop').length) doBuy(UPGRADE_BY_ID.addWorkshopStation);
        break;
      case 'saw':
        screen = 'sawmill';
        for (const st of stationsIn(s, 'sawmill')) tapStation(s, st.id);
        break;
      case 'stool':
        screen = 'workshop';
        for (const st of stationsIn(s, 'workshop')) tapStation(s, st.id);
        break;
      case 'sell':
        screen = 'warehouse';
        add(R.coins.sources, 'handSell', sellNow(s, ['stool']));
        break;
      case 'autosell':
        // The bubble's "Turn it on" (it switches the Stool's auto-sell on itself).
        ackTutorialStep(s, Date.now());
        break;
      case 'village':
        screen = 'city';
        cityOpened(s);
        deliverOrders();
        break;
      case 'hire':
        screen = 'workers';
        if (canBuy(s, UPGRADE_BY_ID.hireWorker)) doBuy(UPGRADE_BY_ID.hireWorker);
        break;
      case 'watch':
        screen = 'forest';
        break;
      case 'final':
        ackTutorialStep(s, Date.now());
        break;
    }
    updateTutorial(s, { screen, sheet: null }, Date.now());
    if (!tutorialActive(s) && !R.tutorial.done) {
      R.tutorial = { done: true, seconds: Math.round(clock - sessionStart), activeSeconds: Math.round(active) };
      cityOpened(s);
    }
  }

  // --- Checks -----------------------------------------------------------------------------------
  function scanNumbers(o: unknown, path: string, out: { path: string; value: string }[]) {
    if (out.length > 20) return;
    if (typeof o === 'number') {
      if (!Number.isFinite(o)) out.push({ path, value: String(o) });
      else if (Math.abs(o) > 1e15) out.push({ path, value: `overflow ${o}` });
      else if (o < -1e-6 && /(^|\.)(coins|stock\.|diamonds|logs|hp|load\.)/.test(path)) out.push({ path, value: `negative ${o}` });
    } else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) scanNumbers(v, path ? `${path}.${k}` : k, out);
  }
  function diffPaths(a: unknown, b: unknown, path: string, out: string[]) {
    if (out.length > 15) return;
    if (typeof a !== typeof b) return void out.push(`${path} (${typeof a} vs ${typeof b})`);
    if (a && b && typeof a === 'object') {
      const keys = new Set([...Object.keys(a as object), ...Object.keys(b as object)]);
      for (const k of keys) diffPaths((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], path ? `${path}.${k}` : k, out);
    } else if (a !== b && !(typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) < 1e-9)) out.push(`${path}: ${JSON.stringify(a)} vs ${JSON.stringify(b)}`);
  }
  async function checkSave() {
    await saves.save(s);
    const loaded = await saves.load();
    const out: string[] = [];
    diffPaths(JSON.parse(JSON.stringify(s)), JSON.parse(JSON.stringify(loaded)), '', out);
    if (out.length) R.saveDiffs.push({ at: stamp(), paths: out });
    const bad: { path: string; value: string }[] = [];
    scanNumbers(s, '', bad);
    for (const b of bad) R.badNumbers.push({ at: stamp(), ...b });
  }

  // Station blocked streaks (active seconds), the longest per station.
  const streak = new Map<string, { status: string; from: number }>();
  const worstStreak = new Map<string, { status: string; secs: number; at: Stamp }>();
  function sampleMinute() {
    const hourKey = `d${Math.floor(clock / 86400) + 1}`;
    const bn = bottlenecks(s);
    const bag = (R.bottleneckByHour[hourKey] ??= {});
    if (!bn.length) add(bag, 'none', 1);
    for (const b of bn) add(bag, b.id, 1);
    for (const st of s.stations) {
      const k = stationStatus(s, st);
      const label = k.kind + ('resource' in k ? `:${k.resource}` : '');
      add((R.stationStatus[st.building] ??= {}), k.kind, 60);
      const cur = streak.get(st.id);
      const blocked = k.kind === 'waiting' || k.kind === 'full';
      if (!blocked) streak.delete(st.id);
      else if (!cur || cur.status !== label) streak.set(st.id, { status: label, from: active });
      else {
        const secs = active - cur.from;
        const w = worstStreak.get(st.id);
        if (!w || secs > w.secs) worstStreak.set(st.id, { status: label, secs, at: stamp() });
      }
    }
    // Soft-lock: nothing to sell, no coins for anything, nobody working, no tree growing.
    const sellable = RESOURCES.some((r) => stockOf(s, r.id) >= 1);
    const growing = s.plots.some((p) => p.stage !== GROWN || p.logs > 0) || s.plots.some((p) => p.stage === GROWN);
    if (!sellable && crewTotal(s) === 0 && !growing && s.coins < 1) R.softlocks.push({ at: stamp(), what: 'no coins, stock, workers or trees' });
  }

  // --- Birds & bushes (the real timers and rolls, while playing) ---------------------------------
  let sampler = new EarningsSampler();
  let birdIn = nextBirdDelay(rand, modMult(s, 'birdFrequency'));
  function birds(sec: number) {
    birdIn -= 1;
    if (birdIn > 0) return;
    birdIn = nextBirdDelay(rand, modMult(s, 'birdFrequency'));
    if (isNight(s) || tutorialActive(s)) return;
    const kind = rollBirdKind(rand, modMult(s, 'rareBird'));
    add(R.coins.sources, 'birdsSeen', 0);
    if (rand() >= P.catchRate) return;
    const reward = rollBirdReward(kind, sampler.rate(), rand, modMult(s, 'birdValue'), giantPlayable(s), modMult(s, 'rareBird'));
    collectBirdReward(s, reward);
    if (reward.kind === 'coins') add(R.coins.sources, 'birds', reward.amount);
    void sec;
  }
  let bushDecided = false;
  function bushes() {
    const b = bushOf(s);
    if (tutorialActive(s)) return;
    if (b.at && !b.frenzy && !bushDecided) {
      bushDecided = true;
      if (rand() < P.catchRate) startFrenzy(s, sampler.rate());
    }
    if (b.frenzy) {
      const before = s.coins;
      for (let i = 0; i < BALANCE.bush.maxTapsPerSecond; i++) frenzyTap(s, rand);
      add(R.coins.sources, 'bush', s.coins - before);
    }
    updateBush(s, 1, rand);
    if (!b.at) bushDecided = false;
  }

  // --- Live play ---------------------------------------------------------------------------------
  let lastEvent = { t: 0, a: 0 };
  let lastMeaningfulCount = 0;
  let affordableDuringGap = false;
  function pacing() {
    const meaningful = R.events.filter((e) => e.kind === 'buy' || e.kind === 'giant' || e.kind === 'village');
    if (meaningfulAffordable()) affordableDuringGap = true;
    if (meaningful.length > lastMeaningfulCount) {
      const gapA = active - lastEvent.a;
      const gapT = clock - lastEvent.t;
      if (lastEvent.a < 3600 && gapA > 600) R.stalls.push({ from: { t: Math.round(lastEvent.t), a: Math.round(lastEvent.a) }, to: stamp(), gap: Math.round(gapA), scope: 'hour1', affordableMeaningful: affordableDuringGap });
      else if (lastEvent.a >= 3600 && gapT > 86400) R.stalls.push({ from: { t: Math.round(lastEvent.t), a: Math.round(lastEvent.a) }, to: stamp(), gap: Math.round(gapT), scope: 'later', affordableMeaningful: affordableDuringGap });
      // Runaway: 5+ meaningful events within 2 minutes of play.
      const recent = meaningful.filter((e) => active - e.a <= 120);
      if (recent.length >= 5 && !R.runaways.some((r) => active - r.at.a < 120)) R.runaways.push({ at: stamp(), events: recent.map((e) => e.what) });
      lastMeaningfulCount = meaningful.length;
      lastEvent = { t: clock, a: active };
      affordableDuringGap = false;
    }
  }

  let sessionStart = 0;
  async function playSession(minutes: number, first: boolean, away: number) {
    sessionStart = clock;
    // The views start a fresh earnings sampler when the game opens (after offline income is in).
    sampler = new EarningsSampler();
    let earned0 = s.stats.earned;
    if (P.manages) manage();
    else casualTidy();
    claimEverything();
    if (P.spendsDiamonds) spendDiamondsAll();
    const total = minutes * 60;
    const perSec = Math.round(1 / dt);
    for (let i = 0; ; i++) {
      // The first session lasts until the tutorial is done (at most 20 extra minutes).
      const played = i * dt;
      if (played >= total && (!first || !tutorialActive(s) || played >= total + 1200)) break;
      stepWorld(s, dt);
      clock += dt;
      active += dt;
      if (i % perSec !== 0) continue;
      const sec = Math.round(played);
      sampler.push(active, s.stats.earned);
      if (tutorialActive(s)) driveTutorial();
      else {
        if (rand() < P.tapRate) {
          const grown = s.plots.find((p) => p.stage === GROWN && p.logs === 0);
          if (grown) tapPlot(s, grown.id, rand);
          else if (giantPlayable(s)) tapGiant(s, rand);
        }
        // A third of the session in the event.
        if (EVENT) R.event = playEvent(s, Date.now(), sec % 3 === 0 && rand() < P.tapRate) ?? R.event;
        birds(sec);
        bushes();
        if (sec % 5 === 0) {
          if (P.manages) manage();
          else deliverOrders();
        }
        if (sec % (P.buy === 'roi' ? 20 : 10) === 0) {
          noteAffordable();
          if (P.buy === 'roi') buyRoi();
          else buyCheapest();
          if (P.spendsDiamonds) spendDiamondsAll();
        }
        if (P.sellsByHand && sec % 60 === 0) sellFullShelves();
        if (sec % 5 === 0) expeditions();
        if (sec % 120 === 0) claimEverything();
      }
      // Worker idle share (awake workers only).
      for (const w of s.workers) {
        const k = taskInfo(s, w).kind;
        if (k === 'sleep' || k === 'home') continue;
        R.workerSeconds.awake++;
        if (k === 'idle') R.workerSeconds.idle++;
      }
      if (sec % 60 === 0) sampleMinute();
      checkMilestones();
      pacing();
      checkOffers();
      const before = s.stats.earned;
      if (prestige()) {
        R.activeCoins += before - earned0;
        earned0 = 0;
        sampler = new EarningsSampler();
      }
    }
    R.activeCoins += s.stats.earned - earned0;
    for (const r of Object.keys(s.reserve)) delete s.reserve[r];
    if (P.manages) {
      setOfflineLayout();
      layoutKey = '';
    }
    if (!tutorialActive(s) && !NO_TRIPS) sendBeforeLeaving(s, away, trips);
    await checkSave();
  }

  let ordersChecked = 0;
  function checkOffers() {
    for (const o of s.city.orders) {
      if (o.id <= ordersChecked) continue;
      ordersChecked = Math.max(ordersChecked, o.id);
      for (const it of o.items) if (!isResourceUnlocked(s, it.res) || !canProduce(s, it.res)) R.orders.lockedItems.push({ t: Math.round(clock), res: it.res });
    }
  }

  // --- The days ----------------------------------------------------------------------------------
  let lastEnd = -1;
  const dayStart = { earned: 0, offline: 0, dEarned: 0, dSpent: 0 };
  let nextHour = 0;
  const hourly = () => {
    while (clock >= nextHour) {
      R.hourly.push({
        t: Math.round(clock), a: Math.round(active), coins: Math.round(s.coins), earned: Math.round(s.stats.earned), diamonds: s.meta.diamonds,
        diamondsEarned: s.meta.lifetime.diamondsEarned, diamondsSpent: s.meta.lifetime.diamondsSpent, workers: crewTotal(s), plots: s.plots.length, level: s.city.level,
        nextMilestoneCost: Number.isFinite(nextMilestoneCost()) ? Math.round(nextMilestoneCost()) : -1, chainPerMin: Math.round(chainIncomePerSecond(s) * 60),
      });
      nextHour += 3600;
    }
  };
  try {
    for (let day = 0; day < days; day++) {
      for (let k = 0; k < P.sessions.length; k++) {
        const [hour, minutes] = P.sessions[k];
        const jitter = (rand() - 0.5) * 3600; // +-30 min
        const len = Math.max(1, minutes * (0.8 + rand() * 0.4));
        const start = Math.max(day * 86400 + hour * 3600 + jitter, clock + 60);
        if (lastEnd >= 0) {
          const away = start - clock;
          const coins0 = s.coins;
          const report = applyOfflineProgress(s, away, T0 + start * 1000);
          clock = start;
          if (report) {
            R.offline.coins += report.coins;
            R.offline.seconds += report.seconds;
            R.offline.reports++;
            add(R.coins.sources, 'offline', s.coins - coins0);
          }
          hourly();
          checkMilestones();
          pacing();
        } else clock = start;
        if (EVENT && day === 1 && k === 0) startEventFor(s, EVENT, Date.now());
        hourly();
        // The player knows roughly when they'll be back: the next session, or tomorrow's first.
        const next = P.sessions[k + 1]?.[0] ?? 24 + P.sessions[0][0];
        await playSession(len, lastEnd < 0, (next - hour) * 3600);
        hourly();
        lastEnd = clock;
      }
      // Close the day at midnight (offline until then is counted at the next session).
      R.daily.push({
        day: day + 1, earned: Math.round(s.stats.earned - dayStart.earned), offline: Math.round(R.offline.coins - dayStart.offline),
        diamondsEarned: s.meta.lifetime.diamondsEarned - dayStart.dEarned, diamondsSpent: s.meta.lifetime.diamondsSpent - dayStart.dSpent,
        workers: crewTotal(s), plots: s.plots.length, level: s.city.level, giants: s.giant.felled.length,
      });
      dayStart.earned = s.stats.earned;
      dayStart.offline = R.offline.coins;
      dayStart.dEarned = s.meta.lifetime.diamondsEarned;
      dayStart.dSpent = s.meta.lifetime.diamondsSpent;
    }
  } catch (e) {
    R.errors.push(String((e as Error).stack ?? e).slice(0, 800));
  }

  for (const [id, w] of worstStreak) if (w.secs >= 1800) R.stuckStations.push({ station: id, status: w.status, activeSeconds: Math.round(w.secs), at: w.at });

  // Coin ledger: sales during play = stats.earned during sessions; whatever is unexplained is residual.
  add(R.coins.sources, 'sales', R.activeCoins - (R.coins.sources.handSell ?? 0));
  const income = Object.entries(R.coins.sources).filter(([k]) => k !== 'birdsSeen').reduce((a, [, v]) => a + v, 0);
  const spent = Object.values(R.coins.sinks).reduce((a, b) => a + b, 0);
  R.coins.residual = Math.round(s.coins - (income - spent));

  // Upgrade effect probe on the final state.
  const income0 = chainIncomePerSecond(s);
  const dps0 = crewDps(s);
  for (const u of UPGRADES) {
    if (!isVisible(s, u) || isMaxed(s, u) || !hasRoom(s, u)) continue;
    const c = structuredClone(s);
    const cost = getCost(c, u);
    c.coins += cost;
    if (!buyUpgrade(c, u.id)) continue;
    const inc = chainIncomePerSecond(c);
    const dps = crewDps(c);
    R.upgradeEffect[u.id] = { incomePct: income0 > 0 ? ((inc - income0) / income0) * 100 : 0, giantDpsPct: dps0 > 0 ? ((dps - dps0) / dps0) * 100 : 0, cost };
  }

  R.final = {
    coins: Math.round(s.coins), earned: Math.round(s.stats.earned), diamonds: s.meta.diamonds, workers: crewTotal(s), plots: s.plots.length, level: s.city.level,
    giantIndex: s.giant.index, product: bestProduct(), stations: s.stations.map((x) => `${x.building}:${x.recipe ?? '-'}:L${x.level}`),
  };
  void currentGiant;
  void GIANTS;
  void sellNow;
  unsub();
  Math.random = realRandom;
  Date.now = realNow;
  R.ms = realNow() - started;
  return R;
}
