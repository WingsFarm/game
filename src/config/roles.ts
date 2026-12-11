import { TaskKind } from '../core/types';

export interface RoleDef {
  id: string;
  name: string;
  /** Marker color under the worker's feet. */
  color: number;
  /** Tasks a specialist of this role does (only these, at the specialist bonus). */
  tasks: TaskKind[];
}

export const ROLES: RoleDef[] = [
  { id: 'lumberjack', name: 'Lumberjack', color: 0xd9503f, tasks: ['chop'] },
  { id: 'hauler', name: 'Hauler', color: 0xe8c547, tasks: ['haul'] },
  { id: 'planter', name: 'Planter', color: 0x5fcf5f, tasks: ['replant'] },
  { id: 'carpenter', name: 'Carpenter', color: 0x4f8fe8, tasks: ['operate'] },
  { id: 'assembler', name: 'Assembler', color: 0xb36fe0, tasks: ['assemble'] },
];

export const ROLE_BY_ID: Record<string, RoleDef> = Object.fromEntries(ROLES.map((r) => [r.id, r]));

/** Generalists (unassigned) do every task at normal speed. */
export const GENERALIST_COLOR = 0xdddddd;
export const ALL_TASKS: TaskKind[] = ['chop', 'replant', 'haul', 'operate', 'assemble'];
