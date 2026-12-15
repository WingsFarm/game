/**
 * Aggregates playtest runs (bot.ts RunResult) into one summary: percentiles per milestone, flags against
 * the design targets, pacing, economy, orders, diamonds, upgrades, integrity.
 */
import { GIANTS } from '../../src/config/giantTrees';
import { GLOBAL_UPGRADES } from '../../src/config/globalUpgrades';
import { UPGRADES } from '../../src/config/upgrades';
import { BALANCE } from '../../src/config/balance';
import { PERSONAS, PersonaId, RunResult } from './bot';
import { createInitialState } from '../../src/core/GameState';
import { globalUpgradeCost } from '../../src/core/modifiers';

export const H = 3600;
export const D = 86400;

/**
 * Design targets. clock 'active' = seconds of live play, 'wall' = time since the save was made.
 * Sources: giantTrees.ts targetSeconds (normal play, per giant), the economy pass targets (worker #4
 * day 2-3, #5 day 5-7, Village level 2 ~ day 1, then each level 1.5-2x longer), Tutorial v3 (under a
 * minute of play).
 */
export interface Target {
  id: string;
  label: string;
  clock: 'active' | 'wall';
  seconds: number;
  source: string;
  /** A maximum, not a target: only slower is flagged. */
  ceiling?: boolean;
  /** Only for these personas (default: active). */
  personas?: PersonaId[];
}

export const TARGETS: Target[] = [
  { id: 'tutorialDone', label: 'Tutorial finished', clock: 'active', seconds: 60, source: 'Tutorial v3: under a minute of play', ceiling: true, personas: ['active', 'casual', 'idle', 'diamond'] },
  { id: 'worker4', label: 'Worker #4', clock: 'wall', seconds: 2.5 * D, source: 'economy pass: day 2-3' },
  { id: 'worker5', label: 'Worker #5', clock: 'wall', seconds: 6 * D, source: 'economy pass: day 5-7' },
  { id: 'village2', label: 'Village level 2', clock: 'wall', seconds: 1 * D, source: 'economy pass: ~day 1' },
  { id: 'village3', label: 'Village level 3', clock: 'wall', seconds: 2.75 * D, source: 'economy pass: each level 1.5-2x the previous (1+1.75)' },
  ...GIANTS.filter((g) => g.playable).map((g) => ({
    id: `giantSeg_${g.id}`, label: `${g.name} (play time to fell, from the previous)`, clock: 'active' as const, seconds: g.targetSeconds, source: 'giantTrees.ts targetSeconds',
  })),
];

export function pct(xs: number[], p: number): number | null {
  if (!xs.length) return null;
  const a = [...xs].sort((x, y) => x - y);
  const i = Math.min(a.length - 1, Math.max(0, (a.length - 1) * p));
  const lo = Math.floor(i);
  const hi = Math.ceil(i);
  return a[lo] + (a[hi] - a[lo]) * (i - lo);
}
const stats = (xs: number[]) => ({ n: xs.length, p10: pct(xs, 0.1), median: pct(xs, 0.5), p90: pct(xs, 0.9) });
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const mean = (xs: number[]) => (xs.length ? sum(xs) / xs.length : 0);

export const MILESTONE_ORDER = [
  'tutorialDone', 'firstCoin', 'worker1', 'worker2', 'worker3', 'worker4', 'worker5', 'worker6', 'plot2', 'plot3', 'plot4', 'plot5', 'plot6',
  'sawmill', 'bench1', 'bench2', 'bench3', 'bench4', 'first_board', 'first_stool', 'first_chair', 'first_table', 'first_rockingChair',
  'mapUnlock', 'firstExpedition', 'expLevel2', 'expLevel3', 'expLevel4', 'expLevel5', 'expLevel6', 'village2', 'village3', 'village4', 'village5', ...GIANTS.map((g) => `giant_${g.id}`), 'firstShopPurchase',
];

