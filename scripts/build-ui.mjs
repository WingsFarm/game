// UI kit pipeline (Aseprite CLI + Lua, scripts in tools/aseprite/):
//   npm run art:ui           generate missing art/ui/*.aseprite, pack the atlas, check palette, contact sheet, ART_UI.md
//   npm run art:ui -- --force   regenerate every .aseprite from the Lua recipes (overwrites hand edits!)
//   npm run art:ui:export    skip generation: only pack + check + document (after hand edits in Aseprite)
//   node scripts/build-ui.mjs --only map   one kit only (generate + pack + check + contact sheet), no ART_UI.md / font
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { runAseprite } from './aseprite.mjs';

const exportOnly = process.argv.includes('--export-only');

/** One kit = Lua asset list -> art/<kit>/*.aseprite -> packed atlas public/assets/<kit>/<kit>.png + .json. */
function buildKit(kit) {
  const src = `art/${kit}`;
  const out = `public/assets/${kit}`;
  mkdirSync(src, { recursive: true });
  mkdirSync(out, { recursive: true });
  if (!exportOnly) {
    runAseprite(['--script-param', `kit=${kit}`, ...(process.argv.includes('--force') ? ['--script-param', 'force=1'] : []), '--script', 'tools/aseprite/build_ui.lua']);
  }
  const manifest = JSON.parse(readFileSync(`${src}/manifest.json`, 'utf8'));
  // Untrimmed (Phaser's NineSlice can't use trimmed frames); --list-slices keeps each file's 9-slice,
  // which the game reads from the JSON at load time.
  runAseprite([
    ...manifest.map((a) => `${src}/${a.name}.aseprite`),
    '--sheet', `${out}/${kit}.png`,
    '--data', `${out}/${kit}.json`,
    '--format', 'json-hash',
    '--sheet-pack',
    '--shape-padding', '2',
    '--border-padding', '1',
    '--list-slices',
    '--filename-format', '{title}',
  ]);
  const check = runAseprite(['--script-param', `src=${out}/${kit}.png`, '--script', 'tools/aseprite/check_palette.lua']);
  if (!check.includes('PALETTE OK')) {
    console.error(`Off-palette colors in the ${kit} atlas: fix the .aseprite files listed above (use assets/palette.gpl).`);
    process.exit(1);
  }
  runAseprite(['--script-param', `manifest=${src}/manifest.json`, '--script-param', `dir=${src}`, '--script-param', `out=${src}/contact_sheet.png`, '--script', 'tools/aseprite/contact_sheet.lua']);
  return { manifest, atlas: JSON.parse(readFileSync(`${out}/${kit}.json`, 'utf8')) };
}

const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;
if (only) {
  buildKit(only);
  console.log(`Kit ${only} built (ART_UI.md not rewritten: run without --only for that).`);
  process.exit(0);
}

const SRC = 'art/ui';
const OUT = 'public/assets/ui';
const ui = buildKit('ui');
const props = buildKit('props');
const map = buildKit('map');
const house = buildKit('house');
const giant = buildKit('giant');
const chars = buildKit('chars');
const manifest = [...ui.manifest, ...props.manifest, ...map.manifest, ...house.manifest, ...giant.manifest, ...chars.manifest];
// Pixel font: always rebuilt from tools/aseprite/font_glyphs.lua (the glyph text is the source).
runAseprite(['--script-param', `out=${OUT}`, '--script', 'tools/aseprite/build_font.lua']);

