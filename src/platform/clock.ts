import { setClockOffset } from '../core/clock';
import { onAppForeground } from './lifecycle';

/**
 * Measure how far the device clock is off, from the Date header of the game's own server. HEAD with a
 * changing query, so neither the service worker's precache nor the HTTP cache answers. Offline (or a
 * host without the header): nothing changes. Accurate to about a second.
 */
export async function syncClock(): Promise<void> {
  try {
    const t0 = Date.now();
    const res = await fetch(`${import.meta.env.BASE_URL}?clock=${t0}`, { method: 'HEAD', cache: 'no-store' });
    const date = Date.parse(res.headers.get('date') ?? '');
    // A host page cached on the way carries an old date and an Age header: no use.
    if (!Number.isFinite(date) || Number(res.headers.get('age') ?? 0) > 0) return;
    const off = date + 500 - (t0 + Date.now()) / 2;
    setClockOffset(Math.abs(off) < 5000 ? 0 : off);
  } catch {
    // Offline: the device clock it is.
  }
}

/** Sync now and whenever the app comes back to the foreground. */
export function startClockSync() {
  void syncClock();
  onAppForeground(() => void syncClock());
}
