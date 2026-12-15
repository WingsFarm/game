import { BALANCE } from '../config/balance';
import { NOTIF_CATEGORIES, NOTIF_MASTER_KEY, NotifInfo, notifKey, NotifType, NOTIF_TYPES } from '../config/notifications';
import { RESOURCES, ResourceKind } from '../config/resources';
import { counter } from './counters';
import { expeditionReturns } from './expeditions';
import { clockOffset } from './clock';
import { currentGiant, giantEta } from './giant';
import { dailyStatus, dateKey } from './meta';
import { offlineMaxSeconds, overnightBonusShare } from './modifiers';
import { emptyLedger, offlineRates, runChunk } from './offline';
import { kindCap } from './storage';
import { eventNotifTimes } from './timedEvents';
import { GameState, NotifRecord } from './types';

/**
 * Local notifications, the pure half: what to tell the player while they're away and when. The
 * platform layer (platform/notifications) calls planNotifications when the app goes to the background
 * and hands the result to whichever provider runs (Capacitor, browser, none).
 *
 * 1. Candidates: each category's planner says when its event happens, from the same throughput model
 *    as offline progress (shelves filling, an order's goods made) or from the game's clocks (Giant Tree
 *    crew DPS, the daily reward date). Nothing past the offline cap: progress stops there.
 * 2. Limits (BALANCE.notifications): per-day cap, quiet hours, a gap between any two, nothing right
 *    after the player left. In priority order, each candidate takes the earliest time the rules allow.
 */

const N = () => BALANCE.notifications;
const HOUR = 3600 * 1000;

/** One planned notification (times in ms since epoch). */
export interface PlannedNotif {
  type: NotifType;
  at: number;
  title: string;
  body: string;
  /** Screen a tap opens. */
  screen: string;
}

/** A category's wish: the event happens at `due`; fire from `at` on. */
interface Candidate {
  type: NotifType;
  at: number;
  due: number;
  /** No use after this (dropped if the rules push it later). */
  until?: number;
  info: NotifInfo;
}

// --- Settings -------------------------------------------------------------------------------------

type Settings = GameState['meta']['settings'];

export const notifMasterOn = (settings: Settings) => settings[NOTIF_MASTER_KEY] !== false;
export const notifTypeOn = (settings: Settings, type: NotifType) => notifMasterOn(settings) && settings[notifKey(type)] !== false;

// --- History --------------------------------------------------------------------------------------

const notifMeta = (s: GameState) => (s.meta.notifs ??= { scheduled: [], sent: [] });

/**
 * Back in the game: scheduled notifications whose time has passed were shown (they count toward the
 * daily cap and the gap); the rest are cancelled by the caller. Keeps two days of history.
 */
export function notifsResumed(s: GameState, now: number) {
  const m = notifMeta(s);
  m.sent = [...m.sent, ...m.scheduled.filter((n) => n.at <= now)].filter((n) => n.at > now - 48 * HOUR);
  m.scheduled = [];
}

/** The player saw an offline report: one of the moments to offer notifications. */
export function notifOfflineSeen(s: GameState) {
  notifMeta(s).offlineSeen = true;
}

/**
 * Time to offer notifications (once): after the tutorial, the first time the player comes back to an
 * offline report or once the Giant Tree has taken damage.
 */
export function notifAskDue(s: GameState): boolean {
  const m = s.meta.notifs;
  if (m?.asked || !s.meta.tutorial.done) return false;
  return !!m?.offlineSeen || counter(s, 'giantDamage') > 0;
}

export function notifAsked(s: GameState, answer: 'granted' | 'denied' | 'later') {
  notifMeta(s).asked = answer;
}

// --- Candidates -----------------------------------------------------------------------------------

const SHELF_NAMES: Record<ResourceKind, string> = { log: 'Logs', material: 'Materials', part: 'Parts', product: 'Products' };

