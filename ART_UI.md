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

`#21101b` ink (sprite) · `#39221d` plum (sprite) · `#4b261d` wood_dk (sprite) · `#714736` wood_md (sprite) · `#8d5738` wood (sprite) · `#ae8a71` wood_lt (sprite) · `#d9966e` skin_dk (sprite) · `#e3ab92` skin (sprite) · `#f7cab0` skin_lt (sprite) · `#233454` blue_dk (sprite) · `#3b6a90` blue (sprite) · `#5886a3` blue_lt (sprite) · `#403b45` gray_dk (sprite) · `#605d62` gray (sprite) · `#a59e98` gray_lt (sprite) · `#bec0c6` steel (sprite) · `#8a3510` rust (sprite) · `#cd6726` orange (sprite) · `#efc65a` gold (sprite) · `#f1dbd1` cream (sprite) · `#a8703c` oak (ui) · `#d49a5c` honey (ui) · `#3e6e34` green_dk (ui) · `#6aa84f` green (ui) · `#a3c55a` green_lt (ui) · `#f3e2bd` paper (ui) · `#e2c58f` paper_dk (ui) · `#2b1d22` ui_dark (ui) · `#c4413a` red (ui) · `#2c4c2e` green_xd (ui) · `#fcf4dc` paper_lt (ui)

Sprite colors are sampled from the lumberjack sheet; ui colors extend it (warm woods, greens, paper, UI dark, red accent).

## Panels (9-slice)

| Frame | Size | 9-slice L / R / T / B | Use |
|---|---|---|---|
| `ui_panel_sheet` | 36x36 | 8 / 8 / 12 / 4 | Bottom sheet: dark board, nailed oak rim on top |
| `ui_panel_popup` | 36x36 | 10 / 10 / 10 / 10 | Small popup: paper card in an oak frame, brass studs |
| `ui_bar_top` | 36x36 | 1 / 1 / 1 / 9 | Top resource bar (36px = 24 layout px), ledge at the bottom |
| `ui_bar_nav` | 36x36 | 1 / 1 / 7 / 1 | Bottom nav bar background, bevelled top edge |
| `ui_slot` | 30x30 | 5 / 5 / 5 / 5 | Item slot: paper inset with a shadowed top edge (recipe output); icon drawn on top |

## Buttons (9-slice)

| Frame | Size | 9-slice L / R / T / B | Use |
|---|---|---|---|
| `ui_button_normal` | 24x24 | 4 / 4 / 6 / 6 | Primary button (buy, collect) |
| `ui_button_pressed` | 24x24 | 4 / 4 / 6 / 6 | Primary button, pressed (face drops 3px) |
| `ui_button_disabled` | 24x24 | 4 / 4 / 6 / 6 | Any button, disabled |
| `ui_button_wood` | 24x24 | 4 / 4 / 6 / 6 | Secondary button: nav tabs, recipe choices, station chips |
| `ui_button_wood_pressed` | 24x24 | 4 / 4 / 6 / 6 | Secondary button, pressed |
| `ui_button_active` | 24x24 | 4 / 4 / 6 / 6 | Selected tab / chosen recipe: light wood, pushed in |
| `ui_button_icon` | 30x30 | 4 / 4 / 6 / 6 | Small square icon button (close); icon drawn on top |

## Progress bars (9-slice)

| Frame | Size | 9-slice L / R / T / B | Use |
|---|---|---|---|
| `ui_progress_frame` | 8x8 | 2 / 2 / 2 / 2 | Progress bar frame (6px trough) |
| `ui_progress_fill_green` | 6x6 | 2 / 1 / 2 / 2 | Progress fill: growth |
| `ui_progress_fill_yellow` | 6x6 | 2 / 1 / 2 / 2 | Progress fill: work |
| `ui_progress_fill_orange` | 6x6 | 2 / 1 / 2 / 2 | Progress fill: chopping |
| `ui_progress_fill_lime` | 6x6 | 2 / 1 / 2 / 2 | Progress fill: replanting |
| `ui_progress_fill_red` | 6x6 | 2 / 1 / 2 / 2 | Progress fill: storage nearly full |

## Map status bubble

| Frame | Size | Use |
|---|---|---|
| `ui_bubble` | 34x34 | Map status bubble; put a 24x24 icon at (5, 3) |

## Icons 16x16

