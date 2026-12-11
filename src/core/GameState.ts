import { BALANCE } from '../config/balance';
import { NODE_TYPES, readyStage } from '../config/nodes';
import { RESOURCES } from '../config/resources';
import { UPGRADES } from '../config/upgrades';
import { BUILDING_DOOR_X, NODE_SLOTS } from '../config/layout';
import { GameState, NodeState, WorkerState, WorkerTask } from './types';

/** Bump when the save format changes incompatibly (and add a migration in SaveManager). */
export const SAVE_VERSION = 2;

export function createInitialState(): GameState {
  const state: GameState = {
    version: SAVE_VERSION,
    resources: Object.fromEntries(RESOURCES.map((r) => [r.id, BALANCE.start.resources[r.id] ?? 0])),
    upgrades: Object.fromEntries(UPGRADES.map((u) => [u.id, 0])),
    nodes: [],
    workers: [],
    nextId: 1,
  };
  for (const type of Object.values(NODE_TYPES)) {
    for (let i = 0; i < type.startCount; i++) addNode(state, type.id, readyStage(type));
  }
  for (let i = 0; i < BALANCE.start.workers; i++) addWorker(state);
  return state;
}

export function addWorker(state: GameState): WorkerState {
  const worker: WorkerState = {
    id: state.nextId++,
    task: WorkerTask.IDLE,
    x: BUILDING_DOOR_X,
    targetNodeId: null,
    timer: 0,
    carrying: null,
  };
  state.workers.push(worker);
  return worker;
}

/** First unused slot for a node type, or -1 when the area is full. */
export function freeSlot(state: GameState, nodeType: string): number {
  const used = new Set(state.nodes.filter((n) => n.type === nodeType).map((n) => n.slot));
  const slots = NODE_SLOTS[nodeType] ?? [];
  for (let i = 0; i < slots.length; i++) if (!used.has(i)) return i;
  return -1;
}

export function addNode(state: GameState, nodeType: string, stage = NODE_TYPES[nodeType].spawnStage): NodeState | null {
  const slot = freeSlot(state, nodeType);
  if (slot < 0) return null;
  const node: NodeState = { id: state.nextId++, type: nodeType, slot, stage, stageTime: 0, claimedBy: null };
  state.nodes.push(node);
  return node;
}

/** x of a node on the ground line. */
export function nodeX(node: NodeState): number {
  return NODE_SLOTS[node.type][node.slot];
}

export function addResource(state: GameState, resource: string, amount: number) {
  state.resources[resource] = (state.resources[resource] ?? 0) + amount;
}

export function canAfford(state: GameState, cost: Record<string, number>) {
  return Object.entries(cost).every(([r, n]) => (state.resources[r] ?? 0) >= n);
}

export function spend(state: GameState, cost: Record<string, number>) {
  for (const [r, n] of Object.entries(cost)) state.resources[r] -= n;
}
