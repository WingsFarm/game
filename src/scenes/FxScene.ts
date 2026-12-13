import Phaser from 'phaser';
import { SCREEN } from '../config/screens';
import { onGameEvent } from '../core/events';
import { playSound } from '../platform/sound';
import { layoutCamera } from '../render/resolution';
import { createText } from '../render/text';
import { icon, useArt } from '../render/ui/skin';

/**
 * Feedback overlay above every scene: a diamond floats up with "+N" whenever diamonds are earned
 * (any source), with a sound hook. Never takes input.
 */
export class FxScene extends Phaser.Scene {
  constructor() {
    super('Fx');
  }

  create() {
    layoutCamera(this.cameras.main, { y: 0, h: SCREEN.height });
    const off = onGameEvent((name, data) => {
      if (name === 'diamonds_earned') this.diamondGain(Number(data.amount));
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, off);
  }

  private diamondGain(amount: number) {
    playSound('diamond');
    const x = SCREEN.width / 2;
    const y = SCREEN.height / 2 - 40;
    const gem = useArt(this) ? icon(this, x - 14, y, 'icon_diamond').setScale(2) : this.add.rectangle(x - 14, y, 14, 14, 0x4f9de0).setAngle(45);
    const text = createText(this, x + 2, y, `+${amount}`, '#bfe6f2').setOrigin(0, 0.5);
    gem.setAlpha(0).setScale(useArt(this) ? 1 : 0.5);
    this.tweens.add({ targets: gem, alpha: 1, scale: useArt(this) ? 2 : 1, duration: 220, ease: 'Back.easeOut' });
    this.tweens.add({
      targets: [gem, text],
      y: y - 60,
      alpha: { from: 1, to: 0 },
      delay: 600,
      duration: 900,
      ease: 'Sine.easeIn',
      onComplete: () => {
        gem.destroy();
        text.destroy();
      },
    });
  }
}
