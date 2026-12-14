import { BALANCE } from '../../config/balance';
import { GameState, WeatherKind, WeatherState } from '../types';

/**
 * Weather: one global state that every world screen draws the same way (render/daylight.ts weatherLook,
 * render/views/WorldSky.ts). It runs in spells of a few in-game hours (BALANCE.weather.spellHours);
 * each new spell fades in over `fade` seconds from the one before. Driven by the simulation clock, so
 * offline catch-up and every scene agree. Looks only for now: mechanics can read weatherNow().
 */

const B = BALANCE.weather;
const D = BALANCE.day;
const KINDS: WeatherKind[] = ['sunny', 'cloudy', 'rain', 'hail', 'snow'];

/** Real seconds per in-game hour (daylight runs from hours.dawn to hours.dusk). */
export const SECONDS_PER_HOUR = D.length / (B.hours.dusk - B.hours.dawn);

export const freshWeather = (seed: number): WeatherState => {
  const w: WeatherState = { kind: 'sunny', prev: 'sunny', t: B.fade, len: 0, next: 'sunny', snow: 0, wet: 0, seed: seed >>> 0 || 1 };
  w.len = spellLength(w);
  w.next = pick(w, 'sunny');
  return w;
};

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

function spellLength(w: WeatherState): number {
  const [a, b] = B.spellHours;
  return (a + rand(w) * (b - a)) * SECONDS_PER_HOUR;
}

/** Advance the spell clock; start the next spell when this one is over. Snow and puddles build / fade. */
export function updateWeather(state: GameState, dt: number) {
  const w = state.weather;
  w.t += dt;
  // A long offline catch-up can pass several spells.
  for (let guard = 0; w.t >= w.len && guard < 1000; guard++) {
    w.t -= w.len;
    w.prev = w.kind;
    w.kind = w.next;
    w.next = pick(w, w.kind);
    w.len = spellLength(w);
  }
  if (w.t >= w.len) w.t %= w.len;
  const now = weatherNow(state);
  if (now.snowfall > 0) w.snow = Math.min(1, w.snow + (dt * now.snowfall) / B.snowBuild);
  else w.snow = Math.max(0, w.snow - dt / (now.kind === 'sunny' ? B.snowMelt / 2 : B.snowMelt));
  if (now.rain > 0) w.wet = Math.min(1, w.wet + (dt * now.rain) / B.wetBuild);
  else w.wet = Math.max(0, w.wet - dt / B.wetDry);
}

/** What the weather is doing right now, for the renderer and for future mechanics. */
export interface WeatherNow {
  /** The current spell, and the one it is fading in from. */
  kind: WeatherKind;
  prev: WeatherKind;
  /** 0..1 how far the current spell has faded in (1 = fully there). */
  blend: number;
  /** 0..1 rain (or hail) falling now / snow falling now / cloud cover now. */
  rain: number;
  snowfall: number;
  cloud: number;
  /** 0..1 puddles / snow lying on the ground. */
  wet: number;
  snow: number;
  /** The spell after this one, and real seconds until it starts fading in. */
  next: WeatherKind;
  nextIn: number;
  /** In-game clock, 0..24. */
  hour: number;
}

const amount = (kind: WeatherKind, of: 'rain' | 'snow' | 'cloud') =>
  of === 'rain' ? (kind === 'rain' || kind === 'hail' ? 1 : 0) : of === 'snow' ? (kind === 'snow' ? 1 : 0) : kind === 'sunny' ? 0 : kind === 'cloudy' ? 0.6 : 1;

export function weatherNow(state: GameState): WeatherNow {
  const w = state.weather;
  const blend = Math.min(1, Math.max(0, w.t / B.fade));
  const mixOf = (of: 'rain' | 'snow' | 'cloud') => amount(w.prev, of) * (1 - blend) + amount(w.kind, of) * blend;
  return {
    kind: w.kind,
    prev: w.prev,
    blend,
    rain: mixOf('rain'),
    snowfall: mixOf('snow'),
    cloud: mixOf('cloud'),
    wet: w.wet,
    snow: w.snow,
    next: w.next,
    nextIn: Math.max(0, w.len - w.t),
    hour: gameHour(state),
  };
}

/**
 * In-game clock (0..24) from the day cycle: daylight runs dawn -> dusk, the night until everyone is
 * home runs dusk -> 2:00, the sleep 2:00 -> dawn.
 */
export function gameHour(state: GameState): number {
  const d = state.day;
  const { dawn, dusk } = B.hours;
  const night = 24 + 2 - dusk;
  const h =
    d.phase === 'day'
      ? dawn + (dusk - dawn) * Math.min(1, d.time / D.length)
      : d.phase === 'night'
        ? dusk + night * Math.min(1, d.time / D.nightMax)
        : 2 + (dawn - 2) * Math.min(1, d.time / D.sleepTime);
  return h % 24;
}
