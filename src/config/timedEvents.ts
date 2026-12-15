/**
 * Timed events: a short limited-time mini-world next to the lumber yard, with its own currency, shop
 * and milestone track. Rules are in core/timedEvents.ts; this file is data only and JSON-shaped, so
 * a remote config can replace or add definitions (setEventDefs) without a new build.
 *
 * The mini-world: a special Giant Tree that drops goods as it is chopped, benches that turn the goods
 * into a product, and the product sells by itself for the event currency.
 */

/** A good and its icon in the UI kit. */
export interface EventGood {
  id: string;
  name: string;
  icon: string;
}

export interface EventUpgradeDef {
  id: string;
  name: string;
  desc: string;
  icon: string;
  /** helper: +perLevel crew; axe: +share of damage; bench: +perLevel benches; value: +share of the product's price. */
  effect: 'helper' | 'axe' | 'bench' | 'value';
  perLevel: number;
  cost: number;
  costScale: number;
  maxLevel: number;
}

/** What an event pays into the permanent progress (meta). */
export type EventReward =
  | { kind: 'diamonds'; amount: number }
  | { kind: 'gift'; amount: number }
  | { kind: 'gear'; id: string }
  | { kind: 'decor'; id: string };

export interface EventDef {
  id: string;
  name: string;
  blurb: string;
  /** ISO time it starts (UTC). */
  start: string;
  hours: number;
  /** Off = never runs by itself; the admin panel can still start it for testing. */
  enabled: boolean;
  color: number;
  /** icon: a UI kit frame or a picture of render/eventArt.ts. */
  currency: { name: string; icon: string };
  /** reward: currency for felling the first one. Each next one has hp x hpGrowth and pays x rewardGrowth. */
  giant: { name: string; art: string; hp: number; hpGrowth: number; reward: number; rewardGrowth: number };
  /** The good the Giant drops: one per hpPerDrop damage. */
  drop: EventGood & { hpPerDrop: number };
  product: EventGood & { uses: number; seconds: number; price: number };
  /** Start of the event: crew on the Giant, and benches. */
  startCrew: number;
  startBenches: number;
  upgrades: EventUpgradeDef[];
  /** Bought with the event currency, `limit` times each. */
  shop: { id: string; name: string; cost: number; limit: number; reward: EventReward }[];
  /** Currency earned in total (spending doesn't lower it) -> reward. */
  milestones: { at: number; reward: EventReward }[];
}

const DEFS: EventDef[] = [
  {
    id: 'winter_woods',
    name: 'Winter Woods',
    blurb: 'Chop the Frost Birch, build sleds!',
    start: '2026-12-19T09:00:00Z',
    hours: 48,
    enabled: false,
    color: 0x5886a3,
    currency: { name: 'Snowflakes', icon: 'snowflake' },
    giant: { name: 'Frost Birch', art: 'giant_birch', hp: 600, hpGrowth: 1.6, reward: 40, rewardGrowth: 1.2 },
    drop: { id: 'frost_log', name: 'Frost Logs', icon: 'icon_birch_log', hpPerDrop: 5 },
    product: { id: 'sled', name: 'Sleds', icon: 'icon_sleeper', uses: 4, seconds: 30, price: 2 },
    startCrew: 1,
    startBenches: 1,
    upgrades: [
      { id: 'helper', name: 'Winter helper', desc: '+1 on the Frost Birch', icon: 'icon_worker', effect: 'helper', perLevel: 1, cost: 30, costScale: 2.3, maxLevel: 6 },
      { id: 'axe', name: 'Ice axe', desc: '+40% damage', icon: 'icon_giant', effect: 'axe', perLevel: 0.4, cost: 25, costScale: 2, maxLevel: 8 },
      { id: 'bench', name: 'Sled bench', desc: '+1 bench', icon: 'icon_bench', effect: 'bench', perLevel: 1, cost: 50, costScale: 2.8, maxLevel: 5 },
      { id: 'value', name: 'Sled paint', desc: '+25% sled price', icon: 'icon_upgrade', effect: 'value', perLevel: 0.25, cost: 80, costScale: 2.5, maxLevel: 4 },
    ],
    shop: [
      { id: 'hat', name: 'Frost Beanie', cost: 9000, limit: 1, reward: { kind: 'gear', id: 'hat_winter' } },
      { id: 'shirt', name: 'Snowflake Sweater', cost: 14000, limit: 1, reward: { kind: 'gear', id: 'shirt_winter' } },
      { id: 'snowman', name: 'Snowman for Base', cost: 5000, limit: 1, reward: { kind: 'decor', id: 'snowman' } },
      { id: 'gift', name: 'Gift', cost: 3500, limit: 3, reward: { kind: 'gift', amount: 1 } },
      { id: 'diamonds', name: '10 diamonds', cost: 2200, limit: 5, reward: { kind: 'diamonds', amount: 10 } },
    ],
    milestones: [
      { at: 100, reward: { kind: 'diamonds', amount: 5 } },
      { at: 1000, reward: { kind: 'diamonds', amount: 10 } },
      { at: 5000, reward: { kind: 'gift', amount: 1 } },
      { at: 15000, reward: { kind: 'diamonds', amount: 20 } },
      { at: 40000, reward: { kind: 'gift', amount: 2 } },
      { at: 80000, reward: { kind: 'decor', id: 'lantern' } },
    ],
  },
];

let defs = DEFS;
export const eventDefs = () => defs;
/** Remote config: definitions here win over built-in ones with the same id. null = built-in only. */
export function setEventDefs(remote: EventDef[] | null) {
  defs = remote ? [...DEFS.filter((d) => !remote.some((r) => r.id === d.id)), ...remote] : DEFS;
}

/** Decorations for the Base street that only events give (GameState.meta.decor, kept for good). */
export const DECOR: Record<string, { name: string }> = {
  snowman: { name: 'Snowman' },
  lantern: { name: 'Ice Lantern' },
};
