/**
 * Worker appearance options (looks only). A worker's look stores an index into each list
 * (core/appearance.ts rolls it once, seeded, and it is saved). The art is the chars kit
 * (tools/aseprite/chars_assets.lua): strips drawn with template ramps that src/render/characters.ts
 * swaps for these colors. Every color is from assets/palette.gpl. Ramps are [light, mid, dark].
 */
export type Ramp = [number, number, number];

export const SKIN_TONES: { id: string; ramp: Ramp }[] = [
  { id: 'fair', ramp: [0xf7cab0, 0xe3ab92, 0xd9966e] },
  { id: 'tan', ramp: [0xe3ab92, 0xd9966e, 0xa8703c] },
  { id: 'brown', ramp: [0xd49a5c, 0xa8703c, 0x8d5738] },
  { id: 'dark', ramp: [0x8d5738, 0x714736, 0x4b261d] },
];

export const SHIRTS: { id: string; name: string; ramp: Ramp }[] = [
  { id: 'blue', name: 'blue', ramp: [0x5886a3, 0x3b6a90, 0x233454] },
  { id: 'red', name: 'red', ramp: [0xcd6726, 0xc4413a, 0x8a3510] },
  { id: 'green', name: 'green', ramp: [0xa3c55a, 0x6aa84f, 0x3e6e34] },
  { id: 'mustard', name: 'mustard', ramp: [0xefc65a, 0xd49a5c, 0xa8703c] },
  { id: 'gray', name: 'gray', ramp: [0xbec0c6, 0xa59e98, 0x605d62] },
  { id: 'cream', name: 'cream', ramp: [0xfcf4dc, 0xf3e2bd, 0xe2c58f] },
  { id: 'forest', name: 'forest green', ramp: [0x6aa84f, 0x3e6e34, 0x2c4c2e] },
  { id: 'charcoal', name: 'charcoal', ramp: [0x605d62, 0x403b45, 0x2b1d22] },
];

export const HAIR_STYLES = ['short', 'shaggy', 'ponytail', 'curly', 'beard'] as const;
export type HairStyle = (typeof HAIR_STYLES)[number];

export const HAIR_COLORS: { id: string; name: string; ramp: Ramp }[] = [
  { id: 'brown', name: 'brown', ramp: [0x8d5738, 0x714736, 0x4b261d] },
  { id: 'black', name: 'black', ramp: [0x403b45, 0x2b1d22, 0x21101b] },
  { id: 'ginger', name: 'ginger', ramp: [0xcd6726, 0x8a3510, 0x4b261d] },
  { id: 'blond', name: 'blond', ramp: [0xefc65a, 0xd49a5c, 0xa8703c] },
  { id: 'gray', name: 'gray', ramp: [0xbec0c6, 0xa59e98, 0x605d62] },
  { id: 'chestnut', name: 'dark brown', ramp: [0x714736, 0x4b261d, 0x39221d] },
];

/** 'none' shows the hair; cap and beanie take a hat color, the hard hat is always yellow. */
export const HATS = ['none', 'cap', 'beanie', 'hardhat'] as const;
/** felt: the owner's (and gear felt hats); helmet: the legendary gear hat. */
export type HatId = (typeof HATS)[number] | 'felt' | 'helmet';

export const HAT_COLORS: { id: string; ramp: Ramp }[] = [
  { id: 'red', ramp: [0xcd6726, 0xc4413a, 0x8a3510] },
  { id: 'blue', ramp: [0x5886a3, 0x3b6a90, 0x233454] },
  { id: 'green', ramp: [0xa3c55a, 0x6aa84f, 0x3e6e34] },
  { id: 'mustard', ramp: [0xefc65a, 0xd49a5c, 0xa8703c] },
  { id: 'charcoal', ramp: [0x605d62, 0x403b45, 0x2b1d22] },
];

/** Role -> tool / accessory drawn in the hand (generalists carry a hammer). */
export const ROLE_TOOLS: Record<string, string> = {
  lumberjack: 'axe',
  hauler: 'sack',
  planter: 'sapling',
  giant: 'saw',
};
export const GENERALIST_TOOL = 'hammer';

/** First names for the crew (rolled with the look). */
export const WORKER_NAMES = [
  'Abe', 'Ada', 'Bo', 'Bea', 'Cal', 'Cora', 'Dot', 'Dale', 'Eli', 'Edie', 'Fay', 'Finn', 'Gus', 'Greta', 'Hal', 'Hazel',
  'Ivy', 'Ike', 'Jo', 'Jem', 'Kit', 'Kurt', 'Lou', 'Lena', 'Max', 'Mae', 'Nan', 'Ned', 'Oz', 'Olive', 'Pip', 'Pearl',
  'Quinn', 'Rex', 'Rosa', 'Sam', 'Sid', 'Tess', 'Tom', 'Uma', 'Vic', 'Wren', 'Walt', 'Yara', 'Zed', 'Zoe', 'Moss', 'Birch',
];
