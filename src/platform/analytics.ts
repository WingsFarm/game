import { GameEventData, onGameEvent } from '../core/events';

/**
 * Analytics. For now events are logged to the console and kept in `window.__analytics` (last 200).
 * Swap `send` for a real SDK (Firebase, GameAnalytics...) later.
 */
const TRACKED = new Set(['order_offered', 'order_delivered', 'order_expired', 'order_declined', 'city_level_up', 'orders_refreshed_ad',
  'diamonds_earned', 'diamonds_spent', 'shop_upgrade_bought', 'time_warp_used', 'mission_completed', 'mission_claimed', 'tutorial_step_start', 'tutorial_step_complete', 'tutorial_skipped', 'tutorial_completed', 'tutorial_restarted', 'tutorial_tip_shown', 'daily_reward_claimed', 'purchase_attempt',
  'gift_opened', 'item_equipped', 'auto_equip_used', 'item_upgraded', 'giant_damage_session', 'giant_felled', 'giant_unlock_viewed', 'crew_assigned',
  'map_unlocked', 'expedition_started', 'expedition_completed', 'expedition_level_up', 'expedition_upgrade_bought', 'expedition_tutorial_step', 'expedition_tutorial_done', 'expedition_tutorial_skipped',
  'prestige_offered', 'prestige_done', 'prestige_upgrade_bought', 'event_started', 'event_joined', 'event_completed', 'event_shop_purchase', 'event_milestone_claimed',
  'bush_spawned', 'bush_frenzy', 'bush_missed', 'bush_frenzy_doubled', 'sell_manual', 'collection_discovered', 'collection_page_completed', 'collection_page_claimed', 'market_demand_sold', 'big_order_started', 'big_order_completed', 'big_order_expired', 'notif_permission', 'notif_scheduled', 'notif_opened']);
const log: { t: number; name: string; data: GameEventData }[] = [];

/**
 * ADMIN (src/admin): `admin` = this device has balance overrides or unlocked the admin panel, so every
 * event carries admin: 1 (filter it out of dashboards). `muted` > 0 while an admin cheat runs: its
 * events (coins, diamonds, offline time, giant felled...) are not sent at all.
 */
export const analyticsFlags = { admin: false, muted: 0 };

/** Run an admin cheat without sending any analytics for what it causes. */
export function withoutAnalytics<T>(fn: () => T): T {
  analyticsFlags.muted++;
  try {
    return fn();
  } finally {
    analyticsFlags.muted--;
  }
}

function send(name: string, raw: GameEventData) {
  if (analyticsFlags.muted > 0) return;
  const data = analyticsFlags.admin ? { ...raw, admin: 1 } : raw;
  log.push({ t: Date.now(), name, data });
  if (log.length > 200) log.shift();
  console.debug(`[analytics] ${name}`, data);
}

/** Forward tracked game events to analytics. Call once at startup. */
export function startAnalytics() {
  (window as unknown as { __analytics: typeof log }).__analytics = log;
  onGameEvent((name, data) => TRACKED.has(name) && send(name, data));
}
