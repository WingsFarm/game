import { BALANCE } from './balance';

/**
 * A resource node cycles through `stages`. Stage 0 is the post-gather cooldown;
 * the LAST stage is "ready" and the only one workers can gather from.
 * Timings come from BALANCE.nodes[id].
 */
export interface NodeTypeDef {
  id: string;
  name: string;
  resource: string;
  stages: string[];
  /** Stage a newly added node starts in (e.g. a freshly planted tree is a sapling). */
  spawnStage: number;
  stageDurations: number[];
  gatherTime: number;
  startCount: number;
}

function def(d: Omit<NodeTypeDef, 'stageDurations' | 'gatherTime' | 'startCount'>): NodeTypeDef {
  const b = BALANCE.nodes[d.id];
  if (b.stageDurations.length !== d.stages.length - 1) {
    throw new Error(`Node '${d.id}': need ${d.stages.length - 1} stageDurations, got ${b.stageDurations.length}`);
  }
  return { ...d, ...b };
}

export const NODE_TYPES: Record<string, NodeTypeDef> = {
  tree: def({ id: 'tree', name: 'Tree', resource: 'wood', stages: ['stump', 'sapling', 'young', 'grown'], spawnStage: 1 }),
  quarry: def({ id: 'quarry', name: 'Quarry', resource: 'stone', stages: ['rubble', 'ready'], spawnStage: 1 }),
};

export const readyStage = (type: NodeTypeDef) => type.stages.length - 1;
