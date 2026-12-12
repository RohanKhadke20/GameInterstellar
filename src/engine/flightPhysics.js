import { CONFIG, SHIP_CLASSES, STATE, SCRATCH, emitStateChange } from '../state/gameState.js';

export function createFlightController({ world, audio, callbacks }) {
  const { canvas, camera, shipGroup, cockpitRig, shipExterior, asteroids, megashipGroup, megashipInvMatrix, shipRingColliders } = world;
  const cleanupFns = [];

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

  function resolveWorldCollisions(dt) {
    const cls = SHIP_CLASSES[STATE.shipClass] || SHIP_CLASSES.vanguard;
    const shieldMult = cls.armorMult / (1 + (STATE.shieldLevel - 1) * 0.35);
    const R = CONFIG.physics.shipRadius;

    for (let i = 0; i < asteroids.length; i++) {
      const a = asteroids[i];
      SCRATCH.toCenter.subVectors(shipGroup.position, a.position);
      const dist = SCRATCH.toCenter.length();
      const minD = a.radius + R;
      if (dist < minD && dist > 0.0001) {
        SCRATCH.toCenter.divideScalar(dist);
        shipGroup.position.copy(a.position).addScaledVector(SCRATCH.toCenter, minD + 0.04);
        const vn = STATE.velocity.dot(SCRATCH.toCenter);
        if (vn < 0) {
          const impact = -vn;
          STATE.velocity.addScaledVector(SCRATCH.toCenter, -1.4 * vn);
          if (impact > 10) {
            STATE.hull = Math.max(0, STATE.hull - Math.min(22, (impact - 9) * 0.55) * shieldMult);
            STATE.damageFlash = 0.68;
            STATE.shake = Math.max(STATE.shake, 0.42);
            audio.playThud(impact / 28);
          }
        }
      }
    }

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
            if (vn < 0) STATE.velocity.addScaledVector(SCRATCH.worldNormal, -1.35 * vn);
          }
        }
      }
    }

    if (STATE.hull < STATE.maxHull) {
      STATE.hull = Math.min(STATE.maxHull, STATE.hull + dt * (1.5 + (STATE.shieldLevel - 1) * 1.1));
    }
    if (STATE.hull <= 0) {
      STATE.hull = STATE.maxHull;
      shipGroup.position.set(0, 0, 0);
      STATE.velocity.set(0, 0, 0);
      emitStateChange('toast', { message: 'EMERGENCY TELEPORT TO SECTOR ORIGIN' });
    }
  }

  function stepFlightPhysics(dt, rawDt, elapsed) {
    const cls = SHIP_CLASSES[STATE.shipClass] || SHIP_CLASSES.vanguard;
    const thrustMult = 1 + (STATE.thrustLevel - 1) * 0.16;
    const k = STATE.keys;
    const isBoosting = STATE.playing && (k['ShiftLeft'] || k['ShiftRight'] || STATE.touch.boost) && STATE.energy > 2;

    if (STATE.playing) {
      cockpitRig.visible = true;
      shipExterior.visible = false;
      STATE.angVel.y -= STATE.mouseDeltaX * CONFIG.physics.mouseSensitivity;
      STATE.angVel.x -= STATE.mouseDeltaY * CONFIG.physics.mouseSensitivity;
      STATE.mouseDeltaX = 0;
      STATE.mouseDeltaY = 0;

      STATE.angVel.y += STATE.touch.yaw * 1.9 * dt;
      STATE.angVel.x += STATE.touch.pitch * 1.6 * dt;

      const rollIn = (k['KeyQ'] ? 1 : 0) - (k['KeyE'] ? 1 : 0) + STATE.touch.roll;
      STATE.angVel.z += rollIn * cls.rollAccel * dt;
    } else {
      STATE.mouseDeltaX = 0;
      STATE.mouseDeltaY = 0;
    }

    STATE.angVel.multiplyScalar(Math.exp(-CONFIG.physics.angularDrag * dt));
    SCRATCH.qPitch.setFromAxisAngle(SCRATCH.axisX, STATE.angVel.x * dt * 16.0);
    SCRATCH.qYaw.setFromAxisAngle(SCRATCH.axisY, STATE.angVel.y * dt * 16.0);
    SCRATCH.qRoll.setFromAxisAngle(SCRATCH.axisZ, STATE.angVel.z * dt);
    shipGroup.quaternion.multiply(SCRATCH.qYaw).multiply(SCRATCH.qPitch).multiply(SCRATCH.qRoll).normalize();

    SCRATCH.fwd.set(0, 0, -1).applyQuaternion(shipGroup.quaternion);
    SCRATCH.right.set(1, 0, 0).applyQuaternion(shipGroup.quaternion);
    SCRATCH.up.set(0, 1, 0).applyQuaternion(shipGroup.quaternion);

    SCRATCH.thrust.set(0, 0, 0);
    if (STATE.playing) {
      const surge = (k['KeyW'] ? 1 : 0) - (k['KeyS'] ? 1 : 0) + STATE.touch.surge;
      const strafe = (k['KeyD'] ? 1 : 0) - (k['KeyA'] ? 1 : 0) + STATE.touch.strafe;
      const heave = (k['Space'] ? 1 : 0) - ((k['ControlLeft'] || k['ControlRight'] || k['KeyC']) ? 1 : 0) + STATE.touch.vertical;
      SCRATCH.thrust.addScaledVector(SCRATCH.fwd, surge);
      SCRATCH.thrust.addScaledVector(SCRATCH.right, strafe);
      SCRATCH.thrust.addScaledVector(SCRATCH.up, heave);
    }

    let baseAccel = cls.accel * thrustMult;
    if (isBoosting && SCRATCH.thrust.lengthSq() > 0.01) {
      baseAccel *= 2.15;
      STATE.energy = Math.max(0, STATE.energy - cls.boostDrain * dt);
      STATE.shake = Math.max(STATE.shake, 0.075);
    } else if (!STATE.miningActive && !k['KeyF'] && !STATE.touch.mine) {
      STATE.energy = Math.min(STATE.maxEnergy, STATE.energy + STATE.energyRegen * dt);
    }

    if (SCRATCH.thrust.lengthSq() > 0.001) {
      const len = Math.min(1, SCRATCH.thrust.length());
      SCRATCH.thrust.normalize().multiplyScalar(len * baseAccel * dt);
      STATE.velocity.add(SCRATCH.thrust);
    }

    STATE.velocity.multiplyScalar(Math.exp(-cls.drag * dt));
    const maxSpd = (isBoosting ? cls.boostSpeed : cls.baseSpeed) * thrustMult;
    const curSpd = STATE.velocity.length();
    if (curSpd > maxSpd) STATE.velocity.multiplyScalar(maxSpd / curSpd);

    shipGroup.position.addScaledVector(STATE.velocity, dt);
    shipGroup.updateMatrixWorld();

    const targetFov = isBoosting ? CONFIG.physics.boostFov : CONFIG.physics.baseFov;
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 7);
      camera.updateProjectionMatrix();
    }

    cockpitRig.position.x += (-STATE.angVel.y * 0.22 - cockpitRig.position.x) * Math.min(1, dt * 8);
    cockpitRig.position.y += (STATE.angVel.x * 0.22 - cockpitRig.position.y) * Math.min(1, dt * 8);

    if (!STATE.playing && !STATE.launching) {
      cockpitRig.visible = false;
      shipExterior.visible = true;
      const orbitAng = elapsed * 0.24;
      const f = SCRATCH.toCenter.copy(shipGroup.position);
      SCRATCH.menuCamWorld.set(f.x + Math.sin(orbitAng) * 14, f.y + 4.5 + Math.sin(elapsed * 0.35) * 1.8, f.z + Math.cos(orbitAng) * 14);
      SCRATCH.menuLookMat.lookAt(SCRATCH.menuCamWorld, f, SCRATCH.axisY);
      SCRATCH.menuCamQuat.setFromRotationMatrix(SCRATCH.menuLookMat);
      SCRATCH.invShipMat.copy(shipGroup.matrixWorld).invert();
      SCRATCH.invQuat.copy(shipGroup.quaternion).invert();
      camera.position.copy(SCRATCH.menuCamWorld).applyMatrix4(SCRATCH.invShipMat);
      camera.quaternion.copy(SCRATCH.invQuat).multiply(SCRATCH.menuCamQuat);
    } else if (STATE.launching) {
      STATE.launchProgress = Math.min(1, STATE.launchProgress + Math.min(0.12, rawDt) / 1.05);
      const t = STATE.launchProgress;
      const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      camera.position.lerpVectors(SCRATCH.launchStartPos, SCRATCH.zeroVec, ease);
      camera.quaternion.slerpQuaternions(SCRATCH.launchStartQuat, SCRATCH.idQuat, ease);
      if (ease > 0.72) {
        shipExterior.visible = false;
        cockpitRig.visible = true;
        callbacks?.onShowHud?.();
      }
      if (STATE.launchProgress >= 1) {
        STATE.launching = false;
        STATE.playing = true;
        shipExterior.visible = false;
        camera.position.set(0, 0, 0);
        camera.quaternion.identity();
        callbacks?.onLaunchComplete?.(cls);
      }
    } else if (STATE.shake > 0.001) {
      camera.position.set((Math.random() - 0.5) * STATE.shake * 0.14, (Math.random() - 0.5) * STATE.shake * 0.14, 0);
      camera.quaternion.identity();
      STATE.shake *= Math.exp(-10 * dt);
    } else {
      camera.position.set(0, 0, 0);
      camera.quaternion.identity();
    }

    resolveWorldCollisions(dt);
    return { curSpd, isBoosting, maxSpd };
  }

  function attachInputs(handlers) {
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

      if (code === 'Escape') {
        handlers.onEscape?.();
        return;
      }
      if (code === 'KeyB') handlers.onToggleDrydock?.();
      else if (code === 'KeyX' && STATE.playing) handlers.onRepairKit?.();
      else if (code === 'KeyM') handlers.onToggleAudio?.();
      else if (code === 'KeyL' && STATE.playing) handlers.onToggleFloodlight?.();
    };

    const onKeyUp = (e) => {
      STATE.keys[e.code] = false;
    };

    const onMouseDown = (e) => {
      audio.unlock();
      if (!STATE.playing) return;
      if (!STATE.touchMode && document.pointerLockElement !== canvas) requestSafePointerLock();
      if (e.button === 0) {
        STATE.miningActive = true;
        STATE.draggingLook = true;
      }
    };

    const onMouseUp = (e) => {
      if (e.button === 0) {
        STATE.miningActive = false;
        STATE.draggingLook = false;
      }
    };

    const onMouseMove = (e) => {
      if (!STATE.playing) return;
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
