/**
 * Look of every entity: placeholder shapes or sprites from a sheet loaded in BootScene.
 * Swap a shape for a sprite here — views and game logic stay untouched.
 * Side view: all visuals are drawn bottom-centered on the ground line (feet / base).
 */
export type VisualDef =
  | { kind: 'circle'; radius: number; color: number }
  | { kind: 'ellipse'; w: number; h: number; color: number }
  | { kind: 'rect'; w: number; h: number; color: number }
  /** originY: fraction of the frame height where the feet are (1 = bottom row). */
  | { kind: 'sprite'; key: string; frame: string | number; originY?: number };

/** Plain grid spritesheets loaded in BootScene. Files live in public/assets/. */
export const SPRITESHEETS: { key: string; url: string; frameWidth: number; frameHeight: number }[] = [];

/**
 * Aseprite exports (PNG + JSON with tags) loaded in BootScene. Every tag becomes an animation
 * with the same name. Regenerate with `npm run art` (see art/scripts/).
 */
export const ASEPRITE_SHEETS = [
  // 64 worker looks x (idle, walk, carry, chop, mine), tags named w<look>_<action>. Feet on row 29 of 32.
  { key: 'worker', png: 'assets/worker_anim.png', json: 'assets/worker_anim.json' },
];

/** Node visuals per node type, per stage id (see config/nodes.ts). */
export const NODE_VISUALS: Record<string, Record<string, VisualDef>> = {
  tree: {
    stump: { kind: 'rect', w: 8, h: 5, color: 0x7a4a22 },
    sapling: { kind: 'ellipse', w: 6, h: 12, color: 0x8fd96a },
    young: { kind: 'ellipse', w: 14, h: 28, color: 0x4fb544 },
    grown: { kind: 'ellipse', w: 22, h: 44, color: 0x237a2f },
  },
  quarry: {
    rubble: { kind: 'rect', w: 22, h: 8, color: 0x5e5e66 },
    ready: { kind: 'rect', w: 24, h: 18, color: 0x8e9099 },
  },
};

/** Each worker gets one of these looks, picked by worker id. */
export const WORKER_VARIANTS = 64;
export const workerLook = (workerId: number) => (workerId - 1) % WORKER_VARIANTS;
/** Starting frame only; WorkerView immediately plays the right animation for the look. */
export const workerVisual = (): VisualDef => ({ kind: 'sprite', key: 'worker', frame: '0', originY: 30 / 32 });
export type WorkerAction = 'idle' | 'walk' | 'carry' | 'chop' | 'mine';
/** Gather animation per node type. New node types fall back to 'chop'. */
export const GATHER_ANIM: Record<string, WorkerAction> = { tree: 'chop', quarry: 'mine' };
/** Animation key for a look + action (matches the Aseprite tag names). */
export const workerAnim = (look: number, action: WorkerAction) => `w${look}_${action}`;
/** Height of the worker art above the ground (for placing bars / carried items). */
export const WORKER_HEIGHT = 27;
export const CARRY_DOT_RADIUS = 2;

export const COLORS = {
  sky: 0x8ec5e8,
  grass: 0x5a9a3c,
  dirt: 0x6b4a2e,
  building: 0x777b82,
  buildingRoof: 0x5a5d63,
  barBg: 0x1a1a1a,
  barFill: 0xe8d44d,
  gatherFill: 0xffffff,
  uiPanel: 0x1c1f26,
  uiPanelBorder: 0x3a3f4b,
  uiButton: 0x3c7a3c,
  uiButtonHover: 0x4c9a4c,
  uiButtonDisabled: 0x444850,
};

/**
 * Text placeholder. `resolution` keeps it readable when the 640x360 canvas is scaled up;
 * replace with a BitmapText pixel font when art lands (see render/text.ts).
 */
export const TEXT_STYLE = {
  fontFamily: 'monospace',
  fontSize: '10px',
  color: '#f0f0f0',
  resolution: 3,
};
