# ASTROLITH // STAR-FORGE (`GameInterstellar`)

**6-DOF Submersible Space Exploration, Mining & Orbital Megastructure Builder**  
Built by **Rohan Chandrakant Khadke** ([RohanKhadke20](https://github.com/RohanKhadke20))

**[Play Live Demo →](https://rohankhadke20.github.io/GameInterstellar/)**

---

## Overview

**Astrolith** is a self-contained, single-file WebGL 3D space exploration and mining game in [`index.html`](index.html) built on **Three.js (`v0.174.0`)** via ES module CDN with **zero external textures, 3D models, or audio files**. Everything—from volumetric GLSL nebula fog and god-rays to instanced mineral-vein asteroids, the hollow derelict megaship skeleton, the constructible Star-Forge Orbital Ring, and Web Audio synthesis—is generated procedurally in the browser.

---

## Procedural 3D & Audio Architecture

- **Zero-Dependency Single-File Engine (`index.html`)**: Uses `<script type="importmap">` importing Three.js directly from CDN with deterministic PRNG/3D value-noise sculpting and `localStorage` profile persistence.
- **Volumetric Deep-Space Environment**:
  - **Custom GLSL Nebula Skybox & Cloud Volumes**: Multi-octave 3D fBm nebula filaments, procedural twinkling starfield, distant rift star corona, fly-through translucent cloud pockets, and matching `THREE.FogExp2` depth haze.
  - **Volumetric God-Rays**: Instanced additive light cones with inverse-transpose Fresnel edge attenuation streaming past the derelict megaship.
  - **GPU Toroidal Dust Particles**: Up to 4,500 particles wrapped continuously around the camera in the vertex shader (`Low` / `Medium` / `High` quality presets adjust particle draw range, cloud/ray counts, pixel ratio, and GLSL fBm octaves).
- **Instanced Asteroids & Megastructures**:
  - **324 Instanced Rotating Asteroids** across 3 sculpted geometries with custom GLSL ridged-noise glowing mineral veins (**Titanium**, **Helium-3**, **Aether Crystals**), bow floodlight illumination, hit flashes, and sonar highlights.
  - **Hollow Derelict Megaship (`TITAN-IX`)**: Breached structural rib rings, longitudinal keel/spine girders, torn armor plates, interior glowing reactor rings, and harvestable Aether Crystal salvage clusters with local-space fly-through collision handling.
  - **Star-Forge Orbital Ring**: Central 12-segment megastructure whose wireframe scaffolding visibly constructs into armored glowing reactor modules as resources are contributed.
- **Procedural Web Audio API Synthesis**:
  - Speed- and boost-modulated low thruster hum, multi-tap echo sonar pings, dual-oscillator fifth-harmonic mining beam, crystalline pickup chimes, and celebratory contract/construction chords with independent **Master**, **Thrusters**, and **SFX** mixer sliders.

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
| `L` / `M` / `H` | Toggle floodlights / mute audio / collapse controls panel |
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

### Refinery Mineral Values
- **Titanium**: `15 CR` / unit (`+1.0` Star-Forge build weight)
- **Helium-3**: `45 CR` / unit (`+1.5` Star-Forge build weight)
- **Aether Crystals**: `140 CR` / unit (`+2.5` Star-Forge build weight)

### Tiered Drydock Upgrades (`LV 1` → `LV 5`)
Upgrade pricing follows the geometric curve:  
`Cost = round(BaseCost * 1.85^(L - 1))`

| Upgrade | Base Cost | Effect per Tier |
| :--- | :---: | :--- |
| **Plasma Thrusters** | `250 CR` | `+16%` cruise & overdrive speed/acceleration |
| **Thermal Mining Beam** | `300 CR` | `+28%` laser extraction rate |
| **Expanded Cargo Bay** | `200 CR` | `+40` cargo hold capacity |
| **Long-Range Sonar** | `220 CR` | `+75m` 3D sonar scan radius |
| **Reinforced Hull** | `280 CR` | `+45` max HP & stronger armor plating |

### Consumables, Cosmetics & Contracts
- **Hull Repair Kit**: `120 CR` (restores `+80 HP` on demand).
- **Thruster Trail Colors**: `#FCA311` **Amber**, `#00F5D4` **Cyan**, `#FF2A54` **Crimson**.
- **Station Contract Board**: 3 rotating extraction, sonar, megaship incursion, and ring-construction contracts awarding bonus Credits.
- **Persistence**: Pilot callsigns (`New Pilot`, `Continue`, `Reset Save`), credits, cargo, upgrades, Star-Forge segments, onboarding tour state, and settings are persisted in `localStorage`.

---

## Run Locally

Because `index.html` uses ES modules (`<script type="module">`), serve the repository root over any local HTTP server:

```bash
# Option 1: Node.js
npx serve .

# Option 2: Python 3
python -m http.server 8080
```

Then open `http://localhost:8080` (or the port printed by `npx serve`) in a WebGL-capable browser.
