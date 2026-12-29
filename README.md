<div align="center">

![Battle Chess Arena — 3D WebGL Chess with Clockwork Cathedral Duels and Procedural Orchestral Audio](docs/banner.svg)

# Battle Chess Arena

**Playable 3D chess in the browser where every move transforms a candlelit parlor into a clockwork cathedral arena.**

[![Play Live](https://img.shields.io/badge/▶_PLAY_LIVE-thebenn.me%2Fbattle--chess--arena-e4b350?style=for-the-badge&labelColor=130f1e)](https://thebenn.me/battle-chess-arena/)
[![Deploy to GitHub Pages](https://github.com/BMKoscak/battle-chess-arena/actions/workflows/deploy.yml/badge.svg)](https://github.com/BMKoscak/battle-chess-arena/actions/workflows/deploy.yml)
[![Three.js](https://img.shields.io/badge/Three.js-0.188-049ef4?logo=threedotjs&logoColor=white)](https://threejs.org/)
[![chess.js](https://img.shields.io/badge/chess.js-1.4-2e7d32)](https://github.com/jhlywa/chess.js)
[![Vite](https://img.shields.io/badge/Vite-8-646cff?logo=vite&logoColor=white)](https://vite.dev/)
[![Blender](https://img.shields.io/badge/Blender-5.3_Procedural_GLB-f5792a?logo=blender&logoColor=white)](https://www.blender.org/)
[![WebAudio](https://img.shields.io/badge/Audio-Procedural_WebAudio-9c27b0)](src/audio.js)
[![License: ISC](https://img.shields.io/badge/License-ISC-blue.svg)](package.json)

[Play Demo](https://thebenn.me/battle-chess-arena/) · [Features](#features) · [Warrior Roster](#warrior--boss-roster) · [Audio Engine](#procedural-orchestral--foley-audio) · [Local Development](#local-development) · [Blender Pipeline](#blender-asset-pipeline)

</div>

---

**Battle Chess Arena** is an open-source **3D Battle Chess** game built with **Three.js**, **`chess.js`**, **Vite**, and **Blender 5.3** procedural GLB assets. Play against a Web Worker alpha-beta chess AI or in local 2-player mode while every capture and move unfolds as a choreographed duel between articulated warriors—backed by a zero-asset **WebAudio orchestral soundtrack and modal-metallic combat foley engine**.

## Features

- **Parlor ↔ Clockwork Cathedral Transformation**:
  - Rests on a candlelit mahogany study table with pillar candles, leather-bound bookshelves, a live dual-dial Roman-numeral chess clock (ticking the active side), and veined **Carrara & Verde marble** board tiles.
  - On each move (*Every move*, *Captures only*, or *Off*), the parlor sinks and a colossal clockwork cathedral arena rises: 16 fluted marble columns, balustrade rim, crenellated castle walls, arched stained windows, crimson heraldic banners, volumetric sunbeam god-rays, looming giant chess statues, and **3 spinning toothed brass gears** behind two animated Roman-numeral wall clocks.
- **Full Chess Rules & Web Worker AI**:
  - Legal move validation powered by `chess.js` (`castling`, `en passant`, pawn `promotion` modal, check, checkmate, stalemate, draw).
  - Off-thread alpha-beta chess AI with quiescence search across **Easy**, **Normal**, and **Hard** difficulties.
  - Real-time vertical **evaluation bar**, material advantage badges (`+3`, etc.), algebraic move history, fallen piece trays, undo, flip view, and 3D piece-first raycast clicking.
- **Cinematic Post-Processing & Shaders**:
  - Selective `UnrealBloomPass` + `RoomEnvironment` studio reflections + custom `CinematicGradeShader` pass (radial chromatic aberration bursts, exposure impact flash, dynamic vignette, split-tone warmth, film grain).
  - Custom GLSL animated fire shader on parlor candles and arena candelabras.
  - **Bullet-time slow-mo** (`0.16×` time dilation for `0.26s` on finishers), dynamic colored fighter ground-glow lights, lava-cracked floor decals, laser attack corridors, scorched crater decals, horizontal speed streaks, royal lightning pillars, and floating RPG damage callouts (`-42`, `PARRY!`, `CRIT -88!`, `SHATTERED!`).

## Warrior & Boss Roster

Each side uses distinct PBR materials generated procedurally in `src/textures.js`: **White** wears golden-oak wood-grain armor with burnished gold trim and flowing emerald scarves, while **Black** wears molten Voronoi magma-cracked obsidian armor with glowing orange fissures and ember scarves.

| Piece | Arena Title | Scale | Signature Gear | Telegraphed Finisher |
| :--- | :--- | :---: | :--- | :--- |
| **Pawn** | Iron Pawn | `0.90×` | Domed T-visor helm, shortsword, emerald-ivory checkered buckler | Shield-bash shockwave & blade strike |
| **Knight** | Cavalier Knight | `1.10×` | Horse-crest greathelm, fluted jousting lance, checkered buckler | Blazing lance charge down a laser corridor with speed streaks |
| **Bishop** | Arcane Bishop | `1.06×` | Slotted mitre helm, crescent crystal staff, floating rune halo | Twin diagonal laser lanes & levitating arcane energy beam |
| **Rook** | Siege Rook | `1.30×` | Crenellated turret helm, flaming brazier pauldrons, heavy warhammer, tower shield | Leaping meteor slam, 5-tile lava cross & scorched crater |
| **Queen** | Sovereign Queen | `1.24×` | 9-point diadem helm, starburst blade crown, halo, winged greatsword | Blink-dash with speed streaks & dual crescent energy wave |
| **King** | The Castled King | `1.42×` | Bearded imperial warhelm, brazier pauldrons, starburst crown, runic claymore, tower shield | Vertical royal lightning pillar, overhead cleave & crater |

Non-capture moves trigger a **Territory Claim** skirmish where the moving piece (or King + Rook together when castling) shatters a glowing rune obelisk labeled with the destination square.

## Procedural Orchestral & Foley Audio

All music, ambience, and sound effects are synthesized live in [src/audio.js](src/audio.js) using the WebAudio API—no external MP3/WAV files required.

- **Master Bus**: `DynamicsCompressorNode` + subtle `WaveShaperNode` warmth saturator.
- **Two Real-Time Convolution Reverbs (`ConvolverNode`)**:
  - **Parlor Chamber IR** (`1.4 s` warm wood-room decay with early reflections) for chess clicks, clock ticking, and parlor chamber music.
  - **Grand Cathedral Hall IR** (`3.6 s` damped hall decay) plus a feedback delay send for battle brass, clashes, spells, and shattering marble.
- **Adaptive Crossfading Soundtrack**:
  - **Parlor Mode**: D-Minor Baroque score (bowed cello drone, harpsichord arpeggios cycling `Dm → Bb → Gm → A7`), antique mechanical chess clock escapement tick-tock, and subtle hearth ember crackles.
  - **Battle Mode**: Smoothly crossfades to Taiko/timpani war drums, urgent D-Phrygian low brass ostinato, and a vowel-formant cathedral choir pad.
- **Modal Metallic & Foley SFX**:
  - **Sword Clash**: 6 inharmonic bell partials (`1.0, 2.76, 5.4, 8.93, 11.2, 14.5`) layered with spark noise.
  - **Piece Movement**: Weighted boxwood pickup click and marble *thock* on landing.
  - **Combat Events**: Sub-bass transformation *BRAAM*, galloping lance charge, crystalline arcane beam, 16-shard marble shatter cascade, check heartbeat sting, and D-Major organ victory fanfare.

## Architecture

```mermaid
flowchart LR
  Input["Click / Orbit / Keys"] --> Main["src/main.js<br/>Game Loop & Raycasting"]
  Main --> Chess["chess.js + src/ai.worker.js<br/>Rules & Alpha-Beta AI"]
  Assets["Blender 5.3 GLBs<br/>pieces, board, parlor, arena, warriors"] --> Loader["src/assets.js + src/textures.js<br/>GLTF Loader & Procedural PBR"]
  Loader --> Main
  Main --> Director["src/arenaBattle.js<br/>Arena Transform & Slow-Mo Combat"]
  Director --> VFX["src/vfx.js<br/>Decals, Beams, Streaks & Shards"]
  Director --> Audio["src/audio.js<br/>Convolution Reverb, Score & Foley"]
  Main --> PostFX["src/postfx.js<br/>Bloom, Grade Shader, God-Rays & Clocks"]
```

## Controls & Graphics Tiers

### Chess Board Mode
| Control | Action |
| :--- | :--- |
| **Click** piece / tile | Select a piece and move to a highlighted legal square |
| **Drag** | Orbit camera around the board |
| **Scroll** | Zoom in / out |
| **Flip View** | Snap camera between White and Black sides |
| **Sound** / **Music** | Toggle master audio or adaptive orchestral soundtrack independently |

### Playable Arena Combat Mode
| Control | Action |
| :--- | :--- |
| **`WASD`** / **Arrow Keys** | Move 360° inside the Clockwork Cathedral arena |
| **Mouse Cursor** | Aim strikes, arcane bolts, and special attacks |
| **`Left-Click`** / **`J`** | 3-hit light melee combo (or aimed arcane bolt for Bishop) |
| **`Right-Click`** / **`K`** | Class signature Heavy Special (*Shield Slam*, *Lance Charge*, *Prism Beam*, *Meteor Quake*, *Starburst Cleave*, *Royal Lightning*) |
| **`Space`** | Dodge Roll / Dash with invulnerability i-frames (*Perfect Dodge* resets 50% of Special cooldown) |
| **`Shift`** / **`E`** | Hold to Guard (`70%` damage reduction); tap right before impact for **Perfect Parry** (staggers boss for `2× CRIT`) |
| **`Esc`** | Auto-resolve the current battle (in Cinematic Auto-Duel mode, **`Space`** also skips) |

Win your attack duel to complete the chess move; lose it and the attack is repelled! When the Black AI tries to capture your piece, you step in to **defend it**—win and Black is forced to retreat with a legal non-capture move.

| Graphics Preset | Rendering Behavior |
| :--- | :--- |
| **Ultra** | Up to `2×` pixel ratio, selective `UnrealBloomPass` + `CinematicGradeShader` |
| **High** | Up to `1.5×` pixel ratio, lighter selective bloom + cinematic grade |
| **Performance** | `1×` pixel ratio, post-processing composer bypassed for maximum FPS |

## Local Development

```bash
git clone https://github.com/BMKoscak/battle-chess-arena.git
cd battle-chess-arena
npm install
npm run dev
```

Build and preview the production bundle:

```bash
npm run build
npm run preview
```

## Blender Asset Pipeline

All 5 `.glb` asset packs in `public/assets/` are generated procedurally using local **Blender 5.3** in headless mode (with full triplanar/planar UVs):

```powershell
& "C:\Program Files (x86)\Steam\steamapps\common\Blender\blender.exe" -b --factory-startup -P blender\make_assets.py -- "$PWD\public\assets"
& "C:\Program Files (x86)\Steam\steamapps\common\Blender\blender.exe" -b --factory-startup -P blender\make_warriors.py -- "$PWD\public\assets"
```

## Project Structure

```text
battle-chess-arena/
├── .github/workflows/deploy.yml   # GitHub Pages CI/CD build & deploy
├── blender/
│   ├── make_assets.py             # Generates pieces.glb, board.glb, parlor.glb, arena.glb
│   └── make_warriors.py           # Generates warriors.glb (rigs, helms, weapons, shields, props)
├── docs/
│   └── banner.svg                 # Repository hero banner
├── public/assets/                 # Exported GLB 3D models with UVs
├── src/
│   ├── ai.worker.js               # Off-thread alpha-beta chess AI + quiescence search
│   ├── arenaBattle.js             # Parlor <-> arena transform, slow-mo & class finishers
│   ├── assets.js                  # GLB loader, PBR materials & articulated warrior rig factory
│   ├── audio.js                   # Procedural orchestral score, convolution reverb & foley
│   ├── main.js                    # Three.js scene, post-FX pipeline, board logic & UI wiring
│   ├── postfx.js                  # CinematicGradeShader, god-rays, fire shader & clock hands
│   ├── style.css                  # Gilded dark-fantasy HUD, eval bar & combat callouts
│   ├── textures.js                # Cached procedural marble, wood, magma, clock & decal maps
│   └── vfx.js                     # Vortices, lava decals, laser lanes, streaks & shatter shards
├── index.html                     # Entry HTML with SEO, Open Graph & JSON-LD VideoGame schema
├── package.json
└── vite.config.js                 # Relative base './' for GitHub Pages compatibility
```

## License

Licensed under the [ISC License](package.json).
