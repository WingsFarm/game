import Phaser from 'phaser';
import { GROUND_Y } from '../../config/layout';
import { RESOURCE_BY_ID } from '../../config/resources';
import { gatherProgress } from '../../core/systems/workerSystem';
import { GameState, WorkerState, WorkerTask } from '../../core/types';
import { createVisual, VisualObject } from '../shapes';
import { CARRY_DOT_RADIUS, COLORS, WORKER_HEIGHT, workerVisual } from '../visuals';
import { ProgressBar } from './ProgressBar';

export class WorkerView {
  private body: VisualObject;
  private dot: Phaser.GameObjects.Arc;
  private bar: ProgressBar;
  private lastX: number | null = null;
  /** 1 = facing right, -1 = left. Derived from movement, not stored in game state. */
  facing = 1;

  constructor(scene: Phaser.Scene, workerId: number) {
    this.body = createVisual(scene, workerVisual(workerId), 0, GROUND_Y).setDepth(2);
    this.dot = scene.add.circle(0, 0, CARRY_DOT_RADIUS, 0xffffff).setVisible(false).setDepth(3);
    this.bar = new ProgressBar(scene, 12, 1, COLORS.gatherFill);
  }

  update(state: GameState, w: WorkerState) {
    if (this.lastX !== null && w.x !== this.lastX) this.facing = w.x > this.lastX ? 1 : -1;
    if (w.task === WorkerTask.GATHERING) this.facing = 1; // always stands left of the node
    this.lastX = w.x;

    this.body.setPosition(w.x, GROUND_Y);
    if (this.body instanceof Phaser.GameObjects.Sprite) this.body.setFlipX(this.facing < 0);

    this.dot.setVisible(!!w.carrying);
    if (w.carrying) {
      // Carried item held in front, on the facing side, at hand height.
      this.dot.setFillStyle(RESOURCE_BY_ID[w.carrying.resource]?.color ?? 0xffffff);
      this.dot.setPosition(w.x + this.facing * 7, GROUND_Y - 10);
    }
    this.bar.update(w.x, GROUND_Y - WORKER_HEIGHT - 5, gatherProgress(state, w), w.task === WorkerTask.GATHERING, 1001);
  }

  destroy() {
    this.body.destroy();
    this.dot.destroy();
    this.bar.destroy();
  }
}
