import * as THREE from 'three';

export const CONFIG = {
  storage: {
    saveKey: 'astrolith_save_v1',
    legacyProfilesKey: 'astrolith_pilot_profiles_v1',
    legacyActivePilotKey: 'astrolith_active_callsign_v1'
  },
  world: {
    asteroidCount: 420,
    asteroidVariants: 4,
    dustMax: 4800,
    dustBoxSize: 205,
    nebulaCloudMax: 54,
    godRayMax: 14,
    fogDensity: 0.00185,
    blueGiantDir: new THREE.Vector3(0.24, 0.28, -0.93).normalize(),
    blueGiantDistance: 1200,
    starForgePos: new THREE.Vector3(30, 4, -108),
    starForgeRadius: 40,
    starForgeSegments: 12,
    pointsPerSegment: 10,
    megashipPos: new THREE.Vector3(-48, 18, -305),
    megashipHalfLen: 220,
    kelpNebulaPos: new THREE.Vector3(240, 20, -210),
    kelpNebulaRadius: 165,
    graveyardPos: new THREE.Vector3(-48, 18, -305),
    graveyardRadius: 245,
    magnetarPos: new THREE.Vector3(-280, -35, -360),
    magnetarRadius: 185,
    magnetarK: 24000,
    dockingBayPos: new THREE.Vector3(30, 4, -76),
    dockMaxRange: 45,
    dockMaxSpeed: 12,
    sonarCost: 20,
    ancientShardValue: 180
  },
  combat: {
    pulseCost: 6,
    pulseHeat: 4,
    pulseCooldown: 0.22,
    pulseBaseDamage: 22,
    pulseSpeed: 260,
    shieldRegenDelay: 3.5,
    shieldRegenRate: 12,
    shieldRegenCapDraw: 4,
    shieldRegenMinCapPct: 25
  },
  physics: {
    shipRadius: 2.6,
    linearDrag: 1.55,
    angularDrag: 7.4,
    mouseSensitivity: 0.0023,
    baseFov: 70,
    boostFov: 88,
    restitution: 0.45,
    damageVelThreshold: 8
  },
  qualityPresets: {
    high:   { maxDpr: 2.0, dust: 4800, clouds: 54, rays: 14, octaves: 4, bloom: true,  bloomStrength: 0.40, shadows: true,  label: 'HIGH' },
    medium: { maxDpr: 1.5, dust: 2800, clouds: 34, rays: 9,  octaves: 3, bloom: true,  bloomStrength: 0.26, shadows: false, label: 'MED' },
    low:    { maxDpr: 1.0, dust: 1200, clouds: 16, rays: 5,  octaves: 2, bloom: false, bloomStrength: 0.0,  shadows: false, label: 'LOW' }
  },
  adaptiveScaler: {
    frameBudgetMs: 22.0,
    overBudgetThreshold: 24,
    checkIntervalMs: 800,
    graceMs: 3200
  }
};

export const PHYSICS_DEFAULTS = {
  dampingMult: 1.0,
  thrustMult: 1.0,
  energyRegenBase: 14.0,
  thermalCoolRate: 18.5,
  magnetarK: 24000
};

export const SHIP_CLASSES = {
  vanguard: { name: 'Vanguard Scout',      short: 'VANGUARD', hullMass: 10, baseSpeed: 45, boostSpeed: 84, accel: 52, drag: 1.48, rollAccel: 5.4, baseCargo: 120, baseHull: 100, baseShield: 80,  armorMult: 0.95, scannerBonus: 55, laserMult: 1.0,  boostDrain: 17, accentHex: 0x00F5D4 },
  titan:    { name: 'Titan Hauler',        short: 'TITAN',    hullMass: 28, baseSpeed: 28, boostSpeed: 56, accel: 34, drag: 1.72, rollAccel: 4.2, baseCargo: 350, baseHull: 220, baseShield: 140, armorMult: 0.62, scannerBonus: 0,  laserMult: 1.35, boostDrain: 19, accentHex: 0xFCA311 },
  specter:  { name: 'Specter Interceptor', short: 'SPECTER',  hullMass: 8,  baseSpeed: 52, boostSpeed: 98, accel: 64, drag: 1.32, rollAccel: 6.8, baseCargo: 80,  baseHull: 130, baseShield: 110, armorMult: 1.05, scannerBonus: 20, laserMult: 1.05, boostDrain: 12, accentHex: 0xFFFFFF }
};

export const MINERAL_TYPES = [
  { name: 'Titanium',        color: new THREE.Color(0xe5e5e5), cargoWeight: 1.0, forgeWeight: 1.0, creditValue: 15 },
  { name: 'Helium-3',        color: new THREE.Color(0xfca311), cargoWeight: 1.5, forgeWeight: 1.5, creditValue: 45 },
  { name: 'Aether Crystals', color: new THREE.Color(0x00f5d4), cargoWeight: 2.0, forgeWeight: 2.5, creditValue: 140 }
];

export const TRAIL_COLORS = {
  amber:   { name: 'AMBER',   hex: 0xfca311, vig: 'rgba(252, 163, 17, 0.18)' },
  cyan:    { name: 'CYAN',    hex: 0x00f5d4, vig: 'rgba(0, 245, 212, 0.20)' },
  crimson: { name: 'CRIMSON', hex: 0xff2a54, vig: 'rgba(255, 42, 84, 0.22)' }
};

export const DRYDOCK_UPGRADES = [
  { key: 'thrust', name: 'Plasma Thrusters',    desc: '+16% Speed & Overdrive/tier', baseCost: 250, mult: 1.85 },
  { key: 'laser',  name: 'Thermal Mining Beam', desc: '+28% Extraction Speed/tier',  baseCost: 300, mult: 1.85 },
  { key: 'cargo',  name: 'Expanded Cargo Bay',  desc: '+60 Cargo Capacity/tier',     baseCost: 200, mult: 1.85 },
  { key: 'sonar',  name: 'Long-Range Sonar',    desc: '+75m Sonar Range/tier',       baseCost: 220, mult: 1.85 },
  { key: 'hull',   name: 'Reinforced Hull',     desc: '+45 Max Hull & Armor/tier',   baseCost: 280, mult: 1.85 }
];

export const STAR_FORGE_TIERS = [
  { tier: 1, minSegment: 1, maxSegment: 4,  credits: 150, minerals: [10, 4, 0] },
  { tier: 2, minSegment: 5, maxSegment: 8,  credits: 350, minerals: [18, 10, 4] },
  { tier: 3, minSegment: 9, maxSegment: 12, credits: 650, minerals: [28, 16, 10] }
];

export function getSegmentRequirement(segmentNumber) {
  if (segmentNumber < 1 || segmentNumber > CONFIG.world.starForgeSegments) return null;
  const spec = STAR_FORGE_TIERS.find((t) => segmentNumber >= t.minSegment && segmentNumber <= t.maxSegment);
  return spec ? { tier: spec.tier, segment: segmentNumber, credits: spec.credits, minerals: [...spec.minerals] } : null;
}

export function getRefineryBonusMultiplier(segmentsBuilt = getConstructedSegments()) {
  return segmentsBuilt >= 8 ? 1.25 : 1.0;
}

export const CONTRACT_TEMPLATES = [
  { id: 'c_scan',  category: 'SURVEY RECON',        kind: 'sonar',   mineral: -1, target: 3,  reward: 220, bonusRes: [4, 1, 0], title: 'SURVEY RECON // SECTOR LIDAR',   desc: 'Deploy 3 TAB Sonar sweeps to chart deep ore veins.' },
  { id: 'c_wreck', category: 'SURVEY RECON',        kind: 'wreck',   mineral: -1, target: 1,  reward: 280, bonusRes: [6, 2, 0], title: 'SURVEY RECON // TITAN-IX SCAN',  desc: 'Infiltrate the TITAN-IX derelict hull.' },
  { id: 'c_ti',    category: 'BULK LOGISTICS',      kind: 'mine',    mineral: 0,  target: 15, reward: 260, bonusRes: [0, 2, 0], title: 'BULK LOGISTICS // TITANIUM HAUL', desc: 'Extract 15 units of Titanium ore into cargo.' },
  { id: 'c_he',    category: 'BULK LOGISTICS',      kind: 'mine',    mineral: 1,  target: 8,  reward: 320, bonusRes: [5, 0, 1], title: 'BULK LOGISTICS // HELIUM-3 QUOTA', desc: 'Harvest 8 units of Volatile Helium-3.' },
  { id: 'c_forge', category: 'BULK LOGISTICS',      kind: 'segment', mineral: -1, target: 1,  reward: 380, bonusRes: [6, 3, 1], title: 'BULK LOGISTICS // RING ASSEMBLY', desc: 'Construct 1 Star-Forge Ring segment.' },
  { id: 'c_drone', category: 'TRENCH PACIFICATION', kind: 'drone',   mineral: -1, target: 2,  reward: 420, bonusRes: [4, 2, 2], title: 'TRENCH PACIFICATION // DRONE PURGE', desc: 'Destroy 2 Abyssal Magnetar Defense Drones.' },
  { id: 'c_ae',    category: 'TRENCH PACIFICATION', kind: 'mine',    mineral: 2,  target: 5,  reward: 360, bonusRes: [4, 2, 0], title: 'TRENCH PACIFICATION // AETHER RAID', desc: 'Harvest 5 Aether Crystals in outer hazard belts.' }
];

