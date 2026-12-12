// Regenerates game art with Aseprite's CLI:
//   npm run art         -> rebuild art/worker_anim.aseprite from the PixelLab sheet, then export
//   npm run art:export  -> only export the .aseprite (after hand edits) to public/assets/
// Set ASEPRITE=/path/to/aseprite if it isn't found automatically (see scripts/aseprite.mjs).
// UI kit: see scripts/build-ui.mjs.
import { runAseprite as run } from './aseprite.mjs';

if (!process.argv.includes('--export-only')) {
  run([
    '--script-param', 'src=art/source/workers_pixellab.png',
    '--script-param', 'out=art/worker_anim.aseprite',
    '--script', 'art/scripts/make_worker_anims.lua',
  ]);
}
run([
  'art/worker_anim.aseprite',
  '--sheet', 'public/assets/worker_anim.png',
  '--data', 'public/assets/worker_anim.json',
  '--format', 'json-array',
  '--list-tags',
  '--sheet-pack',
  '--merge-duplicates',
  '--shape-padding', '1',
  '--filename-format', '{frame}',
]);
console.log('Exported public/assets/worker_anim.png + .json');
