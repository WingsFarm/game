import Phaser from 'phaser';
import { BUILDINGS } from './config/buildings';
import { fitScreenHeight, RES, SCREEN } from './config/screens';
import { LocalStorageAdapter } from './platform/localStorageAdapter';
import { SaveManager } from './platform/SaveManager';
import { layoutHeightFor, pixelPerfectZoom } from './render/pixelScale';
import { COLORS } from './render/visuals';
import { startAnalytics } from './platform/analytics';
import { BootScene } from './scenes/BootScene';
import { CityScene, RegionScene } from './scenes/CityScene';
import { HudScene } from './scenes/HudScene';
import { MapScene } from './scenes/MapScene';
import { NightScene } from './scenes/NightScene';
import { PlotsScene } from './scenes/PlotsScene';
import { ProcessorScene } from './scenes/ProcessorScene';
import { WarehouseScene } from './scenes/WarehouseScene';
import { ShopScene } from './scenes/ShopScene';
import { HouseScene } from './scenes/HouseScene';
import { GiantScene } from './scenes/GiantScene';
import { FxScene } from './scenes/FxScene';

// Taller phones get a taller layout instead of black bars (before any scene is created).
fitScreenHeight(layoutHeightFor(SCREEN.width, RES, window.innerWidth, window.innerHeight, window.devicePixelRatio || 1));

// Platform wiring: swap the adapter here for Steam Cloud / Capacitor builds.
const storage = new LocalStorageAdapter();

// `?reset` in the URL wipes the save (handy while testing).
const params = new URLSearchParams(window.location.search);
if (params.has('reset')) {
  await storage.remove('idle-gatherer-save');
  window.history.replaceState(null, '', window.location.pathname);
}

const saves = new SaveManager(storage);
startAnalytics();

/** One screen scene per building, picked by building kind; scene key = building id. */
const buildingScenes = Object.values(BUILDINGS).map((b) =>
  b.kind === 'plots' ? new PlotsScene(b.id) : b.kind === 'processor' ? new ProcessorScene(b.id) : new WarehouseScene(b.id),
);

const GAME_W = SCREEN.width * RES;
const GAME_H = SCREEN.height * RES;
const zoomForWindow = () => pixelPerfectZoom(GAME_W, GAME_H, window.innerWidth, window.innerHeight, window.devicePixelRatio || 1);

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: GAME_W,
  height: GAME_H,
  backgroundColor: COLORS.uiPanel,
  pixelArt: true,
  roundPixels: true,
  scale: {
    // Fixed 540x960 canvas (360x640 layout x RES), zoomed to whole device pixels where possible (see render/pixelScale.ts).
    mode: Phaser.Scale.NONE,
    zoom: zoomForWindow(),
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  render: {
    // Hard-edged triangle shapes match the pixel-art look better than v4.3's smooth SDF shapes.
    sdfShapes: false,
  },
  callbacks: {
    preBoot: (g) => g.registry.set('saves', saves),
  },
  // Hud is last so it draws above whichever screen scene is running.
  scene: [BootScene, new MapScene(), new CityScene(), new RegionScene(), ...buildingScenes, new ShopScene(), new HouseScene(), new GiantScene(), HudScene, NightScene, FxScene],
});

window.addEventListener('resize', () => game.scale.setZoom(zoomForWindow()));

if (import.meta.env.DEV) (window as unknown as { __phaser: Phaser.Game }).__phaser = game;