| Frame | Size | Use |
|---|---|---|
| `icon_coins` | 24x24 | Coins: gold coin with an embossed pine |
| `icon_log` | 24x24 | Pine log (also the top bar icon for logs) |
| `icon_plank` | 24x24 | Boards (cut lumber) |
| `icon_leg` | 24x24 | Chair leg (part) |
| `icon_seat` | 24x24 | Seat (part): board with leg holes |
| `icon_backrest` | 24x24 | Backrest (part) |
| `icon_chair` | 24x24 | Chair (product) |
| `icon_stool` | 24x24 | Stool (locked product) |
| `icon_table` | 24x24 | Table (locked product) |
| `icon_table_top` | 24x24 | Table top (part): wide panel, board seams |
| `icon_spindle` | 24x24 | Spindles (part): two turned rods |
| `icon_shelf` | 24x24 | Shelf (part): board on two brackets |
| `icon_drawer` | 24x24 | Drawer (part): front with knob |
| `icon_frame` | 24x24 | Frame (part): square frame with corner joints |
| `icon_panel` | 24x24 | Panel (part): raised panel |
| `icon_bench` | 24x24 | Bench (product) |
| `icon_rocking_chair` | 24x24 | Rocking chair (product) |
| `icon_bookshelf` | 24x24 | Bookshelf (product) |
| `icon_fence` | 24x24 | Fence section (product) |
| `icon_dresser` | 24x24 | Dresser (product): three drawers |
| `icon_cabinet` | 24x24 | Cabinet (product): two doors |
| `icon_roof_kit` | 24x24 | Roof kit (product): bundled shingles |
| `icon_picnic_table` | 24x24 | Picnic table (product): top, A-frame legs, benches |
| `icon_worker` | 24x24 | Worker (lumberjack bust) |
| `icon_upgrade` | 24x24 | Upgrade available (green arrow) |
| `icon_lock` | 24x24 | Locked (padlock) |
| `icon_full` | 24x24 | Warehouse full warning |
| `icon_idle` | 24x24 | Idle / waiting (hourglass) |
| `icon_settings` | 24x24 | Settings (gear) |
| `icon_close` | 24x24 | Close (X) |
| `ui_pip_on` | 12x12 | Station worker slot: taken |
| `ui_pip_off` | 12x12 | Station worker slot: free |
| `icon_diamond` | 24x24 | Diamond (premium currency) |
| `icon_diamond_pack` | 24x24 | Diamond pack: a heap of gems in a pouch |
| `icon_trophy` | 24x24 | Achievement trophy |
| `icon_gift` | 24x24 | Daily reward gift box |
| `icon_ad` | 24x24 | Rewarded ad: screen with a play button |
| `icon_bird` | 24x24 | Bird (bird upgrades) |
| `icon_warp` | 24x24 | Time warp: clock with a fast-forward arrow |
| `icon_moon_clock` | 24x24 | Offline time (moon) |
| `icon_giant` | 24x24 | Giant Tree (headers and cards) |

## Bottom nav icons 16x16

| Frame | Size | Use |
|---|---|---|
| `icon_nav_map` | 24x24 | Nav: map |
| `icon_nav_forest` | 24x24 | Nav: forest (pine) |
| `icon_nav_sawmill` | 24x24 | Nav: sawmill (blade biting a board) |
| `icon_nav_workshop` | 24x24 | Nav: workshop (hammer) |
| `icon_nav_warehouse` | 24x24 | Nav: storage (crate) |
| `icon_nav_workers` | 24x24 | Nav: crew (two lumberjacks) |
| `icon_nav_city` | 24x24 | Nav: village (cottage with a red roof and a smoking chimney) |
| `icon_nav_region` | 24x24 | Nav: region map (unrolled scroll with a route) |
| `icon_nav_shop` | 24x24 | Nav: shop (striped market stall with a gem on the counter) |

## Item icons (recipe lists)

| Frame | Size | Use |
|---|---|---|
| `icon_oak_log` | 24x24 | Oak log: darker bark and heartwood |
| `icon_birch_log` | 24x24 | Birch log: white bark with dark marks, pale wood |
| `icon_maple_log` | 24x24 | Maple log: reddish bark, a maple leaf on top |
| `icon_tree_pine` | 24x24 | Tree: pine |
| `icon_tree_birch` | 24x24 | Tree: birch (white trunk) |
| `icon_tree_oak` | 24x24 | Tree: oak (dark round crown) |
| `icon_tree_maple` | 24x24 | Tree: maple (autumn colors) |
| `icon_beam` | 24x24 | Beam: thick squared timber, end grain on the right |
| `icon_slat` | 24x24 | Slats: three thin strips |
| `icon_post` | 24x24 | Fence post: pointed top |
| `icon_dowel` | 24x24 | Dowels: bundle of round pegs |
| `icon_shingle` | 24x24 | Shingles: overlapping roof tiles |
| `icon_veneer` | 24x24 | Veneer: stack of thin sheets |
| `icon_sleeper` | 24x24 | Sleeper: heavy oak timber with iron plates |
| `icon_arrow` | 12x12 | Small "makes" arrow for recipe rows |
| `icon_tree_cherry` | 24x24 | Tree: cherry (blossom) |
| `icon_cherry_log` | 24x24 | Cherry log: dark red bark |
| `icon_cherry_plank` | 24x24 | Cherry planks: reddish boards |
| `icon_oak_chair` | 24x24 | Oak chair: dark oak, veneered seat |
| `icon_oak_table` | 24x24 | Oak table: dark oak top and legs |
| `icon_cherry_dresser` | 24x24 | Cherry dresser: red wood, gold handles |

## Props: building shell (shown at 2x)

