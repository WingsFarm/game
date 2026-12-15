import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { notifKey, NOTIF_MASTER_KEY } from '../config/notifications';
import { addPlot, addWorker, applyRoles, createInitialState } from './GameState';
import { giantEta } from './giant';
import { dateKey } from './meta';
import { lookAhead, notifAskDue, notifOfflineSeen, notifsResumed, outOfQuiet, placeNotifs, planNotifications } from './notifications';
import { GameState } from './types';

const HOUR = 3600 * 1000;
const MIN = 60 * 1000;
const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime();
const N = BALANCE.notifications;

/** Tutorial done, daily reward claimed today (so 'daily' doesn't crowd the other tests). */
function game(now: number, workers = 2, plots = 4): GameState {
  const s = createInitialState(now);
  s.meta.tutorial.done = true;
  s.tutorial.step = 'done';
  s.meta.daily = { lastDate: dateKey(new Date(now)), streak: 1 };
  while (s.plots.length < plots) addPlot(s, 'pine', 2);
  for (let i = 0; i < workers; i++) addWorker(s);
  s.house.beds = Math.max(s.house.beds, workers);
  return s;
}

const cand = (type: 'warehouse' | 'giant' | 'orders' | 'daily', t: number) => ({ type, at: t, due: t, info: {} });

describe('notification limits', () => {
  it('quiet hours move to quietEnd', () => {
    expect(outOfQuiet(at(15, 23, 30))).toBe(at(16, N.quietEnd));
    expect(outOfQuiet(at(16, 3))).toBe(at(16, N.quietEnd));
    expect(outOfQuiet(at(16, 12))).toBe(at(16, 12));
  });

  it('nothing right after the player leaves', () => {
    const now = at(15, 12);
    const [p] = placeNotifs([cand('warehouse', now + 5 * MIN)], now, []);
    expect(p.at).toBe(now + N.recentMinutes * MIN);
  });

  it('keeps a gap and a daily cap, priority first', () => {
    const now = at(15, 9);
    const placed = placeNotifs(
      [cand('warehouse', at(15, 11)), cand('giant', at(15, 12)), cand('orders', at(15, 13)), cand('daily', at(16, 9))],
      now,
      [],
    );
    for (let i = 1; i < placed.length; i++) expect(placed[i].at - placed[i - 1].at).toBeGreaterThanOrEqual(N.minGapHours * HOUR);
    const perDay = new Map<string, number>();
    for (const p of placed) perDay.set(dateKey(new Date(p.at)), (perDay.get(dateKey(new Date(p.at))) ?? 0) + 1);
    for (const n of perDay.values()) expect(n).toBeLessThanOrEqual(N.maxPerDay);
    // The giant (top priority) keeps its time.
    expect(placed.find((p) => p.type === 'giant')?.at).toBe(at(15, 12));
    for (const p of placed) expect(new Date(p.at).getHours()).toBeGreaterThanOrEqual(N.quietEnd);
  });

  it('sent ones count toward the cap', () => {
    const now = at(15, 14);
    const sent = [
      { type: 'warehouse' as const, at: at(15, 8) },
      { type: 'giant' as const, at: at(15, 11) },
    ];
    const [p] = placeNotifs([cand('orders', at(15, 16))], now, sent);
    expect(dateKey(new Date(p.at))).toBe(dateKey(new Date(at(16, 9))));
  });

  it('drops what lands past the horizon', () => {
    const now = at(15, 12);
    expect(placeNotifs([cand('warehouse', now + (N.horizonHours + 1) * HOUR)], now, [])).toEqual([]);
  });
});

