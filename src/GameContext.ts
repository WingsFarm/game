import Phaser from 'phaser';
import { Simulation } from './core/Simulation';
import { GameState } from './core/types';
import { SaveManager } from './platform/SaveManager';

/** Shared by all scenes via the Phaser registry. */
export interface GameContext {
  state: GameState;
  sim: Simulation;
  saves: SaveManager;
  save(): void;
}

export const getContext = (scene: Phaser.Scene): GameContext => scene.registry.get('ctx');
