/**
 * Sound hook: scenes call playSound('diamond') etc. Sounds listed in SYNTH are short Web Audio tones;
 * the rest are silent until a real implementation (Phaser sound or a native plugin) is dropped in.
 */

type Tone = { from: number; to: number; seconds: number; type: OscillatorType; volume: number };

/** Synthesized sounds: a pitch sweep from -> to Hz. */
const SYNTH: Record<string, Tone> = {
  /** Tap on a growing tree: a soft rising pop. */
  grow: { from: 440, to: 880, seconds: 0.12, type: 'sine', volume: 0.15 },
};

let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (ctx) return ctx;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  ctx = new Ctor();
  return ctx;
}

export function playSound(id: string) {
  const tone = SYNTH[id];
  if (!tone) {
    console.debug(`[sound] ${id}`);
    return;
  }
  try {
    const a = audio();
    if (!a) return;
    if (a.state === 'suspended') void a.resume();
    const t = a.currentTime;
    const osc = a.createOscillator();
    const gain = a.createGain();
    osc.type = tone.type;
    osc.frequency.setValueAtTime(tone.from, t);
    osc.frequency.exponentialRampToValueAtTime(tone.to, t + tone.seconds);
    gain.gain.setValueAtTime(tone.volume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + tone.seconds);
    osc.connect(gain).connect(a.destination);
    osc.start(t);
    osc.stop(t + tone.seconds);
  } catch {
    // No audio on this device: stay silent.
  }
}