export const ONBOARDING_TIPS = [
  { title: '6-DOF THRUST CHECK',       body: 'Apply WASD / SPACE / CTRL thrust for 1.5s cumulative to stabilize exit vector.' },
  { title: 'ATTITUDE MANEUVERING',     body: 'Rotate ship attitude by 45 degrees using MOUSE pitch/yaw or Q / E roll thrusters.' },
  { title: 'SHALLOW BELT LIDAR SCAN',  body: 'Press TAB to deploy a 3D Sonar Pulse and reveal high-yield Shallow Belt asteroids.' },
  { title: 'TITANIUM LASER EXTRACTION',body: 'Aim at glowing veins and hold F to extract at least 15 Titanium ore into cargo.' },
  { title: 'STAR-FORGE STATION DOCK',  body: 'Approach Central Orbital Station (<45m, <12 u/s) and press B to engage docking clamps.' }
];

export const FIELD_ADVISORY_MESSAGES = {
  cargoMass:  { tag: 'INERTIA ADVISORY',   text: 'Cargo Hold >75% capacity. Mass-coupled inertia increases stopping distance—feather braking thrust early.' },
  overheat:   { tag: 'THERMAL ADVISORY',   text: 'Reactor Heat >80%. Ease Boost / Mining Laser before 100% Emergency Vent triggers a 3.0s lockout.' },
  kelpNebula: { tag: 'SENSOR ADVISORY',    text: 'Entering Crystalline Kelp Nebula. Ionized dust reduces visibility and drains Capacitor (-1.5/s below Sonar LV2).' },
  magnetar:   { tag: 'HAZARD ADVISORY',    text: 'Abyssal Magnetar Trench detected. Inverse-square EM shear & autonomous Defense Drones active ahead.' }
};

export function defaultSeenAdvisories() {
  return { cargoMass: false, overheat: false, kelpNebula: false, magnetar: false };
}

export const SAVE_SCHEMA_VERSION = 2;

export const ORION_LORE_FRAGMENTS = [
  'ORION ARCHIVE 01: TITAN-IX reactor breach occurred 0.4s after Magnetar pulse alignment.',
  'ORION ARCHIVE 02: Cryo-Comet isotope trails carry unrefined Helium-3 from the outer rim.',
  'ORION ARCHIVE 03: Star-Forge Segment 8 stabilizes sector subspace harmonics across all buoys.'
];

export function coordToCellIndex(coord, cellSize = 120) {
  return Math.floor(coord / cellSize);
}

export function hashCellCoords(cx, cy, cz) {
  return `${cx}|${cy}|${cz}`;
}

export class SpatialHashGrid {
  constructor(cellSize = 120) {
    this.cellSize = cellSize;
    this.cells = new Map();
  }

  clear() {
    this.cells.clear();
  }

  insert(item, pos) {
    const cx = coordToCellIndex(pos.x, this.cellSize);
    const cy = coordToCellIndex(pos.y, this.cellSize);
    const cz = coordToCellIndex(pos.z, this.cellSize);
    const key = hashCellCoords(cx, cy, cz);
    let bucket = this.cells.get(key);
    if (!bucket) {
      bucket = [];
      this.cells.set(key, bucket);
    }
    bucket.push(item);
  }

  query3x3x3(pos, out = []) {
    out.length = 0;
    const cx0 = coordToCellIndex(pos.x, this.cellSize);
    const cy0 = coordToCellIndex(pos.y, this.cellSize);
    const cz0 = coordToCellIndex(pos.z, this.cellSize);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          const bucket = this.cells.get(hashCellCoords(cx0 + dx, cy0 + dy, cz0 + dz));
          if (!bucket) continue;
          for (let i = 0; i < bucket.length; i++) out.push(bucket[i]);
        }
      }
    }
    return out;
  }

  queryRadius(pos, radius, out = []) {
    out.length = 0;
    const minX = coordToCellIndex(pos.x - radius, this.cellSize);
    const maxX = coordToCellIndex(pos.x + radius, this.cellSize);
    const minY = coordToCellIndex(pos.y - radius, this.cellSize);
    const maxY = coordToCellIndex(pos.y + radius, this.cellSize);
    const minZ = coordToCellIndex(pos.z - radius, this.cellSize);
    const maxZ = coordToCellIndex(pos.z + radius, this.cellSize);
    for (let cx = minX; cx <= maxX; cx++) {
      for (let cy = minY; cy <= maxY; cy++) {
        for (let cz = minZ; cz <= maxZ; cz++) {
          const bucket = this.cells.get(hashCellCoords(cx, cy, cz));
          if (!bucket) continue;
          for (let i = 0; i < bucket.length; i++) out.push(bucket[i]);
        }
      }
    }
    return out;
  }
}

export function computeMagnetarCycleState(elapsedSec = 0) {
  const cyclePeriod = 45;
  const calmDuration = 25;
  const t = ((elapsedSec % cyclePeriod) + cyclePeriod) % cyclePeriod;
  if (t < calmDuration) {
    return {
      phase: 'CALM',
      shearMult: 0.25,
      aetherYieldMult: 2.0,
      remainingSec: Number((calmDuration - t).toFixed(2))
    };
  }
  return {
    phase: 'SURGE',
    shearMult: 1.65,
    aetherYieldMult: 1.0,
    remainingSec: Number((cyclePeriod - t).toFixed(2))
  };
}

export function computeCometTransitState(elapsedSec = 0) {
  const cyclePeriod = 55;
  const transitDuration = 22;
  const cycleIndex = Math.floor(Math.max(0, elapsedSec) / cyclePeriod);
  const t = ((elapsedSec % cyclePeriod) + cyclePeriod) % cyclePeriod;
  const active = t < transitDuration;
  const u = active ? t / transitDuration : 0;
  return {
    active,
    cycleIndex,
    progress: u,
    shedding: active && u > 0.08 && u < 0.92
  };
}

export function sanitizeCallsign(raw) {
  return (raw || '').toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 18) || 'CMDR-ASTRA';
}

export function defaultUpgrades() {
  return { thrust: 1, laser: 1, cargo: 1, sonar: 1, hull: 1 };
}

export function getUpgradeCost(baseCost, level) {
  return Math.round(baseCost * Math.pow(1.85, level - 1));
}

export function generateContracts(offset = 0) {
  const categories = ['SURVEY RECON', 'BULK LOGISTICS', 'TRENCH PACIFICATION'];
  return categories.map((cat, idx) => {
    const pool = CONTRACT_TEMPLATES.filter((t) => t.category === cat);
    const tpl = pool[(offset + idx + Math.floor(Math.random() * pool.length)) % pool.length] || CONTRACT_TEMPLATES[idx];
    return { ...tpl, bonusRes: [...(tpl.bonusRes || [0, 0, 0])], progress: 0, claimed: false };
  });
}

const isTouchDevice =
  typeof window !== 'undefined' &&
  (('ontouchstart' in window) || (navigator.maxTouchPoints > 0) || window.matchMedia('(pointer: coarse)').matches);

function sanitizeNumArray3(arr, fallback = [0, 0, 0]) {
  if (!Array.isArray(arr)) return [...fallback];
  return [0, 1, 2].map((i) => {
    const v = Number(arr[i]);
    return Number.isFinite(v) && v >= 0 ? Math.floor(v) : fallback[i];
  });
}