describe('notification planning', () => {
  it('a forest with no saw fills the log shelf', () => {
    const s = game(at(15, 10), 3, 6);
    const ahead = lookAhead(s, 8 * 3600);
    expect(ahead.full?.kind).toBe('log');
    expect(ahead.full!.t).toBeGreaterThan(0);
    const plan = planNotifications(s, at(15, 10));
    const wh = plan.find((p) => p.type === 'warehouse');
    expect(wh?.body).toContain('logs');
    expect(wh?.screen).toBe('warehouse');
    expect(s.meta.notifs?.scheduled.length).toBe(plan.length);
  });

  it('a shelf already full when leaving is not news', () => {
    const s = game(at(15, 10), 0, 1);
    s.stock.pineLog = 1000;
    expect(lookAhead(s, 3600).full).toBeUndefined();
  });

  it('giant: about to fall, at its ETA minus the lead', () => {
    const now = at(15, 10);
    const s = game(now, 3, 1);
    // Two crew (set directly: crew slots are bought).
    s.roles.giant = 2;
    applyRoles(s);
    const eta = giantEta(s);
    expect(Number.isFinite(eta)).toBe(true);
    s.giant.hp = (eta > 0 ? s.giant.hp / eta : 1) * 2 * 3600; // two hours to go
    s.meta.settings[notifKey('warehouse')] = false;
    const g = planNotifications(s, now).find((p) => p.type === 'giant');
    expect(g).toBeDefined();
    expect(g!.screen).toBe('giant');
    expect(g!.at).toBeCloseTo(now + 2 * HOUR - N.giantLeadMinutes * MIN, -4);
    expect(g!.body).toContain('about to fall');
  });

  it('daily: next morning at dailyHour once claimed today', () => {
    const now = at(15, 20);
    const s = game(now, 0, 1);
    const d = planNotifications(s, now).find((p) => p.type === 'daily');
    expect(d?.at).toBe(at(16, N.dailyHour));
    expect(d?.screen).toBe('shop');
  });

  it('master switch / category switch / tutorial turn it off', () => {
    const now = at(15, 10);
    const s = game(now, 3, 6);
    s.meta.settings[NOTIF_MASTER_KEY] = false;
    expect(planNotifications(s, now)).toEqual([]);
    s.meta.settings[NOTIF_MASTER_KEY] = true;
    s.meta.settings[notifKey('warehouse')] = false;
    expect(planNotifications(s, now).some((p) => p.type === 'warehouse')).toBe(false);
    s.meta.tutorial.done = false;
    expect(planNotifications(s, now)).toEqual([]);
  });

  it('resume: due ones become sent, the rest are dropped', () => {
    const s = game(at(15, 10));
    s.meta.notifs = { scheduled: [{ type: 'warehouse', at: at(15, 12) }, { type: 'daily', at: at(16, 9) }], sent: [{ type: 'giant', at: at(12, 9) }] };
    notifsResumed(s, at(15, 13));
    expect(s.meta.notifs.sent).toEqual([{ type: 'warehouse', at: at(15, 12) }]);
    expect(s.meta.notifs.scheduled).toEqual([]);
  });

  it('asks once, after the tutorial, at an offline return or Giant progress', () => {
    const s = game(at(15, 10));
    expect(notifAskDue(s)).toBe(false);
    notifOfflineSeen(s);
    expect(notifAskDue(s)).toBe(true);
    s.meta.notifs!.asked = 'later';
    expect(notifAskDue(s)).toBe(false);
    const t = game(at(15, 10));
    t.meta.counters.giantDamage = 5;
    expect(notifAskDue(t)).toBe(true);
    t.meta.tutorial.done = false;
    expect(notifAskDue(t)).toBe(false);
  });
});

describe('expedition notifications', () => {
  it('the first crew back, within the horizon', async () => {
    const exp = await import('./expeditions');
    const now = at(15, 10);
    const s = game(now, 0, 1);
    const spy = (await import('vitest')).vi.spyOn(exp, 'expeditionReturns').mockReturnValue([
      { at: 5 * 3600, dest: 'Far Hills' },
      { at: 2 * 3600, dest: 'Misty Pines' },
    ]);
    try {
      const e = planNotifications(s, now).find((p) => p.type === 'expedition');
      expect(e?.at).toBe(now + 2 * HOUR);
      expect(e?.body).toContain('Misty Pines');
      expect(e?.screen).toBe('region');
    } finally {
      spy.mockRestore();
    }
  });
});
