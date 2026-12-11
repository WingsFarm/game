import Phaser from 'phaser';
import { GameContext } from '../GameContext';
import { Simulation } from '../core/Simulation';
import { installDevTools } from '../devtools';
import { onAppBackground } from '../platform/lifecycle';
import { SaveManager } from '../platform/SaveManager';

/** Loads assets (none yet — sprites/spritesheets go in preload) and the save, then starts the game. */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  preload() {
    // Later: this.load.spritesheet('worker', 'assets/worker.png', { frameWidth: 16, frameHeight: 16 });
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
