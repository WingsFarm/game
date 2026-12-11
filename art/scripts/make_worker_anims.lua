-- Builds worker animations from the PixelLab sheet of 64 worker looks.
-- Run (or use `npm run art`):
--   aseprite -b --script-param src=art/source/workers_pixellab.png --script-param out=art/worker_anim.aseprite --script art/scripts/make_worker_anims.lua
--
-- For every look v (0..63) it adds frames and tags:
--   w<v>_idle   2 frames  (breathing: upper body dips 1px)
--   w<v>_walk   4 frames  (body bobs 1px, legs lift alternately)
--   w<v>_carry  4 frames  (walk with a loot sack over the back shoulder)
--   w<v>_chop   4 frames  (axe: ready, wind-up, strike, hold)
--   w<v>_mine   4 frames  (same swing with a pickaxe)
-- Body frames are made by shifting rows of the original pixels; the axe, pickaxe and sack
-- are drawn pixel by pixel and outlined, so the result stays clean pixel art.
-- Frames face RIGHT; the game flips them for walking left.
-- Open the .aseprite afterwards to hand-polish any frame; re-export with `npm run art:export`.

local CELL = 32
local COLS, ROWS = 8, 8
local LEG_TOP = 24  -- rows LEG_TOP..FEET are legs; rows above are the upper body
local FEET = 29     -- feet row in the PixelLab frames

local src = app.params["src"] or "art/source/workers_pixellab.png"
local out = app.params["out"] or "art/worker_anim.aseprite"

local srcSprite = app.open(src)
assert(srcSprite, "cannot open " .. src)
local sheet = Image(srcSprite.spec)
sheet:drawSprite(srcSprite, 1)

local alpha = app.pixelColor.rgbaA

local function cellImage(v)
  local cx, cy = v % COLS, v // COLS
  local img = Image(CELL, CELL, ColorMode.RGB)
  img:drawImage(sheet, Point(-cx * CELL, -cy * CELL))
  return img
end

-- Horizontal middle of the legs, so we know which pixels belong to the left / right leg.
local function legMid(img)
  local minX, maxX = CELL, -1
  for y = LEG_TOP + 2, FEET do
    for x = 0, CELL - 1 do
      if alpha(img:getPixel(x, y)) > 0 then
        if x < minX then minX = x end
        if x > maxX then maxX = x end
      end
    end
  end
  if maxX < 0 then return CELL // 2 end
  return (minX + maxX + 1) // 2
end

-- Copy rows [y0, y1] and columns [x0, x1] of src into dst, moved by dy (transparent pixels skipped).
local function copyRows(dst, src, y0, y1, x0, x1, dy)
  for y = y0, y1 do
    local ty = y + dy
    if ty >= 0 and ty < CELL then
      for x = x0, x1 do
        local c = src:getPixel(x, y)
        if alpha(c) > 0 then dst:drawPixel(x, ty, c) end
      end
    end
  end
end

-- Upper body moved by dy (-1 = up). Moving up keeps the waist row, so there's no gap.
local function bodyShift(base, dy)
  local img = Image(CELL, CELL, ColorMode.RGB)
  copyRows(img, base, LEG_TOP, CELL - 1, 0, CELL - 1, 0)       -- legs stay
  if dy < 0 then copyRows(img, base, LEG_TOP - 1, LEG_TOP - 1, 0, CELL - 1, 0) end
  copyRows(img, base, 0, LEG_TOP - 1, 0, CELL - 1, dy)          -- body on top
  return img
end

-- One leg lifted by 1px (side = "left" or "right"), its foot row cleared.
local function liftLeg(img, mid, side)
  local x0, x1 = 0, mid - 1
  if side == "right" then x0, x1 = mid, CELL - 1 end
  local out = img:clone()
  for y = LEG_TOP, FEET do
    for x = x0, x1 do out:drawPixel(x, y, 0) end
  end
  copyRows(out, img, LEG_TOP + 1, FEET, x0, x1, -1)
  -- Redraw the body bottom row over the lifted leg so the waist stays intact.
  copyRows(out, img, LEG_TOP, LEG_TOP, x0, x1, 0)
  return out
end

-- Props ---------------------------------------------------------------------

local rgba = app.pixelColor.rgba
local COL = {
  outline = rgba(42, 26, 16, 255),
  handle = rgba(138, 90, 43, 255),
  handleLight = rgba(176, 122, 64, 255),
  metal = rgba(150, 156, 168, 255),
  metalLight = rgba(220, 226, 234, 255),
  bag = rgba(196, 160, 104, 255),
  bagDark = rgba(150, 116, 70, 255),
  bagLight = rgba(226, 198, 146, 255),
  tie = rgba(110, 72, 40, 255),
}

local function put(img, x, y, c)
  if x >= 0 and y >= 0 and x < CELL and y < CELL then img:drawPixel(x, y, c) end
end

-- Returns a copy of img with a 1px dark outline around its opaque pixels.
local function outlined(img)
  local out = img:clone()
  for y = 0, CELL - 1 do
    for x = 0, CELL - 1 do
      if alpha(img:getPixel(x, y)) == 0 then
        for _, d in ipairs({ { 1, 0 }, { -1, 0 }, { 0, 1 }, { 0, -1 } }) do
          local nx, ny = x + d[1], y + d[2]
          if nx >= 0 and ny >= 0 and nx < CELL and ny < CELL and alpha(img:getPixel(nx, ny)) > 0 then
            out:drawPixel(x, y, COL.outline)
            break
          end
        end
      end
    end
  end
  return out