function sanitizeProfile(raw, cs) {
  const src = (raw && typeof raw === 'object') ? raw : {};
  const defUpg = defaultUpgrades();
  const upg = {};
  for (const k of Object.keys(defUpg)) {
    const val = Number(src.upgrades?.[k]);
    upg[k] = Number.isFinite(val) ? Math.max(1, Math.min(5, Math.floor(val))) : 1;
  }
  const vols = src.volumes && typeof src.volumes === 'object' ? src.volumes : {};
  const clamp01 = (v, d) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : d;
  };
  return {
    callsign: sanitizeCallsign(src.callsign || cs),
    shipClass: (src.shipClass && SHIP_CLASSES[src.shipClass]) ? src.shipClass : 'vanguard',
    forgePoints: Number.isFinite(Number(src.forgePoints)) ? Math.max(0, Number(src.forgePoints)) : 0,
    deposited: sanitizeNumArray3(src.deposited),
    cargo: sanitizeNumArray3(src.cargo),
    ancientShards: Number.isFinite(Number(src.ancientShards)) ? Math.max(0, Math.floor(Number(src.ancientShards))) : 0,
    credits: Number.isFinite(Number(src.credits)) ? Math.max(0, Math.floor(Number(src.credits))) : 0,
    upgrades: upg,
    repairKits: Number.isFinite(Number(src.repairKits)) ? Math.max(0, Math.floor(Number(src.repairKits))) : 1,
    thrusterTrail: (src.thrusterTrail && TRAIL_COLORS[src.thrusterTrail]) ? src.thrusterTrail : 'amber',
    tourCompleted: Boolean(src.tourCompleted),
    tourStep: Number.isFinite(Number(src.tourStep)) ? Math.max(0, Math.floor(Number(src.tourStep))) : 0,
    contracts: Array.isArray(src.contracts) && src.contracts.length === 3
      ? src.contracts.map((c, idx) => {
          const tpl = CONTRACT_TEMPLATES.find((t) => t.id === c?.id) || CONTRACT_TEMPLATES[idx];
          return {
            ...tpl,
            bonusRes: [...(tpl.bonusRes || [0, 0, 0])],
            progress: Number.isFinite(Number(c?.progress)) ? Math.max(0, Math.min(tpl.target, Math.floor(Number(c.progress)))) : 0,
            claimed: Boolean(c?.claimed)
          };
        })
      : generateContracts(0),
    safeSorties: Number.isFinite(Number(src.safeSorties)) ? Math.max(0, Math.floor(Number(src.safeSorties))) : 0,
    seenAdvisories: {
      ...defaultSeenAdvisories(),
      ...(src.seenAdvisories && typeof src.seenAdvisories === 'object'
        ? {
            cargoMass: Boolean(src.seenAdvisories.cargoMass),
            overheat: Boolean(src.seenAdvisories.overheat),
            kelpNebula: Boolean(src.seenAdvisories.kelpNebula),
            magnetar: Boolean(src.seenAdvisories.magnetar)
          }
        : {})
    },
    volumes: {
      master: clamp01(vols.master, 0.8),
      thrusters: clamp01(vols.thrusters, 0.75),
      sfx: clamp01(vols.sfx, 0.85)
    },
    audioEnabled: typeof src.audioEnabled === 'boolean' ? src.audioEnabled : true,
    reducedMotion: Boolean(src.reducedMotion),
    loreDiscovered: Array.isArray(src.loreDiscovered)
      ? src.loreDiscovered.filter((n) => Number.isInteger(n) && n >= 0 && n < ORION_LORE_FRAGMENTS.length)
      : [],
    quality: (src.quality && CONFIG.qualityPresets[src.quality]) ? src.quality : 'high',
    updatedAt: Number.isFinite(Number(src.updatedAt)) ? Number(src.updatedAt) : Date.now()
  };
}

export function migrateSaveStore(parsed) {
  const store = { schemaVersion: SAVE_SCHEMA_VERSION, activePilot: 'CMDR-ASTRA', profiles: {} };
  if (!parsed || typeof parsed !== 'object') return store;

  const rawProfiles = (parsed.profiles && typeof parsed.profiles === 'object' && !Array.isArray(parsed.profiles))
    ? parsed.profiles
    : {};
  for (const [k, v] of Object.entries(rawProfiles)) {
    const cs = sanitizeCallsign(k);
    store.profiles[cs] = sanitizeProfile(v, cs);
  }
  store.activePilot = sanitizeCallsign(parsed.activePilot || Object.keys(store.profiles)[0] || 'CMDR-ASTRA');
  return store;
}

export function readStorageStore() {
  const fallback = { schemaVersion: SAVE_SCHEMA_VERSION, activePilot: 'CMDR-ASTRA', profiles: {} };
  try {
    const ls = globalThis.localStorage;
    if (!ls) return fallback;
    const rawSave = ls.getItem(CONFIG.storage.saveKey);
    if (rawSave) {
      const parsed = JSON.parse(rawSave);
      return migrateSaveStore(parsed);
    }
    const legacyProfs = ls.getItem(CONFIG.storage.legacyProfilesKey);
    const legacyActive = ls.getItem(CONFIG.storage.legacyActivePilotKey);
    if (legacyProfs || legacyActive) {
      const parsedLegacy = {
        schemaVersion: 1,
        activePilot: legacyActive || 'CMDR-ASTRA',
        profiles: legacyProfs ? JSON.parse(legacyProfs) : {}
      };
      return migrateSaveStore(parsedLegacy);
    }
  } catch {
    return fallback;
  }
  return fallback;
}

// Load unified save object from 'astrolith_save_v1' (migrating legacy keys if present)
let saveStore = readStorageStore();

const initProf = saveStore.profiles[saveStore.activePilot] || null;

export const STATE = {
  playing: false,
  launching: false,
  paused: false,
  drydockOpen: false,
  manualOpen: false,
  controlsOpen: false,
  touchMode: isTouchDevice,
  launchProgress: 0,
  callsign: saveStore.activePilot,
  shipClass: (initProf?.shipClass && SHIP_CLASSES[initProf.shipClass]) ? initProf.shipClass : 'vanguard',
  floodLightOn: true,
  hull: 100,
  maxHull: 100,
  shield: 80,
  maxShield: 80,
  shieldRegenDelayTimer: 0,
  shieldFlashTimer: 0,
  shieldRegenerating: false,
  energy: 100,
  maxEnergy: 100,
  energyRegen: 14,
  heat: 0,
  thermalLockout: false,
  thermalLockoutTimer: 0,
  thermalWarned: false,
  weaponCooldown: 0,
  pulseFiring: false,
  droneThreatActive: false,
  droneThreatAngle: 0,
  lockedDroneInfo: null,
  ancientShards: typeof initProf?.ancientShards === 'number' ? initProf.ancientShards : 0,
  flightAssist: true,
  currentMass: 10,
  currentRegion: 'OPEN_SPACE',
  magnetarShearRatio: 0,
  telemetryTuning: false,
  tuning: { ...PHYSICS_DEFAULTS },
  telemetry: {
    twr: 0,
    accelMag: 0,
    capNetRate: 0,
    magnetarForce: 0
  },
  dockingVisits: 0,
  marketRates: [1, 1, 1],
  cargo: initProf?.cargo ? [...initProf.cargo] : [0, 0, 0],
  deposited: initProf?.deposited ? [...initProf.deposited] : [0, 0, 0],
  credits: typeof initProf?.credits === 'number' ? initProf.credits : 0,
  upgrades: initProf?.upgrades ? { ...defaultUpgrades(), ...initProf.upgrades } : defaultUpgrades(),
  repairKits: typeof initProf?.repairKits === 'number' ? initProf.repairKits : 1,
  thrusterTrail: (initProf?.thrusterTrail && TRAIL_COLORS[initProf.thrusterTrail]) ? initProf.thrusterTrail : 'amber',
  tourCompleted: Boolean(initProf?.tourCompleted),
  tourStep: typeof initProf?.tourStep === 'number' ? initProf.tourStep : 0,
  safeSorties: typeof initProf?.safeSorties === 'number' ? initProf.safeSorties : 0,
  sortieActive: false,
  seenAdvisories: initProf?.seenAdvisories ? { ...defaultSeenAdvisories(), ...initProf.seenAdvisories } : defaultSeenAdvisories(),
  contracts: Array.isArray(initProf?.contracts) && initProf.contracts.length === 3
    ? initProf.contracts.map((c, idx) => ({ ...(CONTRACT_TEMPLATES.find((t) => t.id === c?.id) || CONTRACT_TEMPLATES[idx]), ...c }))
    : generateContracts(0),
  volumes: initProf?.volumes
    ? { master: 0.8, thrusters: 0.75, sfx: 0.85, ...initProf.volumes }
    : { master: 0.8, thrusters: 0.75, sfx: 0.85 },
  audioEnabled: initProf && typeof initProf.audioEnabled === 'boolean' ? initProf.audioEnabled : true,
  reducedMotion: Boolean(initProf?.reducedMotion),
  loreDiscovered: Array.isArray(initProf?.loreDiscovered) ? [...initProf.loreDiscovered] : [],
  magnetarCycle: computeMagnetarCycleState(0),
  blackBoxIndex: 0,
  blackBoxCooldown: 0,
  forgePoints: typeof initProf?.forgePoints === 'number' ? initProf.forgePoints : 0,
  constructedSegments: 0,
  autoQuality: true,
  quality: initProf?.quality || 'high',
  appliedDpr: 1,
  avgFrameMs: 16.6,
  fps: 60,
  overBudgetCount: 0,
  lastScalerEval: performance.now(),
  bootTime: performance.now(),
  thrustLevel: 1,
  scannerLevel: 1,
  shieldLevel: 1,
  cargoCapacity: 120,
  scannerRange: 315,
  velocity: new THREE.Vector3(),
  angVel: new THREE.Vector3(),
  keys: Object.create(null),
  mouseDeltaX: 0,
  mouseDeltaY: 0,
  draggingLook: false,
  miningActive: false,
  sonarRadius: -9999,
  sonarCooldown: 0,
  scanHighlight: 0,
  dockAutoSuppressed: false,
  thrustAccumTime: 0,
  rotAccumRad: 0,
  tourTitanium: 0,
  damageFlash: 0,
  shake: 0,
  touch: { surge: 0, strafe: 0, yaw: 0, pitch: 0, vertical: 0, roll: 0, boost: false, mine: false }
};

