import Phaser from 'phaser';
import { ScreenLayout } from '../config/screens';
import { NODE_TYPES } from '../config/nodes';
import { RESOURCES, RESOURCE_BY_ID } from '../config/resources';
import { UPGRADES, UpgradeDef } from '../config/upgrades';
import { canAfford } from '../core/GameState';
import { buyUpgrade, canBuy, getCost, getLevel, hasRoom, isMaxed, isVisible } from '../core/systems/upgradeSystem';
import { GameState } from '../core/types';
import { GameContext, getContext } from '../GameContext';
import { createText } from '../render/text';
import { COLORS } from '../render/visuals';
import { getScreen } from '../screen';

const PAD = 4;

/**
 * Overlay: resource bar on top + upgrade panel (toggle overlay in landscape, docked in portrait).
 * Rebuilt from scratch when the screen layout changes. Pointer events cover mouse and touch.
 */
export class UIScene extends Phaser.Scene {
  private ctx!: GameContext;
  private screen!: ScreenLayout;
  private resourceLabels: { id: string; icon: Phaser.GameObjects.Rectangle; text: Phaser.GameObjects.Text }[] = [];
  private workerLabel!: Phaser.GameObjects.Text;
  private panel!: Phaser.GameObjects.Container;
  private panelBg!: Phaser.GameObjects.Rectangle;
  private rows: UpgradeRow[] = [];
  private rowsKey = '';
  /** Landscape toggle state; survives relayouts (instance fields persist across scene restarts). */
  private panelOpen = false;

  constructor() {
    super('UI');
  }

  create() {
    this.ctx = getContext(this);
    this.screen = getScreen(this);
    this.rows = [];
    this.rowsKey = '';
    const { width, topBarHeight } = this.screen;
    const { docked } = this.screen.panel;

    this.add.rectangle(0, 0, width, topBarHeight, COLORS.uiPanel).setOrigin(0, 0);
    if (!docked) makeButton(this, 2, 2, 62, topBarHeight - 4, 'Upgrades', () => this.togglePanel());

    this.resourceLabels = RESOURCES.map((r) => ({
      id: r.id,
      icon: this.add.rectangle(0, topBarHeight / 2, 8, 8, r.color),
      text: createText(this, 0, 4, ''),
    }));
    this.workerLabel = createText(this, width - PAD, 4, '').setOrigin(1, 0);

    const { panel } = this.screen;
    this.panelBg = this.add.rectangle(0, 0, panel.w, 10, COLORS.uiPanel, 0.94).setOrigin(0, 0).setStrokeStyle(1, COLORS.uiPanelBorder);
    this.panel = this.add.container(panel.x, panel.y, [this.panelBg]).setVisible(docked || this.panelOpen);

    if (!docked) this.input.keyboard?.on('keydown-U', () => this.togglePanel());

    // Orientation switched: rebuild the whole overlay for the new layout.
    const onScreen = () => this.scene.restart();
    this.registry.events.on('changedata-screen', onScreen);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.registry.events.off('changedata-screen', onScreen);
      this.input.keyboard?.off('keydown-U');
    });
  }

  update() {
    const { state } = this.ctx;
    this.updateResourceBar(state);
    if (this.panel.visible) this.updatePanel(state);
  }

  private togglePanel() {
    this.panelOpen = !this.panelOpen;
    this.panel.setVisible(this.panelOpen);
  }

  private updateResourceBar(state: GameState) {
    const mid = this.screen.topBarHeight / 2;
    let x = this.screen.panel.docked ? PAD : 74;
    for (const label of this.resourceLabels) {
      const amount = Math.floor(state.resources[label.id] ?? 0);
      // Show a resource once the player has any, or owns a node that produces it.
      const shown = amount > 0 || state.nodes.some((n) => NODE_TYPES[n.type].resource === label.id);
      label.icon.setVisible(shown);
      label.text.setVisible(shown);
      if (!shown) continue;
      label.icon.setPosition(x + 4, mid);
      label.text.setPosition(x + 11, 4).setText(`${RESOURCE_BY_ID[label.id].name} ${amount}`);
      x += label.text.width + 24;
    }
    this.workerLabel.setText(`Workers ${state.workers.length}`);
  }

  private updatePanel(state: GameState) {
    const visible = UPGRADES.filter((u) => isVisible(state, u));
    const key = visible.map((u) => u.id).join(',');
    if (key !== this.rowsKey) {
      // Set of unlocked upgrades changed: rebuild rows.
      const { rowH } = this.screen.panel;
      this.rows.forEach((r) => r.destroy());
      this.rows = visible.map(
        (def, i) => new UpgradeRow(this, this.panel, this.screen, def, PAD + i * rowH, () => this.panel.visible && this.buy(def.id)),
      );
      this.panelBg.setSize(this.screen.panel.w, PAD * 2 + visible.length * rowH);
      this.rowsKey = key;
    }
    this.rows.forEach((r) => r.update(state));
  }

  private buy(id: string) {
    if (buyUpgrade(this.ctx.state, id)) this.ctx.save();
  }
}

