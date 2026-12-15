import { BALANCE } from '../config/balance';
import { STATION_TYPES } from '../config/stations';
import { GROWN, TREES } from '../config/trees';
import { UPGRADE_BY_ID } from '../config/upgrades';
import { counter } from './counters';
import { emitGameEvent } from './events';
import { stationsIn } from './GameState';
import { autoSellOn, setAutoSell } from './prices';
import { chopMult } from './stats';
import { cartFull, cartLoad, sendCart } from './systems/cartSystem';
import { workersAt, workStation } from './systems/stationSystem';
import { sellableNow } from './systems/truckSystem';
import { getCost, isMaxed, tutorialCost } from './systems/upgradeSystem';
import { GameState } from './types';

/**
 * First-time tutorial (fresh saves, or Settings > Restart tutorial; state in meta.tutorial). Short:
 * every mechanic once, then on. Chop one tree, load the cart and send it, build the first Saw (and
 * Workbench), cut planks, make a Stool, sell one by hand (and see AUTO SELL), deliver the Mayor's
 * Stool in the Village, hire a worker, watch them work, "Next goal".
 *
 * No step waits long: while it runs, trees, walking, cart loading and stations are sped up
 * (BALANCE.tutorial, core/stats.ts tutorialMult), the first tree falls in one tap and drops enough
 * logs for two Stools, saws and benches run on their own once shown (updateTutorialWork), and the
 * first station of each building costs BALANCE.tutorial.buildPrice, paid by the first cart's
 * delivery bonus. Everything is back to normal the moment it ends or is skipped.
 *
 * Steps are done when the game reaches a state, measured from a snapshot taken when the tutorial
 * starts (meta.tutorial.base), so a restarted tutorial asks again and a refresh resumes at the right
 * step. Pure: the view (open screen / sheet) and wall-clock time come in from the overlay
 * (scenes/TutorialScene.ts), which owns texts and targets.
 *
 * After the tutorial, later features get one-time tips (TUTORIAL_TIPS, same spotlight look) the
 * first time they matter.
 */

/** Bumped when the step list changes: a save mid-way through an older list starts over. */
export const TUTORIAL_VERSION = 3;

/** What the overlay sees: the open screen and the open sheet kind (null = none). */
export interface TutorialView {
  screen: string;
  sheet: string | null;
}

export interface TutorialStepDef {
  id: string;
  /** Done (the overlay moves on). `seconds` = time since the step started. */
  complete: (s: GameState, v: TutorialView, seconds: number) => boolean;
  /** Done when the player taps the bubble's OK (ackTutorialStep), or `complete`. */
  ack?: boolean;
  enter?: (s: GameState) => void;
  /** Runs when the step completes (or the tutorial is skipped while on it). */
  leave?: (s: GameState) => void;
}

/** Counts at the tutorial's start: steps ask for one more than these. */
export type TutorialBase = Record<'fells' | 'trips' | 'workers' | 'boards' | 'stools' | 'sold' | 'delivered', number>;

const fells = (s: GameState) => counter(s, 'fell');
const snapshot = (s: GameState): TutorialBase => ({
  fells: fells(s),
  trips: s.cart.trips,
  workers: s.workers.length,
  boards: counter(s, 'made:board'),
  stools: counter(s, 'made:stool'),
  sold: counter(s, 'sold:stool'),
  delivered: s.city.delivered,
});
export const tutorialBase = (s: GameState): TutorialBase => ({ ...snapshot(s), ...(s.meta.tutorial.base as Partial<TutorialBase>) });
const since = (s: GameState, k: keyof TutorialBase, now: number) => now > (tutorialBase(s)[k] ?? 0);

/** Felled a tree since the tutorial started. */
const chopped = (s: GameState) => since(s, 'fells', fells(s));
/** The cart left for the Sawmill since the tutorial started. */
export const cartSent = (s: GameState) => since(s, 'trips', s.cart.trips);
export const hired = (s: GameState) => since(s, 'workers', s.workers.length) || isMaxed(s, UPGRADE_BY_ID.hireWorker);
/** The building has its first station. */
export const hasStation = (s: GameState, building: string) => stationsIn(s, building).length > 0;
/** The first Saw and Workbench, with what they cost in the tutorial. */
export const BUILD_STEPS = [
  { building: 'sawmill', upgrade: 'addSaw' },
  { building: 'workshop', upgrade: 'addWorkshopStation' },
] as const;

