import { BALANCE } from '../config/balance';
import { GROWN, TREES } from '../config/trees';
import { UPGRADE_BY_ID } from '../config/upgrades';
import { counter } from './counters';
import { emitGameEvent } from './events';
import { stationsIn } from './GameState';
import { autoSellOn } from './prices';
import { chopMult } from './stats';
import { cartFull, cartLoad } from './systems/cartSystem';
import { getCost, isMaxed } from './systems/upgradeSystem';
import { GameState, Phase } from './types';

/**
 * First-time tutorial (fresh saves, or Settings > Restart tutorial; state in meta.tutorial). A fixed
 * list of steps from the first tree to auto-sell, each done when the game reaches a state, measured
 * from a snapshot taken when the tutorial starts (meta.tutorial.base), so a restarted tutorial asks
 * for the actions again and a refresh resumes at the right step. Pure: the view (open screen / sheet)
 * and wall-clock time come in from the overlay (scenes/TutorialScene.ts), which owns texts and targets.
 *
 * No free coins: the first coins come from selling logs by hand, and every buy is earned by chopping
 * and selling. `enter` runs once when a step starts (meta.tutorial.started): the first tree is mostly
 * chopped already, and the cart waits for "Send now" during its step.
 *
 * After the tutorial, later features get one-time tips (TUTORIAL_TIPS, same spotlight look) the
 * first time they matter.
 */

/** Bumped when the step list changes: a save mid-way through an older list starts over. */
export const TUTORIAL_VERSION = 2;

/** What the overlay sees: the open screen and the open sheet kind (null = none). */
export interface TutorialView {
  screen: string;
  sheet: string | null;
}

export interface TutorialStepDef {
  id: string;
  /** Done (the overlay moves on). `seconds` = time since the step started. */
  complete: (s: GameState, v: TutorialView, seconds: number) => boolean;
  enter?: (s: GameState) => void;
  /** Runs when the step completes (or the tutorial is skipped while on it). */
  leave?: (s: GameState) => void;
}

/** Counts at the tutorial's start: steps ask for one more than these. */
export interface TutorialBase {
  fells: number;
  trips: number;
  earned: number;
  plots: number;
  workers: number;
}

const fells = (s: GameState) => counter(s, 'fell');
export const tutorialBase = (s: GameState): TutorialBase =>
  s.meta.tutorial.base ?? { fells: 0, trips: 0, earned: 0, plots: 1, workers: 0 };
const snapshot = (s: GameState): TutorialBase => ({
  fells: fells(s),
  trips: s.cart.trips,
  earned: s.stats.earned,
  plots: s.plots.length,
  workers: s.workers.length,
});

/** Felled a tree since the tutorial started. */
const chopped = (s: GameState) => fells(s) > tutorialBase(s).fells;
/** The cart left for the Sawmill since the tutorial started. */
export const cartSent = (s: GameState) => s.cart.trips > tutorialBase(s).trips;
/** Coins earned (sold something) since the tutorial started. */
export const soldSince = (s: GameState) => s.stats.earned > tutorialBase(s).earned;
/** A new tree plot (or none left to buy). */
export const plotBought = (s: GameState) => s.plots.length > tutorialBase(s).plots || isMaxed(s, UPGRADE_BY_ID.addPlot);
export const hired = (s: GameState) => s.workers.length > tutorialBase(s).workers || isMaxed(s, UPGRADE_BY_ID.hireWorker);

/** The thing to buy in a step, and what it costs (null = nothing to buy there). */
export function tutorialPrice(s: GameState, id: string): number | null {
  if (id === 'plot') return getCost(s, UPGRADE_BY_ID.addPlot);
  if (id === 'hire') return getCost(s, UPGRADE_BY_ID.hireWorker);
  return null;
}

