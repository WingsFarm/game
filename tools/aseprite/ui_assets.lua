-- Every UI asset: name (= atlas frame name), size, optional 9-slice margins {l, r, t, b}, and how to draw it.
-- Drawn at render density (1.5 art px per layout px): a 24x24 icon shows as 16x16 in the layout.
-- Add an asset here, run `npm run art:ui`, and it is generated, packed and documented.
-- Hand-edited .aseprite files are never overwritten unless you pass --force.
return function(W)
  local A = {}
  local function add(group, name, w, h, slice, desc, draw)
    A[#A + 1] = { group = group, name = name, w = w, h = h, slice = slice, desc = desc, draw = draw }
  end
  local N = 24 -- icon size
  local function icon(group, name, desc, draw) add(group, name, N, N, nil, desc, function(c) draw(c); c:outline('ink') end) end
  local function ascii(group, name, desc, rows)
    for i, r in ipairs(rows) do assert(#r == N, name .. ' row ' .. i .. ' is ' .. #r .. ' wide') end
    add(group, name, N, N, nil, desc, function(c) W.asciiIcon(c, rows) end)
  end
  local BTN = W.BTN

  -- Panels ---------------------------------------------------------------------------------
  add('panel', 'ui_panel_sheet', 36, 36, { 8, 8, 12, 4 }, 'Bottom sheet: dark board, nailed oak rim on top', function(c) W.woodSheet(c, 36, 36) end)
  add('panel', 'ui_panel_popup', 36, 36, { 10, 10, 10, 10 }, 'Small popup: paper card in an oak frame, brass studs', function(c) W.paperCard(c, 36, 36) end)
  add('panel', 'ui_bar_top', 36, 36, { 1, 1, 1, 9 }, 'Top resource bar (36px = 24 layout px), ledge at the bottom', function(c)
    local rows = { 'plum' }
    for _ = 1, 26 do rows[#rows + 1] = 'wood_dk' end
    for _, r in ipairs({ 'wood_md', 'honey', 'oak', 'oak', 'wood', 'wood', 'wood_md', 'plum', 'ink' }) do rows[#rows + 1] = r end
    W.strip(c, 36, rows)
  end)
  add('panel', 'ui_bar_nav', 36, 36, { 1, 1, 7, 1 }, 'Bottom nav bar background, bevelled top edge', function(c)
    local rows = { 'ink', 'honey', 'oak', 'oak', 'wood', 'wood_md', 'plum' }
    for _ = 1, 28 do rows[#rows + 1] = 'wood_dk' end
    rows[#rows + 1] = 'plum'
    W.strip(c, 36, rows)
  end)

  -- Buttons --------------------------------------------------------------------------------
  add('button', 'ui_button_normal', 24, 24, BTN, 'Primary button (buy, collect)', function(c) W.button(c, 0, 0, 24, 24, W.STYLES.green) end)
  add('button', 'ui_button_pressed', 24, 24, BTN, 'Primary button, pressed (face drops 3px)', function(c) W.button(c, 0, 0, 24, 24, W.STYLES.green, true) end)
  add('button', 'ui_button_disabled', 24, 24, BTN, 'Any button, disabled', function(c) W.button(c, 0, 0, 24, 24, W.STYLES.disabled) end)
  add('button', 'ui_button_wood', 24, 24, BTN, 'Secondary button: nav tabs, recipe choices, station chips', function(c) W.button(c, 0, 0, 24, 24, W.STYLES.wood) end)
  add('button', 'ui_button_wood_pressed', 24, 24, BTN, 'Secondary button, pressed', function(c) W.button(c, 0, 0, 24, 24, W.STYLES.wood, true) end)
  add('button', 'ui_button_active', 24, 24, BTN, 'Selected tab / chosen recipe: light wood, pushed in', function(c) W.button(c, 0, 0, 24, 24, W.STYLES.woodLit, true) end)
  add('button', 'ui_button_icon', 30, 30, BTN, 'Small square icon button (close); icon drawn on top', function(c) W.button(c, 0, 0, 30, 30, W.STYLES.wood) end)

  -- Progress bars ----------------------------------------------------------------------------
  add('bar', 'ui_progress_frame', 8, 8, { 2, 2, 2, 2 }, 'Progress bar frame (6px trough)', function(c) W.barFrame(c, 8, 8) end)
  for _, f in ipairs({ { 'green', 'growth' }, { 'yellow', 'work' }, { 'orange', 'chopping' }, { 'lime', 'replanting' }, { 'red', 'storage nearly full' } }) do
    add('bar', 'ui_progress_fill_' .. f[1], 6, 6, { 2, 1, 2, 2 }, 'Progress fill: ' .. f[2], function(c) W.barFill(c, 6, W.STYLES[f[1]]) end)
  end

  -- Map status bubble --------------------------------------------------------------------------
  add('bubble', 'ui_bubble', 34, 34, nil, 'Map status bubble; put a 24x24 icon at (5, 3)', function(c) W.bubble(c, 34, 30) end)

  -- Icons (24x24) ------------------------------------------------------------------------------
  icon('icon', 'icon_coins', 'Coins: gold coin with an embossed pine', function(c)
    c:disc(12, 12, 10, 'orange')
    c:disc(11.5, 11.5, 9, 'gold')
    c:shade('cream', function(x, y) local d = math.sqrt((x + 0.5 - 11.5) ^ 2 + (y + 0.5 - 11.5) ^ 2); return d > 7.5 and x + y < 18 end)
    c:shade('rust', function(x, y) local d = math.sqrt((x + 0.5 - 12) ^ 2 + (y + 0.5 - 12) ^ 2); return d > 9 and x + y > 26 end)
    c:disc(12, 12, 6.4, 'orange'); c:disc(11.6, 11.6, 5.6, 'gold')
    for y, r in pairs({ [8] = { 11, 2 }, [9] = { 10, 4 }, [10] = { 11, 2 }, [11] = { 10, 4 }, [12] = { 9, 6 }, [13] = { 10, 4 }, [14] = { 11, 2 }, [15] = { 11, 2 } }) do
      c:hline(r[1], y, r[2], 'orange')
    end
    c:px(11, 8, 'cream'); c:px(10, 9, 'cream'); c:px(9, 12, 'cream')
  end)
  local function log(c, bark)
    for y = 6, 17 do
      local col = y == 6 and bark[1] or y <= 8 and bark[2] or y <= 13 and bark[3] or y <= 16 and bark[4] or 'plum'
      local inset = (y == 6 or y == 17) and 1 or 0
      c:hline(2 + inset, y, 16 - inset, col)
    end
    for _, d in ipairs({ { 4, 8, 5, 'wood_md' }, { 11, 7, 4, 'oak' }, { 8, 10, 6, 'wood_dk' }, { 3, 12, 3, 'wood_dk' }, { 10, 13, 5, 'wood_dk' }, { 5, 15, 4, 'plum' }, { 12, 16, 3, 'plum' } }) do
      c:hline(d[1], d[2], d[3], d[4])
    end
    c:ellipse(18, 12, 4, 6, bark[5])
    c:ellipse(18.3, 12, 3.1, 5, bark[6])
    c:ellipse(18.3, 12, 2.1, 3.4, bark[7])
    c:ellipse(18.3, 12, 1.2, 2, bark[6])
    c:px(18, 11, bark[5]); c:px(18, 12, bark[5])
  end
  icon('icon', 'icon_log', 'Pine log (also the top bar icon for logs)', function(c)
    log(c, { 'oak', 'wood', 'wood_md', 'wood_dk', 'wood', 'honey', 'oak' })
  end)
  icon('item', 'icon_oak_log', 'Oak log: darker bark and heartwood', function(c)
    log(c, { 'wood', 'wood_md', 'wood_dk', 'plum', 'wood_md', 'oak', 'wood' })
    c:hline(5, 9, 3, 'wood'); c:hline(11, 12, 4, 'wood_md')
  end)
  icon('item', 'icon_birch_log', 'Birch log: white bark with dark marks, pale wood', function(c)
    log(c, { 'paper_lt', 'cream', 'paper_dk', 'gray_lt', 'paper_dk', 'paper', 'honey' })
    for y = 7, 16 do c:hline(2, y, 13, y <= 8 and 'cream' or (y <= 13 and 'paper_dk' or 'gray_lt')) end -- plain white bark
    for _, m in ipairs({ { 4, 9, 3 }, { 10, 8, 2 }, { 7, 12, 4 }, { 3, 14, 2 }, { 12, 15, 2 }, { 13, 11, 2 } }) do c:hline(m[1], m[2], m[3], 'gray_dk') end
  end)
  icon('item', 'icon_maple_log', 'Maple log: reddish bark, a maple leaf on top', function(c)
    log(c, { 'orange', 'rust', 'wood_md', 'wood_dk', 'rust', 'honey', 'oak' })
    c:px(9, 4, 'red'); c:px(8, 5, 'red'); c:px(9, 5, 'orange'); c:px(10, 5, 'red'); c:px(9, 6, 'rust')
  end)
  -- Tree type icons (forest plot tags and the plot pop-up)
  local function treeIcon(c, kind, leaf, bark)
    if kind == 'conifer' then
      c:rect(11, 18, 2, 4, bark[1]); c:vline(11, 18, 4, bark[2])
      for y = 2, 18 do
        local t = (y - 2) / 16
        local tier = math.floor(t * 3)
        local half = math.floor((0.4 + 0.6 * (tier + 1) / 3) * 9 * (0.45 + 0.55 * (t * 3 - tier)) + 0.5)
        for x = 12 - half, 11 + half do c:px(x, y, x < 10 and leaf[1] or (x < 14 and leaf[2] or leaf[3])) end
      end
    else
      c:rect(10, 15, 4, 7, bark[1]); c:vline(10, 15, 7, bark[2])
      if bark[3] then for _, y in ipairs({ 16, 19 }) do c:hline(11, y, 2, bark[3]) end end
      for _, d in ipairs({ { 8, 11, 5 }, { 16, 11, 5 }, { 12, 7, 5.5 }, { 12, 13, 4.5 } }) do c:disc(d[1], d[2], d[3], leaf[2]) end
      c:shade(leaf[3], function(x, y) return x + y > 27 and y < 17 end)
      c:shade(leaf[1], function(x, y) return x + y < 15 end)
    end
  end
  icon('item', 'icon_tree_pine', 'Tree: pine', function(c) treeIcon(c, 'conifer', { 'green_lt', 'green', 'green_dk' }, { 'wood_md', 'wood' }) end)
  icon('item', 'icon_tree_birch', 'Tree: birch (white trunk)', function(c) treeIcon(c, 'leafy', { 'green_lt', 'green_lt', 'green' }, { 'cream', 'paper_lt', 'gray_dk' }) end)
  icon('item', 'icon_tree_oak', 'Tree: oak (dark round crown)', function(c) treeIcon(c, 'leafy', { 'green', 'green_dk', 'green_xd' }, { 'wood_dk', 'wood_md' }) end)
  icon('item', 'icon_tree_maple', 'Tree: maple (autumn colors)', function(c) treeIcon(c, 'leafy', { 'gold', 'orange', 'rust' }, { 'wood_md', 'wood' }) end)
  icon('icon', 'icon_plank', 'Boards (cut lumber)', function(c)
    local function board(x, y, w)
      c:hline(x, y, w, 'paper_dk'); c:hline(x, y + 1, w, 'honey'); c:hline(x, y + 2, w, 'oak'); c:hline(x, y + 3, w, 'oak'); c:hline(x, y + 4, w, 'wood')
      c:vline(x + w - 1, y, 5, 'wood_lt'); c:px(x + w - 1, y + 4, 'wood')
      c:hline(x + 3, y + 2, 4, 'wood'); c:hline(x + 10, y + 3, 4, 'wood'); c:px(x + 8, y + 1, 'oak')
    end
    board(4, 6, 18)
    board(2, 13, 18)
  end)
  icon('icon', 'icon_leg', 'Chair leg (part)', function(c)
    local rows = {}
    for y, hw in pairs({ [2] = 3, [3] = 3, [4] = 3, [5] = 3, [6] = 2, [7] = 3, [8] = 4, [9] = 4, [10] = 3, [11] = 2,
      [12] = 2, [13] = 2, [14] = 2, [15] = 2, [16] = 2, [17] = 2, [18] = 2, [19] = 3, [20] = 3, [21] = 2 }) do rows[#rows + 1] = { y, hw } end
    W.lathe(c, 12, rows, { 'honey', 'honey', 'oak', 'oak', 'wood', 'wood_md' })
    c:hline(9, 5, 6, 'wood'); c:hline(10, 11, 4, 'wood')
  end)
  icon('icon', 'icon_seat', 'Seat (part): board with leg holes', function(c)
    c:round(2, 6, 20, 9, 2, 'oak')
    c:shade('honey', function(x, y) return y == 6 or x == 2 or (y == 7 and x == 3) end)
    c:hline(5, 9, 6, 'wood'); c:hline(12, 11, 6, 'wood'); c:hline(7, 12, 3, 'wood')
    for _, h in ipairs({ { 4, 8 }, { 18, 8 }, { 5, 12 }, { 17, 12 } }) do c:px(h[1], h[2], 'wood_dk'); c:px(h[1] + 1, h[2], 'wood_md') end
    c:rect(3, 15, 18, 2, 'wood'); c:hline(3, 17, 18, 'wood_md')
  end)
  icon('icon', 'icon_backrest', 'Backrest (part)', function(c)
    for _, px in ipairs({ 5, 17 }) do
      c:rect(px, 3, 2, 19, 'oak'); c:vline(px, 3, 19, 'honey'); c:vline(px + 1, 3, 19, 'wood')
      c:rect(px - 1, 1, 4, 2, 'honey'); c:hline(px - 1, 2, 4, 'oak')
      c:px(px, 21, 'wood_md'); c:px(px + 1, 21, 'wood_md')
    end
    for _, sy in ipairs({ 5, 10, 15 }) do
      c:rect(7, sy, 10, 3, 'oak'); c:hline(7, sy, 10, 'honey'); c:hline(7, sy + 2, 10, 'wood')
    end
  end)
  icon('icon', 'icon_chair', 'Chair (product)', function(c)
    for _, px in ipairs({ 6, 16 }) do c:rect(px, 2, 2, 11, 'oak'); c:vline(px, 2, 11, 'honey') end
    for _, sy in ipairs({ 4, 8 }) do c:rect(8, sy, 8, 2, 'oak'); c:hline(8, sy, 8, 'honey') end
    c:rect(7, 17, 1, 4, 'wood_md'); c:rect(16, 17, 1, 4, 'wood_md')   -- back legs
    c:rect(4, 12, 16, 3, 'oak'); c:hline(4, 12, 16, 'honey'); c:hline(5, 13, 6, 'paper_dk')
    c:hline(4, 15, 16, 'wood'); c:hline(4, 16, 16, 'wood_md')
    for _, px in ipairs({ 4, 18 }) do c:rect(px, 17, 2, 5, 'oak'); c:vline(px, 17, 5, 'honey'); c:vline(px + 1, 21, 1, 'wood_md') end
  end)
  icon('icon', 'icon_stool', 'Stool (locked product)', function(c)
    c:ellipse(12, 9.5, 9, 3.5, 'wood')
    c:ellipse(12, 8, 9, 3.2, 'oak')
    c:ellipse(11.5, 7.6, 6.5, 1.8, 'honey')
    c:rect(11, 12, 2, 7, 'wood_md')
    for y = 12, 21 do
      local l = math.floor(5.5 - (y - 12) * 0.25); local r = math.floor(17.5 + (y - 12) * 0.25)
      c:px(l, y, 'honey'); c:px(l + 1, y, 'wood'); c:px(r, y, 'oak'); c:px(r + 1, y, 'wood_md')
    end
    c:hline(6, 17, 12, 'wood_md')
  end)
  icon('icon', 'icon_table', 'Table (locked product)', function(c)
    c:rect(6, 12, 2, 7, 'wood_md'); c:rect(16, 12, 2, 7, 'wood_md')
    c:hline(1, 6, 22, 'honey'); c:rect(1, 7, 22, 2, 'oak'); c:hline(1, 9, 22, 'wood')
    c:hline(4, 7, 5, 'honey'); c:hline(13, 8, 6, 'wood')
    c:rect(3, 10, 18, 2, 'wood_md')
    c:rect(3, 12, 2, 10, 'oak'); c:vline(3, 12, 10, 'honey')
    c:rect(19, 12, 2, 10, 'oak'); c:vline(20, 12, 10, 'wood')
  end)
  -- Workshop parts + products (unlockable recipes)
  local function plank(c, x, y, w, h)       -- lit top/left, dark bottom/right
    c:rect(x, y, w, h, 'oak'); c:hline(x, y, w, 'honey'); c:vline(x, y, h, 'honey')
    c:hline(x, y + h - 1, w, 'wood'); c:vline(x + w - 1, y + 1, h - 1, 'wood')
  end
  icon('icon', 'icon_table_top', 'Table top (part): wide panel, board seams', function(c)
    c:rect(1, 9, 22, 7, 'oak'); c:hline(1, 9, 22, 'honey'); c:hline(1, 15, 22, 'wood')
    c:hline(2, 11, 20, 'wood'); c:hline(2, 13, 20, 'wood'); c:px(7, 10, 'wood_lt'); c:px(15, 14, 'wood_lt')
    c:rect(1, 16, 22, 2, 'wood_md')
  end)
  icon('icon', 'icon_spindle', 'Spindles (part): two turned rods', function(c)
    for _, x in ipairs({ 7, 15 }) do
      c:rect(x, 2, 3, 20, 'oak'); c:vline(x, 2, 20, 'honey'); c:vline(x + 2, 2, 20, 'wood')
      for _, y in ipairs({ 6, 11, 16 }) do c:rect(x - 1, y, 5, 2, 'oak'); c:hline(x - 1, y, 5, 'honey') end
    end
  end)
  icon('icon', 'icon_shelf', 'Shelf (part): board on two brackets', function(c)
    plank(c, 1, 7, 22, 4)
    for _, x in ipairs({ 4, 17 }) do
      for y = 11, 18 do c:hline(x, y, math.max(1, 19 - y), 'wood_md') end
      c:vline(x, 11, 8, 'wood')
    end
  end)
  icon('icon', 'icon_drawer', 'Drawer (part): front with knob', function(c)
    c:rect(2, 7, 20, 12, 'wood'); plank(c, 2, 7, 20, 12)
    c:rect(5, 10, 14, 6, 'oak'); c:frame(5, 10, 14, 6, 'wood')
    c:rect(11, 12, 2, 2, 'gold'); c:px(11, 12, 'paper_lt')
  end)
  icon('icon', 'icon_frame', 'Frame (part): square frame with corner joints', function(c)
    plank(c, 3, 3, 18, 4); plank(c, 3, 17, 18, 4); plank(c, 3, 3, 4, 18); plank(c, 17, 3, 4, 18)
    for _, p in ipairs({ { 4, 4 }, { 18, 4 }, { 4, 18 }, { 18, 18 } }) do c:px(p[1], p[2], 'wood_dk') end
  end)
  icon('icon', 'icon_panel', 'Panel (part): raised panel', function(c)
    plank(c, 3, 2, 18, 20)
    c:rect(7, 6, 10, 12, 'honey'); c:frame(6, 5, 12, 14, 'wood'); c:hline(7, 17, 10, 'oak'); c:vline(16, 6, 12, 'oak')
  end)
  icon('icon', 'icon_bench', 'Bench (product)', function(c)
    plank(c, 1, 9, 22, 3)
    c:rect(1, 12, 22, 1, 'wood_md')
    for _, x in ipairs({ 3, 18 }) do c:rect(x, 13, 3, 8, 'oak'); c:vline(x, 13, 8, 'honey'); c:vline(x + 2, 13, 8, 'wood') end
    c:hline(6, 17, 12, 'wood_md')
  end)
  icon('icon', 'icon_rocking_chair', 'Rocking chair (product)', function(c)
    c:rect(5, 1, 2, 14, 'oak'); c:vline(5, 1, 14, 'honey')
    for y = 3, 9, 3 do c:hline(7, y, 1, 'wood') end
    plank(c, 5, 12, 13, 3)
    c:rect(6, 15, 2, 4, 'wood'); c:rect(15, 15, 2, 4, 'wood')
    for x = 2, 21 do local y = 19 + math.floor(((x - 11.5) ^ 2) / 40); c:px(x, y, 'oak'); c:px(x, y + 1, 'wood') end
  end)
  icon('icon', 'icon_bookshelf', 'Bookshelf (product)', function(c)
    c:rect(3, 1, 18, 22, 'wood_md'); plank(c, 3, 1, 18, 2); plank(c, 3, 21, 18, 2)
    c:vline(3, 1, 22, 'oak'); c:vline(20, 1, 22, 'wood')
    plank(c, 4, 11, 16, 2)
    local books = { 'red', 'blue', 'green', 'gold', 'plum', 'blue_lt', 'red', 'green' }
    for i, col in ipairs(books) do
      local x = 4 + (i - 1) * 2
      c:rect(x, (i % 3 == 0) and 5 or 4, 2, (i % 3 == 0) and 6 or 7, col)
      c:rect(x, 14 + (i % 2), 2, 7 - (i % 2), books[(i + 3) % #books + 1])
    end
  end)
  icon('icon', 'icon_fence', 'Fence section (product)', function(c)
    for _, x in ipairs({ 2, 9, 16 }) do
      for y = 2, 4 do local hw = math.min(3, y - 1); c:hline(x + 3 - hw, y, 2 * hw, 'oak') end
      c:rect(x, 4, 6, 18, 'oak'); c:vline(x, 4, 18, 'honey'); c:vline(x + 5, 4, 18, 'wood')
    end
    plank(c, 0, 8, 24, 3); plank(c, 0, 16, 24, 3)
  end)
  icon('icon', 'icon_dresser', 'Dresser (product): three drawers', function(c)
    plank(c, 2, 3, 20, 17)
    for i = 0, 2 do
      local y = 5 + i * 5
      c:rect(4, y, 16, 4, 'oak'); c:frame(4, y, 16, 4, 'wood'); c:px(11, y + 1, 'gold'); c:px(12, y + 1, 'gold')
    end
    c:rect(3, 20, 2, 2, 'wood_md'); c:rect(19, 20, 2, 2, 'wood_md')
  end)
  icon('icon', 'icon_cabinet', 'Cabinet (product): two doors', function(c)
    plank(c, 3, 2, 18, 19)
    c:vline(11, 3, 17, 'wood'); c:vline(12, 3, 17, 'wood_md')
    c:frame(5, 4, 5, 15, 'wood'); c:frame(14, 4, 5, 15, 'wood')
    c:rect(9, 10, 1, 3, 'gold'); c:rect(14, 10, 1, 3, 'gold')
    c:rect(4, 21, 2, 2, 'wood_md'); c:rect(18, 21, 2, 2, 'wood_md')
  end)
  icon('icon', 'icon_roof_kit', 'Roof kit (product): bundled shingles', function(c)
    for i = 0, 3 do
      local y = 4 + i * 4; local x = 2 + (i % 2) * 2
      c:rect(x, y, 18, 4, i % 2 == 0 and 'rust' or 'red'); c:hline(x, y, 18, 'orange')
      for k = 0, 2 do c:vline(x + 4 + k * 6, y + 1, 3, 'plum') end
    end
    c:rect(10, 3, 3, 18, 'paper_dk'); c:vline(10, 3, 18, 'paper')
  end)
  icon('icon', 'icon_picnic_table', 'Picnic table (product): top, A-frame legs, benches', function(c)
    plank(c, 2, 6, 20, 3)
    for y = 9, 21 do local d = math.floor((y - 9) / 2); c:rect(7 - d, y, 2, 1, 'oak'); c:rect(15 + d, y, 2, 1, 'oak'); c:px(7 - d, y, 'honey') end
    plank(c, 0, 14, 24, 2)
    c:hline(1, 16, 22, 'wood_md')
  end)
  ascii('icon', 'icon_worker', 'Worker (lumberjack bust)', {
    '........................',
    '........................',
    '.........MMMMMM.........',
    '........MWWWWWWM........',
    '.......MWhhWWWWWM.......',
    '.......MWWWWWWWWM.......',
    '.....DDDDDDDDDDDDDD.....',
    '......pMMMMMMMMMMp......',
    '.......1222222221.......',
    '.......2222222222.......',
    '.......22k2222k22.......',
    '.......22k2222k22.......',
    '.......2222332222.......',
    '.......O22rrrr22O.......',
    '.......OOrOOOOrOO.......',
    '.......OOOOOOOOOO.......',
    '....BBBBrOOOOOOrBBBB....',
    '...BBBBBBrOOOOrBBBBBB...',
    '..BBcBBMBBrrrrBBMBBcBB..',
    '..BBcBBMBBBBBBBBMBBcBB..',
    '..BBBBBMBBBBBBBBMBBBBB..',
    '..bbbbbbbbbbbbbbbbbbbb..',
    '........................',
    '........................',
  })
  icon('icon', 'icon_upgrade', 'Upgrade available (green arrow)', function(c)
    for y = 2, 11 do local hw = y - 1; c:hline(12 - hw, y, 2 * hw, 'green') end
    c:rect(8, 12, 8, 10, 'green')
    c:shade('green_lt', function(x, y) return x <= 11 end)
    c:shade('green_dk', function(x, y) return (y == 11 and (x < 8 or x > 15)) or y == 21 or (x == 15 and y > 11) or (y <= 11 and x == 10 + y) end)
    c:px(11, 3, 'paper_lt'); c:px(10, 4, 'paper_lt'); c:px(9, 13, 'paper_lt')
  end)
  icon('icon', 'icon_lock', 'Locked (padlock)', function(c)
    c:ellipse(12, 10, 6.5, 8, 'gray_lt')
    c:shade('steel', function(x, y) return x < 10 end)
    c:shade('gray', function(x, y) return x > 15 end)
    c:ellipse(12, 10, 3.5, 5, '.')
    c:round(4, 10, 16, 12, 2, 'gold')
    c:shade('cream', function(x, y) return y == 10 or x == 4 end)
    c:shade('orange', function(x, y) return x == 19 or y == 20 end)
    c:shade('rust', function(x, y) return y == 21 end)
    c:disc(12, 14.5, 1.7, 'plum'); c:rect(11, 15, 2, 3, 'plum')
  end)
  icon('icon', 'icon_full', 'Warehouse full warning', function(c)
    for y = 2, 21 do
      local hw = math.floor((y - 2) * 0.53) + 1
      c:hline(12 - hw, y, 2 * hw, 'red')
    end
    c:shade('rust', function(x, y) return y == 21 or (x >= 12 and c:get(x + 1, y) == 0) end)
    c:shade('orange', function(x, y) return x < 12 and c:get(x - 1, y) == 0 and y > 4 end)
    c:rect(11, 8, 2, 7, 'paper'); c:px(12, 14, 'paper_dk')
    c:rect(11, 17, 2, 2, 'paper')
  end)
  icon('icon', 'icon_idle', 'Idle / waiting (hourglass)', function(c)
    for y = 4, 19 do
      local d = math.abs(y - 11.5)
      local hw = math.max(1, math.min(5, math.floor(d * 0.75 + 0.5)))
      c:hline(12 - hw, y, 2 * hw, 'steel')
    end
    c:shade('paper_lt', function(x, y) return c:get(x - 1, y) == 0 end)
    c:shade('gold', function(x, y) return (y >= 9 and y <= 11) or y >= 16 end)
    c:shade('orange', function(x, y) return (y == 11 or y == 19) end)
    c:px(11, 13, 'gold'); c:px(12, 14, 'gold'); c:px(11, 15, 'gold')
    c:rect(5, 2, 14, 2, 'wood'); c:hline(5, 2, 14, 'honey')
    c:rect(5, 20, 14, 2, 'wood'); c:hline(5, 21, 14, 'wood_md')
    c:vline(5, 4, 16, 'wood_md'); c:vline(18, 4, 16, 'wood_md')
  end)
  icon('icon', 'icon_settings', 'Settings (gear)', function(c)
    for k = 0, 7 do
      local a = k * math.pi / 4
      c:disc(12 + math.cos(a) * 8, 12 + math.sin(a) * 8, 2.3, 'gray_lt')
    end
    c:disc(12, 12, 7.5, 'gray_lt')
    c:shade('steel', function(x, y) return x + y < 18 end)
    c:shade('gray', function(x, y) return x + y > 28 end)
    c:disc(12, 12, 3, '.')
  end)
  icon('icon', 'icon_close', 'Close (X)', function(c)
    for i = 0, 13 do
      for _, o in ipairs({ 0, 1, 2 }) do
        c:px(5 + i + (o == 1 and 1 or 0), 5 + i + (o == 2 and 1 or 0), 'paper')
        c:px(18 - i - (o == 1 and 1 or 0), 5 + i + (o == 2 and 1 or 0), 'paper')
      end
    end
    c:shade('paper_dk', function(x, y) return y > 12 end)
  end)

  -- Item icons (one per resource, used in recipe lists) --------------------------------------
  icon('item', 'icon_beam', 'Beam: thick squared timber, end grain on the right', function(c)
    c:hline(2, 7, 15, 'paper_dk'); c:hline(2, 8, 15, 'honey')
    c:rect(2, 9, 15, 6, 'oak'); c:hline(2, 15, 15, 'wood'); c:hline(2, 16, 15, 'wood_md')
    c:hline(4, 11, 5, 'wood'); c:hline(10, 13, 5, 'wood')
    c:rect(17, 7, 5, 10, 'wood_lt'); c:frame(18, 9, 3, 6, 'oak'); c:px(19, 11, 'wood'); c:px(19, 12, 'wood')
    c:vline(21, 7, 10, 'wood')
  end)
  icon('item', 'icon_slat', 'Slats: three thin strips', function(c)
    for i = 0, 2 do
      local y = 6 + i * 5; local x = 2 + (i % 2) * 2
      c:hline(x, y, 19, 'honey'); c:hline(x, y + 1, 19, 'oak'); c:hline(x, y + 2, 19, 'wood')
      c:vline(x + 18, y, 3, 'wood_lt'); c:px(x + 6 + i * 3, y + 1, 'wood')
    end
  end)
  icon('item', 'icon_post', 'Fence post: pointed top', function(c)
    for y = 2, 6 do local hw = math.min(3, y - 1); c:hline(12 - hw, y, 2 * hw, 'oak') end
    c:rect(9, 6, 6, 16, 'oak')
    c:shade('honey', function(x, y) return x <= 10 end)
    c:shade('wood', function(x, y) return x >= 13 end)
    c:hline(9, 21, 6, 'wood_md'); c:hline(10, 12, 3, 'wood'); c:px(12, 17, 'wood_md')
  end)
  icon('item', 'icon_dowel', 'Dowels: bundle of round pegs', function(c)
    for i = 0, 2 do
      for t = 0, 14 do
        local x, y = 4 + t + i * 2, 18 - t + i * 2 - 2
        c:px(x, y, 'honey'); c:px(x + 1, y, 'oak'); c:px(x + 1, y + 1, 'wood')
      end
      c:px(19 + i * 2, 2 + i * 2, 'wood_lt'); c:px(20 + i * 2, 2 + i * 2, 'wood_lt')
    end
  end)
  icon('item', 'icon_shingle', 'Shingles: overlapping roof tiles', function(c)
    for row = 0, 1 do
      for k = 0, 2 do
        local x = 2 + k * 7 + row * 3; local y = 6 + row * 7
        c:round(x, y, 7, 8, 1, 'wood')
        c:hline(x + 1, y, 5, 'oak'); c:vline(x, y + 1, 6, 'oak')
        c:hline(x + 1, y + 7, 5, 'wood_md'); c:vline(x + 6, y + 1, 6, 'wood_md')
      end
    end
  end)
  icon('item', 'icon_veneer', 'Veneer: stack of thin sheets', function(c)
    for i = 0, 3 do
      local y = 15 - i * 3; local x = 3 + i
      c:hline(x + 2, y, 15, 'paper_dk'); c:hline(x, y + 1, 17, 'honey'); c:hline(x, y + 2, 17, 'oak')
    end
    c:hline(9, 7, 6, 'honey')
  end)
  icon('item', 'icon_sleeper', 'Sleeper: heavy oak timber with iron plates', function(c)
    c:hline(1, 8, 22, 'wood'); c:rect(1, 9, 22, 6, 'wood_md'); c:hline(1, 15, 22, 'wood_dk'); c:hline(1, 16, 22, 'plum')
    c:hline(3, 11, 6, 'wood_dk'); c:hline(13, 13, 7, 'wood_dk')
    for _, px in ipairs({ 5, 16 }) do
      c:rect(px, 7, 4, 3, 'gray'); c:hline(px, 7, 4, 'steel'); c:px(px + 1, 8, 'gray_dk'); c:px(px + 2, 8, 'gray_dk')
    end
  end)

  -- Station worker slots: a worker head, lit when the slot is taken
  local function head(c, on)
    local cap, face, beard = on and 'wood' or 'gray_dk', on and 'skin' or 'gray', on and 'orange' or 'gray_dk'
    c:rect(3, 1, 6, 3, cap); c:hline(2, 3, 8, on and 'wood_dk' or 'ui_dark')
    c:rect(3, 4, 6, 4, face); c:rect(3, 7, 6, 2, beard); c:hline(4, 9, 4, beard)
    if on then c:px(4, 5, 'ink'); c:px(7, 5, 'ink'); c:px(4, 1, 'honey') end
    c:outline('ink')
  end
  add('icon', 'ui_pip_on', 12, 12, nil, 'Station worker slot: taken', function(c) head(c, true) end)
  add('icon', 'ui_pip_off', 12, 12, nil, 'Station worker slot: free', function(c) head(c, false) end)

  -- Recipe list bits ----------------------------------------------------------------------------
  add('item', 'icon_arrow', 12, 12, nil, 'Small "makes" arrow for recipe rows', function(c)
    for y = 1, 10 do
      local hw = 5 - math.abs(y - 5.5) + 0.5
      if y >= 3 and y <= 8 then c:hline(1, y, 6, 'paper') end
      c:hline(6, y, math.floor(hw), 'paper')
    end
    c:shade('paper_dk', function(x, y) return y >= 7 end)
    c:outline('ink')
  end)
  add('panel', 'ui_slot', 30, 30, { 5, 5, 5, 5 }, 'Item slot: paper inset with a shadowed top edge (recipe output); icon drawn on top', function(c)
    c:round(0, 0, 30, 30, 2, 'paper')
    c:shade('paper_dk', function(x, y) return y <= 3 or x <= 2 end)
    c:shade('paper_lt', function(x, y) return y >= 27 end)
    c:edge('ink')
    c:shade('wood', function(x, y) return y == 1 and x > 1 and x < 28 end)
  end)

  -- Bottom nav icons ---------------------------------------------------------------------------
  icon('nav', 'icon_nav_map', 'Nav: map', function(c)
    c:rect(2, 4, 7, 16, 'paper'); c:rect(9, 5, 6, 16, 'paper_dk'); c:rect(15, 4, 7, 16, 'paper')
    c:vline(8, 4, 16, 'paper_dk'); c:vline(15, 4, 16, 'paper_lt')
    c:disc(5.5, 8.5, 2.4, 'green'); c:px(4, 7, 'green_lt'); c:px(5, 7, 'green_lt'); c:px(6, 10, 'green_dk')
    c:disc(5.5, 16, 2, 'blue'); c:px(4, 15, 'blue_lt')
    for _, p in ipairs({ { 8, 10 }, { 10, 11 }, { 12, 12 }, { 14, 12 }, { 16, 11 } }) do c:px(p[1], p[2], 'wood') end
    for i = 0, 3 do c:px(16 + i, 7 + i, 'red'); c:px(19 - i, 7 + i, 'red') end
    c:hline(16, 16, 4, 'wood_lt'); c:hline(17, 17, 3, 'wood_lt')
  end)
  icon('nav', 'icon_nav_forest', 'Nav: forest (pine)', function(c)
    -- three tiers, each wider than the one above, with a dark underside so they read as layers
    local tiers = { { 2, 7, 1, 4 }, { 7, 12, 2, 7 }, { 12, 17, 3, 10 } }
    local bottoms = {}
    for _, t in ipairs(tiers) do
      bottoms[t[2]] = true
      for y = t[1], t[2] do
        local hw = math.floor(t[3] + (t[4] - t[3]) * (y - t[1]) / (t[2] - t[1]) + 0.5)
        c:hline(12 - hw, y, 2 * hw, 'green')
      end
    end
    c:shade('green_lt', function(x, y) return x < 12 and (c:get(x - 1, y) == 0 or c:get(x - 2, y) == 0) end)
    c:shade('green_dk', function(x, y) return x >= 12 and c:get(x + 1, y) == 0 end)
    c:shade('green_dk', function(x, y) return bottoms[y] and x > 6 end)
    c:shade('green_xd', function(x, y) return bottoms[y] and x >= 12 end)
    c:rect(11, 18, 2, 4, 'wood'); c:vline(12, 18, 4, 'wood_md')
  end)
  icon('nav', 'icon_nav_sawmill', 'Nav: sawmill (blade biting a board)', function(c)
    for k = 0, 11 do
      local a = k * math.pi / 6
      c:px(math.floor(12 + math.cos(a) * 8.6), math.floor(10 + math.sin(a) * 8.6), 'gray_lt')
    end
    c:disc(12, 10, 7.8, 'steel')
    c:shade('gray_lt', function(x, y) return x + y > 24 end)
    c:disc(12, 10, 2.6, 'gray'); c:disc(12, 10, 1.3, 'gray_dk')
    c:px(9, 6, 'paper_lt'); c:px(8, 7, 'paper_lt')
    c:hline(1, 16, 22, 'paper_dk'); c:hline(1, 17, 22, 'honey'); c:rect(1, 18, 22, 2, 'oak'); c:hline(1, 20, 22, 'wood')
    c:px(12, 16, 'wood_md'); c:px(13, 16, 'wood_md'); c:hline(4, 19, 4, 'wood'); c:hline(15, 18, 4, 'wood')
  end)
  icon('nav', 'icon_nav_workshop', 'Nav: workshop (hammer)', function(c)
    c:rect(11, 8, 2, 14, 'oak'); c:vline(11, 8, 14, 'honey'); c:rect(11, 17, 2, 5, 'wood_md'); c:px(11, 17, 'wood')
    c:rect(4, 3, 14, 5, 'gray_lt'); c:hline(4, 3, 14, 'steel'); c:hline(4, 7, 14, 'gray')
    c:rect(18, 4, 2, 3, 'gray'); c:px(18, 4, 'gray_lt')
    c:px(3, 4, 'gray_lt'); c:px(3, 5, 'gray_lt'); c:px(3, 6, 'gray')
  end)
  icon('nav', 'icon_nav_warehouse', 'Nav: storage (crate)', function(c)
    c:rect(3, 4, 18, 17, 'oak')
    c:hline(3, 4, 18, 'honey'); c:vline(3, 4, 17, 'honey')
    c:hline(5, 9, 14, 'wood'); c:hline(5, 15, 14, 'wood')
    for i = 0, 12 do c:px(6 + i, 18 - i, 'wood_md'); c:px(7 + i, 18 - i, 'wood') end
    c:rect(3, 4, 2, 17, 'wood'); c:rect(19, 4, 2, 17, 'wood_md'); c:vline(3, 4, 17, 'honey')
    c:hline(3, 19, 18, 'wood_md'); c:hline(3, 20, 18, 'wood_dk')
    for _, n in ipairs({ { 4, 5 }, { 19, 5 }, { 4, 18 }, { 19, 18 } }) do c:px(n[1], n[2], 'gray_lt') end
  end)
  ascii('nav', 'icon_nav_workers', 'Nav: crew (two lumberjacks)', {
    '........................',
    '........................',
    '........................',
    '....MMMM........MMMM....',
    '...MWhWWM......MWhWWM...',
    '..DDDDDDDD....DDDDDDDD..',
    '...122221......122221...',
    '...2k22k2......2k22k2...',
    '...222222......222222...',
    '...O2rr2O......y2ww2y...',
    '...OOOOOO......yyyyyy...',
    '....OOOO........yyyy....',
    '..BBBrrBBB....BBBwwBBB..',
    '.BBBBBBBBBB..BBBBBBBBBB.',
    '.BcBMBBMBcB..BcBMBBMBcB.',
    '.BcBMBBMBcB..BcBMBBMBcB.',
    '.BBBMBBMBBB..BBBMBBMBBB.',
    '.bbbbbbbbbb..bbbbbbbbbb.',
    '........................',
    '........................',
    '........................',
    '........................',
    '........................',
    '........................',
  })
  icon('nav', 'icon_nav_city', 'Nav: village (cottage with a red roof and a smoking chimney)', function(c)
    c:rect(16, 4, 3, 6, 'gray'); c:vline(18, 4, 6, 'gray_dk'); c:hline(16, 4, 3, 'gray_lt')   -- chimney
    c:px(17, 1, 'gray_lt'); c:px(18, 2, 'gray_lt'); c:px(16, 2, 'steel')                       -- smoke
    for k = 0, 8 do                                                                           -- roof
      local x0, x1 = 11 - k - 1, 12 + k
      for x = x0, x1 do c:px(x, 5 + k, x < 12 and 'red' or 'rust') end
    end
    c:hline(1, 14, 22, 'rust')
    c:rect(3, 15, 18, 7, 'paper'); c:vline(20, 15, 7, 'paper_dk'); c:hline(3, 15, 18, 'paper_dk')
    c:rect(10, 16, 4, 6, 'wood'); c:vline(13, 16, 6, 'wood_md'); c:px(12, 19, 'gold')       -- door
    c:rect(5, 17, 3, 3, 'blue_dk'); c:px(5, 17, 'gold'); c:rect(16, 17, 3, 3, 'blue_dk'); c:px(16, 17, 'gold')
    c:hline(0, 22, 24, 'green_dk'); c:hline(1, 21, 2, 'green'); c:hline(21, 21, 2, 'green')
  end)
  icon('nav', 'icon_nav_region', 'Nav: region map (unrolled scroll with a route)', function(c)
    c:rect(4, 5, 16, 14, 'paper'); c:shade('paper_dk', function(x, y) return y == 18 or x == 19 end)
    c:rect(2, 4, 3, 16, 'oak'); c:vline(2, 4, 16, 'honey'); c:vline(4, 4, 16, 'wood')
    c:rect(19, 4, 3, 16, 'oak'); c:vline(19, 4, 16, 'honey'); c:vline(21, 4, 16, 'wood')
    c:disc(8, 9, 2, 'green'); c:px(7, 8, 'green_lt')
    c:hline(13, 15, 4, 'blue'); c:hline(12, 16, 5, 'blue'); c:px(13, 15, 'blue_lt')
    for _, q in ipairs({ { 7, 14 }, { 9, 13 }, { 11, 12 }, { 13, 11 } }) do c:px(q[1], q[2], 'wood') end
    c:px(15, 8, 'red'); c:px(17, 8, 'red'); c:px(16, 9, 'red'); c:px(15, 10, 'red'); c:px(17, 10, 'red')
  end)
  icon('nav', 'icon_nav_shop', 'Nav: shop (striped market stall with a gem on the counter)', function(c)
    for x = 2, 21 do
      local col = (math.floor((x - 2) / 4) % 2 == 0) and 'red' or 'cream'
      c:vline(x, 3, 5, col)
      if (x - 2) % 4 == 1 or (x - 2) % 4 == 2 then c:px(x, 8, col) end
    end
    c:hline(2, 3, 20, 'rust')
    c:rect(4, 9, 2, 9, 'wood'); c:rect(18, 9, 2, 9, 'wood')
    c:rect(2, 15, 20, 6, 'oak'); c:hline(2, 15, 20, 'honey'); c:hline(2, 20, 20, 'wood_md')
    c:hline(10, 10, 4, 'blue_lt'); c:hline(9, 11, 6, 'blue'); c:hline(10, 12, 4, 'blue'); c:hline(11, 13, 2, 'blue_dk')
    c:px(10, 11, 'paper_lt')
  end)
  -- Diamonds (premium currency) and the Shop -------------------------------------------------
  local function gem(c, cx, top, w, h)
    -- Cut gem: flat table, crown facets, pointed pavilion.
    local half = w // 2
    for y = 0, h - 1 do
      local hw
      if y < 2 then hw = half - 2 + y else hw = math.floor(half * (h - 1 - y) / (h - 3) + 0.5) end
      if hw > 0 then c:hline(cx - hw, top + y, 2 * hw, (y < 2) and 'blue_lt' or 'blue') end
    end
    c:shade('blue_dk', function(x, y) return y >= top + 2 and x >= cx + 1 and x < cx + half end)
    c:shade('blue_lt', function(x, y) return y >= top + 2 and y < top + h - 2 and x == cx - 1 end)
    c:px(cx - half + 2, top + 2, 'paper_lt'); c:px(cx - half + 3, top + 3, 'paper_lt')
  end
  icon('icon', 'icon_diamond', 'Diamond (premium currency)', function(c) gem(c, 12, 4, 18, 16) end)
  icon('icon', 'icon_diamond_pack', 'Diamond pack: a heap of gems in a pouch', function(c)
    c:round(3, 10, 18, 12, 4, 'red'); c:hline(5, 10, 14, 'rust'); c:shade('rust', function(x, y) return y >= 19 end)
    c:hline(9, 9, 6, 'gold'); c:px(12, 8, 'gold')
    gem(c, 8, 2, 8, 7); gem(c, 16, 3, 8, 7); gem(c, 12, 0, 8, 7)
  end)
  icon('icon', 'icon_trophy', 'Achievement trophy', function(c)
    c:rect(6, 3, 12, 9, 'gold'); c:rect(7, 12, 10, 2, 'gold'); c:rect(9, 14, 6, 1, 'gold')
    c:shade('honey', function(x, y) return x <= 8 and y < 14 end); c:shade('orange', function(x, y) return x >= 15 end)
    c:frame(2, 4, 5, 6, 'gold'); c:frame(17, 4, 5, 6, 'gold')
    c:rect(11, 15, 2, 3, 'orange'); c:rect(7, 18, 10, 3, 'wood'); c:hline(7, 18, 10, 'oak')
    c:px(9, 5, 'paper_lt'); c:px(9, 6, 'paper_lt')
  end)
  icon('icon', 'icon_gift', 'Daily reward gift box', function(c)
    c:rect(4, 10, 16, 11, 'red'); c:rect(3, 7, 18, 4, 'red'); c:hline(3, 7, 18, 'orange')
    c:shade('rust', function(x, y) return y >= 19 or x >= 18 end)
    c:rect(11, 7, 2, 14, 'gold'); c:hline(3, 9, 18, 'rust')
    c:disc(8.5, 5, 2.6, 'gold'); c:disc(15.5, 5, 2.6, 'gold'); c:px(8, 5, 'red'); c:px(15, 5, 'red')
  end)
  icon('icon', 'icon_ad', 'Rewarded ad: screen with a play button', function(c)
    c:rect(2, 4, 20, 14, 'gray_dk'); c:rect(4, 6, 16, 10, 'blue_dk')
    for y = 0, 6 do c:hline(10, 7 + y, (y <= 3) and y + 1 or 7 - y, 'paper_lt') end
    c:rect(10, 18, 4, 2, 'gray'); c:hline(7, 20, 10, 'gray')
  end)
  icon('icon', 'icon_bird', 'Bird (bird upgrades)', function(c)
    c:disc(11, 13, 6, 'blue'); c:disc(16, 8, 4, 'blue')
    c:shade('blue_lt', function(x, y) return y >= 15 and x < 14 end)
    c:rect(19, 8, 3, 2, 'orange'); c:px(17, 7, 'ink')
    c:hline(4, 9, 6, 'blue_dk'); c:hline(3, 10, 5, 'blue_dk'); c:hline(2, 11, 4, 'blue_dk')
    c:rect(9, 19, 1, 3, 'orange'); c:rect(13, 19, 1, 3, 'orange')
  end)
  icon('icon', 'icon_warp', 'Time warp: clock with a fast-forward arrow', function(c)
    c:disc(11, 12, 9, 'paper'); c:disc(11, 12, 7.5, 'paper_lt')
    c:shade('paper_dk', function(x, y) return x + y > 26 end)
    c:vline(11, 6, 6, 'ink'); c:hline(11, 12, 4, 'ink')
    c:px(11, 4, 'gray'); c:px(11, 20, 'gray'); c:px(3, 12, 'gray'); c:px(19, 12, 'gray')
    for k = 0, 3 do c:vline(18 + k, 14 + k, 7 - 2 * k, 'gold'); c:vline(21 + k - 2, 14 + k, 7 - 2 * k, 'orange') end
  end)
  icon('icon', 'icon_moon_clock', 'Offline time (moon)', function(c)
    c:disc(12, 12, 8, 'gold'); c:disc(15, 9, 7, '.')
    c:shade('honey', function(x, y) return x < 8 end)
    c:px(17, 15, 'paper_lt'); c:px(19, 5, 'paper_lt'); c:px(20, 12, 'paper_lt')
  end)

  -- Giant Tree ladder: cherry wood, oak / cherry furniture, the giant itself ----------------------
  icon('item', 'icon_tree_cherry', 'Tree: cherry (blossom)', function(c) treeIcon(c, 'leafy', { 'cream', 'skin_lt', 'skin' }, { 'rust', 'wood_dk' }) end)
  icon('item', 'icon_cherry_log', 'Cherry log: dark red bark', function(c)
    log(c, { 'red', 'rust', 'wood_dk', 'plum', 'rust', 'skin_dk', 'skin' })
    c:px(9, 4, 'skin_lt'); c:px(10, 5, 'cream'); c:px(8, 5, 'skin_lt')
  end)
  icon('item', 'icon_cherry_plank', 'Cherry planks: reddish boards', function(c)
    for k, y in ipairs({ 6, 11, 16 }) do
      local x = 3 + (k % 2) * 2
      c:hline(x, y, 17, 'skin'); c:hline(x, y + 1, 17, 'red'); c:hline(x, y + 2, 17, 'rust'); c:hline(x, y + 3, 17, 'rust'); c:hline(x, y + 4, 17, 'wood_dk')
      c:px(x + 6, y + 2, 'wood_dk'); c:px(x + 12, y + 3, 'wood_dk')
    end
  end)
  local function chair(c, wood, dark, lit)
    c:rect(5, 3, 3, 18, wood); c:vline(5, 3, 18, lit)                                     -- back post
    c:rect(16, 12, 3, 9, wood); c:rect(8, 12, 2, 9, dark)                               -- legs
    c:rect(5, 11, 14, 3, lit); c:hline(5, 13, 14, dark)                                 -- seat
    c:rect(8, 4, 2, 7, dark); c:hline(8, 4, 2, lit)                                     -- back slat
    c:rect(5, 3, 7, 2, lit)
  end
  icon('item', 'icon_oak_chair', 'Oak chair: dark oak, veneered seat', function(c) chair(c, 'wood_md', 'wood_dk', 'oak') end)
  icon('item', 'icon_oak_table', 'Oak table: dark oak top and legs', function(c)
    c:rect(2, 8, 20, 4, 'oak'); c:hline(2, 8, 20, 'honey'); c:hline(2, 11, 20, 'wood_dk')
    c:rect(4, 12, 3, 9, 'wood_md'); c:rect(17, 12, 3, 9, 'wood_md'); c:vline(4, 12, 9, 'oak'); c:vline(17, 12, 9, 'oak')
    c:rect(9, 12, 6, 2, 'wood_dk')
  end)
  icon('item', 'icon_cherry_dresser', 'Cherry dresser: red wood, gold handles', function(c)
    c:rect(3, 3, 18, 18, 'rust'); c:hline(3, 3, 18, 'red'); c:rect(2, 2, 20, 2, 'red')
    for y = 6, 16, 5 do c:rect(5, y, 14, 4, 'red'); c:hline(5, y + 3, 14, 'wood_dk'); c:px(11, y + 1, 'gold'); c:px(12, y + 1, 'gold') end
    c:rect(3, 21, 3, 2, 'wood_dk'); c:rect(18, 21, 3, 2, 'wood_dk')
  end)
  icon('icon', 'icon_giant', 'Giant Tree (headers and cards)', function(c)
    c:disc(12, 8, 8, 'green'); c:disc(7, 10, 5, 'green'); c:disc(17, 10, 5, 'green_dk'); c:disc(10, 6, 4, 'green_lt')
    c:rect(9, 12, 6, 10, 'wood_md'); c:vline(9, 12, 10, 'oak'); c:rect(7, 21, 10, 2, 'wood_dk')
    c:px(12, 16, 'wood_dk'); c:px(13, 17, 'wood_dk')
  end)
  return A
end
