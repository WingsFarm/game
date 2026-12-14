import { hz, Note } from './synth';

/**
 * Every sound effect: chiptune notes rendered once into a buffer (synth.ts), plus how it may repeat.
 * max = instances playing at once (extra plays are dropped), gap = min seconds between starts,
 * jitter = random pitch spread (fraction, e.g. 0.04 = +-4%) so repeated sounds don't feel robotic,
 * vol = mix level under the SFX volume.
 */
export interface SfxDef {
  notes: Note[];
  max: number;
  gap: number;
  jitter: number;
  vol: number;
}

const sfx = (notes: Note[], o: Partial<Omit<SfxDef, 'notes'>> = {}): SfxDef => ({ notes, max: 3, gap: 0.04, jitter: 0.04, vol: 1, ...o });
const seq = (names: string[], step: number, base: Omit<Note, 't' | 'freq'>, t0 = 0): Note[] =>
  names.map((n, i) => ({ ...base, t: t0 + i * step, freq: hz(n) }));

export const SFX = {
  /** Axe into wood: a short knock plus a puff of noise. */
  chop: sfx([
    { t: 0, len: 0.07, wave: 'pulse', duty: 0.25, freq: 220, to: 90, vol: 0.45 },
    { t: 0, len: 0.05, wave: 'noise', freq: 6000, vol: 0.35, lowpass: 3000 },
  ], { max: 3, gap: 0.05, jitter: 0.06 }),
  /** Crit: the knock plus a bright two-note ping. */
  crit: sfx([
    { t: 0, len: 0.08, wave: 'pulse', duty: 0.25, freq: 260, to: 100, vol: 0.5 },
    { t: 0, len: 0.06, wave: 'noise', freq: 8000, vol: 0.35, lowpass: 4000 },
    ...seq(['E6', 'B6'], 0.05, { len: 0.12, wave: 'pulse', duty: 0.125, vol: 0.22 }, 0.03),
  ], { max: 2, gap: 0.06 }),
  /** Tree falls: a creaking slide down, then a soft thud. */
  fall: sfx([
    { t: 0, len: 0.35, wave: 'saw', freq: 240, to: 120, vol: 0.18, vibrato: { rate: 18, depth: 0.04 }, lowpass: 1400 },
    { t: 0.33, len: 0.28, wave: 'noise', freq: 900, vol: 0.55, lowpass: 380 },
    { t: 0.33, len: 0.22, wave: 'sine', freq: 110, to: 45, vol: 0.5 },
  ], { max: 2, gap: 0.15 }),
  /** Logs picked up: two quick wooden blips. */
  collect: sfx(seq(['A5', 'E6'], 0.045, { len: 0.06, wave: 'triangle', vol: 0.4 }), { max: 2, gap: 0.08 }),
  /** Coins: the classic two-note coin. */
  coin: sfx([
    { t: 0, len: 0.06, wave: 'pulse', duty: 0.5, freq: hz('B5'), vol: 0.22, hold: 0.8 },
    { t: 0.055, len: 0.22, wave: 'pulse', duty: 0.5, freq: hz('E6'), vol: 0.22 },
  ], { max: 2, gap: 0.12, jitter: 0.02 }),
  /** Purchase / upgrade: a rising arpeggio. */
  purchase: sfx(seq(['C5', 'E5', 'G5', 'C6'], 0.05, { len: 0.1, wave: 'pulse', duty: 0.25, vol: 0.22 }), { max: 1, gap: 0.1, jitter: 0 }),
  /** Worker hired: a friendly "hey-ho" call. */
  hire: sfx([
    ...seq(['G4', 'C5', 'E5'], 0.08, { len: 0.12, wave: 'pulse', duty: 0.25, vol: 0.22 }),
    { t: 0.24, len: 0.3, wave: 'pulse', duty: 0.25, freq: hz('G5'), vol: 0.22, vibrato: { rate: 7, depth: 0.012 } },
    { t: 0, len: 0.5, wave: 'triangle', freq: hz('C3'), vol: 0.3 },
  ], { max: 1, gap: 0.3, jitter: 0 }),
  /** Truck horn: honk-honk (two detuned reeds). */
  horn: sfx([
    { t: 0, len: 0.16, wave: 'pulse', duty: 0.35, freq: 330, vol: 0.16, hold: 0.7, lowpass: 1800 },
    { t: 0, len: 0.16, wave: 'pulse', duty: 0.35, freq: 415, vol: 0.14, hold: 0.7, lowpass: 1800 },
    { t: 0.22, len: 0.26, wave: 'pulse', duty: 0.35, freq: 330, vol: 0.16, hold: 0.7, lowpass: 1800 },
    { t: 0.22, len: 0.26, wave: 'pulse', duty: 0.35, freq: 415, vol: 0.14, hold: 0.7, lowpass: 1800 },
  ], { max: 1, gap: 1, jitter: 0.01 }),
  /** Order delivered: a little fanfare. */
  delivered: sfx([
    ...seq(['C5', 'E5', 'G5'], 0.09, { len: 0.1, wave: 'pulse', duty: 0.5, vol: 0.2 }),
    { t: 0.27, len: 0.45, wave: 'pulse', duty: 0.5, freq: hz('C6'), vol: 0.2, hold: 0.3, vibrato: { rate: 6, depth: 0.015 } },
    { t: 0.27, len: 0.45, wave: 'triangle', freq: hz('C4'), vol: 0.3, hold: 0.3 },
  ], { max: 1, gap: 0.5, jitter: 0 }),
  /** Bird flying by: two quick chirps. */
  chirp: sfx([
    { t: 0, len: 0.07, wave: 'sine', freq: 2100, to: 3300, vol: 0.18 },
    { t: 0.1, len: 0.09, wave: 'sine', freq: 2300, to: 3600, vol: 0.18, vibrato: { rate: 40, depth: 0.05 } },
  ], { max: 1, gap: 0.5, jitter: 0.06 }),
  /** Bird caught: a sparkly run up and a chirp. */
  catch: sfx([
    ...seq(['C6', 'E6', 'G6', 'C7'], 0.035, { len: 0.08, wave: 'pulse', duty: 0.125, vol: 0.16 }),
    { t: 0.16, len: 0.1, wave: 'sine', freq: 2400, to: 3800, vol: 0.18 },
  ], { max: 1, gap: 0.2, jitter: 0 }),
  /** Bush frenzy tap: a plucky blip; the caller raises the pitch with the combo. */
  frenzy: sfx([
    { t: 0, len: 0.07, wave: 'pulse', duty: 0.25, freq: hz('C5'), vol: 0.22 },
    { t: 0, len: 0.03, wave: 'noise', freq: 9000, vol: 0.12, lowpass: 5000 },
  ], { max: 4, gap: 0.03, jitter: 0 }),
  /** Giant Tree falls: long groaning creak, a crash and a deep boom. */
  giantFall: sfx([
    { t: 0, len: 1.1, wave: 'saw', freq: 180, to: 70, vol: 0.2, vibrato: { rate: 11, depth: 0.06 }, lowpass: 900, attack: 0.1 },
    { t: 0.15, len: 0.9, wave: 'saw', freq: 140, to: 60, vol: 0.12, vibrato: { rate: 7, depth: 0.05 }, lowpass: 700, attack: 0.1 },
    { t: 1.05, len: 1.1, wave: 'noise', freq: 1500, vol: 0.7, lowpass: 450 },
    { t: 1.05, len: 0.9, wave: 'sine', freq: 90, to: 30, vol: 0.7 },
    { t: 1.2, len: 0.6, wave: 'noise', freq: 400, vol: 0.4, lowpass: 200 },
  ], { max: 1, gap: 2, jitter: 0 }),
  /** Mission claimed: a bouncy major arpeggio with a shimmer. */
  mission: sfx([
    ...seq(['G5', 'B5', 'D6', 'G6'], 0.06, { len: 0.12, wave: 'pulse', duty: 0.125, vol: 0.2 }),
    { t: 0.24, len: 0.4, wave: 'triangle', freq: hz('G6'), vol: 0.25, arp: [0, 4, 7, 12], arpRate: 0.04 },
  ], { max: 1, gap: 0.3, jitter: 0 }),
  /** Diamonds: a glassy bell. */
  diamond: sfx([
    { t: 0, len: 0.5, wave: 'sine', freq: hz('E6'), vol: 0.3 },
    { t: 0, len: 0.35, wave: 'sine', freq: hz('B6'), vol: 0.14 },
    { t: 0.08, len: 0.5, wave: 'sine', freq: hz('E7'), vol: 0.12 },
    { t: 0.08, len: 0.1, wave: 'pulse', duty: 0.125, freq: hz('G#6'), vol: 0.08 },
  ], { max: 1, gap: 0.25, jitter: 0 }),
  /** Gift box rattling before it opens. */
  giftShake: sfx([
    { t: 0, len: 0.05, wave: 'noise', freq: 3000, vol: 0.3, lowpass: 1600 },
    { t: 0.09, len: 0.05, wave: 'noise', freq: 3000, vol: 0.3, lowpass: 1800 },
    { t: 0.18, len: 0.05, wave: 'noise', freq: 3000, vol: 0.35, lowpass: 2000 },
  ], { max: 1, gap: 0.2, jitter: 0.05 }),
  /** Gift reel: one tick per item passing the marker (the caller raises the pitch as it slows). */
  giftTick: sfx([{ t: 0, len: 0.025, wave: 'pulse', duty: 0.25, freq: 1800, to: 1500, vol: 0.12 }], { max: 2, gap: 0.02, jitter: 0.02 }),
  /** Gift prize revealed: a bright chord (the caller raises the pitch with the rarity). */
  giftReveal: sfx([
    ...seq(['C5', 'G5', 'C6'], 0.05, { len: 0.12, wave: 'pulse', duty: 0.25, vol: 0.2 }),
    { t: 0.15, len: 0.5, wave: 'triangle', freq: hz('E6'), vol: 0.25, arp: [0, 4, 7, 12], arpRate: 0.05 },
  ], { max: 1, gap: 0.2, jitter: 0 }),
  /** Legendary prize: a fanfare on top of the reveal. */
  giftLegendary: sfx([
    ...seq(['G5', 'C6', 'E6', 'G6'], 0.09, { len: 0.12, wave: 'pulse', duty: 0.5, vol: 0.2 }),
    { t: 0.36, len: 0.8, wave: 'pulse', duty: 0.5, freq: hz('C7'), vol: 0.18, hold: 0.4, vibrato: { rate: 6, depth: 0.02 } },
    { t: 0.36, len: 0.8, wave: 'triangle', freq: hz('C5'), vol: 0.3, hold: 0.4 },
  ], { max: 1, gap: 1, jitter: 0 }),
  /** UI tap. */
  click: sfx([{ t: 0, len: 0.03, wave: 'pulse', duty: 0.5, freq: 1250, to: 1100, vol: 0.12 }], { max: 2, gap: 0.03, jitter: 0.03 }),
  /** UI back / close. */
  back: sfx([{ t: 0, len: 0.05, wave: 'pulse', duty: 0.5, freq: 760, to: 480, vol: 0.12 }], { max: 2, gap: 0.03, jitter: 0.03 }),
  /** Growing tree tapped: a soft rising pop (was the old Web Audio blip). */
  grow: sfx([{ t: 0, len: 0.12, wave: 'sine', freq: 440, to: 880, vol: 0.3 }], { max: 2, gap: 0.05, jitter: 0.05 }),
} satisfies Record<string, SfxDef>;

export type SfxId = keyof typeof SFX;
