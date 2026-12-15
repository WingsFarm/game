import { NOTIF_CATEGORIES } from '../../config/notifications';
import { emitGameEvent } from '../../core/events';
import { notifsResumed, planNotifications } from '../../core/notifications';
import { GameState } from '../../core/types';
import { CapacitorNotifications, capacitorPlugin } from './capacitorProvider';
import { NotificationProvider, NotifPermission, NotifTap } from './types';
import { NoopNotifications, WebNotifications } from './webProvider';

export type { NotifPermission, NotifTap } from './types';

/** Native app with the plugin > browser Notification API > nothing. */
function pickProvider(): NotificationProvider {
  const plugin = capacitorPlugin();
  if (plugin) return new CapacitorNotifications(plugin);
  if (typeof window !== 'undefined' && 'Notification' in window) return new WebNotifications();
  return new NoopNotifications();
}

/**
 * The notification service: the only way game code reaches a provider. On pause it plans from the
 * state (core/notifications.ts) and schedules; on resume it cancels what's pending. Analytics:
 * notif_permission, notif_scheduled, notif_opened.
 */
class NotificationService {
  private provider: NotificationProvider;
  /** Last known permission (pause handlers must decide synchronously). */
  private perm: NotifPermission = 'prompt';
  private tapHandler: ((tap: NotifTap) => void) | null = null;
  private pendingTap: NotifTap | null = null;

  constructor() {
    this.provider = pickProvider();
    void this.refresh();
    this.provider.onTap((tap) => {
      if (this.tapHandler) this.open(tap);
      else this.pendingTap = tap;
    });
  }

  get supported() {
    return this.provider.supported();
  }

  get permission(): NotifPermission {
    return this.perm;
  }

  async refresh(): Promise<NotifPermission> {
    this.perm = await this.provider.permission().catch(() => 'denied' as const);
    return this.perm;
  }

  /** The system prompt (after the in-game explanation). */
  async requestPermission(): Promise<NotifPermission> {
    this.perm = await this.provider.requestPermission().catch(() => 'denied' as const);
    emitGameEvent('notif_permission', { result: this.perm === 'granted' ? 'granted' : 'denied' });
    return this.perm;
  }

  /** App going to the background / closing: plan and schedule from the current state. */
  onPause(state: GameState, now = Date.now()) {
    if (!this.supported || this.perm !== 'granted') {
      if (state.meta.notifs) state.meta.notifs.scheduled = [];
      return;
    }
    const plan = planNotifications(state, now);
    void this.provider
      .schedule(plan.map((p) => ({ ...p, id: NOTIF_CATEGORIES[p.type].id })))
      .catch((err) => console.warn('[notifications] schedule failed', err));
    for (const p of plan) emitGameEvent('notif_scheduled', { type: p.type, inMinutes: Math.round((p.at - now) / 60000) });
  }

  /** Back in the game: what was due has been shown; cancel the rest. */
  onResume(state: GameState, now = Date.now()) {
    notifsResumed(state, now);
    void this.provider.cancelAll().catch(() => {});
    void this.refresh();
  }

  /** Where a tapped notification leads (the HUD opens the screen). A tap from before this is replayed. */
  setTapHandler(fn: ((tap: NotifTap) => void) | null) {
    this.tapHandler = fn;
    const tap = this.pendingTap;
    if (!fn || !tap) return;
    this.pendingTap = null;
    this.open(tap);
  }

  /** Reported here, not on arrival: a tap that launched the game comes in before analytics listens. */
  private open(tap: NotifTap) {
    emitGameEvent('notif_opened', { type: tap.type });
    this.tapHandler?.(tap);
  }
}

export const notifications = new NotificationService();
