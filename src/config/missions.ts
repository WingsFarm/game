import { crewTotal } from '../core/crew';
import { BALANCE } from './balance';
import { BUILDINGS } from './buildings';
import { GIANTS } from './giantTrees';
import { counter } from '../core/counters';
import { builtFloors, stationsIn } from '../core/GameState';
import { GameState } from '../core/types';

/**
 * Missions, data only (logic in core/missions.ts). Add a task or milestone here, nothing else.
 *
 * Daily / weekly tasks count a lifetime counter (core/counters.ts) from the moment they're rolled.
 * Target = round(base x (1 + stageScale x stage)) unless `fixed` (birds come at a fixed pace) or
 * `targetFn` (Giant damage follows the standing giant's HP). `requires` keeps a task out of the roll
 * until its content is unlocked, so a task never asks for something the player can't do yet.
 *
 * Milestones are one-time, in progression order (the panel shows the nearest open ones first). Their
 * `progress` reads the game (like the old achievements, whose ids they keep so claims carry over).
 */
export type TaskType = 'daily' | 'weekly';
export type MissionType = TaskType | 'milestone';

export interface TaskDef {
  id: string;
  type: TaskType;
  counter: string;
  base: number;
  /** Target doesn't scale with the stage. */
  fixed?: boolean;
  targetFn?: (s: GameState) => number;
  /** Shown text for a target. */
  text: (n: number) => string;
  icon: string;
  requires?: (s: GameState) => boolean;
}

export type MilestoneSize = keyof typeof BALANCE.missions.milestone;

export interface MilestoneDef {
  id: string;
  name: string;
  desc: string;
  size: MilestoneSize;
  target: number;
  progress: (s: GameState) => number;
  icon: string;
  requires?: (s: GameState) => boolean;
}

// --- What's unlocked -------------------------------------------------------------------------------

export const hasSaw = (s: GameState) => stationsIn(s, 'sawmill').length > 0;
/** The first furniture is made (the early goal chain is done: a stool): the Village opens. */
export const madeFirstChair = (s: GameState) => s.tutorial.goal === 'done' || counter(s, 'made:stool') > 0 || counter(s, 'made:chair') > 0;
export const villageOpen = (s: GameState) => s.tutorial.step !== 'waitChair';
const giantIndex = (s: GameState) => s.giant.index;
const giantTappable = (s: GameState) => madeFirstChair(s) && giantIndex(s) < GIANTS.length && GIANTS[giantIndex(s)].playable;
const felled = (id: string) => (s: GameState) => (s.giant.felled.includes(id) ? 1 : 0);
const cityLevel = (s: GameState) => s.city.level;
const workshopFloors = (BUILDINGS.workshop?.floors ?? []).length;
const fellCount = (s: GameState) => Math.max(counter(s, 'fell'), s.plots.reduce((n, p) => n + p.falls, 0));
/** Share of the standing giant's HP (Giant damage tasks). */
const giantShare = (share: number) => (s: GameState) => Math.max(100, Math.round((GIANTS[giantIndex(s)]?.hp ?? 0) * share));

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

// --- Daily & weekly ----------------------------------------------------------------------------------

const tasks = (type: TaskType, mult: number, birds: number, orders: number, upgrades: number, giant: number): TaskDef[] => [
  { id: `${type}_fell`, type, counter: 'fell', base: 30 * mult, icon: 'icon_tree_pine', text: (n) => `Fell ${plural(n, 'tree')}` },
  { id: `${type}_tap`, type, counter: 'tap', base: 150 * mult, icon: 'icon_upgrade', text: (n) => `Tap to work ${plural(n, 'time')}` },
  { id: `${type}_birds`, type, counter: 'birds', base: birds, fixed: true, icon: 'icon_bird', text: (n) => `Catch ${plural(n, 'bird')}` },
  { id: `${type}_sell`, type, counter: 'sold', base: 40 * mult, icon: 'icon_coins', text: (n) => `Sell ${plural(n, 'item')}` },
  { id: `${type}_upgrades`, type, counter: 'upgrades', base: upgrades, fixed: true, icon: 'icon_upgrade', text: (n) => `Buy ${plural(n, 'upgrade')}` },
  { id: `${type}_boards`, type, counter: 'made:board', base: 40 * mult, icon: 'icon_plank', text: (n) => `Saw ${plural(n, 'Cut Board')}`, requires: hasSaw },
  { id: `${type}_chairs`, type, counter: 'sold:chair', base: 10 * mult, icon: 'icon_chair', text: (n) => `Sell ${plural(n, 'chair')}`, requires: madeFirstChair },
  { id: `${type}_orders`, type, counter: 'orders', base: orders, icon: 'icon_nav_city', text: (n) => `Deliver ${plural(n, 'Village order')}`, requires: villageOpen },
  { id: `${type}_giant`, type, counter: 'giantDamage', base: 0, targetFn: giantShare(giant), icon: 'icon_giant', text: (n) => `Deal ${n.toLocaleString('en-US')} damage to the Giant Tree`, requires: giantTappable },
];

export const DAILY_TASKS = tasks('daily', 1, 2, 2, 3, 0.04);
export const WEEKLY_TASKS = tasks('weekly', 7, 15, 12, 20, 0.3);
export const TASK_BY_ID: Record<string, TaskDef> = Object.fromEntries([...DAILY_TASKS, ...WEEKLY_TASKS].map((t) => [t.id, t]));

// --- Milestones (progression order) -----------------------------------------------------------------

