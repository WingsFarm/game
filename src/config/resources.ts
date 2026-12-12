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
  { id: 'oakLog', name: 'Oak Log', color: 0x7a4c26, kind: 'log' },
  { id: 'board', name: 'Cut Board', color: 0xe0bd85, kind: 'material' },
  { id: 'beam', name: 'Beam', color: 0x9c6b3a, kind: 'material' },
  { id: 'leg', name: 'Leg', color: 0xc9a06a, kind: 'part' },
  { id: 'seat', name: 'Seat', color: 0xd4884a, kind: 'part' },
  { id: 'backrest', name: 'Backrest', color: 0xb86b3c, kind: 'part' },
  { id: 'chair', name: 'Chair', color: 0xa8552f, kind: 'product' },
  { id: 'stool', name: 'Stool', color: 0x8f6a3a, kind: 'product' },
  { id: 'table', name: 'Table', color: 0x6e4a2a, kind: 'product' },
];

export const RESOURCE_BY_ID: Record<string, ResourceDef> = Object.fromEntries(RESOURCES.map((r) => [r.id, r]));

/** Top bar groups, in display order. */
export const RESOURCE_GROUPS: { kind: ResourceKind; label: string }[] = [
  { kind: 'log', label: 'Logs' },
  { kind: 'material', label: 'Boards' },
  { kind: 'part', label: 'Parts' },
  { kind: 'product', label: 'Goods' },
];
