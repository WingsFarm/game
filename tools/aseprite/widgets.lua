-- Reusable UI drawing recipes (panels, buttons, bars, bubbles, icons) on top of lib.lua canvases.
-- The UI kit is drawn at render density: 1.5 art px per layout px (RES in src/config/screens.ts),
-- so a 24px button here is a 16px button in the game's layout, with 1.5x the detail.
-- Every function takes palette names, so new variants are one call: e.g.
--   W.button(c, 0, 0, 24, 24, W.STYLES.green)        -- raised button
--   W.button(c, 0, 0, 24, 24, W.STYLES.wood, true)   -- pressed button
local W = {}

-- Color ramps: hi = top-left bevel, base = face, lo = lip / shade, sh = darkest lip row.
W.STYLES = {
  green    = { hi = 'green_lt', base = 'green',    lo = 'green_dk', sh = 'green_xd' },
  wood     = { hi = 'honey',    base = 'oak',      lo = 'wood',     sh = 'wood_md' },
  woodLit  = { hi = 'paper_dk', base = 'honey',    lo = 'oak',      sh = 'wood' },
  disabled = { hi = 'gray_lt',  base = 'gray',     lo = 'gray_dk',  sh = 'ui_dark' },
  yellow   = { hi = 'cream',    base = 'gold',     lo = 'orange',   sh = 'rust' },
  orange   = { hi = 'gold',     base = 'orange',   lo = 'rust',     sh = 'plum' },
  red      = { hi = 'skin_dk',  base = 'red',      lo = 'rust',     sh = 'plum' },
  lime     = { hi = 'paper_lt', base = 'green_lt', lo = 'green',    sh = 'green_dk' },
}

-- Button 9-slice margins (shared by every button frame, so setFrame can swap them): l r t b.
W.BTN = { 4, 4, 6, 6 }
-- Pressed frames drop the face by this many art px.
W.PRESS = 3

--- Rounded button. Raised: bevel on top/left, shade on the right, 3-row lip at the bottom.
--- Pressed: the face drops W.PRESS px and the lip becomes an inner shadow at the top.
function W.button(c, x, y, w, h, s, pressed)
  if pressed then
    y, h = y + W.PRESS, h - W.PRESS
    c:round(x, y, w, h, 2, s.base)
    c:hline(x + 2, y + 1, w - 4, s.lo)
    c:hline(x + 1, y + 2, w - 2, s.lo)
    c:px(x + 1, y + 2, s.base); c:px(x + w - 2, y + 2, s.base)
    c:hline(x + 2, y + h - 2, w - 4, s.lo)
  else
    c:round(x, y, w, h, 2, s.base)
    c:hline(x + 2, y + 1, w - 4, s.hi)              -- 2px top bevel
    c:hline(x + 1, y + 2, w - 3, s.hi)
    c:vline(x + 1, y + 3, h - 8, s.hi)
    c:vline(x + w - 2, y + 2, h - 6, s.lo)
    c:hline(x + 1, y + h - 4, w - 2, s.lo)
    c:hline(x + 1, y + h - 3, w - 2, s.lo)
    c:hline(x + 2, y + h - 2, w - 4, s.sh)
  end
  -- ink border around the face only (the dropped area above a pressed face stays empty)
  c:edge('ink')
end

--- Bottom sheet: dark plank board under a nailed, bevelled oak rim. Margins l8 r8 t12 b4.
function W.woodSheet(c, w, h)
  c:round(0, 0, w, h, 2, 'wood_dk')
  local rim = { 'ink', 'honey', 'honey', 'oak', 'oak', 'oak', 'wood', 'wood', 'wood_md', 'ink', 'plum' }
  for i, col in ipairs(rim) do local row = i - 1; c:shade(col, function(_, y) return y == row end) end
  c:shade('wood_md', function(x, y) return x == 1 and y >= 10 end)
  c:shade('plum', function(x, y) return x == w - 2 and y >= 10 end)
  c:shade('wood_md', function(_, y) return y == h - 2 end)
  -- rim plank joints (corners only; the stretched middle stays clean)
  c:vline(7, 1, 8, 'wood_md'); c:vline(w - 8, 1, 8, 'wood_md')
  c:vline(6, 1, 1, 'paper_dk'); c:vline(w - 9, 1, 1, 'paper_dk')
  -- nails
  for _, nx in ipairs({ 3, w - 5 }) do
    c:px(nx, 4, 'steel'); c:px(nx + 1, 4, 'gray_lt'); c:px(nx, 5, 'gray_lt'); c:px(nx + 1, 5, 'gray')
    c:px(nx, 6, 'wood_md'); c:px(nx + 1, 6, 'wood_md')
  end
  c:edge('ink')
end

