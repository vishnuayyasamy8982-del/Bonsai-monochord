# PHASE PROGRESS — G1475: Bonsai Monochord

- [x] **PHASE 1: Project Initialization** — Created `bonsai-monochord/` directory tree (`assets/`, `css/`, `js/`), `.gitignore`, `package.json`, and SVG crest.
- [x] **PHASE 2: Game Architecture** — Implemented modular ES6+ engine (`main.js`, `game.js`, `physics.js`, `player.js`, `ui.js`) with `requestAnimationFrame` loop and clean state machine.
- [x] **PHASE 3: Main Menu** — Built Main Menu with title, Play Terrace, Level Selection, Instructions & Ratios, and Settings overlays.
- [x] **PHASE 4: Game Environment** — Rendered layered misty mountains, bonsai trees, mossy stone terrace deck, split-lane divider, and floating blossom petals.
- [x] **PHASE 5: Monochord System** — Implemented calibrated cedar rails, fret notches, tuning pegs, standing-wave vibration, and travelling harmonic pulse animation (`monochord.js`).
- [x] **PHASE 6: Movable Bridges** — Implemented wooden *koma* bridges supporting smooth mouse drag-and-snap and keyboard step movement (`bridge.js`).
- [x] **PHASE 7: Physics System** — Built grid/world coordinate transforms, ray-stepping wave propagation, collision detection, and `-0`-safe direction handling (`physics.js`).
- [x] **PHASE 8: Angled Bumper Walls** — Added fixed 45° stone bumpers and rotatable bamboo bumpers (`/` and `\`) with ripple feedback (`obstacles.js`).
- [x] **PHASE 9: String Division Mechanics** — Implemented exact GCD-simplified `d₁ : d₂` ratio division and target bell matching.
- [x] **PHASE 10: Branch Knot Obstacles** — Implemented unprunable Ancient Bark Knots and move-driven Overgrowing Sprout Knots.
- [x] **PHASE 11: Resource Management** — Connected bridge moves, bumper rotations, Prune Shears, String Integrity, and score bonuses (`player.js`).
- [x] **PHASE 12: Level 1** — Built guided beginner stage "Morning Terrace" (`1:2` target, 3-step live guide).
- [x] **PHASE 13: Level 2** — Built complex dual-target stage "Twin Lanterns" (`2:3` & `3:4`, split lanes, rotatable bamboo bumper, overgrowing sprouts, `75s` timer).
- [x] **PHASE 14: HUD System** — Implemented live HUD for level, target/current ratio, harmony progress bar, score, timer, moves, shears, and integrity.
- [x] **PHASE 15: Sound Effects** — Added Web Audio API pentatonic BGM and pitch-accurate koto pluck, slide, bounce, prune, knot hit, and bell chime SFX (`audio.js`).
- [x] **PHASE 16: Game States** — Implemented Menu, Playing, Paused, Level Complete, Game Over, and Instant Restart (`R`).
- [x] **PHASE 17: Animations and Visual Effects** — Added standing string waves, bumper shockwaves, blossom petals, and particle bursts.
- [x] **PHASE 18: UI/UX Improvements** — Polished responsive layouts, accessible dialog roles, button feedback, toast notifications, and compact-card spacing.
- [x] **PHASE 19: Testing and Bug Fixing** — Fixed `-0` reflection bug, ran `tests/verify.mjs` (all passing), and completed full live browser QA across Level 1, Level 2, menus, pause, and restart with zero console errors.
- [x] **PHASE 20: Final Delivery and GitHub** — Completed `README.md`, verified all files and tests, initialized Git, committed completed work, and checked remote configuration.

---

## Complete Gameplay Audit Log

- **Audit Fixes Applied**:
  1. Blocked bamboo bumper rotation and knot pruning mid-pulse so visuals and wave physics stay synchronized.
  2. Added `_cancelActiveDrag()` on Pause, Restart, and Quit to Menu, and guarded keyboard movement while dragging.
  3. Updated out-of-moves check to account for remaining `shearsLeft` when pruning a blocking sprout unblocks an aligned target bell.
  4. Added `Escape` key handling to close Settings, Instructions, and Level Selection modals cleanly, and `R` shortcut on Level Complete.
  5. Added `✓` indicator to harmonized target ratios in the HUD and aligned Time Bonus flooring (`Math.floor`) with the displayed HUD timer.
- **Verification**:
  - `node tests/verify.mjs`: All physics, ratio, Level 1, Level 2, overgrowth/pruning, and `PlayerState` resource tests passing after final edits.
  - Live browser audit (`http://127.0.0.1:4175`): Verified Main Menu, `Escape` modal close, Level 1 knot collision -> String Integrity `3→2→1→0` -> Game Over -> Instant Restart (`R`), Prune Shears (`E`), mouse drag bridge movement, Level 1 completion, Level 2 Pause/Resume timer freeze, West & East lane harmonization with `Tab` & `F`, Level 2 completion, and `0` console errors. *(Time Bonus `Math.floor` consistency fix applied after the browser run, followed by `verify.mjs`.)*

---

## Phase 01: Project Architecture and Code Audit

- [x] Inspected complete codebase (`index.html`, `css/style.css`, all `js/*.js` modules, `tests/verify.mjs`).
- [x] Eliminated duplicate code across `audio.js` (`_playTone`/`_playSequence`), `ui.js` (`AUDIO_SLIDERS`), `obstacles.js` (`isPointNearGridCell`), `game.js` (`computeSightline` + `_spawnGridParticles`), and unused HTML/CSS tokens.
- [x] Extracted `TerraceRenderer` into `js/renderer.js` with HiDPI `devicePixelRatio` backing-store scaling (`syncResolution`) while preserving all visuals and `1200×680` logical coordinates.
- [x] Upgraded `Bridge.update(dt)` to frame-rate-independent exponential smoothing (`1 - Math.exp(-18 * dt)`).
- [x] **Phase 01: Project Architecture and Code Audit** — Eliminated duplicate audio/UI/physics code, separated `TerraceRenderer` (`js/renderer.js`), and documented architecture in `ARCHITECTURE.md`.

---

## Phase 02: Game Engine Improvements

- [x] Fixed-timestep simulation accumulator (`1/60s` sub-stepping, clamped frame delta, spiral-of-death guard) paired with smooth frame-delta visual interpolation (`start`/`stop`/`_scheduleNextFrame`).
- [x] Frame-rate-independent exponential smoothing across 60Hz/120Hz/144Hz refresh rates verified in `tests/verify.mjs`.
- [x] Offscreen static terrace & grid backdrop caching (`TerraceRenderer._backdropCanvas`) + O(1) swap-remove pre-allocated particle pool (`MAX_PARTICLES = 180`).
- [x] Eliminated per-frame allocations during gameplay: cached sightline traces (`_sightlineCache`), reused `Monochord._pulseObj` with integer `nextBounceIdx` (zero `Set`), precomputed rail/fret geometry, pre-bound `_monochordCallbacks`, and reused `_hudSnapshot`.
- [x] Formalized state machine with `VALID_TRANSITIONS` and `_transitionState(nextState)`.
- [x] **Phase 02: Game Engine Improvements** — Fixed-timestep simulation accumulator (`1/60s`), exponential smoothing across refresh rates, offscreen backdrop caching, pre-allocated particle pool, sightline caching, formal state transitions, and `visibilitychange` tab handling.

---

## Phase 03: Main Menu UI Enhancement

- [x] Redesigned title screen (`#screen-menu`) with bonsai crest, vibrating string divider, quick 3-step How-to-Play strip, and live Game Information progress bar (`G1475`, genre, completed terraces & stars).
- [x] Upgraded Play button (`#btn-play`) into a lacquered jade-gold hero CTA with dynamic level recommendation subtitle (`Begin Level 1` / `Continue Level 2`) and hover sheen sweep.
- [x] Enhanced Level Selection (`#screen-levels`) with combined garden summary bar (completed terraces, stars earned, combined best score), status labels (`Harmonized` / `Unexplored`), and `Back to Title` footer button.
- [x] Enhanced How to Play & Game Info dialog (`#screen-instructions`) and added smooth cross-fade/scale CSS overlay transitions, tactile hover/click button animations, and `AudioEngine.playUiClick()` feedback.

---

## Phase 04: Bonsai Environment Design

- [x] Enhanced miniature bonsai terrace with stepped stone border, muted mossy courtyard, raked zen sand arcs, decorative water basin & arched cedar footbridge (Level 1), and split-lane cedar divider (Level 2).
- [x] Added cedar wooden platforms beneath monochord arrays and richly layered bonsai trees (glazed pot, moss bed, S-curve bark highlight, twisting branches, 3-tone pine foliage pads).
- [x] Added multi-layer misty mountain depth, distant bamboo silhouettes, sun/moon halo, diagonal natural sunlight shafts, pulsing Japanese stone lanterns (*Tōrō*), and drifting golden light motes.
- [x] Sharpened visual distinction between muted decorative backdrop elements and crisp, high-contrast interactive puzzle objects (`↻` rotation badge on adjustable bamboo bumpers, hanging bell hooks).

---

## Phase 05: Monochord Physics Enhancement

- [x] Upgraded string vibration from a travelling sine wave to a 3-mode physical standing-wave superposition (`computeStandingWaveY`) with length-dependent frequency (`computeWaveFrequency`, $f \propto 1/d_1$) and overtone blur shimmer.
- [x] Added consistent pulse kinematics (`interpolatePathPoint` computing `worldX`, `worldY`, `vx`, `vy`) inside fixed-step `Monochord.update` plus zero-direction and multi-bumper loop safeguards in `traceHarmonicPath`.
- [x] Added `Bridge` velocity tracking (`velocity`) with clean settle threshold and generalized slack-tail orientation across any anchor/bridge layout.
- [x] Improved string-object interactions: sympathetic micro-vibrations on bridge slide/drag, string damping (`dampenVibration`) on branch knot collisions, and harmonic sustain (`resonateBell`) on bell completion.
- [x] Added `testMonochordPhysicsAndMovementScenarios` in `tests/verify.mjs` covering standing-wave nodes, loop/zero-dir guards, drag budget caps, cancel restoration, bridge velocity settle, and pulse kinematics.

---

## Phase 06: Movable Bridge System

- [x] Improved mouse dragging (`js/bridge.js`, `js/game.js`): relative `dragGrabOffsetX` prevents off-center grab snaps, `6px` drag deadzone prevents micro-jitter moves when selecting, primary-button guard ignores right/middle clicks, and ghost start ring + `(-cost)` badge preview drag range.
- [x] Improved keyboard movement (`js/game.js`): throttled key-repeat (`150ms`), ignored modifier combos (`Ctrl`/`Meta`/`Alt`), disabled repeat triggers on action keys (`Space`/`Tab`/`F`/`E`/`P`/`R`), and added `ArrowUp`/`ArrowDown`/`W`/`S` lane switching.
- [x] Enforced strict movement & collision boundaries (`Bridge.getValidBounds`) preventing bridges from leaving `minCol..maxCol`, exceeding `movesLeft`, or crossing sibling bridges on shared rails, with tactile boundary bump feedback (`triggerBoundaryBump`).
- [x] Enhanced active selection feedback with pulsing gold aura, directional chevrons (`‹` / `›` dimmed at boundaries), and smooth vertical lift animation (`lift`).

---

## Phase 07: Collision Detection Improvements

- [x] Replaced O(N) per-step entity array scans inside `traceHarmonicPath` with an O(1) cached spatial lookup map (`buildCollisionLookup`) and packed integer state keys.
- [x] Added swept unit-step direction normalization (`Math.sign`) in `traceHarmonicPath` and `0.45`-cell sub-stepping inside `Monochord.update` to prevent pulse-to-bumper and pulse-to-obstacle tunneling on large frame deltas.
- [x] Added `Bridge.constrainToPlatform` (enforcing host `Monochord` track limits and anchor peg clearance) and blocking rail-knot collision checks inside `Bridge.getValidBounds`.
- [x] Added `isPointInsidePlayfield` early-out for pointer hit-testing and distinct collision responses for `OOB` terrace-wall dispersion vs. `LOOP` infinite rebounds.
- [x] Verified all major collision scenarios in `tests/verify.mjs` (`testCollisionDetectionPhase07`) and live browser playthroughs.

---

## Phase 08: Angled Bumper Mechanics

- [x] Implemented normal-vector reflection math (`getBumperAngleRad`, `getSurfaceNormal`, `reflectAcrossAngle`) supporting `'/'` (`-45°`), `'\\'` (`+45°`), `'-'` (`0°`), `'|'` (`90°`), and arbitrary oblique angles with near-zero snapping.
- [x] Added continuous 2D segment intersection (`intersectSegmentWithBumper`) and recorded incoming/outgoing rebound vectors (`inDirX`/`Y`, `outDirX`/`Y`) in `traceHarmonicPath`.
- [x] Upgraded `BumperWall` visual feedback: smooth `renderAngle` rotation on toggle, directional recoil (`recoilX`/`Y`) along incoming hit normal, specular reflective edge glint, dual-ring acoustic shockwave, and dual-color rebound sparks (`#e9c46a` + `#95d5b2`).
- [x] Added `testAngledBumperMechanicsPhase08` in `tests/verify.mjs` verifying multiple angles, oblique norm preservation, segment intersection anti-pass-through, smooth rotation, and recoil decay.

---

## Phase 09: String Division Algorithm

- [x] Upgraded `simplifyRatio` with finite rational scaling (`10000` scale for decimals, exact integer `gcd`) and validation for non-positive/non-finite lengths.
- [x] Added multi-division support (`divideStringSegments`, `computeBridgeDivisions`) supporting 2+ division points along a monochord rail.
- [x] Added exact cross-multiplied comparison (`compareExactRatio`) and full outcome validator (`evaluateDivisionResult`) eliminating floating-point rounding false positives and cross-lane/non-bell false successes.
- [x] Improved target ratio feedback: honest sightline color-coding (`jade` only on exact match vs. `amber` on wrong ratio), directional `TOO_LOW` / `TOO_HIGH` toast hints, `TargetBell` crimson mismatch badge flash, and `need X : Y` HUD clarity.
- [x] Added `testStringDivisionAlgorithmPhase09` in `tests/verify.mjs` testing rational ratios, near-miss rejections, multi-bridge divisions, and lane/outcome validation.

---

## Phase 10: Branch Knot Obstacle System

- [x] Upgraded `BranchKnot` visuals (`js/obstacles.js`): ironwood bark burl with radiating root spurs, concentric wood rings, and impact tremor shake; 3 distinct sprout growth stages (`dormant`, `growing`, `overgrown` hazard aura) + trim shockwave rings.
- [x] Added stage-accurate collision radii (`getCollisionRadius`) and `movesUntilOvergrow()` countdown helper.
- [x] Added visual warning indicators: pulsing pink-amber warning ring when `movesUntilOvergrow <= 2`, and crimson `✕` hazard target ring directly on any knot threatened by the active sightline (`js/monochord.js`).
- [x] Differentiated string-knot failure feedback (`Ancient Bark Knot` vs `Overgrown Sprout` with prune shortcut hint) in `js/game.js`.
- [x] Added `validateLevelDesign(cfg)` (`js/levels.js`) and `testBranchKnotObstaclesPhase10` (`tests/verify.mjs`) verifying zero object overlaps and sufficient Prune Shears across all growing sprouts.

---

## Phase 11: Resource Management Improvements

- [x] Hardened `PlayerState` (`js/player.js`): rejected non-positive/non-finite costs (`spendMoves`, `canAffordMove`), clamped all counters >= 0, and tracked `maxMoves`, `maxShears`, and `shearsUsed` across resets.
- [x] Balanced move budgets (`js/levels.js`): Level 1 (`18` moves for `2` optimal, `2` shears, `120s`) and Level 2 (`20` moves for `8` optimal across 2 lanes, `2` shears, `75s`).
- [x] Improved HUD resource display & feedback (`index.html`, `css/style.css`, `js/ui.js`, `js/game.js`): `remaining / max` counters (`18 / 18`, `2 / 2`), `.resource-spent` flash animation, low-move (`<= 3`) & depleted (`0`) pill indicators, clear low-move/0-move/prune toast feedback, and clean reset verification.

---

## Phase 12: Level 1 Gameplay Enhancement

- [x] Added on-canvas Level 1 guided visual callouts (`TerraceRenderer.drawLevel1Guide` in `js/renderer.js`): pulsing `col 6` target fret ring when sliding the bridge, and `d₂ = 8` rebound callout badge when aligned at `1 : 2`.
- [x] Verified Level 1 guided tutorial (`GUIDE 1/3` → `GUIDE 2/3` → `GUIDE 3/3`), bridge movement, exact `1 : 2` ratio validation, indirect `/` bumper rebound, restart, and Level 2 compatibility.

---

## Phase 13: Expand Game to Five Playable Levels

- [x] Added **Level 3: Stone Courtyard** (`3 : 5`), **Level 4: Bamboo Maze** (`1 : 2` & `1 : 3`), and **Level 5: Master Harmony** (`3 : 5` & `2 : 5`) in `js/levels.js`, preserving Levels 1 and 2 unchanged.
- [x] Added bamboo-maze terrace rendering (`_drawBambooSilhouettes` in `js/renderer.js`) and updated `UIController._getRecommendedLevelId()` and `showLevelComplete()` in `js/ui.js` for 5-level progression and the `"Grand Master Harmony Achieved!"` finale.
- [x] Added `testLevels3To5SolvabilityPhase13()` in `tests/verify.mjs` and verified all 5 levels in Node and live browser playthrough with 0 console errors.

---

## Phase 14: Level Selection UI Redesign

- [x] Redesigned the Level Selection screen (`js/ui.js`, `css/style.css`, `index.html`) with a nature-inspired dark forest green & wood-accented card grid, difficulty badges, inline SVG miniature terrace previews, star ratings (`★` / `☆`), and smooth hover/entrance animations.
- [x] Implemented sequential level unlocking (`_isLevelUnlocked` in `js/ui.js`) preserving existing saved progress while locking unreached levels (`🔒 Locked`).
- [x] Added an overall progress summary bar with completed count, total stars earned, progress percentage, combined best score, and a visual gradient progress bar (`.levels-progress-track` / `.levels-progress-fill`).
- [x] Verified desktop (`1280x800`) and mobile (`375x812`) responsiveness with 0 horizontal overflow and 0 JavaScript console errors.

---

## Phase 15: Achievement and Reward System

- [x] Created `js/achievements.js` defining all 8 achievements (`First Steps`, `Growing Harmony`, `Branch Master`, `Bamboo Expert`, `Master Gardener`, `Perfect Player`, `Five-Star Journey`, `Speed Master`) and `evaluateAchievements()` with duplicate-reward prevention.
- [x] Updated `js/player.js` (`loadProgress`, `saveAchievements`) and `js/game.js` (`_handleLevelComplete`) to persist unlocked achievements alongside existing level stars and scores.
- [x] Added the Achievement Collection screen (`#screen-achievements`), Title Screen `Achievements` button, and animated Achievement Unlock Popup (`#achievement-popup`) with golden particle effects in `index.html`, `js/ui.js`, and `css/style.css`.
- [x] Verified all 8 achievement conditions in `tests/verify.mjs` (`testAchievementsPhase15`) and live browser playthrough (unlock popup, collection screen, persistence after reload, 0 console errors).

---

## Phase 16: Audio and Sound Effects System

- [x] Enhanced `AudioEngine` (`js/audio.js`) with per-context procedural Web Audio API background music tracks (`menu`, `level1`–`level5`, `victory`) and `setMusicTrack()`/`stopBgm()` to prevent overlapping tracks.
- [x] Added `bgmEnabled` and `sfxEnabled` toggles, `playAchievementUnlock()`, and `playLevelUnlock()` sound effects, with full `localStorage` persistence.
- [x] Updated `index.html`, `js/ui.js`, and `js/game.js` to expose Background Music ON/OFF (`#setting-bgm-enabled`) and Sound Effects ON/OFF (`#setting-sfx-enabled`) controls and trigger context-appropriate music & SFX.
- [x] Verified all audio controls, `localStorage` persistence across reload, and Level 1 gameplay in the live browser with 0 console errors.

---

## Phase 17: Animations and Visual Effects

- [x] Verified and enhanced pooled particle effects (`TerraceRenderer.particlePool`), ambient petal/lighting motion (`updateAmbience`), string vibration & harmonic glow, and smooth bridge interpolation (`js/renderer.js`, `js/bridge.js`).
- [x] Added overlay/level transition animations, star-rating reveal animation (`#complete-stars` `starPopIn`), and `@media (prefers-reduced-motion: reduce)` accessibility support (`css/style.css`, `index.html`).
- [x] Verified all existing gameplay, 5 levels, achievements, audio, and save systems via `node tests/verify.mjs`.

---

## Phase 19: Advanced Gameplay Features and New Game Modes

- [x] Created `js/modes.js` with **Classic Mode**, **Time Attack**, **Endless Harmony**, **Challenge Mode**, **Daily Challenge** (`getDailyChallengeKey`, `getDailyLevelIndex`), and **Power-Ups** (`time_freeze`, `extra_move`, `hint`).
- [x] Extended `js/player.js` (`loadProgress`, `saveModeProgress`) to persist mode high scores, Endless stage records, Challenge completions, and Daily Challenge completion date safely.
- [x] Added Game Mode Selection (`#screen-modes`, `#btn-modes`) and HUD power-up buttons (`#btn-pu-freeze`, `#btn-pu-move`, `#btn-pu-hint`) in `index.html`, `js/ui.js`, and `js/game.js`.
- [x] Verified all 5 modes, deterministic Daily Challenge, and Power-Ups via `node tests/verify.mjs` (`testModesAndDailyPhase19`).

---

## Phase 20: Final Polish, Testing & Release Preparation

- [x] Completed full end-to-end game audit across Main Menu, Level Selection (5 levels), Game Modes (5 modes), Achievements (8 achievements), Settings, Power-Ups, Pause/Resume, and Level 1 completion.
- [x] Verified `node tests/verify.mjs` (`ALL BONSAI MONOCHORD VERIFICATION TESTS PASSED!`) and live browser QA with 0 JavaScript console errors or uncaught page errors.
- [x] Project ready for release on `main`.

---

## Phase 18: Responsive UI and Mobile Support

- [x] Added `touch-action: none` and `user-select: none` on `#canvas-wrap` and `#game-canvas`, plus `aspect-ratio: 1200 / 680` scaling (`css/style.css`, `index.html`).
- [x] Added tablet (`<= 900px`) and mobile (`<= 640px`) responsive rules for `#hud-top`, `#hud-bottom`, `.action-btn` (`min-height: 44px` touch targets), `.menu-secondary-grid`, and `.tutorial-banner`.
- [x] Verified all existing gameplay, 5 levels, achievements, audio, and save systems via `node tests/verify.mjs`.

---

## Phase 19: Advanced Gameplay Features and New Game Modes

- [x] Created `js/modes.js` with **Classic Mode**, **Time Attack**, **Endless Harmony**, **Challenge Mode**, **Daily Challenge** (`getDailyChallengeKey`, `getDailyLevelIndex`), and **Power-Ups** (`time_freeze`, `extra_move`, `hint`).
- [x] Extended `js/player.js` (`loadProgress`, `saveModeProgress`) to persist mode high scores, Endless stage records, Challenge completions, and Daily Challenge completion date safely.
- [x] Added Game Mode Selection (`#screen-modes`, `#btn-modes`) and HUD power-up buttons (`#btn-pu-freeze`, `#btn-pu-move`, `#btn-pu-hint`) in `index.html`, `js/ui.js`, and `js/game.js`.
- [x] Verified all 5 modes, deterministic Daily Challenge, and Power-Ups via `node tests/verify.mjs` (`testModesAndDailyPhase19`).

---

## Phase 20: Final Polish, Testing & Release Preparation

- [x] Completed full end-to-end game audit across Main Menu, Level Selection (5 levels), Game Modes (5 modes), Achievements (8 achievements), Settings, Power-Ups, Pause/Resume, and Level 1 completion.
- [x] Verified `node tests/verify.mjs` (`ALL BONSAI MONOCHORD VERIFICATION TESTS PASSED!`) and live browser QA with 0 JavaScript console errors or uncaught page errors.
- [x] Project ready for release on `main`.
