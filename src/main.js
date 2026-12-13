import {
  CONFIG,
  SHIP_CLASSES,
  STATE,
  SCRATCH,
  recomputeProgression,
  advanceOnboardingStep,
  getCargoTotal,
  triggerFieldAdvisory,
  advanceContract,
  useRepairKit,
  emitStateChange
} from './state/gameState.js';
import { audioEngine } from './audio/audioEngine.js';
import { createWorldScene } from './engine/worldScene.js';
import { createCombatSystem } from './engine/combatSystem.js';
import { createFlightController } from './engine/flightPhysics.js';
import { createUIManager } from './ui/uiManager.js';
import { createTelemetryOverlay } from './ui/telemetryOverlay.js';

const canvas = document.getElementById('viewport-canvas');
const world = createWorldScene(canvas);
const combat = createCombatSystem({
  scene: world.scene,
  shipGroup: world.shipGroup,
  camera: world.camera,
  asteroids: world.asteroids,
  queryLocalAsteroids: world.queryLocalAsteroids,
  spawnSparks: world.spawnSparks,
  spawnOreChunk: world.spawnOreChunk,
  audio: audioEngine
});

let ui = null;
const flight = createFlightController({
  world,
  audio: audioEngine,
  callbacks: {
    onShowHud: () => ui?.showHud(),
    onLaunchComplete: (cls) => ui?.onLaunchComplete(cls)
  }
});

ui = createUIManager({
  world,
  audio: audioEngine,
  flight,
  onToggleTelemetry: () => telemetry.toggle(false)
});

const telemetry = createTelemetryOverlay({
  world,
  flight,
  audio: audioEngine
});

function handleSonarTrigger() {
  if (STATE.sonarCooldown > 0) return;
  if (STATE.energy < CONFIG.world.sonarCost) {
    emitStateChange('toast', { message: `INSUFFICIENT CAPACITOR (${CONFIG.world.sonarCost} REQ)` });
    return;
  }
  const contacts = world.triggerSonarWave(() => audioEngine.playBeaconDecrypt());
  if (!contacts) return;
  STATE.energy = Math.max(0, STATE.energy - CONFIG.world.sonarCost);
  audioEngine.playSonarPing();
  ui.updateSonarList(contacts);
}

flight.attachInputs({
  isInputFocused: () => ui.isCallsignFocused(),
  blurInput: () => ui.blurCallsign(),
  onSonar: handleSonarTrigger,
  onEscape: () => ui.handleEscape(),
  onToggleDrydock: () => {
    if (STATE.drydockOpen) {
      ui.closeDrydock();
      return;
    }
    if (!STATE.playing) return;
    const dForge = world.shipGroup.position.distanceTo(CONFIG.world.starForgePos);
    const curSpd = STATE.velocity.length();
    if (dForge > CONFIG.world.dockMaxRange) {
      emitStateChange('toast', { message: `DOCKING DENIED: APPROACH WITHIN ${CONFIG.world.dockMaxRange}M (${Math.round(dForge)}M)` });
      return;
    }
    if (curSpd >= CONFIG.world.dockMaxSpeed) {
      emitStateChange('toast', { message: `DOCKING DENIED: REDUCE SPEED < ${CONFIG.world.dockMaxSpeed} u/s (${curSpd.toFixed(1)})` });
      return;
    }
    ui.openDrydock('refinery');
  },
  onToggleFlightAssist: () => {
    STATE.flightAssist = !STATE.flightAssist;
    audioEngine.playFlightAssistToggle(STATE.flightAssist);
    emitStateChange('toast', { message: STATE.flightAssist ? 'FLIGHT ASSIST: ON' : 'FLIGHT ASSIST: OFF (NEWTONIAN DRIFT)' });
  },
  onToggleTelemetry: (shiftKey) => telemetry.toggle(shiftKey),
  onToggleManual: () => ui.toggleFieldManual(),
  onRepairKit: () => useRepairKit(),
  onToggleAudio: () => ui.toggleAudioMute(),
  onToggleFloodlight: () => world.toggleFloodlights(),
  onEmergencyRecovery: () => combat.resetAll()
});

// Boot application state, visuals & Phase 1 Opening Blackout sequence
ui.syncAudioButtons();
world.applyQualityPreset(STATE.quality);
recomputeProgression(false);
STATE.hull = STATE.maxHull;
ui.refreshPilotUI();
ui.startIntroSequence();

// Main requestAnimationFrame Simulation Loop
let lastNow = performance.now();
let elapsed = 0;
let rafId = 0;

