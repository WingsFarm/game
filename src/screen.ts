import Phaser from 'phaser';
import { pickOrientation, ScreenLayout, SCREENS } from './config/screens';

/** Current screen layout. Scenes listen to `changedata-screen` on the registry to relayout. */
export const getScreen = (scene: Phaser.Scene): ScreenLayout => scene.registry.get('screen');

/**
 * Switch between portrait/landscape layouts when the parent element changes shape.
 * Uses the Scale Manager's parent size, so it works the same in browser, Electron and Capacitor.
 */
export function watchOrientation(game: Phaser.Game) {
  let switching = false;
  game.scale.on(Phaser.Scale.Events.RESIZE, () => {
    // setGameSize() below emits RESIZE again synchronously; ignore that nested call.
    if (switching) return;
    const { width, height } = game.scale.parentSize;
    if (width <= 0 || height <= 0) return;
    const next = SCREENS[pickOrientation(width, height)];
    const current: ScreenLayout = game.registry.get('screen');
    if (next.orientation === current.orientation) return;
    switching = true;
    try {
      game.scale.setGameSize(next.width, next.height);
    } finally {
      switching = false;
    }
    game.registry.set('screen', next); // fires 'changedata-screen' -> scenes relayout
  });
}
