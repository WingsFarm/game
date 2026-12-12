# UI kit

Pixel-art UI for the lumber idle game, drawn in the lumberjack sprite's style: 1px dark-plum outline,
flat 2-3 tone shading, no anti-aliasing. **Every pixel uses `assets/palette.gpl`** (checked on export).

- Sources: `art/ui/<name>.aseprite` (indexed, palette embedded, 9-slice set as an Aseprite slice; edit freely).
- Atlas: `public/assets/ui/ui.png` + `ui.json` (Aseprite sheet export, frame name = file name).
- Recipes: `tools/aseprite/` (`palette.lua`, `lib.lua` canvas + font, `widgets.lua` panels/buttons/bars/bubbles,
  `ui_assets.lua` the asset list and ASCII icon art, `build_ui.lua`, `contact_sheet.lua`, `check_palette.lua`).
- Review: `art/ui/contact_sheet.png` (all assets, 4x; 9-slice assets also shown stretched).

| Command | Does |
|---|---|
| `npm run art:ui` | Generate missing .aseprite files, export atlas, check palette, contact sheet, this file |
| `npm run art:ui -- --force` | Regenerate every .aseprite from the Lua recipes (overwrites hand edits) |
| `npm run art:ui:export` | After editing in Aseprite: export + check + contact sheet + this file |

To add an asset: add one `add(...)`/`icon(...)` line in `tools/aseprite/ui_assets.lua` and run `npm run art:ui`.
To change 9-slice margins: edit the slice in Aseprite (Slice tool, 9-slices) and run `npm run art:ui:export`;
the game reads margins from the atlas JSON, nothing to change in code.

## Pixel font "Timber"

`public/assets/ui/font.png` + `font.fnt` (BMFont XML), built from `tools/aseprite/font_glyphs.lua`: each glyph is
ASCII art (`#` = pixel), so editing or adding a character is a text edit + `npm run art:ui`. Proportional, 7px caps,
5px x-height, 2px descenders, 12px line; digits all 4px wide so counters don't jitter. Glyphs are white: the game
tints them and adds a 1px ink shadow under light text. Specimen: `art/ui/font_specimen.png`.
In code all text goes through `createText` (`src/render/text.ts`).

## Scene props

A second kit with the same pipeline: `tools/aseprite/props_assets.lua` -> `art/props/*.aseprite` ->
`public/assets/props/props.png` + `.json`, review sheet `art/props/contact_sheet.png`. Drawn at the workers' pixel
size and shown at 2x (`INSIDE_SCALE`). Which building/station uses which prop: `BUILDING_ART` / `STATION_ART` in
`src/render/visuals.ts`; a building without an entry keeps the plain shapes.

In game: `src/render/ui/skin.ts` (panels, buttons, icons, bars). `USE_PLACEHOLDERS` in `src/config/art.ts`
switches back to plain shapes.

## Palette

`#21101b` ink (sprite) · `#39221d` plum (sprite) · `#4b261d` wood_dk (sprite) · `#714736` wood_md (sprite) · `#8d5738` wood (sprite) · `#ae8a71` wood_lt (sprite) · `#d9966e` skin_dk (sprite) · `#e3ab92` skin (sprite) · `#f7cab0` skin_lt (sprite) · `#233454` blue_dk (sprite) · `#3b6a90` blue (sprite) · `#5886a3` blue_lt (sprite) · `#403b45` gray_dk (sprite) · `#605d62` gray (sprite) · `#a59e98` gray_lt (sprite) · `#bec0c6` steel (sprite) · `#8a3510` rust (sprite) · `#cd6726` orange (sprite) · `#efc65a` gold (sprite) · `#f1dbd1` cream (sprite) · `#a8703c` oak (ui) · `#d49a5c` honey (ui) · `#3e6e34` green_dk (ui) · `#6aa84f` green (ui) · `#a3c55a` green_lt (ui) · `#f3e2bd` paper (ui) · `#e2c58f` paper_dk (ui) · `#2b1d22` ui_dark (ui) · `#c4413a` red (ui)

Sprite colors are sampled from the lumberjack sheet; ui colors extend it (warm woods, greens, paper, UI dark, red accent).

## Panels (9-slice)

| Frame | Size | 9-slice L / R / T / B | Use |
|---|---|---|---|
| `ui_panel_sheet` | 24x24 | 6 / 6 / 7 / 2 | Bottom sheet: dark board, nailed wooden rim on top |
| `ui_panel_popup` | 24x24 | 6 / 6 / 6 / 6 | Small popup: paper card in a wooden frame |
| `ui_bar_top` | 24x24 | 1 / 1 / 1 / 5 | Top resource bar (24px tall), ledge at the bottom |
| `ui_bar_nav` | 24x24 | 1 / 1 / 4 / 1 | Bottom nav bar background, bevelled top edge |

## Buttons (9-slice)

