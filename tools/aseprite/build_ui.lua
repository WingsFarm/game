-- Generates a kit's sources: assets/palette.gpl, art/<kit>/<asset>.aseprite (indexed, 9-slices set) and
-- art/<kit>/manifest.json (name, group, description: read by scripts/build-ui.mjs for ART_UI.md).
-- Kits: ui (tools/aseprite/ui_assets.lua) and props (scene art, props_assets.lua).
-- Run from the repo root:  aseprite -b --script-param kit=ui --script tools/aseprite/build_ui.lua [--script-param force=1]
-- Existing .aseprite files are kept (hand edits survive) unless force=1.
local dir = 'tools/aseprite/'
local lib = dofile(dir .. 'lib.lua')
local W = dofile(dir .. 'widgets.lua')
local kit = app.params.kit or 'ui'
local assets = dofile(dir .. kit .. '_assets.lua')(W)

local out = app.params.out or ('art/' .. kit)
local force = app.params.force == '1'
lib.writeGpl(app.params.gpl or 'assets/palette.gpl')

local made, kept = 0, 0
local manifest = {}
for _, a in ipairs(assets) do
  local path = out .. '/' .. a.name .. '.aseprite'
  if force or not app.fs.isFile(path) then
    local c = lib.canvas(a.w, a.h)
    a.draw(c)
    c:save(path, a.name, a.slice)
    made = made + 1
  else
    kept = kept + 1
  end
  local desc = a.desc:gsub('\\', '\\\\'):gsub('"', '\\"')
  manifest[#manifest + 1] = string.format('  {"name": "%s", "group": "%s", "desc": "%s"}', a.name, a.group, desc)
end
local f = assert(io.open(out .. '/manifest.json', 'w'))
f:write('[\n', table.concat(manifest, ',\n'), '\n]\n')
f:close()
print(string.format(kit .. ' kit: %d generated, %d kept (hand-edited or existing), %d total', made, kept, #assets))
