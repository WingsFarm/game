import { formatNum } from './format';
import { BALANCE } from '../config/balance';
import { GIANTS } from '../config/giantTrees';
import { emitGameEvent } from './events';
import { addItems, changeRole } from './GameState';
import { gearMult } from './gear';
import { critAverage as critAvg, critMult, grantDiamonds, tapPower } from './modifiers';
import { count } from './counters';
import { crewSlots, giantCritChance, giantDamageMult, giantSpeedMult } from './stats';
import { GameState, Phase, WorkerState } from './types';

const B = BALANCE.giant;

/**
 * The Giant Tree: crew damage over time (workers with the 'giant' role chopping at its base), tap
 * damage, a crew damage boost, and the fall (unlocks + the next giant). Pure and part of stepWorld,
 * so it also runs offline, capped like production.
 */

/** The standing giant (the last entry once the ladder runs out). */
export const currentGiant = (s: GameState) => GIANTS[Math.min(s.giant.index, GIANTS.length - 1)];
/** The giant after the standing one (preview), if any. */
export const nextGiant = (s: GameState) => GIANTS[s.giant.index + 1] ?? null;
/** False for "coming soon" giants: no damage, shown as a locked tree. */
export const giantPlayable = (s: GameState) => s.giant.index < GIANTS.length && GIANTS[s.giant.index].playable;
export const isGiantFelled = (s: GameState, id: string) => s.giant.felled.includes(id);

/** Average damage multiplier from crits (Sharpening + Keen Eye chance, crit damage incl. Heavy Swing). */
export const critAverage = (s: GameState) => critAvg(s, giantCritChance(s));
export const giantBoostMult = (s: GameState) => (s.giant.boost > 0 ? B.boost.mult : 1);

/** One crew worker's damage per second (their axe gear counts). */
export const workerGiantDps = (s: GameState, w: WorkerState) =>
  B.workerDps * giantDamageMult(s) * giantSpeedMult(s) * critAverage(s) * gearMult(s, w, 'chop') * giantBoostMult(s);

/** Crew workers chopping right now. */
export const choppingCrew = (s: GameState) => s.workers.filter((w) => w.role === 'giant' && w.phase === Phase.WORKING && w.task?.kind === 'giant');
export const crewWorkers = (s: GameState) => s.workers.filter((w) => w.role === 'giant');
export const crewCount = (s: GameState) => s.roles.giant ?? 0;
export { crewSlots };

/** Damage per second dealt right now. */
export const giantDps = (s: GameState) => (giantPlayable(s) ? choppingCrew(s).reduce((sum, w) => sum + workerGiantDps(s, w), 0) : 0);
/** Damage per second once the whole crew is at work (for the time-to-fell estimate). */
export const crewDps = (s: GameState) => (giantPlayable(s) ? crewWorkers(s).reduce((sum, w) => sum + workerGiantDps(s, w), 0) : 0);

/** Seconds to fell at the crew's DPS (Infinity without a crew). */
export const giantEta = (s: GameState) => {
  const dps = crewDps(s);
  return dps > 0 ? s.giant.hp / dps : Infinity;
};

/**
 * Players who never open the Workers sheet would never staff a crew (and never fell a Giant, so never
 * unlock its recipes). Once, after the tutorial and with at least BALANCE.giant.autoCrewWorkers
 * workers, one of them joins the crew; the Workers sheet tip shows where to add more.
 */
function autoCrew(s: GameState) {
  const g = s.giant;
  if (g.autoCrew || !s.meta.tutorial.done || s.workers.length < BALANCE.giant.autoCrewWorkers) return;
  g.autoCrew = true;
  if ((s.roles.giant ?? 0) > 0 || !changeRole(s, 'giant', 1)) return;
  emitGameEvent('giant_auto_crew', { workers: s.workers.length });
}

export function updateGiant(s: GameState, dt: number) {
  const g = s.giant;
  if (g.boost > 0) g.boost = Math.max(0, g.boost - dt);
  if (!giantPlayable(s)) return;
  autoCrew(s);
  g.time += dt;
  const d = giantDps(s) * dt;
  if (d > 0) damageGiant(s, d, 'crew');
}

/** A tap on the giant: tap damage x Heavy Axe x tap power, may crit. */
export function tapGiant(s: GameState, rand: () => number = Math.random): { amount: number; crit: boolean } | null {
  if (!giantPlayable(s)) return null;
  const crit = rand() < giantCritChance(s);
  const amount = B.tapDamage * giantDamageMult(s) * tapPower(s) * (crit ? critMult(s) : 1);
  count(s, 'tap');
  damageGiant(s, amount, 'tap');
  return { amount, crit };
}

export function damageGiant(s: GameState, amount: number, source: 'crew' | 'tap') {
  const g = s.giant;
  g.hp -= amount;
  g.dealt[source] += amount;
  count(s, 'giantDamage', amount);
  if (g.hp <= 0) fellGiant(s);
}

export function startGiantBoost(s: GameState, seconds: number) {
  s.giant.boost = Math.max(s.giant.boost, seconds);
}

/** The giant falls: unlocks, starting stock, diamonds, then the next giant at full HP. */
function fellGiant(s: GameState) {
  const g = s.giant;
  const def = GIANTS[g.index];
  g.felled.push(def.id);
  s.meta.giantsFelled++;
  for (const [res, n] of Object.entries(def.unlocks.stock)) addItems(s.stock, res, n);
  grantDiamonds(s, def.unlocks.diamonds, 'giant');
  g.totalTime += g.time;
  emitGameEvent('giant_felled', { index: g.index, id: def.id, timeSincePrevious: Math.round(g.time), crew: crewCount(s), totalTime: Math.round(g.totalTime) });
  g.celebrate = def.id;
  g.index++;
  g.hp = GIANTS[g.index]?.hp ?? 0;
  g.time = 0;
  g.dealt = { crew: 0, tap: 0 };
}

/** 1234 -> "1.2K", 1.2e6 -> "1.2M" (core/format.ts). */
export const formatBig = (n: number) => formatNum(Math.max(0, n));