| Frame | Size | 9-slice L / R / T / B | Use |
|---|---|---|---|
| `prop_wall_planks` | 16x16 | - | Back wall tile: vertical planks (tiles both ways) |
| `prop_post` | 6x16 | - | Timber post tile (tiles vertically) |
| `prop_beam` | 16x6 | - | Ceiling beam tile (tiles horizontally) |
| `prop_floor` | 16x3 | - | Floor boards edge (tiles horizontally) |
| `prop_window` | 14x16 | - | Window with daylight |
| `prop_roof_gable` | 176x36 | - | Sawmill roof: slate trim, vertical plank gable, round vent |
| `prop_roof_ws` | 176x36 | - | Workshop roof: red clay tile trim, clapboard gable, round window |
| `prop_sign` | 16x12 | 4 / 4 / 4 / 4 | Hanging name board (9-slice), text drawn on top |
| `prop_ws_wall` | 16x16 | - | Workshop wall tile: horizontal clapboards, staggered joints (tiles both ways) |
| `prop_ws_wainscot` | 16x12 | - | Workshop lower wall: rail + dark beadboard (tiles horizontally) |
| `prop_ws_shelf` | 32x12 | - | Long wall shelf with jars, paint can, offcuts, box (tiles horizontally) |
| `prop_ladder` | 12x8 | - | Ladder tile (tiles vertically) |
| `prop_scaffold` | 16x16 | - | Scaffolding over an unbuilt floor (tiles both ways, see-through) |
| `prop_tape` | 12x4 | - | Caution tape (tiles horizontally) |
| `prop_door` | 8x20 | - | Side doorway: frame and dark opening |
| `prop_wh_wall` | 16x16 | - | Warehouse wall tile: dark board-and-batten (tiles both ways) |
| `prop_wh_roof` | 176x36 | - | Warehouse roof: green standing-seam metal trim, board gable, crate vent |
| `prop_wh_upright` | 4x16 | - | Pallet rack upright: blue steel with holes (tiles vertically) |
| `prop_wh_beam` | 16x4 | - | Pallet rack shelf beam: orange steel (tiles horizontally) |
| `prop_wh_gate` | 28x36 | - | Loading gate: open roller door, shutter rolled up, dark bay |

## Props: machines (shown at 2x)

| Frame | Size | Use |
|---|---|---|
| `prop_ws_bench` | 40x22 | Part bench: pegboard rack with tools, worktop, drawer, vise |
| `prop_piece_leg` | 14x5 | Work piece: turned leg lying down |
| `prop_piece_seat` | 14x5 | Work piece: seat board |
| `prop_piece_backrest` | 12x9 | Work piece: backrest frame |
| `prop_build_chair` | 12x16 | Chair being assembled (side view) |
| `prop_build_stool` | 12x10 | Stool being assembled |
| `prop_build_table` | 18x10 | Small table being assembled |
| `prop_piece_table_top` | 18x4 | Work piece: table top panel |
| `prop_piece_spindle` | 14x5 | Work piece: turned spindle |
| `prop_piece_shelf` | 16x7 | Work piece: shelf board with bracket |
| `prop_piece_drawer` | 14x7 | Work piece: drawer box |
| `prop_piece_frame` | 12x10 | Work piece: square frame |
| `prop_piece_panel` | 12x10 | Work piece: raised panel standing up |
| `prop_build_bench` | 20x8 | Bench being assembled |
| `prop_build_fence` | 20x12 | Fence section being assembled |
| `prop_build_rocking_chair` | 16x16 | Rocking chair being assembled (side view) |
| `prop_build_roof_kit` | 16x9 | Roof kit: stacked shingles, strapped |
| `prop_build_bookshelf` | 12x16 | Bookshelf being assembled |
| `prop_build_dresser` | 14x13 | Dresser being assembled |
| `prop_build_cabinet` | 12x15 | Cabinet being assembled |
| `prop_build_picnic_table` | 20x11 | Picnic table being assembled: top, A-legs, bench boards |
| `prop_saw_bench` | 40x14 | Saw bench: table, motor box, legs (blade drawn behind it) |
| `prop_saw_blade_0` | 18x18 | Circular saw blade, spin frame 0 |
| `prop_saw_blade_1` | 18x18 | Circular saw blade, spin frame 1 |
| `prop_saw_blade_2` | 18x18 | Circular saw blade, spin frame 2 |
| `prop_saw_blade_3` | 18x18 | Circular saw blade, spin frame 3 |
| `prop_log_side` | 18x8 | Log lying on its side (fed into the saw) |
| `prop_slot_empty` | 36x14 | Empty station slot: chalk outline on the floor |
| `prop_wh_truck` | 52x26 | Delivery truck, side view facing left: red box with stripe, steel cab |
| `prop_wh_logs` | 10x8 | Rack stock: stacked log ends |
| `prop_wh_lumber` | 10x8 | Rack stock: strapped bundle of boards |
| `prop_wh_crate` | 10x8 | Rack stock: wooden crate |
| `prop_wh_parcel` | 10x8 | Rack stock: furniture wrapped in paper, tied with twine |