export const TUTORIAL_STEPS: TutorialStepDef[] = [
  // 1. Base: tap the Forest.
  { id: 'forest', complete: (s, v) => v.screen === 'forest' || chopped(s) },
  // 2. Chop the tree: the first one is mostly chopped already, a few slow swings fell it.
  {
    id: 'chop',
    complete: chopped,
    enter: (s) => {
      const plot = s.plots.find((p) => p.stage === GROWN);
      if (!plot) return;
      const effort = TREES[plot.tree].chopEffort;
      plot.chop = Math.max(plot.chop, effort - 2.5 * BALANCE.click.chop * chopMult(s));
    },
  },
  // 3. The logs roll into the cart; it waits for "Send now" (CartState.hold) instead of leaving full.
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
  // 4. Warehouse > Sell > SELL on Pine Logs: the first coins, earned.
  { id: 'sell', complete: soldSince },
  // 5. Chop and sell until the 2nd plot is affordable, then buy it.
  { id: 'plot', complete: plotBought },
  // 6. Hire the first worker (earn first if short)...
  { id: 'hire', complete: hired },
  // ...and watch them walk out and chop.
  {
    id: 'watch',
    complete: (s, v, t) =>
      t >= 20 || (t >= 3 && v.screen === 'forest' && s.workers.some((w) => w.task?.kind === 'chop' && w.phase === Phase.WORKING)),
  },
  // 7. Warehouse: AUTO SELL on for Pine Logs.
  { id: 'autosell', complete: (s) => autoSellOn(s, 'pineLog') },
  // 8. "Next goal" card: done when the player taps OK (finalTutorialStep).
  { id: 'final', complete: () => false },
];

export const tutorialActive = (s: GameState) => !s.meta.tutorial.done;
export const currentTutorialStep = (s: GameState): TutorialStepDef | null =>
  tutorialActive(s) ? (TUTORIAL_STEPS[s.meta.tutorial.step] ?? null) : null;

/** The cart's "Send now" button is up: home with logs, and not leaving on its own (full, unless held). */
export const cartHasLogs = (s: GameState) =>
  s.cart.where === 'home' && s.cart.pusher === null && !s.cart.sendNow && cartLoad(s) > 0 && (!cartFull(s) || !!s.cart.hold);

function startStep(s: GameState, now: number) {
  const t = s.meta.tutorial;
  const def = TUTORIAL_STEPS[t.step];
  t.stepAt = now;
  if (t.started >= t.step) return; // resumed after a refresh: no second assist / start event
  t.started = t.step;
  def.enter?.(s);
  emitGameEvent('tutorial_step_start', { step: t.step + 1, id: def.id });
}

/** Begin (or begin again): step 1, counting from now. */
export function startTutorial(s: GameState, now: number) {
  s.meta.tutorial = { ...s.meta.tutorial, step: 0, done: false, skipped: false, started: -1, stepAt: 0, startAt: now, v: TUTORIAL_VERSION, base: snapshot(s) };
  s.cart.hold = false;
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
    if (!def || !def.complete(s, v, (now - t.stepAt) / 1000)) return;
    def.leave?.(s);
    emitGameEvent('tutorial_step_complete', { step: t.step + 1, id: def.id, seconds: Math.round((now - t.stepAt) / 1000) });
    t.step++;
    startStep(s, now);
  }
}

function end(s: GameState) {
  const t = s.meta.tutorial;
  TUTORIAL_STEPS[t.step]?.leave?.(s);
  s.cart.hold = false;
  t.done = true;
}

/** The last step's OK. */
export function finalTutorialStep(s: GameState, now: number) {
  const t = s.meta.tutorial;
  if (t.done || TUTORIAL_STEPS[t.step]?.id !== 'final') return;
  emitGameEvent('tutorial_step_complete', { step: t.step + 1, id: 'final', seconds: Math.round((now - t.stepAt) / 1000) });
  end(s);
  emitGameEvent('tutorial_completed', { seconds: Math.round((now - t.startAt) / 1000) });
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
