import { GameEventData, onGameEvent } from '../core/events';

/**
 * Analytics. For now events are logged to the console and kept in `window.__analytics` (last 200).
 * Swap `send` for a real SDK (Firebase, GameAnalytics...) later.
 */
const TRACKED = new Set(['order_offered', 'order_delivered', 'order_expired', 'order_declined', 'city_level_up', 'orders_refreshed_ad',
  'diamonds_earned', 'diamonds_spent', 'shop_upgrade_bought', 'time_warp_used', 'mission_completed', 'mission_claimed', 'tutorial_step_start', 'tutorial_step_complete', 'tutorial_skipped', 'tutorial_completed', 'tutorial_restarted', 'tutorial_tip_shown', 'daily_reward_claimed', 'purchase_attempt',
  'gift_opened', 'item_equipped', 'auto_equip_used', 'item_upgraded', 'giant_damage_session', 'giant_felled', 'giant_unlock_viewed', 'crew_assigned',
  'bush_spawned', 'bush_frenzy', 'bush_missed', 'bush_frenzy_doubled', 'sell_manual']);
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
