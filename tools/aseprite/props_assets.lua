-- Scene props drawn at the workers' pixel size (shown at 2x in game, INSIDE_SCALE).
-- First set: the sawmill (building shell, saw bench + spinning blade, sky decor).
-- Tiles (wall, post, beam, floor) repeat seamlessly; the game draws them as TileSprites.
return function(W)
  local A = {}
  local function add(group, name, w, h, slice, desc, draw)
    A[#A + 1] = { group = group, name = name, w = w, h = h, slice = slice, desc = desc, draw = draw }
  end

  -- Building shell ----------------------------------------------------------------------------
  add('shell', 'prop_wall_planks', 16, 16, nil, 'Back wall tile: vertical planks (tiles both ways)', function(c)
    for p = 0, 3 do
      local x = p * 4
      c:rect(x, 0, 4, 16, 'wood_md')
      c:vline(x, 0, 16, 'plum')                         -- seam
      c:vline(x + 1, 0, 16, p % 2 == 0 and 'wood' or 'wood_md') -- lit edge on every other plank
      c:px(x + 2, 3 + p * 3 % 16, 'wood_dk'); c:px(x + 2, (9 + p * 5) % 16, 'wood_dk') -- grain
    end
    c:px(2, 1, 'plum'); c:px(10, 1, 'plum')               -- nail heads
  end)
  add('shell', 'prop_post', 6, 16, nil, 'Timber post tile (tiles vertically)', function(c)
    for x, col in ipairs({ 'ink', 'oak', 'oak', 'wood', 'wood_md', 'ink' }) do c:vline(x - 1, 0, 16, col) end
    c:px(3, 9, 'wood_md'); c:px(2, 10, 'wood')            -- knot
  end)
  add('shell', 'prop_beam', 16, 6, nil, 'Ceiling beam tile (tiles horizontally)', function(c)
    for y, col in ipairs({ 'ink', 'honey', 'oak', 'wood', 'wood_md', 'ink' }) do c:hline(0, y - 1, 16, col) end
    c:px(7, 2, 'gray_lt'); c:px(7, 3, 'gray')              -- bolt
  end)
  add('shell', 'prop_floor', 16, 3, nil, 'Floor boards edge (tiles horizontally)', function(c)
    c:hline(0, 0, 16, 'honey'); c:hline(0, 1, 16, 'oak'); c:hline(0, 2, 16, 'wood_md')
    c:px(5, 1, 'wood'); c:px(13, 1, 'wood')               -- board joints
  end)
  add('shell', 'prop_window', 14, 16, nil, 'Window with daylight', function(c)
    c:rect(1, 1, 12, 13, 'oak')
    c:rect(2, 2, 10, 11, 'blue_lt')
    c:vline(6, 2, 11, 'oak'); c:vline(7, 2, 11, 'wood'); c:hline(2, 7, 10, 'oak')
    for _, p in ipairs({ { 3, 3 }, { 4, 3 }, { 3, 4 }, { 8, 3 }, { 9, 3 }, { 8, 4 }, { 3, 8 }, { 8, 8 } }) do c:px(p[1], p[2], 'cream') end
    c:frame(0, 0, 14, 15, 'ink')
    c:hline(0, 14, 14, 'honey'); c:hline(0, 15, 14, 'ink')  -- sill
  end)
  -- Gable roof seen from the front: trim(d, x, y) colors the band d px inside the roof edge,
  -- gable(x, y) the wall under it.
  local function gableRoof(c, trim, gable, band)
    band = band or 6
    local cx = 88
    for y = 0, 35 do
      local half = 4 + y * 2.4
      for x = 0, 175 do
        local d = half - math.abs(x + 0.5 - cx)
        if d >= 0 then c:px(x, y, d < 1 and 'ink' or (d < band and trim(d, x, y) or gable(x, y))) end
      end
    end
    c:hline(0, 35, 176, 'ink')
  end
  add('shell', 'prop_roof_gable', 176, 36, nil, 'Sawmill roof: slate trim, vertical plank gable, round vent', function(c)
    gableRoof(c, function(d) return d < 3 and 'gray' or (d < 5 and 'gray_dk' or 'ink') end,
      function(x) local px = x % 6; return px == 0 and 'wood_md' or (px == 1 and 'honey' or 'oak') end)
    c:disc(88, 12, 4.6, 'ink'); c:disc(88, 12, 3.6, 'ui_dark')
    for _, y in ipairs({ 10, 12, 14 }) do c:hline(85, y, 6, 'wood') end
  end)
  add('shell', 'prop_roof_ws', 176, 36, nil, 'Workshop roof: red clay tile trim, clapboard gable, round window', function(c)
    gableRoof(c, function(d, x, y)
      if d >= 11 then return 'ink' end
      if d >= 10 then return 'plum' end
      local scallop = (x + (math.floor(y / 2) % 2) * 3) % 6 == 0 or y % 2 == 1 and d > 3 and (x % 6 == 3)
      return d < 2.5 and 'orange' or (scallop and 'rust' or 'red')
    end, function(_, y) local r = y % 4; return r == 0 and 'honey' or (r == 3 and 'wood' or 'oak') end, 12)
    c:disc(88, 12, 5.2, 'ink'); c:disc(88, 12, 4.2, 'oak'); c:disc(88, 12, 3.2, 'blue_lt')
    c:vline(88, 9, 7, 'oak'); c:hline(85, 12, 7, 'oak')
    c:px(86, 10, 'cream'); c:px(86, 11, 'cream')
  end)
  add('shell', 'prop_sign', 16, 12, { 4, 4, 4, 4 }, 'Hanging name board (9-slice), text drawn on top', function(c)
    c:rect(1, 1, 14, 10, 'oak')
    c:hline(1, 1, 14, 'honey'); c:hline(1, 9, 14, 'wood'); c:hline(1, 10, 14, 'wood_md')
    c:frame(0, 0, 16, 12, 'ink', true)
    c:px(2, 2, 'gray_lt'); c:px(13, 2, 'gray_lt')          -- nails
  end)

  -- Workshop shell ----------------------------------------------------------------------------
  add('shell', 'prop_ws_wall', 16, 16, nil, 'Workshop wall tile: horizontal clapboards, staggered joints (tiles both ways)', function(c)
    for b = 0, 3 do
      local y = b * 4
      c:hline(0, y, 16, 'wood'); c:hline(0, y + 1, 16, 'wood_md'); c:hline(0, y + 2, 16, 'wood_md'); c:hline(0, y + 3, 16, 'wood_dk')
      local j = (b * 5 + 3) % 16
      c:vline(j, y, 3, 'wood_dk')
      c:px((b * 7 + 9) % 16, y + 2, 'wood_dk')
    end
  end)
  add('shell', 'prop_ws_wainscot', 16, 12, nil, 'Workshop lower wall: rail + dark beadboard (tiles horizontally)', function(c)
    c:hline(0, 0, 16, 'ink'); c:hline(0, 1, 16, 'honey'); c:hline(0, 2, 16, 'oak'); c:hline(0, 3, 16, 'plum')
    for y = 4, 11 do for x = 0, 15 do
      local k = x % 4
      c:px(x, y, k == 0 and 'plum' or (k == 1 and 'wood_md' or 'wood_dk'))
    end end
  end)
  add('shell', 'prop_ws_shelf', 32, 12, nil, 'Long wall shelf with jars, paint can, offcuts, box (tiles horizontally)', function(c)
    -- jar
    c:rect(2, 2, 4, 4, 'blue_lt'); c:hline(2, 1, 4, 'gray'); c:px(3, 3, 'paper_lt'); c:hline(2, 5, 4, 'blue')
    -- paint can
    c:rect(9, 2, 5, 4, 'red'); c:hline(9, 2, 5, 'gray_lt'); c:vline(13, 3, 3, 'rust'); c:px(10, 4, 'paper')
    -- offcuts
    c:rect(17, 4, 6, 2, 'honey'); c:hline(17, 5, 6, 'oak'); c:rect(18, 2, 4, 2, 'oak'); c:hline(18, 2, 4, 'honey')
    -- box
    c:rect(25, 1, 5, 5, 'oak'); c:hline(25, 1, 5, 'honey'); c:vline(29, 2, 4, 'wood'); c:hline(26, 3, 3, 'wood')
    -- brackets
    for _, bx in ipairs({ 6, 25 }) do c:px(bx, 9, 'wood_md'); c:px(bx + 1, 9, 'wood_md'); c:px(bx, 10, 'wood_md') end
    c:outline('ink')
    c:hline(0, 6, 32, 'honey'); c:hline(0, 7, 32, 'oak'); c:hline(0, 8, 32, 'ink')
  end)
  add('shell', 'prop_ladder', 12, 8, nil, 'Ladder tile (tiles vertically)', function(c)
    for _, x in ipairs({ 1, 9 }) do c:vline(x - 1, 0, 8, 'ink'); c:vline(x, 0, 8, 'honey'); c:vline(x + 1, 0, 8, 'wood'); c:vline(x + 2, 0, 8, 'ink') end
    c:hline(3, 2, 6, 'ink'); c:hline(3, 3, 6, 'honey'); c:hline(3, 4, 6, 'wood'); c:hline(3, 5, 6, 'ink')
  end)
  add('shell', 'prop_scaffold', 16, 16, nil, 'Scaffolding over an unbuilt floor (tiles both ways, see-through)', function(c)
    for y = 0, 15 do
      local x = 15 - math.floor(y * 13 / 11)
      if y <= 11 then c:px(x, y, 'wood'); c:px(x + 1, y, 'wood_md') end
    end
    c:vline(0, 0, 16, 'oak'); c:vline(1, 0, 16, 'wood'); c:vline(2, 0, 16, 'ink')
    c:hline(0, 12, 16, 'honey'); c:hline(0, 13, 16, 'oak'); c:hline(0, 14, 16, 'wood_md'); c:hline(0, 15, 16, 'ink')
  end)
  add('shell', 'prop_tape', 12, 4, nil, 'Caution tape (tiles horizontally)', function(c)
    c:hline(0, 0, 12, 'ink'); c:hline(0, 3, 12, 'ink')
    for y = 1, 2 do for x = 0, 11 do c:px(x, y, ((x + y) % 6 < 3) and 'gold' or 'ink') end end
  end)
  add('shell', 'prop_door', 8, 20, nil, 'Side doorway: frame and dark opening', function(c)
    c:rect(0, 0, 8, 20, 'ui_dark')
    c:hline(0, 0, 8, 'honey'); c:hline(0, 1, 8, 'wood')
    c:vline(6, 2, 18, 'oak'); c:vline(7, 2, 18, 'wood')
    c:hline(0, 19, 6, 'wood_md')
  end)

  -- Workshop stations --------------------------------------------------------------------------
  add('machine', 'prop_ws_bench', 40, 22, nil, 'Part bench: pegboard rack with tools, worktop, drawer, vise', function(c)
    -- rack
    c:rect(4, 0, 32, 9, 'wood_lt')
    for y = 1, 8, 3 do for x = 6, 34, 3 do c:px(x, y, 'wood') end end
    c:rect(8, 2, 5, 2, 'gray_lt'); c:hline(8, 2, 5, 'steel'); c:rect(10, 4, 1, 4, 'honey')        -- hammer
    for y = 2, 6 do c:hline(16, y, 2 + (y - 2) * 2, 'steel') end; c:rect(26, 2, 2, 4, 'oak')      -- hand saw
    c:vline(31, 2, 6, 'gray_lt'); c:hline(31, 7, 3, 'gray_lt')                                     -- square
    c:vline(3, 0, 10, 'wood'); c:vline(36, 0, 10, 'wood')
    -- worktop
    c:hline(0, 10, 40, 'honey'); c:hline(0, 11, 40, 'oak'); c:hline(0, 12, 40, 'wood')
    -- apron + drawer
    c:rect(3, 13, 34, 3, 'wood_md'); c:rect(15, 13, 10, 3, 'oak'); c:px(19, 14, 'gold'); c:px(20, 14, 'gold')
    -- legs + stretcher
    for _, x in ipairs({ 2, 35 }) do c:rect(x, 13, 3, 9, 'oak'); c:vline(x, 13, 9, 'honey'); c:vline(x + 2, 13, 9, 'wood') end
    c:rect(5, 18, 30, 2, 'wood_md')
    -- vise
    c:rect(34, 7, 6, 3, 'gray'); c:hline(34, 7, 6, 'gray_lt'); c:hline(36, 13, 4, 'steel'); c:px(39, 12, 'steel')
    c:outline('ink')
  end)
  -- Pieces on the bench while a job runs (keyed by the recipe's output in STATION_ART)
  add('machine', 'prop_piece_leg', 14, 5, nil, 'Work piece: turned leg lying down', function(c)
    c:rect(1, 1, 3, 3, 'oak'); c:rect(4, 2, 8, 1, 'oak'); c:rect(4, 1, 2, 3, 'oak'); c:rect(11, 1, 2, 3, 'oak')
    c:hline(1, 1, 12, 'honey'); c:px(8, 1, '.')
    c:outline('ink')
  end)
  add('machine', 'prop_piece_seat', 14, 5, nil, 'Work piece: seat board', function(c)
    c:rect(1, 1, 12, 3, 'oak'); c:hline(1, 1, 12, 'honey'); c:hline(1, 3, 12, 'wood'); c:px(4, 2, 'wood')
    c:outline('ink')
  end)
  add('machine', 'prop_piece_backrest', 12, 9, nil, 'Work piece: backrest frame', function(c)
    c:frame(1, 1, 10, 7, 'oak'); c:hline(1, 1, 10, 'honey'); c:hline(2, 4, 8, 'oak')
    c:outline('ink')
  end)
  add('machine', 'prop_build_chair', 12, 16, nil, 'Chair being assembled (side view)', function(c)
    c:rect(1, 1, 2, 15, 'oak'); c:vline(1, 1, 15, 'honey')
    c:rect(3, 8, 8, 2, 'oak'); c:hline(3, 8, 8, 'honey')
    c:rect(9, 10, 2, 6, 'oak'); c:rect(3, 3, 1, 4, 'wood'); c:hline(3, 4, 0, 'wood')
    c:outline('ink')
  end)
  add('machine', 'prop_build_stool', 12, 10, nil, 'Stool being assembled', function(c)
    c:rect(1, 1, 10, 2, 'oak'); c:hline(1, 1, 10, 'honey')
    c:rect(2, 3, 2, 7, 'oak'); c:rect(8, 3, 2, 7, 'oak'); c:hline(4, 6, 4, 'wood')
    c:outline('ink')
  end)
  add('machine', 'prop_build_table', 18, 10, nil, 'Small table being assembled', function(c)
    c:rect(1, 1, 16, 2, 'oak'); c:hline(1, 1, 16, 'honey')
    c:rect(2, 3, 2, 7, 'oak'); c:rect(14, 3, 2, 7, 'oak'); c:hline(4, 4, 10, 'wood')
    c:outline('ink')
  end)

  -- More pieces: new parts (whole on the bench) and products (fade in while built)
  local function bar(c, x, y, w, h)          -- lit top, dark bottom
    c:rect(x, y, w, h, 'oak'); c:hline(x, y, w, 'honey'); if h > 1 then c:hline(x, y + h - 1, w, 'wood') end
  end
  add('machine', 'prop_piece_table_top', 18, 4, nil, 'Work piece: table top panel', function(c)
    bar(c, 1, 1, 16, 2); c:px(6, 2, 'wood'); c:px(12, 2, 'wood'); c:outline('ink')
  end)
  add('machine', 'prop_piece_spindle', 14, 5, nil, 'Work piece: turned spindle', function(c)
    c:hline(1, 2, 12, 'oak'); for _, x in ipairs({ 2, 6, 10 }) do c:rect(x, 1, 2, 3, 'oak'); c:px(x, 1, 'honey') end
    c:hline(1, 2, 1, 'honey'); c:outline('ink')
  end)
  add('machine', 'prop_piece_shelf', 16, 7, nil, 'Work piece: shelf board with bracket', function(c)
    bar(c, 1, 1, 14, 2); for y = 3, 5 do c:hline(3, y, 6 - y, 'wood_md') end; c:outline('ink')
  end)
  add('machine', 'prop_piece_drawer', 14, 7, nil, 'Work piece: drawer box', function(c)
    c:rect(1, 1, 12, 5, 'oak'); c:hline(1, 1, 12, 'honey'); c:rect(3, 2, 8, 3, 'wood'); c:px(6, 3, 'gold'); c:px(7, 3, 'gold')
    c:outline('ink')
  end)
  add('machine', 'prop_piece_frame', 12, 10, nil, 'Work piece: square frame', function(c)
    c:frame(1, 1, 10, 8, 'oak'); c:frame(2, 2, 8, 6, 'oak'); c:hline(1, 1, 10, 'honey'); c:hline(3, 7, 6, 'wood')
    c:outline('ink')
  end)
  add('machine', 'prop_piece_panel', 12, 10, nil, 'Work piece: raised panel standing up', function(c)
    c:rect(1, 1, 10, 8, 'oak'); c:hline(1, 1, 10, 'honey'); c:rect(3, 3, 6, 4, 'honey'); c:frame(3, 3, 6, 4, 'wood')
    c:outline('ink')
  end)
  add('machine', 'prop_build_bench', 20, 8, nil, 'Bench being assembled', function(c)
    bar(c, 1, 1, 18, 2); c:rect(3, 3, 2, 5, 'oak'); c:rect(15, 3, 2, 5, 'oak'); c:hline(5, 5, 10, 'wood')
    c:outline('ink')
  end)
  add('machine', 'prop_build_fence', 20, 12, nil, 'Fence section being assembled', function(c)
    for _, x in ipairs({ 2, 9, 16 }) do c:px(x + 1, 1, 'oak'); c:rect(x, 2, 3, 10, 'oak'); c:vline(x, 2, 10, 'honey') end
    bar(c, 1, 4, 18, 2); bar(c, 1, 8, 18, 2)
    c:outline('ink')
  end)
  add('machine', 'prop_build_rocking_chair', 16, 16, nil, 'Rocking chair being assembled (side view)', function(c)
    c:rect(2, 1, 2, 11, 'oak'); c:vline(2, 1, 11, 'honey')
    bar(c, 4, 8, 9, 2); c:rect(4, 10, 1, 3, 'wood'); c:rect(11, 10, 1, 3, 'wood')
    for x = 1, 14 do local y = 13 + math.floor(((x - 7.5) ^ 2) / 25); c:px(x, y, 'oak') end
    c:outline('ink')
  end)
  add('machine', 'prop_build_roof_kit', 16, 9, nil, 'Roof kit: stacked shingles, strapped', function(c)
    for i = 0, 2 do local y = 1 + i * 2; local x = 1 + (i % 2); c:rect(x, y, 13, 2, i % 2 == 0 and 'rust' or 'red'); c:hline(x, y, 13, 'orange') end
    c:rect(7, 1, 2, 7, 'paper_dk'); c:vline(7, 1, 7, 'paper')
    c:outline('ink')
  end)
  add('machine', 'prop_build_bookshelf', 12, 16, nil, 'Bookshelf being assembled', function(c)
    c:rect(1, 1, 10, 14, 'wood_md'); c:frame(1, 1, 10, 14, 'oak'); c:hline(1, 1, 10, 'honey'); c:hline(2, 8, 8, 'oak')
    for i, col in ipairs({ 'red', 'blue', 'green', 'gold' }) do c:rect(1 + i * 2 - 1, 3 + (i % 2), 2, 5 - (i % 2), col) end
    c:outline('ink')
  end)
  add('machine', 'prop_build_dresser', 14, 13, nil, 'Dresser being assembled', function(c)
    c:rect(1, 1, 12, 10, 'oak'); c:hline(1, 1, 12, 'honey'); c:vline(12, 1, 10, 'wood')
    for i = 0, 2 do local y = 2 + i * 3; c:hline(2, y + 2, 10, 'wood'); c:px(6, y + 1, 'gold'); c:px(7, y + 1, 'gold') end
    c:rect(1, 11, 2, 1, 'wood_md'); c:rect(11, 11, 2, 1, 'wood_md')
    c:outline('ink')
  end)
  add('machine', 'prop_build_cabinet', 12, 15, nil, 'Cabinet being assembled', function(c)
    c:rect(1, 1, 10, 12, 'oak'); c:hline(1, 1, 10, 'honey'); c:vline(10, 1, 12, 'wood'); c:vline(5, 2, 11, 'wood'); c:vline(6, 2, 11, 'wood_md')
    c:px(4, 7, 'gold'); c:px(7, 7, 'gold')
    c:rect(1, 13, 2, 1, 'wood_md'); c:rect(9, 13, 2, 1, 'wood_md')
    c:outline('ink')
  end)
  add('machine', 'prop_build_picnic_table', 20, 11, nil, 'Picnic table being assembled: top, A-legs, bench boards', function(c)
    bar(c, 1, 1, 18, 2)
    for y = 3, 9 do local d = math.floor((y - 3) / 2); c:px(5 - d, y, 'oak'); c:px(14 + d, y, 'oak') end
    bar(c, 0, 6, 20, 1)
    c:outline('ink')
  end)

  -- Machines -----------------------------------------------------------------------------------
  add('machine', 'prop_saw_bench', 40, 14, nil, 'Saw bench: table, motor box, legs (blade drawn behind it)', function(c)
    -- legs + crossbar
    for _, x in ipairs({ 3, 34 }) do c:rect(x, 4, 3, 10, 'wood'); c:vline(x, 4, 10, 'oak') end
    c:rect(6, 10, 28, 2, 'wood_md')
    -- motor box
    c:rect(14, 4, 12, 7, 'gray'); c:hline(14, 4, 12, 'gray_lt'); c:hline(14, 10, 12, 'gray_dk')
    c:px(23, 6, 'red'); c:px(16, 7, 'gray_dk'); c:px(18, 7, 'gray_dk')
    -- table top
    c:rect(0, 0, 40, 4, 'oak'); c:hline(0, 0, 40, 'honey'); c:hline(0, 3, 40, 'wood')
    c:rect(19, 0, 2, 2, 'ui_dark')                          -- blade slot
    c:outline('ink')
  end)
  for f = 0, 3 do
    add('machine', 'prop_saw_blade_' .. f, 18, 18, nil, 'Circular saw blade, spin frame ' .. f, function(c)
      local cx, cy = 9, 9
      c:disc(cx, cy, 6.6, 'steel')
      for y = 0, 17 do for x = 0, 17 do                     -- shade the lower right
        if c:get(x, y) ~= 0 and (x - cx) + (y - cy) > 3 then c:px(x, y, 'gray_lt') end
      end end
      local teeth = 10
      for i = 0, teeth - 1 do
        local a = (i + f / 4) * 2 * math.pi / teeth
        c:px(math.floor(cx + math.cos(a) * 7.4), math.floor(cy + math.sin(a) * 7.4), 'gray_lt')
      end
      c:disc(cx, cy, 2, 'gray_dk')
      local a = f * math.pi / 2 + 0.4                       -- rotating hole: makes the spin readable
      c:px(math.floor(cx + math.cos(a) * 4), math.floor(cy + math.sin(a) * 4), 'gray')
      c:outline('ink')
    end)
  end
  add('machine', 'prop_log_side', 18, 8, nil, 'Log lying on its side (fed into the saw)', function(c)
    c:rect(1, 1, 13, 6, 'wood_md')
    c:hline(1, 1, 13, 'wood'); c:hline(1, 6, 13, 'wood_dk')
    for _, p in ipairs({ { 3, 3 }, { 4, 3 }, { 8, 4 }, { 9, 4 }, { 6, 5 }, { 11, 2 } }) do c:px(p[1], p[2], 'wood_dk') end
    c:rect(13, 1, 4, 6, 'honey'); c:px(13, 1, '.'); c:px(16, 1, '.'); c:px(13, 6, '.'); c:px(16, 6, '.')
    c:rect(14, 3, 2, 2, 'oak')
    c:outline('ink')
  end)
  add('machine', 'prop_slot_empty', 36, 14, nil, 'Empty station slot: chalk outline on the floor', function(c)
    for x = 0, 35, 3 do c:hline(x, 0, 2, 'paper_dk'); c:hline(x, 13, 2, 'paper_dk') end
    for y = 0, 13, 3 do c:vline(0, y, 2, 'paper_dk'); c:vline(35, y, 2, 'paper_dk') end
    c:rect(17, 4, 2, 6, 'paper_dk'); c:rect(15, 6, 6, 2, 'paper_dk') -- plus
  end)

  -- Warehouse ----------------------------------------------------------------------------------
  add('shell', 'prop_wh_wall', 16, 16, nil, 'Warehouse wall tile: dark board-and-batten (tiles both ways)', function(c)
    c:rect(0, 0, 16, 16, 'wood_dk')
    for _, x in ipairs({ 3, 11 }) do c:px(x, (x * 3) % 16, 'plum'); c:px(x + 1, (x * 5 + 7) % 16, 'plum') end -- grain
    for _, x in ipairs({ 0, 8 }) do
      c:vline(x, 0, 16, 'wood'); c:vline(x + 1, 0, 16, 'wood_md'); c:vline(x + 2, 0, 16, 'plum') -- batten + its shadow
    end
    c:px(1, 4, 'ink'); c:px(9, 12, 'ink')                    -- nails
  end)
  add('shell', 'prop_wh_roof', 176, 36, nil, 'Warehouse roof: green standing-seam metal trim, board gable, crate vent', function(c)
    gableRoof(c, function(d, x)
      if d >= 9 then return 'ink' end
      if d < 2 then return 'green_lt' end
      return (x % 5 == 0) and 'green_xd' or (d < 5 and 'green' or 'green_dk')
    end, function(x) local px = x % 8; return px == 0 and 'plum' or (px == 1 and 'wood' or 'wood_md') end, 10)
    -- loft door with a crate stencil
    c:rect(82, 10, 12, 11, 'ink'); c:rect(83, 11, 10, 9, 'oak'); c:hline(83, 11, 10, 'honey')
    c:frame(85, 13, 6, 5, 'wood'); c:px(86, 14, 'wood'); c:px(87, 15, 'wood'); c:px(88, 15, 'wood'); c:px(89, 16, 'wood')
  end)
  add('shell', 'prop_wh_upright', 4, 16, nil, 'Pallet rack upright: blue steel with holes (tiles vertically)', function(c)
    for x, col in ipairs({ 'ink', 'blue_lt', 'blue', 'ink' }) do c:vline(x - 1, 0, 16, col) end
    for _, y in ipairs({ 2, 6, 10, 14 }) do c:px(1, y, 'blue_dk'); c:px(2, y, 'blue_dk') end
  end)
  add('shell', 'prop_wh_beam', 16, 4, nil, 'Pallet rack shelf beam: orange steel (tiles horizontally)', function(c)
    c:hline(0, 0, 16, 'ink'); c:hline(0, 1, 16, 'orange'); c:hline(0, 2, 16, 'rust'); c:hline(0, 3, 16, 'ink')
    c:px(4, 1, 'gold'); c:px(12, 1, 'gold')                  -- rivets
  end)
  add('shell', 'prop_wh_gate', 28, 36, nil, 'Loading gate: open roller door, shutter rolled up, dark bay', function(c)
    c:rect(0, 0, 28, 36, 'ink')
    c:rect(3, 8, 22, 28, 'ui_dark')
    for y = 9, 34, 4 do c:hline(4, y, 20, 'plum') end        -- depth lines in the dark
    -- rolled shutter
    c:rect(2, 2, 24, 6, 'gray'); c:hline(2, 2, 24, 'steel'); c:hline(2, 3, 24, 'gray_lt'); c:hline(2, 7, 24, 'gray_dk')
    for x = 4, 24, 4 do c:px(x, 5, 'gray_dk') end
    -- side frame with yellow-black safety stripes
    for _, x in ipairs({ 0, 25 }) do
      for y = 8, 35 do c:hline(x, y, 3, ((y + x) % 6 < 3) and 'gold' or 'ink') end
    end
  end)

  add('machine', 'prop_wh_truck', 52, 26, nil, 'Delivery truck, side view facing left: red box with stripe, steel cab', function(c)
    -- box
    c:rect(17, 1, 34, 18, 'red'); c:hline(17, 1, 34, 'orange'); c:hline(17, 18, 34, 'rust')
    c:rect(17, 8, 34, 3, 'paper'); c:hline(17, 10, 34, 'paper_dk')
    for _, x in ipairs({ 28, 39 }) do c:vline(x, 2, 16, 'rust') end
    -- cab
    c:rect(2, 7, 15, 12, 'gray_lt'); c:hline(2, 7, 15, 'steel'); c:rect(1, 12, 2, 7, 'gray_lt')
    c:rect(4, 9, 7, 4, 'blue_lt'); c:px(5, 10, 'cream'); c:px(6, 10, 'cream')
    c:vline(12, 9, 9, 'gray'); c:px(14, 14, 'gray_dk')
    c:rect(0, 17, 4, 2, 'gray'); c:px(0, 15, 'gold')         -- bumper + headlight
    -- chassis
    c:rect(2, 19, 49, 2, 'gray_dk')
    c:outline('ink')
    -- wheels
    for _, x in ipairs({ 9, 41 }) do
      c:disc(x, 21, 4.6, 'ink'); c:disc(x, 21, 3.4, 'gray_dk'); c:disc(x, 21, 1.6, 'gray_lt')
    end
  end)
  -- Stock on the racks, one look per resource kind (BUILDING_ART / WAREHOUSE_ART.stock)
  add('machine', 'prop_wh_logs', 10, 8, nil, 'Rack stock: stacked log ends', function(c)
    for _, d in ipairs({ { 2.9, 5.2, 2.7 }, { 7.1, 5.2, 2.7 }, { 5, 2.4, 2.3 } }) do
      c:disc(d[1], d[2], d[3], 'wood_md'); c:disc(d[1], d[2], d[3] - 0.9, 'honey'); c:px(math.floor(d[1]), math.floor(d[2]), 'oak')
    end
    c:edge('ink')
  end)
  add('machine', 'prop_wh_lumber', 10, 8, nil, 'Rack stock: strapped bundle of boards', function(c)
    for i = 0, 2 do local y = 1 + i * 2; c:hline(0, y, 10, 'honey'); c:hline(0, y + 1, 10, 'oak') end
    c:hline(0, 7, 10, 'wood')
    c:vline(3, 1, 7, 'gray_lt'); c:vline(7, 1, 7, 'gray_lt')
    c:edge('ink')
  end)
  add('machine', 'prop_wh_crate', 10, 8, nil, 'Rack stock: wooden crate', function(c)
    c:rect(0, 0, 10, 8, 'oak'); c:hline(1, 1, 8, 'honey'); c:hline(1, 6, 8, 'wood')
    for k = 0, 5 do c:px(2 + k, 1 + k, 'wood') end         -- diagonal brace
    c:vline(1, 1, 6, 'honey'); c:vline(8, 1, 6, 'wood')
    c:edge('ink')
  end)
  add('machine', 'prop_wh_parcel', 10, 8, nil, 'Rack stock: furniture wrapped in paper, tied with twine', function(c)
    c:round(0, 0, 10, 8, 1, 'paper'); c:hline(1, 1, 8, 'paper_lt'); c:hline(1, 6, 8, 'paper_dk')
    c:vline(4, 0, 8, 'wood'); c:hline(0, 3, 10, 'wood'); c:px(5, 2, 'wood'); c:px(3, 2, 'wood')
    c:edge('ink')
  end)

  -- Forest -------------------------------------------------------------------------------------
  -- Trees stand bottom-centered on their plot (shown at 2x). One look per species and growth stage;
  -- canvas sizes are shared per stage so every species lines up the same way.
  local STAGE = { sapling = { 12, 14 }, young = { 20, 30 }, grown = { 28, 48 } }
  local SPECIES = {
    pine = { bark = { 'wood', 'wood_md', 'wood_dk' }, leaf = { 'green_lt', 'green', 'green_dk', 'green_xd' }, cut = { 'honey', 'oak' } },
    birch = { bark = { 'cream', 'paper_dk', 'gray_lt' }, leaf = { 'green_lt', 'green_lt', 'green', 'green_dk' }, cut = { 'paper', 'paper_dk' }, marks = 'gray_dk' },
    oak = { bark = { 'wood_md', 'wood_dk', 'plum' }, leaf = { 'green', 'green_dk', 'green_xd', 'green_xd' }, cut = { 'honey', 'oak' } },
    maple = { bark = { 'wood', 'wood_md', 'wood_dk' }, leaf = { 'gold', 'orange', 'rust', 'red' }, cut = { 'honey', 'oak' } },
    -- Cherry: dark red bark, blossom canopy (Giant Cherry's small version).
    cherry = { bark = { 'rust', 'wood_dk', 'plum' }, leaf = { 'cream', 'skin_lt', 'skin', 'red' }, cut = { 'skin_dk', 'rust' } },
  }
  -- Trunk: lit left column, dark right; birch gets dark bark marks.
  local function trunk(c, sp, cx, top, bottom, w)
    local x0 = cx - math.floor(w / 2)
    for y = top, bottom do
      for x = x0, x0 + w - 1 do
        local k = x == x0 and 1 or (x == x0 + w - 1 and 3 or 2)
        c:px(x, y, sp.bark[k])
      end
      if sp.marks and (y * 7 + w) % 5 == 0 then c:hline(x0 + (y % 2), y, math.max(1, w - 2), sp.marks) end
    end
    if w >= 3 then c:px(x0 - 1, bottom, sp.bark[2]); c:px(x0 + w, bottom, sp.bark[3]) end -- root flare
  end
  -- Leafy crown: union of discs. Each pixel is lit by the blob it sits deepest in (top left light,
  -- bottom right dark), so the crown reads as lumps of leaves; the lower third gets one step darker.
  local function crown(c, sp, blobs)
    local top, bottom = 1e9, -1e9
    for _, b in ipairs(blobs) do top = math.min(top, b[2] - b[3]); bottom = math.max(bottom, b[2] + b[3]) end
    for y = 0, c.h - 1 do for x = 0, c.w - 1 do
      local best, bb = -1e9, nil
      for _, b in ipairs(blobs) do
        local depth = b[3] - math.sqrt((x + 0.5 - b[1]) ^ 2 + (y + 0.5 - b[2]) ^ 2)
        if depth >= 0 and depth > best then best, bb = depth, b end
      end
      if bb then
        local l = ((x + 0.5 - bb[1]) * 0.8 + (y + 0.5 - bb[2])) / bb[3]
        local k = l < -0.55 and 1 or (l < 0.2 and 2 or (l < 0.75 and 3 or 4))
        if (y - top) / (bottom - top) > 0.72 and k < 4 then k = k + 1 end
        if k == 2 and (x * 5 + y * 3) % 11 == 0 then k = 3 end      -- leaf speckle
        c:px(x, y, sp.leaf[k])
      end
    end end
  end
  -- Conifer: stacked tiers, each widening downward; left half lit.
  local function conifer(c, sp, cx, top, bottom, tiers, maxHalf)
    local h = bottom - top
    for y = top, bottom do
      local t = (y - top) / h
      local tier = math.min(tiers - 1, math.floor(t * tiers))
      local inTier = t * tiers - tier
      local half = math.floor((0.35 + 0.65 * (tier + 1) / tiers) * maxHalf * (0.45 + 0.55 * inTier) + 0.5)
      for x = cx - half, cx + half do
        local col = x < cx - half * 0.3 and sp.leaf[1] or (x <= cx + half * 0.25 and sp.leaf[2] or sp.leaf[3])
        if inTier > 0.8 and x > cx then col = sp.leaf[4] end  -- shadow under each tier
        c:px(x, y, col)
      end
    end
  end
  local function drawTree(c, id, stage)
    local sp = SPECIES[id]
    local w, h = c.w, c.h
    local cx = math.floor(w / 2)
    local B = h - 1
    if stage == 'sapling' then
      trunk(c, sp, cx, B - 5, B, 1)
      if id == 'pine' then conifer(c, sp, cx, B - 11, B - 4, 2, 3)
      else crown(c, sp, { { cx - 1.5, B - 7, 2.6 }, { cx + 2, B - 8, 2.4 }, { cx, B - 10, 2.2 } }) end
    elseif stage == 'young' then
      local tw = id == 'oak' and 3 or 2
      trunk(c, sp, cx, B - 12, B, tw)
      if id == 'pine' then conifer(c, sp, cx, 1, B - 6, 3, 8)
      elseif id == 'birch' then crown(c, sp, { { cx, 8, 5 }, { cx - 3, 13, 4.5 }, { cx + 3, 14, 4.2 }, { cx, 18, 3.5 } })
      elseif id == 'oak' then crown(c, sp, { { cx - 4, 12, 5.2 }, { cx + 4, 11, 5.2 }, { cx, 7, 5.5 }, { cx, 15, 5 } })
      else crown(c, sp, { { cx - 4, 12, 5 }, { cx + 4, 12, 5 }, { cx, 7, 5.6 }, { cx, 15, 4.6 } }) end
    else
      local tw = id == 'oak' and 5 or (id == 'birch' and 3 or 4)
      if id == 'pine' then
        trunk(c, sp, cx, B - 10, B, tw)
        conifer(c, sp, cx, 1, B - 7, 4, 13)
      elseif id == 'birch' then
        trunk(c, sp, cx, 14, B, tw)
        c:px(cx + 2, 24, sp.bark[2]); c:px(cx + 3, 23, sp.bark[2])   -- twig
        crown(c, sp, { { cx, 8, 6 }, { cx - 5, 14, 5 }, { cx + 5, 15, 5 }, { cx - 2, 21, 4.5 }, { cx + 3, 23, 4 } })
      elseif id == 'oak' then
        trunk(c, sp, cx, 24, B, tw)
        c:px(cx - 3, 27, sp.bark[2]); c:px(cx - 4, 26, sp.bark[2]); c:px(cx + 3, 28, sp.bark[3]); c:px(cx + 4, 27, sp.bark[3])
        crown(c, sp, { { cx - 7, 20, 7 }, { cx + 7, 19, 7 }, { cx, 11, 8.5 }, { cx - 3, 26, 6 }, { cx + 4, 27, 6 } })
      else
        trunk(c, sp, cx, 20, B, tw)
        crown(c, sp, { { cx - 6, 19, 7 }, { cx + 6, 18, 7 }, { cx, 11, 8 }, { cx - 1, 25, 6.5 } })
        c:px(cx - 7, 16, 'red'); c:px(cx + 5, 23, 'red'); c:px(cx + 2, 8, 'red')
      end
    end
    c:outline('ink')
  end
  for _, id in ipairs({ 'pine', 'birch', 'oak', 'maple', 'cherry' }) do
    for _, stage in ipairs({ 'sapling', 'young', 'grown' }) do
      local s = STAGE[stage]
      add('forest', 'prop_tree_' .. id .. '_' .. stage, s[1], s[2], nil, id:sub(1, 1):upper() .. id:sub(2) .. ' tree, ' .. stage, function(c) drawTree(c, id, stage) end)
    end
    local sp = SPECIES[id]
    add('forest', 'prop_stump_' .. id, 12, 7, nil, id:sub(1, 1):upper() .. id:sub(2) .. ' stump', function(c)
      trunk(c, sp, 6, 2, 6, 6)
      c:hline(3, 1, 6, sp.cut[1]); c:hline(3, 2, 6, sp.cut[2]); c:px(5, 1, sp.cut[2]); c:px(6, 2, sp.cut[1])
      c:outline('ink')
    end)
    add('forest', 'prop_fallen_' .. id, 30, 7, nil, id:sub(1, 1):upper() .. id:sub(2) .. ' trunk lying on the ground', function(c)
      for x = 1, 25 do
        c:px(x, 1, sp.bark[1]); c:px(x, 2, sp.bark[1]); c:px(x, 3, sp.bark[2]); c:px(x, 4, sp.bark[2]); c:px(x, 5, sp.bark[3])
        if sp.marks and x % 4 == 0 then c:vline(x, 2, 2, sp.marks) end
      end
      c:rect(26, 1, 3, 5, sp.cut[1]); c:vline(27, 2, 3, sp.cut[2])
      c:px(8, 0, sp.leaf and sp.bark[2]); c:px(16, 6, sp.bark[3])   -- broken branch stubs
      c:outline('ink')
    end)
  end
  -- Logs lying sideways (next to the stump, and stacked in the log pile): bark on top, cut end right.
  for _, id in ipairs({ 'pine', 'birch', 'oak', 'maple', 'cherry' }) do
    local sp = SPECIES[id]
    add('forest', 'prop_log_' .. id, 12, 5, nil, id:sub(1, 1):upper() .. id:sub(2) .. ' log lying sideways (log pile)', function(c)
      for x = 1, 8 do
        c:px(x, 1, sp.bark[1]); c:px(x, 2, sp.bark[2]); c:px(x, 3, sp.bark[3])
        if sp.marks and x % 3 == 1 then c:px(x, 2, sp.marks) end
      end
      c:rect(9, 1, 2, 3, sp.cut[1]); c:px(10, 2, sp.cut[2])        -- end grain with a ring
      c:outline('ink')
    end)
  end
  -- Background trees: small, dark and gray-green so they read as scenery, not plots (no outline).
  add('forest', 'prop_fr_far', 7, 11, nil, 'Background pine: small dark silhouette (scenery)', function(c)
    for y = 0, 8 do
      local half = math.floor(y / 3) + (y % 3 == 2 and 1 or 0)
      for x = 3 - half, 3 + half do c:px(x, y, x <= 3 and 'gray' or 'green_xd') end
    end
    c:vline(3, 9, 2, 'plum')
  end)
  add('forest', 'prop_fr_far_round', 9, 10, nil, 'Background leafy tree: small dark silhouette (scenery)', function(c)
    c:disc(4.5, 4, 3.8, 'green_xd'); c:disc(3.5, 3.2, 2, 'gray')
    c:vline(4, 7, 3, 'plum')
  end)
  -- Foreground path workers walk along, the log pile's cart and sign, the plot stake.
  add('forest', 'prop_fr_path', 16, 12, nil, 'Dirt path along the bottom (tiles horizontally)', function(c)
    c:rect(0, 1, 16, 10, 'wood_lt'); c:hline(0, 0, 16, 'green_dk'); c:hline(0, 1, 16, 'wood')
    c:hline(0, 11, 16, 'green_dk')
    for _, p in ipairs({ { 2, 4 }, { 9, 3 }, { 13, 7 }, { 5, 8 } }) do c:px(p[1], p[2], 'oak'); c:px(p[1] + 1, p[2], 'oak') end
    c:px(11, 5, 'gray_lt'); c:px(3, 6, 'cream'); c:px(7, 9, 'gray')
  end)
  add('forest', 'prop_fr_cart', 24, 14, nil, 'Log cart next to the log pile', function(c)
    c:rect(2, 4, 18, 5, 'wood'); c:hline(2, 4, 18, 'wood_lt'); c:hline(2, 8, 18, 'wood_dk')
    c:vline(7, 4, 5, 'wood_md'); c:vline(14, 4, 5, 'wood_md')
    c:hline(19, 5, 4, 'wood_md'); c:px(23, 4, 'wood_md')              -- handle
    c:disc(7, 10.5, 3, 'wood_dk'); c:disc(7, 10.5, 1.5, 'wood_md'); c:px(7, 10, 'gray_lt')
    c:outline('ink')
  end)
  add('forest', 'prop_fr_sign', 18, 14, nil, 'Board on a post by the log pile (count / FULL written on it)', function(c)
    c:rect(8, 8, 2, 6, 'wood_md')
    c:rect(0, 0, 18, 9, 'paper'); c:hline(0, 0, 18, 'paper_lt'); c:hline(0, 8, 18, 'paper_dk'); c:vline(17, 0, 9, 'paper_dk')
    c:outline('ink')
  end)
  add('forest', 'prop_fr_stake', 12, 16, nil, 'Plot stake: a small board on a peg (the tree icon goes on it)', function(c)
    c:rect(5, 9, 2, 7, 'wood_md'); c:px(5, 15, 'wood_dk')
    c:rect(0, 0, 12, 10, 'paper'); c:hline(0, 9, 12, 'paper_dk'); c:vline(11, 0, 10, 'paper_dk')
    c:outline('ink')
  end)
  add('forest', 'prop_fr_bed_bare', 26, 5, nil, 'Locked plot: a bare patch of dirt (price shown on it)', function(c)
    c:round(0, 1, 26, 4, 1, 'wood_md')
    c:hline(2, 1, 22, 'wood'); for _, x in ipairs({ 4, 11, 17, 22 }) do c:px(x, 3, 'wood_dk') end
    c:px(8, 2, 'gray_lt'); c:px(19, 2, 'gray')
  end)
  -- Ground: grass edge over each terrace, meadow and dirt fills, plot beds, decor.
  add('forest', 'prop_fr_grass', 16, 6, nil, 'Terrace edge: grass with tufts (tiles horizontally)', function(c)
    for _, t in ipairs({ { 1, 1 }, { 4, 0 }, { 7, 2 }, { 10, 0 }, { 13, 1 } }) do c:vline(t[1], t[2], 3 - t[2], 'green_lt') end
    c:hline(0, 3, 16, 'green_lt'); c:hline(0, 4, 16, 'green'); c:hline(0, 5, 16, 'green_dk')
    c:px(5, 4, 'green_lt'); c:px(12, 4, 'green_lt')
  end)
  add('forest', 'prop_fr_meadow', 16, 16, nil, 'Back terrace fill: meadow (tiles both ways)', function(c)
    c:rect(0, 0, 16, 16, 'green_dk')
    for _, p in ipairs({ { 2, 3 }, { 9, 1 }, { 13, 6 }, { 5, 9 }, { 11, 12 }, { 1, 14 } }) do c:px(p[1], p[2], 'green'); c:px(p[1] + 1, p[2] - 1, 'green') end
    for _, p in ipairs({ { 7, 5 }, { 14, 10 }, { 3, 12 } }) do c:px(p[1], p[2], 'green_xd') end
  end)
  add('forest', 'prop_fr_dirt', 16, 16, nil, 'Front terrace fill: soil with pebbles (tiles both ways)', function(c)
    c:rect(0, 0, 16, 16, 'wood_md')
    for _, p in ipairs({ { 3, 2 }, { 11, 4 }, { 6, 9 }, { 14, 12 }, { 1, 13 } }) do c:px(p[1], p[2], 'wood_dk'); c:px(p[1] + 1, p[2], 'wood_dk') end
    for _, p in ipairs({ { 8, 1 }, { 2, 7 }, { 12, 9 } }) do c:px(p[1], p[2], 'wood_lt') end
    c:px(9, 13, 'gray_lt'); c:px(10, 13, 'gray'); c:px(4, 5, 'gray')
  end)
  add('forest', 'prop_fr_bed', 26, 5, nil, 'Plot bed: tilled soil mound under a tree', function(c)
    c:round(0, 1, 26, 4, 1, 'wood_dk')
    c:hline(2, 1, 22, 'wood_md'); c:hline(1, 2, 24, 'wood_md')
    for x = 3, 22, 4 do c:px(x, 2, 'plum'); c:px(x + 1, 3, 'plum') end
    c:hline(2, 4, 22, 'plum')
  end)
  add('forest', 'prop_fr_bed_empty', 26, 5, nil, 'Empty plot bed: dashed outline in the grass, waiting to be bought', function(c)
    for x = 0, 25, 3 do c:hline(x, 1, 2, 'paper_dk'); c:hline(x, 4, 2, 'paper_dk') end
    c:vline(0, 1, 4, 'paper_dk'); c:vline(25, 1, 4, 'paper_dk')
  end)
  add('forest', 'prop_fr_wall', 16, 8, nil, 'Terrace face: dry stone wall under the back terrace (tiles horizontally)', function(c)
    c:rect(0, 0, 16, 8, 'gray_dk')
    for _, st in ipairs({ { 0, 0, 6, 4 }, { 7, 0, 5, 4 }, { 13, 0, 3, 4 }, { 0, 4, 3, 4 }, { 4, 4, 6, 4 }, { 11, 4, 5, 4 } }) do
      c:rect(st[1], st[2], st[3] - 1, st[4] - 1, 'gray'); c:hline(st[1], st[2], st[3] - 1, 'gray_lt')
    end
    c:px(2, 2, 'green'); c:px(9, 6, 'green'); c:px(14, 1, 'green_dk')    -- moss
  end)
  add('forest', 'prop_fr_tuft', 8, 4, nil, 'Grass tuft in the meadow', function(c)
    c:vline(1, 1, 3, 'green'); c:vline(3, 0, 4, 'green_lt'); c:vline(5, 1, 3, 'green'); c:px(6, 2, 'green_lt'); c:px(0, 3, 'green_lt')
  end)
  add('forest', 'prop_fr_bush', 16, 9, nil, 'Bush', function(c)
    crown(c, SPECIES.oak, { { 4.5, 5.5, 3.6 }, { 9, 4.5, 4.2 }, { 12.5, 6, 3.2 } })
    c:rect(1, 8, 14, 1, 'green_xd')
    c:outline('ink')
  end)
  add('forest', 'prop_fr_rock', 10, 6, nil, 'Rock', function(c)
    c:round(1, 1, 8, 5, 2, 'gray'); c:hline(3, 1, 4, 'gray_lt'); c:px(2, 2, 'gray_lt'); c:hline(3, 5, 5, 'gray_dk')
    c:outline('ink')
  end)
  add('forest', 'prop_fr_flowers', 12, 5, nil, 'Wild flowers in the grass', function(c)
    for _, f in ipairs({ { 1, 'gold' }, { 5, 'paper_lt' }, { 9, 'red' } }) do
      c:vline(f[1] + 1, 2, 3, 'green'); c:px(f[1] + 1, 1, f[2]); c:px(f[1], 1, f[2]); c:px(f[1] + 2, 1, f[2]); c:px(f[1] + 1, 0, f[2])
    end
  end)
  add('forest', 'prop_fr_mushroom', 6, 6, nil, 'Red mushroom', function(c)
    c:round(0, 0, 6, 3, 1, 'red'); c:px(1, 1, 'paper_lt'); c:px(4, 0, 'paper_lt'); c:rect(2, 3, 2, 3, 'paper')
    c:outline('ink')
  end)

  -- Village (City screen) -----------------------------------------------------------------------
  -- Side-view buildings standing on the village street (shown at 2x). The village grows with the
  -- City level: cottages and a well first, then the market, the church, the inn and the town hall.
  -- Pitched roof over [x0, x0+w), eave at row `eave`, rising `h` rows; lit left, dark right.
  local function roof(c, x0, w, eave, h, cols)
    local cx = x0 + (w - 1) / 2
    for k = 0, h - 1 do
      local half = (w / 2) * (k + 1) / h
      local y = eave - h + 1 + k
      for x = math.floor(cx - half + 0.5), math.floor(cx + half + 0.5) do
        if x >= x0 and x < x0 + w then c:px(x, y, x < cx and cols[1] or cols[2]) end
      end
    end
    c:hline(x0, eave, w, cols[3])
  end
  local function window(c, x, y, w, h)
    c:rect(x - 1, y - 1, w + 2, h + 2, 'wood_md')
    c:rect(x, y, w, h, 'blue_dk'); c:px(x, y, 'blue_lt')
    if w >= 3 then c:vline(x + w // 2, y, h, 'wood_md') end
  end
  local function door(c, x, y, w, h, col)
    c:rect(x, y, w, h, col or 'wood'); c:vline(x + w - 1, y, h, 'wood_md'); c:px(x + w - 2, y + h // 2, 'gold')
  end
  local THATCH = { 'gold', 'honey', 'oak' }
  local TILES = { 'red', 'rust', 'wood_dk' }
  local SLATE = { 'gray', 'gray_dk', 'plum' }

  add('village', 'prop_vl_cottage', 26, 24, nil, 'Village: thatched cottage with timber frame', function(c)
    c:rect(2, 11, 22, 13, 'paper'); c:vline(23, 11, 13, 'paper_dk')
    c:vline(2, 11, 13, 'wood_md'); c:vline(12, 11, 13, 'wood_md'); c:hline(2, 16, 22, 'wood_md')
    c:rect(18, 3, 3, 6, 'gray'); c:vline(20, 3, 6, 'gray_dk')
    roof(c, 0, 26, 11, 10, THATCH)
    window(c, 5, 18, 4, 3); door(c, 15, 17, 5, 7)
    c:outline('ink')
  end)
  add('village', 'prop_vl_cottage_red', 24, 24, nil, 'Village: whitewashed cottage with a red tile roof', function(c)
    c:rect(2, 12, 20, 12, 'paper_lt'); c:vline(21, 12, 12, 'paper_dk')
    c:rect(4, 3, 3, 7, 'wood_md'); c:vline(6, 3, 7, 'wood_dk')
    roof(c, 0, 24, 12, 10, TILES)
    window(c, 4, 15, 3, 3); window(c, 16, 15, 3, 3); door(c, 10, 17, 4, 7, 'green_dk')
    c:outline('ink')
  end)
  add('village', 'prop_vl_house_stone', 28, 32, nil, 'Village: two-storey stone house with a slate roof', function(c)
    c:rect(2, 12, 24, 20, 'gray_lt'); c:vline(25, 12, 20, 'gray')
    for y = 14, 30, 4 do for x = 3 + (y % 8 == 2 and 2 or 0), 24, 5 do c:hline(x, y, 3, 'gray') end end
    roof(c, 0, 28, 12, 11, SLATE)
    c:rect(20, 2, 3, 6, 'gray'); c:vline(22, 2, 6, 'gray_dk')
    window(c, 5, 15, 4, 4); window(c, 19, 15, 4, 4); window(c, 5, 24, 4, 4); door(c, 17, 24, 5, 8)
    c:outline('ink')
  end)
  add('village', 'prop_vl_bakery', 28, 26, nil, 'Village: bakery with a striped awning and a bread sign', function(c)
    c:rect(2, 10, 24, 16, 'cream'); c:vline(25, 10, 16, 'paper_dk')
    roof(c, 0, 28, 10, 9, TILES)
    for x = 2, 25 do c:vline(x, 15, 3, (x // 3) % 2 == 0 and 'green' or 'paper_lt') end
    c:hline(2, 18, 24, 'green_dk')
    window(c, 4, 20, 8, 4); door(c, 18, 19, 5, 7)
    c:round(9, 11, 10, 4, 1, 'oak'); c:hline(10, 12, 8, 'honey')   -- sign: a loaf
    c:outline('ink')
  end)
  add('village', 'prop_vl_church', 32, 56, nil, 'Village: stone church with a steeple, bell and gold cross', function(c)
    c:rect(2, 30, 28, 26, 'gray_lt'); c:vline(29, 30, 26, 'gray')
    roof(c, 0, 32, 30, 10, SLATE)
    c:rect(11, 8, 10, 26, 'gray_lt'); c:vline(20, 8, 26, 'gray')            -- tower
    c:rect(13, 12, 6, 6, 'plum'); c:disc(16, 15.5, 1.6, 'gold')              -- bell opening + bell
    for k = 0, 6 do c:hline(11 + k // 1 - k // 2, 7 - k, 10 - 2 * (k - k // 2), k < 3 and 'gray' or 'gray_dk') end
    c:vline(15, 0, 4, 'gold'); c:hline(14, 1, 3, 'gold')                     -- cross
    c:disc(16, 24, 2.2, 'blue_dk'); c:px(15, 23, 'blue_lt')                    -- round window
    c:rect(13, 45, 6, 11, 'wood'); c:hline(14, 44, 4, 'wood'); c:vline(16, 45, 11, 'wood_md')   -- arched door
    window(c, 5, 40, 3, 6); window(c, 24, 40, 3, 6)
    c:outline('ink')
  end)
  add('village', 'prop_vl_inn', 34, 32, nil, 'Village: timber-framed inn with a hanging sign', function(c)
    c:rect(2, 10, 30, 22, 'paper'); c:vline(31, 10, 22, 'paper_dk')
    for _, x in ipairs({ 2, 11, 22, 31 }) do c:vline(x, 10, 22, 'wood_md') end
    c:hline(2, 20, 30, 'wood_md')
    roof(c, 0, 34, 10, 9, TILES)
    c:rect(26, 1, 3, 6, 'gray'); c:vline(28, 1, 6, 'gray_dk')
    window(c, 5, 13, 4, 4); window(c, 15, 13, 4, 4); window(c, 25, 13, 4, 4)
    window(c, 5, 24, 4, 4); door(c, 14, 23, 6, 9)
    c:hline(23, 22, 7, 'wood_dk'); c:vline(28, 22, 2, 'wood_dk')
    c:rect(25, 24, 6, 5, 'gold'); c:rect(26, 25, 4, 3, 'oak')                -- sign
    c:outline('ink')
  end)
  add('village', 'prop_vl_townhall', 42, 40, nil, 'Village: town hall with a clock tower and a flag', function(c)
    c:rect(2, 18, 38, 22, 'cream'); c:vline(39, 18, 22, 'paper_dk')
    c:hline(2, 18, 38, 'oak'); c:hline(2, 39, 38, 'gray')
    roof(c, 0, 42, 18, 8, SLATE)
    c:rect(16, 6, 10, 14, 'cream'); c:vline(25, 6, 14, 'paper_dk')           -- clock tower
    roof(c, 15, 12, 6, 6, SLATE)
    c:disc(20.5, 12, 3.2, 'paper_lt'); c:vline(20, 10, 3, 'ink'); c:hline(20, 12, 2, 'ink')
    c:vline(20, 0, 2, 'wood_dk'); c:rect(21, 0, 3, 2, 'red')                 -- flag
    for _, x in ipairs({ 5, 11, 28, 34 }) do window(c, x, 23, 3, 5) end
    c:rect(17, 28, 8, 12, 'wood'); c:vline(21, 28, 12, 'wood_md'); c:hline(15, 27, 12, 'oak')
    for _, x in ipairs({ 3, 37 }) do c:vline(x, 20, 19, 'paper_lt') end      -- pillars
    c:outline('ink')
  end)
  add('village', 'prop_vl_well', 14, 16, nil, 'Village: stone well with a little roof and a bucket', function(c)
    roof(c, 0, 14, 4, 4, TILES)
    c:vline(2, 5, 5, 'wood_md'); c:vline(11, 5, 5, 'wood_md'); c:hline(2, 6, 10, 'wood_dk')
    c:vline(7, 7, 3, 'gray_dk'); c:rect(6, 9, 3, 2, 'oak')
    c:rect(1, 10, 12, 6, 'gray'); c:hline(1, 10, 12, 'gray_lt'); c:vline(12, 10, 6, 'gray_dk')
    c:hline(3, 12, 3, 'gray_dk'); c:hline(8, 14, 3, 'gray_dk')
    c:outline('ink')
  end)
  local function stall(c, awning)
    for x = 1, 20 do c:vline(x, 1, 4, (x // 3) % 2 == 0 and awning or 'paper_lt') end
    for x = 1, 20, 3 do c:px(x + 1, 5, awning) end
    c:vline(2, 5, 11, 'wood_md'); c:vline(19, 5, 11, 'wood_md')
    c:rect(1, 11, 20, 5, 'oak'); c:hline(1, 11, 20, 'honey'); c:hline(1, 15, 20, 'wood_md')
  end
  add('village', 'prop_vl_stall_a', 22, 17, nil, 'Village market: stall with a red awning and vegetables', function(c)
    stall(c, 'red')
    for _, v in ipairs({ { 5, 'green' }, { 8, 'orange' }, { 11, 'green_lt' }, { 14, 'red' }, { 17, 'orange' } }) do c:disc(v[1], 9.5, 1.4, v[2]) end
    c:outline('ink')
  end)
  add('village', 'prop_vl_stall_b', 22, 17, nil, 'Village market: stall with a green awning and bread', function(c)
    stall(c, 'green')
    for _, x in ipairs({ 4, 9, 14 }) do c:round(x, 8, 4, 3, 1, 'honey'); c:hline(x + 1, 8, 2, 'gold') end
    c:outline('ink')
  end)
  add('village', 'prop_vl_tree', 16, 22, nil, 'Village: round shade tree', function(c)
    c:rect(7, 13, 3, 9, 'wood'); c:vline(9, 13, 9, 'wood_md')
    crown(c, SPECIES.oak, { { 5, 8, 4.6 }, { 11, 8, 4.6 }, { 8, 5, 4.8 }, { 8, 11, 4.2 } })
    c:outline('ink')
  end)
  add('village', 'prop_vl_fence', 16, 7, nil, 'Village: white picket fence (tiles horizontally)', function(c)
    for x = 1, 15, 4 do c:vline(x, 1, 6, 'paper_lt'); c:vline(x + 1, 1, 6, 'paper_dk'); c:px(x, 0, 'paper_lt') end
    c:hline(0, 2, 16, 'paper'); c:hline(0, 5, 16, 'paper')
  end)
  add('village', 'prop_vl_lamp', 6, 20, nil, 'Village: street lamp', function(c)
    c:vline(2, 5, 15, 'gray_dk'); c:hline(1, 19, 3, 'gray_dk')
    c:rect(1, 1, 3, 4, 'gold'); c:hline(0, 0, 5, 'gray_dk'); c:hline(1, 5, 3, 'gray_dk'); c:px(1, 2, 'paper_lt')
    c:outline('ink')
  end)
  add('village', 'prop_vl_road', 16, 10, nil, 'Village street: cobblestones (tiles horizontally)', function(c)
    c:rect(0, 0, 16, 10, 'gray_dk'); c:hline(0, 0, 16, 'gray_lt')
    for _, st in ipairs({ { 0, 1, 4 }, { 5, 1, 5 }, { 11, 1, 5 }, { 2, 4, 5 }, { 8, 4, 4 }, { 13, 4, 3 }, { 0, 7, 3 }, { 4, 7, 5 }, { 10, 7, 6 } }) do
      c:hline(st[1], st[2], st[3] - 1, 'gray'); c:hline(st[1], st[2] + 1, st[3] - 1, 'gray')
      c:px(st[1], st[2], 'gray_lt')
    end
  end)

  -- Villagers (City screen) ---------------------------------------------------------------------
  -- Side view, facing right (flipped in game to walk left), two walk frames each (_0 legs apart,
  -- _1 legs together). person() draws a body from a few options so every type stays consistent.
  local SIZES = {
    adult = { w = 12, h = 19, hx = 4, hy = 3, hw = 4, ty = 7, tb = 12, lb = 16 },
    kid = { w = 10, h = 15, hx = 3, hy = 3, hw = 4, ty = 7, tb = 9, lb = 12 },
  }
  local function person(c, o, f, ox, oy)
    ox, oy = ox or 0, oy or 0
    local S = SIZES[o.size or 'adult']
    local P = function(x, y, col) if col then c:px(ox + x, oy + y, col) end end
    local R = function(x, y, w, h, col) if col then c:rect(ox + x, oy + y, w, h, col) end end
    local hx, hy, hw = S.hx, S.hy, S.hw
    local tx0, tx1 = hx, hx + hw - 1
    local shoe = o.shoes or 'wood_dk'
    -- legs
    local lt = S.tb + 1
    if o.skirt then
      for y = lt - 1, lt + 1 do R(tx0 - 1, y, hw + 2, 1, o.skirt) end
      R(tx0 - 1, lt + 1, hw + 2, 1, o.skirt2 or o.skirt)
      local ly = lt + 2
      if f == 0 then P(tx0, ly, o.legs or 'skin'); P(tx1, ly, o.legs or 'skin'); P(tx0 - 1, S.lb, shoe); P(tx1 + 1, S.lb, shoe); P(tx0, S.lb, shoe); P(tx1, S.lb, shoe)
      else for y = ly, S.lb - 1 do P(tx0 + 1, y, o.legs or 'skin'); P(tx1 - 1, y, o.legs or 'skin') end; P(tx0 + 1, S.lb, shoe); P(tx1, S.lb, shoe) end
    else
      local pc = o.pants or 'wood_md'
      local n = S.lb - lt
      for k = 0, n - 1 do
        local y = lt + k
        if f == 0 then P(tx0 + 1 - (k * 2) // n, y, pc); P(tx1 - 1 + (k * 2) // n, y, pc)
        else P(tx0 + 1, y, pc); P(tx1 - 1, y, pc) end
      end
      if f == 0 then P(tx0 - 1, S.lb, shoe); P(tx0, S.lb, shoe); P(tx1 + 1, S.lb, shoe); P(tx1 + 2, S.lb, shoe)
      else P(tx0 + 1, S.lb, shoe); P(tx1 - 1, S.lb, shoe); P(tx1, S.lb, shoe) end
    end
    -- torso
    R(tx0, S.ty, hw, S.tb - S.ty + 1, o.shirt)
    if o.shirt2 then for y = S.ty, S.tb do P(tx0, y, o.shirt2) end end
    if o.apron then R(tx0 + 1, S.ty + 2, hw - 1, S.tb - S.ty, o.apron) end
    if o.belt then R(tx0, S.tb, hw, 1, o.belt) end
    -- back arm (swings back on frame 0)
    local arm = o.shirt2 or o.shirt
    if f == 0 and not o.hold then P(tx0 - 1, S.ty + 1, arm); P(tx0 - 1, S.ty + 2, arm); P(tx0 - 1, S.ty + 3, o.skin or 'skin') end
    -- head
    local sk = o.skin or 'skin'
    R(hx, hy, hw, 4, sk)
    P(hx + hw - 1, hy + 1, 'ink')                                -- eye
    if o.cheek then P(hx + hw - 2, hy + 2, o.cheek) end
    if o.beard then R(hx + 1, hy + 3, hw - 1, 2, o.beard); P(hx + hw - 1, hy + 2, o.beard) end
    if o.hair then
      R(hx, hy - 1, hw, 1, o.hair); P(hx, hy, o.hair); P(hx, hy + 1, o.hair)
      if o.hairStyle == 'long' then for y = hy, hy + 4 do P(hx - 1, y, o.hair) end; P(hx, hy + 2, o.hair); P(hx, hy + 3, o.hair) end
      if o.hairStyle == 'bun' then R(hx - 2, hy - 1, 2, 2, o.hair) end
      if o.hairStyle == 'pigtails' then P(hx - 1, hy + 1, o.hair); P(hx - 2, hy + 2, o.hair); P(hx - 1, hy + 3, o.ribbon or 'red') end
    end
    -- hats
    local h = o.hat
    if h == 'cap' then R(hx, hy - 1, hw, 1, o.hatc); P(hx + hw, hy - 1, o.hatc); P(hx + hw + 1, hy - 1, o.hatc)
    elseif h == 'straw' then R(hx - 1, hy - 1, hw + 2, 1, 'gold'); R(hx, hy - 2, hw, 1, 'honey'); P(hx + hw + 1, hy - 1, 'gold')
    elseif h == 'bonnet' then R(hx - 1, hy - 1, hw + 1, 1, o.hatc); for y = hy, hy + 3 do P(hx - 1, y, o.hatc) end; P(hx, hy, o.hatc)
    elseif h == 'top' then R(hx - 1, hy - 1, hw + 2, 1, 'ink'); R(hx, hy - 4, hw, 3, 'ink'); R(hx, hy - 2, hw, 1, o.hatc or 'red')
    elseif h == 'chef' then R(hx, hy - 3, hw, 3, 'paper_lt'); P(hx - 1, hy - 3, 'paper_lt'); P(hx + hw, hy - 3, 'paper_lt')
    elseif h == 'kerchief' then R(hx, hy - 1, hw, 1, o.hatc); P(hx - 1, hy, o.hatc); P(hx - 2, hy + 1, o.hatc)
    elseif h == 'tricorn' then R(hx - 2, hy - 1, hw + 4, 1, 'ink'); R(hx, hy - 2, hw, 1, 'ink'); P(hx + 1, hy - 1, 'gold')
    elseif h == 'hood' then R(hx - 1, hy - 1, hw + 1, 1, o.hatc); for y = hy, hy + 4 do P(hx - 1, y, o.hatc) end end
    -- front arm (forward on frame 0, or holding something)
    if o.hold then P(tx1, S.ty + 1, arm); P(tx1 + 1, S.ty + 2, arm); P(tx1 + 2, S.ty + 2, sk)
    elseif f == 0 then P(tx1, S.ty + 1, arm); P(tx1 + 1, S.ty + 2, arm); P(tx1 + 1, S.ty + 3, sk)
    else P(tx1, S.ty + 1, arm); P(tx1, S.ty + 2, arm); P(tx1, S.ty + 3, sk) end
    if o.extra then o.extra(c, ox, oy, S, f) end
  end
  local function npc(id, w, h, desc, draw)
    for f = 0, 1 do
      add('npc', 'prop_npc_' .. id .. '_' .. f, w, h, nil, f == 0 and ('Villager: ' .. desc .. ' (walk frames _0/_1)') or ('Villager: ' .. desc .. ', frame 2'), function(c) draw(c, f); c:outline('ink') end)
    end
  end
  local function P(c, x, y, col) c:px(x, y, col) end
  -- Accessories, in front of the body (x right of the torso = held forward)
  local function basket(col) return function(c, ox, oy, S) c:rect(ox + 9, oy + S.ty + 3, 3, 2, 'oak'); c:hline(ox + 9, oy + S.ty + 2, 3, col or 'wood'); P(c, ox + 10, oy + S.ty + 2, 'red') end end
  local function cane() return function(c, ox, oy, S) c:vline(ox + 10, oy + S.ty + 2, S.lb - S.ty - 1, 'wood'); P(c, ox + 9, oy + S.ty + 2, 'wood') end end

  -- People
  npc('farmer', 12, 19, 'farmer in a straw hat', function(c, f) person(c, { hat = 'straw', shirt = 'green', shirt2 = 'green_dk', pants = 'blue', hair = 'wood', belt = 'wood_dk' }, f) end)
  npc('farmwife', 12, 19, 'farmer with a bonnet and a basket', function(c, f) person(c, { hat = 'bonnet', hatc = 'paper_lt', shirt = 'red', shirt2 = 'rust', skirt = 'red', skirt2 = 'rust', apron = 'paper', hold = true, extra = basket('gold') }, f) end)
  npc('baker', 12, 19, 'baker with a loaf', function(c, f) person(c, { hat = 'chef', shirt = 'paper_lt', shirt2 = 'paper_dk', pants = 'gray', apron = 'paper', hair = 'wood_md', hold = true, extra = function(c, ox, oy, S) c:round(ox + 8, oy + S.ty + 2, 4, 2, 1, 'honey'); P(c, ox + 9, oy + S.ty + 2, 'gold') end }, f) end)
  npc('smith', 12, 19, 'blacksmith with a hammer', function(c, f) person(c, { shirt = 'gray', shirt2 = 'gray_dk', apron = 'wood_dk', pants = 'wood_dk', hair = 'ink', beard = 'ink', skin = 'skin_dk', hold = true, extra = function(c, ox, oy, S) c:vline(ox + 10, oy + S.ty - 1, 4, 'wood'); c:rect(ox + 9, oy + S.ty - 2, 3, 2, 'steel') end }, f) end)
  npc('milkmaid', 12, 19, 'milkmaid with a bucket', function(c, f) person(c, { hat = 'kerchief', hatc = 'blue_lt', shirt = 'blue', shirt2 = 'blue_dk', skirt = 'blue', apron = 'paper_lt', hair = 'gold', hold = true, extra = function(c, ox, oy, S) c:rect(ox + 9, oy + S.ty + 4, 3, 3, 'gray_lt'); c:hline(ox + 9, oy + S.ty + 4, 3, 'paper_lt') end }, f) end)
  npc('oldman', 12, 19, 'old man with a cane', function(c, f) person(c, { shirt = 'wood', shirt2 = 'wood_md', pants = 'gray_dk', hair = 'gray_lt', beard = 'paper', hat = 'cap', hatc = 'gray', hold = true, extra = cane() }, f) end)
  npc('oldwoman', 12, 19, 'grandmother with a shawl', function(c, f) person(c, { shirt = 'plum', shirt2 = 'wood_dk', skirt = 'gray_dk', hair = 'gray_lt', hairStyle = 'bun', apron = 'blue_lt', hold = true, extra = cane() }, f) end)
  npc('woodcutter', 12, 19, 'woodcutter with an axe', function(c, f) person(c, { shirt = 'red', shirt2 = 'rust', pants = 'blue_dk', hair = 'orange', beard = 'orange', hat = 'cap', hatc = 'green_dk', extra = function(c, ox, oy, S) c:vline(ox + 3, oy + S.ty - 3, 6, 'wood'); c:rect(ox + 1, oy + S.ty - 4, 2, 3, 'steel') end }, f) end)
  npc('fisher', 12, 19, 'fisherman with a rod and a fish', function(c, f) person(c, { hat = 'cap', hatc = 'blue_dk', shirt = 'cream', shirt2 = 'paper_dk', pants = 'wood_md', hair = 'wood', beard = 'wood_lt', extra = function(c, ox, oy, S) for k = 0, 6 do P(c, ox + 2 - k // 3, oy + S.ty + 3 - k, 'wood') end; c:hline(ox + 9, oy + S.ty + 5, 3, 'steel'); P(c, ox + 8, oy + S.ty + 5, 'blue_lt') end }, f) end)
  npc('merchant', 12, 19, 'merchant with a sack on his back', function(c, f) person(c, { shirt = 'oak', shirt2 = 'wood', pants = 'wood_dk', hair = 'ink', hat = 'cap', hatc = 'rust', extra = function(c, ox, oy, S) c:round(ox + 0, oy + S.ty - 1, 4, 5, 1, 'paper_dk'); P(c, ox + 1, oy + S.ty, 'paper') end }, f) end)
  npc('priest', 12, 19, 'priest in a dark robe', function(c, f) person(c, { shirt = 'gray_dk', shirt2 = 'ink', skirt = 'gray_dk', skirt2 = 'ink', legs = 'gray_dk', hair = 'gray', extra = function(c, ox, oy, S) c:vline(ox + 6, oy + S.ty, 2, 'paper_lt'); P(c, ox + 6, oy + S.ty + 4, 'gold') end }, f) end)
  npc('mayor', 12, 19, 'mayor in a top hat with a gold chain', function(c, f) person(c, { hat = 'top', hatc = 'red', shirt = 'plum', shirt2 = 'ink', pants = 'ink', hair = 'gray', beard = 'gray_lt', extra = function(c, ox, oy, S) P(c, ox + 5, oy + S.ty + 1, 'gold'); P(c, ox + 6, oy + S.ty + 2, 'gold'); P(c, ox + 7, oy + S.ty + 1, 'gold') end }, f) end)
  npc('crier', 12, 19, 'town crier ringing a bell', function(c, f) person(c, { hat = 'tricorn', shirt = 'red', shirt2 = 'rust', pants = 'paper', hair = 'paper', belt = 'gold', hold = true, extra = function(c, ox, oy, S) c:rect(ox + 9, oy + S.ty + 1 - f, 2, 2, 'gold'); P(c, ox + 9, oy + S.ty + 3 - f, 'oak') end }, f) end)
  npc('postman', 12, 19, 'postman with a satchel', function(c, f) person(c, { hat = 'cap', hatc = 'blue_dk', shirt = 'blue', shirt2 = 'blue_dk', pants = 'blue_dk', hair = 'wood', extra = function(c, ox, oy, S) c:rect(ox + 2, oy + S.ty + 3, 3, 3, 'oak'); P(c, ox + 5, oy + S.ty, 'oak'); P(c, ox + 6, oy + S.ty + 1, 'oak'); P(c, ox + 3, oy + S.ty + 4, 'paper_lt') end }, f) end)
  npc('student', 12, 19, 'student reading a book', function(c, f) person(c, { shirt = 'green_lt', shirt2 = 'green', pants = 'wood_md', hair = 'gold', hairStyle = 'long', hold = true, extra = function(c, ox, oy, S) c:rect(ox + 9, oy + S.ty, 2, 3, 'red'); P(c, ox + 9, oy + S.ty, 'paper_lt') end }, f) end)
  npc('flowergirl', 12, 19, 'young woman with flowers', function(c, f) person(c, { shirt = 'paper_lt', shirt2 = 'paper_dk', skirt = 'green', skirt2 = 'green_dk', hair = 'rust', hairStyle = 'long', cheek = 'skin_dk', hold = true, extra = function(c, ox, oy, S) c:vline(ox + 10, oy + S.ty, 2, 'green'); P(c, ox + 10, oy + S.ty - 1, 'red'); P(c, ox + 11, oy + S.ty, 'gold'); P(c, ox + 9, oy + S.ty, 'paper_lt') end }, f) end)
  npc('shepherd', 12, 19, 'shepherd with a crook', function(c, f) person(c, { hat = 'hood', hatc = 'wood', shirt = 'wood_lt', shirt2 = 'wood', pants = 'wood_md', hair = 'wood_dk', beard = 'wood_dk', hold = true, extra = function(c, ox, oy, S) c:vline(ox + 10, oy + S.ty - 3, S.lb - S.ty + 3, 'wood'); P(c, ox + 11, oy + S.ty - 4, 'wood'); P(c, ox + 11, oy + S.ty - 3, 'wood') end }, f) end)
  npc('painter', 12, 19, 'painter carrying a canvas', function(c, f) person(c, { hat = 'cap', hatc = 'red', shirt = 'paper', shirt2 = 'paper_dk', pants = 'gray', hair = 'ink', extra = function(c, ox, oy, S) c:rect(ox + 0, oy + S.ty - 1, 3, 5, 'paper_lt'); P(c, ox + 1, oy + S.ty, 'blue_lt'); P(c, ox + 1, oy + S.ty + 2, 'green') end }, f) end)
  -- Kids
  npc('boy', 10, 15, 'boy in a cap', function(c, f) person(c, { size = 'kid', hat = 'cap', hatc = 'red', shirt = 'blue', shirt2 = 'blue_dk', pants = 'wood_md', hair = 'wood' }, f) end)
  npc('girl', 10, 15, 'girl with pigtails', function(c, f) person(c, { size = 'kid', shirt = 'red', skirt = 'red', skirt2 = 'rust', hair = 'gold', hairStyle = 'pigtails', ribbon = 'blue_lt', cheek = 'skin_dk' }, f) end)
  npc('balloonkid', 10, 22, 'kid with a red balloon', function(c, f) person(c, { size = 'kid', shirt = 'green', shirt2 = 'green_dk', pants = 'blue', hair = 'ink', hold = true, extra = function(c, ox, oy, S) c:vline(ox + 8, oy + 2, S.ty, 'paper_dk'); c:disc(8.5, 2.5 - f * 0.5, 2, 'red'); P(c, 8, 1, 'paper_lt') end }, f, 0, 7) end)
  npc('hoopkid', 14, 15, 'kid rolling a hoop', function(c, f) person(c, { size = 'kid', shirt = 'gold', shirt2 = 'orange', pants = 'wood_md', hair = 'rust', hold = true, extra = function(c, ox, oy, S)
      for a = 0, 15 do local t = a / 16 * 6.283; P(c, ox + 10 + math.floor(math.cos(t) * 2.6 + 0.5), oy + S.lb - 2 + math.floor(math.sin(t) * 2.6 + 0.5), 'wood') end
    end }, f) end)
  npc('toddler', 9, 13, 'toddler wobbling along', function(c, f) person(c, { size = 'kid', shirt = 'paper_lt', shirt2 = 'paper_dk', pants = 'blue_lt', hair = 'gold', cheek = 'skin_dk' }, f, 0, -2) end)
  -- Family and animals with people
  npc('pram', 20, 19, 'mother pushing a pram', function(c, f) person(c, { shirt = 'blue_lt', shirt2 = 'blue', skirt = 'blue', hair = 'wood_dk', hairStyle = 'bun', hold = true, extra = function(c, ox, oy, S)
      c:round(12, 9, 7, 5, 2, 'cream'); c:hline(12, 9, 7, 'paper_dk'); c:hline(11, 9, 2, 'gray_dk')
      c:disc(13, 16, 1.4, 'gray_dk'); c:disc(18, 16, 1.4, 'gray_dk'); P(c, 16, 10, 'skin')
    end }, f) end)
  local function horse(c, f, ox, oy)
    -- 16x12 horse facing right, legs swap per frame
    c:rect(ox + 2, oy + 3, 11, 5, 'wood'); c:hline(ox + 2, oy + 7, 11, 'wood_md')
    c:rect(ox + 12, oy, 3, 5, 'wood'); c:rect(ox + 14, oy + 1, 2, 3, 'wood'); P(c, ox + 15, oy + 3, 'wood_md'); P(c, ox + 13, oy + 1, 'ink')
    for y = 0, 4 do P(c, ox + 11, oy + y, 'wood_dk') end
    c:vline(ox + 1, oy + 3, 4, 'wood_dk'); P(c, ox, oy + 6, 'wood_dk')
    local lg = f == 0 and { 2, 5, 9, 12 } or { 3, 4, 10, 11 }
    for _, x in ipairs(lg) do c:vline(ox + x, oy + 8, 3, 'wood_md'); P(c, ox + x, oy + 11, 'ink') end
  end
  npc('horseman', 28, 20, 'man walking his horse', function(c, f)
    horse(c, f, 11, 7)
    person(c, { shirt = 'green_dk', shirt2 = 'green_xd', pants = 'wood_md', hat = 'straw', hair = 'wood', hold = true }, f, 0, 0)
    c:hline(10, 9, 13, 'wood_dk')
  end)
  npc('rider', 18, 24, 'rider on a horse', function(c, f)
    horse(c, f, 1, 12)
    c:rect(5, 8, 4, 6, 'red'); c:vline(5, 8, 6, 'rust'); c:rect(5, 4, 4, 4, 'skin'); P(c, 8, 5, 'ink')
    c:hline(4, 3, 6, 'ink'); c:rect(5, 1, 4, 2, 'ink'); c:vline(6, 14, 3, 'blue_dk'); P(c, 6, 17, 'wood_dk')
  end)
  -- Animals
  npc('dog', 12, 8, 'dog', function(c, f)
    c:rect(2, 2, 7, 3, 'wood_lt'); c:hline(2, 4, 7, 'wood')
    c:rect(8, 0, 3, 3, 'wood_lt'); P(c, 10, 2, 'ink'); P(c, 8, 0, 'wood'); P(c, 11, 2, 'wood_dk')
    P(c, 1, 1 + f, 'wood_lt'); P(c, 0, f, 'wood_lt')
    local lg = f == 0 and { 2, 4, 6, 8 } or { 3, 3, 7, 7 }
    for _, x in ipairs(lg) do c:vline(x, 5, 2, 'wood') end
  end)
  npc('cat', 10, 8, 'orange cat', function(c, f)
    c:rect(2, 3, 5, 2, 'orange'); c:hline(2, 4, 5, 'rust')
    c:rect(6, 1, 3, 3, 'orange'); P(c, 6, 0, 'orange'); P(c, 8, 0, 'orange'); P(c, 8, 2, 'ink')
    c:vline(1, 0 + f, 3, 'orange'); P(c, 0, f, 'orange')
    local lg = f == 0 and { 2, 6 } or { 3, 5 }
    for _, x in ipairs(lg) do c:vline(x, 5, 2, 'orange') end
  end)
  npc('chicken', 8, 8, 'chicken', function(c, f)
    c:round(1, 2 + f, 5, 4, 1, 'paper_lt'); c:hline(1, 5 + f, 5, 'paper_dk')
    c:rect(4, f, 2, 3, 'paper_lt'); P(c, 6, 1 + f, 'gold'); P(c, 4, f - 1 >= 0 and f - 1 or 0, 'red'); P(c, 5, 1 + f, 'ink')
    if f == 0 then c:vline(3, 6, 1, 'orange'); P(c, 4, 6, 'orange') end
  end)
  npc('goose', 9, 10, 'white goose', function(c, f)
    c:round(1, 4, 6, 4, 1, 'paper_lt'); c:hline(1, 7, 6, 'gray_lt')
    c:vline(6, 1, 4, 'paper_lt'); P(c, 7, 1, 'paper_lt'); P(c, 8, 2, 'orange'); P(c, 7, 1, 'ink')
    local lg = f == 0 and { 3, 5 } or { 4, 4 }
    for _, x in ipairs(lg) do P(c, x, 8, 'orange'); P(c, x + 1, 9, 'orange') end
  end)
  npc('sheep', 12, 9, 'woolly sheep', function(c, f)
    for _, d in ipairs({ { 3, 3.5, 2.4 }, { 6, 3, 2.6 }, { 8, 4, 2.2 }, { 5, 5, 2.4 } }) do c:disc(d[1], d[2], d[3], 'paper_lt') end
    c:hline(2, 6, 8, 'paper_dk')
    c:rect(9, 2, 2, 3, 'gray_dk'); P(c, 10, 2, 'ink')
    local lg = f == 0 and { 3, 8 } or { 4, 7 }
    for _, x in ipairs(lg) do c:vline(x, 7, 2, 'gray_dk') end
  end)
  -- Speech bubbles (reactions)
  local function bubble(id, desc, sym)
    add('npc', 'prop_npc_say_' .. id, 9, 9, nil, 'Villager bubble: ' .. desc, function(c)
      c:round(0, 0, 9, 7, 2, 'paper_lt'); P(c, 2, 7, 'paper_lt'); P(c, 2, 8, 'paper_lt')
      sym(c)
      c:outline('ink')
    end)
  end
  bubble('heart', 'heart', function(c) P(c, 3, 2, 'red'); P(c, 5, 2, 'red'); c:hline(3, 3, 3, 'red'); P(c, 4, 4, 'red') end)
  bubble('note', 'humming a tune', function(c) c:vline(5, 1, 4, 'ink'); P(c, 6, 1, 'ink'); P(c, 4, 4, 'ink'); P(c, 3, 4, 'ink') end)
  bubble('excl', 'exclamation', function(c) c:vline(4, 1, 3, 'red'); P(c, 4, 5, 'red') end)
  bubble('coin', 'coin (business)', function(c) c:disc(4.5, 3, 1.8, 'gold'); P(c, 4, 2, 'paper_lt') end)
  bubble('zzz', 'sleepy', function(c) c:hline(2, 2, 3, 'blue'); P(c, 3, 3, 'blue'); c:hline(2, 4, 3, 'blue'); P(c, 6, 1, 'blue_lt') end)
  bubble('chair', 'wants a chair', function(c) c:vline(3, 1, 5, 'wood'); c:hline(3, 3, 3, 'wood'); c:vline(5, 3, 3, 'wood') end)

  -- Sky ----------------------------------------------------------------------------------------
  add('sky', 'prop_cloud_a', 30, 10, nil, 'Cloud, large', function(c)
    for _, d in ipairs({ { 7, 6, 4 }, { 13, 4.5, 4.5 }, { 20, 5, 4 }, { 25, 7, 3 } }) do c:disc(d[1], d[2], d[3], 'paper') end
    c:rect(4, 7, 23, 3, 'paper')
    c:hline(5, 9, 21, 'paper_dk')
  end)
  add('sky', 'prop_cloud_b', 18, 8, nil, 'Cloud, small', function(c)
    for _, d in ipairs({ { 5, 5, 3 }, { 10, 3.6, 3.6 }, { 14, 5, 2.6 } }) do c:disc(d[1], d[2], d[3], 'paper') end
    c:rect(3, 5, 12, 3, 'paper')
    c:hline(4, 7, 10, 'paper_dk')
  end)
  add('sky', 'prop_pine_far', 9, 16, nil, 'Distant pine silhouette', function(c)
    for y = 0, 12 do
      local half = math.floor(y / 2.6) + (y % 3 == 0 and 0 or 1)
      c:hline(4 - half, y, half * 2 + 1, 'green_dk')
    end
    c:vline(4, 13, 3, 'wood_dk')
    for y = 2, 11, 3 do c:px(4 - math.floor(y / 2.6), y, 'green') end
  end)
  return A
end
