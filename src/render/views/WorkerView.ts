import Phaser from 'phaser';
import { BALANCE } from '../../config/balance';
import { GROUND_Y } from '../../config/layout';
import { RESOURCE_BY_ID } from '../../config/resources';
import { gatherSpeedMult, workerSpeed } from '../../core/stats';
import { gatherProgress } from '../../core/systems/workerSystem';
import { GameState, WorkerState, WorkerTask } from '../../core/types';
import { createVisual, VisualObject } from '../shapes';
import { CARRY_DOT_RADIUS, COLORS, GATHER_ANIM, WORKER_HEIGHT, WorkerAction, workerAnim, workerLook, workerVisual } from '../visuals';
import { ProgressBar } from './ProgressBar';

/** Which animation a worker shows for its current task. */
function actionFor(state: GameState, w: WorkerState): WorkerAction {
  switch (w.task) {
    case WorkerTask.MOVING_TO_NODE:
      return 'walk';
    case WorkerTask.MOVING_TO_BUILDING:
      return w.carrying ? 'carry' : 'walk';
    case WorkerTask.GATHERING: {
      const node = state.nodes.find((n) => n.id === w.targetNodeId);
      return (node && GATHER_ANIM[node.type]) ?? 'chop';
    }
    default:
      return 'idle';
  }
}

export class WorkerView {
  private body: VisualObject;
  private dot: Phaser.GameObjects.Arc;
  private bar: ProgressBar;
  private look: number;
  private lastX: number | null = null;
  /** 1 = facing right, -1 = left. Derived from movement, not stored in game state. */
  facing = 1;

  constructor(scene: Phaser.Scene, workerId: number) {
    this.look = workerLook(workerId);
    this.body = createVisual(scene, workerVisual(), 0, GROUND_Y).setDepth(2);
    this.dot = scene.add.circle(0, 0, CARRY_DOT_RADIUS, 0xffffff).setVisible(false).setDepth(3);
    this.bar = new ProgressBar(scene, 12, 1, COLORS.gatherFill);
  }

  update(state: GameState, w: WorkerState) {
    if (this.lastX !== null && w.x !== this.lastX) this.facing = w.x > this.lastX ? 1 : -1;
    if (w.task === WorkerTask.GATHERING) this.facing = 1; // always stands left of the node
    this.lastX = w.x;

    this.body.setPosition(w.x, GROUND_Y);
    const played = this.body instanceof Phaser.GameObjects.Sprite ? this.animate(state, w, this.body) : null;

    // The carry animation shows a sack; the colored dot is the fallback when there's no such art.
    const showDot = !!w.carrying && played !== 'carry';
    this.dot.setVisible(showDot);
    if (showDot && w.carrying) {
      // Carried item held in front, on the facing side, at hand height.
      this.dot.setFillStyle(RESOURCE_BY_ID[w.carrying.resource]?.color ?? 0xffffff);
      this.dot.setPosition(w.x + this.facing * 7, GROUND_Y - 10);
    }
    this.bar.update(w.x, GROUND_Y - WORKER_HEIGHT - 5, gatherProgress(state, w), w.task === WorkerTask.GATHERING, 1001);
  }

/** Plays the animation for the worker's task; returns the action shown, or null if the art is missing. */
  private animate(state: GameState, w: WorkerState, sprite: Phaser.GameObjects.Sprite): WorkerAction | null {
    sprite.setFlipX(this.facing < 0);
    const action = actionFor(state, w);
    const key = workerAnim(this.look, action);
    if (!sprite.scene.anims.exists(key)) return null; // global animation (from the Aseprite tags)
    sprite.play({ key, repeat: -1 }, true); // true = keep going if already playing
    // Faster workers step / swing faster, so feet don't slide.
    const walking = action === 'walk' || action === 'carry';
    const swinging = action === 'chop' || action === 'mine';
    sprite.anims.timeScale = walking ? workerSpeed(state) / BALANCE.worker.baseSpeed : swinging ? gatherSpeedMult(state) : 1;
    return action;
  }

  destroy() {
    this.body.destroy();
    this.dot.destroy();
    this.bar.destroy();
  }
}
