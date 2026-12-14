import { BALANCE } from '../config/balance';
import { DayState, WeatherKind } from '../core/types';
import { WeatherNow } from '../core/systems/weatherSystem';

/**
 * Time-of-day look for the renderer: how dark it is (night 0..1) and how warm the light is
 * (sunrise / sunset glow 0..1), from the simulation's day clock.
 */
export interface Daylight {
  night: number;
  warm: number;
  /** Which glow: sunset (orange) or sunrise (golden pink). */
  dusk: boolean;
}

const D = BALANCE.day;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

export function daylight(day: DayState): Daylight {
  if (day.phase === 'day') {
    const u = day.time / D.length;
    // Dawn fades out over the first 8%; dusk darkens over the last 15%.
    const night = u < 0.08 ? 0.35 * (1 - u / 0.08) : u > 0.85 ? 0.6 * ((u - 0.85) / 0.15) : 0;
    const warm = u < 0.1 ? 1 - u / 0.1 : u > 0.8 ? (u - 0.8) / 0.2 : 0;
    return { night: clamp01(night), warm: clamp01(warm), dusk: u > 0.5 };
  }
  if (day.phase === 'night') return { night: clamp01(0.6 + 0.4 * (day.time / 6)), warm: clamp01(1 - day.time / 8), dusk: true };
  // Asleep: the sky turns toward dawn while the bar fills.
  const t = clamp01(day.time / D.sleepTime);
  return { night: 1 - 0.65 * t, warm: t, dusk: false };
}

/** Linear blend of two 0xRRGGBB colors. */
export function mix(a: number, b: number, t: number): number {
  const k = clamp01(t);
  const ch = (s: number) => Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * k);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/** Sky gradient stops (top -> horizon): clear day, night, and the three-stop sunset / sunrise glows. */
export const SKY = {
  dayTop: 0x4f9de0,
  dayLow: 0xbfe6f2,
  nightTop: 0x0b1030,
  nightLow: 0x2a3466,
  sunset: [0x4a4890, 0xf07a58, 0xff9a2a],
  sunrise: [0x5a6aa8, 0xf2a0a8, 0xffc56e],
};

/** Three-stop gradient: f = 0 top, 0.55 middle, 1 horizon. */
function glow(stops: number[], f: number): number {
  return f < 0.55 ? mix(stops[0], stops[1], f / 0.55) : mix(stops[1], stops[2], (f - 0.55) / 0.45);
}

/** Color of sky band i of n (0 = top) for the given light. */
export function skyBand(i: number, n: number, l: Daylight): number {
  const f = n > 1 ? i / (n - 1) : 0;
  const clear = mix(mix(SKY.dayTop, SKY.dayLow, f), mix(SKY.nightTop, SKY.nightLow, f), l.night);
  // The glow is strongest near the horizon and fades with the night.
  const weight = l.warm * (0.3 + 0.7 * Math.pow(f, 1.2)) * (1 - 0.45 * l.night);
  return mix(clear, glow(l.dusk ? SKY.sunset : SKY.sunrise, f), weight);
}

/** Tint for things lit by the sky (clouds, far hills): white by day, blue at night, orange at sunset. */
export function skyTint(l: Daylight): number {
  const warmC = l.dusk ? 0xffa060 : 0xffc0a8;
  return mix(mix(0xffffff, 0x5c6a9c, l.night), warmC, l.warm * 0.75 * (1 - l.night * 0.5));
}

/** Color of the light on the land: orange at sunset, golden at sunrise. */
export const landGlow = (l: Daylight) => (l.dusk ? 0xff7a1a : 0xffb04a);

// --- Weather look (shared by every world screen) -------------------------------------------------

/**
 * Look of each weather at full strength: sky top / horizon, cloud tint, gloom over the land, how much it
 * repaints the sky and hides the sun, overcast sheet and precipitation (max drops on a full screen).
 */
export interface WeatherLook {
  top: number;
  low: number;
  cloud: number;
  gloom: number;
  sky: number;
  sun: number;
  sheet: number;
  drops: number;
}

