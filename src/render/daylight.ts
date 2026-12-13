import { BALANCE } from '../config/balance';
import { DayState } from '../core/types';

/**
 * Time-of-day look for the renderer: how dark it is (night 0..1) and how warm the light is
 * (sunrise / sunset glow 0..1), from the simulation's day clock.
 */
export interface Daylight {
  night: number;
  warm: number;
}

const D = BALANCE.day;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

export function daylight(day: DayState): Daylight {
  if (day.phase === 'day') {
    const u = day.time / D.length;
    // Dawn fades out over the first 8%; dusk darkens over the last 15%.
    const night = u < 0.08 ? 0.35 * (1 - u / 0.08) : u > 0.85 ? 0.6 * ((u - 0.85) / 0.15) : 0;
    const warm = u < 0.1 ? 1 - u / 0.1 : u > 0.8 ? (u - 0.8) / 0.2 : 0;
    return { night: clamp01(night), warm: clamp01(warm) };
  }
  if (day.phase === 'night') return { night: clamp01(0.6 + 0.4 * (day.time / 6)), warm: clamp01(1 - day.time / 8) };
  // Asleep: the sky turns toward dawn while the bar fills.
  const t = clamp01(day.time / D.sleepTime);
  return { night: 1 - 0.65 * t, warm: t };
}

/** Linear blend of two 0xRRGGBB colors. */
export function mix(a: number, b: number, t: number): number {
  const k = clamp01(t);
  const ch = (s: number) => Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * k);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/** Sky gradient stops (top -> horizon) for clear day, night, and the sunrise/sunset glow. */
export const SKY = {
  dayTop: 0x4f9de0,
  dayLow: 0xbfe6f2,
  nightTop: 0x0b1030,
  nightLow: 0x2a3466,
  warmTop: 0x5a4a8e,
  warmLow: 0xf59a5e,
};

/** Color of sky band i of n (0 = top) for the given light. */
export function skyBand(i: number, n: number, l: Daylight): number {
  const f = n > 1 ? i / (n - 1) : 0;
  const clear = mix(mix(SKY.dayTop, SKY.dayLow, f), mix(SKY.nightTop, SKY.nightLow, f), l.night);
  return mix(clear, mix(SKY.warmTop, SKY.warmLow, f), l.warm * (0.25 + 0.6 * f * f));
}

/** Tint for things lit by the sky (clouds): white by day, blue at night, pink at sunset. */
export function skyTint(l: Daylight): number {
  return mix(mix(0xffffff, 0x5c6a9c, l.night), 0xffc4a0, l.warm * 0.6 * (1 - l.night * 0.5));
}