## Props: sky (shown at 2x)

| Frame | Size | Use |
|---|---|---|
| `prop_cloud_a` | 30x10 | Cloud, large |
| `prop_cloud_b` | 18x8 | Cloud, small |
| `prop_pine_far` | 9x16 | Distant pine silhouette |

## Props: forest (shown at 2x)

| Frame | Size | Use |
|---|---|---|
| `prop_tree_pine_sapling` | 12x14 | Pine tree, sapling |
| `prop_tree_pine_young` | 20x30 | Pine tree, young |
| `prop_tree_pine_grown` | 28x48 | Pine tree, grown |
| `prop_stump_pine` | 12x7 | Pine stump |
| `prop_fallen_pine` | 30x7 | Pine trunk lying on the ground |
| `prop_tree_birch_sapling` | 12x14 | Birch tree, sapling |
| `prop_tree_birch_young` | 20x30 | Birch tree, young |
| `prop_tree_birch_grown` | 28x48 | Birch tree, grown |
| `prop_stump_birch` | 12x7 | Birch stump |
| `prop_fallen_birch` | 30x7 | Birch trunk lying on the ground |
| `prop_tree_oak_sapling` | 12x14 | Oak tree, sapling |
| `prop_tree_oak_young` | 20x30 | Oak tree, young |
| `prop_tree_oak_grown` | 28x48 | Oak tree, grown |
| `prop_stump_oak` | 12x7 | Oak stump |
| `prop_fallen_oak` | 30x7 | Oak trunk lying on the ground |
| `prop_tree_maple_sapling` | 12x14 | Maple tree, sapling |
| `prop_tree_maple_young` | 20x30 | Maple tree, young |
| `prop_tree_maple_grown` | 28x48 | Maple tree, grown |
| `prop_stump_maple` | 12x7 | Maple stump |
| `prop_fallen_maple` | 30x7 | Maple trunk lying on the ground |
| `prop_tree_cherry_sapling` | 12x14 | Cherry tree, sapling |
| `prop_tree_cherry_young` | 20x30 | Cherry tree, young |
| `prop_tree_cherry_grown` | 28x48 | Cherry tree, grown |
| `prop_stump_cherry` | 12x7 | Cherry stump |
| `prop_fallen_cherry` | 30x7 | Cherry trunk lying on the ground |
| `prop_log_pine` | 12x5 | Pine log lying sideways (log pile) |
| `prop_log_birch` | 12x5 | Birch log lying sideways (log pile) |
| `prop_log_oak` | 12x5 | Oak log lying sideways (log pile) |
| `prop_log_maple` | 12x5 | Maple log lying sideways (log pile) |
| `prop_log_cherry` | 12x5 | Cherry log lying sideways (log pile) |
| `prop_fr_far` | 7x11 | Background pine: small dark silhouette (scenery) |
| `prop_fr_far_round` | 9x10 | Background leafy tree: small dark silhouette (scenery) |
| `prop_fr_path` | 16x12 | Dirt path along the bottom (tiles horizontally) |
| `prop_fr_cart` | 24x14 | Log cart next to the log pile |
| `prop_fr_sign` | 18x14 | Board on a post by the log pile (count / FULL written on it) |
| `prop_fr_stake` | 12x16 | Plot stake: a small board on a peg (the tree icon goes on it) |
| `prop_fr_bed_bare` | 26x5 | Locked plot: a bare patch of dirt (price shown on it) |
| `prop_fr_grass` | 16x6 | Terrace edge: grass with tufts (tiles horizontally) |
| `prop_fr_meadow` | 16x16 | Back terrace fill: meadow (tiles both ways) |
| `prop_fr_dirt` | 16x16 | Front terrace fill: soil with pebbles (tiles both ways) |
| `prop_fr_bed` | 26x5 | Plot bed: tilled soil mound under a tree |
| `prop_fr_bed_empty` | 26x5 | Empty plot bed: dashed outline in the grass, waiting to be bought |
| `prop_fr_wall` | 16x8 | Terrace face: dry stone wall under the back terrace (tiles horizontally) |
| `prop_fr_tuft` | 8x4 | Grass tuft in the meadow |
| `prop_fr_bush` | 16x9 | Bush |
| `prop_fr_rock` | 10x6 | Rock |
| `prop_fr_flowers` | 12x5 | Wild flowers in the grass |
| `prop_fr_mushroom` | 6x6 | Red mushroom |

## Props: village / City screen (shown at 2x)

