# ASTROLITH // STAR-FORGE (`GameInterstellar`)

**6-DOF Submersible Space Exploration, Mining & Orbital Megastructure Builder**  
Built by **Rohan Chandrakant Khadke** ([RohanKhadke20](https://github.com/RohanKhadke20))

**[Play Live Demo →](https://rohankhadke20.github.io/GameInterstellar/)**

---

## Overview

**Astrolith** is a procedural WebGL 3D space exploration and mining game powered by **Three.js (`^0.170.0`)** and **Vite** with **zero external textures, 3D models, or audio files**. Every visual layer—volumetric GLSL nebula fog, crepuscular god-rays, instanced mineral-vein asteroids, the hollow derelict megaship `TITAN-IX`, the constructible 12-segment Star-Forge Orbital Ring, Web Audio synthesis, and the 3D holographic radar HUD—is generated procedurally in modular Vanilla ES Modules.

---

## Modular Architecture (`src/`)

```text
GameInterstellar/
├── .github/workflows/deploy-pages.yml  # Node 20 CI build & GitHub Pages deployment
├── index.html                          # Semantic HUD/overlay markup & safe-area CSS
├── package.json                        # Three.js runtime dep & Vite build scripts
├── vite.config.js                      # Base path config ('/GameInterstellar/' + local './')
└── src/
    ├── audio/
    │   └── audioEngine.js              # Web Audio API synthesizer (thrusters, sonar echo, mining laser, chimes)
    ├── engine/
    │   ├── flightPhysics.js            # 6-DOF quaternion flight controller, collisions, Pointer Lock & touch dual-joysticks
    │   └── worldScene.js               # Three.js renderer, postprocessing bloom, adaptive FPS scaler, 3D world & pools
    ├── shaders/
    │   └── nebulaShaders.js            # Custom GLSL shaders (skybox nebula, god-rays, dust motes, mineral veins, sonar)
    ├── state/
    │   └── gameState.js                # Event-driven central store, ship classes, upgrade curves, localStorage ('astrolith_save_v1')
    ├── ui/
    │   └── uiManager.js                # Pilot login, 1/5–5/5 onboarding, Drydock & Shop, Pause menu, 3D Radar & waypoints
    └── main.js                         # Application bootstrap, rAF loop orchestration & clean resource disposal
```

---

## Procedural 3D, Audio & Navigation Highlights

- **Volumetric Deep-Space Environment**:
  - Custom GLSL 3D fBm skybox nebula, shifting depth fog, distant blue-giant star corona, translucent nebula clouds, and additive volumetric god-rays.
  - GPU toroidal dust particle field (up to `4,800` particles) scaled automatically via the **Auto-Adaptive FPS Scaler** (`High` / `Medium` / `Low` presets monitoring the `22ms` frame budget).
- **Instanced Asteroids & Megastructures**:
  - **420 Instanced Rotating Asteroids** across 4 sculpted rock variants with ridged-noise mineral veins (**Titanium**, **Helium-3**, **Aether Crystals**), floodlight illumination, hit flashes, and sonar rim highlights.
  - **Hollow Derelict Megaship (`TITAN-IX`)**: Fly through breached hull ribs, longitudinal spine girders, and reactor conduits.
  - **Star-Forge Orbital Ring**: 12-segment modular orbital megastructure assembled visibly in 3D as resources are contributed.
- **3D Holographic Radar & Waypoint Navigation**:
  - Bottom-right circular 3D wireframe radar (`#000000` / `#14213D` / `#FCA311`) with relative `±Y` elevation stem lines, active Sonar sweep ring, and target bearings.
  - Screen-space projection for `STAR-FORGE`, `TITAN-IX`, and Sonar-scanned high-tier ore clusters with edge-clamped `#FCA311` directional arrows when targets leave the frustum.
- **Procedural Web Audio API Synthesis**:
  - Velocity- and boost-modulated thruster sawtooth/brown-noise hum, stereo ping-pong delay sonar wave, harmonic mining beam + crackle extraction noise, crystal pickup chimes, and Cmaj9 megastructure chord swells.

---

## 6-DOF Flight Controls

| Input | Action |
| :--- | :--- |
| `W` `A` `S` `D` | Surge forward/back & lateral strafe thrust |
| `Space` / `Ctrl` (`C` alt) | Vertical heave ascend / descend |
| `Mouse` | Smooth gimbal-free quaternion pitch & yaw (Pointer Lock) |
| `Q` / `E` | 360° axial roll left / right |
| `Shift` | Overdrive boost with dynamic FOV kick & exhaust trails |
| `F` / `Left Click` | Dual plasma mining laser + magnetic tractor beam |
| `Tab` | Deploy 3D volumetric sonar scanner wave |
| `B` | Open Star-Forge Orbital Shop & Drydock (or fly into ring) |
| `X` | Deploy consumable Hull Repair Kit (`+80 HP`) |
| `L` / `M` | Toggle floodlights / mute procedural audio |
| `Esc` | Tactical Pause Menu (Audio mixer, Quality presets, Controls) |

---

## Playable Ship Classes

| Ship Class | Top Speed | Cargo Hold | Hull Armor | Specialty |
| :--- | :---: | :---: | :---: | :--- |
| **Vanguard Scout** | `45 u/s` | `120` | `100 HP` | `+55m` base Sonar scanner range & balanced handling |
| **Titan Hauler** | `28 u/s` | `350` | `220 HP` | `+35%` mining laser yield & heavy damage mitigation |
| **Specter Interceptor** | `52 u/s` | `80` | `130 HP` | Ultra-fast overdrive, agile roll, & low boost drain |

---

## Economy & Progression Balance

- **Refinery Mineral Values**: Titanium (`15 CR` / `+1.0` weight), Helium-3 (`45 CR` / `+1.5` weight), Aether Crystals (`140 CR` / `+2.5` weight).
- **Tiered Drydock Upgrades (`LV 1` → `LV 5`)**: `Cost = Math.round(BaseCost * Math.pow(1.85, level - 1))` across **Plasma Thrusters** (`250 CR`), **Thermal Mining Beam** (`300 CR`), **Expanded Cargo Bay** (`200 CR`), **Long-Range Sonar** (`220 CR`), and **Reinforced Hull** (`280 CR`).
- **Consumables, Cosmetics & Contracts**: Hull Repair Kits (`120 CR`), Thruster Trail colors (`#FCA311` Amber, `#00F5D4` Cyan, `#FF2A54` Crimson), and 3 rotating station contracts persisted in `localStorage` (`astrolith_save_v1`).

---

## Local Development & Build

### Prerequisites
- Node.js `>= 20` and `npm`

### Commands

```bash
# Install dependencies
npm install

# Start Vite development server (uses relative './' base)
npm run dev

# Build production bundle into ./dist (configured for '/GameInterstellar/' on GitHub Pages)
npm run build

# Preview production bundle locally at http://localhost:4173/GameInterstellar/
npm run preview
```
