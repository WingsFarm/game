import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { DESTINATION_BY_ID, DESTINATIONS } from '../config/expeditions';
import { onGameEvent } from './events';
import {
  ackExpTutorial, buyExpUpgrade, canSend, checkMapUnlock, coinsPerWorkerHour, expTutorialNow, skipExpTutorial, crewTotal, destUnlocked, expMeta, expState, expXpToNext, mapUnlocked, openExpedition, rollLoot,
  sendExpedition, tripSeconds, updateExpeditions,
} from './expeditions';
import { addPlot, addWorker, changeRole, createInitialState } from './GameState';
import { hasFreeBed } from './gear';
import { previewWarp, runWarp } from './meta';
import { applyOfflineProgress } from './offline';
import { stepWorld } from './Simulation';
import { GameState } from './types';

const NOW = new Date(2026, 11, 14, 9, 0, 0).getTime();

function game(workers = 3): GameState {
  const s = createInitialState(NOW);
  s.meta.tutorial.done = true;
  s.tutorial.step = 'done';
  while (s.plots.length < 3) addPlot(s, 'pine', 2);
  s.house.beds = Math.max(s.house.beds, workers);
  for (let i = 0; i < workers; i++) addWorker(s);
  s.city.level = BALANCE.city.mapUnlockLevel;
  s.upgrades.specialization = 1;
  return s;
}

/** Deterministic rand. */
const seq = (seed = 1) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

