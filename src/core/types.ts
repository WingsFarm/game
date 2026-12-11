/** Plain, JSON-serializable game state types. No Phaser imports allowed in core/. */

export const WorkerTask = {
  IDLE: 'IDLE',
  MOVING_TO_NODE: 'MOVING_TO_NODE',
  GATHERING: 'GATHERING',
  MOVING_TO_BUILDING: 'MOVING_TO_BUILDING',
  DEPOSITING: 'DEPOSITING',
} as const;
export type WorkerTask = (typeof WorkerTask)[keyof typeof WorkerTask];

export interface NodeState {
  id: number;
  type: string;
  /** Index into NODE_SLOTS[type]. */
  slot: number;
  stage: number;
  /** Seconds accumulated in the current stage. */
  stageTime: number;
  /** Worker id that reserved this node, so two workers don't target the same one. */
  claimedBy: number | null;
}

export interface WorkerState {
  id: number;
  task: WorkerTask;
  /** Side view: workers only move horizontally along the ground. */
  x: number;
  targetNodeId: number | null;
  /** Progress timer for GATHERING / DEPOSITING (seconds). */
  timer: number;
  carrying: { resource: string; amount: number } | null;
}

export interface GameState {
  version: number;
  resources: Record<string, number>;
  /** Upgrade id -> purchased level. */
  upgrades: Record<string, number>;
  nodes: NodeState[];
  workers: WorkerState[];
  nextId: number;
}
