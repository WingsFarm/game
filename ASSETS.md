# Assets and licenses

## Sound and music

All audio is **original and generated in code** — no sample packs or third-party recordings are used.
Sounds and music are chiptune notes rendered at startup by a tiny synth (pulse, triangle, saw, sine
and noise voices with envelopes, slides, vibrato and arpeggios):

| File | What |
|---|---|
| `src/platform/audio/synth.ts` | The synth: notes -> sample buffer (22.05 kHz mono) |
| `src/platform/audio/sfx.ts` | Every sound effect as a note list, with its instance cap, min gap, pitch jitter and level |
| `src/platform/audio/music.ts` | Music loops: `base` (calm 4/4, C major, 80 BPM: Base, Forest, buildings) and `village` (3/4 waltz, G major, 108 BPM: Village) |
| `src/platform/audio/AudioService.ts` | Playback: Web Audio graph, Music / SFX volume + mute, caps, crossfades, visibility pause |
| `src/render/SoundDirector.ts` | Which sound plays for state changes (purchases, hires, deliveries, coins, truck) and which music for the open screen |

License: part of this game's source; created for it, so no attribution or third-party license applies.
To change a sound, edit its notes in `sfx.ts` (times in seconds, frequencies via `hz('C5')`).

Sound effects: chop, crit, fall (tree), collect (logs), coin, purchase, hire, horn (truck), delivered (order),
chirp + catch (birds), frenzy (bush taps; pitch rises with the combo via `playSfx('frenzy', { combo })`),
giantFall, mission, diamond, click, back, grow.

## Art

Pixel art is drawn by Lua recipes in `tools/aseprite/` (see `ART_UI.md`); the original worker sheet
`art/source/workers_pixellab.png` was generated with PixelLab.