export const SCRATCH = {
  fwd: new THREE.Vector3(),
  right: new THREE.Vector3(),
  up: new THREE.Vector3(),
  thrust: new THREE.Vector3(),
  qPitch: new THREE.Quaternion(),
  qYaw: new THREE.Quaternion(),
  qRoll: new THREE.Quaternion(),
  rotQuat: new THREE.Quaternion(),
  invQuat: new THREE.Quaternion(),
  velLocal: new THREE.Vector3(),
  axisX: new THREE.Vector3(1, 0, 0),
  axisY: new THREE.Vector3(0, 1, 0),
  axisZ: new THREE.Vector3(0, 0, 1),
  mat4: new THREE.Matrix4(),
  invShipMat: new THREE.Matrix4(),
  menuLookMat: new THREE.Matrix4(),
  menuCamWorld: new THREE.Vector3(),
  menuCamQuat: new THREE.Quaternion(),
  launchStartPos: new THREE.Vector3(),
  launchStartQuat: new THREE.Quaternion(),
  zeroVec: new THREE.Vector3(0, 0, 0),
  idQuat: new THREE.Quaternion(),
  scaleVec: new THREE.Vector3(),
  toCenter: new THREE.Vector3(),
  rayOrigin: new THREE.Vector3(),
  rayDir: new THREE.Vector3(),
  hitPoint: new THREE.Vector3(),
  emitterWorld: new THREE.Vector3(),
  tractorOrigin: new THREE.Vector3(),
  localShip: new THREE.Vector3(),
  localNormal: new THREE.Vector3(),
  worldNormal: new THREE.Vector3(),
  wpProj: new THREE.Vector3(),
  radarLocal: new THREE.Vector3(),
  navCamLocal: new THREE.Vector3(),
  euler: new THREE.Euler(),
  color: new THREE.Color(),
  frustum: new THREE.Frustum(),
  projScreenMat: new THREE.Matrix4(),
  cullSphere: new THREE.Sphere(),
  orbitVec: new THREE.Vector3(),
  tangVec: new THREE.Vector3(),
  cometPos: new THREE.Vector3(),
  beaconPos: new THREE.Vector3(),
  projPos: new THREE.Vector3(),
  projVel: new THREE.Vector3(),
  steer: new THREE.Vector3(),
  targetDir: new THREE.Vector3(),
  leadPos: new THREE.Vector3(),
  dummy: new THREE.Object3D()
};

// Event-driven listener registry
const listeners = new Set();

export function subscribeState(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function emitStateChange(type, payload = {}) {
  for (const fn of listeners) {
    try { fn(type, payload, STATE); } catch {}
  }
}

export function getPilotProfiles() {
  return saveStore.profiles;
}

export function getCargoWeight(cargo = STATE.cargo) {
  const raw =
    cargo[0] * MINERAL_TYPES[0].cargoWeight +
    cargo[1] * MINERAL_TYPES[1].cargoWeight +
    cargo[2] * MINERAL_TYPES[2].cargoWeight;
  return Number(raw.toFixed(4));
}

export function getCargoTotal(cargo = STATE.cargo) {
  return getCargoWeight(cargo);
}

export function computeShipMass(shipClassKey = STATE.shipClass, cargo = STATE.cargo) {
  const cls = SHIP_CLASSES[shipClassKey] || SHIP_CLASSES.vanguard;
  const hullMass = cls.hullMass || 10;
  return Number((hullMass + getCargoWeight(cargo) * 0.25).toFixed(4));
}

export function computeCollisionDamage(vRel, hullLevel = 1) {
  if (vRel <= CONFIG.physics.damageVelThreshold) return 0;
  const mitigation = Math.max(0.1, 1 - 0.1 * hullLevel);
  return Math.round(0.65 * Math.pow(vRel - CONFIG.physics.damageVelThreshold, 1.4) * mitigation);
}

export function applyEmergencyRecoveryPenalty(cargo = STATE.cargo) {
  const lost = [0, 0, 0];
  const remaining = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    const qty = Math.max(0, Math.floor(cargo[i] || 0));
    const forfeited = Math.round(qty * 0.35);
    lost[i] = forfeited;
    remaining[i] = Math.max(0, qty - forfeited);
  }
  return { lost, remaining };
}

export function computeThermalStep({ heat = 0, thermalLockout = false, thermalLockoutTimer = 0, heatRate = 0, dt = 0 }) {
  const prevHeat = Math.max(0, Math.min(100, heat));
  let nextLockout = Boolean(thermalLockout);
  let nextTimer = Math.max(0, thermalLockoutTimer - dt);
  const effectiveRate = nextLockout ? -18.0 : heatRate;
  let nextHeat = Math.max(0, Math.min(100, prevHeat + effectiveRate * dt));
  let triggeredLockout = false;

  if (!nextLockout && nextHeat >= 100) {
    nextHeat = 100;
    nextLockout = true;
    nextTimer = 3.0;
    triggeredLockout = true;
  } else if (nextLockout && nextTimer <= 0 && nextHeat < 50) {
    nextLockout = false;
    nextTimer = 0;
  }

  const crossedWarning = prevHeat <= 85 && nextHeat > 85;
  return {
    heat: Number(nextHeat.toFixed(4)),
    thermalLockout: nextLockout,
    thermalLockoutTimer: Number(nextTimer.toFixed(4)),
    crossedWarning,
    triggeredLockout
  };
}

export function computeMiningDistanceAttenuation(dist, miningLevel = 1) {
  const optimalRange = 65 + 10 * miningLevel;
  if (dist <= optimalRange) return 1.0;
  const falloffSpan = 55;
  return Math.max(0, Number((1 - (dist - optimalRange) / falloffSpan).toFixed(4)));
}

export function computeMiningYieldPerSec(baseRate, shipMiningMult, miningLevel, dist) {
  const atten = computeMiningDistanceAttenuation(dist, miningLevel);
  return baseRate * shipMiningMult * (1 + 0.25 * (miningLevel - 1)) * atten;
}