// ART_UI.md: generated from the exported atlas (sizes, slices) + manifest (descriptions), so it matches hand edits.
const kits = [ui, props, map, house, giant, chars];
const atlas = { frames: Object.assign({}, ...kits.map((k) => k.atlas.frames)), meta: { slices: kits.flatMap((k) => k.atlas.meta.slices ?? []) } };
const slices = Object.fromEntries((atlas.meta.slices ?? []).map((s) => {
  const { bounds: b, center: c } = s.keys[0];
  return [s.name, c ? `${c.x} / ${b.w - c.x - c.w} / ${c.y} / ${b.h - c.y - c.h}` : ''];
}));
const GROUPS = {
  panel: 'Panels (9-slice)', button: 'Buttons (9-slice)', bar: 'Progress bars (9-slice)', bubble: 'Map status bubble', icon: 'Icons 16x16', nav: 'Bottom nav icons 16x16', item: 'Item icons (recipe lists)',
  shell: 'Props: building shell (shown at 2x)', machine: 'Props: machines (shown at 2x)', sky: 'Props: sky (shown at 2x)', forest: 'Props: forest (shown at 2x)', village: 'Props: village / City screen (shown at 2x)', npc: 'Props: villagers and their bubbles (shown at 2x)',
  map_bld: 'Map: buildings and decor (shown at 4/3)', map_land: 'Map: land tiles and decor (shown at 4/3)', map_sky: 'Map: sky (shown at 4/3)',
  map_wx: 'Map: weather (shown at 4/3)', map_snow: 'Map: snow caps (shown at 4/3)',
  giant: 'Giant Trees 160x280 (2x on their screen, 2/3 on the Base street)',
  house: 'House interior (shown at 2x)', gift: 'Gift boxes 24x24', gear: 'Worker gear icons 24x24', hat: 'Hats worn on the worker sprite (its pixel size)',
  char: 'Characters: 30-frame strips of 32x32 cells (owner + modular workers, composed at runtime by src/render/characters.ts)',
};
let md = `# UI kit

Pixel-art UI for the lumber idle game, drawn in the lumberjack sprite's style: 1px dark-plum outline,
flat 2-3 tone shading, no anti-aliasing. **Every pixel uses \`assets/palette.gpl\`** (checked on export).

- Sources: \`art/ui/<name>.aseprite\` (indexed, palette embedded, 9-slice set as an Aseprite slice; edit freely).
- Atlas: \`public/assets/ui/ui.png\` + \`ui.json\` (Aseprite sheet export, frame name = file name).
- Recipes: \`tools/aseprite/\` (\`palette.lua\`, \`lib.lua\` canvas + font, \`widgets.lua\` panels/buttons/bars/bubbles,
  \`ui_assets.lua\` the asset list and ASCII icon art, \`build_ui.lua\`, \`contact_sheet.lua\`, \`check_palette.lua\`).
- Review: \`art/ui/contact_sheet.png\` (all assets, 4x; 9-slice assets also shown stretched).

| Command | Does |
|---|---|
| \`npm run art:ui\` | Generate missing .aseprite files, export atlas, check palette, contact sheet, this file |
| \`npm run art:ui -- --force\` | Regenerate every .aseprite from the Lua recipes (overwrites hand edits) |
| \`npm run art:ui:export\` | After editing in Aseprite: export + check + contact sheet + this file |

To add an asset: add one \`add(...)\`/\`icon(...)\` line in \`tools/aseprite/ui_assets.lua\` and run \`npm run art:ui\`.
To change 9-slice margins: edit the slice in Aseprite (Slice tool, 9-slices) and run \`npm run art:ui:export\`;
the game reads margins from the atlas JSON, nothing to change in code.

## Pixel font "Timber"

\`public/assets/ui/font.png\` + \`font.fnt\` (BMFont XML), built from \`tools/aseprite/font_glyphs.lua\`: each glyph is
ASCII art (\`#\` = pixel), so editing or adding a character is a text edit + \`npm run art:ui\`. Proportional, 7px caps,
5px x-height, 2px descenders, 12px line; digits all 4px wide so counters don't jitter. Glyphs are white: the game
tints them and adds a 1px ink shadow under light text. Specimen: \`art/ui/font_specimen.png\`.
In code all text goes through \`createText\` (\`src/render/text.ts\`).

## Scene props

A second kit with the same pipeline: \`tools/aseprite/props_assets.lua\` -> \`art/props/*.aseprite\` ->
\`public/assets/props/props.png\` + \`.json\`, review sheet \`art/props/contact_sheet.png\`. Drawn at the workers' pixel
size and shown at 2x (\`INSIDE_SCALE\`). Which building/station uses which prop: \`BUILDING_ART\` / \`STATION_ART\` in
\`src/render/visuals.ts\`; a building without an entry keeps the plain shapes.

In game: \`src/render/ui/skin.ts\` (panels, buttons, icons, bars). \`USE_PLACEHOLDERS\` in \`src/config/art.ts\`
switches back to plain shapes.

## Palette

${readFileSync('assets/palette.gpl', 'utf8').split('\n').filter((l) => /^\s*\d/.test(l)).map((l) => {
  const [r, g, b, ...rest] = l.trim().split(/\s+/);
  const hex = [r, g, b].map((v) => Number(v).toString(16).padStart(2, '0')).join('');
  return `\`#${hex}\` ${rest.join(' ')}`;
}).join(' · ')}

Sprite colors are sampled from the lumberjack sheet; ui colors extend it (warm woods, greens, paper, UI dark, red accent).
`;
for (const [group, title] of Object.entries(GROUPS)) {
  const rows = manifest.filter((a) => a.group === group);
  if (!rows.length) continue;
  const sliced = rows.some((a) => slices[a.name]);
  md += `\n## ${title}\n\n| Frame | Size | ${sliced ? '9-slice L / R / T / B | ' : ''}Use |\n|---|---|${sliced ? '---|' : ''}---|\n`;
  for (const a of rows) {
    const f = atlas.frames[a.name].sourceSize;
    md += `| \`${a.name}\` | ${f.w}x${f.h} | ${sliced ? `${slices[a.name] || '-'} | ` : ''}${a.desc} |\n`;
  }
}
writeFileSync('ART_UI.md', md);
console.log(`Atlases ui + props + map: ${Object.keys(atlas.frames).length} frames, ${Object.keys(slices).length} 9-slices. Wrote ART_UI.md`);
