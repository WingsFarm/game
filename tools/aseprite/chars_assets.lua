-- Character kit: the owner and the modular workers. Every asset is a STRIP of 32x32 cells, one per
-- animation frame (same frame order in every strip), facing right, feet on row 29 (like the old
-- PixelLab workers). The game stacks strips cell by cell, recolors template ramps and adds the 1px ink
-- outline around the whole stack at runtime (src/render/characters.ts), so strips have NO outline.
--
-- Layer order: body, plaid, hair, hat, tool, hands.
-- Template ramps (swapped at runtime per worker):
--   skin   skin_lt / skin / skin_dk        (body, hands)
--   shirt  blue_lt / blue / blue_dk        (body, plaid)
--   hair   wood / wood_md / wood_dk        (hair strips only)
--   hat    gray_lt / gray / gray_dk        (cap and beanie only; hard hat and felt hat keep their colors)
--
-- Frames (keep in sync with CHAR_ANIMS in src/render/characters.ts):
--   0-3 idle, 4-9 walk, 10-14 chop, 15-18 work, 19-24 carry, 25-28 cheer, 29 sleep (front view of the head on a pillow, eyes closed)
return function(W)
  local lib = dofile('tools/aseprite/lib.lua')
  local A = {}
  local CELL, N = 32, 30
  local function add(name, desc, draw)
    A[#A + 1] = { group = 'char', name = name, w = CELL * N, h = CELL, desc = desc, draw = draw }
  end

  -- Pose per frame. up = upper body drops (px), y = whole body (hop, negative = up),
  -- legs = { back foot dx, back lift, front foot dx, front lift }, fh / bh = front / back hand,
  -- dir = tool direction from the front hand (nil = no tool), lean = head forward.
  local STAND = { 0, 0, 0, 0 }
  local P = {}
  local function pose(t) P[#P + 1] = t end
  -- idle: breathing, tool resting on the shoulder
  for _, up in ipairs({ 0, 0, 1, 1 }) do pose({ up = up, legs = STAND, fh = { 17, 19 }, bh = { 13, 21 }, dir = 'upback' }) end
  -- walk: 6-frame cycle, arms swing, tool stays on the shoulder
  local WALK = {
    { up = 1, legs = { -2, 0, 2, 0 }, bh = { 16, 20 } },
    { up = 0, legs = { -1, 1, 1, 0 }, bh = { 15, 21 } },
    { up = 0, legs = { 0, 1, 0, 0 }, bh = { 13, 21 } },
    { up = 1, legs = { 2, 0, -2, 0 }, bh = { 11, 20 } },
    { up = 0, legs = { 1, 0, -1, 1 }, bh = { 12, 21 } },
    { up = 0, legs = { 0, 0, 0, 1 }, bh = { 14, 21 } },
  }
  for _, w in ipairs(WALK) do pose({ up = w.up, legs = w.legs, fh = { 17, 19 }, bh = w.bh, dir = 'upback', walk = true }) end
  -- chop: ready, wind-up, overhead, strike, follow-through
  local SPLIT = { -1, 0, 2, 0 }
  pose({ up = 0, legs = SPLIT, fh = { 19, 18 }, bh = { 18, 19 }, dir = 'upfwd' })
  pose({ up = 0, legs = SPLIT, fh = { 14, 11 }, bh = { 13, 12 }, dir = 'upback', lean = -1 })
  pose({ up = 0, legs = SPLIT, fh = { 17, 10 }, bh = { 16, 11 }, dir = 'up' })
  pose({ up = 1, legs = SPLIT, fh = { 21, 18 }, bh = { 20, 18 }, dir = 'fwd', lean = 1 })
  pose({ up = 1, legs = SPLIT, fh = { 21, 20 }, bh = { 20, 20 }, dir = 'downfwd', lean = 1 })
  -- work: a shorter one-hand strike (hammer, planting, sawing)
  pose({ up = 0, legs = SPLIT, fh = { 18, 14 }, bh = { 14, 21 }, dir = 'up' })
  pose({ up = 0, legs = SPLIT, fh = { 20, 16 }, bh = { 14, 21 }, dir = 'upfwd' })
  pose({ up = 1, legs = SPLIT, fh = { 21, 19 }, bh = { 14, 21 }, dir = 'fwd', lean = 1 })
  pose({ up = 1, legs = SPLIT, fh = { 21, 21 }, bh = { 14, 21 }, dir = 'downfwd', lean = 1 })
  -- carry: walk with a sack over the back, both hands up holding it
  for _, w in ipairs(WALK) do pose({ up = w.up, legs = w.legs, fh = { 15, 13 }, bh = { 13, 13 }, sack = true, walk = true }) end
  -- cheer: arms up, little hop, tool raised
  pose({ up = 0, y = 0, legs = STAND, fh = { 19, 10 }, bh = { 12, 10 }, dir = 'upfwd', smile = true })
  pose({ up = 0, y = -2, legs = { 0, 1, 0, 1 }, fh = { 19, 9 }, bh = { 12, 9 }, dir = 'upfwd', smile = true })
  pose({ up = 0, y = -2, legs = { 0, 1, 0, 1 }, fh = { 20, 9 }, bh = { 11, 9 }, dir = 'upfwd', smile = true })
  pose({ up = 1, y = 0, legs = STAND, fh = { 19, 11 }, bh = { 12, 11 }, dir = 'upfwd', smile = true })
  -- sleep: the front view of the head on a pillow (sleepFace / SLEEP_HAIR)
  pose({ sleep = true })
  assert(#P == N, 'pose count ' .. #P)

  -- Cell drawing helpers (offset into the strip) -------------------------------------------------
  local function cell(c, i)
    local ox = i * CELL
    local o = {}
    function o.px(x, y, col) if x >= 0 and x < CELL and y >= 0 and y < CELL then c:px(ox + x, y, col) end end
    function o.get(x, y) if x < 0 or x >= CELL or y < 0 or y >= CELL then return 0 end return c:get(ox + x, y) end
    function o.rect(x, y, w, h, col) for yy = y, y + h - 1 do for xx = x, x + w - 1 do o.px(xx, yy, col) end end end
    -- Line from (x0,y0) to (x1,y1), w px thick (thickness grows down / right).
    function o.line(x0, y0, x1, y1, col, w)
      local n = math.max(math.abs(x1 - x0), math.abs(y1 - y0))
      for k = 0, n do
        local t = n == 0 and 0 or k / n
        local x, y = math.floor(x0 + (x1 - x0) * t + 0.5), math.floor(y0 + (y1 - y0) * t + 0.5)
        o.rect(x, y, w or 1, w or 1, col)
      end
    end
    return o
  end
  local function forFrames(c, fn)
    for i = 0, N - 1 do
      local p = P[i + 1]
      if not p.sleep then fn(cell(c, i), p, p.up or 0, p.y or 0) end
    end
  end
  -- Head box (8x8) for a pose: top-left corner.
  local function headAt(p) return 12 + (p.lean or 0), 7 + (p.up or 0) + (p.y or 0) end

  -- Sleep frame (last cell): the head seen from the front lying on a pillow, eyes closed. Head box
  -- x 8..15, y 16..23 (the game centers it on the pillow). Hair strips add their own front view.
  local SX, SY = 8, 16
  local function sleepFace(o)
    o.rect(SX + 1, SY, 6, 8, 'skin'); o.rect(SX, SY + 1, 8, 6, 'skin')
    o.rect(SX + 1, SY + 7, 6, 1, 'skin_dk'); o.px(SX, SY + 6, 'skin_dk'); o.px(SX + 7, SY + 6, 'skin_dk')
    o.rect(SX + 1, SY + 4, 2, 1, 'ink'); o.rect(SX + 5, SY + 4, 2, 1, 'ink')       -- closed eyes
    o.px(SX + 1, SY + 5, 'skin_lt'); o.px(SX + 6, SY + 5, 'skin_lt')                -- cheeks
    o.px(SX + 3, SY + 6, 'skin_dk'); o.px(SX + 4, SY + 6, 'skin_dk')                -- mouth
  end
  local SLEEP_HAIR = {
    short = function(o)
      o.rect(SX + 1, SY - 1, 6, 1, 'wood_md'); o.rect(SX, SY, 8, 2, 'wood_md'); o.rect(SX, SY + 2, 1, 2, 'wood_md'); o.rect(SX + 7, SY + 2, 1, 2, 'wood_md')
      o.rect(SX + 2, SY - 1, 3, 1, 'wood'); o.rect(SX + 1, SY + 1, 6, 1, 'wood_dk'); o.rect(SX + 2, SY + 1, 2, 1, 'wood_md')
    end,
    shaggy = function(o)
      o.rect(SX, SY - 2, 8, 1, 'wood_md'); o.rect(SX - 1, SY - 1, 10, 3, 'wood_md'); o.rect(SX - 1, SY + 2, 2, 3, 'wood_md'); o.rect(SX + 7, SY + 2, 2, 3, 'wood_md')
      o.px(SX + 2, SY + 2, 'wood_md'); o.px(SX + 5, SY + 2, 'wood_md'); o.rect(SX + 1, SY - 2, 3, 1, 'wood'); o.rect(SX + 2, SY - 1, 3, 1, 'wood')
      o.px(SX + 3, SY + 1, 'wood_dk'); o.px(SX + 6, SY + 1, 'wood_dk'); o.px(SX - 1, SY + 4, 'wood_dk'); o.px(SX + 8, SY + 4, 'wood_dk')
    end,
    ponytail = function(o)
      o.rect(SX + 1, SY - 1, 6, 1, 'wood_md'); o.rect(SX, SY, 8, 2, 'wood_md'); o.rect(SX, SY + 2, 1, 2, 'wood_md'); o.rect(SX + 7, SY + 2, 1, 2, 'wood_md')
      o.rect(SX + 2, SY - 1, 3, 1, 'wood'); o.px(SX - 1, SY + 1, 'red')
      o.rect(SX - 5, SY + 1, 4, 2, 'wood_md'); o.rect(SX - 6, SY + 2, 2, 2, 'wood_md'); o.px(SX - 4, SY + 1, 'wood'); o.rect(SX - 6, SY + 3, 2, 1, 'wood_dk')
    end,
    curly = function(o)
      o.rect(SX, SY - 3, 8, 1, 'wood_md'); o.rect(SX - 1, SY - 2, 10, 3, 'wood_md'); o.rect(SX - 2, SY - 1, 2, 6, 'wood_md'); o.rect(SX + 8, SY - 1, 2, 6, 'wood_md')
      o.px(SX + 1, SY + 1, 'wood_md'); o.px(SX + 6, SY + 1, 'wood_md')
      for _, q in ipairs({ { 1, -3 }, { 4, -3 }, { 0, -1 }, { 3, -1 }, { 6, -1 }, { -2, 1 }, { 9, 1 }, { -1, 3 }, { 8, 3 } }) do o.px(SX + q[1], SY + q[2], 'wood') end
      for _, q in ipairs({ { 2, -2 }, { 5, -2 }, { 8, -1 }, { -2, 3 }, { 9, 4 }, { 1, 0 } }) do o.px(SX + q[1], SY + q[2], 'wood_dk') end
    end,
    beard = function(o)
      o.rect(SX + 1, SY - 1, 6, 1, 'wood_md'); o.rect(SX, SY, 8, 2, 'wood_md'); o.rect(SX, SY + 2, 1, 3, 'wood_md'); o.rect(SX + 7, SY + 2, 1, 3, 'wood_md')
      o.rect(SX + 2, SY - 1, 3, 1, 'wood')
      o.rect(SX, SY + 5, 8, 2, 'wood_md'); o.rect(SX + 1, SY + 7, 6, 1, 'wood_md'); o.rect(SX + 2, SY + 8, 4, 1, 'wood_dk')
      o.rect(SX + 2, SY + 5, 4, 1, 'wood'); o.rect(SX + 3, SY + 6, 2, 1, 'skin_dk')    -- mustache, mouth
    end,
  }

  -- Body: legs, boots, torso, arms, head (no hair) ---------------------------------------------
  local function leg(o, hipX, footDx, lift, y, pants, pantsDk)
    -- 3px leg from the hip (row 22) to the boot (row 26 - lift), slanting to the foot.
    local top, bottom = 22 + y, 26 - lift + y
    for r = top, bottom do
      local t = (r - top) / math.max(1, bottom - top)
      local x = hipX + math.floor(footDx * t + 0.5)
      o.rect(x, r, 3, 1, pants); o.px(x, r, pantsDk)
    end
    local fx = hipX + footDx
    o.rect(fx, bottom + 1, 4, 2, 'wood_dk'); o.rect(fx, bottom + 3, 4, 1, 'plum')
    o.px(fx + 3, bottom + 1, 'wood_md')
  end
  local function arm(o, sx, sy, hx, hy, col)
    o.line(sx, sy, hx, hy - 1, col, 2)
  end
  local function head(o, p)
    local hx, hy = headAt(p)
    o.rect(hx + 1, hy, 6, 8, 'skin'); o.rect(hx, hy + 1, 8, 6, 'skin')
    o.rect(hx + 1, hy + 6, 6, 1, 'skin_dk'); o.rect(hx + 2, hy + 7, 4, 1, 'skin_dk') -- jaw shadow
    o.px(hx + 2, hy + 3, 'skin_dk'); o.px(hx + 2, hy + 4, 'skin_dk')                  -- ear
    o.px(hx + 6, hy + 2, 'skin_lt'); o.px(hx + 7, hy + 5, 'skin_lt')                  -- cheek light
    o.px(hx + 5, hy + 3, 'ink'); o.px(hx + 5, hy + 4, 'ink')                           -- eye
    o.px(hx + 8, hy + 4, 'skin'); o.px(hx + 8, hy + 5, 'skin_dk')                     -- nose
    if p.smile then o.px(hx + 6, hy + 6, 'rust'); o.px(hx + 7, hy + 6, 'rust') end
  end
  add('char_body', 'Body strip: legs, boots, shirt (blue template), arms, bare head (skin template)', function(c)
    forFrames(c, function(o, p, up, y)
      local ty = up + y
      local L = p.legs
      -- back arm (behind everything)
      arm(o, 13, 16 + ty, p.bh[1], p.bh[2] + y, 'blue_dk')
      o.rect(p.bh[1], p.bh[2] + y, 2, 2, 'skin_dk')
      -- legs
      leg(o, 13, L[1], L[2], y, 'wood_md', 'wood_dk')
      leg(o, 16, L[3], L[4], y, 'wood_md', 'wood_dk')
      -- sack on the back (carry)
      if p.sack then
        local sy = 9 + ty
        o.rect(7, sy + 1, 9, 9, 'paper_dk'); o.rect(8, sy, 7, 11, 'paper_dk')
        o.rect(8, sy + 1, 3, 7, 'paper'); o.rect(7, sy + 9, 9, 1, 'honey'); o.rect(13, sy + 2, 2, 8, 'honey')
        o.rect(10, sy - 1, 3, 2, 'wood_md') -- tied neck
      end
      -- torso
      o.rect(12, 15 + ty, 8, 7, 'blue'); o.rect(13, 14 + ty, 6, 1, 'blue')
      o.rect(12, 15 + ty, 1, 7, 'blue_dk'); o.rect(12, 21 + ty, 8, 1, 'blue_dk')
      o.rect(14, 15 + ty, 3, 1, 'blue_lt')
      o.rect(12, 21 + ty, 8, 1, 'wood_dk'); o.px(17, 21 + ty, 'gold')           -- belt + buckle
      o.rect(12, 22 + y, 8, 1, 'wood_md')                                       -- hips
      -- front arm (sleeve; the hand itself is the hands layer)
      arm(o, 16, 16 + ty, p.fh[1], p.fh[2] + y, 'blue_lt')
      head(o, p)
    end)
    sleepFace(cell(c, N - 1))
  end)

  add('char_hands', 'Front hand strip (skin template), drawn over the tool so it grips the handle', function(c)
    forFrames(c, function(o, p, _, y) o.rect(p.fh[1], p.fh[2] + y, 2, 2, 'skin'); o.px(p.fh[1] + 1, p.fh[2] + y + 1, 'skin_dk') end)
  end)

  -- Gear trousers: the body strip's legs and hips again (no boots) in the gray template, so worn pants
  -- can be any color. Drawn right over the body strip.
  add('char_pants', 'Worn gear trousers over the legs and hips (gray template)', function(c)
    forFrames(c, function(o, p, up, y)
      local L = p.legs
      for _, lg in ipairs({ { 13, L[1], L[2] }, { 16, L[3], L[4] } }) do
        local hipX, footDx, lift = lg[1], lg[2], lg[3]
        local top, bottom = 22 + y, 26 - lift + y
        for r = top, bottom do
          local t = (r - top) / math.max(1, bottom - top)
          local x = hipX + math.floor(footDx * t + 0.5)
          o.rect(x, r, 3, 1, 'gray'); o.px(x, r, 'gray_dk')
          if r == top + 1 then o.px(x + 1, r, 'gray_lt') end
        end
      end
      o.rect(12, 22 + y, 8, 1, 'gray')
    end)
  end)

  -- Plaid overlay: dark checks on the shirt pixels of the body strip (the owner's flannel).
  add('char_plaid', 'Plaid checks on the shirt (owner flannel), shirt template', function(c)
    local body = lib.canvas(CELL * N, CELL)
    A[1].draw(body)
    local blue = { [lib.index.blue] = true, [lib.index.blue_lt] = true }
    for y = 0, CELL - 1 do for x = 0, CELL * N - 1 do
      if blue[body:get(x, y)] then
        if x % 3 == 0 then c:px(x, y, 'blue_dk') elseif y % 3 == 1 then c:px(x, y, 'blue_lt') end
      end
    end end
  end)

  -- Hair (wood ramp template), drawn on the head box ------------------------------------------------
  local HAIR = {
    short = function(o, hx, hy)
      o.rect(hx + 1, hy - 1, 6, 1, 'wood_md'); o.rect(hx, hy, 8, 2, 'wood_md'); o.rect(hx, hy + 2, 3, 3, 'wood_md')
      o.rect(hx + 2, hy - 1, 3, 1, 'wood'); o.rect(hx + 3, hy, 3, 1, 'wood'); o.px(hx + 3, hy + 2, 'wood_md')
      o.rect(hx, hy + 4, 2, 1, 'wood_dk'); o.rect(hx + 1, hy + 1, 7, 1, 'wood_dk'); o.rect(hx + 1, hy + 1, 5, 1, 'wood_md')
    end,
    shaggy = function(o, hx, hy)
      o.rect(hx, hy - 2, 7, 1, 'wood_md'); o.rect(hx - 1, hy - 1, 9, 3, 'wood_md'); o.rect(hx - 1, hy + 2, 4, 4, 'wood_md')
      o.rect(hx + 5, hy + 2, 3, 1, 'wood_md'); o.px(hx + 7, hy + 3, 'wood_md')        -- fringe
      o.rect(hx + 1, hy - 2, 3, 1, 'wood'); o.rect(hx + 2, hy - 1, 4, 1, 'wood'); o.px(hx + 6, hy, 'wood')
      o.rect(hx - 1, hy + 5, 3, 1, 'wood_dk'); o.px(hx + 2, hy + 6, 'wood_dk'); o.px(hx + 4, hy + 2, 'wood_dk')
    end,
    ponytail = function(o, hx, hy)
      o.rect(hx + 1, hy - 1, 6, 1, 'wood_md'); o.rect(hx, hy, 8, 2, 'wood_md'); o.rect(hx, hy + 2, 3, 2, 'wood_md')
      o.rect(hx + 2, hy - 1, 3, 1, 'wood'); o.rect(hx + 4, hy, 3, 1, 'wood')
      o.rect(hx - 1, hy + 1, 1, 2, 'red')                                             -- tie
      o.rect(hx - 3, hy + 1, 2, 5, 'wood_md'); o.rect(hx - 2, hy + 6, 2, 2, 'wood_md'); o.px(hx - 3, hy + 2, 'wood')
      o.rect(hx - 2, hy + 7, 2, 1, 'wood_dk'); o.px(hx - 3, hy + 5, 'wood_dk')
    end,
    curly = function(o, hx, hy)
      o.rect(hx, hy - 3, 7, 1, 'wood_md'); o.rect(hx - 1, hy - 2, 9, 4, 'wood_md'); o.rect(hx - 2, hy - 1, 2, 6, 'wood_md')
      o.rect(hx, hy + 2, 2, 4, 'wood_md'); o.px(hx + 8, hy, 'wood_md'); o.px(hx + 7, hy + 2, 'wood_md')
      for _, q in ipairs({ { 1, -3 }, { 4, -3 }, { 0, -1 }, { 3, -1 }, { 6, -1 }, { -2, 1 }, { 1, 1 }, { -1, 3 }, { 0, 5 } }) do o.px(hx + q[1], hy + q[2], 'wood') end
      for _, q in ipairs({ { 2, -2 }, { 5, -2 }, { -1, 0 }, { 2, 0 }, { 5, 0 }, { -2, 4 }, { 1, 3 } }) do o.px(hx + q[1], hy + q[2], 'wood_dk') end
    end,
    beard = function(o, hx, hy)
      o.rect(hx + 1, hy - 1, 6, 1, 'wood_md'); o.rect(hx, hy, 8, 1, 'wood_md'); o.rect(hx, hy + 1, 3, 3, 'wood_md')
      o.rect(hx + 2, hy - 1, 3, 1, 'wood')
      -- beard: sideburn down the jaw, full chin, mustache
      o.rect(hx + 2, hy + 5, 6, 3, 'wood_md'); o.rect(hx + 3, hy + 8, 4, 1, 'wood_md'); o.px(hx + 2, hy + 4, 'wood_md')
      o.rect(hx + 6, hy + 5, 3, 1, 'wood'); o.px(hx + 4, hy + 6, 'wood')
      o.rect(hx + 3, hy + 8, 3, 1, 'wood_dk'); o.px(hx + 7, hy + 7, 'wood_dk')
    end,
  }
  local HAIR_DESC = { short = 'short crop', shaggy = 'shaggy mop with a fringe', ponytail = 'ponytail with a red tie', curly = 'big curls', beard = 'short hair and a full beard' }
  for _, id in ipairs({ 'short', 'shaggy', 'ponytail', 'curly', 'beard' }) do
    add('char_hair_' .. id, 'Hair: ' .. HAIR_DESC[id] .. ' (wood ramp template)', function(c)
      forFrames(c, function(o, p) local hx, hy = headAt(p); HAIR[id](o, hx, hy) end)
      SLEEP_HAIR[id](cell(c, N - 1))
    end)
  end

  -- Hats -------------------------------------------------------------------------------------------
  local HATS = {
    cap = function(o, hx, hy)
      o.rect(hx + 1, hy - 2, 6, 1, 'gray'); o.rect(hx, hy - 1, 8, 2, 'gray'); o.rect(hx + 2, hy - 2, 3, 1, 'gray_lt')
      o.rect(hx + 6, hy + 1, 5, 1, 'gray_dk'); o.rect(hx, hy + 1, 6, 1, 'gray_dk')       -- brim forward
      o.px(hx + 4, hy - 1, 'gray_lt')
    end,
    beanie = function(o, hx, hy)
      o.rect(hx + 1, hy - 3, 6, 1, 'gray'); o.rect(hx, hy - 2, 8, 3, 'gray'); o.rect(hx - 1, hy + 1, 10, 2, 'gray_dk')
      o.rect(hx + 2, hy - 3, 2, 1, 'gray_lt'); o.rect(hx + 1, hy - 2, 2, 1, 'gray_lt')
      for x = 0, 8, 2 do o.px(hx + x, hy + 2, 'gray') end                                 -- ribbed fold
      o.rect(hx + 3, hy - 5, 2, 2, 'paper'); o.px(hx + 3, hy - 5, 'paper_lt')             -- pompom
    end,
    hardhat = function(o, hx, hy)
      o.rect(hx + 1, hy - 3, 6, 1, 'gold'); o.rect(hx, hy - 2, 8, 3, 'gold'); o.rect(hx - 1, hy + 1, 11, 1, 'orange')
      o.rect(hx + 3, hy - 3, 2, 4, 'orange'); o.rect(hx + 1, hy - 2, 2, 1, 'cream'); o.rect(hx + 6, hy - 1, 2, 2, 'orange')
    end,
    felt = function(o, hx, hy)
      o.rect(hx + 1, hy - 4, 6, 1, 'wood_md'); o.rect(hx + 1, hy - 3, 7, 2, 'wood_md'); o.rect(hx + 2, hy - 4, 3, 1, 'wood')
      o.rect(hx + 1, hy - 1, 7, 1, 'red'); o.px(hx + 6, hy - 1, 'gold')                  -- band + buckle
      o.rect(hx - 2, hy, 13, 1, 'wood_dk'); o.rect(hx - 1, hy, 11, 1, 'wood_md'); o.px(hx - 2, hy - 1, 'wood_md'); o.px(hx + 10, hy - 1, 'wood_md')
    end,
  }
  -- Gear helmet (legendary hat): domed helmet, rim, red crest. Gray template (the game makes it gold).
  HATS.helmet = function(o, hx, hy)
    o.rect(hx + 1, hy - 4, 6, 1, 'gray'); o.rect(hx, hy - 3, 8, 3, 'gray')
    o.rect(hx + 2, hy - 4, 2, 1, 'gray_lt'); o.px(hx + 1, hy - 3, 'gray_lt'); o.px(hx + 6, hy - 2, 'gray_dk')
    o.rect(hx - 1, hy, 10, 1, 'gray_dk')
    o.rect(hx + 2, hy - 6, 4, 2, 'red'); o.px(hx + 1, hy - 5, 'red'); o.px(hx + 3, hy - 6, 'orange')
  end
  local HAT_DESC = { cap = 'Cap with a front brim (gray template)', beanie = 'Knit beanie with a pompom (gray template)', hardhat = 'Hard hat (fixed yellow)', felt = "Owner's felt hat with a red band (fixed; gear hats swap its wood ramp)", helmet = 'Gear helmet with a red crest (gray template)' }
  for _, id in ipairs({ 'cap', 'beanie', 'hardhat', 'felt', 'helmet' }) do
    add('char_hat_' .. id, 'Hat: ' .. HAT_DESC[id], function(c)
      forFrames(c, function(o, p) local hx, hy = headAt(p); HATS[id](o, hx, hy) end)
    end)
  end

  -- Tools (role accessory), held in the front hand along pose.dir -------------------------------------
  local DIRS = { up = { 0, -1 }, upfwd = { 1, -1 }, fwd = { 1, 0 }, downfwd = { 1, 1 }, upback = { -1, -1 } }
  local function handle(o, x, y, d, len, col, colDk)
    for k = -1, len do
      o.px(x + d[1] * k, y + d[2] * k, col)
      if d[1] ~= 0 and d[2] ~= 0 then o.px(x + d[1] * k + 1, y + d[2] * k, colDk) end
    end
  end
  local function perp(d) return { -d[2], d[1] } end
  local TOOLS = {
    axe = function(o, x, y, d)
      handle(o, x, y, d, 8, 'oak', 'wood')
      local ex, ey = x + d[1] * 8, y + d[2] * 8
      local q = perp(d)
      -- blade: 4 along the handle end, 3 out to the side
      for a = -1, 2 do for b = 0, 3 do
        local px, py = ex - d[1] * a + q[1] * b, ey - d[2] * a + q[2] * b
        o.px(px, py, b == 3 and 'steel' or (b == 0 and 'gray_dk' or 'gray'))
        if d[1] ~= 0 and d[2] ~= 0 then o.px(px + q[1], py, b >= 2 and 'steel' or 'gray') end
      end end
    end,
    hammer = function(o, x, y, d)
      handle(o, x, y, d, 6, 'oak', 'wood')
      local ex, ey = x + d[1] * 6, y + d[2] * 6
      local q = perp(d)
      for b = -2, 2 do
        o.px(ex + q[1] * b, ey + q[2] * b, 'gray_dk'); o.px(ex + q[1] * b - d[1], ey + q[2] * b - d[2], 'gray')
      end
    end,
    saw = function(o, x, y, d)
      o.rect(x - 1, y - 1, 2, 2, 'oak')
      local q = perp(d)
      for k = 1, 9 do for b = 0, 2 do
        local px, py = x + d[1] * k + q[1] * b, y + d[2] * k + q[2] * b
        o.px(px, py, b == 2 and ((k % 2 == 0) and 'gray' or 'gray_lt') or (b == 0 and 'steel' or 'gray_lt'))
      end end
    end,
    -- Watering can (the owner, watering saplings): hangs from the hand, spout down and forward to a rose.
    can = function(o, x, y)
      o.rect(x - 3, y + 1, 6, 5, 'blue'); o.rect(x - 3, y + 1, 6, 1, 'blue_lt'); o.rect(x - 3, y + 5, 6, 1, 'blue_dk')
      o.rect(x - 2, y - 1, 4, 1, 'gray_dk'); o.px(x - 3, y, 'gray_dk'); o.px(x + 2, y, 'gray_dk')   -- handle loop
      for k = 0, 3 do o.px(x + 3 + k, y + 3 + (k > 1 and 1 or 0), 'blue_dk') end                  -- spout
      o.rect(x + 7, y + 4, 1, 3, 'steel'); o.px(x + 8, y + 5, 'gray_lt')                           -- rose
    end,
    sapling = function(o, x, y)
      o.rect(x - 1, y + 1, 4, 3, 'wood_md'); o.rect(x, y + 1, 2, 1, 'wood')            -- root ball
      o.rect(x + 1, y - 5, 1, 6, 'green_dk')
      o.rect(x - 1, y - 7, 3, 2, 'green'); o.rect(x + 2, y - 5, 3, 2, 'green'); o.rect(x - 2, y - 4, 3, 2, 'green')
      o.px(x, y - 7, 'green_lt'); o.px(x + 3, y - 5, 'green_lt'); o.px(x - 2, y - 4, 'green_lt')
    end,
  }
  local function sack(o, p)
    -- small sack slung at the back hip (hauler), not in the hand
    local y = (p.up or 0) + (p.y or 0)
    o.rect(9, 18 + y, 4, 5, 'paper_dk'); o.rect(10, 17 + y, 2, 1, 'wood_md'); o.rect(9, 18 + y, 1, 4, 'paper')
    o.rect(9, 22 + y, 4, 1, 'honey'); o.line(11, 17 + y, 15, 15 + y, 'wood_md', 1)
  end
  local TOOL_DESC = { axe = 'Axe (lumberjack, owner)', hammer = 'Hammer (generalist)', saw = 'Crosscut saw (giant crew)', sapling = 'Sapling in a root ball (planter)', sack = 'Sack at the hip (hauler)', can = 'Watering can (owner, watering)' }
  for _, id in ipairs({ 'axe', 'hammer', 'saw', 'sapling', 'sack', 'can' }) do
    add('char_tool_' .. id, 'Tool: ' .. TOOL_DESC[id], function(c)
      forFrames(c, function(o, p, _, y)
        if p.sack then return end
        if id == 'sack' then return sack(o, p) end
        if not p.dir then return end
        TOOLS[id](o, p.fh[1], p.fh[2] + y, DIRS[p.dir])
      end)
    end)
  end

  return A
end
