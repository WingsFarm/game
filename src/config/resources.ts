export type ResourceKind = 'log' | 'material' | 'part' | 'product';

export interface ResourceDef {
  id: string;
  name: string;
  /** Placeholder color: dock crates, carried item, shelf crates, top bar icon. */
  color: number;
  /** Groups resources in the top bar and sets the warehouse capacity (BALANCE.storage.base). */
  kind: ResourceKind;
}

/** Order here = order on warehouse shelves. */
export const RESOURCES: ResourceDef[] = [
  { id: 'pineLog', name: 'Pine Log', color: 0xb5814a, kind: 'log' },
  { id: 'birchLog', name: 'Birch Log', color: 0xe8e0d0, kind: 'log' },
  { id: 'oakLog', name: 'Oak Log', color: 0x7a4c26, kind: 'log' },
  { id: 'mapleLog', name: 'Maple Log', color: 0xb8643a, kind: 'log' },
  { id: 'cherryLog', name: 'Cherry Log', color: 0x8a3a32, kind: 'log' },
  { id: 'board', name: 'Cut Board', color: 0xe0bd85, kind: 'material' },
  { id: 'beam', name: 'Beam', color: 0x9c6b3a, kind: 'material' },
  { id: 'slat', name: 'Slat', color: 0xd9b27a, kind: 'material' },
  { id: 'post', name: 'Fence Post', color: 0x8a5a32, kind: 'material' },
  { id: 'dowel', name: 'Dowel', color: 0xe8cf9a, kind: 'material' },
  { id: 'shingle', name: 'Shingle', color: 0x7d5a3c, kind: 'material' },
  { id: 'veneer', name: 'Veneer', color: 0xc48a52, kind: 'material' },
  { id: 'sleeper', name: 'Sleeper', color: 0x5e3d22, kind: 'material' },
  { id: 'cherryPlank', name: 'Cherry Plank', color: 0xb85a48, kind: 'material' },
  { id: 'leg', name: 'Leg', color: 0xc9a06a, kind: 'part' },
  { id: 'seat', name: 'Seat', color: 0xd4884a, kind: 'part' },
  { id: 'backrest', name: 'Backrest', color: 0xb86b3c, kind: 'part' },
  { id: 'tableTop', name: 'Table Top', color: 0xc99560, kind: 'part' },
  { id: 'spindle', name: 'Spindle', color: 0xdcb98a, kind: 'part' },
  { id: 'shelf', name: 'Shelf', color: 0xb98a58, kind: 'part' },
  { id: 'drawer', name: 'Drawer', color: 0xa87646, kind: 'part' },
  { id: 'frame', name: 'Frame', color: 0x7f5532, kind: 'part' },
  { id: 'panel', name: 'Panel', color: 0xc48a52, kind: 'part' },
  { id: 'chair', name: 'Chair', color: 0xa8552f, kind: 'product' },
  { id: 'stool', name: 'Stool', color: 0x8f6a3a, kind: 'product' },
  { id: 'table', name: 'Table', color: 0x6e4a2a, kind: 'product' },
  { id: 'bench', name: 'Bench', color: 0x9a6a3c, kind: 'product' },
  { id: 'rockingChair', name: 'Rocking Chair', color: 0x8c4f2c, kind: 'product' },
  { id: 'bookshelf', name: 'Bookshelf', color: 0x6b4426, kind: 'product' },
  { id: 'fence', name: 'Fence', color: 0x8a5a32, kind: 'product' },
  { id: 'dresser', name: 'Dresser', color: 0x7a4a2a, kind: 'product' },
  { id: 'cabinet', name: 'Cabinet', color: 0x5e3d22, kind: 'product' },
  { id: 'roofKit', name: 'Roof Kit', color: 0x7d5a3c, kind: 'product' },
  { id: 'picnicTable', name: 'Picnic Table', color: 0x6a4428, kind: 'product' },
  { id: 'oakChair', name: 'Oak Chair', color: 0x7a4c26, kind: 'product' },
  { id: 'oakTable', name: 'Oak Table', color: 0x6a4020, kind: 'product' },
  { id: 'cherryDresser', name: 'Cherry Dresser', color: 0x8a3a32, kind: 'product' },
];

export const RESOURCE_BY_ID: Record<string, ResourceDef> = Object.fromEntries(RESOURCES.map((r) => [r.id, r]));

/** Top bar groups, in display order. */
export const RESOURCE_GROUPS: { kind: ResourceKind; label: string }[] = [
  { kind: 'log', label: 'Logs' },
  { kind: 'material', label: 'Boards' },
  { kind: 'part', label: 'Parts' },
  { kind: 'product', label: 'Furniture' },
];
