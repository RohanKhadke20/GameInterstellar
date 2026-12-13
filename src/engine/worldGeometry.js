/**
 * Pure WebGL-free collision and spatial hit primitives behind WorldStage.
 * All hot-loop functions accept caller-provided scratch Vector3 instances so
 * per-frame evaluation performs zero heap allocations.
 */

export function resolveSphereContacts({
  position,
  velocity,
  shipRadius,
  bounceFactor,
  candidates,
  toCenterScratch,
  onImpact
}) {
  let hitCount = 0;
  for (let i = 0; i < candidates.length; i++) {
    const a = candidates[i];
    if (a.respawnTimer > 0) continue;
    toCenterScratch.subVectors(position, a.position);
    const dist = toCenterScratch.length();
    const minD = a.radius + shipRadius;
    if (dist < minD && dist > 0.0001) {
      hitCount++;
      toCenterScratch.divideScalar(dist);
      position.copy(a.position).addScaledVector(toCenterScratch, minD + 0.04);
      const vn = velocity.dot(toCenterScratch);
      if (vn < 0) {
        const impact = -vn;
        velocity.addScaledVector(toCenterScratch, -bounceFactor * vn);
        onImpact?.(toCenterScratch, impact);
      }
    }
  }
  return hitCount;
}

export function resolveRingBreachContacts({
  position,
  velocity,
  shipRadius,
  bounceFactor,
  ringColliders,
  invMatrix,
  worldMatrix,
  localShipScratch,
  localNormalScratch,
  worldNormalScratch,
  onImpact
}) {
  if (!ringColliders || !invMatrix || !worldMatrix) return 0;
  localShipScratch.copy(position).applyMatrix4(invMatrix);
  if (Math.abs(localShipScratch.z) >= 236 || localShipScratch.length() >= 90) return 0;

  let hitCount = 0;
  const radXY = Math.hypot(localShipScratch.x, localShipScratch.y);
  const theta = Math.atan2(localShipScratch.y, localShipScratch.x);
  const normTheta = theta < 0 ? theta + Math.PI * 2 : theta;

  for (let i = 0; i < ringColliders.length; i++) {
    const rc = ringColliders[i];
    if (Math.abs(localShipScratch.z - rc.z) >= rc.halfThick + shipRadius) continue;

    let inBreach = false;
    if (rc.breachCenter > -10) {
      let diff = Math.abs(normTheta - rc.breachCenter);
      if (diff > Math.PI) diff = Math.PI * 2 - diff;
      if (diff < rc.breachHalf) inBreach = true;
    }

    if (!inBreach && radXY > rc.innerR - shipRadius && radXY < rc.outerR + shipRadius) {
      hitCount++;
      const midR = (rc.innerR + rc.outerR) * 0.5;
      const safeRad = Math.max(radXY, 0.01);
      const dirSign = radXY < midR ? -1 : 1;
      const push = radXY < midR ? (rc.innerR - shipRadius) / safeRad : (rc.outerR + shipRadius) / safeRad;
      localNormalScratch.set(
        dirSign * localShipScratch.x / safeRad,
        dirSign * localShipScratch.y / safeRad,
        0
      );
      localShipScratch.x *= push;
      localShipScratch.y *= push;
      position.copy(localShipScratch).applyMatrix4(worldMatrix);
      worldNormalScratch.copy(localNormalScratch).transformDirection(worldMatrix);
      const vn = velocity.dot(worldNormalScratch);
      if (vn < 0) {
        const impact = -vn;
        velocity.addScaledVector(worldNormalScratch, -bounceFactor * vn);
        onImpact?.(worldNormalScratch, impact);
      }
    }
  }
  return hitCount;
}

export function resolveObbStrutContacts({
  position,
  velocity,
  shipRadius,
  bounceFactor,
  strutColliders,
  invMatrix,
  worldMatrix,
  localShipScratch,
  localBoxPtScratch,
  localClosestScratch,
  localNormalScratch,
  worldNormalScratch,
  onImpact
}) {
  if (!strutColliders || !invMatrix || !worldMatrix) return 0;
  localShipScratch.copy(position).applyMatrix4(invMatrix);
  let hitCount = 0;

  for (let i = 0; i < strutColliders.length; i++) {
    const s = strutColliders[i];
    const dx = localShipScratch.x - s.cx;
    const dy = localShipScratch.y - s.cy;
    const dz = localShipScratch.z - s.cz;
    const cosR = Math.cos(-s.rotZ);
    const sinR = Math.sin(-s.rotZ);
    localBoxPtScratch.set(dx * cosR - dy * sinR, dx * sinR + dy * cosR, dz);
    localClosestScratch.set(
      Math.max(-s.halfX, Math.min(s.halfX, localBoxPtScratch.x)),
      Math.max(-s.halfY, Math.min(s.halfY, localBoxPtScratch.y)),
      Math.max(-s.halfZ, Math.min(s.halfZ, localBoxPtScratch.z))
    );
    const ex = localBoxPtScratch.x - localClosestScratch.x;
    const ey = localBoxPtScratch.y - localClosestScratch.y;
    const ez = localBoxPtScratch.z - localClosestScratch.z;
    const distSq = ex * ex + ey * ey + ez * ez;

    if (distSq < shipRadius * shipRadius && distSq > 1e-6) {
      hitCount++;
      const dist = Math.sqrt(distSq);
      const nxL = ex / dist;
      const nyL = ey / dist;
      const nzL = ez / dist;
      const cosF = Math.cos(s.rotZ);
      const sinF = Math.sin(s.rotZ);
      localNormalScratch.set(nxL * cosF - nyL * sinF, nxL * sinF + nyL * cosF, nzL).normalize();
      localShipScratch.addScaledVector(localNormalScratch, shipRadius - dist + 0.05);
      position.copy(localShipScratch).applyMatrix4(worldMatrix);
      worldNormalScratch.copy(localNormalScratch).transformDirection(worldMatrix).normalize();
      const vn = velocity.dot(worldNormalScratch);
      if (vn < 0) {
        const impact = -vn;
        velocity.addScaledVector(worldNormalScratch, -bounceFactor * vn);
        onImpact?.(worldNormalScratch, impact);
      }
    }
  }
  return hitCount;
}

export function checkSphereListHit(pos, candidates, padding = 0.5) {
  for (let i = 0; i < candidates.length; i++) {
    const a = candidates[i];
    if (a.respawnTimer > 0) continue;
    const rHit = a.radius + padding;
    if (pos.distanceToSquared(a.position) <= rHit * rHit) {
      return a;
    }
  }
  return null;
}