export function computeMagnetarShearForce(dist, kMag = CONFIG.world.magnetarK) {
  return kMag / (dist * dist + 25);
}

export function computeMagnetarHullDrain(hullLevel = 1) {
  return 4.5 * Math.max(0.1, 1 - 0.12 * hullLevel);
}

export function computeShieldMax(shipClassKey = STATE.shipClass, hullLevel = 1) {
  const cls = SHIP_CLASSES[shipClassKey] || SHIP_CLASSES.vanguard;
  const baseShield = cls.baseShield ?? 80;
  return Math.round(baseShield * (1 + 0.25 * (Math.max(1, hullLevel) - 1)));
}

export function applyShieldedDamage(stateObj, rawDamage) {
  if (!stateObj || rawDamage <= 0) {
    return { shieldAbsorbed: 0, hullDamage: 0 };
  }
  stateObj.shieldRegenDelayTimer = CONFIG.combat.shieldRegenDelay;
  const curShield = Math.max(0, stateObj.shield || 0);
  const shieldAbsorbed = Math.min(curShield, rawDamage);
  stateObj.shield = Math.max(0, curShield - shieldAbsorbed);
  const hullDamage = Math.max(0, rawDamage - shieldAbsorbed);
  if (hullDamage > 0) {
    stateObj.hull = Math.max(0, (stateObj.hull || 0) - hullDamage);
  }
  if (shieldAbsorbed > 0) {
    stateObj.shieldFlashTimer = 0.25;
  }
  return { shieldAbsorbed, hullDamage };
}

export function computeShieldRegenStep({
  shield = 0,
  maxShield = 80,
  energy = 0,
  maxEnergy = 100,
  regenDelayTimer = 0,
  dt = 0
}) {
  const nextDelay = Math.max(0, regenDelayTimer - dt);
  const capPct = (energy / Math.max(1, maxEnergy)) * 100;
  if (dt <= 0 || nextDelay > 0 || shield >= maxShield || capPct <= CONFIG.combat.shieldRegenMinCapPct) {
    return {
      shield,
      energy,
      regenDelayTimer: nextDelay,
      regenerating: false,
      capDrawRate: 0
    };
  }
  const spGain = Math.min(maxShield - shield, CONFIG.combat.shieldRegenRate * dt);
  const effectiveDt = spGain / CONFIG.combat.shieldRegenRate;
  const capDraw = Math.min(energy, CONFIG.combat.shieldRegenCapDraw * effectiveDt);
  return {
    shield: Number(Math.min(maxShield, shield + spGain).toFixed(4)),
    energy: Number(Math.max(0, energy - capDraw).toFixed(4)),
    regenDelayTimer: nextDelay,
    regenerating: spGain > 0,
    capDrawRate: spGain > 0 ? CONFIG.combat.shieldRegenCapDraw : 0
  };
}

export function computePulseBoltDamage(laserLevel = 1) {
  return Number((CONFIG.combat.pulseBaseDamage * (1 + 0.2 * (Math.max(1, laserLevel) - 1))).toFixed(4));
}

export function tryConsumePulseShot(stateObj) {
  if (!stateObj || stateObj.thermalLockout) {
    return { fired: false, reason: 'THERMAL_LOCKOUT', damage: 0 };
  }
  if ((stateObj.weaponCooldown || 0) > 0) {
    return { fired: false, reason: 'COOLDOWN', damage: 0 };
  }
  if ((stateObj.energy || 0) < CONFIG.combat.pulseCost) {
    return { fired: false, reason: 'LOW_CAPACITOR', damage: 0 };
  }
  stateObj.energy = Math.max(0, stateObj.energy - CONFIG.combat.pulseCost);
  const nextHeat = Math.min(100, (stateObj.heat || 0) + CONFIG.combat.pulseHeat);
  stateObj.heat = nextHeat;
  let triggeredLockout = false;
  if (nextHeat >= 100) {
    stateObj.thermalLockout = true;
    stateObj.thermalLockoutTimer = 3.0;
    triggeredLockout = true;
  }
  stateObj.weaponCooldown = CONFIG.combat.pulseCooldown;
  const dmg = computePulseBoltDamage(stateObj.upgrades?.laser || 1);
  return { fired: true, damage: dmg, triggeredLockout };
}

export function computeMarketRates(visitIndex = 0) {
  if (visitIndex <= 0) return [1, 1, 1];
  return [0, 1, 2].map((idx) => Number((1 + 0.10 * Math.sin(visitIndex * 1.618 + idx * 2.094)).toFixed(4)));
}

export function advanceStationMarket() {
  STATE.dockingVisits = (STATE.dockingVisits || 0) + 1;
  STATE.marketRates = computeMarketRates(STATE.dockingVisits);
  return STATE.marketRates;
}

export function detectSectorRegion(pos) {
  if (!pos) return 'OPEN_SPACE';
  if (pos.distanceTo(CONFIG.world.magnetarPos) <= CONFIG.world.magnetarRadius) return 'MAGNETAR_TRENCH';
  if (pos.distanceTo(CONFIG.world.kelpNebulaPos) <= CONFIG.world.kelpNebulaRadius) return 'KELP_NEBULA';
  if (pos.distanceTo(CONFIG.world.starForgePos) <= 95) return 'STAR_FORGE';
  if (pos.distanceTo(CONFIG.world.graveyardPos) <= CONFIG.world.graveyardRadius) return 'DERELICT_GRAVEYARD';
  return 'OPEN_SPACE';
}

export function addCargo(typeIndex, amount = 1) {
  const mineral = MINERAL_TYPES[typeIndex];
  const req = Math.floor(amount);
  if (!mineral || req <= 0) {
    const used = getCargoWeight();
    return { added: 0, clamped: false, weightUsed: used, remainingCapacity: Math.max(0, STATE.cargoCapacity - used) };
  }
  const usedBefore = getCargoWeight();
  const remaining = Math.max(0, STATE.cargoCapacity - usedBefore);
  const maxAddable = Math.floor((remaining + 1e-9) / mineral.cargoWeight);
  const added = Math.max(0, Math.min(req, maxAddable));
  if (added > 0) {
    STATE.cargo[typeIndex] += added;
    STATE.currentMass = computeShipMass();
  }
  const usedAfter = getCargoWeight();
  return {
    added,
    clamped: added < req,
    weightUsed: usedAfter,
    remainingCapacity: Math.max(0, Number((STATE.cargoCapacity - usedAfter).toFixed(4)))
  };
}

export function selectShipClass(classKey) {
  const cls = SHIP_CLASSES[classKey];
  if (!cls) return null;
  STATE.shipClass = classKey;
  recomputeProgression(false);
  STATE.hull = STATE.maxHull;
  STATE.shield = STATE.maxShield;
  STATE.shieldRegenDelayTimer = 0;
  STATE.shieldFlashTimer = 0;
  return cls;
}

export function resetStateForTest(callsign = 'CMDR-ASTRA') {
  saveStore = readStorageStore();
  STATE.playing = false;
  STATE.launching = false;
  STATE.paused = false;
  STATE.drydockOpen = false;
  STATE.manualOpen = false;
  STATE.controlsOpen = false;
  STATE.callsign = sanitizeCallsign(callsign);
  STATE.shipClass = 'vanguard';
  STATE.forgePoints = 0;
  STATE.constructedSegments = 0;
  STATE.deposited = [0, 0, 0];
  STATE.cargo = [0, 0, 0];
  STATE.ancientShards = 0;
  STATE.credits = 0;
  STATE.upgrades = defaultUpgrades();
  STATE.repairKits = 1;
  STATE.thrusterTrail = 'amber';
  STATE.tourCompleted = false;
  STATE.tourStep = 0;
  STATE.thrustAccumTime = 0;
  STATE.rotAccumRad = 0;
  STATE.tourTitanium = 0;
  STATE.safeSorties = 0;
  STATE.sortieActive = false;
  STATE.seenAdvisories = defaultSeenAdvisories();
  STATE.contracts = generateContracts(0);
  STATE.heat = 0;
  STATE.thermalLockout = false;
  STATE.thermalLockoutTimer = 0;
  STATE.thermalWarned = false;
  STATE.weaponCooldown = 0;
  STATE.pulseFiring = false;
  STATE.shieldRegenDelayTimer = 0;
  STATE.shieldFlashTimer = 0;
  STATE.shieldRegenerating = false;
  STATE.droneThreatActive = false;
  STATE.lockedDroneInfo = null;
  STATE.flightAssist = true;
  STATE.dockingVisits = 0;
  STATE.marketRates = [1, 1, 1];
  STATE.currentRegion = 'OPEN_SPACE';
  STATE.magnetarShearRatio = 0;
  STATE.magnetarCycle = computeMagnetarCycleState(0);
  STATE.reducedMotion = false;
  STATE.loreDiscovered = [];
  STATE.blackBoxIndex = 0;
  STATE.blackBoxCooldown = 0;
  STATE.telemetryTuning = false;
  STATE.tuning = { ...PHYSICS_DEFAULTS };
  STATE.telemetry = { twr: 0, accelMag: 0, capNetRate: 0, magnetarForce: 0 };
  recomputeProgression(false);
  STATE.hull = STATE.maxHull;
  STATE.shield = STATE.maxShield;
  STATE.energy = STATE.maxEnergy;
}

