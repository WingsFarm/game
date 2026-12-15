import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { EventDef, eventDefs, setEventDefs } from '../config/timedEvents';
import { GEAR, GEAR_BY_ID } from '../config/gear';
import { onGameEvent } from './events';
import { createInitialState } from './GameState';
import { planNotifications } from './notifications';
import {
  adminClearEvent, adminStartEvent, buyEventItem, buyEventUpgrade, claimEventMilestone, currentEvent, eventNotifTimes, joinEvent, shopLeft, tapEventGiant, updateEvents,
} from './timedEvents';

const H = 3600 * 1000;
const base = eventDefs()[0];
const START = new Date(2026, 11, 20, 10).getTime();
const on = (): EventDef => ({ ...structuredClone(base), enabled: true, start: new Date(START).toISOString() });

describe('timed events', () => {
  let names: string[] = [];
  let off = () => {};
  beforeEach(() => {
    names = [];
    off = onGameEvent((n) => names.push(n));
  });
  afterEach(() => {
    off();
    setEventDefs(null);
  });

  it('the sample event ships disabled; every reward exists', () => {
    const s = createInitialState(START);
    expect(base.enabled).toBe(false);
    expect(updateEvents(s, START + H)).toBeNull();
    expect(s.events!.run).toBeNull();
    for (const i of base.shop) if (i.reward.kind === 'gear') {
      const id = i.reward.id;
      expect(GEAR_BY_ID[id]).toBeDefined();
      // Exclusive: gifts and trips roll from GEAR.
      expect(GEAR.some((g) => g.id === id)).toBe(false);
    }
  });

  it('starts, produces only after joining, also while away (capped)', () => {
    setEventDefs([on()]);
    const s = createInitialState(START);
    expect(updateEvents(s, START - 1)).toBeNull();
    const w = updateEvents(s, START + 1000)!;
    expect(w.phase).toBe('live');
    const r = s.events!.run!;
    updateEvents(s, START + H);
    expect(r.earned).toBe(0);
    expect(joinEvent(s, START + H)).toBe(true);
    expect(joinEvent(s, START + H)).toBe(false);
    updateEvents(s, START + 2 * H);
    const hour = r.earned;
    expect(hour).toBeGreaterThan(0);
    expect(r.made).toBeGreaterThan(0);
    // A day away makes maxAwayHours worth, not 24.
    updateEvents(s, START + 26 * H);
    expect(r.earned).toBeLessThan(hour * 24);
    expect(names.filter((n) => n === 'event_started')).toHaveLength(1);
    expect(names.filter((n) => n === 'event_joined')).toHaveLength(1);
  });

  it('ends once: milestones are paid, the shop stays open, then it is gone', () => {
    setEventDefs([on()]);
    const s = createInitialState(START);
    updateEvents(s, START);
    joinEvent(s, START);
    const r = s.events!.run!;
    r.earned = r.tokens = base.milestones[3].at;
    const end = START + base.hours * H;
    expect(updateEvents(s, end + 1)!.phase).toBe('closing');
    updateEvents(s, end + 2000);
    expect(names.filter((n) => n === 'event_completed')).toHaveLength(1);
    expect(r.claimed).toBeGreaterThanOrEqual(4);
    expect(s.meta.diamonds).toBeGreaterThan(0);
    const made = r.made;
    expect(tapEventGiant(base, r)).toBe(0);
    expect(buyEventUpgrade(r, base.upgrades[0])).toBe(false);
    expect(buyEventItem(s, base, r, 'snowman')).toBe(true);
    expect(s.meta.decor).toEqual(['snowman']);
    expect(updateEvents(s, end + BALANCE.events.shopGraceHours * H + 1)).toBeNull();
    expect(s.events!.run).toBeNull();
    expect(s.events!.done).toEqual([base.id]);
    expect(r.made).toBe(made);
  });

  it('shop limits and one-of-a-kind rewards', () => {
    setEventDefs([on()]);
    const s = createInitialState(START);
    updateEvents(s, START);
    joinEvent(s, START);
    const r = s.events!.run!;
    expect(buyEventItem(s, base, r, 'hat')).toBe(false);
    r.tokens = 1e6;
    expect(buyEventItem(s, base, r, 'hat')).toBe(true);
    expect(s.meta.gear.hat_winter).toBe(1);
    expect(buyEventItem(s, base, r, 'hat')).toBe(false);
    const gems = base.shop.find((x) => x.id === 'diamonds')!;
    while (buyEventItem(s, base, r, 'diamonds'));
    expect(shopLeft(s, r, gems)).toBe(0);
    expect(s.meta.diamonds).toBe(10 * gems.limit);
    r.earned = base.milestones[0].at;
    expect(claimEventMilestone(s, base, r)).toBe(true);
    expect(claimEventMilestone(s, base, r)).toBe(false);
  });

  it('setting an unverified device clock back does not give the event again', () => {
    setEventDefs([on()]);
    const s = createInitialState(START);
    updateEvents(s, START);
    joinEvent(s, START);
    const after = START + (base.hours + BALANCE.events.shopGraceHours + 1) * H;
    updateEvents(s, after);
    expect(updateEvents(s, START + H)).toBeNull();
    expect(s.events!.run).toBeNull();
  });

  it('admin test start runs a disabled event and can jump near its end', () => {
    const s = createInitialState(START);
    adminStartEvent(s, base.id, START);
    expect(updateEvents(s, START + 1)!.phase).toBe('live');
    joinEvent(s, START + 1);
    s.events!.run!.tokens = 50;
    adminStartEvent(s, base.id, START + 10, (base.hours - 2) * H);
    const w = updateEvents(s, START + 10)!;
    expect(w.end - (START + 10)).toBe(2 * H);
    expect(s.events!.run!.tokens).toBeGreaterThanOrEqual(50);
    adminClearEvent(s);
    expect(currentEvent(s, START + 20)).toBeNull();
  });

  it('plans a notification at the start and 2 h before the end', () => {
    setEventDefs([on()]);
    const s = createInitialState(START);
    s.meta.tutorial.done = true;
    const t = eventNotifTimes(s, START - 20 * H);
    expect(t.map((x) => x.at)).toEqual([START, START + (base.hours - BALANCE.notifications.eventLeadHours) * H]);
    const plan = planNotifications(s, START - 20 * H).filter((n) => n.type === 'event');
    expect(plan).toHaveLength(1);
    expect(plan[0].at).toBe(START);
  });
});
