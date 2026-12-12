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
  add('shell', 'prop_roof_gable', 176, 36, nil, 'Gable roof seen from the front: slate trim, plank gable, round vent', function(c)
    local cx = 88
    for y = 0, 35 do
      local half = 4 + y * 2.4
      for x = 0, 175 do
        local d = half - math.abs(x + 0.5 - cx)           -- distance inside the roof edge
        if d >= 0 then
          local col
          if d < 1 then col = 'ink'
          elseif d < 3 then col = 'gray'
          elseif d < 5 then col = 'gray_dk'
          elseif d < 6 then col = 'ink'
          else
            local px = x % 6                              -- vertical gable planks
            col = px == 0 and 'wood_md' or (px == 1 and 'honey' or 'oak')
          end
          c:px(x, y, col)
        end
      end
    end
    c:hline(0, 35, 176, 'ink')
    -- round vent
    c:disc(cx, 12, 4.6, 'ink'); c:disc(cx, 12, 3.6, 'ui_dark')
    for _, y in ipairs({ 10, 12, 14 }) do c:hline(cx - 3, y, 6, 'wood') end
  end)
  add('shell', 'prop_sign', 16, 12, { 4, 4, 4, 4 }, 'Hanging name board (9-slice), text drawn on top', function(c)
    c:rect(1, 1, 14, 10, 'oak')
    c:hline(1, 1, 14, 'honey'); c:hline(1, 9, 14, 'wood'); c:hline(1, 10, 14, 'wood_md')
    c:frame(0, 0, 16, 12, 'ink', true)
    c:px(2, 2, 'gray_lt'); c:px(13, 2, 'gray_lt')          -- nails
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
