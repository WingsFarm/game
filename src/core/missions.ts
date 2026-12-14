import { BALANCE } from '../config/balance';
import {
  DAILY_TASKS, hasSaw, madeFirstChair, MILESTONE_BY_ID, MILESTONES, milestoneReward, MilestoneDef, MissionType, TASK_BY_ID, TaskDef, TaskType, WEEKLY_TASKS,
} from '../config/missions';
import { counter } from './counters';
import { emitGameEvent } from './events';
import { grantFreeGift } from './gear';
import { grantDiamonds } from './modifiers';
import { GameState, MissionSlot } from './types';

const M = BALANCE.missions;

/**
 * Missions: daily tasks (reset at local midnight), weekly tasks (reset Monday) and one-time milestones.
 * Pure: dates come in as local 'YYYY-MM-DD' strings (platform code passes today), so a test can move
 * the date. All mission state lives in meta (it never resets with a run).
 */

// --- Stage & dates ------------------------------------------------------------------------------------

/** How far along the player is (0..6): scales daily / weekly targets. */
export function playerStage(s: GameState): number {
  const steps = [hasSaw(s), madeFirstChair(s), s.city.level >= 3, s.giant.felled.length >= 1, s.city.level >= 6, s.giant.felled.length >= 2];
  return steps.filter(Boolean).length;
}

