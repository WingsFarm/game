import Phaser from 'phaser';
import { GameContext } from '../GameContext';
import { Simulation } from '../core/Simulation';
import { installDevTools } from '../devtools';
import { applyOfflineProgress } from '../core/offline';
import { onAppBackground } from '../platform/lifecycle';
import { SaveManager } from '../platform/SaveManager';
import { USE_PLACEHOLDERS } from '../config/art';
import { PIXEL_FONT } from '../render/text';
import { UI_ATLAS } from '../render/ui/skin';
import { ASEPRITE_SHEETS, SPRITESHEETS } from '../render/visuals';

/** Loads sprite sheets and the save, then starts the game. */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  preload() {
    for (const s of SPRITESHEETS) this.load.spritesheet(s.key, s.url, { frameWidth: s.frameWidth, frameHeight: s.frameHeight });
    for (const s of ASEPRITE_SHEETS) this.load.aseprite(s.key, s.png, s.json);
    // UI kit atlas (ART_UI.md). Skipped with placeholders; if it fails to load the UI falls back to shapes.
    if (!USE_PLACEHOLDERS) {
      this.load.atlas(UI_ATLAS.key, UI_ATLAS.png, UI_ATLAS.json);
      this.load.bitmapFont(PIXEL_FONT.key, PIXEL_FONT.png, PIXEL_FONT.fnt);
    }
  }

  create() {
    // Aseprite tags -> global animations (e.g. 'w12_walk').
    for (const s of ASEPRITE_SHEETS) this.anims.createFromAseprite(s.key);

    const saves: SaveManager = this.registry.get('saves');
    saves.load().then((state) => {
      // Catch up on time spent away; HudScene shows the "While you were away" popup.
      const report = applyOfflineProgress(state, (Date.now() - state.savedAt) / 1000);
      this.registry.set('offlineReport', report);
      const ctx: GameContext = {
        state,
        sim: new Simulation(state),
        saves,
        save: () => void saves.save(state).catch((err) => console.warn('Save failed', err)),
      };
      this.registry.set('ctx', ctx);
      onAppBackground(ctx.save);
      if (import.meta.env.DEV) installDevTools(ctx);
      this.scene.start('Hud');
    });
  }
}
