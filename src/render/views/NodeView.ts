import Phaser from 'phaser';
import { GROUND_Y } from '../../config/layout';
import { NODE_TYPES } from '../../config/nodes';
import { nodeX } from '../../core/GameState';
import { growthProgress, isReady } from '../../core/systems/nodeSystem';
import { NodeState } from '../../core/types';
import { createVisual, VisualObject } from '../shapes';
import { NODE_VISUALS } from '../visuals';
import { ProgressBar } from './ProgressBar';

/** Fixed height for regrow bars so they line up in a row above the nodes. */
const BAR_Y = GROUND_Y - 44;

export class NodeView {
  private obj: VisualObject | null = null;
  private shownStage = -1;
  private bar: ProgressBar;

  constructor(private scene: Phaser.Scene) {
    this.bar = new ProgressBar(scene, 16, 2);
  }

  update(node: NodeState) {
    const x = nodeX(node);
    if (node.stage !== this.shownStage) {
      // Stage changed: rebuild the visual (later: just swap sprite frame).
      this.obj?.destroy();
      const stageId = NODE_TYPES[node.type].stages[node.stage];
      this.obj = createVisual(this.scene, NODE_VISUALS[node.type][stageId], x, GROUND_Y).setDepth(1);
      this.shownStage = node.stage;
    }
    this.bar.update(x, BAR_Y, growthProgress(node), !isReady(node), 1000);
  }

  destroy() {
    this.obj?.destroy();
    this.bar.destroy();
  }
}
