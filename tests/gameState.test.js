import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as THREE from 'three';
import {
  createSessionMode,
  SESSION_PHASES,
  SESSION_OVERLAYS
} from '../src/state/sessionMode.js';
import {
  resolveSphereContacts,
  resolveRingBreachContacts,
  resolveObbStrutContacts,
  checkSphereListHit
} from '../src/engine/worldGeometry.js';
import {
  CONFIG,
  SHIP_CLASSES,
  MINERAL_TYPES,
  DRYDOCK_UPGRADES,
  STAR_FORGE_TIERS,
  STATE,
  getUpgradeCost,
  getCargoWeight,
  getCargoTotal,
  getConstructedSegments,
  getRefineryBonusMultiplier,
  getSegmentRequirement,
  addCargo,
  selectShipClass,
  purchaseUpgrade,
  sellMineral,
  sellAllMinerals,
  buildStarForgeSegment,
  loadPilotProfile,
  persistProfiles,
  resetStateForTest,
  computeShipMass,
  computeCollisionDamage,
  applyEmergencyRecoveryPenalty,
  executeEmergencyRecovery,
  computeThermalStep,
  computeMiningDistanceAttenuation,
  computeMiningYieldPerSec,
  computeMagnetarShearForce,
  computeMagnetarHullDrain,
  computeMarketRates,
  SAVE_SCHEMA_VERSION,
  coordToCellIndex,
  hashCellCoords,
  SpatialHashGrid,
  migrateSaveStore,
  readStorageStore,
  computeMagnetarCycleState,
  computeCometTransitState,
  computeShieldMax,
  applyShieldedDamage,
  computeShieldRegenStep,
  computePulseBoltDamage,
  tryConsumePulseShot,
  sellAncientShards,
  ONBOARDING_TIPS,
  advanceOnboardingStep,
  getOnboardingStepProgress,
  replayOnboarding,
  skipOnboarding,
  triggerFieldAdvisory,
  generateContracts,
  advanceContract,
  claimContract,
  getContractStreakMultiplier,
  recordSafeDockingSortie
} from '../src/state/gameState.js';

function createLocalStorageMock() {
  const store = new Map();
  return {
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, value) {
      store.set(key, String(value));
    },
    removeItem(key) {
      store.delete(key);
    },
    clear() {
      store.clear();
    }
  };
}

