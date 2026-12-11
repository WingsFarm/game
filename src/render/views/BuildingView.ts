import Phaser from 'phaser';
import { BUILDING, GROUND_Y } from '../../config/layout';
import { createText } from '../text';
import { COLORS } from '../visuals';

/** Static main building / storage on the left, standing on the ground. */
export class BuildingView {
  constructor(scene: Phaser.Scene) {
    const { x, w, h } = BUILDING;
    const top = GROUND_Y - h;
    scene.add.rectangle(x, top, w, h, COLORS.building).setOrigin(0, 0);
    scene.add.rectangle(x - 4, top - 10, w + 8, 14, COLORS.buildingRoof).setOrigin(0, 0);
    scene.add.rectangle(x + w - 22, GROUND_Y - 28, 16, 28, COLORS.buildingRoof).setOrigin(0, 0); // door
    createText(scene, x + w / 2, top + 16, 'STORAGE').setOrigin(0.5, 0);
  }
}
