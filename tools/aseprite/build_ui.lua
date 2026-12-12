-- Generates the UI kit sources: assets/palette.gpl, art/ui/<asset>.aseprite (indexed, 9-slices set) and
-- art/ui/manifest.json (name, group, description: read by scripts/build-ui.mjs for ART_UI.md).
-- Run from the repo root:  aseprite -b --script tools/aseprite/build_ui.lua [--script-param force=1]
-- Existing .aseprite files are kept (hand edits survive) unless force=1.
local dir = 'tools/aseprite/'
local lib = dofile(dir .. 'lib.lua')
local W = dofile(dir .. 'widgets.lua')
local assets = dofile(dir .. 'ui_assets.lua')(W)

local out = app.params.out or 'art/ui'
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
print(string.format('UI kit: %d generated, %d kept (hand-edited or existing), %d total', made, kept, #assets))
