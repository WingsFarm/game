-- Builds the "Timber" pixel font from font_glyphs.lua:
--   public/assets/ui/font.png + font.fnt (BMFont XML, loaded with this.load.bitmapFont)
--   art/ui/font_specimen.png (review sheet, 4x)
-- Glyphs are pure white so a tint gives the exact text color; the game adds a 1px drop shadow.
-- aseprite -b --script tools/aseprite/build_font.lua
local lib = dofile('tools/aseprite/lib.lua')
local glyphs = dofile('tools/aseprite/font_glyphs.lua')
local outDir = app.params.out or 'public/assets/ui'
-- 18px cell (= 12 layout px at 1.5x): 4px above the 11px caps so the cell's middle is the caps'
-- middle, 3px descenders below the baseline.
local CELL_H, TOP = 18, 4
local BASE = TOP + 11     -- baseline row
local TEX_W = 256

local list = {}
for ch, rows in pairs(glyphs) do
  local w = 0
  for _, r in ipairs(rows) do w = math.max(w, #r) end
  assert(TOP + #rows <= CELL_H, 'glyph ' .. ch .. ' is taller than the cell')
  list[#list + 1] = { ch = ch, code = utf8.codepoint(ch), rows = rows, w = w }
end
table.sort(list, function(a, b) return a.code < b.code end)

-- Shelf-pack in rows of CELL_H (+1px padding).
local x, y = 1, 1
for _, gl in ipairs(list) do
  if x + gl.w + 1 > TEX_W then x = 1; y = y + CELL_H + 1 end
  gl.x, gl.y = x, y
  x = x + gl.w + 1
end
local texH = y + CELL_H + 1
local p2 = 1
while p2 < texH do p2 = p2 * 2 end

local WHITE = app.pixelColor.rgba(255, 255, 255, 255)
local img = Image(TEX_W, p2, ColorMode.RGB)
img:clear(app.pixelColor.rgba(0, 0, 0, 0))
local function drawGlyph(target, gl, ox, oy, color)
  for r, row in ipairs(gl.rows) do
    for i = 1, #row do
      if row:sub(i, i) == '#' then target:drawPixel(ox + i - 1, oy + TOP + r - 1, color) end
    end
  end
end
for _, gl in ipairs(list) do drawGlyph(img, gl, gl.x, gl.y, WHITE) end
img:saveAs(outDir .. '/font.png')

local f = assert(io.open(outDir .. '/font.fnt', 'w'))
f:write('<?xml version="1.0"?>\n<font>\n')
f:write(string.format('  <info face="Timber" size="%d" bold="0" italic="0" charset="" unicode="1" stretchH="100" smooth="0" aa="0" padding="0,0,0,0" spacing="1,1"/>\n', CELL_H))
f:write(string.format('  <common lineHeight="%d" base="%d" scaleW="%d" scaleH="%d" pages="1" packed="0"/>\n', CELL_H, BASE, TEX_W, p2))
f:write('  <pages>\n    <page id="0" file="font.png"/>\n  </pages>\n')
f:write(string.format('  <chars count="%d">\n', #list))
for _, gl in ipairs(list) do
  f:write(string.format('    <char id="%d" x="%d" y="%d" width="%d" height="%d" xoffset="0" yoffset="0" xadvance="%d" page="0" chnl="15"/>\n',
    gl.code, gl.x, gl.y, gl.w, CELL_H, gl.w + 1))
end
f:write('  </chars>\n</font>\n')
f:close()

-- Specimen: light text with shadow on the wood panel color, dark text on paper.
local byChar = {}
for _, gl in ipairs(list) do byChar[gl.ch] = gl end
local function hex(name)
  for _, e in ipairs(lib.palette) do
    if e[1] == name then local h = e[2]; return app.pixelColor.rgba(tonumber(h:sub(1, 2), 16), tonumber(h:sub(3, 4), 16), tonumber(h:sub(5, 6), 16), 255) end
  end
end
local lines = {
  { 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'wood_dk' },
  { 'abcdefghijklmnopqrstuvwxyz', 'wood_dk' },
  { '0123456789 !?.,:;+-=/%()[]#&\'"', 'wood_dk' },
  { 'Hire Worker Lv5  158c \u{B7} +1 worker', 'wood_dk' },
  { 'Storage full: Leg  \u{B7}  Waiting for Seat', 'wood_dk' },
  { 'Legs \u{25BE}   Chair \u{25BE}   Backrest 6/16', 'wood_dk' },
  { 'While you were away: +120 coins', 'paper' },
}
local function measure(s)
  local w = 0
  for _, c in utf8.codes(s) do local gl = byChar[utf8.char(c)]; w = w + (gl and gl.w + 1 or 3) end
  return w
end
local SW = 0
for _, l in ipairs(lines) do SW = math.max(SW, measure(l[1])) end
SW = SW + 8
local spec = Image(SW, #lines * (CELL_H + 2) + 4, ColorMode.RGB)
for i, l in ipairs(lines) do
  local ly = 2 + (i - 1) * (CELL_H + 2)
  local onPaper = l[2] == 'paper'
  for yy = ly - 1, ly + CELL_H do for xx = 0, SW - 1 do spec:drawPixel(xx, yy, hex(l[2])) end end
  local cx = 4
  for _, c in utf8.codes(l[1]) do
    local gl = byChar[utf8.char(c)]
    if gl then
      if not onPaper then drawGlyph(spec, gl, cx, ly + 1, hex('ink')) end
      drawGlyph(spec, gl, cx, ly, onPaper and hex('ink') or hex('paper'))
      cx = cx + gl.w + 1
    else
      cx = cx + 3
    end
  end
end
local S = 3
local big = Image(spec.width * S, spec.height * S, ColorMode.RGB)
for py = 0, spec.height - 1 do for px = 0, spec.width - 1 do
  local v = spec:getPixel(px, py)
  for dy = 0, S - 1 do for dx = 0, S - 1 do big:drawPixel(px * S + dx, py * S + dy, v) end end
end end
big:saveAs(app.params.specimen or 'art/ui/font_specimen.png')
print(string.format('Font: %d glyphs, %dx%d texture, specimen %dx%d', #list, TEX_W, p2, big.width, big.height))