/** The thing to buy in a step, and what it costs (null = nothing to buy there). */
export function tutorialPrice(s: GameState, id: string): number | null {
  if (id === 'hire') return getCost(s, UPGRADE_BY_ID.hireWorker);
  const b = BUILD_STEPS.find((x) => x.upgrade === id);
  return b ? getCost(s, UPGRADE_BY_ID[b.upgrade]) : null;
}

/** The tree the player is told to chop: the first grown one. */
const grownPlot = (s: GameState) => s.plots.find((p) => p.stage === GROWN);

export const TUTORIAL_STEPS: TutorialStepDef[] = [
  // 1. Chop the tree: one tap fells it (it's almost chopped through)...
  {
    id: 'chop',
    complete: chopped,
    enter: (s) => {
      const plot = grownPlot(s);
      if (!plot) return;
      plot.chop = Math.max(plot.chop, TREES[plot.tree].chopEffort - 0.9 * BALANCE.click.chop * chopMult(s));
    },
    // ...and it drops enough logs for two Stools (the cart has room for them in the tutorial).
    leave: (s) => {
      const plot = s.plots.find((p) => p.logs > 0);
      if (plot) plot.logs += Math.max(0, BALANCE.tutorial.firstLogs - plot.logs - cartLoad(s));
    },
  },
  // 2. The logs go into the cart (taps load faster); it waits for "Go" (CartState.hold).
  {
    id: 'cart',
    complete: cartSent,
    enter: (s) => {
      s.cart.hold = true;
    },
    leave: (s) => {
      s.cart.hold = false;
    },
  },
  // 3. The first Saw, and the first Workbench if there is none, at the tutorial price. The first
  //    cart's delivery bonus pays for them.
  {
    id: 'build',
    complete: (s) => BUILD_STEPS.every((b) => hasStation(s, b.building)),
    enter: (s) => {
      const need = BUILD_STEPS.reduce((sum, b) => sum + (tutorialCost(s, UPGRADE_BY_ID[b.upgrade]) ?? 0), 0);
      const gift = Math.max(0, need - s.coins);
      if (gift <= 0) return;
      s.coins += gift;
      emitGameEvent('tutorial_gift', { coins: gift });
    },
  },
  // 4. The saw cuts logs into planks (a tap starts it; then it runs on its own: updateTutorialWork).
  { id: 'saw', complete: (s) => since(s, 'boards', counter(s, 'made:board')) },
  // 5. The Workbench makes the first Stool from two planks.
  { id: 'stool', complete: (s) => since(s, 'stools', counter(s, 'made:stool')) },
  // 6. Warehouse > Sell > SELL on Stools: the first coins (the Mayor's Stool stays: truckSystem sellableNow).
  { id: 'sell', complete: (s) => since(s, 'sold', counter(s, 'sold:stool')) },
  // 7. The AUTO SELL switch: its OK ("Turn it on") switches it on (ackTutorialStep), as does the switch.
  { id: 'autosell', ack: true, complete: (s) => autoSellOn(s, 'stool') },
  // 8. The Mayor's first order (a Stool): Village > Deliver. Coins and reputation.
  {
    id: 'village',
    complete: (s) => since(s, 'delivered', s.city.delivered),
    enter: (s) => {
      s.meta.tutorial.orderDue = true;
    },
    // The tutorial explains the reward itself: no "how orders work" popup on top.
    leave: (s) => {
      if (s.tutorial.step === 'explain') s.tutorial.step = 'done';
    },
  },
  // 9. Hire the first worker...
  { id: 'hire', complete: hired },
  // ...and watch them work in the Forest for a moment (~2 s once they're there, at most 8 s in all).
  {
    id: 'watch',
    complete: (s, v, t) => {
      if (v.screen !== 'forest' || !s.workers.some((w) => w.at === 'forest')) watchFrom = t;
      return t >= 8 || t - watchFrom >= BALANCE.tutorial.watch;
    },
    enter: () => {
      watchFrom = 0;
    },
  },
  // 10. "Next goal" card: done when the player taps OK.
  { id: 'final', ack: true, complete: () => false },
];

