import { BALANCE } from '../../config/balance';
import { BUILDING_DOOR_X, NODE_STAND_OFFSET_X } from '../../config/layout';
import { NODE_TYPES } from '../../config/nodes';
import { addResource, nodeX } from '../GameState';
import { carryCapacity, gatherSpeedMult, workerSpeed } from '../stats';
import { GameState, NodeState, WorkerState, WorkerTask } from '../types';
import { harvestNode, isReady } from './nodeSystem';

/**
 * Worker state machine:
 * IDLE -> MOVING_TO_NODE -> GATHERING -> MOVING_TO_BUILDING -> DEPOSITING -> IDLE
 */
export function updateWorkers(state: GameState, dt: number) {
  const speed = workerSpeed(state);
  for (const w of state.workers) {
    switch (w.task) {
      case WorkerTask.IDLE: {
        const node = findNearestAvailable(state, w);
        if (node) {
          node.claimedBy = w.id;
          w.targetNodeId = node.id;
          w.task = WorkerTask.MOVING_TO_NODE;
        }
        break;
      }
      case WorkerTask.MOVING_TO_NODE: {
        const node = targetNode(state, w);
        if (!node) {
          resetToIdle(w);
          break;
        }
        if (moveTowards(w, nodeX(node) + NODE_STAND_OFFSET_X, speed * dt)) {
          w.task = WorkerTask.GATHERING;
          w.timer = 0;
        }
        break;
      }
      case WorkerTask.GATHERING: {
        const node = targetNode(state, w);
        if (!node || !isReady(node)) {
          if (node) node.claimedBy = null;
          resetToIdle(w);
          break;
        }
        w.timer += dt * gatherSpeedMult(state);
        if (w.timer >= NODE_TYPES[node.type].gatherTime) {
          w.carrying = { resource: NODE_TYPES[node.type].resource, amount: carryCapacity(state) };
          harvestNode(node);
          w.targetNodeId = null;
          w.timer = 0;
          w.task = WorkerTask.MOVING_TO_BUILDING;
        }
        break;
      }
      case WorkerTask.MOVING_TO_BUILDING: {
        if (moveTowards(w, doorX(w), speed * dt)) {
          w.task = WorkerTask.DEPOSITING;
          w.timer = 0;
        }
        break;
      }
      case WorkerTask.DEPOSITING: {
        w.timer += dt;
        if (w.timer >= BALANCE.worker.depositTime) {
          if (w.carrying) addResource(state, w.carrying.resource, w.carrying.amount);
          resetToIdle(w);
        }
        break;
      }
    }
  }
}

/** Gather progress 0..1 for rendering a worker's action bar. */
export function gatherProgress(state: GameState, w: WorkerState): number {
  const node = targetNode(state, w);
  if (w.task !== WorkerTask.GATHERING || !node) return 0;
  return Math.min(1, w.timer / NODE_TYPES[node.type].gatherTime);
}

function findNearestAvailable(state: GameState, w: WorkerState): NodeState | null {
  let best: NodeState | null = null;
  let bestDist = Infinity;
  for (const node of state.nodes) {
    if (node.claimedBy !== null || !isReady(node)) continue;
    const d = Math.abs(nodeX(node) - w.x);
    if (d < bestDist) {
      bestDist = d;
      best = node;
    }
  }
  return best;
}

function targetNode(state: GameState, w: WorkerState) {
  return w.targetNodeId === null ? undefined : state.nodes.find((n) => n.id === w.targetNodeId);
}

function resetToIdle(w: WorkerState) {
  w.task = WorkerTask.IDLE;
  w.targetNodeId = null;
  w.timer = 0;
  w.carrying = null;
}

/** Spread workers a little at the door so they don't all stack on one pixel. */
function doorX(w: WorkerState) {
  return BUILDING_DOOR_X + (w.id % 4) * 3;
}

/** Moves the worker along the ground; returns true once it has arrived. */
function moveTowards(w: WorkerState, tx: number, maxDist: number): boolean {
  const dx = tx - w.x;
  if (Math.abs(dx) <= maxDist) {
    w.x = tx;
    return true;
  }
  w.x += Math.sign(dx) * maxDist;
  return false;
}
