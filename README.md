# ⚔ Battle Chess Arena — AAA 3D Edition

A 3D chess game built with **Three.js**, **`chess.js`**, **Vite**, local **Blender 5.3** procedural 3D assets, custom GLSL shaders, post-processing bloom/color grading, and a live procedural **orchestral & modal-metallic WebAudio** engine. Zero external audio files and zero paid MCP credits.

**Live Demo:** [https://bmkoscak.github.io/battle-chess-arena/](https://bmkoscak.github.io/battle-chess-arena/)

## Features
- **Board → Grand Clockwork Arena Transformation**: Every move sinks the candlelit study parlor (mahogany table, glowing Roman-numeral chess clock, pillar candles, bookshelves) and raises a colossal clockwork cathedral arena with spinning brass gears, looming chess statues, volumetric sunbeam god-rays, and animated candelabras.
- **Hero vs. Magma-Boss Warriors**:
  - **White**: golden-oak wood-grain armor, emerald flowing scarves, carved dome Pawn helms, and round checkered chessboard buckler shields.
  - **Black**: molten Voronoi magma-cracked obsidian armor with glowing fissures, ember scarves, flaming castle-turret brazier pauldrons (`Rook` & `King`), starburst blade crowns (`Queen` & `King`), and a sculpted ash-white beard on *The Castled King*.
- **Telegraphed Class Finishers & Bullet-Time Slow-Mo**: Lava-cracked floor decals, laser attack corridors, expanding AoE rings, horizontal speed streaks, royal lightning pillars, scorched crater decals, chromatic aberration impact bursts, floating RPG damage callouts (`-44`, `PARRY!`, `CRIT -88!`, `SHATTERED!`), and `0.16×` slow-motion impact dilation.
- **Procedural Orchestral & Foley Audio Engine** (`src/audio.js`):
  - Two real-time stereo convolution reverbs (1.4s **Parlor Chamber** & 3.6s **Grand Cathedral Hall**) + feedback delay send.
  - Adaptive crossfading soundtrack: **D-Minor Baroque Parlor Score** (cello drone, harpsichord arpeggios, mechanical clock ticks, hearth crackles) ↔ **Battle Cathedral Score** (Taiko war drums, D-Phrygian brass ostinato, vowel-formant choir pad).
  - Modal metallic steel sword synthesis (6 inharmonic bell partials), seismic impacts, galloping lance charge, marble shatter cascade, and wood-on-marble piece foley.
- **Full Chess Rules & UI**: Castling, en passant, pawn promotion modal, Web Worker alpha-beta AI (`Easy` / `Normal` / `Hard`), Local 2-Player mode, live vertical evaluation bar, material advantage badges, graphics quality selector (`Ultra` / `High` / `Performance`), and `Skip` (`Space` / `Esc`), `Undo`, `Flip View`, `Sound`, and `Music` controls.

## Controls
- **Click** a piece (or its tile), then click a highlighted destination square to move.
- **Drag** to orbit, **scroll** to zoom.
- **Space / Esc** skips the active arena battle.

## Local Development
```bash
npm install
npm run dev
```

To build for production:
```bash
npm run build
npm run preview
```

## Regenerating 3D Assets in Blender
```powershell
& "C:\Program Files (x86)\Steam\steamapps\common\Blender\blender.exe" -b --factory-startup -P blender\make_assets.py -- "$PWD\public\assets"
& "C:\Program Files (x86)\Steam\steamapps\common\Blender\blender.exe" -b --factory-startup -P blender\make_warriors.py -- "$PWD\public\assets"
```
