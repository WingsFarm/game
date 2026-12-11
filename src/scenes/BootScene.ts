import Phaser from 'phaser';
import { GameContext } from '../GameContext';
import { Simulation } from '../core/Simulation';
import { installDevTools } from '../devtools';
import { onAppBackground } from '../platform/lifecycle';
import { SaveManager } from '../platform/SaveManager';
import { SPRITESHEETS } from '../render/visuals';

/** Loads sprite sheets and the save, then starts the game. */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  preload() {
    for (const s of SPRITESHEETS) this.load.spritesheet(s.key, s.url, { frameWidth: s.frameWidth, frameHeight: s.frameHeight });
  }

  create() {
    const saves: SaveManager = this.registry.get('saves');
    saves.load().then((state) => {
      const ctx: GameContext = {
        state,
        sim: new Simulation(state),
        saves,
        save: () => void saves.save(state).catch((err) => console.warn('Save failed', err)),
      };
      this.registry.set('ctx', ctx);
      onAppBackground(ctx.save);
      if (import.meta.env.DEV) installDevTools(ctx);
      this.scene.start('Game');
    });
  }
}