export function getMaxForgePoints() {
  return CONFIG.world.starForgeSegments * CONFIG.world.pointsPerSegment;
}

export function getConstructedSegments() {
  const maxPts = getMaxForgePoints();
  return Math.floor(Math.min(maxPts, STATE.forgePoints) / CONFIG.world.pointsPerSegment);
}

export function getStarForgeProgressPct() {
  const maxPts = getMaxForgePoints();
  return Math.min(100, Math.round((STATE.forgePoints / maxPts) * 100));
}

export function persistProfiles() {
  try {
    const cs = sanitizeCallsign(STATE.callsign);
    STATE.callsign = cs;
    saveStore.schemaVersion = SAVE_SCHEMA_VERSION;
    saveStore.activePilot = cs;
    saveStore.profiles[cs] = {
      callsign: cs,
      shipClass: STATE.shipClass,
      forgePoints: STATE.forgePoints,
      deposited: [...STATE.deposited],
      cargo: [...STATE.cargo],
      ancientShards: STATE.ancientShards || 0,
      credits: STATE.credits,
      upgrades: { ...STATE.upgrades },
      repairKits: STATE.repairKits,
      thrusterTrail: STATE.thrusterTrail,
      tourCompleted: STATE.tourCompleted,
      tourStep: STATE.tourStep,
      safeSorties: STATE.safeSorties || 0,
      seenAdvisories: { ...STATE.seenAdvisories },
      contracts: STATE.contracts.map((c) => ({ ...c })),
      volumes: { ...STATE.volumes },
      audioEnabled: STATE.audioEnabled,
      reducedMotion: Boolean(STATE.reducedMotion),
      loreDiscovered: [...(STATE.loreDiscovered || [])],
      quality: STATE.quality,
      updatedAt: Date.now()
    };
    const ls = globalThis.localStorage;
    if (!ls) return;
    try {
      ls.setItem(CONFIG.storage.saveKey, JSON.stringify(saveStore));
    } catch {
      // QuotaExceeded recovery: prune oldest non-active profiles and retry once
      const otherKeys = Object.keys(saveStore.profiles).filter((k) => k !== cs);
      if (otherKeys.length > 0) {
        otherKeys.sort((a, b) => (saveStore.profiles[a].updatedAt || 0) - (saveStore.profiles[b].updatedAt || 0));
        for (const oldKey of otherKeys) {
          delete saveStore.profiles[oldKey];
          try {
            ls.setItem(CONFIG.storage.saveKey, JSON.stringify(saveStore));
            return;
          } catch {}
        }
      }
    }
  } catch {}
}

export function recomputeProgression(announce = false) {
  const prevBuilt = STATE.constructedSegments;
  const constructed = getConstructedSegments();
  const cls = SHIP_CLASSES[STATE.shipClass] || SHIP_CLASSES.vanguard;
  const u = STATE.upgrades;

  STATE.constructedSegments = constructed;
  STATE.thrustLevel = u.thrust + Math.floor(constructed / 2);
  STATE.scannerLevel = u.sonar + Math.floor((constructed + 1) / 2);
  STATE.shieldLevel = u.hull + Math.floor(constructed / 3);
  STATE.maxHull = cls.baseHull + (u.hull - 1) * 45 + Math.floor(constructed / 3) * 35;
  STATE.hull = Math.min(STATE.maxHull, STATE.hull);
  STATE.maxShield = computeShieldMax(STATE.shipClass, u.hull);
  STATE.shield = Math.min(STATE.maxShield, STATE.shield);
  STATE.cargoCapacity = cls.baseCargo + (u.cargo - 1) * 60 + constructed * 6;
  STATE.scannerRange = 260 + cls.scannerBonus + (u.sonar - 1) * 75 + Math.floor((constructed + 1) / 2) * 40;
  STATE.maxEnergy = 100 + constructed * 12 + (u.thrust - 1) * 10;
  const rCapBase = STATE.tuning?.energyRegenBase ?? PHYSICS_DEFAULTS.energyRegenBase;
  STATE.energyRegen = rCapBase + constructed * 1.8 + (u.thrust - 1) * 2.2;
  STATE.currentMass = computeShipMass(STATE.shipClass, STATE.cargo);

  emitStateChange('progression', { constructed, prevBuilt, announce });

  if (announce && constructed > prevBuilt) {
    STATE.hull = STATE.maxHull;
    advanceContract('segment', 1);
    emitStateChange('segmentBuilt', { constructed, total: CONFIG.world.starForgeSegments });
    emitStateChange('toast', {
      message: constructed >= CONFIG.world.starForgeSegments
        ? 'STAR-FORGE RING 100% OPERATIONAL!'
        : `STAR-FORGE RING SEGMENT ${constructed}/${CONFIG.world.starForgeSegments} CONSTRUCTED!`
    });
  }
  emitStateChange('hudUpdate');
}

export function getContractStreakMultiplier(safeSorties = STATE.safeSorties) {
  return (safeSorties || 0) >= 3 ? 1.15 : 1.0;
}

export function recordSafeDockingSortie() {
  if (!STATE.sortieActive) return STATE.safeSorties || 0;
  STATE.sortieActive = false;
  STATE.safeSorties = (STATE.safeSorties || 0) + 1;
  persistProfiles();
  if (STATE.safeSorties === 3) {
    emitStateChange('toast', { message: '3 SAFE SORTIES ACHIEVED — +15% CONTRACT STREAK BONUS ACTIVE' });
  }
  return STATE.safeSorties;
}

export function advanceContract(kind, amount = 1, mineral = -1) {
  let changed = false;
  for (let i = 0; i < STATE.contracts.length; i++) {
    const c = STATE.contracts[i];
    if (c.kind !== kind || (kind === 'mine' && c.mineral !== mineral)) continue;
    if (c.progress >= c.target) continue;
    const prev = c.progress;
    c.progress = Math.min(c.target, c.progress + amount);
    changed = true;
    if (prev < c.target && c.progress >= c.target) {
      emitStateChange('contractReady', { index: i, title: c.title });
      emitStateChange('toast', { message: `CONTRACT COMPLETE (CLAIM @ STATION): ${c.title}` });
    }
  }
  if (changed) {
    persistProfiles();
    emitStateChange('hudUpdate');
  }
}

export function claimContract(index) {
  const c = STATE.contracts?.[index];
  if (!c || c.progress < c.target) {
    return { claimed: false, creditsAwarded: 0, resourcesAwarded: [0, 0, 0] };
  }
  const streakMult = getContractStreakMultiplier();
  const creditsAwarded = Math.round(c.reward * streakMult);
  STATE.credits += creditsAwarded;

  const bonusRes = Array.isArray(c.bonusRes) ? c.bonusRes : [0, 0, 0];
  const resourcesAwarded = [0, 0, 0];
  for (let t = 0; t < 3; t++) {
    const amt = bonusRes[t] || 0;
    if (amt > 0) {
      const addRes = addCargo(t, amt);
      resourcesAwarded[t] = addRes.added;
    }
  }

  // Replace completed slot with another template from the same category
  const cat = c.category || 'SURVEY RECON';
  const sameCatPool = CONTRACT_TEMPLATES.filter((t) => t.category === cat && t.id !== c.id);
  const nextTpl = sameCatPool.length
    ? sameCatPool[Math.floor(Math.random() * sameCatPool.length)]
    : CONTRACT_TEMPLATES.find((t) => t.id === c.id) || CONTRACT_TEMPLATES[0];
  STATE.contracts[index] = {
    ...nextTpl,
    bonusRes: [...(nextTpl.bonusRes || [0, 0, 0])],
    progress: 0,
    claimed: false
  };

  persistProfiles();
  emitStateChange('contractComplete', { title: c.title, reward: creditsAwarded, streakMult });
  emitStateChange('hudUpdate');
  emitStateChange('toast', {
    message: streakMult > 1
      ? `CLAIMED ${c.title}: +${creditsAwarded} CR (+15% STREAK)`
      : `CLAIMED ${c.title}: +${creditsAwarded} CR`
  });
  return { claimed: true, creditsAwarded, resourcesAwarded, streakMult };
}