describe('expeditions', () => {
  it('Map unlocks at the Village level or with the first Giant Tree felled', () => {
    const s = game();
    s.city.level = 1;
    expect(mapUnlocked(s)).toBe(false);
    s.giant.felled.push(BALANCE.expeditions.unlockGiant);
    expect(mapUnlocked(s)).toBe(true);
    s.giant.felled = [];
    s.city.level = BALANCE.city.mapUnlockLevel;
    expect(mapUnlocked(s)).toBe(true);
  });

  it('sent workers leave production, keep their beds, and come back with their roles', () => {
    const s = game(3);
    changeRole(s, 'lumberjack', 1);
    const first = s.workers[0].id;
    const run = sendExpedition(s, 'misty', 3)!;
    expect(run).toBeTruthy();
    expect(s.workers.length).toBe(0);
    expect(crewTotal(s)).toBe(3);
    expect(s.roles.lumberjack).toBe(0);
    s.house.beds = 3;
    expect(hasFreeBed(s)).toBe(false);
    // Another trip can't go: one slot, nobody home.
    expect(canSend(s, 'misty', 1)).not.toBeNull();
    updateExpeditions(s, run.duration - 1);
    expect(run.loot).toBeUndefined();
    updateExpeditions(s, 2, seq());
    expect(run.loot).toBeTruthy();
    expect(s.workers.map((w) => w.id).sort()).toContain(first);
    expect(s.workers.length).toBe(3);
    expect(s.roles.lumberjack).toBe(1);
    expect(s.workers.find((w) => w.id === first)!.role).toBe('lumberjack');
  });

  it('a generalist goes before a specialist', () => {
    const s = game(3);
    changeRole(s, 'lumberjack', 2);
    sendExpedition(s, 'misty', 1);
    expect(s.workers.filter((w) => w.role === 'lumberjack').length).toBe(2);
  });

  it('trips count down while the game is closed (offline, past the offline cap)', () => {
    const s = game(2);
    const run = sendExpedition(s, 'misty', 1)!;
    applyOfflineProgress(s, 100 * 3600, NOW + 100 * 3600 * 1000);
    expect(run.loot).toBeTruthy();
    expect(s.workers.length).toBe(2);
  });

  it('trips count down live (stepWorld)', () => {
    const s = game(2);
    s.meta.expedition = { ...expMeta(s), tutorial: 0 };
    const run = sendExpedition(s, 'meadow', 1)!;
    for (let t = 0; t < run.duration + 1; t += 0.5) stepWorld(s, 0.5);
    expect(run.loot).toBeTruthy();
  });

  it('opening grants loot and XP, frees the slot, and levels up', () => {
    const s = game(2);
    const events: string[] = [];
    const off = onGameEvent((n) => events.push(n));
    const run = sendExpedition(s, 'misty', 2)!;
    updateExpeditions(s, run.duration + 1, seq(7));
    const coins0 = s.coins;
    const earned0 = s.stats.earned;
    const xp = run.loot!.xp;
    const got = openExpedition(s, run.id)!;
    off();
    expect(got).toBeTruthy();
    expect(s.coins - coins0).toBe(got.loot.coins + got.logCoins);
    expect(got.loot.coins).toBeGreaterThan(0);
    // Birds and bushes pay by recent earnings: a bag of loot must not inflate them.
    expect(s.stats.earned).toBe(earned0);
    expect(expState(s).runs.length).toBe(0);
    expect(expMeta(s).done).toBe(1);
    expect(xp).toBeGreaterThan(expXpToNext(1) / 2);
    expect(events).toEqual(expect.arrayContaining(['expedition_started', 'expedition_completed']));
  });

  it('farther destinations pay more per hour, not just more in total', () => {
    const s = game(3);
    const tiers = ['misty', 'fox', 'peak'].map((id) => DESTINATION_BY_ID[id]);
    const perHour = tiers.map((d) => {
      let coins = 0;
      let xp = 0;
      const rand = seq(3);
      for (let i = 0; i < 200; i++) {
        const l = rollLoot(s, d, { coinsPerWorkerHour: coinsPerWorkerHour(s, d, 1, 1000), roles: [null] }, rand);
        coins += l.coins + l.diamonds * 50 + l.scraps * 5;
        xp += l.xp;
      }
      return { coins: coins / d.hours, xp: xp / d.hours };
    });
    expect(perHour[1].coins).toBeGreaterThan(perHour[0].coins);
    expect(perHour[2].coins).toBeGreaterThan(perHour[1].coins);
    expect(perHour[2].xp).toBeGreaterThan(perHour[0].xp);
  });

  it('small towns get a bonus on trip coins, counting workers who are away', () => {
    const d = DESTINATION_BY_ID.misty;
    const per = (n: number) => coinsPerWorkerHour(game(n), d, 1, 1000);
    expect(per(3)).toBe(per(5) * 2);
    expect(per(4)).toBe(per(5) * 1.5);
    const s = game(5);
    sendExpedition(s, 'misty', 3);
    expect(coinsPerWorkerHour(s, d, 1, 1000)).toBe(per(5));
  });

  it('more workers = bigger loot', () => {
    const s = game(5);
    const d = DESTINATION_BY_ID.fox;
    const one = rollLoot(s, d, { coinsPerWorkerHour: 100, roles: [null] }, seq(5));
    const five = rollLoot(s, d, { coinsPerWorkerHour: 100, roles: [null, null, null, null, null] }, seq(5));
    expect(five.coins).toBe(one.coins * 5);
    expect(five.xp).toBeGreaterThan(one.xp);
  });

  it('destinations unlock by Expedition Level and Giants felled', () => {
    const s = game();
    const far = DESTINATIONS.find((d) => d.tier === 'far')!;
    expect(destUnlocked(s, far)).toBe(false);
    expMeta(s).level = far.level;
    s.meta.giantsFelled = far.giants;
    expect(destUnlocked(s, far)).toBe(true);
  });

  it('upgrades: shorter trips and an extra slot', () => {
    const s = game(3);
    const d = DESTINATION_BY_ID.misty;
    const t0 = tripSeconds(s, d);
    s.coins = 1e9;
    expect(buyExpUpgrade(s, 'exp_speed')).toBe(true);
    expect(tripSeconds(s, d)).toBeLessThan(t0);
    s.meta.diamonds = 1000;
    expect(buyExpUpgrade(s, 'exp_slot')).toBe(true);
    expect(sendExpedition(s, 'misty', 1)).toBeTruthy();
    expect(sendExpedition(s, 'misty', 1)).toBeTruthy();
    expect(sendExpedition(s, 'misty', 1)).toBeNull();
  });
});

