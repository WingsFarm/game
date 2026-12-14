import { BALANCE } from '../config/balance';
import { GROWN, TREES } from '../config/trees';
import { UPGRADE_BY_ID } from '../config/upgrades';
import { finishTutorial } from './city';
import { counter } from './counters';
import { emitGameEvent } from './events';
import { stationsIn } from './GameState';
import { chopMult } from './stats';
import { addStock, pendingOf, stockOf } from './storage';
import { RECIPE_BY_ID } from '../config/recipes';
import { addItems } from './GameState';
import { trayOf } from './systems/stationSystem';
import { getCost } from './systems/upgradeSystem';
import { GameState, Phase } from './types';

/**
 * First-time tutorial (fresh saves only; state in meta.tutorial). A fixed list of steps, each done
 * when the game reaches a state (so a refresh resumes at the right step: finished ones are skipped
 * on the next update). Pure: the view (open screen / sheet) and wall-clock time come in from the
 * overlay (scenes/TutorialScene.ts), which also owns the texts and tap targets.
 *
 * `enter` runs once when a step starts: small assists that keep the whole tour under ~3 minutes
 * (a nearly-chopped first tree, a truck that leaves now, starter coins for the first hire and saw,
 * a few logs / boards if the player is short). Steps never assist twice (meta.tutorial.started).
 */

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
  /** Runs every update while this is the step (assists that keep things moving). */
  tick?: (s: GameState) => void;
}

const has = (s: GameState, res: string, n = 1) => stockOf(s, res) + pendingOf(s, res) >= n;
const felled = (s: GameState) => counter(s, 'fell') > 0 || s.plots.some((p) => p.falls > 0);
const sold = (s: GameState) => s.stats.earned > 0;
export const partsReady = (s: GameState) => has(s, 'leg', 4) && has(s, 'seat') && has(s, 'backrest');
export const chairMade = (s: GameState) => counter(s, 'made:chair') > 0 || has(s, 'chair') || s.city.delivered > 0;
/** A Workbench is making legs. */
export const legsBench = (s: GameState) => stationsIn(s, 'workshop').some((b) => b.recipe === 'leg' && !b.off);
/** A Workbench is set to Chair. */
export const chairBench = (s: GameState) => stationsIn(s, 'workshop').some((b) => b.recipe === 'chair' && !b.off);
export const inStock = (s: GameState, res: string) => stockOf(s, res) > 0;
const delivered = (s: GameState) => s.tutorial.step === 'explain' || s.tutorial.step === 'done';
const claimedAny = (s: GameState) =>
  s.meta.achievements.length > 0 || [...s.meta.missions.daily.tasks, ...s.meta.missions.weekly.tasks].some((t) => t.claimed);

/** Coins at least `n` (the owner chips in). */
const topUpCoins = (s: GameState, n: number) => {
  if (s.coins < n) s.coins = n;
};
const topUpStock = (s: GameState, res: string, n: number) => {
  const short = n - stockOf(s, res) - pendingOf(s, res);
  if (short > 0) addStock(s, res, short);
};

/** Parts of the first chair: part -> count. */
const CHAIR_PARTS: [string, number][] = [['leg', 4], ['seat', 1], ['backrest', 1]];

/**
 * Each part bench gets the boards for what the first chair still needs, straight into its tray
 * (one worker can't carry everything in time, and the leg bench would take every board).
 */
function primeParts(s: GameState) {
  for (const [part, n] of CHAIR_PARTS) {
    const bench = stationsIn(s, 'workshop').find((b) => b.recipe === part && !b.off);
    if (!bench) continue;
    const r = RECIPE_BY_ID[part];
    const batches = Math.ceil(Math.max(0, n - stockOf(s, part) - pendingOf(s, part)) / r.output[part]);
    for (const [res, need] of Object.entries(r.input)) {
      const short = batches * need - trayOf(bench, res);
      if (short > 0) addItems((bench.tray ??= {}), res, short);
    }
  }
}

/** The Chair bench gets its parts carried in at once (from stock, then from the Workshop dock). */
function carryChairParts(s: GameState) {
  const bench = stationsIn(s, 'workshop').find((b) => b.recipe === 'chair' && !b.off);
  if (!bench || bench.job) return;
  const dock = s.buildings.workshop?.dock ?? {};
  for (const [part, n] of CHAIR_PARTS) {
    let short = n - trayOf(bench, part);
    const fromStock = Math.min(short, stockOf(s, part));
    if (fromStock > 0) addStock(s, part, -fromStock);
    short -= fromStock;
    const fromDock = Math.min(short, dock[part] ?? 0);
    if (fromDock > 0) addItems(dock, part, -fromDock);
    if (fromStock + fromDock > 0) addItems((bench.tray ??= {}), part, fromStock + fromDock);
  }
}

