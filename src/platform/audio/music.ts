import { hz, Note } from './synth';

/**
 * Background music: short chiptune loops written as note lists and rendered once (synth.ts).
 *   base    Base street, Forest and the buildings: calm 4/4 at 80 BPM in C (C Am F G).
 *   village Village: a gentle 3/4 waltz at 108 BPM in G, a little brighter.
 * Volumes are kept low: the music sits under the effects. Each track is exactly `seconds` long and loops.
 */
export type TrackId = 'base' | 'village';

type Bar = { chord: string; mel: [number, string, number][] };

const CHORDS: Record<string, string[]> = {
  C: ['C', 'E', 'G'],
  Am: ['A', 'C', 'E'],
  F: ['F', 'A', 'C'],
  G: ['G', 'B', 'D'],
  D: ['D', 'F#', 'A'],
  Em: ['E', 'G', 'B'],
};

function song(bars: Bar[], bpm: number, beatsPerBar: number, parts: (bar: Bar, t0: number, beat: number, i: number) => Note[]) {
  const beat = 60 / bpm;
  const notes: Note[] = [];
  bars.forEach((bar, i) => {
    const t0 = i * beatsPerBar * beat;
    notes.push(...parts(bar, t0, beat, i));
    for (const [b, n, len] of bar.mel) {
      notes.push({ t: t0 + b * beat, len: len * beat * 0.95, wave: 'pulse', duty: 0.25, freq: hz(n), vol: 0.085, attack: 0.01, hold: 0.4, vibrato: { rate: 5, depth: 0.006 }, lowpass: 2600 });
    }
  });
  return { notes, seconds: bars.length * beatsPerBar * beat };
}

const BASE_BARS: Bar[] = [
  // A
  { chord: 'C', mel: [[0, 'E5', 1], [1, 'G5', 1], [2, 'A5', 1.5], [3.5, 'G5', 0.5]] },
  { chord: 'Am', mel: [[0, 'E5', 2], [2, 'D5', 1], [3, 'C5', 1]] },
  { chord: 'F', mel: [[0, 'C5', 1], [1, 'D5', 1], [2, 'E5', 1], [3, 'G5', 1]] },
  { chord: 'G', mel: [[0, 'D5', 3]] },
  { chord: 'C', mel: [[0, 'E5', 1], [1, 'G5', 1], [2, 'C6', 1.5], [3.5, 'A5', 0.5]] },
  { chord: 'Am', mel: [[0, 'G5', 2], [2, 'E5', 2]] },
  { chord: 'F', mel: [[0, 'D5', 1], [1, 'E5', 1], [2, 'D5', 1], [3, 'C5', 1]] },
  { chord: 'G', mel: [[0, 'D5', 2]] },
  // B
  { chord: 'F', mel: [[0, 'A5', 1.5], [1.5, 'G5', 0.5], [2, 'E5', 2]] },
  { chord: 'G', mel: [[0, 'D5', 1], [1, 'E5', 1], [2, 'G5', 2]] },
  { chord: 'C', mel: [[0, 'E5', 1.5], [1.5, 'D5', 0.5], [2, 'C5', 2]] },
  { chord: 'Am', mel: [[0, 'A4', 1], [1, 'C5', 1], [2, 'E5', 2]] },
  { chord: 'F', mel: [[0, 'F5', 1], [1, 'E5', 1], [2, 'D5', 1], [3, 'C5', 1]] },
  { chord: 'G', mel: [[0, 'B4', 2], [2, 'D5', 2]] },
  { chord: 'C', mel: [[0, 'C5', 3]] },
  { chord: 'C', mel: [] },
];

const VILLAGE_BARS: Bar[] = [
  { chord: 'G', mel: [[0, 'B4', 1], [1, 'D5', 1], [2, 'G5', 1]] },
  { chord: 'D', mel: [[0, 'F#5', 2], [2, 'A5', 1]] },
  { chord: 'Em', mel: [[0, 'G5', 1], [1, 'E5', 1], [2, 'B4', 1]] },
  { chord: 'C', mel: [[0, 'C5', 2], [2, 'E5', 1]] },
  { chord: 'G', mel: [[0, 'D5', 1], [1, 'B4', 1], [2, 'G4', 1]] },
  { chord: 'C', mel: [[0, 'E5', 1], [1, 'G5', 1], [2, 'E5', 1]] },
  { chord: 'D', mel: [[0, 'D5', 1], [1, 'F#5', 1], [2, 'A5', 1]] },
  { chord: 'G', mel: [[0, 'G5', 3]] },
  { chord: 'G', mel: [[0, 'D5', 1], [1, 'G5', 1], [2, 'B5', 1]] },
  { chord: 'D', mel: [[0, 'A5', 2], [2, 'F#5', 1]] },
  { chord: 'Em', mel: [[0, 'G5', 1], [1, 'B5', 1], [2, 'G5', 1]] },
  { chord: 'C', mel: [[0, 'E5', 2], [2, 'C5', 1]] },
  { chord: 'G', mel: [[0, 'B4', 1], [1, 'D5', 1], [2, 'G5', 1]] },
  { chord: 'C', mel: [[0, 'A5', 1], [1, 'G5', 1], [2, 'E5', 1]] },
  { chord: 'D', mel: [[0, 'F#5', 1.5], [1.5, 'E5', 0.5], [2, 'D5', 1]] },
  { chord: 'G', mel: [[0, 'G5', 2]] },
];

const tone = (name: string, octave: number) => hz(`${name}${octave}`);

export function track(id: TrackId): { notes: Note[]; seconds: number } {
  if (id === 'base') {
    return song(BASE_BARS, 80, 4, (bar, t0, beat, i) => {
      const [r, third, fifth] = CHORDS[bar.chord];
      const out: Note[] = [
        // Bass: root on 1, fifth on 3 (soft triangle).
        { t: t0, len: beat * 1.9, wave: 'triangle', freq: tone(r, 2), vol: 0.3, hold: 0.3 },
        { t: t0 + 2 * beat, len: beat * 1.9, wave: 'triangle', freq: tone(fifth, 2), vol: 0.26, hold: 0.3 },
      ];
      // Thin pulse arpeggio in 8ths: the chord, quietly.
      const arp = [r, third, fifth, third, r, third, fifth, third];
      arp.forEach((n, k) => out.push({ t: t0 + (k * beat) / 2, len: beat * 0.45, wave: 'pulse', duty: 0.125, freq: tone(n, 4), vol: 0.04, lowpass: 1800 }));
      // A whisper of a hat on the off-beats (not in the last bar: a breath before the loop).
      if (i < BASE_BARS.length - 1) for (let k = 0; k < 4; k++) out.push({ t: t0 + (k + 0.5) * beat, len: 0.04, wave: 'noise', freq: 9000, vol: 0.025, lowpass: 6000 });
      return out;
    });
  }
  return song(VILLAGE_BARS, 108, 3, (bar, t0, beat) => {
    const [r, third, fifth] = CHORDS[bar.chord];
    const out: Note[] = [{ t: t0, len: beat * 0.95, wave: 'triangle', freq: tone(r, 2), vol: 0.32, hold: 0.2 }];
    // Oom-pah-pah: chord stabs on beats 2 and 3.
    for (const b of [1, 2]) {
      for (const n of [r, third, fifth]) out.push({ t: t0 + b * beat, len: beat * 0.35, wave: 'pulse', duty: 0.5, freq: tone(n, 4), vol: 0.028, lowpass: 2200 });
    }
    out.push({ t: t0 + beat, len: 0.03, wave: 'noise', freq: 8000, vol: 0.02, lowpass: 6000 });
    return out;
  });
}
