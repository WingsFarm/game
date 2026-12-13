-- Contact sheet for review: every UI asset at native size (plus 9-slice assets stretched, to show the
-- slicing works), labelled, grouped, scaled up. Reads the .aseprite files, so hand edits show up.
-- aseprite -b --script-param manifest=art/ui/manifest.json --script-param out=art/ui/contact_sheet.png
--          --script-param scale=4 --script tools/aseprite/contact_sheet.lua
local lib = dofile('tools/aseprite/lib.lua')
local dir = app.params.dir or 'art/ui'
local scale = tonumber(app.params.scale or '4')

-- manifest.json is ours (one object per line) -> parse names and groups with patterns.
local entries = {}
for line in io.lines(app.params.manifest or (dir .. '/manifest.json')) do
  local name, group = line:match('"name": "([^"]+)", "group": "([^"]+)"')
  if name then entries[#entries + 1] = { name = name, group = group } end
end

local function hexColor(name)
  for _, e in ipairs(lib.palette) do
    if e[1] == name then
      local h = e[2]
      return app.pixelColor.rgba(tonumber(h:sub(1, 2), 16), tonumber(h:sub(3, 4), 16), tonumber(h:sub(5, 6), 16), 255)
    end
  end
end
local BG, INK, MUTED = hexColor('paper'), hexColor('ink'), hexColor('wood')

local function load(name)
  local spr = app.open(dir .. '/' .. name .. '.aseprite')
  local img = Image(spr.width, spr.height, ColorMode.RGB)
  img:drawSprite(spr, 1)
  local m
  if #spr.slices > 0 and spr.slices[1].center then
    local s, cr = spr.slices[1].bounds, spr.slices[1].center
    m = { l = cr.x, t = cr.y, r = s.width - cr.x - cr.width, b = s.height - cr.y - cr.height }
  end
  spr:close()
  return img, m
end

-- Nearest 9-slice stretch (same rule as Phaser's NineSlice: corners fixed, edges and center stretched).
local function nine(src, m, w, h)
  local out = Image(w, h, ColorMode.RGB)
  local function map(v, size, lo, hi, srcSize)
    if v < lo then return v end
    if v >= size - hi then return srcSize - (size - v) end
    return lo + math.floor((v - lo) * (srcSize - lo - hi) / (size - lo - hi))
  end
  for y = 0, h - 1 do for x = 0, w - 1 do
    out:drawPixel(x, y, src:getPixel(map(x, w, m.l, m.r, src.width), map(y, h, m.t, m.b, src.height)))
  end end
  return out
end

-- Layout: one row of cells per group; a cell = images side by side + label underneath.
local GROUP_TITLE = { panel = 'PANELS', button = 'BUTTONS', bar = 'PROGRESS BARS', bubble = 'MAP BUBBLE', icon = 'ICONS', nav = 'NAV ICONS',
  item = 'ITEMS', shell = 'BUILDING SHELL', machine = 'MACHINES', sky = 'SKY',
  map_bld = 'MAP BUILDINGS', map_land = 'MAP LAND', map_sky = 'MAP SKY', map_wx = 'MAP WEATHER', map_snow = 'MAP SNOW CAPS',
  giant = 'GIANT TREES', house = 'HOUSE', gift = 'GIFT BOXES', gear = 'GEAR', hat = 'HATS (WORN)' }
local STRETCH = { panel = { 72, 40 }, button = { 44, 18 }, bar = { 30, 5 } }
local PAD, MAXW = 6, 420
local items, x, y, rowH, lastGroup = {}, PAD, PAD, 0, nil
local function newRow() x = PAD; y = y + rowH + PAD; rowH = 0 end
for _, e in ipairs(entries) do
  if e.group ~= lastGroup then
    if lastGroup then newRow() end
    items[#items + 1] = { text = GROUP_TITLE[e.group] or e.group:upper(), x = PAD, y = y, color = MUTED }
    y = y + 8
    lastGroup = e.group
  end
  local img, m = load(e.name)
  local imgs = { img }
  local st = STRETCH[e.group]
  if m and st and not e.name:find('fill') then imgs[2] = nine(img, m, math.max(st[1], img.width + 1), math.max(st[2], img.height)) end
  if m and e.name:find('fill') then imgs[2] = nine(img, m, 24, 3) end
  local label = e.name:gsub('^ui_', ''):gsub('^icon_', ''):gsub('^nav_', 'nav '):gsub('_', ' ')
  local w, h = 0, 0
  for _, im in ipairs(imgs) do w = w + im.width + 3; h = math.max(h, im.height) end
  w = math.max(w - 3, lib.textWidth(label))
  if x + w > MAXW then newRow() end
  local ix = x
  for _, im in ipairs(imgs) do items[#items + 1] = { img = im, x = ix, y = y }; ix = ix + im.width + 3 end
  items[#items + 1] = { text = label, x = x, y = y + h + 2, color = INK }
  x = x + w + PAD
  rowH = math.max(rowH, h + 8)
end
local H = y + rowH + PAD

local sheet = Image(MAXW + PAD, H, ColorMode.RGB)
sheet:clear(BG)
local function text(str, tx, ty, color)
  str = str:upper()
  for i = 1, #str do
    local g = lib.font[str:sub(i, i)] or lib.font[' ']
    for r = 1, 5 do for col = 1, 3 do
      if g[r]:sub(col, col) == '1' then sheet:drawPixel(tx + (i - 1) * 4 + col - 1, ty + r - 1, color) end
    end end
  end
end
for _, it in ipairs(items) do
  if it.img then sheet:drawImage(it.img, Point(it.x, it.y)) else text(it.text, it.x, it.y, it.color) end
end

local big = Image(sheet.width * scale, sheet.height * scale, ColorMode.RGB)
for py = 0, sheet.height - 1 do for px = 0, sheet.width - 1 do
  local v = sheet:getPixel(px, py)
  for dy = 0, scale - 1 do for dx = 0, scale - 1 do big:drawPixel(px * scale + dx, py * scale + dy, v) end end
end end
big:saveAs(app.params.out or (dir .. '/contact_sheet.png'))
print('Contact sheet: ' .. (app.params.out or (dir .. '/contact_sheet.png')) .. ' (' .. big.width .. 'x' .. big.height .. ')')