class UpgradeRow {
  private title: Phaser.GameObjects.Text;
  private cost: Phaser.GameObjects.Text;
  private button: ReturnType<typeof makeButton>;

  constructor(scene: Phaser.Scene, panel: Phaser.GameObjects.Container, screen: ScreenLayout, private def: UpgradeDef, y: number, onBuy: () => void) {
    const { w: bw, h: bh } = screen.button;
    const top = y + Math.floor((screen.panel.rowH - bh) / 2);
    const textTop = y + Math.floor((screen.panel.rowH - 26) / 2); // two text lines, ~26px tall
    this.title = createText(scene, PAD + 2, textTop, '');
    this.cost = createText(scene, PAD + 2, textTop + 13, '');
    this.button = makeButton(scene, screen.panel.w - PAD - bw, top, bw, bh, 'BUY', onBuy);
    panel.add([this.title, this.cost, this.button.bg, this.button.label]);
  }

  update(state: GameState) {
    const level = getLevel(state, this.def.id);
    const maxed = isMaxed(state, this.def);
    this.title.setText(`${this.def.name} ${this.def.maxLevel > 1 ? `Lv${level}` : ''}`);

    if (maxed) {
      this.cost.setText(this.def.desc).setColor('#9aa0aa');
    } else if (!hasRoom(state, this.def)) {
      this.cost.setText('No free space').setColor('#9aa0aa');
    } else {
      const cost = getCost(state, this.def);
      const text = Object.entries(cost).map(([r, n]) => `${n} ${RESOURCE_BY_ID[r].name}`).join('  ');
      this.cost.setText(`${text} · ${this.def.desc}`).setColor(canAfford(state, cost) ? '#d8e6a0' : '#e07a6a');
    }

    this.button.setEnabled(canBuy(state, this.def));
    this.button.label.setText(maxed ? 'MAX' : 'BUY');
  }

  destroy() {
    this.title.destroy();
    this.cost.destroy();
    this.button.bg.destroy();
    this.button.label.destroy();
  }
}

/** Rect + label button. Coordinates are top-left (relative to a container if added to one). */
function makeButton(scene: Phaser.Scene, x: number, y: number, w: number, h: number, text: string, onPress: () => void) {
  let enabled = true;
  const bg = scene.add.rectangle(x, y, w, h, COLORS.uiButton).setOrigin(0, 0).setInteractive({ useHandCursor: true });
  const label = createText(scene, x + w / 2, y + h / 2, text).setOrigin(0.5, 0.5);
  bg.on('pointerover', () => enabled && bg.setFillStyle(COLORS.uiButtonHover));
  bg.on('pointerout', () => enabled && bg.setFillStyle(COLORS.uiButton));
  bg.on('pointerdown', () => enabled && onPress());
  return {
    bg,
    label,
    setEnabled(value: boolean) {
      if (value === enabled) return;
      enabled = value;
      bg.setFillStyle(value ? COLORS.uiButton : COLORS.uiButtonDisabled);
      label.setAlpha(value ? 1 : 0.5);
    },
  };
}