export const WEATHER_LOOK: Record<WeatherKind, WeatherLook> = {
  sunny: { top: 0, low: 0, cloud: 0xffffff, gloom: 0, sky: 0, sun: 0, sheet: 0, drops: 0 },
  cloudy: { top: 0x8ea4bc, low: 0xc8d2dc, cloud: 0xe6e9ee, gloom: 0.08, sky: 0.5, sun: 0.4, sheet: 0.45, drops: 0 },
  // Light rain: grey but not dark, a soft drizzle.
  rain: { top: 0x5a6472, low: 0x9aa2ac, cloud: 0x9aa2ae, gloom: 0.14, sky: 0.8, sun: 0.9, sheet: 0.85, drops: 140 },
  hail: { top: 0x2c3140, low: 0x5a6072, cloud: 0x52576a, gloom: 0.32, sky: 0.94, sun: 1, sheet: 1, drops: 110 },
  snow: { top: 0xa4aab6, low: 0xe6e8ec, cloud: 0xe2e5ea, gloom: 0.05, sky: 0.92, sun: 0.95, sheet: 1, drops: 110 },
};

/** The look right now: the previous spell's look cross-faded into the current one's. */
export interface WeatherBlend extends WeatherLook {
  /** What falls (rain / hail / snow), if anything. */
  falls: WeatherKind | null;
  /** The spell that dominates right now (for icons). */
  shown: WeatherKind;
}

export function weatherLook(w: WeatherNow): WeatherBlend {
  const a = WEATHER_LOOK[w.prev];
  const b = WEATHER_LOOK[w.kind];
  const t = w.blend;
  const lerp = (x: number, y: number) => x + (y - x) * t;
  // Colors come from whichever side has any (clear sky has none to blend from).
  const col = (x: number, xw: number, y: number, yw: number) => (xw <= 0 ? y : yw <= 0 ? x : mix(x, y, t));
  const fallsB = b.drops > 0 ? w.kind : null;
  const fallsA = a.drops > 0 ? w.prev : null;
  return {
    top: col(a.top, a.sky, b.top, b.sky),
    low: col(a.low, a.sky, b.low, b.sky),
    cloud: mix(a.cloud, b.cloud, t),
    gloom: lerp(a.gloom, b.gloom),
    sky: lerp(a.sky, b.sky),
    sun: lerp(a.sun, b.sun),
    sheet: lerp(a.sheet, b.sheet),
    // Drops of one kind only: fade the old kind out, then the new one in.
    drops: fallsA && fallsB && fallsA !== fallsB ? (t < 0.5 ? a.drops * (1 - 2 * t) : b.drops * (2 * t - 1)) : lerp(a.drops, b.drops),
    falls: fallsA && fallsB && fallsA !== fallsB ? (t < 0.5 ? fallsA : fallsB) : (fallsB ?? fallsA),
    shown: t >= 0.5 ? w.kind : w.prev,
  };
}

/** Weather sky color at height f (0 top .. 1 horizon), darkened at night. */
export const weatherSky = (look: WeatherLook, f: number, night: number) => mix(mix(look.top, look.low, f), 0x0c1022, night * 0.85);

/** Sky band i of n for this light and weather. */
export const skyBandWx = (i: number, n: number, l: Daylight, look: WeatherLook) => mix(skyBand(i, n, l), weatherSky(look, n > 1 ? i / (n - 1) : 0, l.night), look.sky);

/** Tint for clouds: the light's tint toward the weather's cloud color. */
export const cloudTint = (l: Daylight, look: WeatherLook) => mix(skyTint(l), mix(look.cloud, 0x3a4060, l.night * 0.7), Math.min(1, look.sky * 2));

/**
 * The three light layers laid over the land (night blue, sunrise / sunset glow, weather gloom): color
 * and alpha each. Same numbers on every screen.
 */
export function landLight(l: Daylight, look: WeatherLook) {
  return {
    dark: { color: 0x10163a, alpha: l.night * 0.55 },
    warm: { color: landGlow(l), alpha: l.warm * 0.2 * (1 - l.night * 0.6) * (1 - look.sky) },
    gloom: { color: 0x30384a, alpha: look.gloom * (1 - l.night * 0.5) },
  };
}
