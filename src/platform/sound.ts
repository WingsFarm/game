/**
 * Sound hooks for game code: playSfx('chop'), playSfx('frenzy', { combo }), setMusic('base').
 * Everything goes through the audio service (platform/audio/AudioService.ts): procedural chiptune
 * effects and loops, Music / SFX volume + mute from the saved settings. See ASSETS.md.
 */
import { audio, PlayOptions } from './audio/AudioService';
import { SFX, SfxId } from './audio/sfx';
import { TrackId } from './audio/music';

export type { SfxId, TrackId, PlayOptions };

export function playSfx(id: SfxId, opts?: PlayOptions) {
  audio.play(id, opts);
}

/** Older call sites: any id; unknown ids are ignored. */
export function playSound(id: string, opts?: PlayOptions) {
  if (id in SFX) audio.play(id as SfxId, opts);
}

export function setMusic(id: TrackId | null) {
  audio.music(id);
}
