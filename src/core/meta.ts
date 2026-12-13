import { ACHIEVEMENT_BY_ID, ACHIEVEMENTS } from '../config/achievements';
import { BALANCE } from '../config/balance';
import { emitGameEvent } from './events';
import { addWorker, createInitialState } from './GameState';
import { GLOBAL_UPGRADES } from '../config/globalUpgrades';
import { getModifier, globalUpgradeCost, grantDiamonds, spendDiamonds } from './modifiers';
import { stepWorld } from './Simulation';
import { Phase, GameState, MetaState } from './types';
import { grantFreeGift } from './gear';

const D = BALANCE.diamonds;

/**
 * Diamond sources and sinks other than global upgrades (core/modifiers.ts): achievements, daily login
 * streak, rewarded-ad cap, time warp, and the start of a new run. Pure: dates come in as local
 * 'YYYY-MM-DD' strings (platform code passes today), so tests and the balance simulator can drive it.
 */

// --- Achievements ------------------------------------------------------------------------------

export const isClaimed = (s: GameState, id: string) => s.meta.achievements.includes(id);

export function achievementReady(s: GameState, id: string): boolean {
  const a = ACHIEVEMENT_BY_ID[id];
  return !!a && !isClaimed(s, id) && a.progress(s) >= a.target;
}

export function claimAchievement(s: GameState, id: string): boolean {
  if (!achievementReady(s, id)) return false;
  s.meta.achievements.push(id);
  grantDiamonds(s, ACHIEVEMENT_BY_ID[id].diamonds, 'achievement');
  emitGameEvent('achievement_claimed', { id });
  return true;
}

export const readyAchievements = (s: GameState) => ACHIEVEMENTS.filter((a) => achievementReady(s, a.id));

// --- Daily login streak --------------------------------------------------------------------------

/** Local calendar date as YYYY-MM-DD. */
export function dateKey(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function dayBefore(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  return dateKey(new Date(y, m - 1, d - 1));
}

export interface DailyStatus {
  /** Can claim today. */
  ready: boolean;
  /** Streak day (1..7) of today's claim, or of the next one if already claimed. */
  day: number;
  /** Diamonds for that claim. */
  amount: number;
}

export function dailyStatus(meta: MetaState, today: string): DailyStatus {
  const { lastDate, streak } = meta.daily;
  const n = D.daily.length;
  if (lastDate === today) {
    const day = (streak % n) + 1;
    return { ready: false, day, amount: D.daily[day - 1] };
  }
  const day = lastDate === dayBefore(today) ? (streak % n) + 1 : 1;
  return { ready: true, day, amount: D.daily[day - 1] };
}

export function claimDaily(s: GameState, today: string): number {
  const st = dailyStatus(s.meta, today);
  if (!st.ready) return 0;
  s.meta.daily = { lastDate: today, streak: st.day };
  grantDiamonds(s, st.amount, 'daily');
  // Day 7 of the streak also brings a free Common Gift.
  if (st.day === D.daily.length) grantFreeGift(s, 'common');
  emitGameEvent('daily_reward_claimed', { day: st.day });
  return st.amount;
}

// --- Rewarded ads ---------------------------------------------------------------------------------

export function adsLeft(meta: MetaState, today: string): number {
  return meta.ads.date === today ? Math.max(0, D.ad.perDay - meta.ads.watched) : D.ad.perDay;
}

/** Call after the ad service reports the reward was earned. */
export function rewardAd(s: GameState, today: string): number {
  if (adsLeft(s.meta, today) <= 0) return 0;
  s.meta.ads = { date: today, watched: (s.meta.ads.date === today ? s.meta.ads.watched : 0) + 1 };
  grantDiamonds(s, D.ad.amount, 'ad');
  return D.ad.amount;
}

// --- Time warp ------------------------------------------------------------------------------------

export interface WarpResult {
  hours: number;
  coins: number;
  sold: number;
  /** Stock change per resource (warehouse caps apply: the real simulation runs). */
  stock: Record<string, number>;
}

/**
 * Run `hours` of the current production on `s` (mutates it). The day clock, weather and any sales
 * boost are held still: it's production, not time passing (no nights, no boost abuse). Workers
 * asleep or heading home work through it, then walk home again if it's night.
 */
export function runWarp(s: GameState, hours: number): WarpResult {
  const keep = { day: { ...s.day }, weather: { ...s.weather }, boost: { ...s.boost } };
  const city = (s as unknown as { city?: unknown }).city;
  const cityKeep = city === undefined ? undefined : structuredClone(city);
  const coins0 = s.coins;
  const sold0 = s.stats.sold;
  const stock0 = { ...s.stock };
  for (const w of s.workers) if (w.phase === Phase.SLEEPING || w.phase === Phase.HOMEWARD) w.phase = Phase.IDLE;
  s.boost.mult = 1;
  s.boost.left = 0;
  const seconds = hours * 3600;
  const step = BALANCE.offline.step;
  for (let t = 0; t < seconds; t += step) {
    s.day.phase = 'day';
    s.day.time = Math.min(keep.day.phase === 'day' ? keep.day.time : 0, BALANCE.day.length / 2);
    stepWorld(s, Math.min(step, seconds - t));
  }
  s.day = keep.day;
  s.weather = keep.weather;
  s.boost = keep.boost;
  // Village (City) orders don't expire or arrive during a warp.
  if (cityKeep !== undefined) (s as unknown as { city: unknown }).city = cityKeep;
  const stock: Record<string, number> = {};
  for (const k of new Set([...Object.keys(stock0), ...Object.keys(s.stock)])) {
    const d = (s.stock[k] ?? 0) - (stock0[k] ?? 0);
    if (d !== 0) stock[k] = d;
  }
  return { hours, coins: s.coins - coins0, sold: s.stats.sold - sold0, stock };
}

/** Expected gains of a warp, computed on a copy (nothing changes). */
export const previewWarp = (s: GameState, hours: number): WarpResult => runWarp(structuredClone(s), hours);

/** Pay and warp. Null if the player can't afford it. */
export function buyWarp(s: GameState, hours: number): WarpResult | null {
  const w = D.warps.find((x) => x.hours === hours);
  if (!w || !spendDiamonds(s, w.cost, 'time_warp', `warp_${hours}h`)) return null;
  const r = runWarp(s, hours);
  emitGameEvent('time_warp_used', { hours });
  return r;
}

// --- Shop badge -----------------------------------------------------------------------------------

/** Something to do in the Shop: a free reward, a claimable achievement or an affordable upgrade. */
export function shopBadge(s: GameState, today: string): boolean {
  if (dailyStatus(s.meta, today).ready || adsLeft(s.meta, today) > 0 || readyAchievements(s).length > 0) return true;
  if (Object.values(s.meta.gifts.free).some((n) => n > 0)) return true;
  return GLOBAL_UPGRADES.some((u) => {
    const c = globalUpgradeCost(s, u.id);
    return c !== null && c <= s.meta.diamonds;
  });
}

// --- Runs -----------------------------------------------------------------------------------------

/**
 * A fresh run that keeps the meta (for a future prestige): starting bonuses from global upgrades
 * (extra workers) are applied here.
 */
export function newRun(meta: MetaState, now = Date.now()): GameState {
  const s = createInitialState(now);
  s.meta = meta;
  for (let i = 0; i < getModifier(s, 'startWorkers'); i++) addWorker(s);
  return s;
}
