/**
 * Placeholder look of every entity. To switch to pixel art, add a { kind: 'sprite' } variant
 * here and handle it in shapes.ts — views and game logic stay untouched.
 * All visuals are drawn bottom-centered on their world position (feet / ground point).
 */
export type VisualDef =
  | { kind: 'circle'; radius: number; color: number }
  | { kind: 'rect'; w: number; h: number; color: number };

/** Node visuals per node type, per stage id (see config/nodes.ts). */
export const NODE_VISUALS: Record<string, Record<string, VisualDef>> = {
  tree: {
    stump: { kind: 'rect', w: 10, h: 6, color: 0x7a4a22 },
    sapling: { kind: 'circle', radius: 3, color: 0x8fd96a },
    young: { kind: 'circle', radius: 6, color: 0x4fb544 },
    grown: { kind: 'circle', radius: 10, color: 0x237a2f },
  },
  quarry: {
    rubble: { kind: 'rect', w: 22, h: 8, color: 0x5e5e66 },
    ready: { kind: 'rect', w: 24, h: 18, color: 0x8e9099 },
  },
};

export const WORKER_VISUAL: VisualDef = { kind: 'rect', w: 6, h: 8, color: 0x3d7bd9 };
export const CARRY_DOT_RADIUS = 2;

export const COLORS = {
  background: 0x3b5d38,
  buildingYard: 0x4a5a3a,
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
