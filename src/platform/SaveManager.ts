import { createInitialState, SAVE_VERSION } from '../core/GameState';
import { NODE_TYPES } from '../config/nodes';
import { NODE_SLOTS } from '../config/layout';
import { GameState } from '../core/types';
import { StorageAdapter } from './StorageAdapter';

const SAVE_KEY = 'idle-gatherer-save';

export class SaveManager {
  /** Set while resetting so a late autosave can't resurrect the old state. */
  private disabled = false;

  constructor(private storage: StorageAdapter) {}

  /** Returns the saved state, or a fresh one if there is no (usable) save. */
  async load(): Promise<GameState> {
    try {
      const raw = await this.storage.load(SAVE_KEY);
      if (raw) return migrate(JSON.parse(raw));
    } catch (err) {
      console.warn('Save could not be loaded, starting fresh.', err);
    }
    return createInitialState();
  }

  async save(state: GameState): Promise<void> {
    if (this.disabled) return;
    await this.storage.save(SAVE_KEY, JSON.stringify(state));
  }

  async clear(): Promise<void> {
    this.disabled = true;
    await this.storage.remove(SAVE_KEY);
  }
}

/**
 * Bring an older/partial save up to the current shape. Merging onto a fresh state means
 * newly added resources/upgrades in config just appear with default values.
 */
function migrate(saved: Partial<GameState>): GameState {
  const fresh = createInitialState();
  if (typeof saved !== 'object' || saved === null) return fresh;
  // v1 was the top-down layout (2D positions, different slots): not convertible, start fresh.
  if ((saved.version ?? 0) < 2) return fresh;
  return {
    version: SAVE_VERSION,
    resources: { ...fresh.resources, ...saved.resources },
    upgrades: { ...fresh.upgrades, ...saved.upgrades },
    // Drop nodes whose type or slot no longer exists in config.
    nodes: Array.isArray(saved.nodes)
      ? saved.nodes.filter((n) => NODE_TYPES[n.type] && n.slot < (NODE_SLOTS[n.type]?.length ?? 0))
      : fresh.nodes,
    workers: Array.isArray(saved.workers) ? saved.workers : fresh.workers,
    nextId: saved.nextId ?? fresh.nextId,
  };
}
