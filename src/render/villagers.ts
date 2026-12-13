/**
 * Villagers walking the village street (City screen): presentation only. Each type has its sprite
 * (props atlas prop_npc_<id>_0/_1, facing right), how it moves and how it reacts. Which types show up
 * and how many grows with the village level. All randomness is cosmetic (Math.random).
 */
export type VillagerGait = 'walk' | 'run' | 'slow' | 'trot' | 'dart' | 'peck' | 'waddle';
export type VillagerSay = 'heart' | 'note' | 'excl' | 'coin' | 'zzz' | 'chair';

export interface VillagerType {
  id: string;
  /** Spawn weight (relative). */
  weight: number;
  /** Village level it starts showing up. */
  minLevel: number;
  /** Walking speed range, layout px per second. */
  speed: [number, number];
  gait: VillagerGait;
  /** Chance (per pause point) to stop, and how long (s). */
  pause: number;
  pauseTime: [number, number];
  /** Chance to turn around at a pause. */
  turnBack: number;
  /** Bubbles it may show while paused, and when tapped. */
  says: VillagerSay[];
  /** At most one on the street at a time. */
  unique?: boolean;
  /** Spawns with a companion (e.g. the shepherd's sheep follow him). */
  followers?: { id: string; count: [number, number] };
  /** Only on the front street (big sprites would clip behind the front row). */
  frontOnly?: boolean;
}

const T = (id: string, o: Partial<VillagerType>): VillagerType => ({
  id,
  weight: 1,
  minLevel: 1,
  speed: [14, 20],
  gait: 'walk',
  pause: 0.25,
  pauseTime: [1, 2.5],
  turnBack: 0.12,
  says: ['note'],
  ...o,
});

export const VILLAGER_TYPES: VillagerType[] = [
  T('farmer', { weight: 3, says: ['note', 'heart'] }),
  T('farmwife', { weight: 3, says: ['heart', 'coin'], pause: 0.35 }),
  T('baker', { weight: 2, minLevel: 2, says: ['coin', 'heart'], pause: 0.35 }),
  T('smith', { weight: 1.5, says: ['excl', 'note'], speed: [12, 16] }),
  T('milkmaid', { weight: 2, says: ['note', 'heart'] }),
  T('oldman', { weight: 2, gait: 'slow', speed: [6, 9], pause: 0.5, pauseTime: [2, 4], says: ['zzz', 'note', 'chair'] }),
  T('oldwoman', { weight: 2, gait: 'slow', speed: [6, 9], pause: 0.5, pauseTime: [2, 4], says: ['heart', 'chair'] }),
  T('woodcutter', { weight: 2, says: ['note', 'excl'], speed: [16, 22] }),
  T('fisher', { weight: 1.5, says: ['note', 'zzz'], speed: [10, 14], pause: 0.35 }),
  T('merchant', { weight: 2, minLevel: 2, says: ['coin', 'chair'], pause: 0.35 }),
  T('priest', { weight: 1, minLevel: 3, unique: true, gait: 'slow', speed: [8, 11], says: ['heart', 'note'] }),
  T('mayor', { weight: 0.8, minLevel: 5, unique: true, speed: [9, 12], pause: 0.45, says: ['coin', 'excl', 'chair'] }),
  T('crier', { weight: 0.8, minLevel: 5, unique: true, pause: 0.6, pauseTime: [2, 3], turnBack: 0.25, says: ['excl'] }),
  T('postman', { weight: 1.2, minLevel: 3, speed: [20, 26], says: ['excl', 'note'] }),
  T('student', { weight: 1.5, minLevel: 3, speed: [10, 14], pause: 0.3, says: ['note', 'zzz'] }),
  T('flowergirl', { weight: 1.5, minLevel: 2, says: ['heart', 'note'] }),
  T('shepherd', { weight: 0.8, unique: true, speed: [10, 13], frontOnly: true, says: ['note'], followers: { id: 'sheep', count: [2, 4] } }),
  T('painter', { weight: 1, minLevel: 4, speed: [11, 15], pause: 0.45, pauseTime: [2, 4], says: ['heart', 'note'] }),
  T('boy', { weight: 3, gait: 'run', speed: [28, 40], pause: 0.3, pauseTime: [0.5, 1.5], turnBack: 0.3, says: ['excl', 'note', 'heart'] }),
  T('girl', { weight: 3, gait: 'run', speed: [26, 36], pause: 0.3, pauseTime: [0.5, 1.5], turnBack: 0.3, says: ['heart', 'note'] }),
  T('balloonkid', { weight: 1.2, minLevel: 2, gait: 'run', speed: [20, 28], says: ['heart', 'note'] }),
  T('hoopkid', { weight: 1.2, minLevel: 2, gait: 'run', speed: [30, 42], pause: 0.1, says: ['excl'] }),
  T('toddler', { weight: 1, gait: 'waddle', speed: [7, 10], turnBack: 0.35, says: ['heart', 'zzz'] }),
  T('pram', { weight: 1.2, minLevel: 2, speed: [10, 13], frontOnly: true, says: ['heart', 'zzz'] }),
  T('horseman', { weight: 1, minLevel: 2, gait: 'trot', speed: [11, 15], frontOnly: true, pause: 0.15, says: ['note', 'heart'] }),
  T('rider', { weight: 0.8, minLevel: 4, gait: 'trot', speed: [30, 40], frontOnly: true, pause: 0.05, turnBack: 0.05, says: ['excl'] }),
  T('dog', { weight: 2, gait: 'dart', speed: [30, 55], pause: 0.45, pauseTime: [0.4, 1.5], turnBack: 0.4, says: ['heart', 'excl'] }),
  T('cat', { weight: 1.5, gait: 'walk', speed: [12, 18], pause: 0.5, pauseTime: [2, 5], turnBack: 0.3, says: ['zzz', 'heart'] }),
  T('chicken', { weight: 1.5, gait: 'peck', speed: [8, 14], pause: 0.6, pauseTime: [0.6, 1.6], turnBack: 0.45, says: ['note'] }),
  T('goose', { weight: 1, gait: 'waddle', speed: [9, 13], pause: 0.35, turnBack: 0.3, says: ['excl'] }),
  T('sheep', { weight: 0, gait: 'walk', speed: [10, 13], pause: 0.2, says: ['heart'] }),
];

export const VILLAGER_BY_ID: Record<string, VillagerType> = Object.fromEntries(VILLAGER_TYPES.map((t) => [t.id, t]));

/** How many villagers walk around at a village level. */
export const villagerCap = (level: number) => Math.min(16, 3 + level * 2);

export const villagerFrame = (id: string, f: number) => `prop_npc_${id}_${f}`;
export const sayFrame = (say: VillagerSay) => `prop_npc_say_${say}`;
