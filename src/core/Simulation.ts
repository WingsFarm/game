import { updateLimits } from './limits';
import { BALANCE } from '../config/balance';
import { updateBoost } from './birds';
import { updateBigOrder } from './bigOrder';
import { updateCity } from './city';
import { updateDay } from './systems/daySystem';
import { updateWeather } from './systems/weatherSystem';
import { updateStations } from './systems/stationSystem';
import { updateTrees } from './systems/treeSystem';
import { updateTruck } from './systems/truckSystem';
import { updateWorkers } from './systems/workerSystem';
import { updateGiant } from './giant';
import { updateGoals } from './goals';
import { autoCollectLogs } from './systems/logistics';
import { GameState } from './types';
import { updateTutorialWork } from './tutorial';
import { updateExpeditions } from './expeditions';

/** One step of game logic. Used by the live fixed-timestep loop, offline catch-up and the dev bot. */
export function stepWorld(state: GameState, dt: number) {
  updateDay(state, dt);
  updateWeather(state, dt);
  updateTrees(state, dt);
  autoCollectLogs(state, dt);
  updateStations(state, dt);
  updateTutorialWork(state, dt);
  updateWorkers(state, dt);
  updateTruck(state, dt);
  updateGiant(state, dt);
  updateBoost(state, dt);
  updateCity(state, dt);
  updateBigOrder(state, dt);
  updateExpeditions(state, dt);
  updateGoals(state);
  updateLimits(state);
}

/**
 * Fixed-timestep driver: the render loop feeds real elapsed time, logic always
 * advances in equal steps, so gameplay is identical at 30, 60 or 144 fps.
 */
export class Simulation {
  readonly step = 1 / BALANCE.tickRate;
  /** Debug fast-forward multiplier. */
  timeScale = 1;
  /** Game seconds simulated so far this session (for rate sampling). */
  time = 0;
  private accumulator = 0;

  constructor(public state: GameState) {}

  /** @param dt real seconds since last frame */
  update(dt: number) {
    this.accumulator += dt * this.timeScale;
    const maxSteps = BALANCE.maxStepsPerFrame * Math.max(1, Math.ceil(this.timeScale));
    let steps = 0;
    while (this.accumulator >= this.step && steps < maxSteps) {
      stepWorld(this.state, this.step);
      this.time += this.step;
      this.accumulator -= this.step;
      steps++;
    }
    // Dropped behind (hitch): discard the backlog instead of spiralling. Long absences use offline catch-up.
    if (steps === maxSteps) this.accumulator = 0;
  }
}
