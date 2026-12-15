/**
 * Local notification categories: what each one says (in the owner's voice) and which screen a tap
 * opens. Timing rules are in BALANCE.notifications; planning in core/notifications.ts.
 *
 * To add a category (expeditions, big-order deadlines...): add it here, add its planner in
 * core/notifications.ts (candidates), and put it in BALANCE.notifications.priority.
 */
export type NotifType = 'warehouse' | 'giant' | 'orders' | 'expedition' | 'daily' | 'event';

/** Details a planner passes to the copy. */
export interface NotifInfo {
  /** Fires after the event it announces already happened (e.g. moved past quiet hours). */
  late?: boolean;
  /** warehouse: the shelf that fills ("Products"). */
  shelf?: string;
  /** giant: its name. */
  giant?: string;
  /** orders: who ordered, or the Big Order's title: filled, or about to run out (expiring). */
  customer?: string;
  big?: boolean;
  expiring?: boolean;
  /** expedition: where the crew went. */
  dest?: string;
  /** event: its name (expiring = the last call before it ends). */
  event?: string;
  /** daily: what's waiting. */
  daily?: boolean;
  overnight?: boolean;
}

export interface NotifCategory {
  type: NotifType;
  /** Settings toggle label. */
  label: string;
  /** Screen opened on tap (a HUD 'ui:goto' id). */
  screen: string;
  /** Stable platform id (Capacitor needs a number per pending notification). */
  id: number;
  title(i: NotifInfo): string;
  body(i: NotifInfo): string;
}

export const NOTIF_CATEGORIES: Record<NotifType, NotifCategory> = {
  warehouse: {
    type: 'warehouse',
    label: 'Warehouse full',
    screen: 'warehouse',
    id: 1,
    title: () => 'The shelves are full!',
    body: (i) => `Boss here: the ${(i.shelf ?? 'warehouse').toLowerCase()} shelf is packed. Pop in and sell before it goes cheap!`,
  },
  giant: {
    type: 'giant',
    label: 'Giant Tree',
    screen: 'giant',
    id: 2,
    title: (i) => (i.late ? 'TIMBER!' : 'The Giant is wobbling...'),
    body: (i) =>
      i.late
        ? `The crew brought down the ${i.giant ?? 'Giant Tree'}! Come see what it unlocked.`
        : `The ${i.giant ?? 'Giant Tree'} is about to fall. Want to swing the last blow?`,
  },
  orders: {
    type: 'orders',
    label: 'Village orders',
    screen: 'city',
    id: 3,
    title: (i) => (i.expiring ? 'Big Order: last call!' : i.big ? 'Big Order filled!' : 'Order ready!'),
    body: (i) =>
      i.expiring
        ? `The ${i.customer} still needs a few things from us, and time is running out!`
        : i.big
          ? `Everything for the ${i.customer} is packed. Come collect our pay!`
          : `We have everything for ${i.customer ?? 'the village'}'s order. Let's go deliver it!`,
  },
  expedition: {
    type: 'expedition',
    label: 'Expeditions',
    screen: 'region',
    id: 5,
    title: () => 'Your crew is back!',
    body: (i) => `Your crew is back from the ${i.dest ?? 'expedition'}! Come see what they found.`,
  },
  event: {
    type: 'event',
    label: 'Events',
    screen: 'event',
    id: 6,
    title: (i) => (i.expiring ? `${i.event}: last call!` : `${i.event} is here!`),
    body: (i) => (i.expiring ? 'Not much time left, boss. Come spend what we earned!' : 'New wood, new work, and prizes we get nowhere else. Not for long!'),
  },
  daily: {
    type: 'daily',
    label: 'Daily rewards',
    screen: 'shop',
    id: 4,
    title: (i) => (i.overnight && !i.daily ? 'Overnight Bonus waiting' : 'Good morning!'),
    body: (i) =>
      i.daily && i.overnight
        ? 'Your daily reward and the Overnight Bonus are ready. Coffee is on me!'
        : i.overnight
          ? 'The night crew left you an Overnight Bonus. Come collect it!'
          : 'Your daily reward is ready. Keep that streak going!',
  },
};

export const NOTIF_TYPES = Object.keys(NOTIF_CATEGORIES) as NotifType[];

/** meta.settings keys: master switch and one per category (missing = on). */
export const NOTIF_MASTER_KEY = 'notif';
export const notifKey = (type: NotifType) => `notif_${type}`;
