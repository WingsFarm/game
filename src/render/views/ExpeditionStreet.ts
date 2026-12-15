import Phaser from 'phaser';
import { BALANCE } from '../../config/balance';
import { STORAGE_ID } from '../../config/buildings';
import { expeditionBadge } from '../../core/expeditions';
import { mapDoorX } from '../../core/street';
import { ExpeditionRun, GameState } from '../../core/types';
import { anchor } from '../anchors';
import { CHAR_ORIGIN_Y, charAnimKey, charTexture, lookSpec, useChars } from '../characters';
import { backpack } from '../regionArt';
import { makeAlertDot } from '../ui/alertDot';
import { onTap } from '../ui/input';

/** Where a crew disappears: past the left edge of the Base street. */
const EDGE_X = -14;
/** Layout px between two workers of a crew walking in file. */
const FILE_DX = 13;

/**
 * Expeditions on the Base street: a crew just sent walks from where it was off the left edge, and
 * walks back in just before its trip ends. Both follow the trip's own clock (no events), so they play
 * whenever the street is open at that time. A backpack with a "!" waits by the road while a trip's
 * loot hasn't been opened; tapping it opens the Map.
 */
export class ExpeditionStreet {
  private crews = new Map<number, Phaser.GameObjects.Sprite[]>();
  private bag: Phaser.GameObjects.Image;
  private dot: Phaser.GameObjects.Container;
  private zone: Phaser.GameObjects.Zone;

  constructor(private scene: Phaser.Scene, private roadY: number, private scale: number, onOpen: () => void) {
    const x = 18;
    this.bag = scene.add.image(x, roadY + 3, backpack(scene)).setOrigin(0.5, 0.9).setScale(scale).setDepth(5.5).setVisible(false);
    this.dot = makeAlertDot(scene, x + 11, roadY - 22, 9);
    this.zone = onTap(scene.add.zone(x, roadY - 8, 44, 44).setDepth(12), onOpen);
    anchor('map:expedition', this.zone);
  }

  update(state: GameState) {
    const back = expeditionBadge(state);
    this.bag.setVisible(back);
    this.dot.setVisible(back);
    if (this.zone.input) this.zone.input.enabled = back;

    const alive = new Set<number>();
    for (const run of state.expeditions?.runs ?? []) if (this.walk(state, run)) alive.add(run.id);
    for (const [id, sprites] of this.crews) {
      if (alive.has(id)) continue;
      sprites.forEach((s) => s.destroy());
      this.crews.delete(id);
    }
  }

  /** Draw a crew that is on the street right now; false when it's out of sight. */
  private walk(state: GameState, run: ExpeditionRun): boolean {
    if (run.loot || !useChars(this.scene)) return false;
    const speed = BALANCE.expeditions.streetSpeed;
    const door = mapDoorX(state, STORAGE_ID);
    // x of crew member i, or null while off screen.
    const spot = (i: number): { x: number; out: boolean } | null => {
      const gone = (run.duration - run.left) * speed - i * FILE_DX;
      const from = Phaser.Math.Clamp(run.crew[i].x || door, 0, 360);
      if (from - gone > EDGE_X) return { x: Math.min(from, from - gone), out: true };
      const left = run.left * speed + i * FILE_DX;
      return door - left > EDGE_X ? { x: door - left, out: false } : null;
    };
    if (!run.crew.some((_, i) => spot(i))) return false;
    let sprites = this.crews.get(run.id);
    if (!sprites) {
      sprites = run.crew.map((w, i) => {
        const key = w.look ? charTexture(this.scene, lookSpec(w.look, w.role, w.gear)) : '';
        const s = this.scene.add.sprite(0, this.roadY, key || '__DEFAULT', 0).setOrigin(0.5, CHAR_ORIGIN_Y).setScale(this.scale).setDepth(5.2);
        return key ? s.play({ key: charAnimKey(key, 'walk'), startFrame: (i * 2) % 6 }) : s;
      });
      this.crews.set(run.id, sprites);
    }
    sprites.forEach((s, i) => {
      const p = spot(i);
      s.setVisible(!!p);
      if (p) s.setPosition(p.x, this.roadY).setFlipX(p.out);
    });
    return true;
  }
}
