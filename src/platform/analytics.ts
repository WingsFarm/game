import { GameEventData, onGameEvent } from '../core/events';

/**
 * Analytics. For now events are logged to the console and kept in `window.__analytics` (last 200).
 * Swap `send` for a real SDK (Firebase, GameAnalytics...) later.
 */
const TRACKED = new Set(['order_offered', 'order_delivered', 'order_expired', 'order_declined', 'city_level_up', 'orders_refreshed_ad']);
const log: { t: number; name: string; data: GameEventData }[] = [];

function send(name: string, data: GameEventData) {
  log.push({ t: Date.now(), name, data });
  if (log.length > 200) log.shift();
  console.debug(`[analytics] ${name}`, data);
}

/** Forward tracked game events to analytics. Call once at startup. */
export function startAnalytics() {
  (window as unknown as { __analytics: typeof log }).__analytics = log;
  onGameEvent((name, data) => TRACKED.has(name) && send(name, data));
}