export function rotateContracts() {
  STATE.contracts = generateContracts(Math.floor(Math.random() * 6));
  persistProfiles();
  emitStateChange('hudUpdate');
}

export function loadPilotProfile(callsignRaw) {
  const cs = sanitizeCallsign(callsignRaw);
  const prof = saveStore.profiles[cs];
  if (!prof) return false;
  STATE.callsign = cs;
  saveStore.activePilot = cs;
  STATE.shipClass = (prof.shipClass && SHIP_CLASSES[prof.shipClass]) ? prof.shipClass : 'vanguard';
  STATE.forgePoints = typeof prof.forgePoints === 'number' ? prof.forgePoints : 0;
  STATE.constructedSegments = getConstructedSegments();
  STATE.deposited = prof.deposited ? [...prof.deposited] : [0, 0, 0];
  STATE.cargo = prof.cargo ? [...prof.cargo] : [0, 0, 0];
  STATE.ancientShards = typeof prof.ancientShards === 'number' ? prof.ancientShards : 0;
  STATE.credits = typeof prof.credits === 'number' ? prof.credits : 0;
  STATE.upgrades = prof.upgrades ? { ...defaultUpgrades(), ...prof.upgrades } : defaultUpgrades();
  STATE.repairKits = typeof prof.repairKits === 'number' ? prof.repairKits : 1;
  STATE.thrusterTrail = (prof.thrusterTrail && TRAIL_COLORS[prof.thrusterTrail]) ? prof.thrusterTrail : 'amber';
  STATE.tourCompleted = Boolean(prof.tourCompleted);
  STATE.tourStep = typeof prof.tourStep === 'number' ? prof.tourStep : 0;
  STATE.safeSorties = typeof prof.safeSorties === 'number' ? prof.safeSorties : 0;
  STATE.seenAdvisories = prof.seenAdvisories ? { ...defaultSeenAdvisories(), ...prof.seenAdvisories } : defaultSeenAdvisories();
  STATE.contracts = Array.isArray(prof.contracts) && prof.contracts.length === 3
    ? prof.contracts.map((c, idx) => ({ ...(CONTRACT_TEMPLATES.find((t) => t.id === c?.id) || CONTRACT_TEMPLATES[idx]), ...c }))
    : generateContracts(0);
  STATE.volumes = prof.volumes
    ? { master: 0.8, thrusters: 0.75, sfx: 0.85, ...prof.volumes }
    : { master: 0.8, thrusters: 0.75, sfx: 0.85 };
  STATE.audioEnabled = typeof prof.audioEnabled === 'boolean' ? prof.audioEnabled : true;
  STATE.reducedMotion = Boolean(prof.reducedMotion);
  STATE.loreDiscovered = Array.isArray(prof.loreDiscovered) ? [...prof.loreDiscovered] : [];
  if (prof.quality) STATE.quality = prof.quality;

  recomputeProgression(false);
  STATE.hull = STATE.maxHull;
  STATE.shield = STATE.maxShield;
  emitStateChange('profileLoaded', { callsign: cs, quality: prof.quality });
  emitStateChange('toast', { message: `LOADED PROFILE: ${cs}` });
  return true;
}

export function createNewPilotProfile(callsignRaw) {
  const cs = sanitizeCallsign(callsignRaw);
  STATE.callsign = cs;
  STATE.forgePoints = 0;
  STATE.constructedSegments = 0;
  STATE.deposited = [0, 0, 0];
  STATE.cargo = [0, 0, 0];
  STATE.ancientShards = 0;
  STATE.credits = 0;
  STATE.upgrades = defaultUpgrades();
  STATE.repairKits = 1;
  STATE.thrusterTrail = 'amber';
  STATE.tourCompleted = false;
  STATE.tourStep = 0;
  STATE.thrustAccumTime = 0;
  STATE.rotAccumRad = 0;
  STATE.tourTitanium = 0;
  STATE.safeSorties = 0;
  STATE.sortieActive = false;
  STATE.seenAdvisories = defaultSeenAdvisories();
  STATE.loreDiscovered = [];
  STATE.contracts = generateContracts(1);
  recomputeProgression(false);
  STATE.hull = STATE.maxHull;
  STATE.shield = STATE.maxShield;
  persistProfiles();
  emitStateChange('profileCreated', { callsign: cs });
  emitStateChange('toast', { message: `COMMISSIONED PILOT: ${cs}` });
  return cs;
}

export function resetPilotProfile(callsignRaw) {
  const cs = sanitizeCallsign(callsignRaw);
  delete saveStore.profiles[cs];
  try {
    const ls = globalThis.localStorage;
    if (ls) ls.setItem(CONFIG.storage.saveKey, JSON.stringify(saveStore));
  } catch {}
  createNewPilotProfile(cs);
  emitStateChange('toast', { message: `RESET SAVE: ${cs}` });
}

export function sellMineral(typeIndex) {
  if (STATE.cargo[typeIndex] <= 0) return 0;
  const bonus = getRefineryBonusMultiplier();
  const market = STATE.marketRates?.[typeIndex] ?? 1;
  const baseEarned = STATE.cargo[typeIndex] * MINERAL_TYPES[typeIndex].creditValue;
  const earned = Math.round(baseEarned * market * bonus);
  STATE.credits += earned;
  STATE.cargo[typeIndex] = 0;
  STATE.currentMass = computeShipMass();
  persistProfiles();
  emitStateChange('purchase', { kind: 'sell' });
  emitStateChange('hudUpdate');
  emitStateChange('toast', { message: `SOLD ${MINERAL_TYPES[typeIndex].name.toUpperCase()} +${earned} CR` });
  return earned;
}

export function sellAncientShards() {
  const count = Math.max(0, Math.floor(STATE.ancientShards || 0));
  if (count <= 0) return 0;
  const bonus = getRefineryBonusMultiplier();
  const earned = Math.round(count * CONFIG.world.ancientShardValue * bonus);
  STATE.credits += earned;
  STATE.ancientShards = 0;
  persistProfiles();
  emitStateChange('purchase', { kind: 'sellShards' });
  emitStateChange('hudUpdate');
  emitStateChange('toast', { message: `SALVAGED ${count} ANCIENT CORE SHARD${count > 1 ? 'S' : ''} (+${earned} CR)` });
  return earned;
}

export function sellAllMinerals() {
  const bonus = getRefineryBonusMultiplier();
  let baseEarned = 0;
  for (let t = 0; t < 3; t++) {
    const market = STATE.marketRates?.[t] ?? 1;
    baseEarned += STATE.cargo[t] * MINERAL_TYPES[t].creditValue * market;
    STATE.cargo[t] = 0;
  }
  const shardCount = Math.max(0, Math.floor(STATE.ancientShards || 0));
  if (shardCount > 0) {
    baseEarned += shardCount * CONFIG.world.ancientShardValue;
    STATE.ancientShards = 0;
  }
  const earned = Math.round(baseEarned * bonus);
  if (earned > 0) {
    STATE.credits += earned;
    STATE.currentMass = computeShipMass();
    persistProfiles();
    emitStateChange('contractComplete', { kind: 'sellAll' });
    emitStateChange('hudUpdate');
    emitStateChange('toast', { message: `REFINED ALL CARGO +${earned} CR` });
  }
  return earned;
}

