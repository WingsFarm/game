import Phaser from 'phaser';
import { NODE_TYPES } from '../../config/nodes';
import { nodePosition } from '../../core/GameState';
import { growthProgress, isReady } from '../../core/systems/nodeSystem';
import { NodeState } from '../../core/types';
import { createVisual, VisualObject } from '../shapes';
import { NODE_VISUALS } from '../visuals';
import { ProgressBar } from './ProgressBar';

export class NodeView {
  private obj: VisualObject | null = null;
  private shownStage = -1;
  private bar: ProgressBar;

  constructor(private scene: Phaser.Scene) {
    this.bar = new ProgressBar(scene, 20, 2);
  }

  update(node: NodeState) {
    const p = nodePosition(node);
    if (node.stage !== this.shownStage) {
      // Stage changed: rebuild the visual (later: just swap sprite frame).
      this.obj?.destroy();
      const stageId = NODE_TYPES[node.type].stages[node.stage];
      this.obj = createVisual(this.scene, NODE_VISUALS[node.type][stageId], p.x, p.y);
      this.obj.setDepth(p.y);
      this.shownStage = node.stage;
    }
    this.bar.update(p.x, p.y - 28, growthProgress(node), !isReady(node), 1000);
  }

  destroy() {
    this.obj?.destroy();
    this.bar.destroy();
  }
}
