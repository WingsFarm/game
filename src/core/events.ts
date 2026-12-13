/**
 * Game events (order offered, delivered, level up...) for analytics and UI feedback.
 * Core stays platform-free: it only emits; platform/analytics.ts and scenes subscribe.
 */
export type GameEventData = Record<string, string | number | boolean>;
type Listener = (name: string, data: GameEventData) => void;

const listeners = new Set<Listener>();

/** Subscribe; returns an unsubscribe function. */
export function onGameEvent(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function emitGameEvent(name: string, data: GameEventData = {}) {
  for (const fn of listeners) fn(name, data);
}
