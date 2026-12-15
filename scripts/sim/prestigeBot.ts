/**
 * Prestige and timed events for the headless bots (playtest/bot.ts).
 * Prestige: move as soon as it is possible, then spend the stars on the cheapest upgrade, again and again.
 * Event: open it every session, tap its Giant for a while, buy upgrades first and shop items at the end.
 */
import { PRESTIGE_UPGRADES } from '../../src/config/prestige';
import { buyPrestigeUpgrade, doPrestige, prestigeBlocked, prestigeUpgradeCost } from '../../src/core/prestige';
import {
  adminStartEvent, buyEventItem, buyEventUpgrade, claimEventMilestone, eventRun, eventUpgradeCost, joinEvent, shopLeft, tapEventGiant, updateEvents,
} from '../../src/core/timedEvents';
import { GameState } from '../../src/core/types';

/** One finished (or, for the last one, unfinished) run of a save. */
export interface RunLog {
  /** 1 = the first town. */
  run: number;
  /** Wall and played seconds when it started. */
  at: number;
  atActive: number;
  /** Seconds to each Giant from the run's start: wall, played. */
  giants: Record<string, { wall: number; active: number }>;
  /** Set when the run ended with a move. */
  done: boolean;
  wall: number;
  active: number;
  earned: number;
  stars: number;
}

/** Move if possible; returns the stars paid (0 = not yet). */
export function tryPrestige(s: GameState, doubled: boolean, now: number): number {
  return prestigeBlocked(s) ? 0 : doPrestige(s, doubled, now);
}

export function spendStars(s: GameState): string[] {
  const bought: string[] = [];
  for (;;) {
    const u = PRESTIGE_UPGRADES.map((x) => ({ id: x.id, cost: prestigeUpgradeCost(s, x.id) }))
      .filter((x): x is { id: string; cost: number } => x.cost !== null)
      .sort((a, b) => a.cost - b.cost)[0];
    if (!u || !buyPrestigeUpgrade(s, u.id)) return bought;
    bought.push(u.id);
  }
}

export interface EventLog {
  id: string;
  earned: number;
  giants: number;
  milestones: number;
  bought: Record<string, number>;
}

/** Start the (disabled) sample event at `now`. */
export const startEventFor = (s: GameState, id: string, now: number) => adminStartEvent(s, id, now);

/** One second of a session with the event open (tapping = this second's tap goes to its Giant). */
export function playEvent(s: GameState, now: number, tapping: boolean): EventLog | null {
  const w = updateEvents(s, now);
  if (!w) return null;
  joinEvent(s, now);
  const r = eventRun(s, w);
  if (!r) return null;
  if (tapping) tapEventGiant(w.def, r);
  while (claimEventMilestone(s, w.def, r));
  const hoursLeft = (w.end - now) / 3600000;
  // Growth pays back in the first day and a half; then save for the shop, dearest (exclusive) first.
  if (hoursLeft > 12) {
    const u = [...w.def.upgrades].map((x) => ({ x, cost: eventUpgradeCost(r, x) })).filter((x) => x.cost !== null).sort((a, b) => a.cost! - b.cost!)[0];
    if (u) buyEventUpgrade(r, u.x);
  }
  if (hoursLeft <= 12) for (const i of [...w.def.shop].sort((a, b) => b.cost - a.cost)) while (shopLeft(s, r, i) > 0 && buyEventItem(s, w.def, r, i.id));
  return { id: r.id, earned: Math.round(r.earned), giants: r.felled, milestones: r.claimed, bought: { ...r.bought } };
}