/** First shelf to fill, first order to become deliverable and the started Big Order filling up, looking ahead with the offline model. */
export function lookAhead(s: GameState, seconds: number): { full?: { t: number; kind: ResourceKind }; order?: { t: number; index: number }; big?: { t: number } } {
  const step = N().planStep;
  const rates = offlineRates(s);
  const pool: Record<string, number> = { ...s.stock };
  const kinds = [...new Set(RESOURCES.map((r) => r.kind))];
  const total = (kind: ResourceKind) => RESOURCES.reduce((n, r) => (r.kind === kind ? n + Math.max(0, pool[r.id] ?? 0) : n), 0);
  const isFull = (kind: ResourceKind) => total(kind) >= kindCap(s, kind) - N().fullSlack;
  const ready = (i: number) => s.city.orders[i].items.every((it) => (pool[it.res] ?? 0) >= it.qty);
  // Already full / ready when the player left: they know.
  const fullAtStart = new Set(kinds.filter(isFull));
  const orders = s.city.orders.map((_, i) => i).filter((i) => s.city.orders[i].items.length > 0 && !ready(i));
  const out: ReturnType<typeof lookAhead> = {};
  const ledger = emptyLedger();
  const big = s.city.big;
  for (let t = 0; t < seconds && (!out.full || !out.order || (big?.started && !out.big)); ) {
    const dt = Math.min(step, seconds - t);
    runChunk(s, rates, pool, dt, ledger);
    t += dt;
    if (!out.full) {
      const kind = kinds.find((k) => !fullAtStart.has(k) && isFull(k));
      if (kind) out.full = { t, kind };
    }
    if (!out.order) {
      const index = orders.find(ready);
      if (index !== undefined) out.order = { t, index };
    }
    if (big?.started && !out.big && big.items.every((i) => i.got + (ledger.order[i.res] ?? 0) >= i.qty)) out.big = { t };
  }
  return out;
}

/** Next local `hour`:00 at or after `t` (ms). */
function nextAtHour(t: number, hour: number): number {
  const d = new Date(t);
  d.setHours(hour, 0, 0, 0);
  if (d.getTime() < t) d.setDate(d.getDate() + 1);
  return d.getTime();
}

function candidates(s: GameState, now: number): Candidate[] {
  const out: Candidate[] = [];
  const horizon = Math.min(N().horizonHours * HOUR, offlineMaxSeconds(s) * 1000);
  const on = (type: NotifType) => notifTypeOn(s.meta.settings, type);

  if (on('warehouse') || on('orders')) {
    const ahead = lookAhead(s, horizon / 1000);
    if (on('warehouse') && ahead.full) {
      const due = now + ahead.full.t * 1000;
      out.push({ type: 'warehouse', at: due, due, info: { shelf: SHELF_NAMES[ahead.full.kind] } });
    }
    // One of these at a time: the Big Order (filled, or its last call) before a Village order.
    const big = s.city.big;
    const last = big && !ahead.big ? big.left * 1000 - N().bigOrderLeadHours * HOUR : -1;
    if (on('orders') && big && ahead.big) {
      const due = now + ahead.big.t * 1000;
      out.push({ type: 'orders', at: due, due, info: { customer: big.title, big: true } });
    } else if (on('orders') && big && last > 0) {
      out.push({ type: 'orders', at: now + last, due: now + last, until: now + big.left * 1000 - HOUR / 4, info: { customer: big.title, big: true, expiring: true } });
    } else if (on('orders') && ahead.order) {
      const o = s.city.orders[ahead.order.index];
      const due = now + ahead.order.t * 1000;
      out.push({ type: 'orders', at: due, due, info: { customer: o.customer } });
    }
  }

  if (on('giant')) {
    const eta = giantEta(s) * 1000;
    if (eta < horizon) {
      const due = now + eta;
      out.push({ type: 'giant', at: Math.max(now, due - N().giantLeadMinutes * 60 * 1000), due, info: { giant: currentGiant(s).name } });
    }
  }

  if (on('expedition')) {
    // The first crew back (expeditions run on the wall clock, not capped like production).
    const next = expeditionReturns(s)
      .filter((r) => r.at >= 0 && r.at * 1000 < N().horizonHours * HOUR)
      .sort((a, b) => a.at - b.at)[0];
    if (next) out.push({ type: 'expedition', at: now + next.at * 1000, due: now + next.at * 1000, info: { dest: next.dest } });
  }

  if (on('event')) {
    // Event times are on the game clock, notifications fire on the device's.
    const off = clockOffset();
    for (const e of eventNotifTimes(s, now + off)) {
      const at = e.at - off;
      if (at - now < N().horizonHours * HOUR) out.push({ type: 'event', at, due: at, until: e.until - off, info: { event: e.name, expiring: e.ending } });
    }
  }

  if (on('daily')) {
    // The next morning (dailyHour) when the daily reward or the Overnight Bonus is waiting.
    let t = nextAtHour(now + N().recentMinutes * 60 * 1000, N().dailyHour);
    for (let i = 0; i < 2; i++, t = nextAtHour(t + 1, N().dailyHour)) {
      const day = dateKey(new Date(t));
      const daily = dailyStatus(s.meta, day).ready;
      const overnight =
        overnightBonusShare(s) > 0 && t - now >= BALANCE.offline.overnight.minHours * HOUR && s.meta.overnight?.lastDate !== day;
      if (daily || overnight) {
        out.push({ type: 'daily', at: t, due: t, info: { daily, overnight } });
        break;
      }
    }
  }
  return out;
}