/** The item the AUTO SELL step switches on. */
const AUTOSELL_RES = 'stool';

/** Step time since when the player and the worker are both in the Forest ('watch' step; view state, not saved). */
let watchFrom = 0;

const stepIndex = (id: string) => TUTORIAL_STEPS.findIndex((d) => d.id === id);

/**
 * Tutorial only: Saws and Workbenches run without a worker once their step has shown them (a tap
 * starts the first batch; a batch the player started runs on), so the next step never waits.
 */
export function updateTutorialWork(s: GameState, dt: number) {
  if (!tutorialActive(s)) return;
  const step = s.meta.tutorial.step;
  // Sell step: the cart went early (before all logs were in) and the rest wait in it with nobody to
  // push it: send it, or the second Stool never comes.
  if (step === stepIndex('sell') && nothingInReach(s)) sendCart(s);
  const shown: Record<string, boolean> = { sawmill: step > stepIndex('saw'), workshop: step > stepIndex('stool') };
  for (const st of s.stations) {
    if (STATION_TYPES[st.type].auto || workersAt(s, st) > 0) continue;
    if (shown[st.building] || st.job) workStation(s, st, dt);
  }
}

/** No Stool on its way: none to sell, no batch running, no boards or logs on the shelves for one. */
function nothingInReach(s: GameState): boolean {
  if (s.cart.where !== 'home' || s.cart.sendNow || cartLoad(s) <= 0) return false;
  if (s.stations.some((st) => st.job)) return false;
  return sellableNow(s, 'stool') < 1 && (s.stock.board ?? 0) < 2 && (s.stock.pineLog ?? 0) < 1;
}

export const tutorialActive = (s: GameState) => !s.meta.tutorial.done;
export const currentTutorialStep = (s: GameState): TutorialStepDef | null =>
  tutorialActive(s) ? (TUTORIAL_STEPS[s.meta.tutorial.step] ?? null) : null;

/** The cart's "Send now" button is up: home with logs, and not leaving on its own (full, unless held). */
export const cartHasLogs = (s: GameState) =>
  s.cart.where === 'home' && s.cart.pusher === null && !s.cart.sendNow && cartLoad(s) > 0 && (!cartFull(s) || !!s.cart.hold);

/** Seconds with one decimal (analytics). */
const secs = (ms: number) => Math.round(ms / 100) / 10;

function startStep(s: GameState, now: number) {
  const t = s.meta.tutorial;
  const def = TUTORIAL_STEPS[t.step];
  t.stepAt = now;
  if (t.started >= t.step) return; // resumed after a refresh: no second assist / start event
  t.started = t.step;
  def.enter?.(s);
  emitGameEvent('tutorial_step_start', { step: t.step + 1, id: def.id, at: secs(now - t.startAt) });
}

/** The step is done: analytics, its leave(), and on to the next. */
function completeStep(s: GameState, now: number) {
  const t = s.meta.tutorial;
  const def = TUTORIAL_STEPS[t.step];
  def.leave?.(s);
  emitGameEvent('tutorial_step_complete', { step: t.step + 1, id: def.id, seconds: secs(now - t.stepAt), at: secs(now - t.startAt) });
  t.step++;
  if (t.step < TUTORIAL_STEPS.length) startStep(s, now);
}

/** Begin (or begin again): step 1, counting from now. */
export function startTutorial(s: GameState, now: number) {
  s.meta.tutorial = {
    ...s.meta.tutorial, step: 0, done: false, skipped: false, started: -1, stepAt: 0, startAt: now, v: TUTORIAL_VERSION, base: snapshot(s), orderDue: false,
  };
  s.cart.hold = false;
  // Furniture auto-sells by default (defaultAutoSell); the Stool waits for the AUTO SELL step to show the switch.
  setAutoSell(s, AUTOSELL_RES, false);
}

/** Settings > Restart tutorial. */
export function restartTutorial(s: GameState, now: number) {
  emitGameEvent('tutorial_restarted', { from: s.meta.tutorial.done ? 'done' : TUTORIAL_STEPS[s.meta.tutorial.step]?.id ?? '' });
  startTutorial(s, now);
}

