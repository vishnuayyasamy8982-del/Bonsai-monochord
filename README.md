# G1475 — Bonsai Monochord

A calm, nature-inspired 2D HTML5 Canvas resource-management puzzle game set inside miniature bonsai terraces. Slide movable wooden *koma* bridges along calibrated monochord arrays, divide vibrating strings into exact harmonic ratios using 45° angled bumper rebounds, and prune overgrowing branch knots before dusk settles.

---

## Core Mechanics

- **String Division & Exact Ratios (`d₁ : d₂`)**:
  - `d₁` is the distance (in grid units) from a monochord's **Anchor Peg** to its **Movable Bridge**.
  - When plucked, a vibrating harmonic pulse launches from the bridge across the terrace, rebounding off **45° Angled Bumper Walls** (`/` and `\`) to reach a **Target Resonance Bell** along path length `d₂`.
  - The game simplifies `d₁ : d₂` using `gcd(d₁, d₂)` and checks for an exact match against the bell's target ratio (e.g., `1 : 2`, `2 : 3`, `3 : 4`).
- **Move-Driven Resource Management**:
  - **Moves**: Sliding a bridge costs `1` Move per net grid unit shifted; rotating an adjustable bamboo bumper costs `1` Move.
  - **Prune Shears**: Trim **Overgrowing Sprout Knots** (which swell every *N* moves) back to a dormant state. **Ancient Bark Knots** cannot be pruned and must be bypassed via angled bumper rebounds.
  - **String Integrity**: Plucking a string into a blocking knot damages `1` Integrity (`3` max).
  - **Timer**: Harmonize all target bells on the terrace before the timer runs out.

---

## Stages

1. **Level 1 — Morning Terrace (Guided Starter)**
   - Target Ratio: `1 : 2`
   - Teaches bridge movement, indirect 45° stone bumper rebounds, avoiding bark knots, and string division with a live 3-step guide.
2. **Level 2 — Twin Lanterns (Dual-Target Challenge)**
   - Target Ratios: `2 : 3` (West Lane) & `3 : 4` (East Lane)
   - Split-lane monochords, rotatable bamboo bumper wall, move-driven overgrowing branch sprouts, and tighter `75s` timing.
3. **Level 3 — Stone Courtyard (Intermediate)**
   - Target Ratio: `3 : 5`
   - Three-rebound path through stone and rotatable bamboo bumpers with bark and sprout knot hazards.
4. **Level 4 — Bamboo Maze (Advanced)**
   - Target Ratios: `1 : 2` (West Lane) & `1 : 3` (East Lane)
   - Split-lane bamboo garden with multiple angled bumpers, dual rotatable walls, and precision rebound paths.
5. **Level 5 — Master Harmony (Master)**
   - Target Ratios: `3 : 5` (West Lane) & `2 : 5` (East Lane)
   - Ultimate dual-target challenge with complex indirect rebounds, tighter timing, and the Grand Master Harmony finale.

---

## Controls

| Action | Mouse | Keyboard |
|---|---|---|
| Move Bridge | Drag wooden bridge along rail | `←` / `→` or `A` / `D` |
| Pluck Active String | Click **Pluck String** or Target Bell | `Space` or `Enter` |
| Switch Active Bridge | Click any bridge | `Tab` or `1` / `2` |
| Rotate Bamboo Bumper | Click gold-pinned bamboo bumper | `F` |
| Prune Sprout Knot | Click green sprout (or **Prune Knot**) | `E` |
| Pause / Resume | Click `⏸` | `P` or `Esc` |
| Instant Restart | Click `↺` | `R` |
| Toggle Mute | Click `🔊` | `M` |

---

## Project Structure

```text
bonsai-monochord/
├── index.html
├── package.json
├── README.md
├── PHASE_PROGRESS.md
├── .gitignore
├── assets/
│   ├── images/favicon.svg
│   ├── audio/
│   └── fonts/
├── css/
│   └── style.css
├── js/
│   ├── main.js
│   ├── game.js
│   ├── physics.js
│   ├── player.js
│   ├── monochord.js
│   ├── bridge.js
│   ├── obstacles.js
│   ├── levels.js
│   ├── ui.js
│   └── audio.js
└── tests/
    └── verify.mjs
```

---

## Installation & Running Locally

Because the game uses standard ES6 modules (`<script type="module">`), serve the folder over HTTP rather than opening `index.html` via `file://`:

### Option 1: Using Node (`npx serve`)
```bash
npm start
```
Then open the printed `http://localhost:...` URL in your browser.

### Option 2: Using Python 3
```bash
python -m http.server 4175
```
Then open `http://127.0.0.1:4175`.

### Option 3: VS Code Live Server
Open the `bonsai-monochord` folder in VS Code, right-click `index.html`, and choose **Open with Live Server**.

---

## Running Verification Tests

Verify the ratio math, 45° reflection physics, level solvability, and move-driven knot growth:
```bash
npm test
```

---

## Design Assumptions

- Grid dimensions are `20 × 11` cells (`48px` per cell) inside a `1200 × 680` logical HTML5 Canvas.
- Audio is synthesized procedurally via the Web Audio API (zero external audio asset dependencies), with persistent volume/mute preferences stored in `localStorage`.
- Level progression and best star/score ratings are saved locally in `localStorage`.
