-- Giant Trees: one big sprite per giant (160x280), drawn from one recipe with per-species shape,
-- colors and extras, so the small Forest trees (props_assets.lua SPECIES) read as their babies.
-- Shown at 2x on the Giant Tree screen and at 2/3 on the Base street. Damage overlays (chop notch +
-- cracks) share the trunk geometry, so they fit every giant.
return function(W)
  local A = {}
  local function add(group, name, w, h, slice, desc, draw)
    A[#A + 1] = { group = group, name = name, w = w, h = h, slice = slice, desc = desc, draw = draw }
  end

  local GW, GH = 160, 280
  local CX, BASE = 80, GH - 1
  local TRUNK_TOP = 104

  --- Half-width of the trunk at row y (roots flare out at the bottom).
  local function trunkHalf(y)
    if y > 248 then return 17 + (y - 248) * 1.05 end
    return 13 + (y - TRUNK_TOP) * (4 / (248 - TRUNK_TOP))
  end

  local function drawTrunk(c, P)
    for y = TRUNK_TOP, BASE do
      local hw = trunkHalf(y)
      local x0, x1 = math.floor(CX - hw), math.floor(CX + hw)
      for x = x0, x1 do
        local t = (x - x0) / math.max(1, x1 - x0)
        local col = t < 0.2 and P.bark[1] or (t < 0.68 and P.bark[2] or P.bark[3])
        if (x * 3 + math.floor(y / 6)) % 13 == 0 then col = P.bark[3] end      -- bark grain
        if P.marks and (y * 5 + x) % 23 == 0 then col = P.marks end          -- birch marks
        c:px(x, y, col)
      end
      if P.marks and y % 17 == 0 then c:hline(x0 + 3, y, math.floor(hw), P.marks) end
    end
    -- Branches reaching into the canopy.
    for i = 0, 20 do
      c:rect(CX - 14 - i, TRUNK_TOP + 6 - math.floor(i * 0.9), 4, 3, P.bark[2])
      c:rect(CX + 10 + i, TRUNK_TOP + 4 - math.floor(i * 0.8), 4, 3, P.bark[3])
    end
  end

  local function drawCanopy(c, P)
    for _, b in ipairs(P.blobs) do c:disc(b[1], b[2], b[3], P.leaf[2]) end
    -- Lower-right shadow, upper-left light, scattered texture.
    c:shade(P.leaf[3], function(x, y)
      for _, b in ipairs(P.blobs) do
        local dx, dy = x - b[1], y - b[2]
        if dx * dx + dy * dy <= b[3] * b[3] and dy > b[3] * 0.35 then return true end
      end
      return false
    end)
    for _, b in ipairs(P.blobs) do c:disc(b[1] - b[3] * 0.3, b[2] - b[3] * 0.35, b[3] * 0.45, P.leaf[1]) end
    for i = 0, 260 do
      local x, y = (i * 37) % GW, (i * 53) % 150
      if c:get(x, y) ~= 0 and y < TRUNK_TOP + 20 then c:px(x, y, (i % 3 == 0) and P.leaf[4] or P.leaf[1]) end
    end
  end

  local function giant(name, desc, P, extra)
    add('giant', name, GW, GH, nil, desc, function(c)
      drawTrunk(c, P)
      drawCanopy(c, P)
      if extra then extra(c, P) end
      c:outline('ink')
    end)
  end

  local ROUND = { { 40, 92, 34 }, { 80, 70, 44 }, { 122, 92, 34 }, { 58, 44, 30 }, { 104, 42, 32 }, { 80, 26, 26 }, { 24, 112, 20 }, { 138, 112, 18 } }
  local TALL = { { 80, 30, 26 }, { 62, 62, 28 }, { 100, 60, 28 }, { 80, 92, 32 }, { 56, 112, 22 }, { 106, 110, 22 }, { 80, 10, 16 } }
  local FLUFFY = { { 34, 98, 28 }, { 64, 76, 34 }, { 98, 74, 36 }, { 128, 96, 28 }, { 50, 46, 28 }, { 84, 36, 32 }, { 116, 48, 26 }, { 80, 106, 26 } }

  giant('giant_oak', 'Giant Oak: broad, gnarled, deep green', {
    bark = { 'wood_md', 'wood_dk', 'plum' }, leaf = { 'green', 'green_dk', 'green_xd', 'green_lt' }, blobs = ROUND,
  }, function(c)
    for _, p in ipairs({ { 40, 80 }, { 96, 50 }, { 120, 98 }, { 70, 30 } }) do c:px(p[1], p[2], 'honey'); c:px(p[1] + 1, p[2], 'oak') end -- acorns
  end)
  giant('giant_birch', 'Giant Birch: white bark with black marks, light leaves', {
    bark = { 'paper_lt', 'cream', 'gray_lt' }, marks = 'gray_dk', leaf = { 'green_lt', 'green', 'green_dk', 'gold' }, blobs = TALL,
  })
  giant('giant_cherry', 'Giant Cherry: red bark, pale pink blossom', {
    bark = { 'rust', 'wood_dk', 'plum' }, leaf = { 'cream', 'skin_lt', 'skin', 'red' }, blobs = FLUFFY,
  }, function(c)
    for i = 0, 40 do c:px((i * 29) % 150 + 5, (i * 17) % 120 + 8, (i % 2 == 0) and 'red' or 'paper_lt') end
  end)
  giant('giant_maple', 'Giant Maple: autumn reds and golds', {
    bark = { 'wood', 'wood_md', 'wood_dk' }, leaf = { 'gold', 'orange', 'rust', 'red' }, blobs = ROUND,
  })
  giant('giant_bolt', 'Giant Bolt Tree: steel trunk, bolts and gears growing out', {
    bark = { 'steel', 'gray', 'gray_dk' }, leaf = { 'steel', 'gray_lt', 'gray', 'blue_lt' }, blobs = TALL,
  }, function(c)
    -- Bolt heads on the trunk and gears in the crown.
    for _, p in ipairs({ { 72, 150 }, { 90, 176 }, { 70, 206 }, { 88, 232 }, { 80, 126 } }) do
      c:rect(p[1] - 3, p[2] - 3, 7, 7, 'gray_lt'); c:rect(p[1] - 2, p[2] - 2, 5, 5, 'steel'); c:px(p[1], p[2], 'gray_dk'); c:hline(p[1] - 1, p[2], 3, 'gray_dk')
      c:rect(p[1] + 4, p[2] - 1, 6, 3, 'gray')                                   -- the screw shaft sticking out
    end
    for _, g in ipairs({ { 52, 58 }, { 106, 84 }, { 80, 22 } }) do
      c:disc(g[1], g[2], 7, 'gold'); c:disc(g[1], g[2], 3, 'orange')
      for k = 0, 7 do local a = k * math.pi / 4; c:px(math.floor(g[1] + math.cos(a) * 9), math.floor(g[2] + math.sin(a) * 9), 'gold') end
    end
  end)
  giant('giant_slime', 'Giant Slime Tree: oozing green, drips hanging from the crown', {
    bark = { 'green', 'green_dk', 'green_xd' }, leaf = { 'green_lt', 'green', 'green_dk', 'paper_lt' }, blobs = FLUFFY,
  }, function(c)
    for i = 0, 11 do
      local x = 18 + i * 11
      local top = 104 + (i % 3) * 8
      local len = 10 + (i * 7) % 22
      c:rect(x, top, 2, len, 'green_lt'); c:disc(x + 1, top + len + 1, 2.2, 'green_lt'); c:px(x, top + len, 'paper_lt')
    end
    for y = 140, 250, 18 do c:rect(70 + (y % 9), y, 2, 10, 'green_lt') end    -- slime running down the trunk
  end)
  giant('giant_mystery', 'Unknown giant (locked preview: drawn as a silhouette)', {
    bark = { 'gray', 'gray_dk', 'ink' }, leaf = { 'gray', 'gray_dk', 'ink', 'gray' }, blobs = FLUFFY,
  })

  -- Damage overlays (over any giant): a chop notch at the base that deepens, and cracks up the trunk.
  for stage = 1, 3 do
    add('giant', 'giant_damage_' .. stage, GW, GH, nil, 'Damage stage ' .. stage .. ' (75/50/25% HP): chop notch and cracks', function(c)
      local depth = 6 + stage * 6
      for dy = -depth, depth do
        local y = 246 + dy
        local hw = trunkHalf(y)
        local x0 = math.floor(CX - hw)
        local cut = depth - math.abs(dy)
        if cut > 0 then
          c:hline(x0, y, cut, 'honey'); c:px(x0 + cut - 1, y, 'oak')
          if math.abs(dy) == depth - 1 then c:hline(x0, y, cut, 'wood_md') end
        end
      end
      for k = 1, stage * 3 do
        local x = CX - 8 + (k * 7) % 18
        local y = 236 - k * 13
        for s = 0, 7 do c:px(x + ((s + k) % 3) - 1, y - s, (s % 3 == 0) and 'plum' or 'ink') end
      end
    end)
  end
  return A
end