export const MILESTONES: MilestoneDef[] = [
  { id: 'firstTree', name: 'Timber!', desc: 'Fell your first tree', size: 'small', target: 1, progress: fellCount, icon: 'icon_tree_pine' },
  { id: 'firstSale', name: 'Open for Business', desc: 'Sell your first item', size: 'small', target: 1, progress: (s) => s.stats.sold, icon: 'icon_coins' },
  { id: 'hire1', name: 'First Hire', desc: 'Hire a worker', size: 'small', target: 1, progress: (s) => crewTotal(s), icon: 'icon_worker' },
  { id: 'firstSaw', name: 'Sawdust', desc: 'Build a saw in the Sawmill', size: 'small', target: 1, progress: (s) => stationsIn(s, 'sawmill').length, icon: 'icon_nav_sawmill' },
  { id: 'firstChair', name: 'Have a Seat', desc: 'Make your first chair', size: 'medium', target: 1, progress: (s) => (counter(s, 'made:chair') > 0 ? 1 : 0), icon: 'icon_chair', requires: madeFirstChair },
  { id: 'day3', name: 'Settling In', desc: 'Reach day 3', size: 'small', target: 3, progress: (s) => s.day.count, icon: 'icon_moon_clock' },
  { id: 'firstOrder', name: 'Neighbourly', desc: 'Deliver a Village order', size: 'medium', target: 1, progress: (s) => s.city.delivered, icon: 'icon_nav_city', requires: villageOpen },
  { id: 'sold100', name: 'Busy Truck', desc: 'Sell 100 items', size: 'small', target: 100, progress: (s) => s.stats.sold, icon: 'icon_coins' },
  { id: 'birds10', name: 'Bird Watcher', desc: 'Catch 10 birds', size: 'small', target: 10, progress: (s) => counter(s, 'birds'), icon: 'icon_bird' },
  { id: 'workers5', name: 'Full Crew', desc: 'Hire 5 workers', size: 'medium', target: 5, progress: (s) => crewTotal(s), icon: 'icon_worker' },
  { id: 'earned5k', name: 'Nest Egg', desc: 'Earn 5,000 coins', size: 'medium', target: 5000, progress: (s) => s.stats.earned, icon: 'icon_coins' },
  { id: 'floor2', name: 'Moving Up', desc: 'Open workshop floor 2', size: 'medium', target: 2, progress: (s) => builtFloors(s, 'workshop'), icon: 'icon_nav_workshop', requires: madeFirstChair },
  { id: 'giantOak', name: 'Oak Feller', desc: `Fell the ${GIANTS[0].name}`, size: 'large', target: 1, progress: felled(GIANTS[0].id), icon: 'icon_giant', requires: madeFirstChair },
  { id: 'city3', name: 'Known in the Village', desc: 'Reach village level 3', size: 'medium', target: 3, progress: cityLevel, icon: 'icon_nav_city', requires: villageOpen },
  { id: 'orders25', name: 'Regular Supplier', desc: 'Deliver 25 Village orders', size: 'medium', target: 25, progress: (s) => s.city.delivered, icon: 'icon_nav_city', requires: villageOpen },
  { id: 'sold1000', name: 'Wholesaler', desc: 'Sell 1,000 items', size: 'medium', target: 1000, progress: (s) => s.stats.sold, icon: 'icon_coins' },
  { id: 'workers10', name: 'Big Crew', desc: 'Hire 10 workers', size: 'large', target: 10, progress: (s) => crewTotal(s), icon: 'icon_worker', requires: (s) => crewTotal(s) >= 5 },
  ...(workshopFloors >= 3
    ? [{ id: 'floor3', name: 'Top Floor', desc: 'Open workshop floor 3', size: 'large' as const, target: 3, progress: (s: GameState) => builtFloors(s, 'workshop'), icon: 'icon_nav_workshop', requires: (s: GameState) => builtFloors(s, 'workshop') >= 2 }]
    : []),
  { id: 'earned100k', name: 'Lumber Baron', desc: 'Earn 100,000 coins', size: 'large', target: 100000, progress: (s) => s.stats.earned, icon: 'icon_coins' },
  { id: 'giantBirch', name: 'Birch Feller', desc: `Fell the ${GIANTS[1].name}`, size: 'large', target: 1, progress: felled(GIANTS[1].id), icon: 'icon_giant', requires: (s) => felled(GIANTS[0].id)(s) > 0 },
  { id: 'city6', name: 'Village Favorite', desc: 'Reach village level 6', size: 'large', target: 6, progress: cityLevel, icon: 'icon_nav_city', requires: (s) => s.city.level >= 3 },
  { id: 'sold10k', name: 'Furniture Empire', desc: 'Sell 10,000 items', size: 'huge', target: 10000, progress: (s) => s.stats.sold, icon: 'icon_coins', requires: (s) => s.stats.sold >= 1000 },
  { id: 'giantCherry', name: 'Cherry Feller', desc: `Fell the ${GIANTS[2].name}`, size: 'huge', target: 1, progress: felled(GIANTS[2].id), icon: 'icon_giant', requires: (s) => felled(GIANTS[1].id)(s) > 0 },
  { id: 'earned1m', name: 'Timber Tycoon', desc: 'Earn 1,000,000 coins', size: 'huge', target: 1e6, progress: (s) => s.stats.earned, icon: 'icon_coins', requires: (s) => s.stats.earned >= 100000 },
  { id: 'giantMaple', name: 'Maple Feller', desc: `Fell the ${GIANTS[3].name}`, size: 'huge', target: 1, progress: felled(GIANTS[3].id), icon: 'icon_giant', requires: (s) => felled(GIANTS[2].id)(s) > 0 },
];

export const MILESTONE_BY_ID: Record<string, MilestoneDef> = Object.fromEntries(MILESTONES.map((m) => [m.id, m]));
export const milestoneReward = (m: MilestoneDef) => BALANCE.missions.milestone[m.size];
