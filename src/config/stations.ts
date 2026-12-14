import { TaskKind } from '../core/types';

export interface StationTypeDef {
  id: string;
  name: string;
  /** Worker task that operates it (decides which specialists may work here, see roles.ts). */
  task: TaskKind;
  /** Max workers at once (their work adds up). 0 for auto stations. */
  slots: number;
  /** Runs by itself whenever its inputs are in stock; no workers. Taps still add work. */
  auto?: boolean;
  /** true: the player picks the recipe. false: runs the first recipe it has inputs for. */
  choosable: boolean;
  defaultRecipe?: string;
}

export const STATION_TYPES: Record<string, StationTypeDef> = {
  // A worker runs each station (one at a time); a tap adds a moment of work too.
  saw: { id: 'saw', name: 'Saw', task: 'operate', slots: 1, choosable: true, defaultRecipe: 'board' },
  bench: { id: 'bench', name: 'Workbench', task: 'operate', slots: 1, choosable: true, defaultRecipe: 'stool' },
};
