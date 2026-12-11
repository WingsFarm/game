import Phaser from 'phaser';
import { BUILDING } from '../../config/layout';
import { createText } from '../text';
import { COLORS } from '../visuals';

/** Static main building / storage on the left. */
export class BuildingView {
  constructor(scene: Phaser.Scene) {
    const { x, y, w, h } = BUILDING;
    scene.add.rectangle(x, y, w, h, COLORS.building).setOrigin(0, 0).setDepth(y + h - 1);
    scene.add.rectangle(x - 4, y - 10, w + 8, 14, COLORS.buildingRoof).setOrigin(0, 0).setDepth(y + h - 1);
    createText(scene, x + w / 2, y + 16, 'STORAGE').setOrigin(0.5, 0).setDepth(y + h);
  }
}
