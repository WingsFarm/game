import { NotifType } from '../../config/notifications';

export type NotifPermission = 'granted' | 'denied' | 'prompt';

/** One notification to show at `at` (ms since epoch). */
export interface ScheduledNotif {
  /** Stable per category (NOTIF_CATEGORIES[type].id). */
  id: number;
  type: NotifType;
  at: number;
  title: string;
  body: string;
  /** Screen a tap opens. */
  screen: string;
}

/** What a tap on a notification hands back to the game. */
export interface NotifTap {
  type: NotifType;
  screen: string;
}

/**
 * A local notification backend. Game code never uses one directly: it goes through
 * platform/notifications (the service), which picks the provider for the platform.
 */
export interface NotificationProvider {
  readonly name: string;
  /** Can show notifications at all on this platform. */
  supported(): boolean;
  permission(): Promise<NotifPermission>;
  /** Shows the system prompt if needed. */
  requestPermission(): Promise<NotifPermission>;
  /** Replace everything pending with `list`. */
  schedule(list: ScheduledNotif[]): Promise<void>;
  cancelAll(): Promise<void>;
  /** Called when the player taps one of ours (also one that launched the app). */
  onTap(cb: (tap: NotifTap) => void): void;
}
