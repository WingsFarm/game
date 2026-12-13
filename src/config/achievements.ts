import { builtFloors } from '../core/GameState';
import { GameState } from '../core/types';

/**
 * Milestones that each pay diamonds once (claimed ids live in GameState.meta). `progress` reads the
 * current game; an achievement can be claimed once progress >= target. Add one here, nothing else.
 */
export interface AchievementDef {
  id: string;
  name: string;
  desc: string;
  diamonds: number;
  target: number;
  progress: (s: GameState) => number;
}

/** Village level (state.city), without depending on the City module (0 before it exists in the save). */
const cityLevel = (s: GameState) => (s as unknown as { city?: { level?: number } }).city?.level ?? 0;

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'firstSale', name: 'Open for Business', desc: 'Sell your first item', diamonds: 2, target: 1, progress: (s) => s.stats.sold },
  { id: 'sold100', name: 'Busy Truck', desc: 'Sell 100 items', diamonds: 3, target: 100, progress: (s) => s.stats.sold },
  { id: 'sold1000', name: 'Wholesaler', desc: 'Sell 1,000 items', diamonds: 6, target: 1000, progress: (s) => s.stats.sold },
  { id: 'earned5k', name: 'Nest Egg', desc: 'Earn 5,000 coins', diamonds: 3, target: 5000, progress: (s) => s.stats.earned },
  { id: 'earned100k', name: 'Lumber Baron', desc: 'Earn 100,000 coins', diamonds: 8, target: 100000, progress: (s) => s.stats.earned },
  { id: 'workers5', name: 'Full Crew', desc: 'Hire 5 workers', diamonds: 3, target: 5, progress: (s) => s.workers.length },
  { id: 'floor2', name: 'Moving Up', desc: 'Open workshop floor 2', diamonds: 3, target: 2, progress: (s) => builtFloors(s, 'workshop') },
  { id: 'day3', name: 'Settling In', desc: 'Reach day 3', diamonds: 2, target: 3, progress: (s) => s.day.count },
  { id: 'city3', name: 'Known in the Village', desc: 'Reach village level 3', diamonds: 4, target: 3, progress: cityLevel },
  { id: 'city6', name: 'Village Favorite', desc: 'Reach village level 6', diamonds: 8, target: 6, progress: cityLevel },
];

export const ACHIEVEMENT_BY_ID: Record<string, AchievementDef> = Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, a]));
