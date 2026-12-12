-- Every UI asset: name (= atlas frame name), size, optional 9-slice margins {l, r, t, b}, and how to draw it.
-- Add an asset here, run `npm run art:ui`, and it is generated, packed and documented.
-- Hand-edited .aseprite files are never overwritten unless you pass --force.
return function(W)
  local A = {}
  local function add(group, name, w, h, slice, desc, draw)
    A[#A + 1] = { group = group, name = name, w = w, h = h, slice = slice, desc = desc, draw = draw }
  end
  local function icon(group, name, desc, rows) add(group, name, 16, 16, nil, desc, function(c) W.asciiIcon(c, rows) end) end
  local BTN = { 3, 3, 4, 4 }

  -- Panels ---------------------------------------------------------------------------------
  add('panel', 'ui_panel_sheet', 24, 24, { 6, 6, 7, 2 }, 'Bottom sheet: dark board, nailed wooden rim on top', function(c) W.woodSheet(c, 24, 24) end)
  add('panel', 'ui_panel_popup', 24, 24, { 6, 6, 6, 6 }, 'Small popup: paper card in a wooden frame', function(c) W.paperCard(c, 24, 24) end)
  add('panel', 'ui_bar_top', 24, 24, { 1, 1, 1, 5 }, 'Top resource bar (24px tall), ledge at the bottom', function(c)
    local rows = { 'plum' }
    for _ = 1, 18 do rows[#rows + 1] = 'wood_dk' end
    for _, r in ipairs({ 'wood_md', 'oak', 'wood', 'wood_md', 'ink' }) do rows[#rows + 1] = r end
    W.strip(c, 24, rows)
  end)
  add('panel', 'ui_bar_nav', 24, 24, { 1, 1, 4, 1 }, 'Bottom nav bar background, bevelled top edge', function(c)
    local rows = { 'ink', 'oak', 'wood', 'wood_md' }
    for _ = 1, 19 do rows[#rows + 1] = 'wood_dk' end
    rows[#rows + 1] = 'plum'
    W.strip(c, 24, rows)
  end)

  -- Buttons --------------------------------------------------------------------------------
  add('button', 'ui_button_normal', 16, 16, BTN, 'Primary button (buy, collect)', function(c) W.button(c, 0, 0, 16, 16, W.STYLES.green) end)
  add('button', 'ui_button_pressed', 16, 16, BTN, 'Primary button, pressed (face drops 2px)', function(c) W.button(c, 0, 0, 16, 16, W.STYLES.green, true) end)
  add('button', 'ui_button_disabled', 16, 16, BTN, 'Any button, disabled', function(c) W.button(c, 0, 0, 16, 16, W.STYLES.disabled) end)
  add('button', 'ui_button_wood', 16, 16, BTN, 'Secondary button: nav tabs, recipe choices, station chips', function(c) W.button(c, 0, 0, 16, 16, W.STYLES.wood) end)
  add('button', 'ui_button_wood_pressed', 16, 16, BTN, 'Secondary button, pressed', function(c) W.button(c, 0, 0, 16, 16, W.STYLES.wood, true) end)
  add('button', 'ui_button_active', 16, 16, BTN, 'Selected tab / chosen recipe: lighter wood, pushed in', function(c) W.button(c, 0, 0, 16, 16, W.STYLES.woodLit, true) end)
  add('button', 'ui_button_icon', 20, 20, BTN, 'Small square icon button (close); icon drawn on top', function(c) W.button(c, 0, 0, 20, 20, W.STYLES.wood) end)

  -- Progress bars ----------------------------------------------------------------------------
  add('bar', 'ui_progress_frame', 6, 5, { 1, 1, 1, 1 }, 'Progress bar frame (3px trough)', function(c) W.barFrame(c, 6, 5) end)
  for _, f in ipairs({ { 'green', 'growth' }, { 'yellow', 'work' }, { 'orange', 'chopping' }, { 'lime', 'replanting' }, { 'red', 'storage nearly full' } }) do
    add('bar', 'ui_progress_fill_' .. f[1], 4, 3, { 1, 1, 1, 1 }, 'Progress fill: ' .. f[2], function(c) W.barFill(c, 4, W.STYLES[f[1]]) end)
  end

  -- Map status bubble --------------------------------------------------------------------------
  add('bubble', 'ui_bubble', 22, 23, nil, 'Map status bubble; put a 16x16 icon at (3, 2)', function(c) W.bubble(c, 22, 20) end)

  -- Icons ------------------------------------------------------------------------------------
  add('icon', 'icon_coins', 16, 16, nil, 'Coins', function(c)
    c:disc(8, 8, 6.6, 'orange'); c:disc(7.6, 7.6, 5.6, 'gold')
    c:rect(7, 4, 2, 8, 'orange')   -- embossed bar
    c:px(7, 4, 'cream'); c:px(7, 5, 'cream')
    c:px(4, 5, 'cream'); c:px(5, 4, 'cream'); c:px(4, 6, 'cream')
    c:outline('ink')
  end)
  icon('icon', 'icon_log', 'Log (pine and oak)', {
    '................', '................', '................', '................',
    '.WWWWWWWWWWhhh..', '.MMWMMMMWMhoooh.', '.MDMMMDMMMhohoh.', '.MMMDMMMMDhohoh.',
    '.MDMMMMDMMhohoh.', '.DMMDMMMMDhoooh.', '.DDDDDDDDDDhhh..', '................',
    '................', '................', '................', '................' })
  icon('icon', 'icon_plank', 'Plank', {
    '................', '................', '................', '................',
    '................', '..hhhhhhhhhhhh..', '..oooMooooooMo..', '..WWWWWWWWWWWW..',
    '................', '.hhhhhhhhhhhh...', '.ooooMoooooMo...', '.WWWWWWWWWWWW...',
    '................', '................', '................', '................' })
  icon('icon', 'icon_leg', 'Chair leg (part)', {
    '................', '......hooW......', '......hooW......', '......hooW......',
    '.......MM.......', '......hooW......', '.....hooooW.....', '.....hooooW.....',
    '......hooW......', '.......hW.......', '.......hW.......', '.......hW.......',
    '.......oW.......', '.......oW.......', '......hooW......', '................' })
  icon('icon', 'icon_seat', 'Seat (part): board with leg holes', {
    '................', '................', '................', '................',
    '................', '..hhhhhhhhhhhh..', '..hoDooooooDoo..', '..hooooMoooooo..',
    '..hoDooooooDoo..', '..WWWWWWWWWWWW..', '..MMMMMMMMMMMM..', '................',
    '................', '................', '................', '................' })
  icon('icon', 'icon_backrest', 'Backrest (part)', {
    '................', '...ho......oW...', '...hhhhhhhhhW...', '...hooooooooW...',
    '...hMMMMMMMMW...', '...ho......oW...', '...ho......oW...', '...hhhhhhhhhW...',
    '...hMMMMMMMMW...', '...ho......oW...', '...ho......oW...', '...ho......oW...',
    '...ho......oW...', '...ho......oW...', '...hM......MW...', '................' })
  icon('icon', 'icon_chair', 'Chair (product)', {
    '................', '...hW...........', '...hW...........', '...hW...........',
    '...hW...........', '...hW...........', '...hW...........', '...hW...........',
    '...hhhhhhhhhW...', '...MMMMMMMMMM...', '...hW......hW...', '...hW......hW...',
    '...hW......hW...', '...hW......hW...', '...MW......MW...', '................' })
  icon('icon', 'icon_stool', 'Stool (locked product)', {
    '................', '................', '................', '....hhhhhhhh....',
    '...hooooooooW...', '...WWWWWWWWWW...', '....hW....hW....', '....hW....hW....',
    '...hW......hW...', '...hMMMMMMMMW...', '...hW......hW...', '..hW........hW..',
    '..hW........hW..', '..MW........MW..', '................', '................' })
  icon('icon', 'icon_table', 'Table (locked product)', {
    '................', '................', '................', '................',
    '.hhhhhhhhhhhhhh.', '.WWWWWWWWWWWWWW.', '.MMMMMMMMMMMMMM.', '..hW........hW..',
    '..hW........hW..', '..hW........hW..', '..hW........hW..', '..hW........hW..',
    '..hW........hW..', '..MW........MW..', '................', '................' })
  icon('icon', 'icon_worker', 'Worker (lumberjack bust)', {
    '................', '......MMMM......', '.....MWWWWM.....', '....MWWWWWWM....',
    '...DDDDDDDDDD...', '....22222222....', '....2k2222k2....', '....12222221....',
    '....OOO22OOO....', '....OOOOOOOO....', '.....rOOOOr.....', '...BBBrOOrBBB...',
    '..BBBBBrrBBBBB..', '..BBcBBBBBBcBB..', '..bbbbbbbbbbbb..', '................' })
  icon('icon', 'icon_upgrade', 'Upgrade available', {
    '................', '.......lG.......', '......llGG......', '.....llGGGG.....',
    '....llGGGGGG....', '...llGGGGGGGG...', '..lGGGGGGGGGGg..', '......lGGg......',
    '......lGGg......', '......lGGg......', '......lGGg......', '......lGGg......',
    '......lGGg......', '......lGGg......', '......gggg......', '................' })
  icon('icon', 'icon_lock', 'Locked', {
    '................', '.....tttttt.....', '....tS....St....', '....tS....St....',
    '....tS....St....', '....tS....St....', '..yyyyyyyyyyyy..', '..yyyyyyyyyyyO..',
    '..yyyyykkyyyyO..', '..yyyyykkyyyyO..', '..yyyyykkyyyyO..', '..yyyyyyyyyyyO..',
    '..yyyyyyyyyyyO..', '..OOOOOOOOOOOO..', '..rrrrrrrrrrrr..', '................' })
  icon('icon', 'icon_full', 'Warehouse full warning', {
    '................', '.......RR.......', '.......RR.......', '......RRRR......',
    '......RPPR......', '.....RRPPRR.....', '.....RRPPRR.....', '....RRRPPRRR....',
    '....RRRPPRRR....', '...RRRRPPRRRR...', '...RRRRRRRRRR...', '..RRRRRPPRRRRR..',
    '..RRRRRPPRRRRR..', '.RRRRRRRRRRRRRR.', '.rrrrrrrrrrrrrr.', '................' })
  icon('icon', 'icon_idle', 'Idle / waiting (hourglass)', {
    '................', '...DDDDDDDDDD...', '....wyyyyyyw....', '....wyyyyyyw....',
    '.....wyyyyw.....', '......wyyw......', '.......wy.......', '.......yw.......',
    '......wwyw......', '.....wwwyww.....', '....wwwwywww....', '....wwwyyyww....',
    '....wyyyyyyw....', '...DDDDDDDDDD...', '................', '................' })
  add('icon', 'icon_settings', 16, 16, nil, 'Settings (gear)', function(c)
    c:disc(8, 8, 5.2, 'gray_lt')
    for _, r in ipairs({ { 7, 1, 2, 3 }, { 7, 12, 2, 3 }, { 1, 7, 3, 2 }, { 12, 7, 3, 2 }, { 3, 3, 2, 2 }, { 11, 3, 2, 2 }, { 3, 11, 2, 2 }, { 11, 11, 2, 2 } }) do
      c:rect(r[1], r[2], r[3], r[4], 'gray_lt')
    end
    for y = 0, 15 do for x = 0, 15 do
      if c:get(x, y) ~= 0 and x + y > 16 then c:px(x, y, 'gray') end
    end end
    c:disc(8, 8, 2, '.')
    c:outline('ink')
  end)
  icon('icon', 'icon_close', 'Close (X)', {
    '................', '................', '................', '...PP......PP...',
    '....PP....PP....', '.....PP..PP.....', '......PPPP......', '.......PP.......',
    '......PPPP......', '.....PP..PP.....', '....PP....PP....', '...PP......PP...',
    '................', '................', '................', '................' })

  -- Bottom nav icons -------------------------------------------------------------------------
  icon('nav', 'icon_nav_map', 'Nav: map', {
    '................', '................', '..PPPPQQQQPPPP..', '..PGGPQQQQPPPP..',
    '..GGGPQQQQPPPP..', '..PGPDQQQQPPPP..', '..PPPPQDQQPPPP..', '..PPPPQQDQPPPP..',
    '..PPPPQQQQDPPP..', '..PPPPQQQQPPPP..', '..PPPPQQQQRPRP..', '..PBBPQQQQPRPP..',
    '..BBBPQQQQRPRP..', '..PPPPQQQQPPPP..', '................', '................' })
  icon('nav', 'icon_nav_forest', 'Nav: forest', {
    '................', '.......lG.......', '......llGG......', '.....llGGGg.....',
    '......lGGg......', '.....llGGGg.....', '....llGGGGGg....', '.....lGGGGg.....',
    '....llGGGGGg....', '...llGGGGGGGg...', '..llGGGGGGGGGg..', '..gggggggggggg..',
    '.......MD.......', '.......MD.......', '......DMDD......', '................' })
  add('nav', 'icon_nav_sawmill', 16, 16, nil, 'Nav: sawmill (blade biting a plank)', function(c)
    c:disc(8, 7, 5.3, 'steel')
    for i = 0, 7 do
      local a = i * math.pi / 4
      c:px(math.floor(8 + math.cos(a) * 6), math.floor(7 + math.sin(a) * 6), 'gray_lt')
    end
    for y = 0, 15 do for x = 0, 15 do
      if c:get(x, y) ~= 0 and x + y > 16 then c:px(x, y, 'gray_lt') end
    end end
    c:disc(8, 7, 1.6, 'gray_dk')
    c:hline(1, 11, 14, 'honey'); c:hline(1, 12, 14, 'oak'); c:hline(1, 13, 14, 'wood')
    c:px(4, 12, 'wood_md'); c:px(11, 12, 'wood_md')
    c:outline('ink')
  end)
  icon('nav', 'icon_nav_workshop', 'Nav: workshop (hammer)', {
    '................', '................', '...tttttttttS...', '...teeeeeeeeS...',
    '...SSSSSSSSSs...', '.......hW.......', '.......hW.......', '.......hW.......',
    '.......hW.......', '.......hW.......', '.......hW.......', '.......hW.......',
    '.......hW.......', '.......MD.......', '................', '................' })
  add('nav', 'icon_nav_warehouse', 16, 16, nil, 'Nav: warehouse (crate)', function(c)
    c:rect(2, 3, 12, 11, 'oak')
    c:hline(3, 4, 10, 'honey')
    c:hline(3, 7, 10, 'wood'); c:hline(3, 10, 10, 'wood')
    for i = 0, 8 do c:px(3 + i, 12 - i, 'wood_md') end
    c:frame(2, 3, 12, 11, 'wood_md')
    c:outline('ink')
  end)
  icon('nav', 'icon_nav_workers', 'Nav: workers', {
    '................', '................', '..WWW.....WWW...', '.MWWWM...MWWWM..',
    '.DDDDDD..DDDDDD.', '.2k2k2...2k2k2..', '.22222...22222..', '.OOOOO...yyyyy..',
    '..OOO.....yyy...', '.BBBBB...BBBBB..', '.BcBBB...BcBBB..', '.BBBBB...BBBBB..',
    '.bbbbb...bbbbb..', '................', '................', '................' })

  return A
end
