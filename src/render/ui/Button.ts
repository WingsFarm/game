import Phaser from 'phaser';
import { createText } from '../text';
import { COLORS } from '../visuals';

export interface Button {
  bg: Phaser.GameObjects.Rectangle;
  label: Phaser.GameObjects.Text;
  setEnabled(value: boolean): Button;
  setColor(color: number): Button;
  setVisible(value: boolean): Button;
  destroy(): void;
}

/** Rect + label button, the one button style used everywhere. Coordinates are top-left. */
export function makeButton(scene: Phaser.Scene, x: number, y: number, w: number, h: number, text: string, onPress: () => void): Button {
  let enabled = true;
  let base: number = COLORS.uiButton;
  const bg = scene.add.rectangle(x, y, w, h, base).setOrigin(0, 0).setStrokeStyle(1, 0x000000, 0.35).setInteractive({ useHandCursor: true });
  const label = createText(scene, x + w / 2, y + h / 2, text).setOrigin(0.5, 0.5);
  bg.on('pointerover', () => enabled && bg.setFillStyle(base === COLORS.uiButton ? COLORS.uiButtonHover : base));
  bg.on('pointerout', () => enabled && bg.setFillStyle(base));
  bg.on('pointerdown', () => enabled && onPress());
  const button: Button = {
    bg,
    label,
    setEnabled(value: boolean) {
      if (value === enabled) return button;
      enabled = value;
      bg.setFillStyle(value ? base : COLORS.uiButtonDisabled);
      label.setAlpha(value ? 1 : 0.5);
      return button;
    },
    setColor(color: number) {
      base = color;
      if (enabled) bg.setFillStyle(color);
      return button;
    },
    setVisible(value: boolean) {
      bg.setVisible(value);
      label.setVisible(value);
      return button;
    },
    destroy() {
      bg.destroy();
      label.destroy();
    },
  };
  return button;
}
