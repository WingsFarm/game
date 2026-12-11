import Phaser from 'phaser';
import { BALANCE } from '../config/balance';
import { BUILDING, GAME_HEIGHT, TOP_BAR_HEIGHT } from '../config/layout';
import { GameContext, getContext } from '../GameContext';
import { BuildingView } from '../render/views/BuildingView';
import { NodeView } from '../render/views/NodeView';
import { WorkerView } from '../render/views/WorkerView';
import { COLORS } from '../render/visuals';

/** Runs the simulation and mirrors GameState into views. Never changes game rules itself. */
export class GameScene extends Phaser.Scene {
  private ctx!: GameContext;
  private nodeViews = new Map<number, NodeView>();
  private workerViews = new Map<number, WorkerView>();

  constructor() {
    super('Game');
  }

  create() {
    this.ctx = getContext(this);
    this.nodeViews.clear();
    this.workerViews.clear();

    // Ground: storage yard on the left, production area on the right.
    const yardW = BUILDING.x + BUILDING.w + 40;
    this.add.rectangle(0, TOP_BAR_HEIGHT, yardW, GAME_HEIGHT - TOP_BAR_HEIGHT, COLORS.buildingYard).setOrigin(0, 0).setDepth(-1);
    new BuildingView(this);

    this.time.addEvent({ delay: BALANCE.autosaveInterval * 1000, loop: true, callback: () => this.ctx.save() });

    this.scene.launch('UI');
  }

  update(_time: number, deltaMs: number) {
    this.ctx.sim.update(deltaMs / 1000);
    this.syncViews();
  }

  /** Create/update/destroy one view per entity id in the state. */
  private syncViews() {
    const { state } = this.ctx;
    sync(state.nodes, this.nodeViews, () => new NodeView(this), (v, n) => v.update(n));
    sync(state.workers, this.workerViews, () => new WorkerView(this), (v, w) => v.update(state, w));
  }
}

function sync<T extends { id: number }, V extends { destroy(): void }>(
  items: T[],
  views: Map<number, V>,
  create: () => V,
  update: (view: V, item: T) => void,
) {
  const alive = new Set<number>();
  for (const item of items) {
    alive.add(item.id);
    let view = views.get(item.id);
    if (!view) views.set(item.id, (view = create()));
    update(view, item);
  }
  for (const [id, view] of views) {
    if (!alive.has(id)) {
      view.destroy();
      views.delete(id);
    }
  }
}