--- Paper card in a bevelled oak frame with brass corner studs (popups). Margins 10.
function W.paperCard(c, w, h)
  c:round(0, 0, w, h, 3, 'paper')
  local ring = { { 'honey', 'wood' }, { 'oak', 'oak' }, { 'oak', 'wood' }, { 'wood_md', 'wood_md' }, { 'ink', 'ink' } }
  for i, cols in ipairs(ring) do
    local o = i
    c:hline(o + 1, o, w - 2 * o - 2, cols[1]); c:vline(o, o + 1, h - 2 * o - 2, cols[1])
    c:hline(o + 1, h - 1 - o, w - 2 * o - 2, cols[2]); c:vline(w - 1 - o, o + 1, h - 2 * o - 2, cols[2])
    c:px(o, o, cols[1]); c:px(w - 1 - o, o, cols[1]); c:px(o, h - 1 - o, cols[2]); c:px(w - 1 - o, h - 1 - o, cols[2])
  end
  c:hline(6, 6, w - 12, 'paper_dk')                 -- paper's top edge in the frame's shadow
  c:vline(6, 7, h - 13, 'paper_dk')
  c:hline(7, 7, w - 14, 'paper_lt')
  for _, s in ipairs({ { 2, 2 }, { w - 4, 2 }, { 2, h - 4 }, { w - 4, h - 4 } }) do
    c:px(s[1], s[2], 'cream'); c:px(s[1] + 1, s[2], 'gold'); c:px(s[1], s[2] + 1, 'gold'); c:px(s[1] + 1, s[2] + 1, 'orange')
  end
  c:edge('ink')
end

--- Horizontal bar strip: rows from top to bottom (top resource bar, bottom nav).
function W.strip(c, w, rows)
  for i, col in ipairs(rows) do c:hline(0, i - 1, w, col) end
end

--- Progress bar frame: rounded ink border around a dark trough with a shadow row. Margins 2.
function W.barFrame(c, w, h)
  c:round(0, 0, w, h, 1, 'ui_dark')
  c:hline(1, 1, w - 2, 'plum')
  c:edge('ink')
end

--- Progress bar fill, 6 rows: shine, light, base x2, shade x2. Margins l1 r1 t2 b2.
function W.barFill(c, w, s)
  local rows = { s.hi, s.hi, s.base, s.base, s.lo, s.lo }
  for i, col in ipairs(rows) do c:hline(0, i - 1, w, col) end
  c:px(1, 0, 'paper_lt')
end

--- Paper speech bubble (body bodyH tall) with a tail at the bottom center; 24px icon at (5, 3).
function W.bubble(c, w, bodyH)
  c:round(0, 0, w, bodyH, 3, 'paper')
  c:hline(2, bodyH - 2, w - 4, 'paper_dk')
  c:hline(3, 1, w - 6, 'paper_lt')
  local m = math.floor(w / 2)
  for i = 0, 3 do c:rect(m - 4 + i, bodyH + i, 8 - 2 * i, 1, 'paper_dk') end
  c:rect(m - 4, bodyH - 2, 8, 2, 'paper_dk')
  c:edge('ink')
end

-- Icon legend: one character per palette color (ASCII icon art in ui_assets.lua).
W.LEGEND = {
  k = 'ink', p = 'plum', D = 'wood_dk', M = 'wood_md', W = 'wood', L = 'wood_lt',
  o = 'oak', h = 'honey', g = 'green_dk', G = 'green', l = 'green_lt', x = 'green_xd',
  P = 'paper', Q = 'paper_dk', q = 'paper_lt', u = 'ui_dark', R = 'red',
  b = 'blue_dk', B = 'blue', c = 'blue_lt',
  s = 'gray_dk', S = 'gray', t = 'gray_lt', e = 'steel',
  r = 'rust', O = 'orange', y = 'gold', w = 'cream',
  ['1'] = 'skin_dk', ['2'] = 'skin', ['3'] = 'skin_lt',
}

--- Icon from ASCII rows, then the 1px ink outline the lumberjack sprites use.
function W.asciiIcon(c, rows)
  c:ascii(0, 0, rows, W.LEGEND)
  c:outline('ink')
end

--- Turned (lathe) part: rows = { {y, halfWidth}, ... } around column cx (between pixels cx-1 | cx).
--- Shaded left-to-right with ramp (light -> dark).
function W.lathe(c, cx, rows, ramp)
  for _, r in ipairs(rows) do
    local y, hw = r[1], r[2]
    for i = 0, 2 * hw - 1 do
      local t = (i + 0.5) / (2 * hw)
      c:px(cx - hw + i, y, ramp[math.min(#ramp, math.floor(t * #ramp) + 1)])
    end
  end
end

return W