| Frame | Size | Use |
|---|---|---|
| `prop_vl_cottage` | 26x24 | Village: thatched cottage with timber frame |
| `prop_vl_cottage_red` | 24x24 | Village: whitewashed cottage with a red tile roof |
| `prop_vl_house_stone` | 28x32 | Village: two-storey stone house with a slate roof |
| `prop_vl_bakery` | 28x26 | Village: bakery with a striped awning and a bread sign |
| `prop_vl_church` | 32x56 | Village: stone church with a steeple, bell and gold cross |
| `prop_vl_inn` | 34x32 | Village: timber-framed inn with a hanging sign |
| `prop_vl_townhall` | 42x40 | Village: town hall with a clock tower and a flag |
| `prop_vl_well` | 14x16 | Village: stone well with a little roof and a bucket |
| `prop_vl_stall_a` | 22x17 | Village market: stall with a red awning and vegetables |
| `prop_vl_stall_b` | 22x17 | Village market: stall with a green awning and bread |
| `prop_vl_tree` | 16x22 | Village: round shade tree |
| `prop_vl_fence` | 16x7 | Village: white picket fence (tiles horizontally) |
| `prop_vl_lamp` | 6x20 | Village: street lamp |
| `prop_vl_road` | 16x10 | Village street: cobblestones (tiles horizontally) |

## Props: villagers and their bubbles (shown at 2x)

| Frame | Size | Use |
|---|---|---|
| `prop_npc_farmer_0` | 12x19 | Villager: farmer in a straw hat (walk frames _0/_1) |
| `prop_npc_farmer_1` | 12x19 | Villager: farmer in a straw hat, frame 2 |
| `prop_npc_farmwife_0` | 12x19 | Villager: farmer with a bonnet and a basket (walk frames _0/_1) |
| `prop_npc_farmwife_1` | 12x19 | Villager: farmer with a bonnet and a basket, frame 2 |
| `prop_npc_baker_0` | 12x19 | Villager: baker with a loaf (walk frames _0/_1) |
| `prop_npc_baker_1` | 12x19 | Villager: baker with a loaf, frame 2 |
| `prop_npc_smith_0` | 12x19 | Villager: blacksmith with a hammer (walk frames _0/_1) |
| `prop_npc_smith_1` | 12x19 | Villager: blacksmith with a hammer, frame 2 |
| `prop_npc_milkmaid_0` | 12x19 | Villager: milkmaid with a bucket (walk frames _0/_1) |
| `prop_npc_milkmaid_1` | 12x19 | Villager: milkmaid with a bucket, frame 2 |
| `prop_npc_oldman_0` | 12x19 | Villager: old man with a cane (walk frames _0/_1) |
| `prop_npc_oldman_1` | 12x19 | Villager: old man with a cane, frame 2 |
| `prop_npc_oldwoman_0` | 12x19 | Villager: grandmother with a shawl (walk frames _0/_1) |
| `prop_npc_oldwoman_1` | 12x19 | Villager: grandmother with a shawl, frame 2 |
| `prop_npc_woodcutter_0` | 12x19 | Villager: woodcutter with an axe (walk frames _0/_1) |
| `prop_npc_woodcutter_1` | 12x19 | Villager: woodcutter with an axe, frame 2 |
| `prop_npc_fisher_0` | 12x19 | Villager: fisherman with a rod and a fish (walk frames _0/_1) |
| `prop_npc_fisher_1` | 12x19 | Villager: fisherman with a rod and a fish, frame 2 |
| `prop_npc_merchant_0` | 12x19 | Villager: merchant with a sack on his back (walk frames _0/_1) |
| `prop_npc_merchant_1` | 12x19 | Villager: merchant with a sack on his back, frame 2 |
| `prop_npc_priest_0` | 12x19 | Villager: priest in a dark robe (walk frames _0/_1) |
| `prop_npc_priest_1` | 12x19 | Villager: priest in a dark robe, frame 2 |
| `prop_npc_mayor_0` | 12x19 | Villager: mayor in a top hat with a gold chain (walk frames _0/_1) |
| `prop_npc_mayor_1` | 12x19 | Villager: mayor in a top hat with a gold chain, frame 2 |
| `prop_npc_crier_0` | 12x19 | Villager: town crier ringing a bell (walk frames _0/_1) |
| `prop_npc_crier_1` | 12x19 | Villager: town crier ringing a bell, frame 2 |
| `prop_npc_postman_0` | 12x19 | Villager: postman with a satchel (walk frames _0/_1) |
| `prop_npc_postman_1` | 12x19 | Villager: postman with a satchel, frame 2 |
| `prop_npc_student_0` | 12x19 | Villager: student reading a book (walk frames _0/_1) |
| `prop_npc_student_1` | 12x19 | Villager: student reading a book, frame 2 |
| `prop_npc_flowergirl_0` | 12x19 | Villager: young woman with flowers (walk frames _0/_1) |
| `prop_npc_flowergirl_1` | 12x19 | Villager: young woman with flowers, frame 2 |
| `prop_npc_shepherd_0` | 12x19 | Villager: shepherd with a crook (walk frames _0/_1) |
| `prop_npc_shepherd_1` | 12x19 | Villager: shepherd with a crook, frame 2 |
| `prop_npc_painter_0` | 12x19 | Villager: painter carrying a canvas (walk frames _0/_1) |
| `prop_npc_painter_1` | 12x19 | Villager: painter carrying a canvas, frame 2 |
| `prop_npc_boy_0` | 10x15 | Villager: boy in a cap (walk frames _0/_1) |
| `prop_npc_boy_1` | 10x15 | Villager: boy in a cap, frame 2 |
| `prop_npc_girl_0` | 10x15 | Villager: girl with pigtails (walk frames _0/_1) |
| `prop_npc_girl_1` | 10x15 | Villager: girl with pigtails, frame 2 |
| `prop_npc_balloonkid_0` | 10x22 | Villager: kid with a red balloon (walk frames _0/_1) |
| `prop_npc_balloonkid_1` | 10x22 | Villager: kid with a red balloon, frame 2 |
| `prop_npc_hoopkid_0` | 14x15 | Villager: kid rolling a hoop (walk frames _0/_1) |
| `prop_npc_hoopkid_1` | 14x15 | Villager: kid rolling a hoop, frame 2 |
| `prop_npc_toddler_0` | 9x13 | Villager: toddler wobbling along (walk frames _0/_1) |
| `prop_npc_toddler_1` | 9x13 | Villager: toddler wobbling along, frame 2 |
| `prop_npc_pram_0` | 20x19 | Villager: mother pushing a pram (walk frames _0/_1) |
| `prop_npc_pram_1` | 20x19 | Villager: mother pushing a pram, frame 2 |
| `prop_npc_horseman_0` | 28x20 | Villager: man walking his horse (walk frames _0/_1) |
| `prop_npc_horseman_1` | 28x20 | Villager: man walking his horse, frame 2 |
| `prop_npc_rider_0` | 18x24 | Villager: rider on a horse (walk frames _0/_1) |
| `prop_npc_rider_1` | 18x24 | Villager: rider on a horse, frame 2 |
| `prop_npc_dog_0` | 12x8 | Villager: dog (walk frames _0/_1) |
| `prop_npc_dog_1` | 12x8 | Villager: dog, frame 2 |
| `prop_npc_cat_0` | 10x8 | Villager: orange cat (walk frames _0/_1) |
| `prop_npc_cat_1` | 10x8 | Villager: orange cat, frame 2 |
| `prop_npc_chicken_0` | 8x8 | Villager: chicken (walk frames _0/_1) |
| `prop_npc_chicken_1` | 8x8 | Villager: chicken, frame 2 |
| `prop_npc_goose_0` | 9x10 | Villager: white goose (walk frames _0/_1) |
| `prop_npc_goose_1` | 9x10 | Villager: white goose, frame 2 |
| `prop_npc_sheep_0` | 12x9 | Villager: woolly sheep (walk frames _0/_1) |
| `prop_npc_sheep_1` | 12x9 | Villager: woolly sheep, frame 2 |
| `prop_npc_say_heart` | 9x9 | Villager bubble: heart |
| `prop_npc_say_note` | 9x9 | Villager bubble: humming a tune |
| `prop_npc_say_excl` | 9x9 | Villager bubble: exclamation |
| `prop_npc_say_coin` | 9x9 | Villager bubble: coin (business) |
| `prop_npc_say_zzz` | 9x9 | Villager bubble: sleepy |
| `prop_npc_say_chair` | 9x9 | Villager bubble: wants a chair |

