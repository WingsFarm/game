import Phaser from 'phaser';
import { BALANCE } from '../config/balance';
import { GROUND_Y, WORLD_HEIGHT, WORLD_WIDTH } from '../config/layout';
import { GameContext, getContext } from '../GameContext';
import { BuildingView } from '../render/views/BuildingView';
import { NodeView } from '../render/views/NodeView';
import { WorkerView } from '../render/views/WorkerView';
import { COLORS } from '../render/visuals';
import { getScreen } from '../screen';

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

    // Side view backdrop: sky, then a grass strip and dirt below the ground line.
    this.add.rectangle(0, GROUND_Y, WORLD_WIDTH, 4, COLORS.grass).setOrigin(0, 0);
    this.add.rectangle(0, GROUND_Y + 4, WORLD_WIDTH, WORLD_HEIGHT - GROUND_Y - 4, COLORS.dirt).setOrigin(0, 0);

    this.applyScreen();
    const onScreen = () => this.applyScreen();
    this.registry.events.on('changedata-screen', onScreen);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.registry.events.off('changedata-screen', onScreen));
    this.setupPanning();
    new BuildingView(this);

    this.time.addEvent({ delay: BALANCE.autosaveInterval * 1000, loop: true, callback: () => this.ctx.save() });

    this.scene.launch('UI');
  }

  update(_time: number, deltaMs: number) {
    this.ctx.sim.update(deltaMs / 1000);
    this.syncViews();
  }

  /** Fit the world camera into the current screen layout's world viewport. */
  private applyScreen() {
    const { world } = getScreen(this);
    const cam = this.cameras.main;
    cam.setViewport(world.x, world.y, world.w, world.h);
    cam.setZoom(world.zoom);
    cam.setBounds(0, 0, WORLD_WIDTH, WORLD_HEIGHT); // also clamps scroll after a resize
    cam.scrollY = WORLD_HEIGHT - world.h / world.zoom; // bottom-anchored: crop sky, keep ground
    cam.setBackgroundColor(COLORS.sky);
  }

  /** Drag (touch or mouse) or scroll the wheel to pan sideways when the world is wider than the view. */
  private setupPanning() {
    const cam = this.cameras.main;
    let lastX: number | null = null;
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      const { world } = getScreen(this);
      // Only drags that start inside the world view (not on the UI below it).
      lastX = p.y >= world.y && p.y < world.y + world.h ? p.x : null;
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!p.isDown || lastX === null) return;
      cam.scrollX -= (p.x - lastX) / cam.zoom;
      lastX = p.x;
    });
    this.input.on('pointerup', () => (lastX = null));
    this.input.on('wheel', (_p: Phaser.Input.Pointer, _over: unknown, dx: number, dy: number) => {
      cam.scrollX += (dx || dy) * 0.5;
    });
  }

  /** Create/update/destroy one view per entity id in the state. */
  private syncViews() {
    const { state } = this.ctx;
    sync(state.nodes, this.nodeViews, () => new NodeView(this), (v, n) => v.update(n));
    sync(state.workers, this.workerViews, (w) => new WorkerView(this, w.id), (v, w) => v.update(state, w));
  }
}

function sync<T extends { id: number }, V extends { destroy(): void }>(
  items: T[],
  views: Map<number, V>,
  create: (item: T) => V,
  update: (view: V, item: T) => void,
) {
  const alive = new Set<number>();
  for (const item of items) {
    alive.add(item.id);
    let view = views.get(item.id);
    if (!view) views.set(item.id, (view = create(item)));
    update(view, item);
  }
  for (const [id, view] of views) {
    if (!alive.has(id)) {
      view.destroy();
      views.delete(id);
    }
  }
}
