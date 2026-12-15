/**
 * npm run sim:event [-- --id winter_woods]: one timed event on its own (core/timedEvents.ts), played with
 * each playtest persona's sessions: a third of the session's taps go to the event Giant. Prints what each
 * earns, to set prices and milestones in config/timedEvents.ts.
 */
import { eventDefs } from '../../src/config/timedEvents';
import { createInitialState } from '../../src/core/GameState';
import { PERSONAS } from '../playtest/bot';
import { EventLog, playEvent, startEventFor } from './prestigeBot';

const i = process.argv.indexOf('--id');
const def = eventDefs().find((d) => d.id === (i > 0 ? process.argv[i + 1] : 'winter_woods'))!;
const T0 = new Date(2026, 11, 19, 0).getTime();
for (const P of Object.values(PERSONAS)) {
  const s = createInitialState(T0);
  let log: EventLog | null = null;
  const marks: string[] = [];
  startEventFor(s, def.id, T0 + P.sessions[0][0] * 3600000);
  for (let day = 0; day < Math.ceil(def.hours / 24) + 1; day++)
    for (const [hour, minutes] of P.sessions) {
      for (let sec = 0; sec < minutes * 60; sec++) log = playEvent(s, T0 + (day * 24 + hour) * 3600000 + sec * 1000, sec % 3 === 0 && sec / 3 % 10 < P.tapRate * 10) ?? log;
      if (log) marks.push(String(log.earned));
    }
  console.log(`${P.id.padEnd(8)} ${marks.join(' ')} | Giants ${log?.giants}, milestones ${log?.milestones}/${def.milestones.length}, bought ${JSON.stringify(log?.bought)}, upgrades ${JSON.stringify(s.events?.run?.upgrades)}, waiting goods ${s.events?.run?.drops}`);
}
