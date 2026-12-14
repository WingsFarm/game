/**
 * ADMIN panel access (src/admin). The PIN is kept only as a SHA-256 hash of `${PIN_SALT}${pin}`.
 * This keeps casual players out of a tester tool; it is not security (the game runs on the player's
 * device, and everything the panel changes stays on that device).
 *
 * New PIN: node -e "console.log(require('crypto').createHash('sha256').update('idle-gatherer-admin:' + process.argv[1]).digest('hex'))" 1234
 */
export const ADMIN = {
  PIN_SALT: 'idle-gatherer-admin:',
  PIN_HASH: '460a50c0d2ac79ac0dfe2c733de00c6d8fcec19ba82731aa126f72995dcfdded',
  /** Taps on the build label (top bar, right) that ask for the PIN. */
  gestureTaps: 5,
  /** ...within this many ms. */
  gestureWindow: 2500,
};
