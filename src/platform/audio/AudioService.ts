import { track, TrackId } from './music';
import { SFX, SfxId } from './sfx';
import { render, SAMPLE_RATE } from './synth';

/**
 * The one audio service: Web Audio graph master -> music / sfx gains, buffers rendered once from the
 * chiptune synth, per-sound instance caps + pitch jitter, and the player's settings.
 *
 * - Settings (music / sfx volume 0..1 and mute) live in GameState.meta.settings, so they are saved
 *   with the game; call apply() after changing them.
 * - Device mute: only Web Audio is used, which iOS treats as "ambient" (the silent switch mutes it);
 *   navigator.audioSession.type = 'ambient' says so explicitly where supported (Safari 16.4+).
 * - The context starts on the first user gesture (browser autoplay rules) and is suspended while the
 *   page is hidden, so nothing plays in the background.
 */
export interface AudioSettings {
  musicVolume: number;
  sfxVolume: number;
  musicMuted: boolean;
  sfxMuted: boolean;
}

export const DEFAULT_AUDIO: AudioSettings = { musicVolume: 0.35, sfxVolume: 0.8, musicMuted: false, sfxMuted: false };

/** Read audio settings from the saved settings record (missing keys = defaults). */
export function readAudioSettings(s: Record<string, string | number | boolean> | undefined): AudioSettings {
  const num = (k: string, d: number) => (typeof s?.[k] === 'number' ? Math.min(1, Math.max(0, s[k] as number)) : d);
  const bool = (k: string, d: boolean) => (typeof s?.[k] === 'boolean' ? (s[k] as boolean) : d);
  return {
    musicVolume: num('musicVolume', DEFAULT_AUDIO.musicVolume),
    sfxVolume: num('sfxVolume', DEFAULT_AUDIO.sfxVolume),
    musicMuted: bool('musicMuted', DEFAULT_AUDIO.musicMuted),
    sfxMuted: bool('sfxMuted', DEFAULT_AUDIO.sfxMuted),
  };
}

export interface PlayOptions {
  /** Bush frenzy combo (0-based): each step raises the pitch a semitone, up to an octave. */
  combo?: number;
  /** Extra pitch multiplier. */
  rate?: number;
  /** Extra volume multiplier. */
  volume?: number;
}

/** Music level at volume 1 (music sits well under the effects). */
const MUSIC_LEVEL = 0.5;
const FADE = 0.8;