## Map: buildings and decor (shown at 4/3)

| Frame | Size | Use |
|---|---|---|
| `map_house` | 36x38 | Workers' cottage: red tile roof, chimney, timber-framed walls, flower boxes |
| `map_warehouse` | 60x46 | Warehouse: barn with slate roof, loft door, big X-braced doors |
| `map_workshop` | 46x88 | Workshop: four clapboard floors, red tile roof, round window, hammer sign |
| `map_sawmill` | 60x50 | Sawmill: slate-roofed hall with saw sign, lean-to log shed |
| `map_pine` | 20x34 | Forest pine, three tiers |
| `map_pine_s` | 14x24 | Small pine |
| `map_stump` | 10x6 | Tree stump with an axe |
| `map_win_board` | 8x8 | Boarded-up window (unbuilt workshop floor) |
| `map_lamp` | 7x26 | Street lamp (the game adds a glow at night) |

## Map: land tiles and decor (shown at 4/3)

| Frame | Size | Use |
|---|---|---|
| `map_grass` | 16x10 | Grass edge: tufts on top, lit blades, dark drips (tiles horizontally) |
| `map_path` | 16x8 | Cobbled road (tiles horizontally) |
| `map_soil` | 16x16 | Soil with pebbles and roots (tiles both ways) |
| `map_fence` | 12x9 | Picket fence (tiles horizontally) |
| `map_bush` | 16x9 | Round bush with berries |
| `map_flowers` | 12x5 | Flower patch |
| `map_rock` | 10x6 | Mossy rock |

## Map: sky (shown at 4/3)

