/**
 * Game clock for timed events. The device clock can be set to anything, so platform/clock.ts measures
 * its offset from the game's server when it can; without a network the device clock is used, but never
 * earlier than the last time the save has seen (core/timedEvents.ts).
 */
let offset = 0;
let synced = false;

/** `ms` = true time minus device time, measured just now. */
export function setClockOffset(ms: number) {
  offset = ms;
  synced = true;
}
export const clockSynced = () => synced;
export const clockOffset = () => offset;
/** Now in ms, corrected by the measured offset. */
export const gameNow = () => Date.now() + offset;