class AudioService {
  private ctx: AudioContext | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private playing = new Map<string, { count: number; last: number }>();
  private settings: AudioSettings = { ...DEFAULT_AUDIO };
  private wantedTrack: TrackId | null = null;
  private current: { id: TrackId; src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private hidden = false;
  private installed = false;
  /** Off-thread renderer (null where workers aren't available: then buffers render inline). */
  private worker: Worker | null | undefined;
  private pending = new Set<string>();
  private warmed = false;

  /** Hook the first gesture (to start audio) and page visibility. Safe to call more than once. */
  install() {
    if (this.installed || typeof window === 'undefined') return;
    this.installed = true;
    const nav = navigator as unknown as { audioSession?: { type: string } };
    try {
      if (nav.audioSession) nav.audioSession.type = 'ambient';
    } catch {
      // Not supported: Web Audio is ambient on iOS anyway.
    }
    const unlock = () => {
      const a = this.context();
      if (a && a.state === 'suspended' && !this.hidden) void a.resume();
      if (a && !this.warmed) {
        this.warmed = true;
        this.warm();
      }
      this.syncMusic();
    };
    for (const ev of ['pointerdown', 'touchend', 'keydown']) window.addEventListener(ev, unlock, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => {
      this.hidden = document.visibilityState === 'hidden';
      const a = this.ctx;
      if (!a) return;
      if (this.hidden) void a.suspend();
      else void a.resume();
    });
  }

  /** Apply volume / mute settings (smoothly). */
  apply(settings: AudioSettings) {
    this.settings = settings;
    const a = this.ctx;
    if (!a || !this.musicGain || !this.sfxGain) return;
    const t = a.currentTime;
    this.musicGain.gain.setTargetAtTime(settings.musicMuted ? 0 : settings.musicVolume * MUSIC_LEVEL, t, 0.05);
    this.sfxGain.gain.setTargetAtTime(settings.sfxMuted ? 0 : settings.sfxVolume, t, 0.02);
    this.syncMusic();
  }

  /** Play a sound effect (dropped when its instance cap or min gap says so). */
  play(id: SfxId, opts: PlayOptions = {}) {
    if (this.settings.sfxMuted || this.settings.sfxVolume <= 0 || this.hidden) return;
    const a = this.ctx;
    if (!a || a.state !== 'running' || !this.sfxGain) return;
    const def = SFX[id];
    const now = a.currentTime;
    const p = this.playing.get(id) ?? { count: 0, last: -1 };
    if (p.count >= def.max || now - p.last < def.gap) return;
    const buf = this.buffers.get(`sfx:${id}`) ?? (this.request('sfx', id) ? null : this.buffer(`sfx:${id}`, () => render(def.notes)));
    if (!buf) return; // still rendering off-thread (only right after start-up)
    const src = a.createBufferSource();
    src.buffer = buf;
    let rate = (opts.rate ?? 1) * (1 + (Math.random() * 2 - 1) * def.jitter);
    if (opts.combo !== undefined) rate *= 2 ** (Math.min(12, Math.max(0, opts.combo)) / 12);
    src.playbackRate.value = rate;
    const g = a.createGain();
    g.gain.value = def.vol * (opts.volume ?? 1);
    src.connect(g).connect(this.sfxGain);
    p.count++;
    p.last = now;
    this.playing.set(id, p);
    src.onended = () => {
      p.count = Math.max(0, p.count - 1);
      g.disconnect();
    };
    src.start();
  }

  /** Which loop should play (null = silence); crossfades when it changes. */
  music(id: TrackId | null) {
    if (id === this.wantedTrack) return;
    this.wantedTrack = id;
    this.syncMusic();
  }

  private syncMusic() {
    const a = this.ctx;
    if (!a || !this.musicGain) return;
    const want = this.settings.musicMuted || this.settings.musicVolume <= 0 ? null : this.wantedTrack;
    if (this.current?.id === want) return;
    const t = a.currentTime;
    if (this.current) {
      const old = this.current;
      old.gain.gain.setTargetAtTime(0, t, FADE / 4);
      old.src.stop(t + FADE * 2);
      this.current = null;
    }
    if (!want) return;
    let buf = this.buffers.get(`music:${want}`);
    if (!buf) {
      // Rendered off-thread; syncMusic runs again when it arrives.
      if (this.request('music', want)) return;
      buf = this.buffer(`music:${want}`, () => {
        const { notes, seconds } = track(want);
        return render(notes, seconds);
      });
    }
    const src = a.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const gain = a.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.setTargetAtTime(1, t, FADE / 3);
    src.connect(gain).connect(this.musicGain);
    src.start(t);
    this.current = { id: want, src, gain };
  }

  private context(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    try {
      const a = new Ctor();
      const master = a.createGain();
      master.connect(a.destination);
      this.musicGain = a.createGain();
      this.sfxGain = a.createGain();
      this.musicGain.connect(master);
      this.sfxGain.connect(master);
      this.ctx = a;
      this.apply(this.settings);
      return a;
    } catch {
      return null;
    }
  }

  private buffer(key: string, make: () => Float32Array): AudioBuffer {
    let b = this.buffers.get(key);
    if (!b) {
      const data = make();
      b = this.ctx!.createBuffer(1, Math.max(1, data.length), SAMPLE_RATE);
      b.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
      this.buffers.set(key, b);
    }
    return b;
  }

  /**
   * Ask the worker for a buffer. Returns false when there is no worker (the caller renders inline);
   * true when it is (or already was) requested.
   */
  private request(kind: 'sfx' | 'music', id: string): boolean {
    if (this.worker === undefined) {
      try {
        this.worker = new Worker(new URL('./renderWorker.ts', import.meta.url), { type: 'module' });
        this.worker.onmessage = (e: MessageEvent<{ key: string; data: Float32Array }>) => {
          this.pending.delete(e.data.key);
          if (!this.ctx || this.buffers.has(e.data.key)) return;
          this.buffer(e.data.key, () => e.data.data);
          if (e.data.key.startsWith('music:')) this.syncMusic();
        };
        this.worker.onerror = () => (this.worker = null);
      } catch {
        this.worker = null;
      }
    }
    if (!this.worker) return false;
    const key = `${kind}:${id}`;
    if (!this.pending.has(key)) {
      this.pending.add(key);
      this.worker.postMessage({ key, kind, id });
    }
    return true;
  }

  /** Render every effect up front (after the first gesture) so the first play of each has no hitch. */
  warm() {
    if (!this.ctx) return;
    for (const id of Object.keys(SFX) as SfxId[]) if (!this.buffers.has(`sfx:${id}`) && !this.request('sfx', id)) this.buffer(`sfx:${id}`, () => render(SFX[id].notes));
  }
}

export const audio = new AudioService();