/** Monday (local) of the week a date falls in, as YYYY-MM-DD: the weekly tasks' key. */
export function weekKey(today: string): string {
  const [y, m, d] = today.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  date.setDate(d - ((date.getDay() + 6) % 7));
  const p = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

/** Round to a friendly number (7 -> 7, 43 -> 45, 168 -> 170, 1234 -> 1250). */
function nice(n: number): number {
  if (n < 20) return Math.max(1, Math.round(n));
  const step = n < 100 ? 5 : n < 1000 ? 10 : n < 10000 ? 50 : 500;
  return Math.round(n / step) * step;
}

export function taskTarget(s: GameState, def: TaskDef): number {
  if (def.targetFn) return nice(def.targetFn(s));
  return def.fixed ? def.base : nice(def.base * (1 + M.stageScale * playerStage(s)));
}

/** Content check: is this task possible now? */
export const taskAvailable = (s: GameState, def: TaskDef) => !def.requires || def.requires(s);

// --- Rolling --------------------------------------------------------------------------------------------

/** Small seeded RNG (mulberry32) from a string: the same date rolls the same tasks. */
function seeded(key: string): () => number {
  let a = 0;
  for (let i = 0; i < key.length; i++) a = (Math.imul(a ^ key.charCodeAt(i), 2654435761) + i) | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function rollTasks(s: GameState, pool: TaskDef[], n: number, key: string, reward: number): MissionSlot[] {
  const rand = seeded(key);
  const open = pool.filter((d) => taskAvailable(s, d));
  // Fisher-Yates with the seeded RNG, then take the first n.
  for (let i = open.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [open[i], open[j]] = [open[j], open[i]];
  }
  return open.slice(0, n).map((d) => ({ id: d.id, base: counter(s, d.counter), target: taskTarget(s, d), reward, done: false, claimed: false }));
}

/**
 * New day / week: roll fresh tasks (the old ones, claimed or not, are gone). Then report tasks and
 * milestones that just got done (mission_completed, once each). Call often (the HUD does, once a second).
 */
export function refreshMissions(s: GameState, today: string) {
  const ms = s.meta.missions;
  if (ms.daily.key !== today) ms.daily = { key: today, tasks: rollTasks(s, DAILY_TASKS, M.daily.count, `d${today}`, M.daily.reward), chest: false };
  const week = weekKey(today);
  if (ms.weekly.key !== week) ms.weekly = { key: week, tasks: rollTasks(s, WEEKLY_TASKS, M.weekly.count, `w${week}`, M.weekly.reward) };
  for (const [type, list] of [['daily', ms.daily.tasks], ['weekly', ms.weekly.tasks]] as const) {
    for (const t of list) {
      if (!t.done && taskProgress(s, t) >= t.target) {
        t.done = true;
        emitGameEvent('mission_completed', { type, id: t.id });
      }
    }
  }
  for (const m of MILESTONES) {
    if (ms.milestonesDone.includes(m.id) || milestoneProgress(s, m) < m.target) continue;
    ms.milestonesDone.push(m.id);
    emitGameEvent('mission_completed', { type: 'milestone', id: m.id });
  }
}

// --- Progress & claiming ----------------------------------------------------------------------------------

export function taskProgress(s: GameState, t: MissionSlot): number {
  const def = TASK_BY_ID[t.id];
  return def ? Math.max(0, counter(s, def.counter) - t.base) : 0;
}

export const taskDef = (t: MissionSlot) => TASK_BY_ID[t.id];
export const taskReady = (s: GameState, t: MissionSlot) => !t.claimed && taskProgress(s, t) >= t.target;
export const tasksOf = (s: GameState, type: TaskType) => s.meta.missions[type].tasks;

export function claimTask(s: GameState, type: TaskType, id: string): boolean {
  const t = tasksOf(s, type).find((x) => x.id === id);
  if (!t || !taskReady(s, t)) return false;
  t.claimed = true;
  grantDiamonds(s, t.reward, `mission_${type}`);
  emitGameEvent('mission_claimed', { type, id, reward: t.reward });
  return true;
}

/** Daily chest: every daily task claimed, chest not opened yet. */
export const chestReady = (s: GameState) => {
  const d = s.meta.missions.daily;
  return !d.chest && d.tasks.length > 0 && d.tasks.every((t) => t.claimed);
};

export function claimChest(s: GameState): boolean {
  if (!chestReady(s)) return false;
  s.meta.missions.daily.chest = true;
  grantDiamonds(s, M.daily.chest.diamonds, 'mission_chest');
  grantFreeGift(s, M.daily.chest.gifts);
  emitGameEvent('mission_claimed', { type: 'daily', id: 'chest', reward: M.daily.chest.diamonds });
  return true;
}

export const milestoneProgress = (s: GameState, m: MilestoneDef) => m.progress(s);
export const milestoneClaimed = (s: GameState, id: string) => s.meta.achievements.includes(id);
export const milestoneReady = (s: GameState, m: MilestoneDef) => !milestoneClaimed(s, m.id) && milestoneProgress(s, m) >= m.target;
/** Shown once its content is unlocked (or it's already done: progress can't come from locked content). */
const milestoneVisible = (s: GameState, m: MilestoneDef) => !m.requires || m.requires(s) || milestoneProgress(s, m) >= m.target;

export function claimMilestone(s: GameState, id: string): boolean {
  const m = MILESTONE_BY_ID[id];
  if (!m || !milestoneReady(s, m)) return false;
  s.meta.achievements.push(id);
  const reward = milestoneReward(m);
  grantDiamonds(s, reward, 'milestone');
  emitGameEvent('mission_claimed', { type: 'milestone', id, reward });
  return true;
}

/**
 * Milestones the panel lists: claimable ones, then the next `ahead` open ones in progression order
 * whose content is unlocked, nearest to done first, so there's always one close at hand.
 */
export function milestoneList(s: GameState, ahead = 4): MilestoneDef[] {
  const ready = MILESTONES.filter((m) => milestoneReady(s, m));
  const frac = (m: MilestoneDef) => Math.min(1, milestoneProgress(s, m) / m.target);
  const open = MILESTONES.filter((m) => !milestoneClaimed(s, m.id) && !milestoneReady(s, m) && milestoneVisible(s, m))
    .slice(0, ahead)
    .sort((a, b) => frac(b) - frac(a));
  return [...ready, ...open];
}

// --- Badges ----------------------------------------------------------------------------------------------

/** Rewards waiting per tab. */
export function claimable(s: GameState): Record<MissionType, number> {
  const ms = s.meta.missions;
  return {
    daily: ms.daily.tasks.filter((t) => taskReady(s, t)).length + (chestReady(s) ? 1 : 0),
    weekly: ms.weekly.tasks.filter((t) => taskReady(s, t)).length,
    milestone: MILESTONES.filter((m) => milestoneReady(s, m)).length,
  };
}

/** Dot on the Tasks button. */
export const tasksBadge = (s: GameState) => Object.values(claimable(s)).some((n) => n > 0);

