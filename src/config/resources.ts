export interface ResourceDef {
  id: string;
  name: string;
  /** Placeholder color: counter icon + the dot a worker carries. */
  color: number;
}

/** Order here = order in the resource bar. */
export const RESOURCES: ResourceDef[] = [
  { id: 'wood', name: 'Wood', color: 0xc8843c },
  { id: 'stone', name: 'Stone', color: 0xb8bcc4 },
];

export const RESOURCE_BY_ID: Record<string, ResourceDef> = Object.fromEntries(RESOURCES.map((r) => [r.id, r]));
