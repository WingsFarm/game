import { NOTIF_CATEGORIES, NotifType } from '../../config/notifications';
import { NotificationProvider, NotifPermission, NotifTap, ScheduledNotif } from './types';

/**
 * Capacitor Local Notifications (@capacitor/local-notifications) for the Android / iOS app. Reached
 * through the Capacitor bridge global (Capacitor.Plugins.LocalNotifications), so the web build needs
 * no Capacitor package: add the plugin to the native project (npm i @capacitor/local-notifications,
 * npx cap sync) and this provider is picked automatically.
 */

interface LocalNotificationsPlugin {
  checkPermissions(): Promise<{ display: string }>;
  requestPermissions(): Promise<{ display: string }>;
  schedule(o: {
    notifications: { id: number; title: string; body: string; schedule: { at: Date; allowWhileIdle?: boolean }; extra?: unknown }[];
  }): Promise<unknown>;
  getPending(): Promise<{ notifications: { id: number }[] }>;
  cancel(o: { notifications: { id: number }[] }): Promise<void>;
  addListener(
    event: 'localNotificationActionPerformed',
    cb: (e: { notification: { id: number; extra?: { type?: string; screen?: string } } }) => void,
  ): unknown;
}

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  Plugins?: { LocalNotifications?: LocalNotificationsPlugin };
}

/** The plugin, when running inside a Capacitor native app that has it. */
export function capacitorPlugin(): LocalNotificationsPlugin | null {
  const cap = (globalThis as { Capacitor?: CapacitorGlobal }).Capacitor;
  return cap?.isNativePlatform?.() ? (cap.Plugins?.LocalNotifications ?? null) : null;
}

const toPermission = (display: string): NotifPermission => (display === 'granted' ? 'granted' : display === 'denied' ? 'denied' : 'prompt');

export class CapacitorNotifications implements NotificationProvider {
  readonly name = 'capacitor';
  constructor(private plugin: LocalNotificationsPlugin) {}

  supported() {
    return true;
  }

  async permission() {
    return toPermission((await this.plugin.checkPermissions()).display);
  }

  async requestPermission() {
    return toPermission((await this.plugin.requestPermissions()).display);
  }

  async schedule(list: ScheduledNotif[]) {
    await this.cancelAll();
    if (!list.length) return;
    await this.plugin.schedule({
      notifications: list.map((n) => ({
        id: n.id,
        title: n.title,
        body: n.body,
        schedule: { at: new Date(n.at), allowWhileIdle: true },
        extra: { type: n.type, screen: n.screen },
      })),
    });
  }

  async cancelAll() {
    const ours = new Set(Object.values(NOTIF_CATEGORIES).map((c) => c.id));
    const pending = (await this.plugin.getPending()).notifications.filter((n) => ours.has(n.id));
    if (pending.length) await this.plugin.cancel({ notifications: pending.map((n) => ({ id: n.id })) });
  }

  onTap(cb: (tap: NotifTap) => void) {
    this.plugin.addListener('localNotificationActionPerformed', ({ notification }) => {
      const type = notification.extra?.type as NotifType | undefined;
      const cat = type && NOTIF_CATEGORIES[type];
      if (cat) cb({ type: cat.type, screen: notification.extra?.screen ?? cat.screen });
    });
  }
}