| Frame | Size | Use |
|---|---|---|
| `map_sun` | 22x22 | Sun with rays |
| `map_sun_big` | 36x36 | Sky sun: shaded disc with long and short rays (the game tints it orange near the horizon) |
| `map_skyline` | 96x40 | Distant village on the hills: cottages, church steeple, windmill (tinted like the mountains) |
| `map_skyline_lit` | 96x40 | Distant village windows, lit at night (over map_skyline) |
| `map_moon` | 16x16 | Crescent moon |
| `map_mountains` | 96x44 | Distant snowy mountains (tiles horizontally; tinted by the time of day) |
| `map_hills_far` | 64x22 | Far hills (tiles horizontally; tinted by the time of day) |
| `map_hills_near` | 64x26 | Near hills with a pine line (tiles horizontally) |

## Map: weather (shown at 4/3)

| Frame | Size | Use |
|---|---|---|
| `map_cloud_big` | 48x20 | Heavy cumulus (tinted by weather) |
| `map_overcast` | 64x26 | Overcast cloud sheet with a lumpy underside (tiles horizontally; tinted) |
| `map_snow_ground` | 16x10 | Snow over the grass edge (tiles horizontally; fades in with snow cover) |
| `map_puddle` | 16x4 | Puddle on the road (fades in when wet) |
| `wx_cloud` | 22x22 | Day card icon: cloudy (sun peeking out) |
| `wx_rain` | 22x22 | Day card icon: rain |
| `wx_hail` | 22x22 | Day card icon: hail and lightning |
| `wx_snow` | 22x22 | Day card icon: snow |

## Map: snow caps (shown at 4/3)

| Frame | Size | Use |
|---|---|---|
| `map_house_snow` | 36x38 | Snow cap over map_house (fades in with snow cover) |
| `map_warehouse_snow` | 60x46 | Snow cap over map_warehouse (fades in with snow cover) |
| `map_workshop_snow` | 46x88 | Snow cap over map_workshop (fades in with snow cover) |
| `map_sawmill_snow` | 60x50 | Snow cap over map_sawmill (fades in with snow cover) |
| `map_pine_snow` | 20x34 | Snow cap over map_pine (fades in with snow cover) |
| `map_pine_s_snow` | 14x24 | Snow cap over map_pine_s (fades in with snow cover) |
| `map_house_0_snow` | 26x30 | Snow cap over map_house_0 (fades in with snow cover) |
| `map_house_1_snow` | 36x38 | Snow cap over map_house_1 (fades in with snow cover) |
| `map_house_2_snow` | 44x38 | Snow cap over map_house_2 (fades in with snow cover) |
| `map_house_3_snow` | 44x38 | Snow cap over map_house_3 (fades in with snow cover) |
| `map_warehouse_0_snow` | 40x34 | Snow cap over map_warehouse_0 (fades in with snow cover) |
| `map_warehouse_1_snow` | 60x46 | Snow cap over map_warehouse_1 (fades in with snow cover) |
| `map_warehouse_2_snow` | 68x46 | Snow cap over map_warehouse_2 (fades in with snow cover) |
| `map_warehouse_3_snow` | 76x46 | Snow cap over map_warehouse_3 (fades in with snow cover) |
| `map_workshop_1_snow` | 46x37 | Snow cap over map_workshop_1 (fades in with snow cover) |
| `map_workshop_2_snow` | 46x54 | Snow cap over map_workshop_2 (fades in with snow cover) |
| `map_workshop_3_snow` | 46x71 | Snow cap over map_workshop_3 (fades in with snow cover) |
| `map_workshop_4_snow` | 46x88 | Snow cap over map_workshop_4 (fades in with snow cover) |
| `map_sawmill_0_snow` | 36x40 | Snow cap over map_sawmill_0 (fades in with snow cover) |
| `map_sawmill_1_snow` | 44x50 | Snow cap over map_sawmill_1 (fades in with snow cover) |
| `map_sawmill_2_snow` | 60x50 | Snow cap over map_sawmill_2 (fades in with snow cover) |
| `map_sawmill_3_snow` | 70x50 | Snow cap over map_sawmill_3 (fades in with snow cover) |

## Giant Trees 160x280 (2x on their screen, 2/3 on the Base street)

| Frame | Size | Use |
|---|---|---|
| `giant_oak` | 160x280 | Giant Oak: broad, gnarled, deep green |
| `giant_birch` | 160x280 | Giant Birch: white bark with black marks, light leaves |
| `giant_cherry` | 160x280 | Giant Cherry: red bark, pale pink blossom |
| `giant_maple` | 160x280 | Giant Maple: autumn reds and golds |
| `giant_bolt` | 160x280 | Giant Bolt Tree: steel trunk, bolts and gears growing out |
| `giant_slime` | 160x280 | Giant Slime Tree: oozing green, drips hanging from the crown |
| `giant_mystery` | 160x280 | Unknown giant (locked preview: drawn as a silhouette) |
| `giant_damage_1` | 160x280 | Damage stage 1 (75/50/25% HP): chop notch and cracks |
| `giant_damage_2` | 160x280 | Damage stage 2 (75/50/25% HP): chop notch and cracks |
| `giant_damage_3` | 160x280 | Damage stage 3 (75/50/25% HP): chop notch and cracks |

