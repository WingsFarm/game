import { UPGRADES, UpgradeDef } from '../config/upgrades';
import { canBuy, isMaxed, isVisible } from './systems/upgradeSystem';
import { GameState } from './types';

/** Upgrades behind the small ⬆ next to an element of a screen (UpgradeDef.element), as its sheet lists them. */
export const elementUpgrades = (state: GameState, element: string): UpgradeDef[] =>
  UPGRADES.filter((u) => u.element === element && !u.slotButton && isVisible(state, u) && !(u.maxLevel === 1 && isMaxed(state, u)));

/** One of them can be bought right now (red dot on the ⬆). */
export const elementBadge = (state: GameState, element: string) => elementUpgrades(state, element).some((u) => canBuy(state, u));
