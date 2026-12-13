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
