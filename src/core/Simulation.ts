import { BALANCE } from '../config/balance';
import { GameState } from './types';
import { updateNodes } from './systems/nodeSystem';
import { updateWorkers } from './systems/workerSystem';

/**
 * Fixed-timestep driver: the render loop feeds real elapsed time, logic always
 * advances in equal steps, so gameplay is identical at 30, 60 or 144 fps.
 */
export class Simulation {
  readonly step = 1 / BALANCE.tickRate;
  /** Debug fast-forward multiplier. */
  timeScale = 1;
  private accumulator = 0;

  constructor(public state: GameState) {}

  /** @param dt real seconds since last frame */
  update(dt: number) {
    this.accumulator += dt * this.timeScale;
    const maxSteps = BALANCE.maxStepsPerFrame * Math.max(1, Math.ceil(this.timeScale));
    let steps = 0;
    while (this.accumulator >= this.step && steps < maxSteps) {
      this.tick(this.step);
      this.accumulator -= this.step;
      steps++;
    }
    // Dropped behind (hitch / background tab): discard the backlog instead of spiralling.
    if (steps === maxSteps) this.accumulator = 0;
  }

  private tick(dt: number) {
    updateNodes(this.state, dt);
    updateWorkers(this.state, dt);
  }
}