| Frame | Size | 9-slice L / R / T / B | Use |
|---|---|---|---|
| `ui_button_normal` | 16x16 | 3 / 3 / 4 / 4 | Primary button (buy, collect) |
| `ui_button_pressed` | 16x16 | 3 / 3 / 4 / 4 | Primary button, pressed (face drops 2px) |
| `ui_button_disabled` | 16x16 | 3 / 3 / 4 / 4 | Any button, disabled |
| `ui_button_wood` | 16x16 | 3 / 3 / 4 / 4 | Secondary button: nav tabs, recipe choices, station chips |
| `ui_button_wood_pressed` | 16x16 | 3 / 3 / 4 / 4 | Secondary button, pressed |
| `ui_button_active` | 16x16 | 3 / 3 / 4 / 4 | Selected tab / chosen recipe: lighter wood, pushed in |
| `ui_button_icon` | 20x20 | 3 / 3 / 4 / 4 | Small square icon button (close); icon drawn on top |

## Progress bars (9-slice)

| Frame | Size | 9-slice L / R / T / B | Use |
|---|---|---|---|
| `ui_progress_frame` | 6x5 | 1 / 1 / 1 / 1 | Progress bar frame (3px trough) |
| `ui_progress_fill_green` | 4x3 | 1 / 1 / 1 / 1 | Progress fill: growth |
| `ui_progress_fill_yellow` | 4x3 | 1 / 1 / 1 / 1 | Progress fill: work |
| `ui_progress_fill_orange` | 4x3 | 1 / 1 / 1 / 1 | Progress fill: chopping |
| `ui_progress_fill_lime` | 4x3 | 1 / 1 / 1 / 1 | Progress fill: replanting |
| `ui_progress_fill_red` | 4x3 | 1 / 1 / 1 / 1 | Progress fill: storage nearly full |

## Map status bubble

| Frame | Size | Use |
|---|---|---|
| `ui_bubble` | 22x23 | Map status bubble; put a 16x16 icon at (3, 2) |

## Icons 16x16

| Frame | Size | Use |
|---|---|---|
| `icon_coins` | 16x16 | Coins |
| `icon_log` | 16x16 | Log (pine and oak) |
| `icon_plank` | 16x16 | Plank |
| `icon_leg` | 16x16 | Chair leg (part) |
| `icon_seat` | 16x16 | Seat (part): board with leg holes |
| `icon_backrest` | 16x16 | Backrest (part) |
| `icon_chair` | 16x16 | Chair (product) |
| `icon_stool` | 16x16 | Stool (locked product) |
| `icon_table` | 16x16 | Table (locked product) |
| `icon_worker` | 16x16 | Worker (lumberjack bust) |
| `icon_upgrade` | 16x16 | Upgrade available |
| `icon_lock` | 16x16 | Locked |
| `icon_full` | 16x16 | Warehouse full warning |
| `icon_idle` | 16x16 | Idle / waiting (hourglass) |
| `icon_settings` | 16x16 | Settings (gear) |
| `icon_close` | 16x16 | Close (X) |

## Bottom nav icons 16x16

| Frame | Size | Use |
|---|---|---|
| `icon_nav_map` | 16x16 | Nav: map |
| `icon_nav_forest` | 16x16 | Nav: forest |
| `icon_nav_sawmill` | 16x16 | Nav: sawmill (blade biting a plank) |
| `icon_nav_workshop` | 16x16 | Nav: workshop (hammer) |
| `icon_nav_warehouse` | 16x16 | Nav: warehouse (crate) |
| `icon_nav_workers` | 16x16 | Nav: workers |

## Props: building shell (shown at 2x)

| Frame | Size | 9-slice L / R / T / B | Use |
|---|---|---|---|
| `prop_wall_planks` | 16x16 | - | Back wall tile: vertical planks (tiles both ways) |
| `prop_post` | 6x16 | - | Timber post tile (tiles vertically) |
| `prop_beam` | 16x6 | - | Ceiling beam tile (tiles horizontally) |
| `prop_floor` | 16x3 | - | Floor boards edge (tiles horizontally) |
| `prop_window` | 14x16 | - | Window with daylight |
| `prop_roof_gable` | 176x36 | - | Gable roof seen from the front: slate trim, plank gable, round vent |
| `prop_sign` | 16x12 | 4 / 4 / 4 / 4 | Hanging name board (9-slice), text drawn on top |

## Props: machines (shown at 2x)

| Frame | Size | Use |
|---|---|---|
| `prop_saw_bench` | 40x14 | Saw bench: table, motor box, legs (blade drawn behind it) |
| `prop_saw_blade_0` | 18x18 | Circular saw blade, spin frame 0 |
| `prop_saw_blade_1` | 18x18 | Circular saw blade, spin frame 1 |
| `prop_saw_blade_2` | 18x18 | Circular saw blade, spin frame 2 |
| `prop_saw_blade_3` | 18x18 | Circular saw blade, spin frame 3 |
| `prop_log_side` | 18x8 | Log lying on its side (fed into the saw) |
| `prop_slot_empty` | 36x14 | Empty station slot: chalk outline on the floor |

## Props: sky (shown at 2x)

| Frame | Size | Use |
|---|---|---|
| `prop_cloud_a` | 30x10 | Cloud, large |
| `prop_cloud_b` | 18x8 | Cloud, small |
| `prop_pine_far` | 9x16 | Distant pine silhouette |
