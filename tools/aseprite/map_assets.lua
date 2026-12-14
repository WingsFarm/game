-- Main map art: buildings seen from the front, land tiles, sky decor.
-- Drawn at the workers' map pixel size: shown at 4/3 in game (each art px = 2 render px, MAP_SCALE).
-- Tiles (grass, soil, path, hills, fence) repeat horizontally; the game draws them as TileSprites.
return function(W)
  local A = {}
  local function add(group, name, w, h, slice, desc, draw)
    A[#A + 1] = { group = group, name = name, w = w, h = h, slice = slice, desc = desc, draw = draw }
  end

  -- Shared bits ---------------------------------------------------------------------------------
  -- Gable roof between x0..x1 (inclusive), apex at ytop, eaves at ybot. trim(d, x, y) colors the
  -- band d px inside the edge (d < band), fill(x, y) the gable under it.
  local function gable(c, x0, x1, ytop, ybot, band, trim, fill)
    local cx = (x0 + x1 + 1) / 2
    local slope = ((x1 - x0 + 1) / 2) / (ybot - ytop + 1)
    for y = ytop, ybot do
      local half = (y - ytop + 1) * slope
      for x = x0, x1 do
        local d = half - math.abs(x + 0.5 - cx)
        if d >= 0 then c:px(x, y, d < 1 and 'ink' or (d < band and trim(d, x, y) or fill(x, y))) end
      end
    end
  end
  local function tiles(d, x, y)                     -- red clay tiles, scalloped rows
    if d < 2 then return 'orange' end
    return ((x + (y % 2) * 2) % 4 == 0) and 'rust' or 'red'
  end
  local function slate(d, x, y)
    if d < 2 then return 'gray_lt' end
    return ((x + (y % 2) * 2) % 4 == 0) and 'gray_dk' or 'gray'
  end
  local function clap(_, y)                          -- horizontal clapboards
    local r = y % 3
    return r == 0 and 'honey' or (r == 2 and 'wood' or 'oak')
  end
  local function vplank(x)                           -- vertical planks
    local r = x % 4
    return r == 0 and 'wood_dk' or (r == 1 and 'wood' or 'wood_md')
  end
  -- Window: frame, blue glass with a glint, muntins. (x, y) = top-left of the frame.
  local function window(c, x, y, w, h, cross)
    c:rect(x, y, w, h, 'ink')
    c:rect(x + 1, y + 1, w - 2, h - 2, 'blue')
    c:rect(x + 1, y + 1, w - 2, 1, 'blue_lt')
    c:px(x + 2, y + 2, 'cream')
    if cross then c:vline(x + math.floor(w / 2), y + 1, h - 2, 'wood_dk'); c:hline(x + 1, y + math.floor(h / 2), w - 2, 'wood_dk') end
    c:hline(x - 1, y + h, w + 2, 'honey')               -- sill
  end
  local function door(c, x, y, w, h)
    c:rect(x, y, w, h, 'ink')
    c:rect(x + 1, y + 1, w - 2, h - 1, 'wood_md')
    for xx = x + 2, x + w - 2, 2 do c:vline(xx, y + 1, h - 1, 'wood') end
    c:hline(x + 1, y + 1, w - 2, 'oak')
    c:px(x + w - 3, y + math.floor(h / 2), 'gold')
  end

  -- Buildings -----------------------------------------------------------------------------------
  add('map_bld', 'map_house', 36, 38, nil, 'Workers\' cottage: red tile roof, chimney, timber-framed walls, flower boxes', function(c)
    -- chimney
    c:rect(25, 2, 5, 12, 'gray'); c:vline(25, 2, 12, 'gray_lt'); c:vline(29, 2, 12, 'gray_dk')
    for y = 4, 12, 3 do c:hline(26, y, 3, 'gray_dk') end
    c:rect(24, 1, 7, 2, 'gray_dk'); c:hline(24, 1, 7, 'gray_lt')
    -- walls: plaster with timber frame
    c:rect(3, 18, 30, 19, 'paper')
    c:rect(3, 18, 30, 2, 'wood_md'); c:rect(3, 35, 30, 2, 'wood_md')
    for _, x in ipairs({ 3, 17, 31 }) do c:rect(x, 18, 2, 19, 'wood_md') end
    for i = 0, 5 do c:px(5 + i, 20 + i, 'wood_md'); c:px(29 - i, 20 + i, 'wood_md') end
    c:rect(4, 34, 28, 1, 'paper_dk')
    -- windows + flower boxes
    for _, x in ipairs({ 7, 23 }) do
      window(c, x, 22, 7, 7, true)
      c:rect(x - 1, 30, 9, 2, 'wood'); c:hline(x - 1, 30, 9, 'oak')
      for k = 0, 3 do c:px(x + k * 2, 29, k % 2 == 0 and 'red' or 'gold'); c:px(x + k * 2 + 1, 29, 'green') end
    end
    door(c, 15, 25, 7, 12)
    c:rect(14, 36, 9, 2, 'gray_lt'); c:hline(14, 37, 9, 'gray')  -- step
    -- roof
    gable(c, 0, 35, 4, 19, 6, tiles, function(x, y) return y % 3 == 0 and 'wood' or 'oak' end)
    c:disc(18, 12, 2.2, 'ink'); c:disc(18, 12, 1.4, 'gold')     -- round attic window (lit)
    c:outline('ink')
  end)

  add('map_bld', 'map_warehouse', 60, 46, nil, 'Warehouse: barn with slate roof, loft door, big X-braced doors', function(c)
    -- walls
    c:rect(2, 16, 56, 30, 'red')
    for x = 2, 57 do if x % 4 == 0 then c:vline(x, 16, 30, 'rust') end end
    c:rect(2, 16, 56, 2, 'paper'); c:rect(2, 16, 2, 30, 'paper'); c:rect(56, 16, 2, 30, 'paper')
    c:hline(2, 44, 56, 'gray_dk'); c:hline(2, 45, 56, 'ink')
    -- big doors
    c:rect(20, 24, 20, 22, 'paper')
    for _, x in ipairs({ 22, 31 }) do
      c:rect(x, 26, 7, 19, 'rust')
      for i = 0, 18 do
        local t = math.floor(i * 6 / 18)
        c:px(x + t, 26 + i, 'paper'); c:px(x + 6 - t, 26 + i, 'paper')
      end
      c:frame(x, 26, 7, 19, 'paper')
    end
    c:vline(30, 26, 19, 'ink')
    -- side windows
    window(c, 7, 26, 8, 7, true); window(c, 45, 26, 8, 7, true)
    -- crates by the door
    c:rect(4, 37, 7, 7, 'oak'); c:frame(4, 37, 7, 7, 'wood_md'); c:px(5, 38, 'honey'); c:px(9, 42, 'wood')
    c:rect(49, 39, 6, 5, 'oak'); c:frame(49, 39, 6, 5, 'wood_md'); c:px(50, 40, 'honey')
    -- roof: barn gambrel (steep lower, shallow upper)
    for y = 0, 17 do
      local half
      if y < 7 then half = 12 + y * 2.4 else half = 28.8 + (y - 7) * 0.2 end
      half = math.min(30, half)
      for x = 0, 59 do
        local d = half - math.abs(x + 0.5 - 30)
        if d >= 0 then c:px(x, y, d < 1 and 'ink' or (d < 4 and slate(d, x, y) or (y % 2 == 0 and 'red' or 'rust'))) end
      end
    end
    for x = 0, 59 do if c:get(x, 0) ~= 0 then c:px(x, 0, 'ink') end end
    -- loft door
    c:rect(26, 5, 8, 9, 'ink'); c:rect(27, 6, 6, 8, 'wood_md'); c:vline(30, 6, 8, 'wood_dk'); c:hline(27, 6, 6, 'oak')
    c:rect(29, 2, 2, 3, 'gray_dk')                       -- hoist beam
    c:outline('ink')
  end)

  add('map_bld', 'map_workshop', 46, 88, nil, 'Workshop: four clapboard floors, red tile roof, round window, hammer sign', function(c)
    -- chimney
    c:rect(6, 4, 5, 14, 'gray'); c:vline(6, 4, 14, 'gray_lt'); c:vline(10, 4, 14, 'gray_dk')
    c:rect(5, 3, 7, 2, 'gray_dk'); c:hline(5, 3, 7, 'gray_lt')
    -- walls
    for y = 18, 87 do for x = 2, 43 do c:px(x, y, clap(x, y)) end end
    c:rect(2, 18, 2, 70, 'wood_md'); c:rect(42, 18, 2, 70, 'wood_md')
    -- floors: beams + two windows each (top floor = 3)
    for f = 0, 3 do
      local base = 87 - f * 17                         -- floor line
      c:hline(2, base - 16, 42, 'wood_md'); c:hline(2, base - 15, 42, 'honey')
      if f > 0 then
        window(c, 8, base - 12, 8, 8, true); window(c, 30, base - 12, 8, 8, true)
      end
    end
    -- ground floor: door + window + hammer sign
    door(c, 19, 75, 8, 13)
    window(c, 6, 76, 8, 7, true); window(c, 32, 76, 8, 7, true)
    c:rect(15, 70, 16, 4, 'oak'); c:hline(15, 70, 16, 'honey'); c:hline(15, 73, 16, 'wood')
    c:rect(20, 71, 6, 1, 'gray_lt'); c:rect(22, 72, 2, 1, 'wood_md')   -- hammer on the sign
    c:hline(2, 86, 42, 'gray_dk'); c:hline(2, 87, 42, 'ink')
    -- roof
    gable(c, 0, 45, 0, 19, 6, tiles, clap)
    c:disc(23, 11, 3.2, 'ink'); c:disc(23, 11, 2.3, 'blue'); c:px(22, 10, 'cream')
    c:outline('ink')
  end)

  add('map_bld', 'map_sawmill', 60, 50, nil, 'Sawmill: slate-roofed hall with saw sign, lean-to log shed', function(c)
    -- lean-to shed on the right: posts, log pile, sloped roof
    c:rect(40, 26, 18, 24, 'wood_dk')
    for _, x in ipairs({ 41, 56 }) do c:rect(x, 24, 2, 26, 'oak'); c:vline(x, 24, 26, 'honey') end
    for row = 0, 2 do
      for k = 0, 2 - (row == 2 and 1 or 0) do
        local lx, ly = 45 + k * 4 + (row % 2) * 2, 46 - row * 4
        c:disc(lx, ly, 2.1, 'honey'); c:px(lx, ly, 'oak'); c:px(lx - 1, ly - 1, 'cream')
      end
    end
    for y = 18, 25 do
      local x0 = 38; local x1 = 59
      local yy = y
      for x = x0, x1 do if y >= 18 + math.floor((x - 38) * 6 / 21) and y <= 20 + math.floor((x - 38) * 6 / 21) then c:px(x, yy, (x % 3 == 0) and 'gray_dk' or 'gray') end end
    end
    -- main hall walls: vertical planks
    for y = 16, 49 do for x = 2, 41 do c:px(x, y, vplank(x)) end end
    c:rect(2, 16, 40, 1, 'wood_dk')
    window(c, 6, 26, 7, 7, true); window(c, 30, 26, 7, 7, true)
    -- big sliding door with a log cart track
    c:rect(15, 30, 12, 20, 'ink'); c:rect(16, 31, 10, 19, 'wood')
    for y = 33, 48, 4 do c:hline(16, y, 10, 'wood_md') end
    c:hline(13, 29, 16, 'gray_dk')                         -- door rail
    c:hline(2, 48, 40, 'gray_dk'); c:hline(0, 49, 60, 'ink')
    -- roof + saw-blade sign (the game spins a blade over the sign's ring)
    gable(c, 0, 43, 0, 17, 5, slate, function(x) return vplank(x + 1) end)
    c:disc(22, 9, 5.2, 'ink'); c:disc(22, 9, 4.3, 'oak'); c:disc(22, 9, 3.3, 'wood_md')
    c:outline('ink')
  end)

  add('map_bld', 'map_pine', 20, 34, nil, 'Forest pine, three tiers', function(c)
    c:rect(9, 26, 3, 8, 'wood'); c:vline(9, 26, 8, 'oak'); c:vline(11, 26, 8, 'wood_md')
    local tiers = { { 1, 9, 4 }, { 8, 18, 7 }, { 15, 27, 9 } }   -- top, bottom, half-width at bottom
    for _, t in ipairs(tiers) do
      for y = t[1], t[2] do
        local half = math.max(1, math.floor((y - t[1] + 1) * t[3] / (t[2] - t[1] + 1)))
        for x = 10 - half, 9 + half do
          local col = 'green'
          if x <= 10 - half + 1 then col = 'green_lt' end
          if x >= 9 + half - 1 or y == t[2] then col = 'green_dk' end
          if y == t[2] and (x % 3 == 0) then col = 'green_xd' end
          c:px(x, y, col)
        end
      end
    end
    c:px(10, 0, 'green_lt')
    c:outline('ink')
  end)
  add('map_bld', 'map_pine_s', 14, 24, nil, 'Small pine', function(c)
    c:rect(6, 18, 2, 6, 'wood'); c:vline(6, 18, 6, 'oak')
    for _, t in ipairs({ { 1, 8, 3 }, { 6, 14, 5 }, { 11, 19, 6 } }) do
      for y = t[1], t[2] do
        local half = math.max(1, math.floor((y - t[1] + 1) * t[3] / (t[2] - t[1] + 1)))
        for x = 7 - half, 6 + half do
          c:px(x, y, (y == t[2] or x >= 6 + half) and 'green_dk' or (x <= 7 - half and 'green_lt' or 'green'))
        end
      end
    end
    c:outline('ink')
  end)
  add('map_bld', 'map_stump', 10, 6, nil, 'Tree stump with an axe', function(c)
    c:rect(1, 2, 8, 4, 'wood'); c:hline(1, 2, 8, 'honey'); c:px(4, 2, 'oak'); c:px(5, 2, 'oak')
    c:vline(7, 0, 3, 'oak'); c:rect(6, 0, 3, 1, 'steel')
    c:outline('ink')
  end)
  add('map_bld', 'map_win_board', 8, 8, nil, 'Boarded-up window (unbuilt workshop floor)', function(c)
    c:rect(0, 0, 8, 8, 'wood_dk')
    for i = 0, 7 do c:px(i, i, 'oak'); c:px(7 - i, i, 'oak') end
    c:hline(0, 2, 8, 'honey'); c:hline(0, 5, 8, 'honey')
    c:outline('ink')
  end)
  add('map_bld', 'map_lamp', 7, 26, nil, 'Street lamp (the game adds a glow at night)', function(c)
    c:rect(3, 6, 1, 18, 'gray_dk'); c:rect(2, 23, 3, 3, 'gray')
    c:rect(1, 1, 5, 5, 'gray_dk'); c:rect(2, 2, 3, 3, 'gold'); c:px(2, 2, 'cream'); c:hline(0, 0, 7, 'gray')
    c:outline('ink')
  end)

  -- Growth stages (config/buildingStages.ts) ----------------------------------------------------------
  -- Every Base-street building in each of its stages, with a `_lit` overlay (window glass only, faded
  -- in at night) and a `_snow` cap (generated below). Parts are drawn through an offset view so a
  -- wing or annex can sit beside the main body.
  local function at(c, ox, oy, w, h)
    local v = setmetatable({ w = w, h = h }, getmetatable(c))
    v.px = function(_, x, y, col) if x >= 0 and y >= 0 and x < w and y < h then c:px(x + ox, y + oy, col) end end
    v.get = function(_, x, y) if x < 0 or y < 0 or x >= w or y >= h then return 0 end return c:get(x + ox, y + oy) end
    return v
  end
  -- Window glass rects recorded while drawing (for the _lit overlay), in canvas px.
  local panes = nil
  local function pane(v, x, y, w, h)
    if panes then
      local ox, oy = 0, 0
      -- offset views: find the canvas offset by probing (views store it in their closures)
      if v.ox then ox, oy = v.ox, v.oy end
      panes[#panes + 1] = { x + ox, y + oy, w, h }
    end
  end
  local function view(c, ox, oy, w, h)
    local v = at(c, ox, oy, w, h)
    v.ox, v.oy = ox + (c.ox or 0), oy + (c.oy or 0)
    return v
  end
  local function win(c, x, y, w, h, cross)
    window(c, x, y, w, h, cross)
    pane(c, x + 1, y + 1, w - 2, h - 2)
  end
  local function chimney(c, x, y, h)
    c:rect(x, y + 1, 5, h, 'gray'); c:vline(x, y + 1, h, 'gray_lt'); c:vline(x + 4, y + 1, h, 'gray_dk')
    for yy = y + 3, y + h - 1, 3 do c:hline(x + 1, yy, 3, 'gray_dk') end
    c:rect(x - 1, y, 7, 2, 'gray_dk'); c:hline(x - 1, y, 7, 'gray_lt')
  end
  local function shingle(d, x, y)                       -- wood shingles (cabin, lean-tos)
    if d < 2 then return 'honey' end
    return ((x + (y % 2) * 2) % 4 == 0) and 'wood_dk' or 'wood_md'
  end
  -- Mono-pitch lean-to roof: high (yWall) at xWall where it leans on the building, low (yOut) at xOut.
  local function leanRoof(c, xOut, xWall, yWall, yOut, thick, fill)
    local a, b = math.min(xOut, xWall), math.max(xOut, xWall)
    for x = a, b do
      local t = math.abs(x - xOut) / math.max(1, b - a)
      local y = math.floor(yOut + (yWall - yOut) * t + 0.5)
      for k = 0, thick - 1 do c:px(x, y + k, k == 0 and 'ink' or fill(k, x, y + k)) end
    end
  end

  -- House --------------------------------------------------------------------------------------------
  local function cottage(c)                         -- 36x38: the classic cottage (map_house)
    chimney(c, 25, 1, 12)
    c:rect(3, 18, 30, 19, 'paper')
    c:rect(3, 18, 30, 2, 'wood_md'); c:rect(3, 35, 30, 2, 'wood_md')
    for _, x in ipairs({ 3, 17, 31 }) do c:rect(x, 18, 2, 19, 'wood_md') end
    for i = 0, 5 do c:px(5 + i, 20 + i, 'wood_md'); c:px(29 - i, 20 + i, 'wood_md') end
    c:rect(4, 34, 28, 1, 'paper_dk')
    for _, x in ipairs({ 7, 23 }) do
      win(c, x, 22, 7, 7, true)
      c:rect(x - 1, 30, 9, 2, 'wood'); c:hline(x - 1, 30, 9, 'oak')
      for k = 0, 3 do c:px(x + k * 2, 29, k % 2 == 0 and 'red' or 'gold'); c:px(x + k * 2 + 1, 29, 'green') end
    end
    door(c, 15, 25, 7, 12)
    c:rect(14, 36, 9, 2, 'gray_lt'); c:hline(14, 37, 9, 'gray')
    gable(c, 0, 35, 4, 19, 6, tiles, function(x, y) return y % 3 == 0 and 'wood' or 'oak' end)
    c:disc(18, 12, 2.2, 'ink'); c:disc(18, 12, 1.4, 'gold')
    pane(c, 17, 11, 2, 2)
  end
  local function cabin(c)                           -- 26x30: one-room log cabin
    chimney(c, 17, 3, 10)
    for y = 14, 29 do
      local r = (y - 14) % 3
      for x = 2, 23 do c:px(x, y, r == 0 and 'wood_dk' or (r == 1 and 'wood' or 'wood_md')) end
      if r == 1 then c:px(1, y, 'oak'); c:px(24, y, 'oak') end
    end
    door(c, 5, 18, 7, 12)
    win(c, 15, 18, 6, 6, true)
    c:rect(14, 25, 8, 1, 'wood_md')
    c:rect(4, 29, 9, 1, 'gray_lt')
    gable(c, 0, 25, 3, 15, 5, shingle, function(x, y) return y % 3 == 0 and 'wood_md' or 'wood' end)
    c:px(12, 9, 'ink'); c:px(13, 9, 'ink'); c:px(12, 10, 'ink'); c:px(13, 10, 'ink')
  end
  local function sleepWing(c, tall)                 -- 10 wide, left of the cottage: beds' extension
    if tall then
      c:rect(1, 14, 9, 23, 'paper')
      c:rect(1, 14, 9, 1, 'wood_md'); c:rect(1, 25, 9, 1, 'wood_md')
      c:vline(1, 14, 23, 'wood_md')
      win(c, 2, 17, 6, 6, true); win(c, 2, 28, 6, 6, true)
      gable(c, 0, 9, 7, 15, 3, tiles, function() return 'oak' end)
    else
      c:rect(1, 22, 9, 15, 'paper')
      c:vline(1, 22, 15, 'wood_md'); c:rect(1, 35, 9, 2, 'wood_md')
      win(c, 2, 26, 6, 6, true)
      leanRoof(c, 0, 9, 18, 22, 4, function(k, x, y) return tiles(k, x, y) end)
    end
  end
  local HOUSE = {
    { 26, 30, function(c) cabin(c) end },
    { 36, 38, function(c) cottage(c) end },
    { 44, 38, function(c) sleepWing(view(c, 0, 0, 10, 38), false); cottage(view(c, 8, 0, 36, 38)) end },
    { 44, 38, function(c) sleepWing(view(c, 0, 0, 10, 38), true); cottage(view(c, 8, 0, 36, 38)) end },
  }

  -- Warehouse ----------------------------------------------------------------------------------------
  local function bigBarn(c)                         -- 60x46 (map_warehouse)
    c:rect(2, 16, 56, 30, 'red')
    for x = 2, 57 do if x % 4 == 0 then c:vline(x, 16, 30, 'rust') end end
    c:rect(2, 16, 56, 2, 'paper'); c:rect(2, 16, 2, 30, 'paper'); c:rect(56, 16, 2, 30, 'paper')
    c:hline(2, 44, 56, 'gray_dk'); c:hline(2, 45, 56, 'ink')
    c:rect(20, 24, 20, 22, 'paper')
    for _, x in ipairs({ 22, 31 }) do
      c:rect(x, 26, 7, 19, 'rust')
      for i = 0, 18 do local t = math.floor(i * 6 / 18); c:px(x + t, 26 + i, 'paper'); c:px(x + 6 - t, 26 + i, 'paper') end
      c:frame(x, 26, 7, 19, 'paper')
    end
    c:vline(30, 26, 19, 'ink')
    win(c, 7, 26, 8, 7, true); win(c, 45, 26, 8, 7, true)
    c:rect(4, 37, 7, 7, 'oak'); c:frame(4, 37, 7, 7, 'wood_md'); c:px(5, 38, 'honey'); c:px(9, 42, 'wood')
    c:rect(49, 39, 6, 5, 'oak'); c:frame(49, 39, 6, 5, 'wood_md'); c:px(50, 40, 'honey')
    for y = 0, 17 do
      local half = y < 7 and (12 + y * 2.4) or (28.8 + (y - 7) * 0.2)
      half = math.min(30, half)
      for x = 0, 59 do
        local d = half - math.abs(x + 0.5 - 30)
        if d >= 0 then c:px(x, y, d < 1 and 'ink' or (d < 4 and slate(d, x, y) or (y % 2 == 0 and 'red' or 'rust'))) end
      end
    end
    for x = 0, 59 do if c:get(x, 0) ~= 0 then c:px(x, 0, 'ink') end end
    c:rect(26, 5, 8, 9, 'ink'); c:rect(27, 6, 6, 8, 'wood_md'); c:vline(30, 6, 8, 'wood_dk'); c:hline(27, 6, 6, 'oak')
    c:rect(29, 2, 2, 3, 'gray_dk')
  end
  local function smallBarn(c)                       -- 40x34: a shed with one door
    c:rect(2, 12, 36, 22, 'red')
    for x = 2, 37 do if x % 4 == 0 then c:vline(x, 12, 22, 'rust') end end
    c:rect(2, 12, 36, 1, 'paper'); c:rect(2, 12, 2, 22, 'paper'); c:rect(36, 12, 2, 22, 'paper')
    c:hline(2, 32, 36, 'gray_dk'); c:hline(2, 33, 36, 'ink')
    c:rect(13, 17, 14, 17, 'paper')
    c:rect(15, 19, 10, 14, 'rust')
    for i = 0, 13 do local t = math.floor(i * 9 / 13); c:px(15 + t, 19 + i, 'paper'); c:px(24 - t, 19 + i, 'paper') end
    c:frame(15, 19, 10, 14, 'paper')
    win(c, 5, 18, 6, 6, true)
    c:rect(30, 27, 5, 5, 'oak'); c:frame(30, 27, 5, 5, 'wood_md'); c:px(31, 28, 'honey')
    for y = 0, 13 do
      local half = y < 5 and (8 + y * 2.4) or (19.2 + (y - 5) * 0.2)
      half = math.min(20, half)
      for x = 0, 39 do
        local d = half - math.abs(x + 0.5 - 20)
        if d >= 0 then c:px(x, y, d < 1 and 'ink' or (d < 3 and slate(d, x, y) or (y % 2 == 0 and 'red' or 'rust'))) end
      end
    end
    for x = 0, 39 do if c:get(x, 0) ~= 0 then c:px(x, 0, 'ink') end end
    c:rect(18, 4, 4, 5, 'ink'); c:rect(19, 5, 2, 4, 'wood_md')
  end
  -- Open shelf lean-to (10 wide, 46 tall canvas): posts, two shelves of stock, slate roof sloping out.
  local function shelfBay(c, right, goods)
    local x0, x1 = right and 0 or 1, right and 8 or 9
    c:rect(x0, 24, 9, 21, 'wood_dk')
    for _, y in ipairs({ 32, 39 }) do c:hline(x0, y, 9, 'oak'); c:hline(x0, y + 1, 9, 'wood_md') end
    local outer = right and x1 or x0
    c:rect(outer - (right and 1 or 0), 22, 2, 23, 'oak'); c:vline(outer, 22, 23, 'honey')
    for k = 0, 1 do
      local gx = x0 + (right and 1 or 3) + k * 3
      if goods == 'crates' then c:rect(gx, 29, 3, 3, 'oak'); c:px(gx, 29, 'honey'); c:rect(gx, 36, 3, 3, k == 1 and 'wood' or 'oak')
      else c:disc(gx + 1.5, 30.5, 1.6, 'honey'); c:px(gx + 1, 30, 'oak'); c:rect(gx, 36, 3, 3, 'paper_dk'); c:px(gx + 1, 36, 'paper') end
    end
    c:hline(x0, 44, 9, 'gray_dk'); c:hline(x0, 45, 9, 'ink')
    if right then leanRoof(c, 9, 0, 18, 22, 4, slate) else leanRoof(c, 0, 9, 18, 22, 4, slate) end
  end
  local WAREHOUSE = {
    { 40, 34, function(c) smallBarn(c) end },
    { 60, 46, function(c) bigBarn(c) end },
    { 68, 46, function(c) shelfBay(view(c, 0, 0, 10, 46), false, 'crates'); bigBarn(view(c, 8, 0, 60, 46)) end },
    { 76, 46, function(c) shelfBay(view(c, 0, 0, 10, 46), false, 'crates'); bigBarn(view(c, 8, 0, 60, 46)); shelfBay(view(c, 66, 0, 10, 46), true, 'logs') end },
  }

  -- Workshop: n clapboard floors (n = 4 is map_workshop) ------------------------------------------------
  local function workshop(c, n)
    local H = 20 + 17 * n
    c:rect(6, 4, 5, 14, 'gray'); c:vline(6, 4, 14, 'gray_lt'); c:vline(10, 4, 14, 'gray_dk')
    c:rect(5, 3, 7, 2, 'gray_dk'); c:hline(5, 3, 7, 'gray_lt')
    for y = 18, H - 1 do for x = 2, 43 do c:px(x, y, clap(x, y)) end end
    c:rect(2, 18, 2, H - 18, 'wood_md'); c:rect(42, 18, 2, H - 18, 'wood_md')
    for f = 0, n - 1 do
      local base = H - 1 - f * 17
      c:hline(2, base - 16, 42, 'wood_md'); c:hline(2, base - 15, 42, 'honey')
      if f > 0 then win(c, 8, base - 12, 8, 8, true); win(c, 30, base - 12, 8, 8, true) end
    end
    door(c, 19, H - 13, 8, 13)
    win(c, 6, H - 12, 8, 7, true); win(c, 32, H - 12, 8, 7, true)
    c:rect(15, H - 18, 16, 4, 'oak'); c:hline(15, H - 18, 16, 'honey'); c:hline(15, H - 15, 16, 'wood')
    c:rect(20, H - 17, 6, 1, 'gray_lt'); c:rect(22, H - 16, 2, 1, 'wood_md')
    c:hline(2, H - 2, 42, 'gray_dk'); c:hline(2, H - 1, 42, 'ink')
    gable(c, 0, 45, 0, 19, 6, tiles, clap)
    c:disc(23, 11, 3.2, 'ink'); c:disc(23, 11, 2.3, 'blue'); c:px(22, 10, 'cream')
    pane(c, 21, 9, 5, 5)
  end

  -- Sawmill --------------------------------------------------------------------------------------------
  local function sawHall(c, blade)                   -- 44x50: the hall (map_sawmill without its shed)
    for y = 16, 49 do for x = 2, 41 do c:px(x, y, vplank(x)) end end
    c:rect(2, 16, 40, 1, 'wood_dk')
    win(c, 6, 26, 7, 7, true); win(c, 30, 26, 7, 7, true)
    c:rect(15, 30, 12, 20, 'ink'); c:rect(16, 31, 10, 19, 'wood')
    for y = 33, 48, 4 do c:hline(16, y, 10, 'wood_md') end
    c:hline(13, 29, 16, 'gray_dk')
    c:hline(2, 48, 40, 'gray_dk'); c:hline(0, 49, 44, 'ink')
    gable(c, 0, 43, 0, 17, 5, slate, function(x) return vplank(x + 1) end)
    c:disc(22, 9, 5.2, 'ink'); c:disc(22, 9, 4.3, 'oak'); c:disc(22, 9, 3.3, 'wood_md')
  end
  local function logShed(c)                          -- 18 wide, right of the hall: log pile + second saw
    c:rect(0, 26, 18, 24, 'wood_dk')
    for _, x in ipairs({ 1, 16 }) do c:rect(x, 24, 2, 26, 'oak'); c:vline(x, 24, 26, 'honey') end
    for row = 0, 1 do
      for k = 0, 2 - row do
        local lx, ly = 5 + k * 4 + row * 2, 46 - row * 4
        c:disc(lx, ly, 2.1, 'honey'); c:px(lx, ly, 'oak'); c:px(lx - 1, ly - 1, 'cream')
      end
    end
    c:rect(4, 36, 11, 2, 'gray'); c:hline(4, 36, 11, 'gray_lt')     -- saw table under the blade
    for y = 18, 25 do for x = -2, 19 do
      local s = math.floor((x + 2) * 6 / 21)
      if y >= 18 + s and y <= 20 + s then c:px(x, y, (x % 3 == 0) and 'gray_dk' or 'gray') end
    end end
  end
  local function sawShed(c)                          -- 12 wide, left of the hall: open shed with a saw
    c:rect(1, 28, 11, 22, 'wood_dk')
    c:rect(1, 26, 2, 24, 'oak'); c:vline(1, 26, 24, 'honey')
    c:rect(2, 39, 9, 2, 'gray'); c:hline(2, 39, 9, 'gray_lt')
    c:rect(3, 41, 2, 8, 'gray_dk'); c:rect(8, 41, 2, 8, 'gray_dk')
    c:hline(0, 49, 12, 'ink')
    leanRoof(c, 0, 11, 20, 25, 3, slate)
  end
  local function smallHall(c)                        -- 36x40: an empty shed waiting for its first saw
    for y = 14, 39 do for x = 2, 33 do c:px(x, y, vplank(x)) end end
    c:rect(2, 14, 32, 1, 'wood_dk')
    win(c, 5, 22, 6, 6, true)
    c:rect(16, 22, 12, 18, 'ink'); c:rect(17, 23, 10, 17, 'wood')
    for y = 25, 38, 4 do c:hline(17, y, 10, 'wood_md') end
    c:hline(2, 38, 32, 'gray_dk'); c:hline(0, 39, 36, 'ink')
    gable(c, 0, 35, 0, 15, 5, slate, function(x) return vplank(x + 1) end)
    c:disc(18, 8, 4.2, 'ink'); c:disc(18, 8, 3.3, 'oak'); c:disc(18, 8, 2.3, 'wood_md')
  end
  local SAWMILL = {
    { 36, 40, function(c) smallHall(c) end },
    { 44, 50, function(c) sawHall(c) end },
    { 60, 50, function(c) logShed(view(c, 40, 0, 20, 50)); sawHall(view(c, 0, 0, 44, 50)) end },
    { 70, 50, function(c) sawShed(view(c, 0, 0, 12, 50)); logShed(view(c, 50, 0, 20, 50)); sawHall(view(c, 10, 0, 44, 50)) end },
  }

  local STAGED = {}
  for i, s in ipairs(HOUSE) do STAGED[#STAGED + 1] = { 'map_house_' .. (i - 1), s[1], s[2], s[3], 'House stage ' .. (i - 1) } end
  for i, s in ipairs(WAREHOUSE) do STAGED[#STAGED + 1] = { 'map_warehouse_' .. (i - 1), s[1], s[2], s[3], 'Warehouse stage ' .. (i - 1) } end
  for n = 1, 4 do STAGED[#STAGED + 1] = { 'map_workshop_' .. n, 46, 20 + 17 * n, function(c) workshop(c, n) end, 'Workshop with ' .. n .. ' floor(s)' } end
  for i, s in ipairs(SAWMILL) do STAGED[#STAGED + 1] = { 'map_sawmill_' .. (i - 1), s[1], s[2], s[3], 'Sawmill stage ' .. (i - 1) .. ' (saws)' } end
  local STAGE_DESC = {
    map_house_0 = 'House stage 0: log cabin', map_house_1 = 'House stage 1: cottage', map_house_2 = 'House stage 2: cottage + sleeping wing', map_house_3 = 'House stage 3: two-storey sleeping wing',
    map_warehouse_0 = 'Warehouse stage 0: small shed-barn', map_warehouse_1 = 'Warehouse stage 1: big barn', map_warehouse_2 = 'Warehouse stage 2: + left shelf lean-to', map_warehouse_3 = 'Warehouse stage 3: + right shelf lean-to',
    map_sawmill_0 = 'Sawmill stage 0: empty shed (no saw yet)', map_sawmill_1 = 'Sawmill stage 1: hall with the first saw', map_sawmill_2 = 'Sawmill stage 2: + log shed with a second saw', map_sawmill_3 = 'Sawmill stage 3: + open saw shed (third saw)',
  }
  local function stageDraw(draw)
    return function(c) draw(c); c:outline('ink') end
  end
  for _, s in ipairs(STAGED) do
    local name, w, h, draw = s[1], s[2], s[3], s[4]
    add('map_stage', name, w, h, nil, STAGE_DESC[name] or s[5], stageDraw(draw))
    add('map_stage', name .. '_lit', w, h, nil, 'Night window glass over ' .. name, function(c)
      panes = {}
      draw(c)
      local list = panes
      panes = nil
      c:rect(0, 0, w, h, '.')
      for _, p in ipairs(list) do
        c:rect(p[1], p[2], p[3], p[4], 'gold')
        c:hline(p[1], p[2] + p[4] - 1, p[3], 'honey')
        c:px(p[1], p[2], 'cream')
      end
    end)
  end

  -- Land (tile horizontally) ---------------------------------------------------------------------
  add('map_land', 'map_grass', 16, 10, nil, 'Grass edge: tufts on top, lit blades, dark drips (tiles horizontally)', function(c)
    local tuft = { 2, 0, 1, 0, 0, 2, 0, 1, 0, 0, 1, 2, 0, 0, 1, 0 }
    for x = 0, 15 do
      for y = 3 - tuft[x + 1], 2 do c:px(x, y, 'green_lt') end
      for y = 3, 7 do c:px(x, y, 'green') end
      if (x * 7) % 5 == 0 then c:px(x, 4, 'green_lt') end
      if (x * 3) % 4 == 1 then c:px(x, 6, 'green_dk') end
      c:px(x, 8, 'green_dk')
      if x % 5 ~= 2 then c:px(x, 9, 'green_xd') end
    end
    c:px(5, 5, 'gold'); c:px(12, 4, 'cream')              -- little flowers
  end)
  add('map_land', 'map_path', 16, 8, nil, 'Cobbled road (tiles horizontally)', function(c)
    c:rect(0, 0, 16, 8, 'paper_dk')
    local stones = { { 0, 1, 5, 3 }, { 6, 0, 4, 3 }, { 11, 1, 5, 3 }, { 2, 4, 5, 3 }, { 8, 4, 5, 3 }, { 14, 4, 2, 3 } }
    for _, s in ipairs(stones) do
      c:rect(s[1], s[2], s[3], s[4], 'gray_lt'); c:hline(s[1], s[2] + s[4] - 1, s[3], 'gray'); c:px(s[1], s[2], 'steel')
    end
    c:hline(0, 7, 16, 'wood_lt')
  end)
  add('map_land', 'map_soil', 16, 16, nil, 'Soil with pebbles and roots (tiles both ways)', function(c)
    c:rect(0, 0, 16, 16, 'wood_md')
    for _, p in ipairs({ { 2, 2 }, { 9, 1 }, { 13, 5 }, { 5, 7 }, { 11, 10 }, { 1, 12 }, { 7, 14 }, { 14, 14 } }) do c:px(p[1], p[2], 'wood_dk') end
    for _, p in ipairs({ { 4, 3 }, { 12, 8 }, { 3, 11 } }) do c:rect(p[1], p[2], 2, 1, 'gray'); c:px(p[1], p[2], 'gray_lt') end
    for _, p in ipairs({ { 7, 4 }, { 15, 2 }, { 9, 12 } }) do c:px(p[1], p[2], 'wood') end
    c:hline(6, 9, 3, 'plum'); c:px(9, 10, 'plum')
  end)
  add('map_land', 'map_fence', 12, 9, nil, 'Picket fence (tiles horizontally)', function(c)
    for _, x in ipairs({ 1, 7 }) do
      c:rect(x, 1, 3, 8, 'paper'); c:px(x + 1, 0, 'paper'); c:vline(x + 2, 1, 8, 'paper_dk')
    end
    c:hline(0, 3, 12, 'paper_dk'); c:hline(0, 6, 12, 'paper_dk')
    c:outline('ink')
  end)
  add('map_land', 'map_bush', 16, 9, nil, 'Round bush with berries', function(c)
    c:ellipse(5, 5, 4.5, 3.8, 'green_dk'); c:ellipse(11, 5, 4.5, 3.8, 'green_dk')
    c:ellipse(5, 4.5, 3.6, 3, 'green'); c:ellipse(11, 4.5, 3.6, 3, 'green')
    c:px(4, 3, 'green_lt'); c:px(10, 2, 'green_lt'); c:px(11, 3, 'green_lt')
    c:px(7, 5, 'red'); c:px(13, 6, 'red')
    c:outline('ink')
  end)
  add('map_land', 'map_flowers', 12, 5, nil, 'Flower patch', function(c)
    for i, col in ipairs({ 'red', 'gold', 'cream', 'red', 'gold' }) do
      local x = (i - 1) * 2 + 1 + (i % 2)
      c:vline(x, 2, 3, 'green'); c:px(x, 1, col); c:px(x - 1, 2, 'green_lt')
    end
  end)
  add('map_land', 'map_rock', 10, 6, nil, 'Mossy rock', function(c)
    c:ellipse(5, 3.5, 4.3, 2.6, 'gray'); c:hline(3, 1, 4, 'gray_lt'); c:px(2, 2, 'gray_lt')
    c:hline(5, 1, 3, 'green'); c:px(7, 2, 'green_dk'); c:hline(2, 5, 6, 'gray_dk')
    c:outline('ink')
  end)

  -- Sky ------------------------------------------------------------------------------------------
  add('map_sky', 'map_sun', 22, 22, nil, 'Sun with rays', function(c)
    for i = 0, 7 do
      local a = i * math.pi / 4
      for r = 8.5, 10.5 do c:px(math.floor(11 + math.cos(a) * r), math.floor(11 + math.sin(a) * r), 'gold') end
    end
    c:disc(11, 11, 6.6, 'orange'); c:disc(11, 11, 5.6, 'gold'); c:disc(10, 10, 3, 'cream'); c:px(8, 8, 'paper_lt')
  end)
  add('map_sky', 'map_sun_big', 36, 36, nil, 'Sky sun: shaded disc with long and short rays (the game tints it orange near the horizon)', function(c)
    local cx, cy = 18, 18
    for i = 0, 15 do
      local a = i * math.pi / 8
      local r0, r1 = 13, (i % 2 == 0) and 17.2 or 15.2
      for r = r0, r1, 0.5 do c:px(math.floor(cx + math.cos(a) * r), math.floor(cy + math.sin(a) * r), (r > r1 - 1) and 'orange' or 'gold') end
    end
    c:disc(cx, cy, 11.4, 'orange')
    c:disc(cx, cy, 10.4, 'gold')
    for y = 0, 35 do for x = 0, 35 do                      -- warmer lower-right crescent
      local d = (x - cx) ^ 2 + (y - cy) ^ 2
      if d < 10.4 ^ 2 and (x - cx) + (y - cy) > 7 then c:px(x, y, 'honey') end
    end end
    c:disc(cx - 3, cy - 3, 5.2, 'cream')
    c:disc(cx - 4, cy - 4, 2.6, 'paper_lt')
  end)
  -- Distant village on the hills (sits in front of the mountains, its base hidden by the far hills):
  -- cottages with pitched roofs, a church steeple and a windmill. Drawn in blues like the mountains
  -- and tinted the same way; the _lit frame holds only the windows that glow at night.
  local SKY_BLD = {
    { 2, 10, 7 }, { 13, 8, 6 }, { 23, 12, 9, 'barn' }, { 37, 9, 8 }, { 47, 8, 14, 'church' },
    { 57, 10, 7 }, { 69, 7, 6 }, { 78, 6, 12, 'mill' }, { 87, 8, 6 },
  }
  local function skyline(c, lit)
    for bi, b in ipairs(SKY_BLD) do
      local x0, w, h, kind = b[1], b[2], b[3], b[4]
      local top = 39 - h
      local cx = x0 + w // 2
      if not lit then
        c:rect(x0, top, w, h + 1, 'blue'); c:vline(x0 + w - 1, top, h + 1, 'blue_dk')
        if kind == 'church' then
          -- Steeple over the nave: tower, pointed spire, a tiny cross.
          c:rect(cx - 2, top - 8, 4, 8, 'blue'); c:vline(cx + 1, top - 8, 8, 'blue_dk')
          for k = 1, 7 do c:hline(cx - 2 + k // 3, top - 8 - k, 4 - 2 * (k // 3), 'blue_dk') end
          c:vline(cx - 1, top - 18, 3, 'blue_lt'); c:hline(cx - 2, top - 17, 3, 'blue_lt')
        elseif kind == 'mill' then
          -- Windmill: tapered tower with four sails.
          c:hline(x0 - 1, top, w + 2, 'blue_dk')
          for k = 0, 5 do c:px(cx - 4 + k, top - 6 + k, 'blue_lt'); c:px(cx + 4 - k, top - 6 + k, 'blue_lt') end
        end
        if kind ~= 'mill' then
          -- Pitched roof, lit on the left.
          local rh = (w + 1) // 2
          for k = 0, rh - 1 do
            for x = x0 + k, x0 + w - 1 - k do c:px(x, top - rh + k + 1, x < cx and 'blue_lt' or 'blue_dk') end
          end
        end
        if kind == 'barn' then c:rect(cx - 1, 35, 3, 4, 'blue_dk') end
      end
      -- A window or two per house: pale by day, a scattered few glow at night.
      for x = x0 + 2, x0 + w - 3, 3 do
        local y = top + 2 + (bi % 2)
        local hsh = (x * 7 + bi * 5) % 5
        if lit and hsh < 3 then c:px(x, y, (hsh == 0) and 'honey' or 'gold') end
        if not lit and hsh == 4 then c:px(x, y, 'blue_lt') end
      end
    end
  end
  add('map_sky', 'map_skyline', 96, 40, nil, 'Distant village on the hills: cottages, church steeple, windmill (tinted like the mountains)', function(c) skyline(c, false) end)
  add('map_sky', 'map_skyline_lit', 96, 40, nil, 'Distant village windows, lit at night (over map_skyline)', function(c) skyline(c, true) end)
  add('map_sky', 'map_moon', 16, 16, nil, 'Crescent moon', function(c)
    c:disc(8, 8, 6.4, 'paper')
    for y = 0, 15 do for x = 0, 15 do if (x - 11) ^ 2 + (y - 6) ^ 2 < 30 then c:px(x, y, '.') end end end
    c:px(4, 9, 'paper_dk'); c:px(5, 12, 'paper_dk'); c:px(3, 6, 'paper_lt')
  end)
  add('map_sky', 'map_mountains', 96, 44, nil, 'Distant snowy mountains (tiles horizontally; tinted by the time of day)', function(c)
    local peaks = { { 14, 4 }, { 40, 12 }, { 62, 1 }, { 84, 9 } }   -- x, top y (all wrap at 96)
    for x = 0, 95 do
      local top = 44
      for _, p in ipairs(peaks) do
        for _, off in ipairs({ -96, 0, 96 }) do
          local d = math.abs(x - (p[1] + off))
          top = math.min(top, p[2] + math.floor(d * 0.9))
        end
      end
      for y = top, 43 do
        local col = 'blue_lt'
        if y < top + 4 and top < 18 then col = 'paper' elseif y < top + 6 and top < 18 then col = 'steel' end
        if (x + y) % 7 == 0 and y > top + 6 then col = 'blue' end
        c:px(x, y, col)
      end
    end
  end)
  add('map_sky', 'map_hills_far', 64, 22, nil, 'Far hills (tiles horizontally; tinted by the time of day)', function(c)
    for x = 0, 63 do
      local h = 10 + math.floor(5 * math.sin(x * math.pi / 32) + 3 * math.sin(x * math.pi / 16 + 1))
      for y = 21 - h, 21 do c:px(x, y, y == 21 - h and 'green_lt' or 'green') end
    end
  end)
  add('map_sky', 'map_hills_near', 64, 26, nil, 'Near hills with a pine line (tiles horizontally)', function(c)
    for x = 0, 63 do
      local h = 8 + math.floor(4 * math.sin(x * math.pi / 32 + 2))
      for y = 25 - h, 25 do c:px(x, y, y == 25 - h and 'green' or 'green_dk') end
    end
    for i = 0, 7 do
      local px = i * 8 + (i % 2) * 3
      local base = 25 - (8 + math.floor(4 * math.sin(px * math.pi / 32 + 2)))
      local th = 8 + (i % 3) * 2
      for y = 0, th do
        local half = math.floor(y / 2.4)
        for x = px - half, px + half do c:px(x % 64, base - th + y, 'green_xd') end
      end
    end
  end)
  -- Weather ---------------------------------------------------------------------------------------
  -- Clouds are drawn light and tinted in game (white by day, gray in rain, dark in hail, pale in snow).
  local function puffs(c, list, body, shade, lit)
    for _, d in ipairs(list) do c:disc(d[1], d[2], d[3], body) end
    for _, d in ipairs(list) do c:disc(d[1] - 1, d[2] - 1, d[3] * 0.55, lit) end
    for y = 0, c.h - 1 do for x = 0, c.w - 1 do
      if c:get(x, y) ~= 0 and (y >= c.h - 4) then c:px(x, y, shade) end
    end end
  end
  add('map_wx', 'map_cloud_big', 48, 20, nil, 'Heavy cumulus (tinted by weather)', function(c)
    puffs(c, { { 9, 13, 6 }, { 18, 9, 8 }, { 29, 8, 8.5 }, { 39, 12, 6.5 }, { 24, 14, 6 } }, 'cream', 'paper', 'paper_lt')
    c:rect(4, 13, 40, 5, 'cream'); c:hline(5, 18, 38, 'paper_dk'); c:hline(7, 19, 34, 'paper_dk')
  end)
  add('map_wx', 'map_overcast', 64, 26, nil, 'Overcast cloud sheet with a lumpy underside (tiles horizontally; tinted)', function(c)
    c:rect(0, 0, 64, 14, 'cream')
    for x = 0, 63 do
      local h = 14 + math.floor(4 + 3 * math.sin(x * math.pi / 16) + 2 * math.sin(x * math.pi / 8 + 1))
      for y = 14, h do c:px(x, y, y >= h - 1 and 'paper_dk' or 'cream') end
      if (x * 5) % 7 == 0 then c:px(x, 6 + (x % 5), 'paper') end
    end
    for x = 0, 63, 2 do c:px(x, 0, 'paper') end
  end)
  add('map_wx', 'map_snow_ground', 16, 10, nil, 'Snow over the grass edge (tiles horizontally; fades in with snow cover)', function(c)
    local top = { 1, 0, 1, 1, 0, 1, 2, 1, 0, 1, 1, 0, 1, 2, 1, 1 }
    for x = 0, 15 do
      for y = top[x + 1], 7 do c:px(x, y, y == top[x + 1] and 'paper_lt' or 'cream') end
      if x % 4 == 1 then c:px(x, 4, 'steel') end
      if x % 5 ~= 3 then c:px(x, 8, 'steel') end
    end
  end)
  add('map_wx', 'map_puddle', 16, 4, nil, 'Puddle on the road (fades in when wet)', function(c)
    c:rect(2, 1, 12, 2, 'blue_lt'); c:hline(4, 0, 8, 'blue_lt'); c:hline(4, 3, 8, 'blue_lt')
    c:hline(5, 1, 4, 'steel'); c:px(11, 2, 'blue')
  end)
  -- Weather icons for the Day card (shown at 2/3 like the small sun).
  local function iconCloud(c, oy, col, shade)
    for _, d in ipairs({ { 6, 7 + oy, 3.6 }, { 11, 5 + oy, 4.6 }, { 15, 8 + oy, 3.2 } }) do c:disc(d[1], d[2], d[3], col) end
    c:rect(4, 8 + oy, 13, 3, col); c:hline(4, 10 + oy, 13, shade)
  end
  add('map_wx', 'wx_cloud', 22, 22, nil, 'Day card icon: cloudy (sun peeking out)', function(c)
    c:disc(14, 6, 4.4, 'gold'); c:disc(13, 5, 2, 'cream')
    iconCloud(c, 6, 'paper_lt', 'gray_lt')
    c:outline('ink')
  end)
  add('map_wx', 'wx_rain', 22, 22, nil, 'Day card icon: rain', function(c)
    iconCloud(c, 2, 'gray_lt', 'gray')
    for _, x in ipairs({ 6, 10, 14 }) do c:px(x, 15, 'blue_lt'); c:px(x - 1, 17, 'blue_lt'); c:px(x, 19, 'blue_lt') end
    c:outline('ink')
  end)
  add('map_wx', 'wx_hail', 22, 22, nil, 'Day card icon: hail and lightning', function(c)
    iconCloud(c, 2, 'gray', 'gray_dk')
    for _, p in ipairs({ { 6, 16 }, { 14, 17 }, { 8, 19 } }) do c:rect(p[1], p[2], 2, 2, 'steel') end
    c:px(11, 14, 'gold'); c:px(10, 15, 'gold'); c:px(11, 16, 'gold'); c:px(10, 17, 'gold')
    c:outline('ink')
  end)
  add('map_wx', 'wx_snow', 22, 22, nil, 'Day card icon: snow', function(c)
    iconCloud(c, 2, 'paper_lt', 'steel')
    for _, p in ipairs({ { 6, 16 }, { 11, 18 }, { 15, 15 } }) do
      c:px(p[1], p[2], 'paper_lt'); c:px(p[1] - 1, p[2], 'steel'); c:px(p[1] + 1, p[2], 'steel'); c:px(p[1], p[2] - 1, 'steel'); c:px(p[1], p[2] + 1, 'steel')
    end
    c:outline('ink')
  end)

  -- Snow caps: for each building / tree, snow on every surface that faces the sky (the topmost
  -- pixel of each column), drawn over the sprite. Derived from the sprite itself, so it always fits.
  local byName = {}
  for _, e in ipairs(A) do byName[e.name] = e end
  local snowNames = { 'map_house', 'map_warehouse', 'map_workshop', 'map_sawmill', 'map_pine', 'map_pine_s' }
  for _, s in ipairs(STAGED) do snowNames[#snowNames + 1] = s[1] end
  for _, name in ipairs(snowNames) do
    local e = byName[name]
    add('map_snow', name .. '_snow', e.w, e.h, nil, 'Snow cap over ' .. name .. ' (fades in with snow cover)', function(c)
      e.draw(c)
      -- Every opaque pixel with sky above it (roof slopes, chimney tops, sills, tree tiers).
      local caps = {}
      for y = 0, e.h - 4 do for x = 0, e.w - 1 do
        if c:get(x, y) ~= 0 and (y == 0 or c:get(x, y - 1) == 0) then caps[#caps + 1] = { x, y } end
      end end
      c:rect(0, 0, e.w, e.h, '.')
      for _, p in ipairs(caps) do
        local x, y = p[1], p[2]
        c:px(x, y - 1, 'paper_lt'); c:px(x, y, 'paper_lt'); c:px(x, y + 1, 'cream')
        if (x + y) % 3 == 0 then c:px(x, y + 2, 'steel') end
      end
    end)
  end
  return A
end
