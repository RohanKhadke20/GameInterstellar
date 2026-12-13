import * as THREE from 'three';
import {
  CONFIG,
  STATE,
  SCRATCH,
  applyShieldedDamage,
  tryConsumePulseShot,
  advanceContract,
  emitStateChange
} from '../state/gameState.js';

const DRONE_COUNT = 7;
const PROJECTILE_POOL_SIZE = 40;
const DRONE_HIT_RADIUS = 4.6;
const DRONE_MAX_HP = 110;
const DRONE_PLASMA_DMG = 18;
const DRONE_RESPAWN_SEC = 90;
const PATROL_AGGRO_RANGE = 140;
const WEAPON_WAKE_RANGE = 185;
const ORBIT_RANGE = 55;
const DISENGAGE_RANGE = 240;

const DRONE_STATES = {
  PATROL: 0,
  AGGRO: 1,
  EVADE: 2
};

function mergeCoreAndHalo(coreGeo, haloGeo) {
  const cNon = coreGeo.index ? coreGeo.toNonIndexed() : coreGeo.clone();
  const hNon = haloGeo.index ? haloGeo.toNonIndexed() : haloGeo.clone();
  const cPos = cNon.attributes.position;
  const cNorm = cNon.attributes.normal;
  const hPos = hNon.attributes.position;
  const hNorm = hNon.attributes.normal;

  const totalVerts = cPos.count + hPos.count;
  const posArr = new Float32Array(totalVerts * 3);
  const normArr = new Float32Array(totalVerts * 3);
  const maskArr = new Float32Array(totalVerts);

  posArr.set(cPos.array, 0);
  posArr.set(hPos.array, cPos.count * 3);
  normArr.set(cNorm.array, 0);
  normArr.set(hNorm.array, cNorm.count * 3);

  maskArr.fill(0.0, 0, cPos.count);
  maskArr.fill(1.0, cPos.count, totalVerts);

  cNon.dispose();
  hNon.dispose();

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
  merged.setAttribute('aPartMask', new THREE.BufferAttribute(maskArr, 1));
  return merged;
}