## House interior (shown at 2x)

| Frame | Size | Use |
|---|---|---|
| `house_wall` | 16x16 | Log wall (tiles both ways) |
| `house_floor` | 16x8 | Floorboards (tiles horizontally) |
| `house_beam` | 16x6 | Loft floor beam (tiles horizontally) |
| `house_window` | 20x18 | Window (the game tints the panes with the sky) |
| `house_panes` | 16x13 | Window panes only (tinted by the time of day, over house_window) |
| `house_bunk` | 32x46 | Bunk bed frame: two bunks (mattresses are separate) |
| `house_mattress` | 26x6 | Made bed: mattress, pillow, quilt (over a bunk) |
| `house_sleeper` | 26x9 | Worker asleep under the quilt (over a made bed) |
| `house_wardrobe` | 26x42 | Wardrobe (tap: dress the crew, open gifts) |
| `house_stove` | 22x40 | Iron stove with a pipe (glows at night) |
| `house_rug` | 48x6 | Braided rug |
| `house_shelf` | 30x12 | Wall shelf with mugs and a lantern |
| `house_picture` | 16x13 | Framed picture of the forest |
| `house_ladder` | 10x58 | Ladder up to the loft |

## Gift boxes 24x24

| Frame | Size | Use |
|---|---|---|
| `gift_box` | 24x24 | Gift box (blue with a gold ribbon) |
| `gear_scraps` | 24x24 | Scraps: cloth patches, a bolt and a strip of metal (duplicates turn into these) |

## Worker gear icons 24x24

| Frame | Size | Use |
|---|---|---|
| `gear_hat_common` | 24x24 | Straw hat (common) |
| `gear_hat_rare` | 24x24 | Knit beanie (rare) |
| `gear_hat_epic` | 24x24 | Ranger hat (epic) |
| `gear_hat_legendary` | 24x24 | Golden helmet (legendary) |
| `gear_shirt_common` | 24x24 | Work tee (common) |
| `gear_shirt_rare` | 24x24 | Flannel shirt (rare) |
| `gear_shirt_epic` | 24x24 | Padded jacket (epic) |
| `gear_shirt_legendary` | 24x24 | Golden vest (legendary) |
| `gear_pants_common` | 24x24 | Work pants (common) |
| `gear_pants_rare` | 24x24 | Denim jeans (rare) |
| `gear_pants_epic` | 24x24 | Padded trousers (epic) |
| `gear_pants_legendary` | 24x24 | Golden trousers (legendary) |
| `gear_tool_common` | 24x24 | Stone axe (common) |
| `gear_tool_rare` | 24x24 | Iron axe (rare) |
| `gear_tool_epic` | 24x24 | Double-bit axe (epic) |
| `gear_tool_legendary` | 24x24 | Golden axe (legendary) |

## Characters: 30-frame strips of 32x32 cells (owner + modular workers, composed at runtime by src/render/characters.ts)

| Frame | Size | Use |
|---|---|---|
| `char_body` | 960x32 | Body strip: legs, boots, shirt (blue template), arms, bare head (skin template) |
| `char_hands` | 960x32 | Front hand strip (skin template), drawn over the tool so it grips the handle |
| `char_pants` | 960x32 | Worn gear trousers over the legs and hips (gray template) |
| `char_plaid` | 960x32 | Plaid checks on the shirt (owner flannel), shirt template |
| `char_hair_short` | 960x32 | Hair: short crop (wood ramp template) |
| `char_hair_shaggy` | 960x32 | Hair: shaggy mop with a fringe (wood ramp template) |
| `char_hair_ponytail` | 960x32 | Hair: ponytail with a red tie (wood ramp template) |
| `char_hair_curly` | 960x32 | Hair: big curls (wood ramp template) |
| `char_hair_beard` | 960x32 | Hair: short hair and a full beard (wood ramp template) |
| `char_hat_cap` | 960x32 | Hat: Cap with a front brim (gray template) |
| `char_hat_beanie` | 960x32 | Hat: Knit beanie with a pompom (gray template) |
| `char_hat_hardhat` | 960x32 | Hat: Hard hat (fixed yellow) |
| `char_hat_felt` | 960x32 | Hat: Owner's felt hat with a red band (fixed; gear hats swap its wood ramp) |
| `char_hat_helmet` | 960x32 | Hat: Gear helmet with a red crest (gray template) |
| `char_tool_axe` | 960x32 | Tool: Axe (lumberjack, owner) |
| `char_tool_hammer` | 960x32 | Tool: Hammer (generalist) |
| `char_tool_saw` | 960x32 | Tool: Crosscut saw (giant crew) |
| `char_tool_sapling` | 960x32 | Tool: Sapling in a root ball (planter) |
| `char_tool_sack` | 960x32 | Tool: Sack at the hip (hauler) |
| `char_tool_can` | 960x32 | Tool: Watering can (owner, watering) |
