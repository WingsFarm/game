import { GameState, WorkerState } from './types';

/**
 * Every worker the player has, at home or away on an expedition (core/expeditions.ts takes a crew out
 * of state.workers for the trip). Beds, hire missions and clothing count all of them; production only
 * ever sees state.workers.
 */
export const awayWorkers = (s: GameState): WorkerState[] => s.expeditions?.runs.flatMap((r) => r.crew) ?? [];
export const awayCount = (s: GameState) => s.expeditions?.runs.reduce((n, r) => n + r.crew.length, 0) ?? 0;
export const crewTotal = (s: GameState) => s.workers.length + awayCount(s);
