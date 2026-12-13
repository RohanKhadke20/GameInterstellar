# ASTROLITH // Chronicles of the Unknown Sector

ASTROLITH is a 6-DOF orbital mining, scavenging, and combat expedition around a derelict megaship and an incomplete twelve-segment orbital megastructure in an uncharted star sector.

## Language

### Simulation & Session

**Session Mode**:
The authoritative operational state of the expedition, separating boot diagnostics, dockside hangar staging, overdrive launch, active flight, and cockpit overlays.
_Avoid_: screen state, phase flag, UI toggle, menu boolean

**Sortie**:
A single flight deployment away from the Central Orbital Station dock until either manual docking or emergency escape recovery.
_Avoid_: run, match, mission attempt, trip

**Drydock**:
The orbital docking bay and live inspection gantry at the Central Orbital Station where pilots refine minerals, upgrade ship systems, claim contracts, and lock Star-Forge segments.
_Avoid_: shop popup, upgrade dialog, store UI

**Field Manual**:
The pilot's four-part reference dossier covering flight physics, thermal/capacitor limits, uncharted regions, and Star-Forge tiers.
_Avoid_: help screen, handbook modal, manual popup

### Sector & Staging

**World Stage**:
The live three-dimensional sector simulation enclosing celestial geometry, spatial indexing, physical hull contacts, mineral extraction, and camera choreography behind a single operational surface.
_Avoid_: scene bag, renderer wrapper, mesh registry

**Star-Forge**:
The twelve-segment orbital ring anchoring the Central Orbital Station and delivering refined yield bonuses as tiers lock into place.
_Avoid_: orbital station ring, forge ring, progress ring

**TITAN-IX**:
The hollow derelict megaship wreck spanning the sector foreground, navigable through structural hull breaches and ribbed cargo bays.
_Avoid_: big ship wreck, derelict hull, tube ship

**Sector Region**:
One of the five spatial zones of the sector: Central Orbital Station, Shallow Asteroid Belt, Crystalline Kelp Nebula, Leviathan Derelict Graveyard, or Abyssal Magnetar Trench.
_Avoid_: biome, map zone, level area

**Trench Anchor**:
A natural Aether deposit or structural coordinate inside the Abyssal Magnetar Trench around which ancient defense drones hold patrol orbits.
_Avoid_: spawn point, waypoint node, drone center
