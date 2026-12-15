import Phaser from 'phaser';
import { BUILDINGS } from './config/buildings';
import { fitScreenHeight, RES, SCREEN } from './config/screens';
import { LocalStorageAdapter } from './platform/localStorageAdapter';
import { SaveManager } from './platform/SaveManager';
import { layoutHeightFor, pixelPerfectZoom } from './render/pixelScale';
import { COLORS } from './render/visuals';
import { startAnalytics } from './platform/analytics';
import { gameBox, setupMobile } from './platform/mobile';
import { registerSW } from 'virtual:pwa-register';
import { BootScene } from './scenes/BootScene';
import { CityScene } from './scenes/CityScene';
import { RegionScene } from './scenes/RegionScene';
import { HudScene } from './scenes/HudScene';
import { MapScene } from './scenes/MapScene';
import { NightScene } from './scenes/NightScene';
import { PlotsScene } from './scenes/PlotsScene';
import { ProcessorScene } from './scenes/ProcessorScene';
import { WarehouseScene } from './scenes/WarehouseScene';
import { ShopScene } from './scenes/ShopScene';
import { TasksScene } from './scenes/TasksScene';
import { CollectionScene } from './scenes/CollectionScene';
import { TutorialScene } from './scenes/TutorialScene';
import { BushFrenzyScene } from './scenes/BushFrenzyScene';
import { HouseScene } from './scenes/HouseScene';
import { GiantScene } from './scenes/GiantScene';
import { FxScene } from './scenes/FxScene';
import { SettingsScene } from './scenes/SettingsScene';
import { NotifAskScene } from './scenes/NotifAskScene';
import { PrestigeScene } from './scenes/PrestigeScene';
import { EventScene } from './scenes/EventScene';
import { startClockSync } from './platform/clock';
import { applyStoredOverrides } from './admin/overrides';
import { initAdminAccess } from './admin/access';

setupMobile();
// Offline play + home-screen app (production builds only; vite-plugin-pwa). Registered once the game
// runs, so the first visit's precache download doesn't compete with the game's own loading. Failures
// (offline launch, flaky network: "An unknown error occurred when fetching the script") are expected
// for an offline-capable game and only mean "check for an update next time".
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const register = () =>
    registerSW({
      immediate: true,
      onRegisterError: (err: unknown) => console.info('Service worker not updated this time:', err instanceof Error ? err.message : err),
    });
  const whenIdle = () => ('requestIdleCallback' in window ? window.requestIdleCallback(() => register(), { timeout: 4000 }) : setTimeout(register, 1500));
  const afterReady = () => (navigator.onLine === false ? window.addEventListener('online', () => whenIdle(), { once: true }) : whenIdle());
  // 'game-ready' is marked by BootScene when the HUD starts.
  const poll = () => (performance.getEntriesByName('game-ready').length ? afterReady() : setTimeout(poll, 500));
  poll();
} else if (import.meta.env.DEV && 'serviceWorker' in navigator) {
  // A service worker left on this origin by a production preview would keep checking /sw.js, which
  // the dev server answers with index.html, and fail ("An unknown error occurred when fetching the
  // script") while serving stale files. Dev never uses one: remove it.
  void navigator.serviceWorker.getRegistrations().then((regs) => regs.forEach((r) => void r.unregister()));
}

// Taller phones get a taller layout instead of black bars (before any scene is created). Sized to the
// #game box, which leaves out the notch and home-indicator areas.
// ADMIN: this device's balance overrides (admin panel), before anything reads the balance.
applyStoredOverrides();

const box0 = gameBox();
fitScreenHeight(layoutHeightFor(SCREEN.width, RES, box0.w, box0.h, window.devicePixelRatio || 1));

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
// Timed events run on the server's clock where it can be reached.
startClockSync();

/** One screen scene per building, picked by building kind; scene key = building id. */
const buildingScenes = Object.values(BUILDINGS).map((b) =>
  b.kind === 'plots' ? new PlotsScene(b.id) : b.kind === 'processor' ? new ProcessorScene(b.id) : new WarehouseScene(b.id),
);

const GAME_W = SCREEN.width * RES;
const GAME_H = SCREEN.height * RES;
const zoomForWindow = () => {
  const { w, h } = gameBox();
  return pixelPerfectZoom(GAME_W, GAME_H, w, h, window.devicePixelRatio || 1);
};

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
  // Hud draws above whichever screen scene is running; the first-time tutorial overlay is above everything.
  scene: [BootScene, new MapScene(), new CityScene(), new RegionScene(), ...buildingScenes, new ShopScene(), new TasksScene(), new CollectionScene(), new HouseScene(), new PrestigeScene(), new EventScene(), new GiantScene(), HudScene, NightScene, FxScene, new BushFrenzyScene(), SettingsScene, NotifAskScene, new TutorialScene()],
});

const rezoom = () => game.scale.setZoom(zoomForWindow());
window.addEventListener('resize', rezoom);
// Phones resize the visual viewport (browser bars, rotation) without always firing window resize.
window.visualViewport?.addEventListener('resize', rezoom);

if (import.meta.env.DEV) (window as unknown as { __phaser: Phaser.Game }).__phaser = game;

// ADMIN panel: ?admin (or 5 taps on the build label) + PIN.
initAdminAccess(game, params.has('admin'));
