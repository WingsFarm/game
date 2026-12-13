/**
 * Sound hook. No audio yet: scenes call playSound('diamond') etc., and a real implementation
 * (Phaser sound or a native plugin) can be dropped in here later.
 */
export function playSound(id: string) {
  console.debug(`[sound] ${id}`);
}
