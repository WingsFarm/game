import { BALANCE } from '../../config/balance';
import { FOREST, GIANT_CREW_X, HOME_ID, interiorDockX, interiorSlotX, PLOT_SLOTS, WAREHOUSE } from '../../config/layout';
import { SCREEN } from '../../config/screens';
import { stationSlots, STORAGE_ID } from '../../config/buildings';
import { GROWN, STUMP } from '../../config/trees';
import { STATION_TYPES } from '../../config/stations';
import { findStation } from '../GameState';
import { chopMult, roleMult, workerSpeed } from '../stats';
import { GameState, Phase, WorkerState } from '../types';
import { isNight } from './daySystem';
import { deliver, takeFrom } from './logistics';
import { canRun } from './stationSystem';
import { chooseTask, releaseTask, taskBuilding } from './taskSystem';
import { chopPlot, replantPlot } from './treeSystem';
import { gearMult } from '../gear';
import { count } from '../counters';
import { critAverage, critChance } from '../modifiers';
import { giantPlayable } from '../giant';
import { CART_BUILDING, CART_DEST, cartDropSpot, cartHomeSpot, departCart, parkCart, pushSpeed, unloadCart, updateCart } from './cartSystem';
import { insideDoor, walkTo as walk } from './walking';

/**
 * Worker state machine, per task:
 *   chop / replant / operate / assemble: IDLE -> MOVING -> WORKING -> IDLE
 *   haul:                                IDLE -> MOVING -> CARRYING -> DELIVERING -> IDLE
 *   cart:  IDLE -> MOVING (to the cart) -> CARRYING (push out) -> DELIVERING (unload) -> CARRYING (back) -> IDLE
 * Walking (core/systems/walking.ts) crosses each screen to its door edge, the map strip between doors,
 * then the next screen to the spot: nobody teleports, and every leg takes time even off screen.
 * At night a worker takes no new task: once idle it walks home (HOMEWARD) and sleeps until morning.
 */
export function updateWorkers(state: GameState, dt: number) {
  updateCart(state, dt);
  const baseSpeed = workerSpeed(state);
  for (const w of state.workers) {
    const speed = baseSpeed * gearMult(state, w, 'speed'); // pants
    switch (w.phase) {
      case Phase.IDLE: {
        w.walking = false;
        if (isNight(state)) {
          w.phase = Phase.HOMEWARD;
          break;
        }
        w.task = chooseTask(state, w);
        if (w.task) w.phase = Phase.MOVING;
        break;
      }
      case Phase.HOMEWARD:
        if (walk(state, w, HOME_ID, undefined, speed, dt)) w.phase = Phase.SLEEPING;
        break;
      case Phase.SLEEPING:
        break;
      case Phase.MOVING: {
        if (!taskStillValid(state, w)) {
          finish(state, w);
          break;
        }
        const to = taskBuilding(state, w)!;
        if (!walk(state, w, to, insideSpot(state, w, to), speed, dt)) break;
        if (w.task!.kind === 'cart') {
          departCart(state, w.id);
          w.task!.leg = 'out';
          w.phase = Phase.CARRYING;
          break;
        }
        if (w.task!.kind === 'haul') {
          const t = w.task!;
          const n = takeFrom(state, t.from!, t.resource!, t.amount ?? 0);
          if (n <= 0) {
            finish(state, w);
            break;
          }
          w.carrying = { resource: t.resource!, amount: n };
          w.phase = Phase.CARRYING;
          w.timer = BALANCE.worker.pickupTime; // stays at the pile for a moment, then walks
        } else {
          w.phase = Phase.WORKING;
          w.timer = 0;
        }
        break;
      }
      case Phase.WORKING:
        work(state, w, dt);
        break;
      case Phase.CARRYING: {
        if (w.task!.kind === 'cart') {
          const out = w.task!.leg === 'out';
          const to = out ? CART_DEST : CART_BUILDING;
          if (!walk(state, w, to, out ? cartDropSpot() : cartHomeSpot(), pushSpeed(state) * (speed / baseSpeed), dt)) break;
          if (out) {
            w.phase = Phase.DELIVERING;
            w.timer = 0;
          } else {
            parkCart(state);
            w.task = null; // parked: nothing left to release
            finish(state, w);
          }
          break;
        }
        if (w.timer > 0) {
          w.timer -= dt;
          break;
        }
        const to = w.task!.to!;
        if (walk(state, w, to, insideSpot(state, w, to), speed, dt)) {
          w.phase = Phase.DELIVERING;
          w.timer = 0;
        }
        break;
      }
      case Phase.DELIVERING: {
        w.timer += dt;
        if (w.task!.kind === 'cart') {
          if (w.timer >= BALANCE.cart.unloadTime) {
            unloadCart(state);
            w.task!.leg = 'back';
            w.phase = Phase.CARRYING;
            w.timer = 0;
          }
          break;
        }
        if (w.timer >= BALANCE.worker.depositTime) {
          if (w.carrying) deliver(state, w.task!.to!, w.carrying.resource, w.carrying.amount, w.task!.toStation);
          w.carrying = null;
          finish(state, w);
        }
        break;
      }
    }
  }
}

