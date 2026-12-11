import { BALANCE } from '../../config/balance';
import { BUILDING_DOOR, NODE_STAND_OFFSET_X } from '../../config/layout';
import { NODE_TYPES } from '../../config/nodes';
import { addResource, nodePosition } from '../GameState';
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
        const p = nodePosition(node);
        if (moveTowards(w, p.x + NODE_STAND_OFFSET_X, p.y, speed * dt)) {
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
        const door = doorSpot(w);
        if (moveTowards(w, door.x, door.y, speed * dt)) {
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
    const p = nodePosition(node);
    const d = (p.x - w.x) ** 2 + (p.y - w.y) ** 2;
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

/** Spread workers vertically at the door so they don't all stack on one pixel. */
function doorSpot(w: WorkerState) {
  return { x: BUILDING_DOOR.x, y: BUILDING_DOOR.y - (w.id % 5) * 8 };
}

/** Moves the worker; returns true once it has arrived. */
function moveTowards(w: WorkerState, tx: number, ty: number, maxDist: number): boolean {
  const dx = tx - w.x;
  const dy = ty - w.y;
  const dist = Math.hypot(dx, dy);
  if (dist <= maxDist) {
    w.x = tx;
    w.y = ty;
    return true;
  }
  w.x += (dx / dist) * maxDist;
  w.y += (dy / dist) * maxDist;
  return false;
}
