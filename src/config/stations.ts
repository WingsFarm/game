import { TaskKind } from '../core/types';
import { BALANCE } from './balance';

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

const S = BALANCE.stations.slots;

export const STATION_TYPES: Record<string, StationTypeDef> = {
  saw: { id: 'saw', name: 'Saw', task: 'operate', slots: 0, auto: true, choosable: true, defaultRecipe: 'board' },
  part: { id: 'part', name: 'Part Bench', task: 'operate', slots: S.part, choosable: true, defaultRecipe: 'leg' },
  assembly: { id: 'assembly', name: 'Assembly', task: 'assemble', slots: S.assembly, choosable: true, defaultRecipe: 'chair' },
};
