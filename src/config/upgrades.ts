import { BALANCE } from './balance';

/** What buying one level does. Logic for each type lives in upgradeSystem / stats. */
export type UpgradeEffect =
  | { type: 'addWorker' }
  | { type: 'addNode'; nodeType: string }
  | { type: 'workerSpeed'; perLevel: number } // +x% move speed per level
  | { type: 'carryCapacity'; perLevel: number } // +x units per trip per level
  | { type: 'gatherSpeed'; perLevel: number } // +x% gather speed per level
  | { type: 'nodeSpeed'; nodeType: string; perLevel: number }; // +x% grow/regrow speed per level

export interface UpgradeDef {
  id: string;
  name: string;
  desc: string;
  /** Base cost per resource at level 0. */
  cost: Record<string, number>;
  costScale: number;
  maxLevel: number;
  /** Hidden until another upgrade reaches a level. */
  requires?: { upgrade: string; level: number };
  effect: UpgradeEffect;
}

const B = BALANCE.upgrades;

/** Order here = order in the upgrade panel. */
export const UPGRADES: UpgradeDef[] = [
  { id: 'hireWorker', name: 'Hire Worker', desc: '+1 worker', ...B.hireWorker, effect: { type: 'addWorker' } },
  { id: 'workerSpeed', name: 'Worker Speed', desc: 'Walk faster', ...B.workerSpeed, effect: { type: 'workerSpeed', perLevel: B.workerSpeed.perLevel } },
  { id: 'carryCapacity', name: 'Carry Capacity', desc: '+1 per trip', ...B.carryCapacity, effect: { type: 'carryCapacity', perLevel: B.carryCapacity.perLevel } },
  { id: 'treeGrowth', name: 'Tree Growth', desc: 'Trees regrow faster', ...B.treeGrowth, effect: { type: 'nodeSpeed', nodeType: 'tree', perLevel: B.treeGrowth.perLevel } },
  { id: 'plantTree', name: 'Plant Tree', desc: '+1 tree', ...B.plantTree, effect: { type: 'addNode', nodeType: 'tree' } },
  { id: 'unlockQuarry', name: 'Unlock Quarry', desc: 'Start mining stone', ...B.unlockQuarry, effect: { type: 'addNode', nodeType: 'quarry' } },
  { id: 'extraQuarry', name: 'Extra Quarry', desc: '+1 quarry', ...B.extraQuarry, requires: { upgrade: 'unlockQuarry', level: 1 }, effect: { type: 'addNode', nodeType: 'quarry' } },
  { id: 'sharperTools', name: 'Sharper Tools', desc: 'Gather faster', ...B.sharperTools, requires: { upgrade: 'unlockQuarry', level: 1 }, effect: { type: 'gatherSpeed', perLevel: B.sharperTools.perLevel } },
];

export const UPGRADE_BY_ID: Record<string, UpgradeDef> = Object.fromEntries(UPGRADES.map((u) => [u.id, u]));
