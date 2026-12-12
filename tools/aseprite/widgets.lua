-- Reusable UI drawing recipes (panels, buttons, bars, bubbles, icons) on top of lib.lua canvases.
-- Every function takes palette names, so new variants are one call: e.g.
--   W.button(c, 0, 0, 16, 16, W.STYLES.green)        -- raised button
--   W.button(c, 0, 0, 16, 16, W.STYLES.wood, true)   -- pressed button
local W = {}

-- Button / bar color ramps: hi = top-left highlight, base = face, lo = lip / shade.
W.STYLES = {
  green    = { hi = 'green_lt', base = 'green',  lo = 'green_dk' },
  wood     = { hi = 'oak',      base = 'wood',   lo = 'wood_dk' },
  woodLit  = { hi = 'honey',    base = 'oak',    lo = 'wood' },
  disabled = { hi = 'gray_lt',  base = 'gray',   lo = 'gray_dk' },
  yellow   = { hi = 'cream',    base = 'gold',   lo = 'orange' },
  orange   = { hi = 'gold',     base = 'orange', lo = 'rust' },
  red      = { hi = 'skin_dk',  base = 'red',    lo = 'rust' },
  lime     = { hi = 'cream',    base = 'green_lt', lo = 'green' },
}

--- Raised (or pressed) button. Raised: 1px highlight on top/left, 2px lip at the bottom.
--- Pressed: the face drops 2px, the lip becomes an inner shadow on top.
--- 9-slice margins that fit both: l3 r3 t4 b4.
function W.button(c, x, y, w, h, s, pressed)
  if pressed then
    y, h = y + 2, h - 2
    c:rect(x + 1, y + 1, w - 2, h - 2, s.base)
    c:hline(x + 1, y + 1, w - 2, s.lo)
    c:hline(x + 1, y + h - 2, w - 2, s.lo)
  else
    c:rect(x + 1, y + 1, w - 2, h - 2, s.base)
    c:hline(x + 1, y + 1, w - 2, s.hi)
    c:vline(x + 1, y + 1, h - 4, s.hi)
    c:vline(x + w - 2, y + 2, h - 4, s.lo)
    c:hline(x + 1, y + h - 3, w - 2, s.lo)
    c:hline(x + 1, y + h - 2, w - 2, s.lo)
  end
  c:frame(x, y, w, h, 'ink', true)
end

--- Dark wooden board with a nailed, bevelled rim on top (bottom sheet). Margins l6 r6 t7 b2.
function W.woodSheet(c, w, h)
  c:rect(0, 0, w, h, 'wood_dk')
  local rim = { 'ink', 'honey', 'oak', 'oak', 'wood', 'wood_md', 'ink' }
  for i, col in ipairs(rim) do c:hline(0, i - 1, w, col) end
  c:vline(0, 0, h, 'ink'); c:vline(w - 1, 0, h, 'ink')
  c:vline(1, 7, h - 8, 'wood_md'); c:vline(w - 2, 7, h - 8, 'wood_md')
  c:hline(1, h - 2, w - 2, 'wood_md'); c:hline(0, h - 1, w, 'ink')
  c:px(0, 0, '.'); c:px(w - 1, 0, '.')
  c:px(3, 3, 'steel'); c:px(w - 4, 3, 'steel')  -- nails
  c:px(3, 4, 'wood_md'); c:px(w - 4, 4, 'wood_md')
end

--- Paper card in a bevelled wooden frame (popups). Margins 6 on every side.
function W.paperCard(c, w, h)
  c:rect(0, 0, w, h, 'paper')
  local ring = { { 'honey', 'wood' }, { 'oak', 'oak' }, { 'wood_md', 'wood_md' }, { 'ink', 'ink' } }
  for i, cols in ipairs(ring) do
    local o = i  -- ring i sits i px inside the outer ink line
    c:hline(o, o, w - 2 * o, cols[1]); c:vline(o, o, h - 2 * o, cols[1])
    c:hline(o, h - 1 - o, w - 2 * o, cols[2]); c:vline(w - 1 - o, o, h - 2 * o, cols[2])
  end
  c:hline(5, 5, w - 10, 'paper_dk')  -- paper's top edge in the frame's shadow
  c:frame(0, 0, w, h, 'ink', true)
  c:px(1, 1, 'ink'); c:px(w - 2, 1, 'ink'); c:px(1, h - 2, 'ink'); c:px(w - 2, h - 2, 'ink')
end

--- Horizontal bar strip: rows from top to bottom (top resource bar, bottom nav).
function W.strip(c, w, rows)
  for i, col in ipairs(rows) do c:hline(0, i - 1, w, col) end
end

--- Progress bar frame: ink border with cut corners around a dark trough. Margins 1.
function W.barFrame(c, w, h)
  c:rect(1, 1, w - 2, h - 2, 'ui_dark')
  c:frame(0, 0, w, h, 'ink', true)
end

--- Progress bar fill: 3 rows hi / base / lo. Margins 1.
function W.barFill(c, w, s)
  c:hline(0, 0, w, s.hi); c:hline(0, 1, w, s.base); c:hline(0, 2, w, s.lo)
end

--- Paper speech bubble with a tail at the bottom center; holds a 16x16 icon at (3, 2).
function W.bubble(c, w, bodyH)
  c:rect(1, 1, w - 2, bodyH - 2, 'paper')
  c:hline(1, bodyH - 2, w - 2, 'paper_dk')
  c:frame(0, 0, w, bodyH, 'ink', true)
  c:px(1, 1, 'ink'); c:px(w - 2, 1, 'ink'); c:px(1, bodyH - 2, 'ink'); c:px(w - 2, bodyH - 2, 'ink')
  local m = math.floor(w / 2)
  c:rect(m - 2, bodyH - 2, 4, 2, 'paper_dk')   -- open the body into the tail
  c:px(m - 3, bodyH - 1, 'ink'); c:px(m + 2, bodyH - 1, 'ink')
  c:px(m - 3, bodyH, 'ink'); c:rect(m - 2, bodyH, 4, 1, 'paper_dk'); c:px(m + 2, bodyH, 'ink')
  c:px(m - 2, bodyH + 1, 'ink'); c:rect(m - 1, bodyH + 1, 2, 1, 'paper_dk'); c:px(m + 1, bodyH + 1, 'ink')
  c:rect(m - 1, bodyH + 2, 2, 1, 'ink')
end

-- Icon legend: one character per palette color (used by the ASCII icon art in ui_assets.lua).
W.LEGEND = {
  k = 'ink', p = 'plum', D = 'wood_dk', M = 'wood_md', W = 'wood', L = 'wood_lt',
  o = 'oak', h = 'honey', g = 'green_dk', G = 'green', l = 'green_lt',
  P = 'paper', Q = 'paper_dk', u = 'ui_dark', R = 'red',
  b = 'blue_dk', B = 'blue', c = 'blue_lt',
  s = 'gray_dk', S = 'gray', t = 'gray_lt', e = 'steel',
  r = 'rust', O = 'orange', y = 'gold', w = 'cream',
  ['1'] = 'skin_dk', ['2'] = 'skin', ['3'] = 'skin_lt',
}

--- 16x16 icon from ASCII rows, then the 1px ink outline the lumberjack sprites use.
function W.asciiIcon(c, rows)
  c:ascii(0, 0, rows, W.LEGEND)
  c:outline('ink')
end

return W
