import { BALANCE } from '../../config/balance';
import { GameState, WeatherKind, WeatherState } from '../types';

const B = BALANCE.weather;
const KINDS: WeatherKind[] = ['sunny', 'cloudy', 'rain', 'hail', 'snow'];

export const freshWeather = (seed: number): WeatherState => ({ kind: 'sunny', start: 0, end: 1, next: 'sunny', snow: 0, wet: 0, seed: seed >>> 0 || 1 });

/** Deterministic 0..1 from the weather's own seed (LCG). */
function rand(w: WeatherState): number {
  w.seed = (Math.imul(w.seed, 1664525) + 1013904223) >>> 0;
  return w.seed / 4294967296;
}

function pick(w: WeatherState, from: WeatherKind): WeatherKind {
  const weights = B.chain[from];
  let r = rand(w) * KINDS.reduce((s, k) => s + weights[k], 0);
  for (const k of KINDS) if ((r -= weights[k]) < 0) return k;
  return 'sunny';
}

/** Dusk: decide tomorrow (the sleep card shows it). */
export function rollTomorrow(state: GameState) {
  state.weather.next = pick(state.weather, state.weather.kind);
}

/** Dawn: tomorrow becomes today, with a time it sets in and maybe clears up. */
export function startDayWeather(state: GameState) {
  const w = state.weather;
  w.kind = w.next;
  const steady = w.kind === 'sunny' || rand(w) < B.allDay;
  w.start = steady ? 0 : rand(w) * 0.45;
  w.end = steady || rand(w) < 0.5 ? 1 : Math.min(1, w.start + 0.3 + rand(w) * 0.4);
}

/**
 * 0..1 how strongly today's weather is showing right now: ramps in at start, out at end.
 * At night it stays as the day ended.
 */
export function weatherIntensity(state: GameState): number {
  const w = state.weather;
  const u = state.day.phase === 'day' ? state.day.time / BALANCE.day.length : 1;
  const ramp = B.ramp;
  const inP = Math.min(1, Math.max(0, (u - w.start) / ramp));
  const outP = w.end >= 1 ? 1 : Math.min(1, Math.max(0, (w.end - u) / ramp));
  return w.start <= 0 ? outP : Math.min(inP, outP);
}

/** Snow piles up while it snows and melts otherwise; puddles fill in rain / hail and dry up. */
export function updateWeather(state: GameState, dt: number) {
  const w = state.weather;
  const i = weatherIntensity(state);
  if (w.kind === 'snow') w.snow = Math.min(1, w.snow + (dt * i) / B.snowBuild);
  else w.snow = Math.max(0, w.snow - dt / (w.kind === 'sunny' ? B.snowMelt / 2 : B.snowMelt));
  if (w.kind === 'rain' || w.kind === 'hail') w.wet = Math.min(1, w.wet + (dt * i) / B.wetBuild);
  else w.wet = Math.max(0, w.wet - dt / B.wetDry);
}
