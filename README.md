# G0048: Magnetic Climber

**Magnetic Climber** is a 2D magnetic physics platformer built with HTML5 Canvas, CSS3, and Vanilla JavaScript. It includes both the original **Endless Vertical Climb** mode and a handcrafted **Two-Level Campaign**.

## Game Modes

- **Endless Climb (Original Mode)**
  - Vertical polarity-flipping climb through 4 altitude zones (`FOUNDRY BAY`, `TURBINE SHAFT`, `SKY GANTRY`, `STRATOSPHERE`).
  - Procedural climb patterns (`chimney`, `stagger`, `trampoline`, `ceiling`, `pulseGate`, `fragileSteps`, `shuttle`, `spire`, `arcGauntlet`).
  - Rising demagnetizer tide, energy cells, surge cores, combos, and `localStorage` high-score persistence.
- **Campaign (2 Levels)**
  - **Level 1 — Magnetic Climbing**: Fixed starting position, two-step magnetic climbing layout with two glowing cyan magnetic surfaces, static obstacle barriers, and a goal exit zone.
  - **Level 2 — Advanced Magnetic Challenge**: Dual magnetic target attraction, narrow precision platforms, horizontal and vertical moving plasma hazards, failure/reset with attempts tracking, and a final exit zone.

## Features

- Fixed-timestep `requestAnimationFrame` simulation with clamped delta time.
- Smooth horizontal movement (acceleration, max speed, friction) and gravity/jumping (coyote time, jump buffer, variable jump height).
- Magnetic attraction (`E` to hold and attract) and polarity flip repulsion (`Shift` / `J` / `Click`).
- Full HUD with altitude, score, combo, elapsed timer, attempts counter (campaign), polarity badge, and zone/level indicator.
- Title, Pause, Game Over, and Level Complete overlays with keyboard and button controls.
- Procedural Web Audio API sound effects (no external audio files required).
- Responsive HiDPI Canvas scaling and touch controls for mobile.

## Controls

- `A` / `Left Arrow`, `D` / `Right Arrow`: Move left / right
- `Space` / `W` / `Up Arrow`: Jump
- `E`: Hold to activate magnetic attraction
- `Shift` / `J` / `Z` / `F` / `Click`: Flip polarity (`N` ↔ `S`)
- `P` / `Esc`: Pause / Resume
- `R`: Restart current run / level
- `M`: Toggle sound

## Running Locally

Open `index.html` directly in any modern browser, or serve the folder with a local HTTP server:

```bash
npx --yes serve .
```

## Project Structure

```text
magnetic-climber-main/
├── index.html
├── README.md
├── css/
│   └── style.css
└── js/
    ├── config.js     # Physics, magnetism, palette, zones, and control bindings
    ├── utils.js      # Math, geometry, color, and localStorage helpers
    ├── audio.js      # Procedural Web Audio API sound engine
    ├── world.js      # Endless patterns and Campaign Levels 1 & 2
    ├── input.js      # Unified keyboard, pointer, and touch input controller
    ├── renderer.js   # HiDPI Canvas 2D renderer and viewport scaling
    ├── engine.js     # Fixed-timestep game engine and campaign/endless state
    └── main.js       # DOM wiring, HUD updates, and overlay management
```

## GitHub Pages Deployment

Push the project directory contents (`index.html`, `css/`, `js/`, `README.md`) to your GitHub repository and enable GitHub Pages on the root of your default branch.
