import Phaser from 'phaser';
import { GameContext } from '../GameContext';
import { Simulation } from '../core/Simulation';
import { installDevTools } from '../devtools';
import { applyOfflineProgress, awaySeconds } from '../core/offline';
import { onAppBackground } from '../platform/lifecycle';
import { SaveManager } from '../platform/SaveManager';
import { USE_PLACEHOLDERS } from '../config/art';
import { PIXEL_FONT } from '../render/text';
import { GIANT_ATLAS, HOUSE_ATLAS, MAP_ATLAS, PROPS_ATLAS, UI_ATLAS } from '../render/ui/skin';
import { CHARS_ATLAS } from '../render/characters';
import { ASEPRITE_SHEETS, SPRITESHEETS, STATION_ART } from '../render/visuals';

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
      this.load.atlas(PROPS_ATLAS.key, PROPS_ATLAS.png, PROPS_ATLAS.json);
      this.load.atlas(MAP_ATLAS.key, MAP_ATLAS.png, MAP_ATLAS.json);
      this.load.atlas(HOUSE_ATLAS.key, HOUSE_ATLAS.png, HOUSE_ATLAS.json);
      this.load.atlas(GIANT_ATLAS.key, GIANT_ATLAS.png, GIANT_ATLAS.json);
      this.load.atlas(CHARS_ATLAS.key, CHARS_ATLAS.png, CHARS_ATLAS.json);
    }
  }

  create() {
    // Aseprite tags -> global animations (e.g. 'w12_walk').
    for (const s of ASEPRITE_SHEETS) this.anims.createFromAseprite(s.key);
    // Station machine animations from props frames (e.g. the spinning saw blade).
    if (this.textures.exists(PROPS_ATLAS.key)) {
      for (const art of Object.values(STATION_ART)) {
        if (!art.spin || this.anims.exists(art.spin.anim)) continue;
        this.anims.create({ key: art.spin.anim, frames: art.spin.frames.map((frame) => ({ key: PROPS_ATLAS.key, frame })), frameRate: art.spin.fps, repeat: -1 });
      }
    }

    const saves: SaveManager = this.registry.get('saves');
    saves.load().then((state) => {
      // Catch up on time spent away; HudScene shows the "While you were away" popup.
      const report = applyOfflineProgress(state, awaySeconds(state.savedAt, Date.now()));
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
      // Above the HUD: the "new day" bar while everyone sleeps.
      this.scene.launch('Night');
      this.scene.launch('Fx');
    });
  }
}