describe('Astrolith gameState core logic', () => {
  beforeEach(() => {
    globalThis.localStorage = createLocalStorageMock();
    resetStateForTest('TEST-PILOT');
  });

  afterEach(() => {
    delete globalThis.localStorage;
  });

  describe('Ship Class Initialization', () => {
    it('initializes Vanguard Scout with 120 cargo, 100 HP, and recon multipliers', () => {
      const cls = selectShipClass('vanguard');
      expect(cls).toBe(SHIP_CLASSES.vanguard);
      expect(STATE.cargoCapacity).toBe(120);
      expect(STATE.maxHull).toBe(100);
      expect(STATE.hull).toBe(100);
      expect(cls.baseSpeed).toBe(45);
      expect(cls.scannerBonus).toBe(55);
      expect(STATE.scannerRange).toBe(315);
      expect(cls.laserMult).toBe(1.0);
    });

    it('initializes Titan Hauler with 350 cargo, 220 HP, and heavy yield/armor multipliers', () => {
      const cls = selectShipClass('titan');
      expect(cls).toBe(SHIP_CLASSES.titan);
      expect(STATE.cargoCapacity).toBe(350);
      expect(STATE.maxHull).toBe(220);
      expect(STATE.hull).toBe(220);
      expect(cls.baseSpeed).toBe(28);
      expect(cls.laserMult).toBe(1.35);
      expect(cls.armorMult).toBe(0.62);
    });

    it('initializes Specter Interceptor with 80 cargo, 130 HP, and high-speed multipliers', () => {
      const cls = selectShipClass('specter');
      expect(cls).toBe(SHIP_CLASSES.specter);
      expect(STATE.cargoCapacity).toBe(80);
      expect(STATE.maxHull).toBe(130);
      expect(STATE.hull).toBe(130);
      expect(cls.baseSpeed).toBe(52);
      expect(cls.boostSpeed).toBe(98);
      expect(cls.rollAccel).toBe(6.8);
      expect(cls.boostDrain).toBe(12);
    });
  });

  describe('Exponential Upgrade Cost Curve & Caps', () => {
    it('matches Cost = Math.round(BaseCost * Math.pow(1.85, level - 1)) for tiers 1..5 across all 5 systems', () => {
      const expectedBase = {
        thrust: 250,
        laser: 300,
        cargo: 200,
        sonar: 220,
        hull: 280
      };

      for (const upg of DRYDOCK_UPGRADES) {
        expect(upg.baseCost).toBe(expectedBase[upg.key]);
        for (let level = 1; level <= 5; level++) {
          const expected = Math.round(expectedBase[upg.key] * Math.pow(1.85, level - 1));
          expect(getUpgradeCost(upg.baseCost, level)).toBe(expected);
        }
      }
    });

    it('deducts credits per tier up to LV 5 and blocks upgrades when maxed or lacking credits', () => {
      selectShipClass('vanguard');
      // Fails with insufficient credits
      STATE.credits = 199;
      expect(purchaseUpgrade('cargo')).toBe(false);
      expect(STATE.upgrades.cargo).toBe(1);
      expect(STATE.credits).toBe(199);

      // Fund generously and upgrade Expanded Cargo Bay from LV 1 -> LV 5
      STATE.credits = 10000;
      const expectedSpent = [200, 370, 685, 1266];
      for (let i = 0; i < expectedSpent.length; i++) {
        const beforeCredits = STATE.credits;
        const ok = purchaseUpgrade('cargo');
        expect(ok).toBe(true);
        expect(STATE.upgrades.cargo).toBe(i + 2);
        expect(beforeCredits - STATE.credits).toBe(expectedSpent[i]);
      }

      // Expanded Cargo Bay is +60/tier => base 120 + (5 - 1) * 60 = 360
      expect(STATE.cargoCapacity).toBe(360);

      // Cannot exceed max level 5 even with abundant credits
      const creditsAtCap = STATE.credits;
      expect(purchaseUpgrade('cargo')).toBe(false);
      expect(STATE.upgrades.cargo).toBe(5);
      expect(STATE.credits).toBe(creditsAtCap);
    });
  });

  describe('Cargo Weight & Capacity Clamping', () => {
    it('tracks weighted volume for Titanium (1.0), Helium-3 (1.5), and Aether Crystals (2.0)', () => {
      expect(MINERAL_TYPES[0].cargoWeight).toBe(1.0);
      expect(MINERAL_TYPES[1].cargoWeight).toBe(1.5);
      expect(MINERAL_TYPES[2].cargoWeight).toBe(2.0);

      selectShipClass('vanguard'); // 120 capacity
      addCargo(0, 10); // 10 * 1.0 = 10
      addCargo(1, 6);  // 6 * 1.5 = 9
      addCargo(2, 5);  // 5 * 2.0 = 10
      expect(getCargoWeight()).toBe(29);
      expect(getCargoTotal()).toBe(29);
    });

    it('applies +60/tier Expanded Cargo Bay capacity and clamps partial/full additions without overflow', () => {
      selectShipClass('specter'); // base 80 capacity
      STATE.credits = 1000;
      expect(purchaseUpgrade('cargo')).toBe(true); // LV 2 => 80 + 60 = 140
      expect(STATE.cargoCapacity).toBe(140);

      // Fill to 135.0 weight (45 Helium-3 * 1.5 = 67.5; 30 Aether * 2.0 = 60 => 127.5; +7.5 via 5 He-3 = 135)
      addCargo(1, 50); // 75.0
      addCargo(2, 30); // +60.0 = 135.0
      expect(getCargoWeight()).toBe(135);

      // Try adding 4 Aether (8.0 weight requested, only 5.0 free => clamps to 2 units = 4.0 weight)
      const partialAether = addCargo(2, 4);
      expect(partialAether.added).toBe(2);
      expect(partialAether.clamped).toBe(true);
      expect(getCargoWeight()).toBe(139);

      // 1.0 free: Aether (2.0) cannot fit at all -> 0 added; Titanium (1.0) fits 1
      const zeroAether = addCargo(2, 1);
      expect(zeroAether.added).toBe(0);
      expect(zeroAether.clamped).toBe(true);

      const topOffTi = addCargo(0, 5);
      expect(topOffTi.added).toBe(1);
      expect(topOffTi.clamped).toBe(true);
      expect(getCargoWeight()).toBe(140);

      // At 100% capacity, any further cargo additions yield 0 added with zero overflow
      expect(addCargo(0, 10).added).toBe(0);
      expect(addCargo(1, 10).added).toBe(0);
      expect(addCargo(2, 10).added).toBe(0);
      expect(getCargoWeight()).toBe(140);
    });
  });

  describe('Refinery Sell Math & Star-Forge Megastructure Progression', () => {
    it('pays exact Credit values (15 / 45 / 140 CR) before Segment 8', () => {
      selectShipClass('titan');
      STATE.cargo = [4, 2, 1];
      expect(getRefineryBonusMultiplier()).toBe(1.0);

      expect(sellMineral(0)).toBe(60);  // 4 * 15
      expect(sellMineral(1)).toBe(90);  // 2 * 45
      expect(sellMineral(2)).toBe(140); // 1 * 140
      expect(STATE.credits).toBe(290);
      expect(STATE.cargo).toEqual([0, 0, 0]);

      STATE.cargo = [10, 4, 2]; // 150 + 180 + 280 = 610
      expect(sellAllMinerals()).toBe(610);
      expect(STATE.credits).toBe(900);
    });

    it('constructs all 12 Star-Forge segments across Tiers 1..3 with exact deductions and unlocks +25% refinery bonus at Segment 8', () => {
      selectShipClass('titan');
      STATE.contracts = [];
      expect(STAR_FORGE_TIERS).toHaveLength(3);

      // Cannot build Segment 1 without required minerals/credits
      STATE.credits = 100;
      STATE.cargo = [10, 4, 0];
      expect(buildStarForgeSegment().built).toBe(false);

      // Grant exact sum of credits & resources across Segments 1..12
      let totalCrNeeded = 0;
      const totalResNeeded = [0, 0, 0];
      for (let s = 1; s <= 12; s++) {
        const req = getSegmentRequirement(s);
        totalCrNeeded += req.credits;
        totalResNeeded[0] += req.minerals[0];
        totalResNeeded[1] += req.minerals[1];
        totalResNeeded[2] += req.minerals[2];
      }

      STATE.credits = totalCrNeeded;
      STATE.cargo = [...totalResNeeded];

      // Build Tier 1 (Segments 1..4) and Tier 2 (Segments 5..8)
      for (let s = 1; s <= 8; s++) {
        const prevCredits = STATE.credits;
        const prevCargo = [...STATE.cargo];
        const req = getSegmentRequirement(s);
        const res = buildStarForgeSegment();

        expect(res.built).toBe(true);
        expect(res.segment).toBe(s);
        expect(res.tier).toBe(s <= 4 ? 1 : 2);
        expect(prevCredits - STATE.credits).toBe(req.credits);
        expect(prevCargo[0] - STATE.cargo[0]).toBe(req.minerals[0]);
        expect(prevCargo[1] - STATE.cargo[1]).toBe(req.minerals[1]);
        expect(prevCargo[2] - STATE.cargo[2]).toBe(req.minerals[2]);
      }

      expect(getConstructedSegments()).toBe(8);
      expect(getRefineryBonusMultiplier()).toBe(1.25);

      // Verify +25% Refinery bonus active at Segment 8 while keeping Tier 3 exact credits separate
      const savedTier3Credits = STATE.credits;
      const savedTier3Cargo = [...STATE.cargo];
      STATE.cargo = [4, 2, 1]; // base = 60 + 90 + 140 = 290 => +25% = 362.5 (rounded per call / total)
      expect(sellMineral(0)).toBe(Math.round(60 * 1.25));  // 75 CR
      expect(sellMineral(1)).toBe(Math.round(90 * 1.25));  // 113 CR
      expect(sellMineral(2)).toBe(Math.round(140 * 1.25)); // 175 CR
      STATE.credits = savedTier3Credits;
      STATE.cargo = savedTier3Cargo;

      // Build Tier 3 (Segments 9..12)
      for (let s = 9; s <= 12; s++) {
        const res = buildStarForgeSegment();
        expect(res.built).toBe(true);
        expect(res.segment).toBe(s);
        expect(res.tier).toBe(3);
      }

      expect(getConstructedSegments()).toBe(12);
      expect(STATE.credits).toBe(0);
      expect(STATE.cargo).toEqual([0, 0, 0]);
      expect(buildStarForgeSegment()).toEqual({ built: false, reason: 'MAX_SEGMENTS' });

      // Confirm persisted to localStorage under 'astrolith_save_v1'
      persistProfiles();
      const rawSaved = globalThis.localStorage.getItem(CONFIG.storage.saveKey);
      expect(rawSaved).toBeTruthy();
      const parsed = JSON.parse(rawSaved);
      expect(parsed.profiles['TEST-PILOT'].forgePoints).toBe(120);

      // Reload into fresh state and verify persistence
      STATE.forgePoints = 0;
      expect(loadPilotProfile('TEST-PILOT')).toBe(true);
      expect(getConstructedSegments()).toBe(12);
    });
  });

  describe('Newtonian Mass, Collision Damage, Recovery, Thermal & Mining Math', () => {
    it('computes dynamic ship mass M_total = M_hull + (cargoWeight * 0.25) across all 3 ship classes', () => {
      selectShipClass('vanguard');
      expect(computeShipMass('vanguard', [0, 0, 0])).toBe(10);
      addCargo(0, 20); // 20 * 1.0 = 20 weight -> +5.0 mass
      addCargo(2, 10); // 10 * 2.0 = 20 weight -> +5.0 mass (total weight 40 => +10.0)
      expect(computeShipMass('vanguard', STATE.cargo)).toBe(20);
      expect(STATE.currentMass).toBe(20);

      expect(computeShipMass('titan', [0, 0, 0])).toBe(28);
      expect(computeShipMass('titan', [100, 0, 0])).toBe(53); // 28 + 100 * 0.25

      expect(computeShipMass('specter', [0, 0, 0])).toBe(8);
      expect(computeShipMass('specter', [0, 0, 20])).toBe(18); // 8 + (20 * 2.0) * 0.25 = 18
    });

    it('enforces elastic collision damage threshold (v_rel > 8) and hull upgrade mitigation', () => {
      expect(computeCollisionDamage(0, 1)).toBe(0);
      expect(computeCollisionDamage(8, 1)).toBe(0);

      // v_rel = 18, hullLevel = 1 => round(0.65 * (10)^1.4 * 0.9) = round(0.65 * 25.11886 * 0.9) = 15
      expect(computeCollisionDamage(18, 1)).toBe(Math.round(0.65 * Math.pow(10, 1.4) * 0.9));
      // hullLevel = 5 => mitigation = 0.5
      expect(computeCollisionDamage(18, 5)).toBe(Math.round(0.65 * Math.pow(10, 1.4) * 0.5));
      expect(computeCollisionDamage(18, 5)).toBeLessThan(computeCollisionDamage(18, 1));
    });

    it('forfeits 35% of unbanked cargo on Emergency Escape Pod Recovery while preserving credits, upgrades, and Star-Forge progress', () => {
      selectShipClass('titan');
      STATE.credits = 1250;
      STATE.upgrades.laser = 3;
      STATE.forgePoints = 40;
      STATE.cargo = [20, 10, 8];
      STATE.hull = 0;

      const penalty = applyEmergencyRecoveryPenalty([20, 10, 8]);
      expect(penalty.lost).toEqual([7, 4, 3]);
      expect(penalty.remaining).toEqual([13, 6, 5]);

      const res = executeEmergencyRecovery();
      expect(res.remaining).toEqual([13, 6, 5]);
      expect(STATE.cargo).toEqual([13, 6, 5]);
      expect(STATE.hull).toBe(STATE.maxHull);
      expect(STATE.credits).toBe(1250);
      expect(STATE.upgrades.laser).toBe(3);
      expect(STATE.forgePoints).toBe(40);
    });

    it('triggers >85% thermal warning and 3.0s Emergency Vent lockout at 100% until heat drops below 50%', () => {
      // Ramp across 85%
      const warnStep = computeThermalStep({ heat: 82, thermalLockout: false, thermalLockoutTimer: 0, heatRate: 20, dt: 0.5 });
      expect(warnStep.heat).toBe(92);
      expect(warnStep.crossedWarning).toBe(true);
      expect(warnStep.thermalLockout).toBe(false);

      // Hit 100% -> triggers 3.0s lockout
      const lockStep = computeThermalStep({ heat: 95, thermalLockout: false, thermalLockoutTimer: 0, heatRate: 25, dt: 0.5 });
      expect(lockStep.heat).toBe(100);
      expect(lockStep.thermalLockout).toBe(true);
      expect(lockStep.thermalLockoutTimer).toBe(3.0);
      expect(lockStep.triggeredLockout).toBe(true);

      // Mid-lockout after 1.5s: heat cools (-18/s => 73%), still locked
      const midLock = computeThermalStep({
        heat: lockStep.heat,
        thermalLockout: lockStep.thermalLockout,
        thermalLockoutTimer: lockStep.thermalLockoutTimer,
        heatRate: 50,
        dt: 1.5
      });
      expect(midLock.heat).toBe(73);
      expect(midLock.thermalLockout).toBe(true);
      expect(midLock.thermalLockoutTimer).toBe(1.5);

      // After another 1.5s (3.0s total): heat = 46% < 50% and timer = 0 => lockout clears
      const unlockStep = computeThermalStep({
        heat: midLock.heat,
        thermalLockout: midLock.thermalLockout,
        thermalLockoutTimer: midLock.thermalLockoutTimer,
        heatRate: 0,
        dt: 1.5
      });
      expect(unlockStep.heat).toBe(46);
      expect(unlockStep.thermalLockoutTimer).toBe(0);
      expect(unlockStep.thermalLockout).toBe(false);
    });

    it('attenuates mining extraction yield linearly beyond optimal range (65m + 10m * miningLevel)', () => {
      // LV 1 optimal range = 75m
      expect(computeMiningDistanceAttenuation(50, 1)).toBe(1.0);
      expect(computeMiningDistanceAttenuation(75, 1)).toBe(1.0);
      // Beyond 75m by half of 55m falloff (102.5m) => 0.5
      expect(computeMiningDistanceAttenuation(102.5, 1)).toBe(0.5);
      // At or beyond 75 + 55 = 130m => 0
      expect(computeMiningDistanceAttenuation(130, 1)).toBe(0);

      // LV 3 optimal range = 95m; multiplier = 1 + 0.25 * (3 - 1) = 1.5
      const yOpt = computeMiningYieldPerSec(20, 1.35, 3, 90);
      expect(yOpt).toBeCloseTo(20 * 1.35 * 1.5, 4);
      const yFar = computeMiningYieldPerSec(20, 1.35, 3, 95 + 27.5);
      expect(yFar).toBeCloseTo(yOpt * 0.5, 4);
    });

    it('computes Magnetar inverse-square shear force, hull drain mitigation, and +/-10% station market rates', () => {
      expect(computeMagnetarShearForce(0, 24000)).toBe(24000 / 25);
      expect(computeMagnetarShearForce(100, 24000)).toBeCloseTo(24000 / 10025, 6);

      expect(computeMagnetarHullDrain(1)).toBeCloseTo(4.5 * 0.88, 4);
      expect(computeMagnetarHullDrain(5)).toBeCloseTo(4.5 * 0.4, 4);

      expect(computeMarketRates(0)).toEqual([1, 1, 1]);
      for (let visit = 1; visit <= 10; visit++) {
        const rates = computeMarketRates(visit);
        expect(rates).toHaveLength(3);
        for (const r of rates) {
          expect(r).toBeGreaterThanOrEqual(0.9);
          expect(r).toBeLessThanOrEqual(1.1);
        }
      }
    });
  });

  describe('Spatial Hash Grid, Schema Migration & Dynamic Sector Events', () => {
    it('hashes 3D coordinates into 120m spatial grid cells and queries 3x3x3 neighbor buckets in O(1)', () => {
      expect(coordToCellIndex(0, 120)).toBe(0);
      expect(coordToCellIndex(119.9, 120)).toBe(0);
      expect(coordToCellIndex(120, 120)).toBe(1);
      expect(coordToCellIndex(-1, 120)).toBe(-1);
      expect(hashCellCoords(1, -2, 3)).toBe('1|-2|3');

      const grid = new SpatialHashGrid(120);
      const nearItem = { id: 'near', pos: { x: 10, y: 15, z: -20 } };
      const adjItem = { id: 'adj', pos: { x: 135, y: 5, z: 15 } };
      const farItem = { id: 'far', pos: { x: 600, y: 0, z: -480 } };

      grid.insert(nearItem, nearItem.pos);
      grid.insert(adjItem, adjItem.pos);
      grid.insert(farItem, farItem.pos);

      const out = [];
      grid.query3x3x3({ x: 5, y: 5, z: 5 }, out);
      expect(out).toContain(nearItem);
      expect(out).toContain(adjItem);
      expect(out).not.toContain(farItem);

      grid.queryRadius({ x: 600, y: 0, z: -480 }, 60, out);
      expect(out).toEqual([farItem]);
    });

    it('migrates legacy/partial saves cleanly and falls back safely on corrupted localStorage JSON', () => {
      const migrated = migrateSaveStore({
        activePilot: 'cmdr!@#',
        profiles: {
          'ace_01': {
            shipClass: 'invalid_class',
            credits: -50,
            cargo: ['bad', 4, -2],
            upgrades: { thrust: 99, laser: 0, cargo: 3 },
            reducedMotion: 1
          }
        }
      });

      expect(migrated.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
      expect(migrated.activePilot).toBe('CMDR');
      const p = migrated.profiles.ACE_01;
      expect(p.shipClass).toBe('vanguard');
      expect(p.credits).toBe(0);
      expect(p.cargo).toEqual([0, 4, 0]);
      expect(p.upgrades.thrust).toBe(5);
      expect(p.upgrades.laser).toBe(1);
      expect(p.upgrades.cargo).toBe(3);
      expect(p.reducedMotion).toBe(true);

      // Corrupted JSON in localStorage falls back cleanly without throwing
      globalThis.localStorage.setItem(CONFIG.storage.saveKey, '{broken-json');
      const safeFallback = readStorageStore();
      expect(safeFallback.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
      expect(safeFallback.activePilot).toBe('CMDR-ASTRA');
      expect(safeFallback.profiles).toEqual({});
    });

    it('computes cyclic 45s Magnetar calm/surge multipliers and 55s Cryo-Comet transit schedule', () => {
      // 0..25s => CALM (0.25x shear, 2.0x Aether yield)
      const calm = computeMagnetarCycleState(10);
      expect(calm.phase).toBe('CALM');
      expect(calm.shearMult).toBe(0.25);
      expect(calm.aetherYieldMult).toBe(2.0);
      expect(calm.remainingSec).toBe(15);

      // 25..45s => SURGE (1.65x shear, 1.0x Aether yield)
      const surge = computeMagnetarCycleState(30);
      expect(surge.phase).toBe('SURGE');
      expect(surge.shearMult).toBe(1.65);
      expect(surge.aetherYieldMult).toBe(1.0);
      expect(surge.remainingSec).toBe(15);

      // Wraps cleanly at 45s
      expect(computeMagnetarCycleState(45).phase).toBe('CALM');

      // Cryo-Comet active 0..22s, inactive 22..55s
      const activeComet = computeCometTransitState(11);
      expect(activeComet.active).toBe(true);
      expect(activeComet.progress).toBeCloseTo(0.5, 4);
      expect(activeComet.shedding).toBe(true);

      const inactiveComet = computeCometTransitState(35);
      expect(inactiveComet.active).toBe(false);
      expect(inactiveComet.shedding).toBe(false);
    });
  });

  describe('Energy Shields & Pulse Cannon Weapon Gating', () => {
    it('scales ShieldMax by ship class and Reinforced Hull Plating tier', () => {
      // Base shield capacities: Vanguard = 80, Titan = 140, Specter = 110
      expect(computeShieldMax('vanguard', 1)).toBe(80);
      expect(computeShieldMax('titan', 1)).toBe(140);
      expect(computeShieldMax('specter', 1)).toBe(110);

      // +25% per tier above LV 1: ShieldMax = Base * (1 + 0.25 * (hullLevel - 1))
      expect(computeShieldMax('vanguard', 3)).toBe(120); // 80 * 1.5
      expect(computeShieldMax('titan', 5)).toBe(280);    // 140 * 2.0
      expect(computeShieldMax('specter', 2)).toBe(138);  // Math.round(110 * 1.25)

      selectShipClass('titan');
      expect(STATE.maxShield).toBe(140);
      expect(STATE.shield).toBe(140);
    });

    it('absorbs incoming damage into Energy Shields before overflowing into Hull HP', () => {
      const mockState = { shield: 30, hull: 100, shieldRegenDelayTimer: 0, shieldFlashTimer: 0 };

      // Partial shield absorption -> 0 hull damage, triggers 3.5s delay & 0.25s hex flash
      const hit1 = applyShieldedDamage(mockState, 18);
      expect(hit1.shieldAbsorbed).toBe(18);
      expect(hit1.hullDamage).toBe(0);
      expect(mockState.shield).toBe(12);
      expect(mockState.hull).toBe(100);
      expect(mockState.shieldRegenDelayTimer).toBe(3.5);
      expect(mockState.shieldFlashTimer).toBe(0.25);

      // Overflow damage -> exhausts remaining 12 SP and deals remaining 23 HP to hull
      const hit2 = applyShieldedDamage(mockState, 35);
      expect(hit2.shieldAbsorbed).toBe(12);
      expect(hit2.hullDamage).toBe(23);
      expect(mockState.shield).toBe(0);
      expect(mockState.hull).toBe(77);
    });

    it('enforces 3.5s delay and >25% capacitor threshold for 12 SP/s shield regeneration drawing 4 cap/s', () => {
      // Blocked during 3.5s delay countdown
      const waiting = computeShieldRegenStep({
        shield: 40,
        maxShield: 80,
        energy: 100,
        maxEnergy: 100,
        regenDelayTimer: 1.5,
        dt: 1.0
      });
      expect(waiting.regenerating).toBe(false);
      expect(waiting.shield).toBe(40);
      expect(waiting.energy).toBe(100);
      expect(waiting.regenDelayTimer).toBeCloseTo(0.5, 4);

      // Blocked when capacitor <= 25% even after delay expires
      const lowCap = computeShieldRegenStep({
        shield: 40,
        maxShield: 80,
        energy: 25,
        maxEnergy: 100,
        regenDelayTimer: 0,
        dt: 1.0
      });
      expect(lowCap.regenerating).toBe(false);
      expect(lowCap.shield).toBe(40);
      expect(lowCap.energy).toBe(25);

      // Active regen: +12 SP/s, -4 capacitor/s when delay === 0 & capacitor > 25%
      const active = computeShieldRegenStep({
        shield: 40,
        maxShield: 80,
        energy: 60,
        maxEnergy: 100,
        regenDelayTimer: 0,
        dt: 1.0
      });
      expect(active.regenerating).toBe(true);
      expect(active.shield).toBeCloseTo(52, 4);
      expect(active.energy).toBeCloseTo(56, 4);
      expect(active.capDrawRate).toBe(4);
    });

    it('gates twin pulse cannons on cooldown, capacitor >= 6, thermal +4%, and Emergency Vent lockout', () => {
      // Damage scales +20% per weapon/laser tier above LV 1
      expect(computePulseBoltDamage(1)).toBe(22);
      expect(computePulseBoltDamage(3)).toBeCloseTo(30.8, 4);
      expect(computePulseBoltDamage(5)).toBeCloseTo(39.6, 4);

      const wState = {
        energy: 50,
        heat: 94,
        thermalLockout: false,
        thermalLockoutTimer: 0,
        weaponCooldown: 0,
        upgrades: { laser: 2 }
      };

      const shot1 = tryConsumePulseShot(wState);
      expect(shot1.fired).toBe(true);
      expect(shot1.damage).toBeCloseTo(26.4, 4);
      expect(wState.energy).toBe(44);
      expect(wState.heat).toBe(98);
      expect(wState.weaponCooldown).toBeCloseTo(0.22, 4);
      expect(shot1.triggeredLockout).toBe(false);

      // Blocked while 0.22s fire cooldown is active
      expect(tryConsumePulseShot(wState).fired).toBe(false);

      // Next shot hits 100% heat and triggers 3.0s Emergency Vent lockout
      wState.weaponCooldown = 0;
      const shot2 = tryConsumePulseShot(wState);
      expect(shot2.fired).toBe(true);
      expect(wState.heat).toBe(100);
      expect(wState.thermalLockout).toBe(true);
      expect(wState.thermalLockoutTimer).toBe(3.0);
      expect(shot2.triggeredLockout).toBe(true);

      // Blocked during Emergency Vent lockout
      wState.weaponCooldown = 0;
      expect(tryConsumePulseShot(wState).fired).toBe(false);

      // Blocked when Reactor Capacitor < 6
      wState.thermalLockout = false;
      wState.energy = 5;
      expect(tryConsumePulseShot(wState).fired).toBe(false);

      // Ancient Core Shards sell for 180 CR at station
      selectShipClass('vanguard');
      STATE.ancientShards = 2;
      expect(sellAncientShards()).toBe(360);
      expect(STATE.ancientShards).toBe(0);
      expect(STATE.credits).toBe(360);
    });
  });

  describe('Onboarding Pipeline, Contextual Advisories & Contract Streak Math', () => {
    it('gates 5-step onboarding actions, tracks live progress, and supports skip + replay', () => {
      expect(ONBOARDING_TIPS).toHaveLength(5);
      expect(STATE.tourStep).toBe(0);
      expect(STATE.tourCompleted).toBe(false);

      // Step 0 progress tracks 1.5s cumulative thrust
      STATE.thrustAccumTime = 0.75;
      expect(getOnboardingStepProgress()).toBeCloseTo(0.5, 4);
      expect(advanceOnboardingStep(1)).toBe(false); // mismatched step rejected
      expect(advanceOnboardingStep(0)).toBe(true);
      expect(STATE.tourStep).toBe(1);

      // Step 1 tracks 45 deg (PI/4 rad) attitude rotation
      STATE.rotAccumRad = Math.PI / 8;
      expect(getOnboardingStepProgress()).toBeCloseTo(0.5, 4);
      expect(advanceOnboardingStep(1)).toBe(true);
      expect(STATE.tourStep).toBe(2);

      // Step 2 -> 3 -> 4 -> completed
      expect(advanceOnboardingStep(2)).toBe(true);
      STATE.cargo[0] = 7;
      expect(getOnboardingStepProgress()).toBeCloseTo(7 / 15, 4);
      expect(advanceOnboardingStep(3)).toBe(true);
      expect(advanceOnboardingStep(4)).toBe(true);
      expect(STATE.tourCompleted).toBe(true);

      // Replay Tutorial resets progress cleanly
      replayOnboarding();
      expect(STATE.tourCompleted).toBe(false);
      expect(STATE.tourStep).toBe(0);
      expect(STATE.thrustAccumTime).toBe(0);

      skipOnboarding();
      expect(STATE.tourCompleted).toBe(true);
    });

    it('triggers contextual ORION field advisories once and persists seen flags in localStorage', () => {
      expect(triggerFieldAdvisory('cargoMass')).toBe(true);
      expect(triggerFieldAdvisory('cargoMass')).toBe(false); // once only
      expect(triggerFieldAdvisory('overheat')).toBe(true);
      expect(triggerFieldAdvisory('kelpNebula')).toBe(true);
      expect(triggerFieldAdvisory('magnetar')).toBe(true);
      expect(triggerFieldAdvisory('unknownKey')).toBe(false);

      // Confirm persisted across profile reload
      persistProfiles();
      STATE.seenAdvisories = { cargoMass: false, overheat: false, kelpNebula: false, magnetar: false };
      expect(loadPilotProfile('TEST-PILOT')).toBe(true);
      expect(STATE.seenAdvisories.cargoMass).toBe(true);
      expect(STATE.seenAdvisories.magnetar).toBe(true);
      expect(triggerFieldAdvisory('magnetar')).toBe(false);
    });

    it('awards Station Contract Credits + bonus resources upon claim and applies +15% streak bonus at 3+ safe sorties', () => {
      selectShipClass('titan'); // 350 cargo capacity
      STATE.contracts = [
        {
          id: 'c_drone',
          category: 'TRENCH PACIFICATION',
          kind: 'drone',
          mineral: -1,
          target: 2,
          reward: 400,
          bonusRes: [4, 2, 1],
          title: 'TEST DRONE PURGE',
          desc: 'Test',
          progress: 0,
          claimed: false
        }
      ];

      // Cannot claim before objective is complete
      expect(claimContract(0).claimed).toBe(false);

      // Track live progress without auto-paying in deep space
      advanceContract('drone', 1);
      expect(STATE.contracts[0].progress).toBe(1);
      expect(STATE.credits).toBe(0);
      advanceContract('drone', 1);
      expect(STATE.contracts[0].progress).toBe(2);
      expect(STATE.credits).toBe(0);

      // Reach 3 safe sorties => +15% streak multiplier
      expect(getContractStreakMultiplier()).toBe(1.0);
      for (let i = 0; i < 3; i++) {
        STATE.sortieActive = true;
        recordSafeDockingSortie();
      }
      expect(STATE.safeSorties).toBe(3);
      expect(getContractStreakMultiplier()).toBe(1.15);

      const claimed = claimContract(0);
      expect(claimed.claimed).toBe(true);
      expect(claimed.streakMult).toBe(1.15);
      expect(claimed.creditsAwarded).toBe(460); // round(400 * 1.15)
      expect(claimed.resourcesAwarded).toEqual([4, 2, 1]);
      expect(STATE.credits).toBe(460);
      expect(STATE.cargo).toEqual([4, 2, 1]);
      expect(STATE.contracts[0].progress).toBe(0);

      // Rotating generator covers all 3 contract categories
      const rotated = generateContracts(0);
      expect(rotated).toHaveLength(3);
      expect(rotated.map((c) => c.category)).toEqual(['SURVEY RECON', 'BULK LOGISTICS', 'TRENCH PACIFICATION']);

      // Emergency Escape Pod recovery resets safe sortie streak to 0
      executeEmergencyRecovery();
      expect(STATE.safeSorties).toBe(0);
      expect(getContractStreakMultiplier()).toBe(1.0);
    });
  });

  describe('SessionMode State Machine & Escape Unwinding', () => {
    it('enforces valid phase progression, mutually exclusive overlays, and Escape precedence', () => {
      const sm = createSessionMode();
      const events = [];
      const unsub = sm.subscribe((ev) => events.push(ev));

      expect(sm.getPhase()).toBe(SESSION_PHASES.BOOT_BLACKOUT);
      expect(sm.isBootSequence()).toBe(true);
      expect(sm.isFlightActive()).toBe(false);

      // Cannot jump directly into overlays or launch from boot
      expect(sm.beginLaunch()).toBe(false);
      expect(sm.openDrydock()).toBe(false);
      expect(sm.handleEscape()).toBe('ignored');

      expect(sm.enterOrionReboot()).toBe(true);
      expect(sm.getPhase()).toBe(SESSION_PHASES.ORION_REBOOT);
      expect(sm.enterDocksideOrbit()).toBe(true);
      expect(sm.isDockShowcase()).toBe(true);
      expect(sm.beginLaunch()).toBe(true);
      expect(sm.isLaunching()).toBe(true);
      expect(sm.completeLaunch()).toBe(true);

      expect(sm.getPhase()).toBe(SESSION_PHASES.ACTIVE_FLIGHT);
      expect(sm.isFlightActive()).toBe(true);
      expect(sm.shouldDuckAudio()).toBe(false);

      // Escape during flight opens pause; opening controls then pressing Escape unwinds cleanly
      expect(sm.handleEscape()).toBe('open_pause');
      expect(sm.isPauseOpen()).toBe(true);
      expect(sm.isFlightActive()).toBe(false);
      expect(sm.shouldDuckAudio()).toBe(true);
      expect(sm.openDrydock()).toBe(false); // cannot stack drydock over pause

      expect(sm.openControls()).toBe(true);
      expect(sm.isControlsOpen()).toBe(true);
      expect(sm.handleEscape()).toBe('close_controls');
      expect(sm.isPauseOpen()).toBe(true);
      expect(sm.isControlsOpen()).toBe(false);
      expect(sm.handleEscape()).toBe('resume_flight');
      expect(sm.isFlightActive()).toBe(true);

      // Drydock camera mode + Escape unwind + Manual restrictions
      expect(sm.openDrydock()).toBe(true);
      expect(sm.getCameraStageMode()).toBe('DRYDOCK_INSPECT');
      expect(sm.toggleManual(true)).toBe(false); // blocked while docked in drydock
      expect(sm.handleEscape()).toBe('close_drydock');
      expect(sm.getCameraStageMode()).toBe(SESSION_PHASES.ACTIVE_FLIGHT);

      expect(sm.toggleManual(true)).toBe(true);
      expect(sm.isManualOpen()).toBe(true);
      expect(sm.handleEscape()).toBe('close_manual');
      expect(sm.isFlightActive()).toBe(true);

      // Verify transition notification metadata
      const pauseEvent = events.find((e) => e.reason === 'open_pause');
      expect(pauseEvent.wasFlightActive).toBe(true);
      expect(pauseEvent.flightActive).toBe(false);
      expect(pauseEvent.overlay).toBe(SESSION_OVERLAYS.PAUSE);

      unsub();
      expect(sm.abortToHangar()).toBe(true);
      expect(sm.isDockShowcase()).toBe(true);
      expect(sm.getOverlay()).toBe(SESSION_OVERLAYS.NONE);
    });
  });

  describe('WorldStage Geometry Contact Primitives', () => {
    it('resolves elastic sphere impacts, TITAN-IX ring breach windows, Star-Forge OBB struts, and spatial hits', () => {
      const pos = new THREE.Vector3(0, 0, 12);
      const vel = new THREE.Vector3(0, 0, -20);
      const toCenterScratch = new THREE.Vector3();
      const impacts = [];

      const astHits = resolveSphereContacts({
        position: pos,
        velocity: vel,
        shipRadius: 2.2,
        bounceFactor: 1.45,
        candidates: [
          { position: new THREE.Vector3(0, 0, 0), radius: 11, respawnTimer: 0 },
          { position: new THREE.Vector3(0, 0, 12), radius: 5, respawnTimer: 2.0 } // respawning, ignored
        ],
        toCenterScratch,
        onImpact: (n, spd) => impacts.push({ z: n.z, spd })
      });

      expect(astHits).toBe(1);
      expect(pos.z).toBeCloseTo(13.24, 2);
      expect(vel.z).toBeGreaterThan(0); // reflected back
      expect(impacts[0].spd).toBeCloseTo(20, 4);

      // TITAN-IX torus ring collision: inside solid ring bounces, inside angular breach window passes cleanly
      const idMat = new THREE.Matrix4();
      const breachRing = [{ z: 0, halfThick: 4, innerR: 20, outerR: 28, breachCenter: 0, breachHalf: 0.4 }];
      const shipInSolid = new THREE.Vector3(-24, 0, 0); // theta = pi (away from breach at 0)
      const velInSolid = new THREE.Vector3(10, 0, 0);
      const solidHits = resolveRingBreachContacts({
        position: shipInSolid,
        velocity: velInSolid,
        shipRadius: 2.2,
        bounceFactor: 1.45,
        ringColliders: breachRing,
        invMatrix: idMat,
        worldMatrix: idMat,
        localShipScratch: new THREE.Vector3(),
        localNormalScratch: new THREE.Vector3(),
        worldNormalScratch: new THREE.Vector3(),
        onImpact: null
      });
      expect(solidHits).toBe(1);

      const shipInBreach = new THREE.Vector3(24, 0, 0); // theta = 0 (inside breachCenter=0 window)
      const velInBreach = new THREE.Vector3(-10, 0, 0);
      const breachHits = resolveRingBreachContacts({
        position: shipInBreach,
        velocity: velInBreach,
        shipRadius: 2.2,
        bounceFactor: 1.45,
        ringColliders: breachRing,
        invMatrix: idMat,
        worldMatrix: idMat,
        localShipScratch: new THREE.Vector3(),
        localNormalScratch: new THREE.Vector3(),
        worldNormalScratch: new THREE.Vector3(),
        onImpact: null
      });
      expect(breachHits).toBe(0);

      // Star-Forge OBB strut collision & active asteroid hit detection
      const strutPos = new THREE.Vector3(0, 3.2, 0);
      const strutVel = new THREE.Vector3(0, -14, 0);
      const strutHits = resolveObbStrutContacts({
        position: strutPos,
        velocity: strutVel,
        shipRadius: 2.2,
        bounceFactor: 1.45,
        strutColliders: [{ cx: 0, cy: 0, cz: 0, rotZ: 0, halfX: 5, halfY: 2, halfZ: 2 }],
        invMatrix: idMat,
        worldMatrix: idMat,
        localShipScratch: new THREE.Vector3(),
        localBoxPtScratch: new THREE.Vector3(),
        localClosestScratch: new THREE.Vector3(),
        localNormalScratch: new THREE.Vector3(),
        worldNormalScratch: new THREE.Vector3(),
        onImpact: null
      });
      expect(strutHits).toBe(1);
      expect(strutVel.y).toBeGreaterThan(0);

      const hit = checkSphereListHit(
        new THREE.Vector3(10, 0, 0),
        [
          { position: new THREE.Vector3(10, 0, 0), radius: 2, respawnTimer: 1.5 },
          { position: new THREE.Vector3(11.5, 0, 0), radius: 1.5, respawnTimer: 0 }
        ],
        0.5
      );
      expect(hit).toBeTruthy();
      expect(hit.radius).toBe(1.5);
    });
  });
});
