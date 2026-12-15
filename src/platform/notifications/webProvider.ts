import { NOTIF_CATEGORIES, NotifType } from '../../config/notifications';
import { NotificationProvider, NotifPermission, NotifTap, ScheduledNotif } from './types';

/**
 * Browser Notification API. The web has no scheduled notifications, so this is best effort: timers
 * run while the page lives in the background (a hidden tab, a backgrounded home-screen app) and are
 * lost when the browser closes it. Shown through the service worker when there is one (Android
 * Chrome only allows that), else with `new Notification`. A tap on a service worker notification
 * comes back as a message from public/notif-sw.js, or as `?notif=<type>` when it had to open the app.
 */
export class WebNotifications implements NotificationProvider {
  readonly name = 'web';
  private timers: ReturnType<typeof setTimeout>[] = [];
  private shown: Notification[] = [];
  private tap: ((tap: NotifTap) => void) | null = null;
  /** A tap that arrived before onTap (app opened by the notification). */
  private early: NotifTap | null = null;

  constructor() {
    const fromUrl = new URLSearchParams(location.search).get('notif');
    if (fromUrl) {
      this.early = toTap(fromUrl);
      const url = new URL(location.href);
      url.searchParams.delete('notif');
      history.replaceState(null, '', url.pathname + url.search + url.hash);
    }
    navigator.serviceWorker?.addEventListener('message', (e: MessageEvent) => {
      const d = e.data as { kind?: string; type?: string } | null;
      if (d?.kind === 'notif-tap' && d.type) this.emit(toTap(d.type));
    });
  }

  supported() {
    return typeof Notification !== 'undefined';
  }

  async permission(): Promise<NotifPermission> {
    if (!this.supported()) return 'denied';
    return Notification.permission === 'default' ? 'prompt' : Notification.permission;
  }

  async requestPermission(): Promise<NotifPermission> {
    if (!this.supported()) return 'denied';
    const r = await Notification.requestPermission();
    return r === 'default' ? 'prompt' : r;
  }

  async schedule(list: ScheduledNotif[]) {
    await this.cancelAll();
    if ((await this.permission()) !== 'granted') return;
    for (const n of list) this.timers.push(setTimeout(() => void this.show(n), Math.max(0, n.at - Date.now())));
  }

  async cancelAll() {
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
    for (const n of this.shown) n.close();
    this.shown = [];
  }

  onTap(cb: (tap: NotifTap) => void) {
    this.tap = cb;
    if (this.early) cb(this.early);
    this.early = null;
  }

  private emit(tap: NotifTap | null) {
    if (!tap) return;
    if (this.tap) this.tap(tap);
    else this.early = tap;
  }

  private async show(n: ScheduledNotif) {
    const opts: NotificationOptions = { body: n.body, tag: `notif-${n.type}`, icon: 'icons/icon-192.png', data: { type: n.type } };
    const reg = await navigator.serviceWorker?.getRegistration().catch(() => undefined);
    if (reg?.active) return reg.showNotification(n.title, opts);
    try {
      const note = new Notification(n.title, opts);
      note.onclick = () => {
        window.focus();
        note.close();
        this.emit(toTap(n.type));
      };
      this.shown.push(note);
    } catch (err) {
      console.info('[notifications] could not show:', err);
    }
  }
}

function toTap(type: string): NotifTap | null {
  const cat = NOTIF_CATEGORIES[type as NotifType];
  return cat ? { type: cat.type, screen: cat.screen } : null;
}

/** No notifications on this platform. */
export class NoopNotifications implements NotificationProvider {
  readonly name = 'none';
  supported() {
    return false;
  }
  async permission(): Promise<NotifPermission> {
    return 'denied';
  }
  async requestPermission(): Promise<NotifPermission> {
    return 'denied';
  }
  async schedule() {}
  async cancelAll() {}
  onTap() {}
}
