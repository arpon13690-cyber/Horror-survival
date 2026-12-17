import * as THREE from 'three';
import { CELL_SIZE, GRID_COLS, GRID_ROWS, gridToWorld, isWalkableCell, worldToGrid } from './map';
import type { Difficulty, StalkerState } from './types';

const _rayOrigin = new THREE.Vector3();
const _rayTarget = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _stepVec = new THREE.Vector3();

export interface StalkerUpdateParams {
  dt: number;
  elapsed: number;
  playerPos: THREE.Vector3;
  playerHidden: boolean;
  playerCrouching: boolean;
  flashlightOn: boolean;
  playerSprinting: boolean;
  difficulty: Difficulty;
  enrageLevel: number;
  wallMeshes: THREE.Mesh[];
  onStateChange: (next: StalkerState) => void;
  onHitPlayer: () => void;
  onFootstep: (dist: number) => void;
}

export interface StalkerController {
  group: THREE.Group;
  state: StalkerState;
  position: THREE.Vector3;
  attackCooldown: number;
  alertToPosition: (pos: THREE.Vector3) => void;
  update: (params: StalkerUpdateParams) => number;
  reset: (startPos: THREE.Vector3) => void;
  dispose: () => void;
}

function findNextGridWaypoint(
  fromPos: THREE.Vector3,
  toPos: THREE.Vector3
): THREE.Vector3 | null {
  const start = worldToGrid(fromPos);
  const goal = worldToGrid(toPos);

  if (!isWalkableCell(start.col, start.row) || !isWalkableCell(goal.col, goal.row)) {
    return null;
  }
  if (start.col === goal.col && start.row === goal.row) {
    return toPos.clone();
  }

  const visited = Array.from({ length: GRID_ROWS }, () => Array(GRID_COLS).fill(false));
  const parent = Array.from({ length: GRID_ROWS }, () =>
    Array<{ col: number; row: number } | null>(GRID_COLS).fill(null)
  );
  const queue: Array<{ col: number; row: number }> = [{ col: start.col, row: start.row }];
  visited[start.row][start.col] = true;

  const dirs = [
    [0, -1],
    [0, 1],
    [-1, 0],
    [1, 0],
  ];

  let found = false;
  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur.col === goal.col && cur.row === goal.row) {
      found = true;
      break;
    }
    for (const [dc, dr] of dirs) {
      const nc = cur.col + dc;
      const nr = cur.row + dr;
      if (
        nr >= 0 &&
        nr < GRID_ROWS &&
        nc >= 0 &&
        nc < GRID_COLS &&
        !visited[nr][nc] &&
        isWalkableCell(nc, nr)
      ) {
        visited[nr][nc] = true;
        parent[nr][nc] = cur;
        queue.push({ col: nc, row: nr });
      }
    }
  }

  if (!found) return null;

  let step = { col: goal.col, row: goal.row };
  let prev = parent[step.row][step.col];
  while (prev && !(prev.col === start.col && prev.row === start.row)) {
    step = prev;
    prev = parent[step.row][step.col];
  }

  return gridToWorld(step.col, step.row, 0);
}

