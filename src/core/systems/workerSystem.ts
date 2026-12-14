import { BALANCE } from '../../config/balance';
import { HOME_ID, mapDoorX } from '../../config/layout';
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

/**
 * Worker state machine, per task:
 *   chop / replant / operate / assemble: IDLE -> MOVING -> WORKING -> IDLE
 *   haul:                                IDLE -> MOVING -> CARRYING -> DELIVERING -> IDLE
 * Walking happens on the map strip between building doors (`at` = null); arriving enters the building.
 * At night a worker takes no new task: once idle it walks home (HOMEWARD) and sleeps until morning.
 */
export function updateWorkers(state: GameState, dt: number) {
  const baseSpeed = workerSpeed(state);
  for (const w of state.workers) {
    const speed = baseSpeed * gearMult(state, w, 'speed'); // boots
    switch (w.phase) {
      case Phase.IDLE: {
        if (isNight(state)) {
          w.phase = Phase.HOMEWARD;
          break;
        }
        w.task = chooseTask(state, w);
        if (w.task) w.phase = Phase.MOVING;
        break;
      }
      case Phase.HOMEWARD:
        if (walkTo(w, HOME_ID, speed * dt)) w.phase = Phase.SLEEPING;
        break;
      case Phase.SLEEPING:
        break;
      case Phase.MOVING: {
        if (!taskStillValid(state, w)) {
          finish(state, w);
          break;
        }
        if (!walkTo(w, taskBuilding(state, w)!, speed * dt)) break;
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
        if (w.timer > 0) {
          w.timer -= dt;
          break;
        }
        if (walkTo(w, w.task!.to!, speed * dt)) {
          w.phase = Phase.DELIVERING;
          w.timer = 0;
        }
        break;
      }
      case Phase.DELIVERING: {
        w.timer += dt;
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
    // Shop crits work out on average for continuous chopping.
    const effort = BALANCE.worker.chopRate * chopMult(state) * roleMult(w, 'chop') * gearMult(state, w, 'chop') * critAverage(state, critChance(state)) * dt;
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

/** Leave the current building and walk along the map to another's door. Returns true once inside. */
function walkTo(w: WorkerState, building: string, maxDist: number): boolean {
  if (w.at === building) return true;
  w.at = null;
  const tx = mapDoorX(building);
  const dx = tx - w.x;
  if (Math.abs(dx) <= maxDist) {
    w.x = tx;
    w.at = building;
    return true;
  }
  w.x += Math.sign(dx) * maxDist;
  return false;
}