describe('expeditions and the rest of the game', () => {
  it('a crew away overnight makes nothing until it is back (the trade-off holds offline)', () => {
    const run = (send: string | null) => {
      const s = game(3);
      s.autoSell.pineLog = true;
      if (send) sendExpedition(s, send, 3);
      return applyOfflineProgress(s, 4 * 3600, NOW)!.sales;
    };
    const stayed = run(null);
    const away = run('misty'); // back after 2 of the 4 hours
    expect(away).toBeGreaterThan(0);
    expect(away).toBeLessThan(stayed * 0.95);
  });

  it('a time warp leaves trips alone', () => {
    const s = game(3);
    const run = sendExpedition(s, 'misty', 1)!;
    previewWarp(s, 4);
    runWarp(s, 4);
    expect(run.loot).toBeUndefined();
    expect(run.left).toBe(run.duration);
    expect(s.expeditions!.runs).toContain(run);
  });

  it('logs that do not fit are sold, and saplings no plot can use become scraps', () => {
    const s = game(1);
    const run = sendExpedition(s, 'misty', 1)!;
    updateExpeditions(s, run.duration + 1, seq(3));
    for (const p of s.plots) p.stage = 2;
    run.loot = { coins: 0, diamonds: 0, scraps: 0, gifts: 0, saplings: 2, logs: { pineLog: 5000 }, gear: [], collection: [], xp: 1 };
    const { coins, meta } = s;
    const scraps0 = meta.scraps;
    const got = openExpedition(s, run.id)!;
    expect(got.logsStored.pineLog).toBeLessThan(5000);
    expect(got.logCoins).toBeGreaterThan(0);
    expect(s.coins).toBe(coins + got.logCoins);
    expect(s.meta.scraps - scraps0).toBe(2 * BALANCE.expeditions.spareSaplingScraps);
  });

  it('guided first trip: map, place, send, wait card, quiet, back, done', () => {
    const s = game(2);
    expect(checkMapUnlock(s)).toBe(true);
    expect(checkMapUnlock(s)).toBe(false);
    expect(expTutorialNow(s, false, null)).toBe('map');
    expect(expTutorialNow(s, true, null)).toBe('dest');
    expect(expTutorialNow(s, true, 'meadow')).toBe('send');
    const run = sendExpedition(s, 'meadow', 1)!;
    expect(expTutorialNow(s, true, null)).toBe('wait');
    ackExpTutorial(s);
    expect(expTutorialNow(s, true, null)).toBe(null);
    updateExpeditions(s, 121);
    expect(expTutorialNow(s, false, null)).toBe('back');
    openExpedition(s, run.id);
    expect(expTutorialNow(s, true, null)).toBe(null);
  });

  it('guided first trip: waits for the main tutorial, and can be skipped', () => {
    const s = game(2);
    s.meta.tutorial.done = false;
    expect(expTutorialNow(s, false, null)).toBe(null);
    s.meta.tutorial.done = true;
    skipExpTutorial(s);
    expect(expTutorialNow(s, false, null)).toBe(null);
    expect(canSend(s, 'meadow', 1)).toBe('unknown');
    expect(canSend(s, 'misty', 1)).toBe(null);
  });

  it('the guided meadow trip can only be done once', () => {
    const s = game(2);
    const run = sendExpedition(s, 'meadow', 1)!;
    expect(run.duration).toBe(120);
    updateExpeditions(s, 121);
    const got = openExpedition(s, run.id)!;
    expect(got.loot.diamonds).toBeGreaterThan(0);
    expect(canSend(s, 'meadow', 1)).toBe('unknown');
  });

  it('a save round-trip keeps the trip and its crew', () => {
    const s = game(2);
    sendExpedition(s, 'misty', 1);
    const t = JSON.parse(JSON.stringify(s)) as GameState;
    updateExpeditions(t, 3 * 3600);
    expect(t.workers.length).toBe(2);
    expect(openExpedition(t, t.expeditions!.runs[0].id)).toBeTruthy();
  });
});
