import { BALANCE } from '../config/balance';
import { DECOR, EventDef, eventDefs, EventReward, EventUpgradeDef } from '../config/timedEvents';
import { GEAR_BY_ID } from '../config/gear';
import { clockSynced } from './clock';
import { emitGameEvent } from './events';
import { grantFreeGift } from './gear';
import { grantDiamonds } from './modifiers';
import { EventRun, EventsState, GameState } from './types';

/**
 * Timed events (config/timedEvents.ts). Progress lives in GameState.events, apart from the run and
 * from meta; rewards go to meta. Runs on the wall clock (core/clock.ts), not in stepWorld: each
 * updateEvents call produces what was made since the last one, so time away counts too (capped per
 * absence, and never past the end). `now` is ms on the game clock everywhere.
 */

const E = BALANCE.events;
const HOUR = 3600 * 1000;

/** live: playing; closing: over, but the shop is still open for a while. */
export type EventPhase = 'soon' | 'live' | 'closing' | 'over';
export interface EventWindow {
  def: EventDef;
  start: number;
  end: number;
  phase: EventPhase;
}

export const eventsOf = (s: GameState): EventsState => (s.events ??= { run: null, done: [], lastSeen: 0 });

/** An unverified clock never runs back past what the save has seen. */
export function eventNow(s: GameState, now: number): number {
  const e = eventsOf(s);
  const t = clockSynced() ? now : Math.max(now, e.lastSeen);
  e.lastSeen = t;
  return t;
}

/** When a definition runs: its schedule, or the admin test start. Null = not scheduled. */
export function eventWindow(s: GameState, def: EventDef, now: number): EventWindow | null {
  const test = s.events?.test?.id === def.id ? s.events.test : null;
  if (!test && !def.enabled) return null;
  const start = test ? test.start : Date.parse(def.start);
  if (!Number.isFinite(start)) return null;
  const end = start + def.hours * HOUR;
  const phase = now < start ? 'soon' : now < end ? 'live' : now < end + E.shopGraceHours * HOUR ? 'closing' : 'over';
  return { def, start, end, phase };
}

/** The event to show now: a live one, else one whose shop is still open to a player who took part. */
export function currentEvent(s: GameState, now: number): EventWindow | null {
  const all = eventDefs().map((d) => eventWindow(s, d, now)).filter((w): w is EventWindow => !!w);
  return all.find((w) => w.phase === 'live') ?? all.find((w) => w.phase === 'closing' && !!eventRun(s, w)?.joined) ?? null;
}

/** The save's progress in this event, if it has any. */
export function eventRun(s: GameState, w: EventWindow): EventRun | null {
  const r = s.events?.run;
  return r && r.id === w.def.id && r.start === w.start ? r : null;
}

const freshRun = (w: EventWindow): EventRun => ({
  id: w.def.id, start: w.start, joined: false, last: 0, tokens: 0, earned: 0, hp: w.def.giant.hp, felled: 0, dropWork: 0, drops: 0, made: 0, work: 0, upgrades: {}, bought: {}, claimed: 0, ended: false,
});

// --- Numbers ----------------------------------------------------------------------------------------

const sum = (def: EventDef, r: EventRun, effect: EventUpgradeDef['effect']) =>
  def.upgrades.reduce((n, u) => (u.effect === effect ? n + (r.upgrades[u.id] ?? 0) * u.perLevel : n), 0);

export const eventCrew = (def: EventDef, r: EventRun) => def.startCrew + sum(def, r, 'helper');
export const eventBenches = (def: EventDef, r: EventRun) => def.startBenches + sum(def, r, 'bench');
export const eventTapDamage = (def: EventDef, r: EventRun) => E.tapDamage * (1 + sum(def, r, 'axe'));
export const eventDps = (def: EventDef, r: EventRun) => eventCrew(def, r) * E.crewDps * (1 + sum(def, r, 'axe'));
export const eventPrice = (def: EventDef, r: EventRun) => def.product.price * (1 + sum(def, r, 'value'));
export const eventGiantHp = (def: EventDef, felled: number) => Math.round(def.giant.hp * Math.pow(def.giant.hpGrowth, felled));

/** Currency for felling the next one. */
export const eventGiantReward = (def: EventDef, felled: number) => Math.round(def.giant.reward * Math.pow(def.giant.rewardGrowth, felled));

