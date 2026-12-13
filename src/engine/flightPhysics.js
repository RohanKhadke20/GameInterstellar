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

export function createFlightController({ world, audio, callbacks }) {
  const {
    canvas,
    camera,
    shipGroup,
    cockpitRig,
    shipExterior,
    asteroids,
    megashipGroup,
    megashipInvMatrix,
    shipRingColliders,
    starForgeGroup,
    starForgeInvMatrix,
    forgeStrutColliders,
    queryNeighborAsteroids,
    triggerArcDischargeVisual
  } = world;
  const cleanupFns = [];
  const collisionAstBuffer = [];
  const arcOriginScratch = new THREE.Vector3();
  const magSwirlScratch = new THREE.Vector3();
  const localBoxPt = new THREE.Vector3();
  const localClosest = new THREE.Vector3();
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
    const cls = SHIP_CLASSES[STATE.shipClass] || SHIP_CLASSES.vanguard;
    const R = CONFIG.physics.shipRadius;
    const bounceFactor = 1 + CONFIG.physics.restitution;

    // 1. Asteroid bounding-sphere elastic collisions (3x3x3 spatial hash query)
    const nearbyAsts = queryNeighborAsteroids
      ? queryNeighborAsteroids(shipGroup.position, collisionAstBuffer)
      : asteroids;
    for (let i = 0; i < nearbyAsts.length; i++) {
      const a = nearbyAsts[i];
      if (a.respawnTimer > 0) continue;
      SCRATCH.toCenter.subVectors(shipGroup.position, a.position);
      const dist = SCRATCH.toCenter.length();
      const minD = a.radius + R;
      if (dist < minD && dist > 0.0001) {
        SCRATCH.toCenter.divideScalar(dist);
        shipGroup.position.copy(a.position).addScaledVector(SCRATCH.toCenter, minD + 0.04);
        const vn = STATE.velocity.dot(SCRATCH.toCenter);
        if (vn < 0) {
          const impact = -vn;
          STATE.velocity.addScaledVector(SCRATCH.toCenter, -bounceFactor * vn);
          applyElasticImpact(SCRATCH.toCenter, impact);
        }
      }
    }

    // 2. TITAN-IX Derelict Megaship hull rib collisions
    SCRATCH.localShip.copy(shipGroup.position).applyMatrix4(megashipInvMatrix);
    if (Math.abs(SCRATCH.localShip.z) < 236 && SCRATCH.localShip.length() < 90) {
      const radXY = Math.hypot(SCRATCH.localShip.x, SCRATCH.localShip.y);
      const theta = Math.atan2(SCRATCH.localShip.y, SCRATCH.localShip.x);
      const normTheta = theta < 0 ? theta + Math.PI * 2 : theta;

      for (let i = 0; i < shipRingColliders.length; i++) {
        const rc = shipRingColliders[i];
        if (Math.abs(SCRATCH.localShip.z - rc.z) < rc.halfThick + R) {
          let inBreach = false;
          if (rc.breachCenter > -10) {
            let diff = Math.abs(normTheta - rc.breachCenter);
            if (diff > Math.PI) diff = Math.PI * 2 - diff;
            if (diff < rc.breachHalf) inBreach = true;
          }
          if (!inBreach && radXY > rc.innerR - R && radXY < rc.outerR + R) {
            const midR = (rc.innerR + rc.outerR) * 0.5;
            const push = radXY < midR ? (rc.innerR - R) / Math.max(radXY, 0.01) : (rc.outerR + R) / Math.max(radXY, 0.01);
            SCRATCH.localNormal.set(
              (radXY < midR ? -1 : 1) * SCRATCH.localShip.x / Math.max(radXY, 0.01),
              (radXY < midR ? -1 : 1) * SCRATCH.localShip.y / Math.max(radXY, 0.01),
              0
            );
            SCRATCH.localShip.x *= push;
            SCRATCH.localShip.y *= push;
            shipGroup.position.copy(SCRATCH.localShip).applyMatrix4(megashipGroup.matrixWorld);
            SCRATCH.worldNormal.copy(SCRATCH.localNormal).transformDirection(megashipGroup.matrixWorld);
            const vn = STATE.velocity.dot(SCRATCH.worldNormal);
            if (vn < 0) {
              const impact = -vn;
              STATE.velocity.addScaledVector(SCRATCH.worldNormal, -bounceFactor * vn);
              applyElasticImpact(SCRATCH.worldNormal, impact);
            }
          }
        }
      }
    }

    // 3. Star-Forge Orbital Ring Strut OBB collisions (keeps open center bay clear for docking)
    if (starForgeInvMatrix && forgeStrutColliders && shipGroup.position.distanceTo(CONFIG.world.starForgePos) < 58) {
      SCRATCH.localShip.copy(shipGroup.position).applyMatrix4(starForgeInvMatrix);
      for (let i = 0; i < forgeStrutColliders.length; i++) {
        const s = forgeStrutColliders[i];
        const dx = SCRATCH.localShip.x - s.cx;
        const dy = SCRATCH.localShip.y - s.cy;
        const dz = SCRATCH.localShip.z - s.cz;
        const cosR = Math.cos(-s.rotZ);
        const sinR = Math.sin(-s.rotZ);
        localBoxPt.set(dx * cosR - dy * sinR, dx * sinR + dy * cosR, dz);
        localClosest.set(
          Math.max(-s.halfX, Math.min(s.halfX, localBoxPt.x)),
          Math.max(-s.halfY, Math.min(s.halfY, localBoxPt.y)),
          Math.max(-s.halfZ, Math.min(s.halfZ, localBoxPt.z))
        );
        const ex = localBoxPt.x - localClosest.x;
        const ey = localBoxPt.y - localClosest.y;
        const ez = localBoxPt.z - localClosest.z;
        const distSq = ex * ex + ey * ey + ez * ez;
        if (distSq < R * R && distSq > 1e-6) {
          const dist = Math.sqrt(distSq);
          const nxL = ex / dist;
          const nyL = ey / dist;
          const nzL = ez / dist;
          const cosF = Math.cos(s.rotZ);
          const sinF = Math.sin(s.rotZ);
          SCRATCH.localNormal.set(nxL * cosF - nyL * sinF, nxL * sinF + nyL * cosF, nzL).normalize();
          SCRATCH.localShip.addScaledVector(SCRATCH.localNormal, R - dist + 0.05);
          shipGroup.position.copy(SCRATCH.localShip).applyMatrix4(starForgeGroup.matrixWorld);
          SCRATCH.worldNormal.copy(SCRATCH.localNormal).transformDirection(starForgeGroup.matrixWorld).normalize();
          const vn = STATE.velocity.dot(SCRATCH.worldNormal);
          if (vn < 0) {
            const impact = -vn;
            STATE.velocity.addScaledVector(SCRATCH.worldNormal, -bounceFactor * vn);
            applyElasticImpact(SCRATCH.worldNormal, impact);
          }
        }
      }
    }

    // 4. Emergency Escape Pod Recovery on 0 HP
    if (STATE.hull <= 0) {
      executeEmergencyRecovery();
      handlersRef?.onEmergencyRecovery?.();
      shipGroup.position.copy(CONFIG.world.dockingBayPos);
      shipGroup.quaternion.identity();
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

    const thrustMult = 1 + (STATE.thrustLevel - 1) * 0.16;
    const k = STATE.keys;
    const wantsBoost = STATE.playing && (k['ShiftLeft'] || k['ShiftRight'] || STATE.touch.boost);
    const isBoosting = wantsBoost && !STATE.thermalLockout && STATE.energy > 2;
    const isMiningInput = STATE.playing && !STATE.thermalLockout && (STATE.miningActive || k['KeyF'] || STATE.touch.mine) && STATE.energy > 1.5;

    if (STATE.playing) {
      cockpitRig.visible = true;
      shipExterior.visible = false;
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
    if (STATE.playing && !STATE.tourCompleted && STATE.tourStep === 1) {
      STATE.rotAccumRad = (STATE.rotAccumRad || 0) + Math.hypot(STATE.angVel.x * 16.0, STATE.angVel.y * 16.0, STATE.angVel.z) * dt;
    }

    SCRATCH.fwd.set(0, 0, -1).applyQuaternion(shipGroup.quaternion);
    SCRATCH.right.set(1, 0, 0).applyQuaternion(shipGroup.quaternion);
    SCRATCH.up.set(0, 1, 0).applyQuaternion(shipGroup.quaternion);

    SCRATCH.thrust.set(0, 0, 0);
    if (STATE.playing) {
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
    } else if (STATE.playing && !STATE.thermalLockout && STATE.heat > 85) {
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
    if (STATE.playing) {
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

    cockpitRig.position.x += (-STATE.angVel.y * 0.22 - cockpitRig.position.x) * Math.min(1, dt * 8);
    cockpitRig.position.y += (STATE.angVel.x * 0.22 - cockpitRig.position.y) * Math.min(1, dt * 8);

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
      if (code === 'Tab') {
        e.preventDefault();
        if (STATE.playing) handlers.onSonar?.();
        return;
      }
      if (code === 'Space' && STATE.playing) e.preventDefault();
      STATE.keys[code] = true;

      if (code === 'KeyC' && STATE.playing) STATE.pulseFiring = true;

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
      else if (code === 'KeyZ' && STATE.playing) handlers.onToggleFlightAssist?.();
      else if (code === 'KeyX' && STATE.playing) handlers.onRepairKit?.();
      else if (code === 'KeyM') handlers.onToggleAudio?.();
      else if (code === 'KeyL' && STATE.playing) handlers.onToggleFloodlight?.();
    };

    const onKeyUp = (e) => {
      STATE.keys[e.code] = false;
      if (e.code === 'KeyC') STATE.pulseFiring = false;
    };

    const onMouseDown = (e) => {
      audio.unlock();
      if (!STATE.playing || STATE.telemetryTuning) return;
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
      if (!STATE.playing || STATE.telemetryTuning) return;
      if (document.pointerLockElement === canvas || STATE.draggingLook) {
        STATE.mouseDeltaX += e.movementX || 0;
        STATE.mouseDeltaY += e.movementY || 0;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    canvas.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('mousemove', onMouseMove);

    cleanupFns.push(
      () => window.removeEventListener('keydown', onKeyDown),
      () => window.removeEventListener('keyup', onKeyUp),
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
