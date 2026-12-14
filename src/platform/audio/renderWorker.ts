/// <reference lib="webworker" />
/**
 * Renders sound buffers off the main thread (the music loops take ~0.5 s to synthesize on a desktop,
 * several seconds on a slow phone). Message in: { key, kind: 'sfx' | 'music', id }; out: { key, data }.
 */
import { track, TrackId } from './music';
import { SFX, SfxId } from './sfx';
import { render } from './synth';

self.onmessage = (e: MessageEvent<{ key: string; kind: 'sfx' | 'music'; id: string }>) => {
  const { key, kind, id } = e.data;
  let data: Float32Array;
  if (kind === 'sfx') data = render(SFX[id as SfxId].notes);
  else {
    const t = track(id as TrackId);
    data = render(t.notes, t.seconds);
  }
  (self as unknown as Worker).postMessage({ key, data }, [data.buffer]);
};