function earn(r: EventRun, n: number) {
  r.tokens += n;
  r.earned += n;
}

function damage(def: EventDef, r: EventRun, amount: number) {
  r.dropWork += amount;
  const n = Math.floor(r.dropWork / def.drop.hpPerDrop);
  r.drops += n;
  r.dropWork -= n * def.drop.hpPerDrop;
  r.hp -= amount;
  while (r.hp <= 0) {
    earn(r, eventGiantReward(def, r.felled));
    r.felled++;
    r.hp += eventGiantHp(def, r.felled);
  }
}

/** Crew, benches and sales for `seconds`. */
function produce(def: EventDef, r: EventRun, seconds: number) {
  for (let left = seconds; left > 0; left -= E.step) {
    const dt = Math.min(E.step, left);
    damage(def, r, eventDps(def, r) * dt);
    // Benches work only while there are goods for the next batch.
    const work = r.work + (eventBenches(def, r) * dt) / def.product.seconds;
    const batches = Math.min(Math.floor(r.drops / def.product.uses), Math.floor(work));
    // Short of goods: at most one batch stays prepared.
    r.work = Math.min(1, work - batches);
    r.drops -= batches * def.product.uses;
    r.made += batches;
    earn(r, batches * eventPrice(def, r));
  }
}

// --- Flow --------------------------------------------------------------------------------------------

/** Once a second (and after time away): start, production, end. Returns the event to show. */
export function updateEvents(s: GameState, clock: number): EventWindow | null {
  const now = eventNow(s, clock);
  const e = eventsOf(s);
  const old = e.run;
  if (old) {
    const def = eventDefs().find((d) => d.id === old.id);
    const win = def ? eventWindow(s, def, now) : null;
    const same = win?.start === old.start;
    if (def && old.joined && !old.ended) {
      const end = old.start + def.hours * HOUR;
      const to = Math.min(now, end);
      if (to > old.last) {
        produce(def, old, Math.min((to - old.last) / 1000, E.maxAwayHours * 3600));
        old.last = to;
      }
      if (now >= end || !same) finish(s, def, old);
    }
    // Over, taken off the schedule, or moved: the save is free for the next one.
    if (!same || win?.phase === 'over' || (win?.phase === 'closing' && !old.joined)) {
      e.done = [...e.done, old.id].slice(-20);
      e.run = null;
    }
  }
  const w = currentEvent(s, now);
  if (w?.phase === 'live' && e.run?.id !== w.def.id) {
    e.run = freshRun(w);
    emitGameEvent('event_started', { id: w.def.id, hoursLeft: Math.round((w.end - now) / HOUR) });
  }
  return w;
}

/** The player opens the event for the first time: production starts. */
export function joinEvent(s: GameState, clock: number): boolean {
  const now = eventNow(s, clock);
  const w = currentEvent(s, now);
  const r = w && eventRun(s, w);
  if (!w || !r || r.joined || w.phase !== 'live') return false;
  r.joined = true;
  r.last = now;
  emitGameEvent('event_joined', { id: r.id, hoursLeft: Math.round((w.end - now) / HOUR) });
  return true;
}

/** The event ends: milestones reached but not claimed are paid. */
function finish(s: GameState, def: EventDef, r: EventRun) {
  while (claimEventMilestone(s, def, r));
  r.ended = true;
  emitGameEvent('event_completed', { id: r.id, earned: Math.round(r.earned), giants: r.felled, milestones: r.claimed, allMilestones: r.claimed >= def.milestones.length ? 1 : 0 });
}

/** A tap on the event Giant; returns the damage. */
export function tapEventGiant(def: EventDef, r: EventRun): number {
  if (!r.joined || r.ended) return 0;
  const d = eventTapDamage(def, r);
  damage(def, r, d);
  return d;
}

export function eventUpgradeCost(r: EventRun, u: EventUpgradeDef): number | null {
  const level = r.upgrades[u.id] ?? 0;
  return level >= u.maxLevel ? null : Math.ceil(u.cost * Math.pow(u.costScale, level));
}

export function buyEventUpgrade(r: EventRun, u: EventUpgradeDef): boolean {
  const cost = eventUpgradeCost(r, u);
  if (cost === null || r.ended || r.tokens < cost) return false;
  r.tokens -= cost;
  r.upgrades[u.id] = (r.upgrades[u.id] ?? 0) + 1;
  return true;
}