export function purchaseUpgrade(upgradeKey) {
  const u = DRYDOCK_UPGRADES.find((x) => x.key === upgradeKey);
  if (!u) return false;
  const lvl = STATE.upgrades[u.key] || 1;
  const cost = getUpgradeCost(u.baseCost, lvl);
  if (lvl >= 5 || STATE.credits < cost) return false;
  STATE.credits -= cost;
  STATE.upgrades[u.key] = lvl + 1;
  recomputeProgression(false);
  if (u.key === 'hull') {
    STATE.hull = Math.min(STATE.maxHull, STATE.hull + 45);
    STATE.shield = Math.min(STATE.maxShield, STATE.shield + Math.round((SHIP_CLASSES[STATE.shipClass]?.baseShield || 80) * 0.25));
  }
  persistProfiles();
  emitStateChange('purchase', { kind: 'upgrade', key: u.key, level: STATE.upgrades[u.key] });
  emitStateChange('hudUpdate');
  emitStateChange('toast', { message: `${u.name.toUpperCase()} LV ${STATE.upgrades[u.key]}` });
  return true;
}

export function purchaseRepairKit() {
  if (STATE.credits < 120) return false;
  STATE.credits -= 120;
  STATE.repairKits++;
  persistProfiles();
  emitStateChange('purchase', { kind: 'kit' });
  emitStateChange('hudUpdate');
  return true;
}

export function useRepairKit() {
  if (STATE.repairKits <= 0 || STATE.hull >= STATE.maxHull) return false;
  STATE.repairKits--;
  STATE.hull = Math.min(STATE.maxHull, STATE.hull + 80);
  persistProfiles();
  emitStateChange('purchase', { kind: 'useKit' });
  emitStateChange('hudUpdate');
  emitStateChange('toast', { message: 'REPAIR KIT DEPLOYED (+80 HP)' });
  return true;
}

export function setThrusterTrail(colorKey) {
  if (!TRAIL_COLORS[colorKey]) return false;
  STATE.thrusterTrail = colorKey;
  persistProfiles();
  emitStateChange('purchase', { kind: 'trail', colorKey });
  emitStateChange('progression', { constructed: STATE.constructedSegments, prevBuilt: STATE.constructedSegments, announce: false });
  emitStateChange('toast', { message: `TRAIL COLOR: ${TRAIL_COLORS[colorKey].name}` });
  return true;
}

export function contributeMineral(typeIndex) {
  const maxPts = getMaxForgePoints();
  if (STATE.cargo[typeIndex] <= 0 || STATE.forgePoints >= maxPts) return 0;
  const qty = STATE.cargo[typeIndex];
  STATE.deposited[typeIndex] += qty;
  STATE.forgePoints += qty * MINERAL_TYPES[typeIndex].forgeWeight;
  STATE.cargo[typeIndex] = 0;
  emitStateChange('forgeContribution', { typeIndex, qty });
  emitStateChange('purchase', { kind: 'contrib' });
  recomputeProgression(true);
  persistProfiles();
  return qty;
}

export function contributeAllMinerals() {
  const maxPts = getMaxForgePoints();
  if (STATE.forgePoints >= maxPts) return 0;
  let total = 0;
  for (let t = 2; t >= 0; t--) {
    if (STATE.cargo[t] > 0) {
      STATE.deposited[t] += STATE.cargo[t];
      STATE.forgePoints += STATE.cargo[t] * MINERAL_TYPES[t].forgeWeight;
      total += STATE.cargo[t];
      STATE.cargo[t] = 0;
    }
  }
  if (total > 0) {
    emitStateChange('forgeContribution', { typeIndex: 1, qty: total, all: true });
    recomputeProgression(true);
    persistProfiles();
  }
  return total;
}

export function buildStarForgeSegment() {
  const built = getConstructedSegments();
  if (built >= CONFIG.world.starForgeSegments) {
    return { built: false, reason: 'MAX_SEGMENTS' };
  }
  const nextSeg = built + 1;
  const req = getSegmentRequirement(nextSeg);
  if (!req) return { built: false, reason: 'INVALID_SEGMENT' };
  if (STATE.credits < req.credits) {
    return { built: false, reason: 'INSUFFICIENT_CREDITS', requirement: req };
  }
  for (let i = 0; i < 3; i++) {
    if (STATE.cargo[i] < req.minerals[i]) {
      return { built: false, reason: 'INSUFFICIENT_RESOURCES', requirement: req };
    }
  }
  STATE.credits -= req.credits;
  for (let i = 0; i < 3; i++) {
    STATE.cargo[i] -= req.minerals[i];
    STATE.deposited[i] += req.minerals[i];
  }
  STATE.forgePoints = nextSeg * CONFIG.world.pointsPerSegment;
  recomputeProgression(true);
  persistProfiles();
  return { built: true, segment: nextSeg, tier: req.tier, requirement: req };
}

export function executeEmergencyRecovery() {
  const { lost, remaining } = applyEmergencyRecoveryPenalty(STATE.cargo);
  STATE.cargo = remaining;
  STATE.hull = STATE.maxHull;
  STATE.shield = STATE.maxShield;
  STATE.shieldRegenDelayTimer = 0;
  STATE.shieldFlashTimer = 0;
  STATE.energy = STATE.maxEnergy;
  STATE.heat = 0;
  STATE.thermalLockout = false;
  STATE.thermalLockoutTimer = 0;
  STATE.thermalWarned = false;
  STATE.velocity.set(0, 0, 0);
  STATE.angVel.set(0, 0, 0);
  STATE.magnetarShearRatio = 0;
  STATE.safeSorties = 0;
  STATE.sortieActive = false;
  STATE.currentMass = computeShipMass();
  persistProfiles();
  emitStateChange('hudUpdate');
  const lostCount = lost[0] + lost[1] + lost[2];
  emitStateChange('toast', {
    message: lostCount > 0
      ? `ESCAPE POD RECOVERY TO STAR-FORGE (-${lostCount} UNBANKED CARGO)`
      : 'EMERGENCY ESCAPE POD RECOVERY TO STAR-FORGE BAY'
  });
  return { lost, remaining };
}

export function resetPhysicsTuning() {
  STATE.tuning = { ...PHYSICS_DEFAULTS };
  recomputeProgression(false);
  return STATE.tuning;
}

export function getOnboardingStepProgress() {
  if (STATE.tourCompleted) return 1;
  switch (STATE.tourStep) {
    case 0: return Math.max(0, Math.min(1, (STATE.thrustAccumTime || 0) / 1.5));
    case 1: return Math.max(0, Math.min(1, (STATE.rotAccumRad || 0) / (Math.PI / 4)));
    case 2: return STATE.sonarCooldown > 0 ? 1 : 0;
    case 3: return Math.max(0, Math.min(1, Math.max(STATE.cargo[0] || 0, STATE.tourTitanium || 0) / 15));
    case 4: return 0;
    default: return 0;
  }
}

export function triggerFieldAdvisory(key) {
  const meta = FIELD_ADVISORY_MESSAGES[key];
  if (!meta) return false;
  if (!STATE.seenAdvisories) STATE.seenAdvisories = defaultSeenAdvisories();
  if (STATE.seenAdvisories[key]) return false;
  STATE.seenAdvisories[key] = true;
  persistProfiles();
  emitStateChange('advisory', { key, tag: meta.tag, text: meta.text });
  return true;
}

export function advanceOnboardingStep(expectedStep = null) {
  if (STATE.tourCompleted) return false;
  if (expectedStep !== null && STATE.tourStep !== expectedStep) return false;
  STATE.tourStep++;
  if (STATE.tourStep >= ONBOARDING_TIPS.length) {
    STATE.tourCompleted = true;
    emitStateChange('toast', { message: 'ONBOARDING COMPLETE — CLEAR FOR DEEP SECTOR OPS' });
  }
  persistProfiles();
  emitStateChange('onboarding', { advanced: true, step: STATE.tourStep, completed: STATE.tourCompleted });
  return true;
}

export function replayOnboarding() {
  STATE.tourCompleted = false;
  STATE.tourStep = 0;
  STATE.thrustAccumTime = 0;
  STATE.rotAccumRad = 0;
  STATE.tourTitanium = 0;
  persistProfiles();
  emitStateChange('onboarding', { advanced: false, step: 0, completed: false, replayed: true });
}

export function skipOnboarding() {
  STATE.tourCompleted = true;
  persistProfiles();
  emitStateChange('onboarding', { advanced: false, step: STATE.tourStep, completed: true });
}
