import { BALANCE } from '../../config/balance';
import { GameState, Phase } from '../types';
import { rollTomorrow, startDayWeather } from './weatherSystem';

const D = BALANCE.day;

/**
 * Advance the day clock: daylight -> night (workers walk home) -> sleep (the new-day bar) -> next day.
 * Pure state, so offline catch-up runs the same cycle.
 */
export function updateDay(state: GameState, dt: number) {
  const day = state.day;
  day.time += dt;
  if (day.phase === 'day') {
    if (day.time >= D.length) {
      setPhase(state, 'night');
      rollTomorrow(state);
    }
  } else if (day.phase === 'night') {
    if (day.time >= D.nightMax || state.workers.every((w) => w.phase === Phase.SLEEPING)) setPhase(state, 'sleep');
  } else if (day.time >= D.sleepTime) {
    setPhase(state, 'day');
    day.count++;
    startDayWeather(state);
    // Wake up: sleepers (and anyone still on the way home) start the day from where they are.
    for (const w of state.workers) if (w.phase === Phase.SLEEPING || w.phase === Phase.HOMEWARD) w.phase = Phase.IDLE;
  }
}

function setPhase(state: GameState, phase: GameState['day']['phase']) {
  state.day.phase = phase;
  state.day.time = 0;
}

/** True from dusk until morning: no new tasks, workers head home. */
export const isNight = (state: GameState) => state.day.phase !== 'day';

/**
 * 0..1 position of the sun / moon for the renderer: 0 = sunrise, 1 = sunset during the day;
 * night and sleep share one 0..1 span for the moon.
 */
export function dayProgress(state: GameState): number {
  const d = state.day;
  if (d.phase === 'day') return Math.min(1, d.time / D.length);
  if (d.phase === 'night') return Math.min(1, d.time / D.nightMax) * 0.7;
  return 0.7 + 0.3 * Math.min(1, d.time / D.sleepTime);
}