/** Advance past every finished step. Call every frame with the view and Date.now(). */
export function updateTutorial(s: GameState, v: TutorialView, now: number) {
  const t = s.meta.tutorial;
  if (t.done) return;
  // A save mid-way through an older step list (or from before the snapshot): start over.
  if (t.v !== TUTORIAL_VERSION || !t.base) startTutorial(s, now);
  if (!t.startAt) t.startAt = now;
  if (!t.stepAt || t.started < t.step) startStep(s, now);
  for (let guard = 0; guard < TUTORIAL_STEPS.length; guard++) {
    const def = TUTORIAL_STEPS[t.step];
    if (!def || def.id === 'final' || !def.complete(s, v, (now - t.stepAt) / 1000)) return;
    completeStep(s, now);
  }
}

function end(s: GameState) {
  const t = s.meta.tutorial;
  // Skipped before the AUTO SELL step: the Stool gets its default back.
  if (t.step <= stepIndex('autosell')) setAutoSell(s, AUTOSELL_RES, true);
  TUTORIAL_STEPS[t.step]?.leave?.(s);
  s.cart.hold = false;
  t.orderDue = true;
  t.done = true;
}

/** The bubble's OK on a step that asks for one (AUTO SELL, the last card). */
export function ackTutorialStep(s: GameState, now: number) {
  const t = s.meta.tutorial;
  const def = TUTORIAL_STEPS[t.step];
  if (t.done || !def?.ack) return;
  if (def.id === 'autosell') setAutoSell(s, AUTOSELL_RES, true);
  if (def.id !== 'final') return completeStep(s, now);
  emitGameEvent('tutorial_step_complete', { step: t.step + 1, id: 'final', seconds: secs(now - t.stepAt), at: secs(now - t.startAt) });
  end(s);
  // Its own steps covered these: no tips for them later.
  for (const id of ['sawmill', 'workshop', 'village']) if (!t.hints.includes(id)) t.hints.push(id);
  emitGameEvent('tutorial_completed', { seconds: secs(now - t.startAt) });
}

/** Skip button: the game just carries on from wherever the player is (every step is normal play). */
export function skipTutorial(s: GameState) {
  const t = s.meta.tutorial;
  if (t.done) return;
  emitGameEvent('tutorial_skipped', { step: t.step + 1, id: TUTORIAL_STEPS[t.step]?.id ?? '' });
  end(s);
  t.skipped = true;
}

// --- One-time tips for later features -------------------------------------------------------------

/**
 * A later feature's first appearance. `when` is checked by the overlay after the tutorial (and while
 * nothing else is open); the first true one shows, once per save (meta.tutorial.hints). Bird and
 * Bonus Bush tips come from their own events instead (they fly / pop up somewhere).
 */
export interface TipDef {
  id: string;
  when: (s: GameState, v: TutorialView) => boolean;
}

export const TUTORIAL_TIPS: TipDef[] = [
  { id: 'sawmill', when: (s, v) => v.screen === 'sawmill' || (v.screen === 'map' && s.coins >= getCost(s, UPGRADE_BY_ID.addSaw)) },
  { id: 'workshop', when: (s, v) => v.screen === 'workshop' || (v.screen === 'map' && stationsIn(s, 'sawmill').length > 0 && counter(s, 'made:board') > 0) },
  { id: 'village', when: (_s, v) => v.screen === 'city' },
  { id: 'giant', when: (_s, v) => v.screen === 'giant' },
  // Shown on the Workers sheet (the one tip allowed over a sheet: TutorialScene SHEET_TIPS).
  { id: 'giantCrew', when: (s, v) => v.sheet === 'workers' && (s.roles.giant ?? 0) > 0 },
  // After the guided first trip (core/expeditions.ts): why to pick the far places.
  { id: 'expeditions', when: (s, v) => v.screen === 'region' && (s.meta.expedition?.done ?? 0) > 0 },
  { id: 'tasks', when: (s) => [...s.meta.missions.daily.tasks, ...s.meta.missions.weekly.tasks].some((t) => t.done && !t.claimed) },
];

/** True the first time only (and records it). */
export function takeHint(s: GameState, id: string): boolean {
  const h = s.meta.tutorial.hints;
  if (h.includes(id)) return false;
  h.push(id);
  emitGameEvent('tutorial_tip_shown', { id });
  return true;
}
