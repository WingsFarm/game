import Phaser from 'phaser';
import { RESOURCE_BY_ID } from '../../config/resources';
import { gatherProgress } from '../../core/systems/workerSystem';
import { GameState, WorkerState, WorkerTask } from '../../core/types';
import { createVisual, VisualObject } from '../shapes';
import { CARRY_DOT_RADIUS, COLORS, WORKER_VISUAL } from '../visuals';
import { ProgressBar } from './ProgressBar';

export class WorkerView {
  private body: VisualObject;
  private dot: Phaser.GameObjects.Arc;
  private bar: ProgressBar;

  constructor(scene: Phaser.Scene) {
    this.body = createVisual(scene, WORKER_VISUAL, 0, 0);
    this.dot = scene.add.circle(0, 0, CARRY_DOT_RADIUS, 0xffffff).setVisible(false);
    this.bar = new ProgressBar(scene, 10, 1, COLORS.gatherFill);
  }

  update(state: GameState, w: WorkerState) {
    this.body.setPosition(w.x, w.y).setDepth(w.y + 0.5);
    this.dot.setVisible(!!w.carrying);
    if (w.carrying) {
      this.dot.setFillStyle(RESOURCE_BY_ID[w.carrying.resource]?.color ?? 0xffffff);
      this.dot.setPosition(w.x, w.y - 11).setDepth(w.y + 0.6);
    }
    const gathering = w.task === WorkerTask.GATHERING;
    this.bar.update(w.x, w.y - 14, gatherProgress(state, w), gathering, 1001);
  }

  destroy() {
    this.body.destroy();
    this.dot.destroy();
    this.bar.destroy();
  }
}