function tick(now) {
  rafId = requestAnimationFrame(tick);
  const rawMs = Math.max(0.5, now - lastNow);
  const rawDt = rawMs * 0.001;
  const dt = Math.min(0.05, rawDt);
  lastNow = now;
  elapsed += dt;

  world.evaluateAutoAdaptiveScaler(now, rawMs);
  world.updateEnvironment(dt, elapsed);

  const phase = ui.getCinematicPhase();
  let curSpd = 0;
  let isBoosting = false;
  let maxSpd = (SHIP_CLASSES[STATE.shipClass] || SHIP_CLASSES.vanguard).baseSpeed;

  if (STATE.drydockOpen) {
    world.updateCinematicCamera(dt, rawDt, elapsed, 'DRYDOCK_INSPECT', {});
  } else if (phase === 'ACTIVE_FLIGHT') {
    const step = flight.stepFlightPhysics(dt, rawDt, elapsed);
    curSpd = step.curSpd;
    isBoosting = step.isBoosting;
    maxSpd = step.maxSpd;
  } else {
    world.updateCinematicCamera(dt, rawDt, elapsed, phase, {
      onShowHud: () => ui.showHud(),
      onLaunchComplete: (cls) => {
        ui.setCinematicPhase('ACTIVE_FLIGHT');
        ui.onLaunchComplete(cls);
      }
    });
  }

  if (STATE.playing && !STATE.tourCompleted) {
    if (STATE.tourStep === 0 && SCRATCH.thrust.lengthSq() > 0.001) {
      STATE.thrustAccumTime += dt;
      if (STATE.thrustAccumTime >= 1.5) advanceOnboardingStep(0);
    } else if (STATE.tourStep === 1 && STATE.rotAccumRad >= Math.PI / 4) {
      advanceOnboardingStep(1);
    } else if (STATE.tourStep === 3 && (STATE.cargo[0] >= 15 || STATE.tourTitanium >= 15)) {
      advanceOnboardingStep(3);
    }
  }

  // Contextual one-time ORION Field Advisories during active flight
  if (STATE.playing) {
    if (getCargoTotal() / Math.max(1, STATE.cargoCapacity) > 0.75) triggerFieldAdvisory('cargoMass');
    if (STATE.heat > 80) triggerFieldAdvisory('overheat');
    if (STATE.currentRegion === 'KELP_NEBULA') triggerFieldAdvisory('kelpNebula');
    if (STATE.currentRegion === 'MAGNETAR_TRENCH' || STATE.droneThreatActive) triggerFieldAdvisory('magnetar');
  }

  const wantsMining =
    STATE.playing &&
    !STATE.thermalLockout &&
    (STATE.miningActive || STATE.keys['KeyF'] || STATE.touch.mine) &&
    STATE.energy > 1.5;

  const { bestAst, bestDist, extracting, dForge, inShip } = world.updateCombatAndHarvest(dt, {
    isBoosting: isBoosting || phase === 'LAUNCH_TRANSITION',
    wantsMining,
    onOreCollected: (oreType, comboStep) => audioEngine.playCrystalPickup(oreType, comboStep)
  });
  combat.update(dt, wantsMining);

  if (dForge > 54) {
    STATE.dockAutoSuppressed = false;
    if (STATE.playing) STATE.sortieActive = true;
  }
  if (STATE.playing && dForge <= CONFIG.world.dockMaxRange && curSpd < CONFIG.world.dockMaxSpeed && !STATE.drydockOpen && !STATE.dockAutoSuppressed) {
    ui.openDrydock('refinery');
  }
  if (inShip && STATE.playing) {
    advanceContract('wreck', 1);
  }

  const launchBoostAudio = phase === 'LAUNCH_TRANSITION';
  audioEngine.updateContinuous(
    launchBoostAudio ? 0.85 : Math.min(1, curSpd / Math.max(1, maxSpd)),
    isBoosting || launchBoostAudio,
    wantsMining,
    extracting,
    STATE.playing ? STATE.magnetarShearRatio : 0
  );

  ui.updateFrame(dt, { curSpd, isBoosting, bestAst, bestDist, dForge, inShip });
  telemetry.update(dt);
  world.render();
}

rafId = requestAnimationFrame(tick);

// Proper resource & listener disposal on unload
function cleanupAll() {
  cancelAnimationFrame(rafId);
  telemetry.dispose();
  ui.dispose();
  flight.dispose();
  combat.dispose();
  audioEngine.dispose();
  world.dispose();
}

window.addEventListener('pagehide', cleanupAll, { once: true });
