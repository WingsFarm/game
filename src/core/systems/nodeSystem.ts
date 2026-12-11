import { NODE_TYPES, NodeTypeDef, readyStage } from '../../config/nodes';
import { nodeSpeedMult } from '../stats';
import { GameState, NodeState } from '../types';

export function updateNodes(state: GameState, dt: number) {
  for (const node of state.nodes) {
    const type = NODE_TYPES[node.type];
    const last = readyStage(type);
    if (node.stage >= last) continue;
    node.stageTime += dt * nodeSpeedMult(state, node.type);
    // Carry overflow time into the next stage(s).
    while (node.stage < last && node.stageTime >= type.stageDurations[node.stage]) {
      node.stageTime -= type.stageDurations[node.stage];
      node.stage++;
    }
    if (node.stage === last) node.stageTime = 0;
  }
}

export const isReady = (node: NodeState) => node.stage >= readyStage(NODE_TYPES[node.type]);

/** Overall 0..1 progress from just-gathered (stage 0) to ready. */
export function growthProgress(node: NodeState): number {
  const type: NodeTypeDef = NODE_TYPES[node.type];
  const total = type.stageDurations.reduce((a, b) => a + b, 0);
  if (total <= 0 || isReady(node)) return 1;
  let done = node.stageTime;
  for (let i = 0; i < node.stage; i++) done += type.stageDurations[i];
  return Math.min(1, done / total);
}

/** Reset after a worker gathers from it. */
export function harvestNode(node: NodeState) {
  node.stage = 0;
  node.stageTime = 0;
  node.claimedBy = null;
}