// --- Rewards ------------------------------------------------------------------------------------------

export function rewardText(r: EventReward): string {
  switch (r.kind) {
    case 'diamonds':
      return `${r.amount} diamonds`;
    case 'gift':
      return r.amount > 1 ? `${r.amount} Gifts` : '1 Gift';
    case 'gear':
      return GEAR_BY_ID[r.id]?.name ?? 'Outfit';
    case 'decor':
      return DECOR[r.id]?.name ?? 'Decoration';
  }
}

function grant(s: GameState, r: EventReward) {
  switch (r.kind) {
    case 'diamonds':
      return grantDiamonds(s, r.amount, 'event');
    case 'gift':
      for (let i = 0; i < r.amount; i++) grantFreeGift(s);
      return;
    case 'gear':
      s.meta.gear[r.id] = Math.max(1, s.meta.gear[r.id] ?? 0);
      return;
    case 'decor':
      s.meta.decor = [...new Set([...(s.meta.decor ?? []), r.id])];
  }
}

/** Outfits and decorations are one of a kind: no second copy for sale. */
const owned = (s: GameState, r: EventReward) => (r.kind === 'gear' ? (s.meta.gear[r.id] ?? 0) > 0 : r.kind === 'decor' ? !!s.meta.decor?.includes(r.id) : false);

/** How many of a shop item are left (0 = sold out or already owned). */
export const shopLeft = (s: GameState, r: EventRun, item: EventDef['shop'][number]) => (owned(s, item.reward) ? 0 : Math.max(0, item.limit - (r.bought[item.id] ?? 0)));

export function buyEventItem(s: GameState, def: EventDef, r: EventRun, id: string): boolean {
  const item = def.shop.find((x) => x.id === id);
  if (!item || shopLeft(s, r, item) <= 0 || r.tokens < item.cost) return false;
  r.tokens -= item.cost;
  r.bought[id] = (r.bought[id] ?? 0) + 1;
  grant(s, item.reward);
  emitGameEvent('event_shop_purchase', { event: def.id, item: id, cost: item.cost });
  return true;
}

export const eventMilestoneReady = (def: EventDef, r: EventRun) => r.claimed < def.milestones.length && r.earned >= def.milestones[r.claimed].at;

/** Claim the next milestone (they go in order). */
export function claimEventMilestone(s: GameState, def: EventDef, r: EventRun): boolean {
  if (!eventMilestoneReady(def, r)) return false;
  grant(s, def.milestones[r.claimed].reward);
  r.claimed++;
  emitGameEvent('event_milestone_claimed', { id: def.id, n: r.claimed });
  return true;
}

/** Red dot on the banner: not opened yet, or a milestone to claim. */
export function eventAlert(s: GameState, w: EventWindow): boolean {
  const r = eventRun(s, w);
  return !!r && (!r.joined || eventMilestoneReady(w.def, r));
}

// --- Notifications ---------------------------------------------------------------------------------------

/** Upcoming event moments: a start, and the last call before the end. */
export function eventNotifTimes(s: GameState, now: number): { at: number; until: number; name: string; ending: boolean }[] {
  const out: { at: number; until: number; name: string; ending: boolean }[] = [];
  for (const def of eventDefs()) {
    const w = eventWindow(s, def, now);
    if (!w) continue;
    const last = w.end - BALANCE.notifications.eventLeadHours * HOUR;
    if (w.start > now) out.push({ at: w.start, until: last, name: def.name, ending: false });
    if (last > now) out.push({ at: last, until: w.end - HOUR / 4, name: def.name, ending: true });
  }
  return out;
}

// --- Admin ------------------------------------------------------------------------------------------------

/**
 * ADMIN: run an event now, even a disabled one. `ago` = ms since its start: a running test keeps its
 * progress and only moves in time.
 */
export function adminStartEvent(s: GameState, id: string, now: number, ago = 0) {
  const e = eventsOf(s);
  e.lastSeen = now;
  e.test = { id, start: now - ago };
  if (ago > 0 && e.run?.id === id) e.run.start = e.test.start;
  else e.run = null;
}

/** ADMIN: back to the schedule, without any event progress. */
export function adminClearEvent(s: GameState) {
  delete s.events;
}
