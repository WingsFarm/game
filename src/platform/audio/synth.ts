/**
 * Tiny chiptune synth: renders notes into a Float32Array (mono), no Web Audio graph needed, so every
 * sound and music loop is generated once at startup and played back as a buffer. Voices are the
 * classic retro set: pulse (square with a duty), triangle, saw, sine and noise, with a linear
 * attack / exponential decay envelope, a pitch slide, vibrato and an arpeggio.
 * All sound in the game comes from here (original, no third-party samples; see ASSETS.md).
 */
export type Wave = 'pulse' | 'triangle' | 'saw' | 'sine' | 'noise';

export interface Note {
  /** Start time (s) and length (s) of the note, envelope included. */
  t: number;
  len: number;
  wave: Wave;
  /** Frequency in Hz at the start (noise: the rate its random value changes, higher = hissier). */
  freq: number;
  /** Frequency at the end (linear slide); default no slide. */
  to?: number;
  vol: number;
  /** Pulse width 0..1 (0.5 square, 0.125 thin and reedy). */
  duty?: number;
  attack?: number;
  /** Fraction of the length the note holds before decaying (0 = pure decay). */
  hold?: number;
  vibrato?: { rate: number; depth: number };
  /** Semitone offsets cycled every `arpRate` seconds (chip chords). */
  arp?: number[];
  arpRate?: number;
  /** One-pole low-pass (Hz) to soften noise / saw. */
  lowpass?: number;
}

export const SAMPLE_RATE = 22050;

/** Equal-tempered frequency for a note name like 'C4', 'F#3', 'Bb5'. */
export function hz(name: string): number {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(name);
  if (!m) throw new Error(`bad note ${name}`);
  const base = { C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 }[m[1] as 'C'];
  const acc = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
  const semis = base + acc + (Number(m[3]) - 4) * 12;
  return 440 * 2 ** (semis / 12);
}

/** Deterministic noise so renders are identical every load. */
function noiseGen(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) / 4294967296) * 2 - 1;
  };
}

/** Render notes into a buffer of `seconds` (default: until the last note ends). */
export function render(notes: Note[], seconds?: number, rate = SAMPLE_RATE): Float32Array {
  const end = seconds ?? Math.max(0, ...notes.map((n) => n.t + n.len));
  const out = new Float32Array(Math.ceil(end * rate));
  let seed = 1;
  for (const n of notes) {
    const start = Math.floor(n.t * rate);
    const len = Math.floor(n.len * rate);
    const attack = Math.max(1, Math.floor((n.attack ?? 0.004) * rate));
    const holdEnd = Math.floor(len * (n.hold ?? 0));
    const noise = noiseGen(seed++ * 7919);
    let phase = 0;
    let nVal = 0;
    let lp = 0;
    const lpA = n.lowpass ? 1 - Math.exp((-2 * Math.PI * n.lowpass) / rate) : 1;
    for (let i = 0; i < len; i++) {
      const idx = start + i;
      if (idx >= out.length) break;
      const p = i / len;
      let f = n.to !== undefined ? n.freq + (n.to - n.freq) * p : n.freq;
      if (n.arp?.length) f *= 2 ** (n.arp[Math.floor(i / rate / (n.arpRate ?? 0.05)) % n.arp.length] / 12);
      if (n.vibrato) f *= 1 + Math.sin((2 * Math.PI * n.vibrato.rate * i) / rate) * n.vibrato.depth;
      const prev = phase;
      phase = (phase + f / rate) % 1;
      let v: number;
      switch (n.wave) {
        case 'pulse':
          v = phase < (n.duty ?? 0.5) ? 1 : -1;
          break;
        case 'triangle':
          v = 1 - 4 * Math.abs(phase - 0.5);
          break;
        case 'saw':
          v = 2 * phase - 1;
          break;
        case 'sine':
          v = Math.sin(2 * Math.PI * phase);
          break;
        default:
          if (phase < prev) nVal = noise(); // new random value each "cycle"
          v = nVal;
      }
      if (n.lowpass) v = lp += (v - lp) * lpA;
      // Envelope: linear attack, optional hold, then exponential-ish decay to silence at the end.
      let env: number;
      if (i < attack) env = i / attack;
      else if (i < holdEnd) env = 1;
      else {
        const d = (i - Math.max(attack, holdEnd)) / Math.max(1, len - Math.max(attack, holdEnd));
        env = (1 - d) ** 2;
      }
      out[idx] += v * env * n.vol;
    }
  }
  // Soft clip so stacked voices never crackle.
  for (let i = 0; i < out.length; i++) out[i] = Math.tanh(out[i]);
  return out;
}
