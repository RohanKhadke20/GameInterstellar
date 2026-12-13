import {
  SHIP_CLASSES,
  STATE,
  SCRATCH,
  recomputeProgression,
  advanceOnboardingStep,
  advanceContract,
  useRepairKit
} from './state/gameState.js';
import { audioEngine } from './audio/audioEngine.js';
import { createWorldScene } from './engine/worldScene.js';
import { createFlightController } from './engine/flightPhysics.js';
import { createUIManager } from './ui/uiManager.js';

const canvas = document.getElementById('viewport-canvas');
const world = createWorldScene(canvas);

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
  flight
});

function handleSonarTrigger() {
  const contacts = world.triggerSonarWave();
  if (!contacts) return;
  audioEngine.playSonarPing();
  ui.updateSonarList(contacts);
}

flight.attachInputs({
  isInputFocused: () => ui.isCallsignFocused(),
  blurInput: () => ui.blurCallsign(),
  onSonar: handleSonarTrigger,
  onEscape: () => ui.handleEscape(),
  onToggleDrydock: () => {
    if (STATE.drydockOpen) ui.closeDrydock();
    else if (STATE.playing) ui.openDrydock('refinery');
  },
  onRepairKit: () => useRepairKit(),
  onToggleAudio: () => ui.toggleAudioMute(),
  onToggleFloodlight: () => world.toggleFloodlights()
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

  if (phase === 'ACTIVE_FLIGHT') {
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
      if (STATE.thrustAccumTime > 0.45) advanceOnboardingStep(0);
    } else if (STATE.tourStep === 1 && (Math.abs(STATE.angVel.x) + Math.abs(STATE.angVel.y) + Math.abs(STATE.angVel.z) > 0.12)) {
      advanceOnboardingStep(1);
    }
  }

  const wantsMining =
    STATE.playing &&
    (STATE.miningActive || STATE.keys['KeyF'] || STATE.touch.mine) &&
    STATE.energy > 1.5;

  const { bestAst, bestDist, extracting, dForge, inShip } = world.updateCombatAndHarvest(dt, {
    isBoosting: isBoosting || phase === 'LAUNCH_TRANSITION',
    wantsMining,
    onOreCollected: (oreType) => audioEngine.playCrystalPickup(oreType)
  });

  if (dForge > 54) STATE.dockAutoSuppressed = false;
  if (STATE.playing && dForge < 44 && !STATE.drydockOpen && !STATE.dockAutoSuppressed) {
    ui.openDrydock('refinery');
  }
  if (inShip && STATE.playing) {
    advanceContract('wreck', 1);
  }

  audioEngine.updateContinuous(
    Math.min(1, curSpd / Math.max(1, maxSpd)),
    isBoosting,
    wantsMining,
    extracting
  );

  ui.updateFrame(dt, { curSpd, isBoosting, bestAst, bestDist, dForge, inShip });
  world.render();
}

rafId = requestAnimationFrame(tick);

// Proper resource & listener disposal on unload
function cleanupAll() {
  cancelAnimationFrame(rafId);
  ui.dispose();
  flight.dispose();
  audioEngine.dispose();
  world.dispose();
}

window.addEventListener('pagehide', cleanupAll, { once: true });