function work(state: GameState, w: WorkerState, dt: number) {
  const t = w.task!;
  if (!taskStillValid(state, w)) {
    finish(state, w);
    return;
  }
  if (t.kind === 'chop') {
    const plot = state.plots.find((p) => p.id === t.plotId)!;
    // One swing every BALANCE.worker.swing seconds; each lands that much effort at once (the axe hits
    // when the timer wraps, matching the animation). Shop crits work out on average.
    w.timer += dt;
    const swing = BALANCE.worker.swing;
    if (w.timer < swing) return;
    w.timer -= swing;
    const effort = BALANCE.worker.chopRate * chopMult(state) * roleMult(w, 'chop') * gearMult(state, w, 'chop') * critAverage(state, critChance(state)) * swing;
    if (chopPlot(plot, effort)) {
      count(state, 'fell');
      finish(state, w);
    }
  } else if (t.kind === 'replant') {
    const plot = state.plots.find((p) => p.id === t.plotId)!;
    if (replantPlot(plot, (dt / BALANCE.worker.replantTime) * roleMult(w, 'replant'))) finish(state, w);
  }
  // operate / assemble: the station system does the work while this worker is WORKING there.
  // giant: core/giant.ts deals the crew's damage while they are WORKING at its base.
}

/** The target may have changed under the worker (a tap felled the tree, a station ran dry...). */
function taskStillValid(state: GameState, w: WorkerState): boolean {
  const t = w.task;
  if (!t) return false;
  if (t.kind === 'chop') return state.plots.some((p) => p.id === t.plotId && p.stage === GROWN);
  if (t.kind === 'replant') return state.plots.some((p) => p.id === t.plotId && p.stage === STUMP);
  if (t.kind === 'giant') return w.role === 'giant' && giantPlayable(state);
  if (t.stationId) {
    const st = findStation(state, t.stationId);
    // Auto stations need nobody (a worker from an older save leaves).
    return !!st && !STATION_TYPES[st.type].auto && canRun(state, st);
  }
  return true;
}

function finish(state: GameState, w: WorkerState) {
  releaseTask(state, w);
  w.task = null;
  w.phase = Phase.IDLE;
  w.timer = 0;
}

/**
 * Where a worker stands inside a building for its task (local x on that screen's ground line), from
 * the screens' layout. undefined = anywhere (just inside the door). The screens may place the worker
 * a little differently once arrived (a station on an upper floor); the walk there is what's simulated.
 */
function insideSpot(state: GameState, w: WorkerState, building: string): number | undefined {
  const door = insideDoor(building);
  if (door === undefined) return undefined;
  const t = w.task;
  if (!t) return undefined;
  if (t.kind === 'cart') return building === CART_BUILDING ? cartHomeSpot() : cartDropSpot();
  if (t.plotId !== undefined) {
    const plot = state.plots.find((p) => p.id === t.plotId);
    return plot ? PLOT_SLOTS[plot.slot].x + FOREST.standDX : undefined;
  }
  if (t.kind === 'giant') return GIANT_CREW_X[w.id % GIANT_CREW_X.length];
  if (t.stationId && !(t.kind === 'haul' && building === STORAGE_ID)) {
    const st = findStation(state, t.stationId);
    if (!st || st.building !== building) return interiorDockX + 16;
    const slots = stationSlots(building);
    const col = slots.slice(0, st.slot).filter((o) => o.floor === slots[st.slot].floor).length;
    return interiorSlotX(SCREEN.width, col) - 30;
  }
  if (building === STORAGE_ID) return WAREHOUSE.dropX;
  if (t.kind === 'haul') return interiorDockX + 16;
  return undefined;
}
