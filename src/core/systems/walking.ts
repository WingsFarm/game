import { BALANCE } from '../../config/balance';
import { INSIDE_DOOR_X } from '../../config/layout';
import { mapDoorX } from '../street';
import { GameState, Walker } from '../types';

/** Local x of a building's way in / out (undefined: entered at once, no walk inside). */
export const insideDoor = (building: string): number | undefined => INSIDE_DOOR_X[building];

/**
 * Walk toward a spot (local x) inside a building at `speed` map px/s for dt seconds: out through the
 * current building's door edge, along the map strip, in through the target's door edge, then to the
 * spot. Inside screens cover BALANCE.worker.insideSpeed more px per second. spot undefined = anywhere
 * inside. Returns true once standing at the spot. Nobody ever jumps: every leg takes its time, also
 * when no screen shows it (offline catch-up runs the same steps).
 */
export function walkTo(state: GameState, w: Walker, building: string, spot: number | undefined, speed: number, dt: number): boolean {
  const inside = BALANCE.worker.insideSpeed;
  let budget = speed * dt; // map px left this step
  for (let leg = 0; leg < 4; leg++) {
    if (w.at === building) {
      // Old saves / door-less buildings: no inside position, already there.
      if (spot === undefined || w.ix === undefined) {
        if (w.ix === undefined && insideDoor(building) !== undefined) w.ix = spot;
        w.walking = false;
        return true;
      }
      const d = spot - w.ix;
      const step = budget * inside;
      if (Math.abs(d) <= step) {
        w.ix = spot;
        w.walking = false;
        return true;
      }
      w.ix += Math.sign(d) * step;
      w.walking = true;
      return false;
    }
    if (w.at !== null) {
      // Leave the current building through its door edge first.
      const door = insideDoor(w.at);
      if (door !== undefined && w.ix !== undefined) {
        const d = door - w.ix;
        const step = budget * inside;
        if (Math.abs(d) > step) {
          w.ix += Math.sign(d) * step;
          w.walking = true;
          return false;
        }
        budget -= Math.abs(d) / inside;
      }
      w.x = mapDoorX(state, w.at);
      w.at = null;
      w.ix = undefined;
      continue;
    }
    // On the map strip, door to door.
    const dx = mapDoorX(state, building) - w.x;
    if (Math.abs(dx) > budget) {
      w.x += Math.sign(dx) * budget;
      w.walking = true;
      return false;
    }
    budget -= Math.abs(dx);
    w.x = mapDoorX(state, building);
    w.at = building;
    w.ix = insideDoor(building);
  }
  w.walking = true;
  return false;
}
