// Finds the Aseprite executable and runs it in batch mode. Set ASEPRITE=/path/to/aseprite to override.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const candidates = [
  process.env.ASEPRITE,
  'C:/Program Files (x86)/Steam/steamapps/common/Aseprite/Aseprite.exe',
  'C:/Program Files/Aseprite/Aseprite.exe',
  '/Applications/Aseprite.app/Contents/MacOS/aseprite',
  `${process.env.HOME}/.steam/steam/steamapps/common/Aseprite/aseprite`,
].filter(Boolean);
export const aseprite = candidates.find((p) => existsSync(p)) ?? 'aseprite';

/** Run Aseprite with -b; returns stdout (also echoed). */
export function runAseprite(args) {
  const out = execFileSync(aseprite, ['-b', ...args], { encoding: 'utf8' });
  if (out.trim()) process.stdout.write(out);
  return out;
}
