# Architecture — G1475: Bonsai Monochord

## 1. High-Level Overview

**Bonsai Monochord** is a zero-framework ES6+ HTML5 Canvas 2D puzzle game built around move-driven resource management, calibrated string division, and 45° angled acoustic rebounds.

```text
index.html + css/style.css
        │
        ▼
   js/main.js ──► Game (js/game.js)  [Orchestrator, State Machine, Input, Rules]
                   ├── TerraceRenderer (js/renderer.js)  [HiDPI Canvas, Scenery, Particles]
                   ├── UIController    (js/ui.js)        [Overlays, HUD, Preferences]
                   ├── AudioEngine     (js/audio.js)     [Procedural Web Audio BGM & SFX]
                   ├── PlayerState     (js/player.js)    [Moves, Shears, Integrity, Storage]
                   ├── Levels          (js/levels.js)    [Declarative Stage Data]
                   ├── Monochord       (js/monochord.js) [Vibrating String & Pulse]
                   ├── Bridge          (js/bridge.js)    [Movable Koma Bridges]
                   ├── Obstacles       (js/obstacles.js) [BumperWall, BranchKnot, TargetBell]
                   └── Physics         (js/physics.js)   [Grid, Reflections, Ray Trace, GCD]
```

---

## 2. Module Responsibilities

