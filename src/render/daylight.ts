import { BALANCE } from '../config/balance';
import { DayState } from '../core/types';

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
