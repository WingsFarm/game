import Phaser from 'phaser';
import { layoutPoint } from '../resolution';

/** HudScene publishes a hit test so taps under the top bar / nav / sheets / popup are ignored. */
export function isBlocked(scene: Phaser.Scene, p: Phaser.Input.Pointer): boolean {
  const blocks = scene.registry.get('uiBlocks') as ((x: number, y: number) => boolean) | undefined;
  const { x, y } = layoutPoint(p);
  return !!blocks?.(x, y);
}

/**
 * Tap handler for world objects: fires on release if the pointer didn't drag (scroll) and
 * isn't over the UI. Works the same for mouse and touch.
 */
export function onTap<T extends Phaser.GameObjects.GameObject>(obj: T, fn: () => void): T {
  obj.setInteractive({ useHandCursor: true });
  obj.on('pointerup', (p: Phaser.Input.Pointer) => {
    if (p.getDistance() > 8 || isBlocked(obj.scene, p)) return;
    fn();
  });
  return obj;
}
