import * as THREE from 'three';
import {
  CONFIG,
  SHIP_CLASSES,
  STATE,
  SCRATCH,
  computeShipMass,
  computeCollisionDamage,
  computeThermalStep,
  computeMagnetarShearForce,
  computeMagnetarHullDrain,
  applyShieldedDamage,
  computeShieldRegenStep,
  executeEmergencyRecovery,
  emitStateChange
} from '../state/gameState.js';
import { sessionMode } from '../state/sessionMode.js';

export function createFlightController({ world, canvas, audio, callbacks }) {
  const {
    camera,
    shipGroup,
    resolveHullContacts,
    resetShipToDockBay,
    triggerArcDischargeVisual
  } = world;
  const cleanupFns = [];
  const arcOriginScratch = new THREE.Vector3();
  const magSwirlScratch = new THREE.Vector3();
  let arcHazardTimer = 3.5;
  let thermalAlarmCooldown = 0;
  let handlersRef = null;

  function requestSafePointerLock() {
    if (STATE.touchMode || !canvas.requestPointerLock) return;
    try {
      const res = canvas.requestPointerLock();
      if (res && typeof res.catch === 'function') res.catch(() => {});
    } catch {}
  }

  function exitSafePointerLock() {
    if (document.pointerLockElement === canvas && document.exitPointerLock) {
      document.exitPointerLock();
    }
  }

  function applyElasticImpact(normal, impactSpeed) {
    if (impactSpeed <= 8) return;
    const dmg = computeCollisionDamage(impactSpeed, STATE.upgrades.hull);
    if (dmg > 0) {
      STATE.hull = Math.max(0, STATE.hull - dmg);
    }
    STATE.damageFlash = 0.68;
    STATE.shake = Math.max(STATE.shake, 0.42);
    camera.getWorldQuaternion(SCRATCH.rotQuat);
    SCRATCH.right.set(1, 0, 0).applyQuaternion(SCRATCH.rotQuat);
    const pan = Math.max(-0.95, Math.min(0.95, -normal.dot(SCRATCH.right)));
    audio.playHullImpact(impactSpeed, pan);
  }

  function resolveWorldCollisions(dt) {
    resolveHullContacts({
      shipRadius: CONFIG.physics.shipRadius,
      restitution: CONFIG.physics.restitution,
      velocity: STATE.velocity,
      onImpact: applyElasticImpact
    });

    // Emergency Escape Pod Recovery on 0 HP
    if (STATE.hull <= 0) {
      executeEmergencyRecovery();
      handlersRef?.onEmergencyRecovery?.();
      resetShipToDockBay();
      return;
    }

    if (STATE.hull < STATE.maxHull && STATE.currentRegion !== 'MAGNETAR_TRENCH') {
      STATE.hull = Math.min(STATE.maxHull, STATE.hull + dt * (1.5 + (STATE.shieldLevel - 1) * 1.1));
    }
  }

  function stepFlightPhysics(dt, rawDt, elapsed) {
    const cls = SHIP_CLASSES[STATE.shipClass] || SHIP_CLASSES.vanguard;
    const totalMass = computeShipMass(STATE.shipClass, STATE.cargo);
    STATE.currentMass = totalMass;
    const hullMass = cls.hullMass || 10;
    const massInertiaRatio = hullMass / Math.max(1, totalMass);
    const rotInertia = Math.max(0.32, massInertiaRatio);

    const flightActive = sessionMode.isFlightActive();
    const thrustMult = 1 + (STATE.thrustLevel - 1) * 0.16;
    const k = STATE.keys;
    const wantsBoost = flightActive && (k['ShiftLeft'] || k['ShiftRight'] || STATE.touch.boost);
    const isBoosting = wantsBoost && !STATE.thermalLockout && STATE.energy > 2;
    const isMiningInput = flightActive && !STATE.thermalLockout && (STATE.miningActive || k['KeyF'] || STATE.touch.mine) && STATE.energy > 1.5;

    if (flightActive) {
      STATE.angVel.y -= STATE.mouseDeltaX * CONFIG.physics.mouseSensitivity * rotInertia;
      STATE.angVel.x -= STATE.mouseDeltaY * CONFIG.physics.mouseSensitivity * rotInertia;
      STATE.mouseDeltaX = 0;
      STATE.mouseDeltaY = 0;

      STATE.angVel.y += STATE.touch.yaw * 1.9 * rotInertia * dt;
      STATE.angVel.x += STATE.touch.pitch * 1.6 * rotInertia * dt;

      const rollIn = (k['KeyQ'] ? 1 : 0) - (k['KeyE'] ? 1 : 0) + STATE.touch.roll;
      STATE.angVel.z += rollIn * cls.rollAccel * rotInertia * dt;
    } else {
      STATE.mouseDeltaX = 0;
      STATE.mouseDeltaY = 0;
    }

    if (STATE.flightAssist) {
      STATE.angVel.multiplyScalar(Math.exp(-CONFIG.physics.angularDrag * (0.4 + 0.6 * rotInertia) * dt));
    }
    STATE.angVel.x = Math.max(-3.2, Math.min(3.2, STATE.angVel.x));
    STATE.angVel.y = Math.max(-3.2, Math.min(3.2, STATE.angVel.y));
    STATE.angVel.z = Math.max(-3.2, Math.min(3.2, STATE.angVel.z));

    SCRATCH.qPitch.setFromAxisAngle(SCRATCH.axisX, STATE.angVel.x * dt * 16.0);
    SCRATCH.qYaw.setFromAxisAngle(SCRATCH.axisY, STATE.angVel.y * dt * 16.0);
    SCRATCH.qRoll.setFromAxisAngle(SCRATCH.axisZ, STATE.angVel.z * dt);
    shipGroup.quaternion.multiply(SCRATCH.qYaw).multiply(SCRATCH.qPitch).multiply(SCRATCH.qRoll).normalize();
    if (flightActive && !STATE.tourCompleted && STATE.tourStep === 1) {
      STATE.rotAccumRad = (STATE.rotAccumRad || 0) + Math.hypot(STATE.angVel.x * 16.0, STATE.angVel.y * 16.0, STATE.angVel.z) * dt;
    }

    SCRATCH.fwd.set(0, 0, -1).applyQuaternion(shipGroup.quaternion);
    SCRATCH.right.set(1, 0, 0).applyQuaternion(shipGroup.quaternion);
    SCRATCH.up.set(0, 1, 0).applyQuaternion(shipGroup.quaternion);

    SCRATCH.thrust.set(0, 0, 0);
    if (flightActive) {
      const surge = (k['KeyW'] ? 1 : 0) - (k['KeyS'] ? 1 : 0) + STATE.touch.surge;
      const strafe = (k['KeyD'] ? 1 : 0) - (k['KeyA'] ? 1 : 0) + STATE.touch.strafe;
      const heave = (k['Space'] ? 1 : 0) - ((k['ControlLeft'] || k['ControlRight']) ? 1 : 0) + STATE.touch.vertical;
      SCRATCH.thrust.addScaledVector(SCRATCH.fwd, surge);
      SCRATCH.thrust.addScaledVector(SCRATCH.right, strafe);
      SCRATCH.thrust.addScaledVector(SCRATCH.up, heave);
    }

    // Newtonian force F = m * a => a = F / M_total
    const baseThrustScale = STATE.tuning?.thrustMult ?? 1.0;
    const dampingScale = STATE.tuning?.dampingMult ?? 1.0;
    const coolRate = STATE.tuning?.thermalCoolRate ?? 18.5;
    const magK = STATE.tuning?.magnetarK ?? CONFIG.world.magnetarK;

    const activeBoostBurn = isBoosting && SCRATCH.thrust.lengthSq() > 0.01;
    const thrustForce = cls.accel * hullMass * thrustMult * baseThrustScale * (activeBoostBurn ? 2.15 : 1.0);
    const newtonianAccel = thrustForce / Math.max(1, totalMass);
    STATE.telemetry.twr = thrustForce / Math.max(1, totalMass * 9.81);

    let capNetRate = 0;
    if (activeBoostBurn) {
      STATE.energy = Math.max(0, STATE.energy - cls.boostDrain * dt);
      STATE.shake = Math.max(STATE.shake, 0.085);
      capNetRate -= cls.boostDrain;
    } else if (isMiningInput) {
      capNetRate -= 13;
    } else {
      STATE.energy = Math.min(STATE.maxEnergy, STATE.energy + STATE.energyRegen * dt);
      capNetRate += STATE.energyRegen;
    }

    // Unified Thermal Heat Gauge & 3.0s Emergency Vent Lockout
    let heatRate = -coolRate;
    if (activeBoostBurn || isMiningInput) {
      heatRate = (activeBoostBurn ? 39.0 : 0) + (isMiningInput ? 35.0 : 0);
    }
    const therm = computeThermalStep({
      heat: STATE.heat,
      thermalLockout: STATE.thermalLockout,
      thermalLockoutTimer: STATE.thermalLockoutTimer,
      heatRate,
      dt
    });
    STATE.heat = therm.heat;
    STATE.thermalLockout = therm.thermalLockout;
    STATE.thermalLockoutTimer = therm.thermalLockoutTimer;
    if (therm.crossedWarning) {
      audio.playThermalWarningPulse();
      thermalAlarmCooldown = 0.85;
      emitStateChange('toast', { message: 'THERMAL WARNING: CORE HEAT >85%' });
    } else if (flightActive && !STATE.thermalLockout && STATE.heat > 85) {
      thermalAlarmCooldown -= dt;
      if (thermalAlarmCooldown <= 0) {
        audio.playThermalWarningPulse();
        thermalAlarmCooldown = 0.85;
      }
    } else {
      thermalAlarmCooldown = 0;
    }
    if (therm.triggeredLockout) {
      audio.playEmergencyVentHiss(1.65);
      emitStateChange('toast', { message: 'EMERGENCY THERMAL VENT — 3.0S LOCKOUT' });
    }

    // Region-Specific Environmental Hazard Physics
    let fMagLocal = 0;
    if (flightActive) {
      if (STATE.currentRegion !== 'MAGNETAR_TRENCH') {
        STATE.magnetarShearRatio = 0;
      }
      if (STATE.currentRegion === 'KELP_NEBULA' && STATE.upgrades.sonar < 2) {
        STATE.energy = Math.max(0, STATE.energy - 1.5 * dt);
        capNetRate -= 1.5;
      } else if (STATE.currentRegion === 'DERELICT_GRAVEYARD') {
        arcHazardTimer -= dt;
        if (arcHazardTimer <= 0) {
          arcHazardTimer = 4.5 + Math.random() * 2.0;
          arcOriginScratch.set(
            shipGroup.position.x + (Math.random() - 0.5) * 42,
            shipGroup.position.y + (Math.random() - 0.5) * 32,
            shipGroup.position.z + (Math.random() - 0.5) * 42
          );
          triggerArcDischargeVisual?.(arcOriginScratch, shipGroup.position);
          STATE.energy = Math.max(0, STATE.energy - 14);
          const arcRes = applyShieldedDamage(STATE, 6 * cls.armorMult);
          if (arcRes.shieldAbsorbed > 0) audio.playShieldImpact(0.65);
          STATE.damageFlash = arcRes.hullDamage > 0 ? 0.45 : 0.16;
          STATE.shake = Math.max(STATE.shake, 0.35);
          audio.playArcShock();
          emitStateChange('toast', { message: 'LEVIATHAN ARC DISCHARGE — EMP SHOCK' });
        }
      } else if (STATE.currentRegion === 'MAGNETAR_TRENCH') {
        SCRATCH.toCenter.subVectors(CONFIG.world.magnetarPos, shipGroup.position);
        const dMag = SCRATCH.toCenter.length();
        const cycleShearMult = STATE.magnetarCycle?.shearMult ?? 1.0;
        fMagLocal = computeMagnetarShearForce(dMag, magK) * cycleShearMult;
        STATE.magnetarShearRatio = Math.max(0, Math.min(1, fMagLocal / 8.0));
        if (dMag > 0.01) {
          SCRATCH.toCenter.divideScalar(dMag);
          magSwirlScratch.crossVectors(SCRATCH.toCenter, SCRATCH.axisY).normalize();
          const magAccel = fMagLocal / Math.max(1, totalMass);
          STATE.velocity.addScaledVector(SCRATCH.toCenter, magAccel * 0.45 * dt);
          STATE.velocity.addScaledVector(magSwirlScratch, magAccel * 0.85 * dt);
        }
        const magDrain = computeMagnetarHullDrain(STATE.upgrades.hull);
        applyShieldedDamage(STATE, magDrain * dt);
      }

      // Energy Shield Regeneration after 3.5s delay & Capacitor > 25%
      const sRegen = computeShieldRegenStep({
        shield: STATE.shield,
        maxShield: STATE.maxShield,
        energy: STATE.energy,
        maxEnergy: STATE.maxEnergy,
        regenDelayTimer: STATE.shieldRegenDelayTimer,
        dt
      });
      STATE.shield = sRegen.shield;
      STATE.energy = sRegen.energy;
      STATE.shieldRegenDelayTimer = sRegen.regenDelayTimer;
      STATE.shieldRegenerating = sRegen.regenerating;
      capNetRate -= sRegen.capDrawRate;
    } else {
      STATE.magnetarShearRatio = 0;
      STATE.shieldRegenerating = false;
      STATE.pulseFiring = false;
    }
    STATE.telemetry.capNetRate = capNetRate;
    STATE.telemetry.magnetarForce = fMagLocal;

    let appliedAccelMag = 0;
    if (SCRATCH.thrust.lengthSq() > 0.001) {
      const len = Math.min(1, SCRATCH.thrust.length());
      appliedAccelMag = len * newtonianAccel;
      SCRATCH.thrust.normalize().multiplyScalar(appliedAccelMag * dt);
      STATE.velocity.add(SCRATCH.thrust);
    }
    STATE.telemetry.accelMag = appliedAccelMag;

    if (STATE.flightAssist) {
      STATE.velocity.multiplyScalar(Math.exp(-cls.drag * dampingScale * massInertiaRatio * dt));
    }

    const maxSpd = (isBoosting ? cls.boostSpeed : cls.baseSpeed) * thrustMult;
    const hardCap = STATE.flightAssist ? maxSpd : cls.boostSpeed * thrustMult;
    const curSpd = STATE.velocity.length();
    if (curSpd > hardCap) STATE.velocity.multiplyScalar(hardCap / curSpd);

    shipGroup.position.addScaledVector(STATE.velocity, dt);
    shipGroup.updateMatrixWorld();

    const targetFov = isBoosting ? CONFIG.physics.boostFov : CONFIG.physics.baseFov;
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 7);
      camera.updateProjectionMatrix();
    }

    if (!STATE.reducedMotion && STATE.shake > 0.001) {
      camera.position.set((Math.random() - 0.5) * STATE.shake * 0.14, (Math.random() - 0.5) * STATE.shake * 0.14, 0);
      camera.quaternion.identity();
      STATE.shake *= Math.exp(-10 * dt);
    } else {
      STATE.shake = 0;
      camera.position.set(0, 0, 0);
      camera.quaternion.identity();
    }

    resolveWorldCollisions(dt);
    return { curSpd, isBoosting: activeBoostBurn, maxSpd };
  }

  function attachInputs(handlers) {
    handlersRef = handlers;
    const onKeyDown = (e) => {
      audio.unlock();
      if (handlers.isInputFocused?.()) {
        if (e.code === 'Enter') handlers.blurInput?.();
        return;
      }
      const code = e.code;
      const flightActive = sessionMode.isFlightActive();
      if (code === 'Tab') {
        e.preventDefault();
        if (flightActive) handlers.onSonar?.();
        return;
      }
      if (code === 'Space' && flightActive) e.preventDefault();
      STATE.keys[code] = true;

      if (code === 'KeyC' && flightActive) STATE.pulseFiring = true;

      if (code === 'F3') {
        e.preventDefault();
        handlers.onToggleTelemetry?.(e.shiftKey);
        return;
      }
      if (code === 'Escape') {
        handlers.onEscape?.();
        return;
      }
      if (code === 'KeyB') handlers.onToggleDrydock?.();
      else if (code === 'KeyH') handlers.onToggleManual?.();
      else if (code === 'KeyZ' && flightActive) handlers.onToggleFlightAssist?.();
      else if (code === 'KeyX' && flightActive) handlers.onRepairKit?.();
      else if (code === 'KeyM') handlers.onToggleAudio?.();
      else if (code === 'KeyL' && flightActive) handlers.onToggleFloodlight?.();
    };

    const onKeyUp = (e) => {
      STATE.keys[e.code] = false;
      if (e.code === 'KeyC') STATE.pulseFiring = false;
    };

    const onMouseDown = (e) => {
      audio.unlock();
      if (!sessionMode.isFlightActive() || STATE.telemetryTuning) return;
      const isLocked = document.pointerLockElement === canvas;
      if (!STATE.touchMode && !isLocked) requestSafePointerLock();
      if (e.button === 0) {
        if (isLocked) {
          STATE.pulseFiring = true;
        } else {
          STATE.draggingLook = true;
        }
      }
    };

    const onMouseUp = (e) => {
      if (e.button === 0) {
        STATE.pulseFiring = false;
        STATE.miningActive = false;
        STATE.draggingLook = false;
      }
    };

    const onMouseMove = (e) => {
      if (!sessionMode.isFlightActive() || STATE.telemetryTuning) return;
      if (document.pointerLockElement === canvas || STATE.draggingLook) {
        STATE.mouseDeltaX += e.movementX || 0;
        STATE.mouseDeltaY += e.movementY || 0;
      }
    };

    const flushHeldInputs = () => {
      for (const prop of Object.keys(STATE.keys)) STATE.keys[prop] = false;
      STATE.pulseFiring = false;
      STATE.miningActive = false;
      STATE.draggingLook = false;
      STATE.mouseDeltaX = 0;
      STATE.mouseDeltaY = 0;
      STATE.touch.boost = false;
      STATE.touch.mine = false;
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        flushHeldInputs();
        if (sessionMode.isFlightActive()) handlers.onVisibilityHide?.();
      }
    };

    const unsubSessionMode = sessionMode.subscribe(({ wasFlightActive, flightActive, prevOverlay }) => {
      if (wasFlightActive && !flightActive) {
        flushHeldInputs();
        exitSafePointerLock();
      } else if (!wasFlightActive && flightActive && prevOverlay !== 'none' && !STATE.telemetryTuning) {
        requestSafePointerLock();
      }
    });

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', flushHeldInputs);
    document.addEventListener('visibilitychange', onVisibilityChange);
    canvas.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('mousemove', onMouseMove);

    cleanupFns.push(
      unsubSessionMode,
      () => window.removeEventListener('keydown', onKeyDown),
      () => window.removeEventListener('keyup', onKeyUp),
      () => window.removeEventListener('blur', flushHeldInputs),
      () => document.removeEventListener('visibilitychange', onVisibilityChange),
      () => canvas.removeEventListener('mousedown', onMouseDown),
      () => window.removeEventListener('mouseup', onMouseUp),
      () => window.removeEventListener('mousemove', onMouseMove)
    );

    if (STATE.touchMode) {
      const touchWrap = document.getElementById('touch-controls');
      if (touchWrap) touchWrap.classList.add('active');

      const bindJoy = (zId, kId, cb) => {
        const z = document.getElementById(zId);
        const k = document.getElementById(kId);
        if (!z || !k) return;
        let tid = null;
        const maxR = 38;
        const upd = (cx, cy) => {
          const r = z.getBoundingClientRect();
          let dx = cx - (r.left + r.width * 0.5);
          let dy = cy - (r.top + r.height * 0.5);
          const d = Math.hypot(dx, dy);
          if (d > maxR) { dx = (dx / d) * maxR; dy = (dy / d) * maxR; }
          k.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
          cb(dx / maxR, dy / maxR);
        };
        const tStart = (e) => {
          e.preventDefault();
          audio.unlock();
          tid = e.changedTouches[0].identifier;
          upd(e.changedTouches[0].clientX, e.changedTouches[0].clientY);
        };
        const tMove = (e) => {
          e.preventDefault();
          for (const t of e.changedTouches) if (t.identifier === tid) upd(t.clientX, t.clientY);
        };
        const tEnd = (e) => {
          for (const t of e.changedTouches) {
            if (t.identifier === tid) {
              tid = null;
              k.style.transform = 'translate(-50%, -50%)';
              cb(0, 0);
            }
          }
        };
        z.addEventListener('touchstart', tStart, { passive: false });
        z.addEventListener('touchmove', tMove, { passive: false });
        z.addEventListener('touchend', tEnd);
        z.addEventListener('touchcancel', tEnd);
        cleanupFns.push(
          () => z.removeEventListener('touchstart', tStart),
          () => z.removeEventListener('touchmove', tMove),
          () => z.removeEventListener('touchend', tEnd),
          () => z.removeEventListener('touchcancel', tEnd)
        );
      };

      bindJoy('joy-left', 'knob-left', (nx, ny) => { STATE.touch.strafe = nx; STATE.touch.surge = -ny; });
      bindJoy('joy-right', 'knob-right', (nx, ny) => { STATE.touch.yaw = -nx; STATE.touch.pitch = -ny; });

      document.querySelectorAll('.touch-pill').forEach((b) => {
        const act = b.dataset.act;
        const setA = (p) => {
          b.classList.toggle('pressed', p);
          if (act === 'up') STATE.touch.vertical = p ? 1 : 0;
          if (act === 'down') STATE.touch.vertical = p ? -1 : 0;
          if (act === 'rollL') STATE.touch.roll = p ? 1 : 0;
          if (act === 'rollR') STATE.touch.roll = p ? -1 : 0;
          if (act === 'boost') STATE.touch.boost = p;
          if (act === 'mine') STATE.touch.mine = p;
          if (act === 'sonar' && p) handlers.onSonar?.();
        };
        const pStart = (e) => { e.preventDefault(); audio.unlock(); setA(true); };
        const pEnd = (e) => { e.preventDefault(); setA(false); };
        b.addEventListener('touchstart', pStart, { passive: false });
        b.addEventListener('touchend', pEnd, { passive: false });
        cleanupFns.push(
          () => b.removeEventListener('touchstart', pStart),
          () => b.removeEventListener('touchend', pEnd)
        );
      });
    }
  }

  function dispose() {
    for (const fn of cleanupFns) fn();
    cleanupFns.length = 0;
  }

  return {
    requestSafePointerLock,
    exitSafePointerLock,
    stepFlightPhysics,
    attachInputs,
    dispose
  };
}