export function createCombatSystem({
  scene,
  shipGroup,
  camera,
  asteroids,
  queryLocalAsteroids,
  spawnSparks,
  spawnOreChunk,
  audio
}) {
  // 1. Single THREE.InstancedMesh for Ancient Magnetar Defense Drones (core + rotating ring halo)
  const coreGeo = new THREE.OctahedronGeometry(2.35, 0);
  const haloGeo = new THREE.TorusGeometry(4.0, 0.34, 8, 22);
  haloGeo.rotateX(Math.PI * 0.5);
  const droneGeo = mergeCoreAndHalo(coreGeo, haloGeo);
  coreGeo.dispose();
  haloGeo.dispose();

  const droneStateArray = new Float32Array(DRONE_COUNT * 3);
  const droneStateAttr = new THREE.InstancedBufferAttribute(droneStateArray, 3);
  droneGeo.setAttribute('aDroneState', droneStateAttr);

  const droneMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uFogColor: { value: scene.fog ? scene.fog.color.clone() : new THREE.Color(0x000000) },
      uFogDensity: { value: CONFIG.world.fogDensity }
    },
    vertexShader: /* glsl */ `
      attribute float aPartMask;
      attribute vec3 aDroneState;
      uniform float uTime;
      varying vec3 vNormal;
      varying float vPartMask;
      varying vec3 vState;
      varying float vFogDist;
      varying vec3 vViewDir;

      void main() {
        vec3 p = position;
        vec3 n = normal;
        if (aPartMask > 0.5) {
          float ang = uTime * 2.4 + aDroneState.z;
          float c = cos(ang);
          float s = sin(ang);
          float tilt = sin(uTime * 1.3 + aDroneState.z) * 0.32;
          float ct = cos(tilt);
          float st = sin(tilt);
          // Y spin
          p = vec3(p.x * c - p.z * s, p.y, p.x * s + p.z * c);
          n = vec3(n.x * c - n.z * s, n.y, n.x * s + n.z * c);
          // Slight X tilt wobble
          p = vec3(p.x, p.y * ct - p.z * st, p.y * st + p.z * ct);
          n = vec3(n.x, n.y * ct - n.z * st, n.y * st + n.z * ct);
        }
        vec4 worldPos = instanceMatrix * vec4(p, 1.0);
        vec4 mvPos = viewMatrix * worldPos;
        vFogDist = length(mvPos.xyz);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        mat3 instMat3 = mat3(instanceMatrix);
        vNormal = normalize(instMat3 * n);
        vPartMask = aPartMask;
        vState = aDroneState;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      varying vec3 vNormal;
      varying float vPartMask;
      varying vec3 vState;
      varying float vFogDist;
      varying vec3 vViewDir;

      void main() {
        vec3 N = normalize(vNormal);
        vec3 V = normalize(vViewDir);
        float rim = pow(1.0 - max(dot(N, V), 0.0), 2.4);
        float charge = clamp(vState.x, 0.0, 1.0);
        float hitFlash = clamp(vState.y, 0.0, 1.0);

        vec3 coreBase = vec3(0.055, 0.09, 0.16);
        vec3 amberGlow = vec3(0.988, 0.639, 0.067);
        vec3 crimsonGlow = vec3(1.0, 0.165, 0.329);

        vec3 col = mix(coreBase, vec3(0.18, 0.25, 0.38), max(dot(N, normalize(vec3(0.4, 0.8, 0.3))), 0.0));
        if (vPartMask > 0.5) {
          col = mix(amberGlow * 0.72, crimsonGlow * 1.45, charge);
          col += rim * mix(amberGlow, crimsonGlow, 0.5 + 0.5 * charge) * 0.85;
        } else {
          col += rim * mix(amberGlow, crimsonGlow, charge) * (0.75 + charge * 1.6);
          float corePulse = 0.5 + 0.5 * sin(uTime * 5.0 + vState.z);
          col += mix(amberGlow, crimsonGlow, charge) * (0.18 + charge * 0.85) * corePulse;
        }

        col = mix(col, vec3(0.95, 0.99, 1.0), hitFlash * 0.85);
        float fogF = 1.0 - exp(-uFogDensity * uFogDensity * vFogDist * vFogDist);
        gl_FragColor = vec4(mix(col, uFogColor, clamp(fogF * 0.65, 0.0, 0.92)), 1.0);
      }
    `
  });

  const droneInstanced = new THREE.InstancedMesh(droneGeo, droneMat, DRONE_COUNT);
  droneInstanced.frustumCulled = false;
  scene.add(droneInstanced);

  // Pick 7 Aether Crystal anchors inside Region 4 (Magnetar Trench)
  const trenchCenter = CONFIG.world.magnetarPos;
  const trenchRadius = CONFIG.world.magnetarRadius;
  const aetherAnchors = [];
  for (let i = 0; i < asteroids.length && aetherAnchors.length < DRONE_COUNT; i++) {
    const a = asteroids[i];
    if (a.mineralType === 2 && a.position.distanceTo(trenchCenter) <= trenchRadius * 0.82) {
      aetherAnchors.push(a.position);
    }
  }

  const drones = [];
  for (let i = 0; i < DRONE_COUNT; i++) {
    const angle = (i / DRONE_COUNT) * Math.PI * 2;
    const fallbackAnchor = new THREE.Vector3(
      trenchCenter.x + Math.cos(angle) * (48 + (i % 3) * 30),
      trenchCenter.y + ((i % 2 === 0 ? 1 : -1) * (16 + i * 3)),
      trenchCenter.z + Math.sin(angle) * (48 + (i % 3) * 30)
    );
    const anchor = aetherAnchors[i] ? aetherAnchors[i].clone() : fallbackAnchor;
    drones.push({
      id: i,
      active: true,
      hp: DRONE_MAX_HP,
      maxHp: DRONE_MAX_HP,
      state: DRONE_STATES.PATROL,
      anchorPos: anchor,
      pos: anchor.clone(),
      vel: new THREE.Vector3(),
      phase: i * 1.37,
      strafeSign: i % 2 === 0 ? 1 : -1,
      fireCooldown: 1.0 + i * 0.35,
      chargeTimer: 0,
      hitFlash: 0,
      respawnTimer: 0
    });
  }

  // 2. Fixed Pool of 40 Projectile Instances (Player Twin Pulse + Enemy Plasma Bolts)
  const projGeo = new THREE.CylinderGeometry(0.16, 0.16, 3.8, 6);
  projGeo.rotateX(Math.PI * 0.5);
  const projMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const projInstanced = new THREE.InstancedMesh(projGeo, projMat, PROJECTILE_POOL_SIZE);
  projInstanced.frustumCulled = false;
  scene.add(projInstanced);

  const projectiles = [];
  let nextProjCursor = 0;
  for (let i = 0; i < PROJECTILE_POOL_SIZE; i++) {
    projectiles.push({
      active: false,
      owner: 0, // 0 = player, 1 = drone
      pos: new THREE.Vector3(0, -99999, 0),
      vel: new THREE.Vector3(),
      life: 0,
      damage: 22
    });
    SCRATCH.dummy.position.set(0, -99999, 0);
    SCRATCH.dummy.scale.setScalar(0.001);
    SCRATCH.dummy.updateMatrix();
    projInstanced.setMatrixAt(i, SCRATCH.dummy.matrix);
    projInstanced.setColorAt(i, SCRATCH.color.setHex(0x00f5d4));
  }
  projInstanced.instanceMatrix.needsUpdate = true;
  if (projInstanced.instanceColor) projInstanced.instanceColor.needsUpdate = true;

  // Reusable zero-GC scratch vectors/buffers
  const boltSparkCyan = new THREE.Color(0x00f5d4);
  const boltSparkAmber = new THREE.Color(0xfca311);
  const boltSparkCrimson = new THREE.Color(0xff2a54);
  const projPrevPos = new THREE.Vector3();
  const segDelta = new THREE.Vector3();
  const diffVec = new THREE.Vector3();
  const desiredPos = new THREE.Vector3();
  const tangentDir = new THREE.Vector3();
  const lookQuat = new THREE.Quaternion();
  const camInvQuat = new THREE.Quaternion();
  const astQueryBuf = [];
  const lockedTargetOut = { pos: new THREE.Vector3(), dist: 0, hp: 0, maxHp: DRONE_MAX_HP, state: 0, charging: false };
  let warnThrottleTimer = 0;
  let elapsedAccum = 0;

  function spawnProjectile(owner, pos, vel, damage, life, colorHex) {
    for (let n = 0; n < PROJECTILE_POOL_SIZE; n++) {
      const idx = (nextProjCursor + n) % PROJECTILE_POOL_SIZE;
      const p = projectiles[idx];
      if (!p.active) {
        nextProjCursor = (idx + 1) % PROJECTILE_POOL_SIZE;
        p.active = true;
        p.owner = owner;
        p.pos.copy(pos);
        p.vel.copy(vel);
        p.damage = damage;
        p.life = life;
        projInstanced.setColorAt(idx, SCRATCH.color.setHex(colorHex));
        if (projInstanced.instanceColor) projInstanced.instanceColor.needsUpdate = true;
        return true;
      }
    }
    // Overwrite oldest slot cleanly if all 40 in flight
    const idx = nextProjCursor;
    nextProjCursor = (idx + 1) % PROJECTILE_POOL_SIZE;
    const p = projectiles[idx];
    p.active = true;
    p.owner = owner;
    p.pos.copy(pos);
    p.vel.copy(vel);
    p.damage = damage;
    p.life = life;
    projInstanced.setColorAt(idx, SCRATCH.color.setHex(colorHex));
    if (projInstanced.instanceColor) projInstanced.instanceColor.needsUpdate = true;
    return true;
  }

  function alertNearbyDrones(origin, range = WEAPON_WAKE_RANGE) {
    const rSq = range * range;
    for (let i = 0; i < DRONE_COUNT; i++) {
      const d = drones[i];
      if (!d.active) continue;
      if (d.pos.distanceToSquared(origin) <= rSq && d.state !== DRONE_STATES.AGGRO) {
        d.state = DRONE_STATES.AGGRO;
        d.fireCooldown = Math.min(d.fireCooldown, 0.9);
      }
    }
  }

  function firePlayerPulseVolley() {
    if (!STATE.playing || STATE.drydockOpen || STATE.paused) return false;
    const res = tryConsumePulseShot(STATE);
    if (!res.fired) {
      if (warnThrottleTimer <= 0) {
        if (res.reason === 'THERMAL_LOCKOUT') {
          emitStateChange('toast', { message: 'WEAPONS OFFLINE — EMERGENCY VENT LOCKOUT' });
          warnThrottleTimer = 1.1;
        } else if (res.reason === 'LOW_CAPACITOR') {
          emitStateChange('toast', { message: 'LOW CAPACITOR — PULSE CANNONS NEED 6 CAP' });
          warnThrottleTimer = 1.1;
        }
      }
      return false;
    }

    if (res.triggeredLockout) {
      audio.playEmergencyVentHiss(1.65);
      emitStateChange('toast', { message: 'EMERGENCY THERMAL VENT — 3.0S LOCKOUT' });
    }

    // Spawn twin forward-mounted pulse bolts (x = +/-1.45, y = -0.35, z = -1.8)
    SCRATCH.fwd.set(0, 0, -1).applyQuaternion(shipGroup.quaternion).normalize();
    SCRATCH.projVel.copy(STATE.velocity).addScaledVector(SCRATCH.fwd, CONFIG.combat.pulseSpeed);

    for (let side = -1; side <= 1; side += 2) {
      SCRATCH.projPos
        .set(side * 1.45, -0.35, -1.8)
        .applyQuaternion(shipGroup.quaternion)
        .add(shipGroup.position);
      spawnProjectile(0, SCRATCH.projPos, SCRATCH.projVel, res.damage, 1.45, 0x00f5d4);
    }

    STATE.shake = Math.max(STATE.shake, 0.035);
    audio.playPulseCannon();
    alertNearbyDrones(shipGroup.position, WEAPON_WAKE_RANGE);
    return true;
  }

  function destroyDrone(d) {
    d.active = false;
    d.respawnTimer = DRONE_RESPAWN_SEC;
    d.chargeTimer = 0;
    d.state = DRONE_STATES.PATROL;

    spawnSparks(d.pos, boltSparkCrimson, 24);
    spawnSparks(d.pos, boltSparkAmber, 16);

    const dropCount = 1 + (Math.random() < 0.55 ? 1 : 0);
    for (let c = 0; c < dropCount; c++) {
      spawnOreChunk(d.pos, 2); // Salvageable Aether Crystal
    }
    spawnOreChunk(d.pos, 3); // Ancient Core Shard (worth 180 CR @ Station)

    camera.getWorldQuaternion(camInvQuat);
    SCRATCH.right.set(1, 0, 0).applyQuaternion(camInvQuat);
    SCRATCH.toCenter.subVectors(d.pos, shipGroup.position);
    const dist = SCRATCH.toCenter.length();
    const pan = dist > 0.01 ? -SCRATCH.toCenter.dot(SCRATCH.right) / dist : 0;
    audio.playDroneExplosion(dist, pan);
    advanceContract('drone', 1);

    emitStateChange('toast', { message: 'DEFENSE DRONE DESTROYED — AETHER & CORE SHARD SALVAGE' });
  }

  function update(dt, wantsMining) {
    elapsedAccum += dt;
    if (warnThrottleTimer > 0) warnThrottleTimer = Math.max(0, warnThrottleTimer - dt);
    if (STATE.weaponCooldown > 0) STATE.weaponCooldown = Math.max(0, STATE.weaponCooldown - dt);
    if (droneMat.uniforms) {
      droneMat.uniforms.uTime.value = elapsedAccum;
      droneMat.uniforms.uFogDensity.value = scene.fog ? scene.fog.density : CONFIG.world.fogDensity;
    }

    // Fire player pulse cannons if LMB / KeyC held
    if (STATE.playing && STATE.pulseFiring) {
      firePlayerPulseVolley();
    }
    // Mining laser inside Magnetar Trench also alerts nearby drones
    if (STATE.playing && wantsMining && STATE.currentRegion === 'MAGNETAR_TRENCH') {
      alertNearbyDrones(shipGroup.position, WEAPON_WAKE_RANGE);
    }

    // Reset threat & lock readouts
    let threatCount = 0;
    let bestThreatDistSq = Infinity;
    let lockBestDot = 0.92;
    let lockDrone = null;
    let lockDist = 0;

    SCRATCH.fwd.set(0, 0, -1).applyQuaternion(shipGroup.quaternion).normalize();
    camera.getWorldQuaternion(camInvQuat);
    camInvQuat.invert();

    // Update all 7 Autonomous Defense Drones
    for (let i = 0; i < DRONE_COUNT; i++) {
      const d = drones[i];
      if (!d.active) {
        d.respawnTimer -= dt;
        if (d.respawnTimer <= 0) {
          d.active = true;
          d.hp = d.maxHp;
          d.state = DRONE_STATES.PATROL;
          d.pos.copy(d.anchorPos);
          d.vel.set(0, 0, 0);
          d.chargeTimer = 0;
          d.hitFlash = 0;
        }
        SCRATCH.dummy.position.set(0, -99999, 0);
        SCRATCH.dummy.scale.setScalar(0.001);
        SCRATCH.dummy.updateMatrix();
        droneInstanced.setMatrixAt(i, SCRATCH.dummy.matrix);
        droneStateArray[i * 3 + 0] = 0;
        droneStateArray[i * 3 + 1] = 0;
        droneStateArray[i * 3 + 2] = d.phase;
        continue;
      }

      if (d.hitFlash > 0) d.hitFlash = Math.max(0, d.hitFlash - dt * 5.0);

      SCRATCH.targetDir.subVectors(shipGroup.position, d.pos);
      const distPlayer = SCRATCH.targetDir.length();
      const distTrench = shipGroup.position.distanceTo(trenchCenter);

      // Finite State Machine transitions
      if (d.state === DRONE_STATES.PATROL) {
        if (STATE.playing && distPlayer <= PATROL_AGGRO_RANGE) {
          d.state = DRONE_STATES.AGGRO;
          d.fireCooldown = Math.min(d.fireCooldown, 1.1);
        }
      } else if (d.state === DRONE_STATES.AGGRO) {
        if (!STATE.playing || distPlayer > DISENGAGE_RANGE || distTrench > trenchRadius + 65) {
          d.state = DRONE_STATES.EVADE;
          d.chargeTimer = 0;
        }
      } else if (d.state === DRONE_STATES.EVADE) {
        if (d.pos.distanceTo(d.anchorPos) < 26) {
          d.state = DRONE_STATES.PATROL;
        } else if (STATE.playing && distPlayer <= PATROL_AGGRO_RANGE * 0.72 && distTrench <= trenchRadius) {
          d.state = DRONE_STATES.AGGRO;
        }
      }

      // FSM Steering & Combat Behavior
      if (d.state === DRONE_STATES.PATROL) {
        d.chargeTimer = 0;
        const figT = elapsedAccum * 0.55 + d.phase;
        desiredPos.set(
          d.anchorPos.x + Math.sin(figT) * 28,
          d.anchorPos.y + Math.sin(figT * 2.0) * 11,
          d.anchorPos.z + Math.cos(figT) * 28
        );
        SCRATCH.steer.subVectors(desiredPos, d.pos).multiplyScalar(1.4);
        d.vel.addScaledVector(SCRATCH.steer, dt);
        d.vel.multiplyScalar(Math.exp(-1.8 * dt));
        d.pos.addScaledVector(d.vel, dt);

        if (d.vel.lengthSq() > 0.05) {
          SCRATCH.steer.copy(d.vel).normalize();
          SCRATCH.menuLookMat.lookAt(d.pos, desiredPos.copy(d.pos).add(SCRATCH.steer), SCRATCH.axisY);
        }
      } else if (d.state === DRONE_STATES.AGGRO) {
        // Optimal 55m strafing orbit using damped spring steering
        SCRATCH.toCenter.subVectors(d.pos, shipGroup.position);
        const curR = Math.max(1, SCRATCH.toCenter.length());
        SCRATCH.toCenter.divideScalar(curR); // outward radial from player -> drone
        tangentDir.crossVectors(SCRATCH.toCenter, SCRATCH.axisY);
        if (tangentDir.lengthSq() < 0.001) tangentDir.set(1, 0, 0);
        tangentDir.normalize().multiplyScalar(d.strafeSign);

        const radErr = curR - ORBIT_RANGE;
        SCRATCH.steer
          .copy(SCRATCH.toCenter).multiplyScalar(-radErr * 1.95)
          .addScaledVector(tangentDir, 24.0);
        SCRATCH.steer.y += Math.sin(elapsedAccum * 1.4 + d.phase) * 7.5;

        d.vel.addScaledVector(SCRATCH.steer, dt);
        const maxDroneSpd = 38;
        const vLen = d.vel.length();
        if (vLen > maxDroneSpd) d.vel.multiplyScalar(maxDroneSpd / vLen);
        d.vel.multiplyScalar(Math.exp(-0.9 * dt));
        d.pos.addScaledVector(d.vel, dt);

        // Look directly at player
        SCRATCH.menuLookMat.lookAt(d.pos, shipGroup.position, SCRATCH.axisY);

        // 0.6s amber charge telegraph -> plasma bolt volley
        if (d.chargeTimer > 0) {
          d.chargeTimer -= dt;
          if (d.chargeTimer <= 0) {
            d.chargeTimer = 0;
            d.fireCooldown = 2.1 + Math.random() * 0.65;
            // Lead prediction toward ship
            const plasmaSpd = CONFIG.combat.pulseSpeed * 0.72;
            const travelT = Math.min(1.1, curR / plasmaSpd);
            SCRATCH.leadPos.copy(shipGroup.position).addScaledVector(STATE.velocity, travelT * 0.65);
            SCRATCH.projVel.subVectors(SCRATCH.leadPos, d.pos).normalize().multiplyScalar(plasmaSpd);
            SCRATCH.projPos.copy(d.pos).addScaledVector(SCRATCH.projVel, 3.2 / plasmaSpd);
            spawnProjectile(1, SCRATCH.projPos, SCRATCH.projVel, DRONE_PLASMA_DMG, 1.8, 0xff2a54);
          }
        } else {
          d.fireCooldown -= dt;
          if (d.fireCooldown <= 0 && distPlayer < 210) {
            d.chargeTimer = 0.6;
          }
        }

        // Track directional threat warning in camera space
        threatCount++;
        const dSq = distPlayer * distPlayer;
        if (dSq < bestThreatDistSq) {
          bestThreatDistSq = dSq;
          SCRATCH.navCamLocal.subVectors(d.pos, shipGroup.position).applyQuaternion(camInvQuat);
          STATE.droneThreatAngle = Math.atan2(SCRATCH.navCamLocal.x, -SCRATCH.navCamLocal.z);
        }
      } else {
        // EVADE: return to trench anchor
        d.chargeTimer = 0;
        SCRATCH.steer.subVectors(d.anchorPos, d.pos);
        if (SCRATCH.steer.lengthSq() > 0.1) SCRATCH.steer.normalize().multiplyScalar(42);
        d.vel.addScaledVector(SCRATCH.steer, dt);
        d.vel.multiplyScalar(Math.exp(-1.5 * dt));
        d.pos.addScaledVector(d.vel, dt);
        SCRATCH.menuLookMat.lookAt(d.pos, d.anchorPos, SCRATCH.axisY);
      }

      // Check reticle aim lock onto drone (within 220m, forward cone dot >= 0.92)
      if (distPlayer <= 220 && distPlayer > 2) {
        SCRATCH.toCenter.subVectors(d.pos, shipGroup.position).divideScalar(distPlayer);
        const dot = SCRATCH.toCenter.dot(SCRATCH.fwd);
        if (dot > lockBestDot) {
          lockBestDot = dot;
          lockDrone = d;
          lockDist = distPlayer;
        }
      }

      // Commit single-InstancedMesh matrix + state attributes
      lookQuat.setFromRotationMatrix(SCRATCH.menuLookMat);
      SCRATCH.dummy.position.copy(d.pos);
      SCRATCH.dummy.quaternion.copy(lookQuat);
      SCRATCH.dummy.scale.setScalar(1.0);
      SCRATCH.dummy.updateMatrix();
      droneInstanced.setMatrixAt(i, SCRATCH.dummy.matrix);

      droneStateArray[i * 3 + 0] = d.chargeTimer > 0 ? Math.min(1, 1.0 - d.chargeTimer / 0.6) : (d.state === DRONE_STATES.AGGRO ? 0.25 : 0.0);
      droneStateArray[i * 3 + 1] = d.hitFlash;
      droneStateArray[i * 3 + 2] = d.phase;
    }

    droneInstanced.instanceMatrix.needsUpdate = true;
    droneStateAttr.needsUpdate = true;

    STATE.droneThreatActive = threatCount > 0;
    if (lockDrone) {
      lockedTargetOut.pos.copy(lockDrone.pos);
      lockedTargetOut.dist = lockDist;
      lockedTargetOut.hp = lockDrone.hp;
      lockedTargetOut.maxHp = lockDrone.maxHp;
      lockedTargetOut.state = lockDrone.state;
      lockedTargetOut.charging = lockDrone.chargeTimer > 0;
      STATE.lockedDroneInfo = lockedTargetOut;
    } else {
      STATE.lockedDroneInfo = null;
    }

    // Update all 40 pooled projectiles + Spatial Hash / Sphere hit detection
    let projDirty = false;
    const shipHitR = CONFIG.physics.shipRadius + 1.4;
    const shipHitRSq = shipHitR * shipHitR;

    for (let i = 0; i < PROJECTILE_POOL_SIZE; i++) {
      const p = projectiles[i];
      if (!p.active) continue;
      projDirty = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        SCRATCH.dummy.position.set(0, -99999, 0);
        SCRATCH.dummy.scale.setScalar(0.001);
        SCRATCH.dummy.updateMatrix();
        projInstanced.setMatrixAt(i, SCRATCH.dummy.matrix);
        continue;
      }

      projPrevPos.copy(p.pos);
      p.pos.addScaledVector(p.vel, dt);
      segDelta.subVectors(p.pos, projPrevPos);
      const segLenSq = segDelta.lengthSq();

      let hit = false;
      if (p.owner === 0) {
        // Check segment against active drones
        for (let dIdx = 0; dIdx < DRONE_COUNT; dIdx++) {
          const d = drones[dIdx];
          if (!d.active) continue;
          diffVec.subVectors(d.pos, projPrevPos);
          const u = segLenSq > 1e-6 ? Math.max(0, Math.min(1, diffVec.dot(segDelta) / segLenSq)) : 0;
          SCRATCH.hitPoint.copy(projPrevPos).addScaledVector(segDelta, u);
          if (SCRATCH.hitPoint.distanceToSquared(d.pos) <= DRONE_HIT_RADIUS * DRONE_HIT_RADIUS) {
            hit = true;
            d.hp -= p.damage;
            d.hitFlash = 1.0;
            d.state = DRONE_STATES.AGGRO;
            spawnSparks(SCRATCH.hitPoint, boltSparkCyan, 8);
            if (d.hp <= 0) {
              destroyDrone(d);
            }
            break;
          }
        }
        // Check asteroid impact via 3D Spatial Hash Grid
        if (!hit && queryLocalAsteroids) {
          queryLocalAsteroids(p.pos, 18, astQueryBuf);
          for (let aIdx = 0; aIdx < astQueryBuf.length; aIdx++) {
            const a = astQueryBuf[aIdx];
            if (a.respawnTimer > 0) continue;
            const rHit = a.radius + 0.5;
            if (p.pos.distanceToSquared(a.position) <= rHit * rHit) {
              hit = true;
              spawnSparks(p.pos, boltSparkCyan, 5);
              break;
            }
          }
        }
      } else {
        // Enemy plasma bolt vs Player Ship (Shield-First Absorption!)
        diffVec.subVectors(shipGroup.position, projPrevPos);
        const u = segLenSq > 1e-6 ? Math.max(0, Math.min(1, diffVec.dot(segDelta) / segLenSq)) : 0;
        SCRATCH.hitPoint.copy(projPrevPos).addScaledVector(segDelta, u);
        if (SCRATCH.hitPoint.distanceToSquared(shipGroup.position) <= shipHitRSq) {
          hit = true;
          const res = applyShieldedDamage(STATE, p.damage);
          if (res.shieldAbsorbed > 0) {
            audio.playShieldImpact(0.85);
            spawnSparks(SCRATCH.hitPoint, boltSparkCyan, 6);
          }
          if (res.hullDamage > 0) {
            STATE.damageFlash = 0.52;
            STATE.shake = Math.max(STATE.shake, 0.32);
            SCRATCH.right.set(1, 0, 0).applyQuaternion(shipGroup.quaternion);
            SCRATCH.toCenter.subVectors(projPrevPos, shipGroup.position);
            const pan = SCRATCH.toCenter.lengthSq() > 0.01
              ? -SCRATCH.toCenter.normalize().dot(SCRATCH.right)
              : 0;
            audio.playHullImpact(18, pan);
          }
        }
      }

      if (hit) {
        p.active = false;
        SCRATCH.dummy.position.set(0, -99999, 0);
        SCRATCH.dummy.scale.setScalar(0.001);
        SCRATCH.dummy.updateMatrix();
        projInstanced.setMatrixAt(i, SCRATCH.dummy.matrix);
      } else {
        SCRATCH.toCenter.copy(p.vel).normalize();
        SCRATCH.menuLookMat.lookAt(p.pos, SCRATCH.hitPoint.copy(p.pos).add(SCRATCH.toCenter), SCRATCH.axisY);
        lookQuat.setFromRotationMatrix(SCRATCH.menuLookMat);
        SCRATCH.dummy.position.copy(p.pos);
        SCRATCH.dummy.quaternion.copy(lookQuat);
        SCRATCH.dummy.scale.setScalar(1.0);
        SCRATCH.dummy.updateMatrix();
        projInstanced.setMatrixAt(i, SCRATCH.dummy.matrix);
      }
    }
    if (projDirty) projInstanced.instanceMatrix.needsUpdate = true;
  }

  function resetAll() {
    for (let i = 0; i < DRONE_COUNT; i++) {
      const d = drones[i];
      d.active = true;
      d.hp = d.maxHp;
      d.state = DRONE_STATES.PATROL;
      d.pos.copy(d.anchorPos);
      d.vel.set(0, 0, 0);
      d.chargeTimer = 0;
      d.respawnTimer = 0;
    }
    for (let i = 0; i < PROJECTILE_POOL_SIZE; i++) {
      projectiles[i].active = false;
      SCRATCH.dummy.position.set(0, -99999, 0);
      SCRATCH.dummy.scale.setScalar(0.001);
      SCRATCH.dummy.updateMatrix();
      projInstanced.setMatrixAt(i, SCRATCH.dummy.matrix);
    }
    projInstanced.instanceMatrix.needsUpdate = true;
    STATE.droneThreatActive = false;
    STATE.lockedDroneInfo = null;
  }

  function dispose() {
    scene.remove(droneInstanced);
    scene.remove(projInstanced);
    droneGeo.dispose();
    droneMat.dispose();
    projGeo.dispose();
    projMat.dispose();
  }

  return {
    drones,
    firePlayerPulseVolley,
    update,
    resetAll,
    dispose
  };
}