| File | Responsibility |
|---|---|
| `js/main.js` | DOM bootstrap (`DOMContentLoaded`), instantiates `Game`, starts the `requestAnimationFrame` loop. |
| `js/game.js` | Central coordinator: state machine (`MENU`, `PLAYING`, `PAUSED`, `LEVEL_COMPLETE`, `GAME_OVER`), level loading, pointer/keyboard dispatch, resource deduction, win/lose resolution, and HUD synchronization. |
| `js/renderer.js` | Pure presentation layer (`TerraceRenderer`): HiDPI backing-store scaling (`dpr` capped at `2`), misty mountain/bonsai backdrops, grid guides, blossom petal drift, and particle bursts. |
| `js/physics.js` | Pure deterministic math: logical canvas/grid constants (`1200×680`, `20×11` cells of `48px`), `gridToWorld`/`worldToGrid`, `isPointNearGridCell`, `gcd`/`simplifyRatio`, `-0`-safe 45° `reflectDirection`, and cell-by-cell `traceHarmonicPath`. |
| `js/monochord.js` | `Monochord` lane model & rendering: cedar rail, calibrated fret notches, standing-wave sine oscillation, sightline preview, and travelling harmonic pulse interpolation. |
| `js/bridge.js` | `Bridge` entity: mouse drag-and-snap (`startDrag`/`updateDrag`/`endDrag`/`cancelDrag`) capped to affordable moves, plus frame-rate-independent exponential visual smoothing (`1 - Math.exp(-18 * dt)`). |
| `js/obstacles.js` | `BumperWall` (`/` and `\` reflectors, fixed or rotatable), `BranchKnot` (`bark` permanent obstacles & `sprout` move-driven overgrowing knots), and `TargetBell` (target ratio nodes). |
| `js/player.js` | `PlayerState` resource tracker (`movesLeft`, `shearsLeft`, `integrity`, `score`, `activeBridgeIndex`, `pruneMode`) and `localStorage` best-score/star persistence. |
| `js/levels.js` | Declarative definitions for **Level 1 (Morning Terrace)** and **Level 2 (Twin Lanterns)**, including theme palettes, monochord rails, initial bridge/bumper/knot placements, and target ratios. |
| `js/ui.js` | DOM overlay state (`menu`, `levels`, `instructions`, `settings`, `pause`, `complete`, `gameover`), declarative `AUDIO_SLIDERS` binding, HUD updates, toast notifications, and tutorial banner updates. |
| `js/audio.js` | Procedural Web Audio API synthesizer (`AudioEngine`) using shared `_playTone` and `_playSequence` primitives for pentatonic BGM, pitch-scaled koto plucks (`1/d₁`), bounces, pruning, knot impacts, and stingers. |

---

## 3. Core Game Loop & Data Flow

1. **Frame Loop (`Game.start`)**:
   - Computes clamped frame delta `dt = Math.min(0.05, (now - lastFrameTime) / 1000)`.
   - `Game.update(dt)` updates ambient petals/particles (`TerraceRenderer`), entity timers/interpolation (`Bridge`, `BumperWall`, `BranchKnot`, `TargetBell`, `Monochord`), and decrements `timeRemaining` only while `state === PLAYING`.
   - `Game.render()` calls `renderer.beginFrame()` (applying HiDPI `setTransform`), draws scenery, grid guides, monochords + live sightline traces, obstacles, bells, bridges, particles, and petals.
2. **Sightline & Pluck Resolution**:
   - `computeSightline(bridge)` computes `d₁ = |bridge.col - anchorCol|` and runs `traceHarmonicPath` to determine `d₂`, rebound points, and terminal outcome (`BELL`, `KNOT`, `OOB`, or `LOOP`).
   - On Pluck (`Space`/`Enter`/bell click), `Monochord.triggerPluck` animates a pulse along `trace.points` at `13.5 cells/sec`, firing `onBounce` sparks/audio at each bumper step and resolving `_resolvePluckImpact` upon arrival.
3. **Move-Driven Canopy Overgrowth**:
   - Committing `N` bridge moves or rotating an adjustable bamboo bumper (`1` move) advances `BranchKnot.onPlayerMove()` on all `sprout` knots, promoting them toward blocking `stage = 2` every `growEveryMoves` steps.

---

## 4. State Machine

```text
MENU ──(Play / Level Select)──► PLAYING ◄──(P / Esc / Resume)──► PAUSED
                                  │  ▲                              │
             (All Bells Matched)  │  └───(R / Replay)───────────────┤
                     ┌────────────┘                                 │
                     ▼                                              ▼
              LEVEL_COMPLETE                                    GAME_OVER
        (All targets harmonized)                  (Integrity=0 | Time=0 | Locked at 0 Moves)
```

---

## 5. Architecture & Code Audit Findings (Phase 01)

### Duplicates & Dead Code Removed
- **Audio oscillator boilerplate (`js/audio.js`)**: Consolidated repeated oscillator/gain setup across `playBridgeMove`, `playBounce`, `playPrune`, `playKnotHit`, `_playSoftPadNote`, `playBellHarmonize`, and `playGameOver` into `_playTone` and `_playSequence`.
- **Settings slider bindings (`js/ui.js`)**: Replaced 3 duplicate slider `input` listeners and 3 duplicate `_syncSettingsUI` assignments with a declarative `AUDIO_SLIDERS` array.
- **World hit-testing (`js/physics.js`, `js/obstacles.js`, `js/game.js`)**: Extracted `isPointNearGridCell` to replace duplicated `gridToWorld` + `Math.hypot` checks across `BumperWall`, `BranchKnot`, and `TargetBell`.
- **Duplicate path tracing (`js/game.js`)**: Unified `_canAnyUnalignedBellWinWithoutMoves()` with `computeSightline(bridge, { ignoreSprouts: true })` instead of duplicating `traceHarmonicPath` + `simplifyRatio`.
- **Unused HTML/CSS**: Removed unused `.menu-backdrop-decor` element in `index.html` and unused CSS custom properties (`--bg-deep`, `--bg-moss`, `--border-gold`, `--accent-cedar`) in `css/style.css`.

### Code Organization & Technical Weaknesses Addressed
- **Monolithic `game.js` separation**: Extracted 215+ lines of canvas scenery, bonsai tree drawing, grid guides, HiDPI scaling, petals, and particle rendering into `js/renderer.js` (`TerraceRenderer`).
- **Frame-rate-dependent bridge smoothing**: Replaced linear `dt * 18` interpolation in `Bridge.update(dt)` with exponential smoothing `1 - Math.exp(-18 * dt)`.
- **HiDPI canvas crispness**: Added `TerraceRenderer.syncResolution()` (scaling backing store by `min(devicePixelRatio, 2)`) while preserving `1200×680` logical coordinates and pointer math.
- **Mid-pulse & drag concurrency guards**: Blocked bumper rotation and knot pruning during active harmonic pulses, and cancelled active drags on pause/menu transitions.

---

## 6. Verification & Extensibility

- **Automated Verification**: `npm test` (`node tests/verify.mjs`) validates reflection vectors, ratio simplification, Level 1 & Level 2 solvability, sprout growth/pruning, and `PlayerState` resource accounting.
- **Adding New Levels**: Append a configuration object to `LEVELS` in `js/levels.js` specifying `monochords`, `bridges`, `bells`, `bumpers`, and `knots`; `UIController.renderLevelCards()` and `Game` automatically discover and render new stages.
