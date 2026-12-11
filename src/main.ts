import Phaser from 'phaser';
import { pickOrientation, SCREENS } from './config/screens';
import { LocalStorageAdapter } from './platform/localStorageAdapter';
import { SaveManager } from './platform/SaveManager';
import { BootScene } from './scenes/BootScene';
import { GameScene } from './scenes/GameScene';
import { UIScene } from './scenes/UIScene';
import { COLORS } from './render/visuals';
import { watchOrientation } from './screen';

// Platform wiring: swap the adapter here for Steam Cloud / Capacitor builds.
const storage = new LocalStorageAdapter();

// `?reset` in the URL wipes the save (handy while testing).
const params = new URLSearchParams(window.location.search);
if (params.has('reset')) {
  await storage.remove('idle-gatherer-save');
  window.history.replaceState(null, '', window.location.pathname);
}

const saves = new SaveManager(storage);

// Start in the layout matching the window shape; watchOrientation switches it later.
const screen = SCREENS[pickOrientation(window.innerWidth, window.innerHeight)];

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: screen.width,
  height: screen.height,
  // Canvas color outside the world view (portrait UI area). The world camera paints the sky.
  backgroundColor: COLORS.uiPanel,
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
    preBoot: (g) => {
      g.registry.set('saves', saves);
      g.registry.set('screen', screen);
    },
  },
  scene: [BootScene, GameScene, UIScene],
});

watchOrientation(game);

if (import.meta.env.DEV) (window as unknown as { __phaser: Phaser.Game }).__phaser = game;
