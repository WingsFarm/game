-- House art: the crew's home interior (bunk beds, wardrobe, stove), gift boxes and worker gear.
-- Interior pieces are shown at 2x like the building props (INSIDE_SCALE); icons at 2/3 like the UI
-- kit; hats are drawn at the worker sprite's own pixel size and sit on its head.
return function(W)
  local A = {}
  local function add(group, name, w, h, slice, desc, draw)
    A[#A + 1] = { group = group, name = name, w = w, h = h, slice = slice, desc = desc, draw = draw }
  end
  local function icon(group, name, desc, draw)
    add(group, name, 24, 24, nil, desc, function(c) draw(c); c:outline('ink') end)
  end

  -- Room -------------------------------------------------------------------------------------------
  add('house', 'house_wall', 16, 16, nil, 'Log wall (tiles both ways)', function(c)
    for y = 0, 15 do c:hline(0, y, 16, (y % 8 < 6) and 'wood' or 'wood_md') end
    for y = 0, 15, 8 do c:hline(0, y, 16, 'oak'); c:hline(0, y + 6, 16, 'wood_md'); c:hline(0, y + 7, 16, 'wood_dk') end
    c:px(5, 3, 'wood_md'); c:px(12, 11, 'wood_md'); c:px(13, 11, 'wood_md')
  end)
  add('house', 'house_floor', 16, 8, nil, 'Floorboards (tiles horizontally)', function(c)
    c:rect(0, 0, 16, 8, 'oak'); c:hline(0, 0, 16, 'honey'); c:hline(0, 7, 16, 'wood_md')
    c:vline(0, 1, 6, 'wood'); c:vline(9, 1, 6, 'wood'); c:px(4, 4, 'wood'); c:px(13, 3, 'wood')
  end)
  add('house', 'house_beam', 16, 6, nil, 'Loft floor beam (tiles horizontally)', function(c)
    c:rect(0, 0, 16, 6, 'wood_md'); c:hline(0, 0, 16, 'oak'); c:hline(0, 5, 16, 'wood_dk')
    c:px(3, 2, 'gray'); c:px(11, 2, 'gray')
  end)
  add('house', 'house_window', 20, 18, nil, 'Window (the game tints the panes with the sky)', function(c)
    c:rect(0, 0, 20, 18, 'wood_md'); c:rect(2, 2, 16, 13, 'blue_lt')
    c:vline(9, 2, 13, 'wood_md'); c:vline(10, 2, 13, 'wood_md'); c:hline(2, 8, 16, 'wood_md')
    c:px(3, 3, 'paper_lt'); c:px(4, 3, 'paper_lt'); c:px(3, 4, 'paper_lt'); c:px(12, 3, 'paper_lt')
    c:rect(0, 15, 20, 3, 'oak'); c:hline(0, 15, 20, 'honey')
    c:outline('ink')
  end)
  add('house', 'house_panes', 16, 13, nil, 'Window panes only (tinted by the time of day, over house_window)', function(c)
    c:rect(0, 0, 16, 13, 'paper_lt'); c:rect(7, 0, 2, 13, '.'); c:rect(0, 6, 16, 1, '.')
  end)
  add('house', 'house_bunk', 32, 46, nil, 'Bunk bed frame: two bunks (mattresses are separate)', function(c)
    c:rect(0, 0, 3, 46, 'wood'); c:rect(29, 0, 3, 46, 'wood')
    c:vline(0, 0, 46, 'oak'); c:vline(29, 0, 46, 'oak'); c:vline(2, 0, 46, 'wood_md'); c:vline(31, 0, 46, 'wood_md')
    c:rect(3, 16, 26, 3, 'wood'); c:hline(3, 16, 26, 'oak'); c:hline(3, 18, 26, 'wood_dk')
    c:rect(3, 40, 26, 3, 'wood'); c:hline(3, 40, 26, 'oak'); c:hline(3, 42, 26, 'wood_dk')
    c:rect(3, 4, 26, 2, 'wood_md')                       -- top rail
    for y = 21, 37, 4 do c:hline(30, y, 2, 'honey') end   -- ladder rungs on the right post
    c:outline('ink')
  end)
  add('house', 'house_mattress', 26, 6, nil, 'Made bed: mattress, pillow, quilt (over a bunk)', function(c)
    c:rect(0, 2, 26, 4, 'paper'); c:hline(0, 5, 26, 'paper_dk')
    c:round(1, 0, 7, 4, 1, 'paper_lt')                     -- pillow
    c:rect(9, 1, 17, 4, 'red'); c:hline(9, 1, 17, 'skin_dk')
    for x = 11, 25, 4 do c:vline(x, 2, 3, 'rust') end      -- quilt squares
    c:hline(9, 4, 17, 'rust')
  end)
  add('house', 'house_sleeper', 26, 9, nil, 'Worker asleep under the quilt (over a made bed)', function(c)
    c:disc(4.5, 3.5, 3.2, 'skin'); c:rect(2, 0, 6, 3, 'wood_md'); c:px(6, 4, 'ink')    -- head, hair, closed eye
    c:round(8, 2, 18, 6, 3, 'red'); c:hline(9, 2, 15, 'skin_dk')
    for x = 12, 24, 4 do c:vline(x, 3, 4, 'rust') end
    c:hline(8, 7, 18, 'rust')
  end)
  add('house', 'house_wardrobe', 26, 42, nil, 'Wardrobe (tap: gifts and gear)', function(c)
    c:rect(0, 2, 26, 40, 'wood'); c:rect(0, 0, 26, 3, 'oak'); c:hline(0, 0, 26, 'honey')
    c:frame(2, 5, 10, 33, 'wood_md'); c:frame(14, 5, 10, 33, 'wood_md')
    c:rect(3, 6, 8, 31, 'oak'); c:rect(15, 6, 8, 31, 'oak')
    c:vline(3, 6, 31, 'honey'); c:vline(15, 6, 31, 'honey')
    c:px(11, 21, 'gold'); c:px(14, 21, 'gold')
    c:rect(1, 40, 3, 2, 'wood_dk'); c:rect(22, 40, 3, 2, 'wood_dk')
    c:outline('ink')
  end)
  add('house', 'house_stove', 22, 40, nil, 'Iron stove with a pipe (glows at night)', function(c)
    c:rect(9, 0, 4, 18, 'gray_dk'); c:vline(9, 0, 18, 'gray')
    c:rect(1, 18, 20, 18, 'gray_dk'); c:rect(0, 18, 22, 3, 'gray'); c:hline(0, 18, 22, 'steel')
    c:rect(5, 24, 12, 8, 'ink'); c:rect(6, 27, 10, 4, 'orange'); c:hline(7, 29, 8, 'gold')
    c:rect(2, 36, 3, 4, 'gray_dk'); c:rect(17, 36, 3, 4, 'gray_dk')
    c:outline('ink')
  end)
  add('house', 'house_rug', 48, 6, nil, 'Braided rug', function(c)
    c:round(0, 0, 48, 6, 3, 'red'); c:round(3, 1, 42, 4, 2, 'orange'); c:round(8, 2, 32, 2, 1, 'gold')
  end)
  add('house', 'house_shelf', 30, 12, nil, 'Wall shelf with mugs and a lantern', function(c)
    c:rect(0, 9, 30, 3, 'oak'); c:hline(0, 9, 30, 'honey'); c:rect(3, 11, 2, 1, 'wood_dk'); c:rect(25, 11, 2, 1, 'wood_dk')
    c:rect(3, 4, 5, 5, 'blue'); c:px(8, 6, 'blue'); c:rect(10, 5, 5, 4, 'paper'); c:px(15, 6, 'paper')
    c:rect(20, 1, 6, 8, 'gray_dk'); c:rect(21, 3, 4, 4, 'gold'); c:hline(21, 0, 4, 'gray')
    c:outline('ink')
  end)
  add('house', 'house_picture', 16, 13, nil, 'Framed picture of the forest', function(c)
    c:rect(0, 0, 16, 13, 'oak'); c:rect(2, 2, 12, 9, 'blue_lt'); c:rect(2, 8, 12, 3, 'green')
    for i = 0, 2 do c:vline(5 + i * 3, 5 - i % 2, 4, 'green_dk') end
    c:outline('ink')
  end)
  add('house', 'house_ladder', 10, 58, nil, 'Ladder up to the loft', function(c)
    c:rect(0, 0, 2, 58, 'wood'); c:rect(8, 0, 2, 58, 'wood')
    for y = 4, 56, 7 do c:hline(2, y, 6, 'oak'); c:hline(2, y + 1, 6, 'wood_md') end
    c:outline('ink')
  end)

  -- Gift boxes (icons, 24px; shown big in the reveal) -------------------------------------------------
  local function giftBox(c, body, dark, ribbon, rdark)
    c:rect(3, 10, 18, 12, body); c:rect(2, 7, 20, 4, body); c:hline(2, 7, 20, ribbon)
    c:shade(dark, function(x, y) return (y >= 20) or (x >= 19 and y >= 7) end)
    c:rect(11, 7, 2, 15, ribbon); c:hline(2, 10, 20, dark)
    c:disc(8.5, 5, 2.6, ribbon); c:disc(15.5, 5, 2.6, ribbon); c:px(8, 5, rdark); c:px(15, 5, rdark)
    c:px(11, 6, rdark); c:px(12, 6, rdark)
  end
  icon('gift', 'gift_common', 'Common gift box (green)', function(c) giftBox(c, 'green', 'green_dk', 'paper', 'paper_dk') end)
  icon('gift', 'gift_rare', 'Rare gift box (blue)', function(c) giftBox(c, 'blue', 'blue_dk', 'gold', 'orange') end)
  icon('gift', 'gift_epic', 'Epic gift box (red with gold ribbon)', function(c)
    giftBox(c, 'red', 'rust', 'gold', 'orange')
    c:px(4, 13, 'paper_lt'); c:px(18, 16, 'paper_lt')
  end)

  -- Gear icons: 4 slots x 4 rarities (common gray, rare blue, epic red, legendary gold) -----------
  -- Hat: straw hat, knit beanie, ranger hat, golden helmet.
  icon('gear', 'gear_hat_common', 'Straw hat (common)', function(c)
    c:ellipse(12, 15, 10, 2.5, 'honey'); c:round(7, 7, 10, 8, 3, 'gold'); c:hline(7, 12, 10, 'rust')
    c:shade('honey', function(x, y) return y >= 8 and y < 12 and x >= 14 end)
  end)
  icon('gear', 'gear_hat_rare', 'Knit beanie (rare)', function(c)
    c:round(5, 6, 14, 12, 6, 'blue'); c:rect(5, 13, 14, 4, 'blue_lt')
    for x = 6, 18, 2 do c:vline(x, 13, 4, 'blue') end
    c:disc(12, 4.5, 2.6, 'paper'); c:shade('blue_dk', function(x, y) return y < 13 and x >= 15 end)
  end)
  icon('gear', 'gear_hat_epic', 'Ranger hat (epic)', function(c)
    c:ellipse(12, 15, 11, 2.6, 'rust'); c:round(6, 5, 12, 10, 3, 'red'); c:hline(7, 7, 10, 'skin_dk')
    c:rect(6, 12, 12, 2, 'gold'); c:px(12, 6, 'rust'); c:px(11, 6, 'rust')
  end)
  icon('gear', 'gear_hat_legendary', 'Golden helmet (legendary)', function(c)
    c:round(5, 5, 14, 12, 6, 'gold'); c:rect(3, 15, 18, 3, 'orange'); c:hline(3, 15, 18, 'gold')
    c:rect(11, 3, 2, 12, 'orange'); c:px(8, 8, 'paper_lt'); c:px(9, 7, 'paper_lt')
    c:shade('orange', function(x, y) return y < 15 and x >= 16 end)
  end)
  -- Shirt: tee, flannel, padded jacket, golden vest.
  local function shirt(c, body, dark, trim)
    c:rect(6, 5, 12, 16, body); c:rect(2, 5, 5, 7, body); c:rect(17, 5, 5, 7, body)
    c:hline(9, 5, 6, trim); c:px(9, 6, trim); c:px(14, 6, trim)
    c:shade(dark, function(x, y) return x >= 16 or y >= 19 end)
  end
  icon('gear', 'gear_shirt_common', 'Work tee (common)', function(c) shirt(c, 'gray_lt', 'gray', 'steel') end)
  icon('gear', 'gear_shirt_rare', 'Flannel shirt (rare)', function(c)
    shirt(c, 'blue', 'blue_dk', 'paper')
    for y = 7, 19, 4 do c:hline(6, y, 12, 'blue_lt') end
    for x = 8, 16, 4 do c:vline(x, 5, 16, 'blue_dk') end
  end)
  icon('gear', 'gear_shirt_epic', 'Padded jacket (epic)', function(c)
    shirt(c, 'red', 'rust', 'paper'); c:vline(12, 7, 14, 'gold')
    for y = 9, 18, 3 do c:hline(6, y, 12, 'rust') end
    c:rect(3, 11, 3, 2, 'paper'); c:rect(18, 11, 3, 2, 'paper')
  end)
  icon('gear', 'gear_shirt_legendary', 'Golden vest (legendary)', function(c)
    shirt(c, 'gold', 'orange', 'paper_lt'); c:vline(12, 7, 14, 'orange')
    c:px(10, 10, 'paper_lt'); c:px(10, 14, 'paper_lt'); c:px(14, 10, 'orange'); c:px(14, 14, 'orange')
  end)
  -- Boots: work boots, rain boots, steel-toes, golden boots.
  local function boots(c, body, dark, sole)
    for _, x0 in ipairs({ 2, 13 }) do
      c:rect(x0 + 2, 5, 6, 12, body); c:rect(x0, 15, 10, 4, body); c:hline(x0, 19, 10, sole); c:hline(x0, 20, 10, sole)
      c:shade(dark, function(x, y) return x >= x0 + 6 and x < x0 + 10 and y >= 5 and y < 19 end)
    end
  end
  icon('gear', 'gear_boots_common', 'Work boots (common)', function(c) boots(c, 'wood', 'wood_md', 'wood_dk'); c:hline(4, 8, 6, 'honey'); c:hline(15, 8, 6, 'honey') end)
  icon('gear', 'gear_boots_rare', 'Rain boots (rare)', function(c) boots(c, 'blue', 'blue_dk', 'gray_dk'); c:vline(5, 6, 9, 'blue_lt'); c:vline(16, 6, 9, 'blue_lt') end)
  icon('gear', 'gear_boots_epic', 'Steel-toe boots (epic)', function(c)
    boots(c, 'red', 'rust', 'gray_dk'); c:rect(2, 15, 4, 4, 'steel'); c:rect(13, 15, 4, 4, 'steel')
  end)
  icon('gear', 'gear_boots_legendary', 'Golden boots (legendary)', function(c)
    boots(c, 'gold', 'orange', 'wood_dk'); c:px(5, 7, 'paper_lt'); c:px(16, 7, 'paper_lt')
    c:rect(10, 2, 2, 2, 'paper_lt'); c:px(21, 3, 'paper_lt')
  end)
  -- Tool: axes in stone, iron, steel double-bit, gold.
  local function axe(c, head, hdark, handle, double)
    c:rect(10, 3, 3, 20, handle); c:vline(10, 3, 20, 'honey')                 -- handle
    local function blade(dir)
      for i = 0, 8 do
        local h = 3 + math.floor(i * 0.7)                                       -- flares toward the edge
        local x = dir > 0 and 13 + i or 9 - i
        c:vline(x, 7 - math.floor(h / 2), h + 3, head)
      end
      local edge = dir > 0 and 21 or 1
      c:vline(edge, 2, 12, hdark)
    end
    blade(1)
    if double then blade(-1) end
    c:rect(9, 5, 5, 5, hdark); c:px(15, 6, 'paper_lt'); c:px(16, 6, 'paper_lt')
  end
  icon('gear', 'gear_tool_common', 'Stone axe (common)', function(c) axe(c, 'gray', 'gray_dk', 'wood', false) end)
  icon('gear', 'gear_tool_rare', 'Iron axe (rare)', function(c) axe(c, 'steel', 'blue_lt', 'oak', false) end)
  icon('gear', 'gear_tool_epic', 'Double-bit axe (epic)', function(c) axe(c, 'steel', 'gray', 'red', true) end)
  icon('gear', 'gear_tool_legendary', 'Golden axe (legendary)', function(c) axe(c, 'gold', 'orange', 'wood_dk', true) end)

  -- Hats worn on the worker sprite (its own pixel size; the game places them on the head) --------
  add('hat', 'hat_common', 12, 6, nil, 'Straw hat, worn', function(c)
    c:hline(0, 5, 12, 'honey'); c:round(3, 0, 6, 5, 2, 'gold'); c:hline(3, 4, 6, 'rust'); c:outline('ink')
  end)
  add('hat', 'hat_rare', 10, 6, nil, 'Knit beanie, worn', function(c)
    c:round(1, 1, 8, 5, 3, 'blue'); c:hline(1, 5, 8, 'blue_lt'); c:px(4, 0, 'paper'); c:px(5, 0, 'paper'); c:outline('ink')
  end)
  add('hat', 'hat_epic', 12, 6, nil, 'Ranger hat, worn', function(c)
    c:hline(0, 5, 12, 'rust'); c:round(3, 0, 6, 5, 2, 'red'); c:hline(3, 4, 6, 'gold'); c:outline('ink')
  end)
  add('hat', 'hat_legendary', 10, 7, nil, 'Golden helmet, worn', function(c)
    c:round(1, 1, 8, 6, 3, 'gold'); c:hline(0, 6, 10, 'orange'); c:vline(5, 0, 6, 'orange'); c:px(3, 2, 'paper_lt'); c:outline('ink')
  end)
  return A
end
