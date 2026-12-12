-- The game palette: single source for assets/palette.gpl and every UI asset.
-- "sprite" colors were sampled from the lumberjack sheet (art/source/workers_pixellab.png):
-- its 317 colors are near-duplicates of ~20 clusters; these are the cluster centers picked from
-- Aseprite's color quantization (32 colors) and the most frequent pixels, one ramp per material.
-- "ui" colors extend it with warm woods, greens, paper and an accent, in the same muted, warm key.
-- Order = palette index order (index 0 in sprites is transparent).
return {
  -- sprite: outline + shadow
  { 'ink',      '21101b', 'sprite' }, -- the 1px outline every sprite uses
  { 'plum',     '39221d', 'sprite' }, -- darkest shading
  -- sprite: browns (cap, trousers, bag)
  { 'wood_dk',  '4b261d', 'sprite' },
  { 'wood_md',  '714736', 'sprite' },
  { 'wood',     '8d5738', 'sprite' },
  { 'wood_lt',  'ae8a71', 'sprite' },
  -- sprite: skin
  { 'skin_dk',  'd9966e', 'sprite' },
  { 'skin',     'e3ab92', 'sprite' },
  { 'skin_lt',  'f7cab0', 'sprite' },
  -- sprite: shirt blues
  { 'blue_dk',  '233454', 'sprite' },
  { 'blue',     '3b6a90', 'sprite' },
  { 'blue_lt',  '5886a3', 'sprite' },
  -- sprite: greys (axe head, grey beards)
  { 'gray_dk',  '403b45', 'sprite' },
  { 'gray',     '605d62', 'sprite' },
  { 'gray_lt',  'a59e98', 'sprite' },
  { 'steel',    'bec0c6', 'sprite' },
  -- sprite: ginger / blond beards
  { 'rust',     '8a3510', 'sprite' },
  { 'orange',   'cd6726', 'sprite' },
  { 'gold',     'efc65a', 'sprite' },
  { 'cream',    'f1dbd1', 'sprite' },
  -- ui extension: warm woods, greens, paper, UI dark, accent
  { 'oak',      'a8703c', 'ui' },     -- warm wood face (buttons)
  { 'honey',    'd49a5c', 'ui' },     -- light wood / highlights
  { 'green_dk', '3e6e34', 'ui' },
  { 'green',    '6aa84f', 'ui' },
  { 'green_lt', 'a3c55a', 'ui' },
  { 'paper',    'f3e2bd', 'ui' },     -- UI light (paper panels, bubbles)
  { 'paper_dk', 'e2c58f', 'ui' },
  { 'ui_dark',  '2b1d22', 'ui' },     -- UI dark (bars behind text)
  { 'red',      'c4413a', 'ui' },     -- accent: warnings
  -- hd ui extension (1.5x kit): one more step at each end of the green and paper ramps
  { 'green_xd', '2c4c2e', 'ui' },     -- button lip shade
  { 'paper_lt', 'fcf4dc', 'ui' },     -- paper highlight
}