end

-- Axe or pickaxe held at grip (gx, gy), handle pointing along (dx, dy) (axis-aligned).
-- The axe blade sits on the swing side: clockwise from the handle, i.e. toward the tree.
local HANDLE = 8
local function toolImage(kind, gx, gy, dx, dy)
  local t = Image(CELL, CELL, ColorMode.RGB)
  for i = 0, HANDLE do put(t, gx + dx * i, gy + dy * i, (i % 2 == 0) and COL.handle or COL.handleLight) end
  local px, py = gx + dx * HANDLE, gy + dy * HANDLE
  local nx, ny = -dy, dx
  if kind == "axe" then
    for s = -1, 1 do
      for k = 1, 3 do put(t, px + dx * s + nx * k, py + dy * s + ny * k, k == 3 and COL.metalLight or COL.metal) end
    end
    put(t, px - nx, py - ny, COL.metal) -- back of the axe head
  else
    for k = -3, 3 do put(t, px + nx * k, py + ny * k, (k == 3 or k == -3) and COL.metalLight or COL.metal) end
    put(t, px + nx * 3 - dx, py + ny * 3 - dy, COL.metal) -- curved tips
    put(t, px - nx * 3 - dx, py - ny * 3 - dy, COL.metal)
  end
  return outlined(t)
end

-- Loot sack, top-left at (ox, oy). t = tie, b = sack, L = highlight, d = shadow.
local BAG = {
  "...t...",
  "..ttt..",
  ".bbbbb.",
  "bbLbbbb",
  "bLbbbbb",
  "bbbbbbd",
  "bbbbbdd",
  ".bbbdd.",
}
local BAG_COLORS = { t = COL.tie, b = COL.bag, L = COL.bagLight, d = COL.bagDark }
local function bagImage(ox, oy)
  local t = Image(CELL, CELL, ColorMode.RGB)
  for y, row in ipairs(BAG) do
    for x = 1, #row do
      local c = BAG_COLORS[row:sub(x, x)]
      if c then put(t, ox + x - 1, oy + y - 1, c) end
    end
  end
  return outlined(t)
end

local function with(base, overlay)
  local img = base:clone()
  img:drawImage(overlay, Point(0, 0))
  return img
end

-- Sprite ----------------------------------------------------------------------

local spr = Sprite(CELL, CELL, ColorMode.RGB)
spr.layers[1].name = "worker"
local layer = spr.layers[1]
local frameCount = 0

local function addFrame(img, ms)
  frameCount = frameCount + 1
  if frameCount > 1 then spr:newEmptyFrame(frameCount) end
  spr:newCel(layer, frameCount, img, Point(0, 0))
  spr.frames[frameCount].duration = ms / 1000
  return frameCount
end

-- Tags are created after all frames exist: Aseprite stretches a tag when frames are added after it.
local pendingTags = {}
local function addAnim(name, frames)
  local first
  for i, f in ipairs(frames) do
    local n = addFrame(f[1], f[2])
    if i == 1 then first = n end
  end
  table.insert(pendingTags, { name = name, from = first, to = frameCount })
end

for v = 0, COLS * ROWS - 1 do
  local base = cellImage(v)
  local mid = legMid(base)
  local up = bodyShift(base, -1)
  local down = bodyShift(base, 1)

  addAnim("w" .. v .. "_idle", { { base, 600 }, { down, 600 } })
  addAnim("w" .. v .. "_walk", {
    { liftLeg(up, mid, "left"), 140 },
    { base, 140 },
    { liftLeg(up, mid, "right"), 140 },
    { base, 140 },
  })
  -- Sack over the back shoulder (left side while facing right), bobbing with the body.
  local bagX = mid - 11
  local bag, bagUp = bagImage(bagX, 10), bagImage(bagX, 9)
  addAnim("w" .. v .. "_carry", {
    { with(liftLeg(up, mid, "left"), bagUp), 140 },
    { with(base, bag), 140 },
    { with(liftLeg(up, mid, "right"), bagUp), 140 },
    { with(base, bag), 140 },
  })

  -- Swing: ready (tool up), wind-up (raised, body up), strike (tool forward, body down), hold.
  -- Raised tool is held beside the head (not across the face); the strike comes out at the waist.
  local gxUp, gxFwd = mid + 8, mid + 6
  local function swing(kind)
    return {
      { with(base, toolImage(kind, gxUp, 20, 0, -1)), 180 },
      { with(up, toolImage(kind, gxUp, 17, 0, -1)), 200 },
      { with(down, toolImage(kind, gxFwd, 20, 1, 0)), 90 },
      { with(base, toolImage(kind, gxFwd, 20, 1, 0)), 200 },
    }
  end
  addAnim("w" .. v .. "_chop", swing("axe"))
  addAnim("w" .. v .. "_mine", swing("pick"))
end

for _, t in ipairs(pendingTags) do
  local tag = spr:newTag(t.from, t.to)
  tag.name = t.name
end

spr:saveAs(out)
print("saved " .. out .. " with " .. frameCount .. " frames, " .. #spr.tags .. " tags")
