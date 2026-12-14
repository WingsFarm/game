import { HAIR_COLORS, HAIR_STYLES, HAT_COLORS, HATS, SHIRTS, SKIN_TONES, WORKER_NAMES } from '../config/appearance';
import { WorkerLook } from './types';

/** Small seeded RNG (mulberry32): the same seed always gives the same look. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Look seed for a worker: its id mixed with a per-save salt. */
export const lookSeed = (workerId: number, salt: number) => (Math.imul(workerId, 2654435761) ^ Math.imul(salt >>> 0 || 1, 40503)) >>> 0;

/** Roll a worker's look and name from a seed. Rolled once at hire and saved (cosmetic only). */
export function rollLook(seed: number): WorkerLook {
  const r = rng(seed);
  const pick = (n: number) => Math.floor(r() * n);
  // Weighted a little: plain looks are more common than hats.
  const hatRoll = r();
  const hat = hatRoll < 0.35 ? 0 : 1 + pick(HATS.length - 1);
  const look: WorkerLook = {
    seed,
    name: WORKER_NAMES[pick(WORKER_NAMES.length)],
    skin: pick(SKIN_TONES.length),
    hair: pick(HAIR_STYLES.length),
    hairColor: pick(HAIR_COLORS.length),
    shirt: pick(SHIRTS.length),
    hat,
    hatColor: pick(HAT_COLORS.length),
  };
  return look;
}
