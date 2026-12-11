import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from './config/layout';
import { LocalStorageAdapter } from './platform/localStorageAdapter';
import { SaveManager } from './platform/SaveManager';
import { BootScene } from './scenes/BootScene';
import { GameScene } from './scenes/GameScene';
import { UIScene } from './scenes/UIScene';
import { COLORS } from './render/visuals';

// Platform wiring: swap the adapter here for Steam Cloud / Capacitor builds.
const storage = new LocalStorageAdapter();

// `?reset` in the URL wipes the save (handy while testing).
const params = new URLSearchParams(window.location.search);
if (params.has('reset')) {
  await storage.remove('idle-gatherer-save');
  window.history.replaceState(null, '', window.location.pathname);
}

const saves = new SaveManager(storage);

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: GAME_WIDTH,
  height: GAME_HEIGHT,
  backgroundColor: COLORS.background,
  pixelArt: true,
  roundPixels: true,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  render: {
    // Hard-edged triangle shapes match the pixel-art look better than v4.3's smooth SDF shapes.
    sdfShapes: false,
  },
  callbacks: {
    preBoot: (game) => game.registry.set('saves', saves),
  },
  scene: [BootScene, GameScene, UIScene],
});
