-- Fails loudly if an image uses any color outside the game palette (transparent pixels ignored).
-- aseprite -b --script-param src=public/assets/ui/ui.png --script tools/aseprite/check_palette.lua
local lib = dofile('tools/aseprite/lib.lua')
local allowed = {}
for _, e in ipairs(lib.palette) do allowed[e[2]] = true end
local spr = app.open(app.params.src)
local img = Image(spr.width, spr.height, ColorMode.RGB)
img:drawSprite(spr, 1)
local bad, seen = 0, {}
for it in img:pixels() do
  local p = it()
  local a = app.pixelColor.rgbaA(p)
  if a > 0 then
    local key = string.format('%02x%02x%02x', app.pixelColor.rgbaR(p), app.pixelColor.rgbaG(p), app.pixelColor.rgbaB(p))
    if a < 255 or not allowed[key] then
      bad = bad + 1
      if not seen[key] then seen[key] = true; print('off-palette color #' .. key .. ' alpha ' .. a .. ' at ' .. it.x .. ',' .. it.y) end
    end
  end
end
print(bad == 0 and 'PALETTE OK' or ('PALETTE FAIL: ' .. bad .. ' off-palette pixels'))