export function analyze(results: Record<string, RunResult[]>, opts: { runs: number; days: number; override?: unknown }) {
  const personas: Record<string, unknown> = {};
  for (const [pid, runs] of Object.entries(results) as [PersonaId, RunResult[]][]) {
    if (!runs.length) continue;
    const n = runs.length;
    // Milestones: wall / active percentiles + share of runs that reached it.
    const milestones: Record<string, unknown> = {};
    for (const id of MILESTONE_ORDER) {
      const hit = runs.filter((r) => r.milestones[id]);
      milestones[id] = { reached: hit.length / n, wall: stats(hit.map((r) => r.milestones[id].t)), active: stats(hit.map((r) => r.milestones[id].a)) };
    }
    // Giant segments (play time between fellings).
    const giantSeg: Record<string, unknown> = {};
    for (const g of GIANTS) {
      const segs = runs.flatMap((r) => r.giants.filter((x) => x.id === g.id));
      giantSeg[g.id] = { reached: segs.length / n, active: stats(segs.map((x) => x.active)), wall: stats(segs.map((x) => x.wall)), hpOverTarget: g.hp / Math.max(1, g.targetSeconds) };
    }
    // Targets.
    const targets = TARGETS.filter((t) => (t.personas ?? ['active', 'diamond']).includes(pid)).map((t) => {
      let values: number[];
      let reached: number;
      if (t.id.startsWith('giantSeg_')) {
        const gid = t.id.slice(9);
        const segs = runs.flatMap((r) => r.giants.filter((x) => x.id === gid));
        values = segs.map((x) => (t.clock === 'active' ? x.active : x.wall));
        reached = segs.length / n;
      } else {
        const hit = runs.filter((r) => r.milestones[t.id]);
        values = hit.map((r) => (t.clock === 'active' ? r.milestones[t.id].a : r.milestones[t.id].t));
        reached = hit.length / n;
      }
      const median = pct(values, 0.5);
      // Not reached by half the runs: the median is "later than the run" (lower bound = run length).
      const unreachedBound = t.clock === 'wall' ? opts.days * D : mean(runs.map((r) => (r.hourly.at(-1)?.a ?? 0)));
      const effective = reached >= 0.5 ? median! : unreachedBound;
      const dev = (effective - t.seconds) / t.seconds;
      const lowerBound = reached < 0.5;
      let flag = Math.abs(dev) > 0.3 ? (dev > 0 ? 'SLOW' : 'FAST') : 'ok';
      // Most runs ended before reaching it: only "slower than the run" is known.
      if (lowerBound) flag = unreachedBound > t.seconds * 1.3 ? 'SLOW' : 'n/a';
      if (t.ceiling && flag === 'FAST') flag = 'ok';
      return { ...t, reached, p10: pct(values, 0.1), median, p90: pct(values, 0.9), deviation: dev, lowerBound, flag };
    });

    // Pacing.
    const stallsH1 = runs.flatMap((r) => r.stalls.filter((s) => s.scope === 'hour1'));
    const stallsLater = runs.flatMap((r) => r.stalls.filter((s) => s.scope === 'later'));
    const pacingCurve: number[][] = []; // per active-minute bucket (5 min): meaningful events per run
    const bucket = 300;
    const maxA = Math.max(...runs.map((r) => r.hourly.at(-1)?.a ?? 0));
    for (let b = 0; b * bucket < maxA; b++) {
      const counts = runs.map((r) => r.events.filter((e) => (e.kind === 'buy' || e.kind === 'giant' || e.kind === 'village') && e.a >= b * bucket && e.a < (b + 1) * bucket).length);
      pacingCurve.push([b * 5, mean(counts)]);
    }
    const gapsH1 = runs.map((r) => {
      const ev = r.events.filter((e) => (e.kind === 'buy' || e.kind === 'giant' || e.kind === 'village') && e.a <= 3600);
      let worst = 0;
      for (let i = 1; i < ev.length; i++) worst = Math.max(worst, ev[i].a - ev[i - 1].a);
      return worst;
    });

    // Economy: hourly medians.
    const hours = Math.max(...runs.map((r) => r.hourly.length));
    const curve = (key: keyof RunResult['hourly'][number]) =>
      Array.from({ length: hours }, (_, h) => {
        const v = runs.map((r) => r.hourly[h]?.[key]).filter((x): x is number => typeof x === 'number');
        return [h, pct(v, 0.5) ?? 0, pct(v, 0.1) ?? 0, pct(v, 0.9) ?? 0];
      });
    const sources: Record<string, number> = {};
    const sinks: Record<string, number> = {};
    for (const r of runs) {
      for (const [k, v] of Object.entries(r.coins.sources)) sources[k] = (sources[k] ?? 0) + v / n;
      for (const [k, v] of Object.entries(r.coins.sinks)) sinks[k] = (sinks[k] ?? 0) + v / n;
    }
    const dSources: Record<string, number> = {};
    const dSinks: Record<string, number> = {};
    for (const r of runs) {
      for (const [k, v] of Object.entries(r.diamonds.sources)) dSources[k] = (dSources[k] ?? 0) + v / n;
      for (const [k, v] of Object.entries(r.diamonds.sinks)) dSinks[k] = (dSinks[k] ?? 0) + v / n;
    }
    // Inflation: next milestone price vs income per hour, last day.
    const lastDay = runs.map((r) => {
      const h = r.hourly.at(-1);
      const daily = r.daily.at(-1)?.earned ?? 0;
      return { next: h?.nextMilestoneCost ?? -1, daily, hoursToNext: h && h.nextMilestoneCost > 0 && daily > 0 ? h.nextMilestoneCost / (daily / 24) : null };
    });

    // Bottlenecks over days (share of sampled minutes).
    const bottleneckByDay: Record<string, Record<string, number>> = {};
    for (const r of runs)
      for (const [day, bag] of Object.entries(r.bottleneckByHour)) {
        const tot = sum(Object.values(bag)) || 1;
        const out = (bottleneckByDay[day] ??= {});
        for (const [k, v] of Object.entries(bag)) out[k] = (out[k] ?? 0) + v / tot / n;
      }
    const stationStatus: Record<string, Record<string, number>> = {};
    for (const r of runs)
      for (const [b, bag] of Object.entries(r.stationStatus)) {
        const out = (stationStatus[b] ??= {});
        for (const [k, v] of Object.entries(bag)) out[k] = (out[k] ?? 0) + v;
      }
    for (const bag of Object.values(stationStatus)) {
      const tot = sum(Object.values(bag)) || 1;
      for (const k of Object.keys(bag)) bag[k] = bag[k] / tot;
    }
    const workerIdle = sum(runs.map((r) => r.workerSeconds.idle)) / Math.max(1, sum(runs.map((r) => r.workerSeconds.awake)));

    // Upgrades.
    const purchases: Record<string, { runsBought: number; meanCount: number }> = {};
    for (const r of runs)
      for (const [k, v] of Object.entries(r.purchases)) {
        const p = (purchases[k] ??= { runsBought: 0, meanCount: 0 });
        p.runsBought += 1 / n;
        p.meanCount += v / n;
      }
    const neverBought = UPGRADES.filter((u) => !purchases[u.id]).map((u) => u.id);
    const affordableIgnored = UPGRADES.filter((u) => {
      const aff = runs.filter((r) => r.affordable[u.id]).length;
      return aff >= n * 0.5 && (purchases[u.id]?.runsBought ?? 0) < 0.1;
    }).map((u) => u.id);
    const effect: Record<string, { incomePct: number; giantDpsPct: number; cost: number }> = {};
    for (const u of UPGRADES) {
      const xs = runs.map((r) => r.upgradeEffect[u.id]).filter(Boolean);
      if (xs.length) effect[u.id] = { incomePct: pct(xs.map((x) => x.incomePct), 0.5)!, giantDpsPct: pct(xs.map((x) => x.giantDpsPct), 0.5)!, cost: pct(xs.map((x) => x.cost), 0.5)! };
    }
    const shopNever = GLOBAL_UPGRADES.filter((u) => !u.placeholder && !purchases[`shop:${u.id}`]).map((u) => u.id);
    // Spend share per sink group (dominant strategies).
    const spendShare: Record<string, number> = {};
    const spendTot = sum(Object.values(sinks)) || 1;
    for (const [k, v] of Object.entries(sinks)) spendShare[k] = v / spendTot;

    // Orders.
    const offered = sum(runs.map((r) => r.orders.offered));
    const orders = {
      offeredPerRun: offered / n,
      delivered: sum(runs.map((r) => r.orders.delivered)) / Math.max(1, offered),
      expired: sum(runs.map((r) => r.orders.expired)) / Math.max(1, offered),
      declined: sum(runs.map((r) => r.orders.declined)) / Math.max(1, offered),
      lockedItems: runs.flatMap((r) => r.orders.lockedItems.map((x) => ({ run: r.run, ...x }))).slice(0, 30),
      lockedItemCount: sum(runs.map((r) => r.orders.lockedItems.length)),
    };

    // Offline vs active.
    const offlineCoins = runs.map((r) => r.offline.coins);
    const activeCoins = runs.map((r) => r.activeCoins + (r.coins.sources.orders ?? 0) + (r.coins.sources.birds ?? 0) + (r.coins.sources.bush ?? 0) + (r.coins.sources.expedition ?? 0));
    const offline = {
      offlineShare: stats(runs.map((r, i) => offlineCoins[i] / Math.max(1, offlineCoins[i] + activeCoins[i]))),
      offlinePerHour: stats(runs.map((r) => r.offline.coins / Math.max(1, r.offline.seconds / H))),
      activePerHour: stats(runs.map((r, i) => activeCoins[i] / Math.max(1, (r.hourly.at(-1)?.a ?? 1) / H))),
      totalEarned: stats(runs.map((r) => r.final.earned + (r.coins.sources.orders ?? 0) + (r.coins.sources.birds ?? 0) + (r.coins.sources.bush ?? 0) + (r.coins.sources.expedition ?? 0))),
    };

    // Expeditions: unlock time, trips and reward value per day (days counted from the unlock).
    const perDay = (r: RunResult, f: (t: RunResult['expeditions']['trips'][number]) => number) => {
      const from = r.milestones.mapUnlock?.t;
      return from === undefined ? null : sum(r.expeditions.trips.map(f)) / Math.max(0.5, opts.days - from / D);
    };
    const tripStat = (f: (t: RunResult['expeditions']['trips'][number]) => number) => stats(runs.map((r) => perDay(r, f)).filter((x): x is number => x !== null));
    const expeditions = {
      unlocked: milestones.mapUnlock,
      tripsPerDay: tripStat(() => 1),
      coinsPerDay: tripStat((t) => t.coins),
      logValuePerDay: tripStat((t) => t.logValue),
      diamondsPerDay: tripStat((t) => t.diamonds),
      scrapsPerDay: tripStat((t) => t.scraps),
      gearPerDay: tripStat((t) => t.gear.length),
      itemsPerDay: tripStat((t) => t.items),
      /** Trip coins + kept logs, as a share of everything earned. */
      shareOfEarned: stats(runs.map((r) => sum(r.expeditions.trips.map((t) => t.coins + t.logValue)) / Math.max(1, Object.entries(r.coins.sources).reduce((a, [k, v]) => a + (k === 'birdsSeen' ? 0 : v), 0)))),
      level: stats(runs.map((r) => r.expeditions.level)),
      collection: stats(runs.map((r) => r.expeditions.items)),
      byDest: Object.fromEntries([...new Set(runs.flatMap((r) => r.expeditions.trips.map((t) => t.dest)))].map((d) => {
        const ts = runs.flatMap((r) => r.expeditions.trips.filter((t) => t.dest === d));
        const wh = sum(ts.map((t) => t.hours * t.workers));
        return [d, { perRun: ts.length / n, coinsPerWorkerHour: sum(ts.map((t) => t.coins + t.logValue)) / wh, diamondsPerWorkerHour: sum(ts.map((t) => t.diamonds)) / wh }];
      })),
    };

    // Diamonds vs shop prices.
    const diamondsEach = runs.map((r) => r.final.diamonds + sum(Object.values(r.diamonds.sinks))) .map((x) => x / opts.days);
    const diamondsPerDay = stats(diamondsEach);
    const fresh = createInitialState(0);
    const shopPrices = GLOBAL_UPGRADES.filter((u) => !u.placeholder).map((u) => {
      const cost = globalUpgradeCost(fresh, u.id);
      return { id: u.id, firstLevelCost: cost, daysToFirst: cost && diamondsPerDay.median ? cost / diamondsPerDay.median : null };
    });
    const diamondCurve = Array.from({ length: hours }, (_, h) => {
      const e = runs.map((r) => r.hourly[h]?.diamondsEarned).filter((x): x is number => typeof x === 'number');
      const s = runs.map((r) => r.hourly[h]?.diamondsSpent).filter((x): x is number => typeof x === 'number');
      return [h, pct(e, 0.5) ?? 0, pct(s, 0.5) ?? 0];
    });

    personas[pid] = {
      name: PERSONAS[pid].name,
      runs: n,
      wallMs: stats(runs.map((r) => r.ms)),
      activeSecondsTotal: stats(runs.map((r) => r.hourly.at(-1)?.a ?? 0)),
      tutorial: { done: runs.filter((r) => r.tutorial.done).length / n, seconds: stats(runs.filter((r) => r.tutorial.done).map((r) => r.tutorial.activeSeconds)) },
      milestones,
      giantSeg,
      targets,
      pacing: {
        stallsHour1: { runsWithStall: runs.filter((r) => r.stalls.some((s) => s.scope === 'hour1')).length / n, count: stallsH1.length, gaps: stats(stallsH1.map((s) => s.gap)), nothingAffordable: stallsH1.filter((s) => !s.affordableMeaningful).length },
        stallsLater: { runsWithStall: runs.filter((r) => r.stalls.some((s) => s.scope === 'later')).length / n, count: stallsLater.length, gapsHours: stats(stallsLater.map((s) => s.gap / H)), examples: stallsLater.slice(0, 5) },
        worstGapHour1: stats(gapsH1),
        runaways: { runsWith: runs.filter((r) => r.runaways.length).length / n, examples: runs.flatMap((r) => r.runaways.map((x) => ({ run: r.run, ...x }))).slice(0, 5) },
        curve: pacingCurve,
      },
      softlocks: runs.flatMap((r) => r.softlocks.map((x) => ({ run: r.run, ...x }))).slice(0, 10),
      stuckStations: runs.flatMap((r) => r.stuckStations.map((x) => ({ run: r.run, ...x }))).slice(0, 20),
      stuckStationRuns: runs.filter((r) => r.stuckStations.length).length / n,
      economy: {
        earnedPerHour: curve('earned'), coins: curve('coins'), chainPerMin: curve('chainPerMin'), workers: curve('workers'), plots: curve('plots'), level: curve('level'),
        sources, sinks, spendShare, lastDay: { nextMilestoneCost: stats(lastDay.map((x) => x.next).filter((x) => x > 0)), dailyEarned: stats(lastDay.map((x) => x.daily)), hoursToNext: stats(lastDay.map((x) => x.hoursToNext).filter((x): x is number => x !== null)) },
        daily: Array.from({ length: opts.days }, (_, d) => ({
          day: d + 1,
          earned: pct(runs.map((r) => r.daily[d]?.earned ?? 0), 0.5),
          offline: pct(runs.map((r) => r.daily[d]?.offline ?? 0), 0.5),
          workers: pct(runs.map((r) => r.daily[d]?.workers ?? 0), 0.5),
          plots: pct(runs.map((r) => r.daily[d]?.plots ?? 0), 0.5),
          level: pct(runs.map((r) => r.daily[d]?.level ?? 0), 0.5),
          giants: pct(runs.map((r) => r.daily[d]?.giants ?? 0), 0.5),
          diamondsEarned: pct(runs.map((r) => r.daily[d]?.diamondsEarned ?? 0), 0.5),
        })),
        badNumbers: runs.flatMap((r) => r.badNumbers.map((x) => ({ run: r.run, ...x }))).slice(0, 20),
        ledgerResidual: stats(runs.map((r) => r.coins.residual)),
      },
      bottleneckByDay,
      stationStatus,
      workerIdle,
      upgrades: { purchases, neverBought, affordableIgnored, effect, shopNever },
      orders,
      offline,
      expeditions,
      diamonds: { perDay: diamondsPerDay, sources: dSources, sinks: dSinks, shopPrices, curve: diamondCurve, firstShopPurchase: milestones.firstShopPurchase },
      integrity: {
        saveDiffRuns: runs.filter((r) => r.saveDiffs.length).length / n,
        saveDiffPaths: [...new Set(runs.flatMap((r) => r.saveDiffs.flatMap((d) => d.paths.map((p) => p.replace(/:.*/, '')))))].slice(0, 20),
        errors: runs.flatMap((r) => r.errors.map((e) => ({ run: r.run, e }))).slice(0, 5),
      },
      final: {
        workers: stats(runs.map((r) => r.final.workers)), plots: stats(runs.map((r) => r.final.plots)), level: stats(runs.map((r) => r.final.level)),
        giantIndex: stats(runs.map((r) => r.final.giantIndex)), earned: stats(runs.map((r) => r.final.earned)), coins: stats(runs.map((r) => r.final.coins)),
        products: Object.entries(runs.reduce<Record<string, number>>((a, r) => ((a[r.final.product ?? '-'] = (a[r.final.product ?? '-'] ?? 0) + 1), a), {})),
      },
    };
  }
  // Cross-persona: does idle out-earn active?
  const total = (p: string) => ((personas[p] as { offline: { totalEarned: { median: number } } } | undefined)?.offline.totalEarned.median ?? null);
  return {
    generated: new Date().toISOString(),
    opts,
    targets: TARGETS,
    giantHp: GIANTS.filter((g) => g.playable).map((g) => ({ id: g.id, hp: g.hp, targetSeconds: g.targetSeconds, expectedDps: (BALANCE.giant as { expectedDps?: Record<string, number> }).expectedDps?.[g.id] ?? null })),
    idleVsActive: { idle: total('idle'), casual: total('casual'), active: total('active'), diamond: total('diamond'), idleOutEarnsActive: (total('idle') ?? 0) > (total('active') ?? Infinity) },
    personas,
  };
}