export function createStalkerEntity(
  startPos: THREE.Vector3,
  patrolPoints: THREE.Vector3[],
  isSoftwareGl: boolean
): StalkerController {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const fleshMat = new THREE.MeshStandardMaterial({
    color: 0x6b645c,
    roughness: 0.72,
    metalness: 0.08,
  });
  const shroudMat = new THREE.MeshStandardMaterial({
    color: 0x161719,
    roughness: 0.92,
    metalness: 0.05,
  });
  const boneMat = new THREE.MeshStandardMaterial({
    color: 0x9c9284,
    roughness: 0.55,
    metalness: 0.12,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0xff1e1e,
    emissive: 0xdc2626,
    emissiveIntensity: 3.4,
    roughness: 0.15,
  });
  materials.push(fleshMat, shroudMat, boneMat, eyeMat);

  const legGeo = new THREE.CylinderGeometry(0.08, 0.055, 1.05, 8);
  geometries.push(legGeo);
  const leftLegPivot = new THREE.Group();
  leftLegPivot.position.set(-0.18, 1.05, 0);
  const leftLegMesh = new THREE.Mesh(legGeo, shroudMat);
  leftLegMesh.position.y = -0.52;
  leftLegMesh.castShadow = !isSoftwareGl;
  leftLegPivot.add(leftLegMesh);

  const rightLegPivot = new THREE.Group();
  rightLegPivot.position.set(0.18, 1.05, 0);
  const rightLegMesh = new THREE.Mesh(legGeo, shroudMat);
  rightLegMesh.position.y = -0.52;
  rightLegMesh.castShadow = !isSoftwareGl;
  rightLegPivot.add(rightLegMesh);

  group.add(leftLegPivot, rightLegPivot);

  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 1.05, 0);

  const pelvisGeo = new THREE.BoxGeometry(0.46, 0.28, 0.28);
  const chestGeo = new THREE.BoxGeometry(0.56, 0.68, 0.34);
  const mantleGeo = new THREE.ConeGeometry(0.46, 0.9, 7);
  const ribGeo = new THREE.TorusGeometry(0.22, 0.025, 6, 12, Math.PI * 1.2);
  geometries.push(pelvisGeo, chestGeo, mantleGeo, ribGeo);

  const pelvis = new THREE.Mesh(pelvisGeo, shroudMat);
  pelvis.position.y = 0.12;
  const chest = new THREE.Mesh(chestGeo, shroudMat);
  chest.position.set(0, 0.56, 0.05);
  chest.rotation.x = 0.18;
  chest.castShadow = !isSoftwareGl;

  const mantle = new THREE.Mesh(mantleGeo, shroudMat);
  mantle.position.set(0, 0.26, -0.04);

  torsoGroup.add(pelvis, chest, mantle);

  for (let i = 0; i < 4; i++) {
    const rib = new THREE.Mesh(ribGeo, boneMat);
    rib.position.set(0, 0.38 + i * 0.12, 0.08);
    rib.rotation.x = Math.PI / 2 + 0.18;
    rib.rotation.z = Math.PI * 0.9;
    torsoGroup.add(rib);
  }

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.96, 0.14);

  const neckGeo = new THREE.CylinderGeometry(0.065, 0.09, 0.26, 8);
  const skullGeo = new THREE.SphereGeometry(0.19, 12, 12);
  const jawGeo = new THREE.BoxGeometry(0.16, 0.18, 0.18);
  const eyeGeo = new THREE.SphereGeometry(0.028, 8, 8);
  geometries.push(neckGeo, skullGeo, jawGeo, eyeGeo);

  const neck = new THREE.Mesh(neckGeo, fleshMat);
  neck.position.set(0, 0.08, 0.02);
  neck.rotation.x = 0.32;

  const skull = new THREE.Mesh(skullGeo, fleshMat);
  skull.position.set(0, 0.26, 0.09);
  skull.scale.set(0.86, 1.15, 0.96);

  const jaw = new THREE.Mesh(jawGeo, fleshMat);
  jaw.position.set(0, 0.14, 0.11);

  const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
  leftEye.position.set(-0.065, 0.27, 0.25);
  const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
  rightEye.position.set(0.065, 0.27, 0.25);

  headPivot.add(neck, skull, jaw, leftEye, rightEye);
  torsoGroup.add(headPivot);

  const upperArmGeo = new THREE.CylinderGeometry(0.055, 0.045, 0.65, 8);
  const foreArmGeo = new THREE.CylinderGeometry(0.042, 0.032, 0.68, 8);
  const clawGeo = new THREE.ConeGeometry(0.014, 0.18, 5);
  geometries.push(upperArmGeo, foreArmGeo, clawGeo);

  const buildArm = (side: -1 | 1): THREE.Group => {
    const armPivot = new THREE.Group();
    armPivot.position.set(side * 0.34, 0.8, 0.06);

    const upper = new THREE.Mesh(upperArmGeo, shroudMat);
    upper.position.y = -0.3;
    armPivot.add(upper);

    const elbow = new THREE.Group();
    elbow.position.y = -0.62;
    elbow.rotation.x = -0.45;
    const lower = new THREE.Mesh(foreArmGeo, fleshMat);
    lower.position.y = -0.32;
    elbow.add(lower);

    for (let c = -1; c <= 1; c++) {
      const claw = new THREE.Mesh(clawGeo, boneMat);
      claw.position.set(c * 0.025, -0.72, 0.02);
      claw.rotation.x = Math.PI + 0.25;
      elbow.add(claw);
    }

    armPivot.add(elbow);
    return armPivot;
  };

  const leftArmPivot = buildArm(-1);
  const rightArmPivot = buildArm(1);
  torsoGroup.add(leftArmPivot, rightArmPivot);

  const auraLight = new THREE.PointLight(0x991b1b, 1.0, 4.2, 2);
  auraLight.position.set(0, 2.0, 0.35);
  group.add(auraLight);

  group.add(torsoGroup);
  group.position.copy(startPos);

  const raycaster = new THREE.Raycaster();
  let state: StalkerState = 'PATROL';
  let patrolIndex = 0;
  let targetPos = patrolPoints[0]?.clone() ?? startPos.clone();
  let searchTimer = 0;
  let pathTimer = 0;
  let nextWaypoint: THREE.Vector3 | null = null;
  let attackCooldown = 0;
  let stepAccumulator = 0;

  const hasLineOfSight = (
    fromPos: THREE.Vector3,
    toPos: THREE.Vector3,
    wallMeshes: THREE.Mesh[]
  ): boolean => {
    _rayOrigin.set(fromPos.x, 1.8, fromPos.z);
    _rayTarget.set(toPos.x, 1.4, toPos.z);
    _rayDir.subVectors(_rayTarget, _rayOrigin);
    const dist = _rayDir.length();
    if (dist < 0.01) return true;
    _rayDir.divideScalar(dist);

    raycaster.set(_rayOrigin, _rayDir);
    raycaster.near = 0.1;
    raycaster.far = dist;
    const hits = raycaster.intersectObjects(wallMeshes, false);
    return hits.length === 0;
  };

  const setState = (next: StalkerState, onStateChange: (s: StalkerState) => void) => {
    if (state !== next) {
      state = next;
      controller.state = next;
      onStateChange(next);
    }
  };

  const controller: StalkerController = {
    group,
    state,
    position: group.position,
    attackCooldown,
    alertToPosition: (pos: THREE.Vector3) => {
      if (state !== 'CHASE') {
        state = 'INVESTIGATE';
        controller.state = 'INVESTIGATE';
        targetPos.copy(pos);
        searchTimer = 6.0;
        nextWaypoint = null;
      }
    },
    reset: (pos: THREE.Vector3) => {
      group.position.copy(pos);
      state = 'PATROL';
      controller.state = 'PATROL';
      patrolIndex = Math.floor(Math.random() * Math.max(1, patrolPoints.length));
      targetPos = patrolPoints[patrolIndex]?.clone() ?? pos.clone();
      nextWaypoint = null;
      searchTimer = 0;
      pathTimer = 0;
      attackCooldown = 0;
      stepAccumulator = 0;
    },
    update: ({
      dt,
      elapsed,
      playerPos,
      playerHidden,
      playerCrouching,
      flashlightOn,
      playerSprinting,
      difficulty,
      enrageLevel,
      wallMeshes,
      onStateChange,
      onHitPlayer,
      onFootstep,
    }) => {
      attackCooldown = Math.max(0, attackCooldown - dt);
      const distToPlayer = group.position.distanceTo(playerPos);

      const diffMult = difficulty === 'nightmare' ? 1.15 : 1.0;
      const enrageBonus = enrageLevel * 0.25;
      const crouchFactor = playerCrouching ? 0.55 : 1.0;

      const sightRange = (flashlightOn ? 17.5 : 7.5) * crouchFactor * (difficulty === 'nightmare' ? 1.15 : 1.0);
      const canSee =
        !playerHidden &&
        distToPlayer <= sightRange &&
        hasLineOfSight(group.position, playerPos, wallMeshes);

      const hearsSprint = !playerHidden && playerSprinting && distToPlayer <= 13.0;
      const hearsFlashlight = !playerHidden && flashlightOn && !playerCrouching && distToPlayer <= 7.0;

      if (canSee) {
        setState('CHASE', onStateChange);
        targetPos.copy(playerPos);
        searchTimer = 5.5;
      } else if (state === 'CHASE') {
        setState('SEARCH', onStateChange);
        searchTimer = 4.5;
      } else if ((hearsSprint || hearsFlashlight) && state === 'PATROL') {
        setState('INVESTIGATE', onStateChange);
        targetPos.copy(playerPos);
        searchTimer = 4.2;
      }

      if (state === 'SEARCH' || state === 'INVESTIGATE') {
        searchTimer -= dt;
        if (searchTimer <= 0 || group.position.distanceTo(targetPos) < 1.1) {
          if (searchTimer <= 0) {
            setState('PATROL', onStateChange);
            patrolIndex = (patrolIndex + 1) % Math.max(1, patrolPoints.length);
            targetPos = patrolPoints[patrolIndex]?.clone() ?? group.position.clone();
          }
        }
      }

      if (state === 'PATROL' && group.position.distanceTo(targetPos) < 1.2) {
        patrolIndex =
          (patrolIndex + 1 + Math.floor(Math.random() * 2)) % Math.max(1, patrolPoints.length);
        targetPos = patrolPoints[patrolIndex]?.clone() ?? group.position.clone();
        nextWaypoint = null;
      }

      pathTimer -= dt;
      if (pathTimer <= 0 || !nextWaypoint || group.position.distanceTo(nextWaypoint) < 0.45) {
        pathTimer = state === 'CHASE' ? 0.22 : 0.5;
        if (state === 'CHASE' && canSee) {
          nextWaypoint = targetPos.clone();
        } else {
          nextWaypoint = findNextGridWaypoint(group.position, targetPos) ?? targetPos.clone();
        }
      }

      const baseSpeed =
        state === 'CHASE' ? 3.7 : state === 'INVESTIGATE' ? 2.68 : state === 'SEARCH' ? 2.38 : 2.15;
      const speed = baseSpeed * diffMult + enrageBonus;

      if (nextWaypoint) {
        _stepVec.set(nextWaypoint.x - group.position.x, 0, nextWaypoint.z - group.position.z);
        const len = _stepVec.length();
        if (len > 0.05) {
          _stepVec.divideScalar(len);
          const stepDist = Math.min(len, speed * dt);
          group.position.x += _stepVec.x * stepDist;
          group.position.z += _stepVec.z * stepDist;

          const desiredYaw = Math.atan2(_stepVec.x, _stepVec.z);
          let diff = desiredYaw - group.rotation.y;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          group.rotation.y += diff * Math.min(1, dt * 8);

          stepAccumulator += stepDist;
          if (stepAccumulator >= 1.55) {
            stepAccumulator = 0;
            onFootstep(distToPlayer);
          }
        }
      }

      const strideRate = state === 'CHASE' ? 11.5 : 6.2;
      const strideAmp = state === 'CHASE' ? 0.65 : 0.38;
      leftLegPivot.rotation.x = Math.sin(elapsed * strideRate) * strideAmp;
      rightLegPivot.rotation.x = -Math.sin(elapsed * strideRate) * strideAmp;

      if (state === 'CHASE') {
        leftArmPivot.rotation.x = -1.15 + Math.sin(elapsed * 9) * 0.18;
        rightArmPivot.rotation.x = -1.15 - Math.sin(elapsed * 9) * 0.18;
        headPivot.rotation.z = Math.sin(elapsed * 14) * 0.12;
        auraLight.intensity = 1.65 + Math.sin(elapsed * 12) * 0.35;
      } else {
        leftArmPivot.rotation.x = -0.25 - Math.sin(elapsed * strideRate) * 0.25;
        rightArmPivot.rotation.x = -0.25 + Math.sin(elapsed * strideRate) * 0.25;
        headPivot.rotation.z = Math.sin(elapsed * 1.9) * 0.28;
        auraLight.intensity = 0.85 + enrageLevel * 0.25;
      }
      torsoGroup.position.y = 1.05 + Math.abs(Math.sin(elapsed * strideRate)) * 0.05;

      if (!playerHidden && distToPlayer < 1.38 && attackCooldown <= 0) {
        attackCooldown = 2.0;
        onHitPlayer();
      }

      const halfBound = (GRID_COLS * CELL_SIZE) / 2 - 1.0;
      group.position.x = THREE.MathUtils.clamp(group.position.x, -halfBound, halfBound);
      group.position.z = THREE.MathUtils.clamp(group.position.z, -halfBound, halfBound);

      return distToPlayer;
    },
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };

  return controller;
}