// --- Limits ---------------------------------------------------------------------------------------

const inQuiet = (hour: number) => {
  const { quietStart: a, quietEnd: b } = N();
  return a > b ? hour >= a || hour < b : hour >= a && hour < b;
};

/** `t` moved out of quiet hours (to quietEnd:00). */
export function outOfQuiet(t: number): number {
  for (let i = 0; i < 48 && inQuiet(new Date(t).getHours()); i++) t = nextAtHour(t + 1, N().quietEnd);
  return t;
}

const startOfNextDay = (t: number) => {
  const d = new Date(t);
  d.setHours(24, 0, 0, 0);
  return d.getTime();
};

/**
 * Fit candidates into the rules, highest priority first: each moves to the earliest time that is out of
 * quiet hours, after the "just played" window, minGapHours from every other (sent or planned), and on
 * a day with room. Dropped if that lands past the horizon.
 */
export function placeNotifs(cands: Candidate[], now: number, sent: NotifRecord[]): (Candidate & { at: number })[] {
  const { maxPerDay, minGapHours, recentMinutes, horizonHours, priority } = N();
  const gap = minGapHours * HOUR;
  const placed: Candidate[] = [];
  const rank = (c: Candidate) => {
    const i = priority.indexOf(c.type);
    return i < 0 ? priority.length : i;
  };
  for (const c of [...cands].sort((a, b) => rank(a) - rank(b) || a.at - b.at)) {
    const end = Math.min(now + horizonHours * HOUR, c.until ?? Infinity);
    let t = Math.max(c.at, now + recentMinutes * 60 * 1000);
    let ok = false;
    for (let i = 0; i < 20 && t <= end; i++) {
      t = outOfQuiet(t);
      const others = [...sent, ...placed];
      const clash = others.find((o) => Math.abs(o.at - t) < gap);
      if (clash) {
        t = clash.at + gap;
        continue;
      }
      const day = dateKey(new Date(t));
      if (others.filter((o) => dateKey(new Date(o.at)) === day).length >= maxPerDay) {
        t = startOfNextDay(t);
        continue;
      }
      ok = t <= end;
      break;
    }
    if (ok) placed.push({ ...c, at: t });
  }
  return placed.sort((a, b) => a.at - b.at);
}

/**
 * What to schedule now that the player leaves (`now` = ms). Empty when notifications are off. Records
 * the plan in meta.notifs.scheduled (notifsResumed reads it back).
 */
export function planNotifications(s: GameState, now: number): PlannedNotif[] {
  const m = notifMeta(s);
  m.scheduled = [];
  if (!notifMasterOn(s.meta.settings) || !s.meta.tutorial.done) return [];
  const sent = m.sent.filter((n) => n.at <= now);
  const plan = placeNotifs(candidates(s, now), now, sent).map((c) => {
    const cat = NOTIF_CATEGORIES[c.type];
    const info = { ...c.info, late: c.at >= c.due && c.type === 'giant' };
    return { type: c.type, at: c.at, title: cat.title(info), body: cat.body(info), screen: cat.screen };
  });
  m.scheduled = plan.map((p) => ({ type: p.type, at: p.at }));
  return plan;
}

/** Categories with a planner (Settings shows a toggle for each). */
export const NOTIF_LIVE: NotifType[] = NOTIF_TYPES;