export const TUTORIAL_STEPS: TutorialStepDef[] = [
  { id: 'forest', complete: (s, v) => v.screen === 'forest' || felled(s) },
  {
    id: 'chop',
    complete: felled,
    // The first tree is mostly chopped already: 3 taps fell it.
    enter: (s) => {
      const plot = s.plots.find((p) => p.stage === GROWN);
      if (!plot) return;
      const effort = TREES[plot.tree].chopEffort;
      plot.chop = Math.max(plot.chop, effort - 2.5 * BALANCE.click.chop * chopMult(s));
    },
  },
  // Fallen logs roll to the cart on their own (BALANCE.forest.autoCollect); a tap hurries them.
  { id: 'logs', complete: (s, _v, t) => t >= 2 && (has(s, 'pineLog') || sold(s)) },
  {
    id: 'sell',
    complete: (s, _v, t) => t >= 1.5 && sold(s),
    enter: (s) => {
      s.truck.timer = Math.max(s.truck.timer, BALANCE.truck.interval - 1.5);
    },
  },
  { id: 'hire', complete: (s) => s.workers.length > 0, enter: (s) => topUpCoins(s, getCost(s, UPGRADE_BY_ID.hireWorker)) },
  {
    id: 'watch',
    complete: (s, v, t) => t >= 6 || (t >= 3 && v.screen === 'forest' && s.workers.some((w) => w.task?.kind === 'chop' && w.phase === Phase.WORKING)),
  },
  { id: 'sawmill', complete: (s) => stationsIn(s, 'sawmill').length > 0, enter: (s) => topUpCoins(s, getCost(s, UPGRADE_BY_ID.addSaw)) },
  { id: 'planks', complete: (s) => counter(s, 'made:board') > 0 || partsReady(s) || chairMade(s), enter: (s) => topUpStock(s, 'pineLog', 2) },
  // The first Workbench waits switched off: the player sets it to Legs (picking a recipe).
  {
    id: 'legs',
    complete: (s) => legsBench(s) || partsReady(s) || chairMade(s),
    enter: (s) => {
      primeParts(s);
      const b = stationsIn(s, 'workshop')[0];
      if (b && !partsReady(s)) b.off = true;
    },
  },
  { id: 'parts', complete: (s) => partsReady(s) || chairMade(s), enter: primeParts },
  { id: 'chair', complete: chairMade, tick: carryChairParts },
  { id: 'village', complete: delivered },
  { id: 'tasks', complete: claimedAny },
  // The send-off: done when the player taps OK (finalTutorialStep).
  { id: 'final', complete: () => false },
];

export const tutorialActive = (s: GameState) => !s.meta.tutorial.done;
export const currentTutorialStep = (s: GameState): TutorialStepDef | null =>
  tutorialActive(s) ? (TUTORIAL_STEPS[s.meta.tutorial.step] ?? null) : null;

function startStep(s: GameState, now: number) {
  const t = s.meta.tutorial;
  const def = TUTORIAL_STEPS[t.step];
  t.stepAt = now;
  if (t.started >= t.step) return; // resumed after a refresh: no second assist / start event
  t.started = t.step;
  def.enter?.(s);
  emitGameEvent('tutorial_step_start', { step: t.step + 1, id: def.id });
}

/** Advance past every finished step. Call every frame with the view and Date.now(). */
export function updateTutorial(s: GameState, v: TutorialView, now: number) {
  const t = s.meta.tutorial;
  if (t.done) return;
  if (!t.startAt) t.startAt = now;
  if (!t.stepAt || t.started < t.step) startStep(s, now);
  for (let guard = 0; guard < TUTORIAL_STEPS.length; guard++) {
    const def = TUTORIAL_STEPS[t.step];
    if (!def) return;
    def.tick?.(s);
    if (!def.complete(s, v, (now - t.stepAt) / 1000)) return;
    emitGameEvent('tutorial_step_complete', { step: t.step + 1, id: def.id, seconds: Math.round((now - t.stepAt) / 1000) });
    // The Village's own "how orders work" popup is covered by the tutorial: orders start right away.
    if (def.id === 'village') finishTutorial(s);
    t.step++;
    startStep(s, now);
  }
}

/** The last step's OK. */
export function finalTutorialStep(s: GameState, now: number) {
  const t = s.meta.tutorial;
  if (t.done || TUTORIAL_STEPS[t.step]?.id !== 'final') return;
  emitGameEvent('tutorial_step_complete', { step: t.step + 1, id: 'final', seconds: Math.round((now - t.stepAt) / 1000) });
  t.done = true;
  emitGameEvent('tutorial_completed', { seconds: Math.round((now - t.startAt) / 1000) });
}

/** Skip button: the game just carries on from wherever the player is (every step is normal play). */
export function skipTutorial(s: GameState) {
  const t = s.meta.tutorial;
  if (t.done) return;
  emitGameEvent('tutorial_skipped', { step: t.step + 1, id: TUTORIAL_STEPS[t.step]?.id ?? '' });
  t.done = true;
  t.skipped = true;
}

/** One-time tooltips (bird, Bonus Bush...): true the first time only (and records it). */
export function takeHint(s: GameState, id: string): boolean {
  const h = s.meta.tutorial.hints;
  if (h.includes(id)) return false;
  h.push(id);
  return true;
}
