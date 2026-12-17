import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { horrorAudio } from './audio';
import { createStalkerEntity } from './entity';
import { CELL_SIZE, GRID_COLS, LORE_NOTES, buildFacility } from './map';
import { createHorrorMaterials } from './textures';
import type {
  Difficulty,
  GameState,
  HudState,
  InteractableItem,
  LoreNoteData,
} from './types';

export interface SimulationControls {
  resetGame: (difficulty?: Difficulty) => void;
  setSensitivity: (value: number) => void;
  setHaptics: (enabled: boolean) => void;
  requestLock: () => void;
  triggerInteract: () => void;
  toggleFlashlight: () => void;
  toggleCrouch: () => void;
  triggerPulse: () => void;
  setTouchMove: (nx: number, ny: number) => void;
  addTouchLook: (dx: number, dy: number) => void;
  setTouchSprint: (sprinting: boolean) => void;
}

interface HorrorViewportProps {
  gameState: GameState;
  onGameStateChange: (next: GameState) => void;
  onHudUpdate: (hud: HudState) => void;
  onNoteDiscovered: (note: LoreNoteData) => void;
  controlsRef: React.MutableRefObject<SimulationControls | null>;
}

const FUSES_REQUIRED = 5;
const PLAYER_RADIUS = 0.42;
const STAND_EYE_HEIGHT = 1.62;
const CROUCH_EYE_HEIGHT = 1.02;

// Pre-allocated math helpers for zero-GC loop
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _move = new THREE.Vector3();
const _toItem = new THREE.Vector3();
const _lookDir = new THREE.Vector3();
const _targetWorld = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function resolveCircleWallCollision(
  pos: THREE.Vector3,
  radius: number,
  wallBoxes: THREE.Box3[]
): void {
  const halfBound = (GRID_COLS * CELL_SIZE) / 2 - radius - 0.1;
  pos.x = THREE.MathUtils.clamp(pos.x, -halfBound, halfBound);
  pos.z = THREE.MathUtils.clamp(pos.z, -halfBound, halfBound);

  for (let i = 0; i < wallBoxes.length; i++) {
    const box = wallBoxes[i];
    const closestX = THREE.MathUtils.clamp(pos.x, box.min.x, box.max.x);
    const closestZ = THREE.MathUtils.clamp(pos.z, box.min.z, box.max.z);
    const dx = pos.x - closestX;
    const dz = pos.z - closestZ;
    const distSq = dx * dx + dz * dz;

    if (distSq < radius * radius) {
      const dist = Math.sqrt(distSq);
      if (dist > 0.0001) {
        const push = radius - dist;
        pos.x += (dx / dist) * push;
        pos.z += (dz / dist) * push;
      } else {
        const penLeft = Math.abs(pos.x - box.min.x);
        const penRight = Math.abs(box.max.x - pos.x);
        const penTop = Math.abs(pos.z - box.min.z);
        const penBot = Math.abs(box.max.z - pos.z);
        const minPen = Math.min(penLeft, penRight, penTop, penBot);
        if (minPen === penLeft) pos.x = box.min.x - radius;
        else if (minPen === penRight) pos.x = box.max.x + radius;
        else if (minPen === penTop) pos.z = box.min.z - radius;
        else pos.z = box.max.z + radius;
      }
    }
  }
}

function buildFlashlightViewModel(): {
  group: THREE.Group;
  lensMat: THREE.MeshStandardMaterial;
  dispose: () => void;
} {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const gripMat = new THREE.MeshStandardMaterial({
    color: 0x1a1d21,
    roughness: 0.72,
    metalness: 0.35,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0x3b4046,
    roughness: 0.35,
    metalness: 0.85,
  });
  const gloveMat = new THREE.MeshStandardMaterial({
    color: 0x151517,
    roughness: 0.9,
    metalness: 0.05,
  });
  const lensMat = new THREE.MeshStandardMaterial({
    color: 0xfff3d6,
    emissive: 0xffe4a3,
    emissiveIntensity: 2.2,
    roughness: 0.1,
  });
  mats.push(gripMat, metalMat, gloveMat, lensMat);

  const bodyGeo = new THREE.CylinderGeometry(0.024, 0.022, 0.22, 12);
  const headGeo = new THREE.CylinderGeometry(0.036, 0.025, 0.07, 12);
  const bezelGeo = new THREE.TorusGeometry(0.035, 0.004, 8, 16);
  const lensGeo = new THREE.CircleGeometry(0.032, 14);
  const handGeo = new THREE.BoxGeometry(0.068, 0.058, 0.095);
  geos.push(bodyGeo, headGeo, bezelGeo, lensGeo, handGeo);

  const body = new THREE.Mesh(bodyGeo, gripMat);
  body.rotation.x = Math.PI / 2;
  const head = new THREE.Mesh(headGeo, metalMat);
  head.rotation.x = Math.PI / 2;
  head.position.z = -0.14;
  const bezel = new THREE.Mesh(bezelGeo, metalMat);
  bezel.position.z = -0.175;
  const lens = new THREE.Mesh(lensGeo, lensMat);
  lens.position.z = -0.174;
  lens.rotation.y = Math.PI;

  const hand = new THREE.Mesh(handGeo, gloveMat);
  hand.position.set(0.005, -0.015, 0.025);

  group.add(body, head, bezel, lens, hand);
  group.position.set(0.24, -0.21, -0.36);

  return {
    group,
    lensMat,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}

function relativeAngleDeg(
  fromPos: THREE.Vector3,
  camYaw: number,
  targetPos: THREE.Vector3
): number {
  const dx = targetPos.x - fromPos.x;
  const dz = targetPos.z - fromPos.z;
  const worldAngle = Math.atan2(-dx, -dz); // matches yaw=0 facing -Z
  let diff = worldAngle - camYaw;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return THREE.MathUtils.radToDeg(-diff); // + right, - left
}

export const HorrorViewport: React.FC<HorrorViewportProps> = ({
  gameState,
  onGameStateChange,
  onHudUpdate,
  onNoteDiscovered,
  controlsRef,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const gameStateRef = useRef<GameState>(gameState);
  const onGameStateChangeRef = useRef(onGameStateChange);
  const onHudUpdateRef = useRef(onHudUpdate);
  const onNoteDiscoveredRef = useRef(onNoteDiscovered);

  useEffect(() => {
    gameStateRef.current = gameState;
    if (gameState !== 'PLAYING' && document.pointerLockElement) {
      try {
        document.exitPointerLock();
      } catch {
        // Ignore pointer lock exit errors
      }
    }
    if (gameState === 'PLAYING') {
      horrorAudio.startAmbientDrone();
    } else if (gameState === 'GAME_OVER' || gameState === 'VICTORY' || gameState === 'TITLE_MENU') {
      horrorAudio.stopAmbientDrone();
    }
  }, [gameState]);

  useEffect(() => {
    onGameStateChangeRef.current = onGameStateChange;
  }, [onGameStateChange]);

  useEffect(() => {
    onHudUpdateRef.current = onHudUpdate;
  }, [onHudUpdate]);

  useEffect(() => {
    onNoteDiscoveredRef.current = onNoteDiscovered;
  }, [onNoteDiscovered]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(
      container.clientWidth || window.innerWidth,
      container.clientHeight || window.innerHeight
    );
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x030405);
    scene.fog = new THREE.FogExp2(0x030405, 0.135);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 0.2;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(
      72,
      (container.clientWidth || window.innerWidth) /
        (container.clientHeight || window.innerHeight),
      0.08,
      55
    );
    camera.rotation.order = 'YXZ';
    scene.add(camera);

    // 3D Hand & Flashlight Viewmodel attached to camera
    const flashlightVm = buildFlashlightViewModel();
    camera.add(flashlightVm.group);

    const hemi = new THREE.HemisphereLight(0x283848, 0x0a0908, 0.34);
    scene.add(hemi);

    const flashlight = new THREE.SpotLight(0xfff1d6, 7.2, 24, Math.PI / 5.4, 0.58, 1.55);
    flashlight.castShadow = !isSoftwareGl;
    flashlight.shadow.mapSize.width = 1024;
    flashlight.shadow.mapSize.height = 1024;
    flashlight.shadow.camera.near = 0.2;
    flashlight.shadow.camera.far = 24;
    flashlight.shadow.bias = -0.0005;
    scene.add(flashlight);
    scene.add(flashlight.target);

    const closeGlow = new THREE.PointLight(0x4b5563, 0.44, 3.3, 2);
    scene.add(closeGlow);

    const maxAniso = isSoftwareGl ? 1 : renderer.capabilities.getMaxAnisotropy();
    const materials = createHorrorMaterials(maxAniso);
    const facility = buildFacility(materials, isSoftwareGl);
    scene.add(facility.group);

    const stalker = createStalkerEntity(
      facility.stalkerStart,
      facility.patrolPoints,
      isSoftwareGl
    );
    scene.add(stalker.group);

    // Floating Atmospheric Dust Motes
    const dustCount = 240;
    const dustGeo = new THREE.BufferGeometry();
    const dustPositions = new Float32Array(dustCount * 3);
    const dustSpan = GRID_COLS * CELL_SIZE * 0.88;
    for (let i = 0; i < dustCount; i++) {
      dustPositions[i * 3] = (Math.random() - 0.5) * dustSpan;
      dustPositions[i * 3 + 1] = 0.25 + Math.random() * 3.1;
      dustPositions[i * 3 + 2] = (Math.random() - 0.5) * dustSpan;
    }
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
    const dustMat = new THREE.PointsMaterial({
      color: 0x9ca3af,
      size: 0.045,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
    });
    const dustPoints = new THREE.Points(dustGeo, dustMat);
    scene.add(dustPoints);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Simulation State
    const playerPos = facility.playerStart.clone();
    let yaw = 0;
    let pitch = -0.02;
    let camYaw = 0;
    let camPitch = -0.02;
    let eyeHeight = STAND_EYE_HEIGHT;
    let sensitivity = 0.0024;
    let hapticsEnabled = true;
    let difficulty: Difficulty = 'standard';

    let health = 100;
    const maxHealth = 100;
    let stamina = 100;
    let battery = 100;
    let flashlightOn = true;
    let isCrouching = false;
    let fusesCollected = 0;
    let notesCollected = 0;
    let isHidden = false;
    let hiddenLocker: InteractableItem | null = null;
    const preHidePos = new THREE.Vector3();

    let pulseTimer = 0;
    let pulseCooldown = 0;
    let elapsedSeconds = 0;
    let headBobPhase = 0;
    let playerStepAcc = 0;
    let heartbeatTimer = 0;
    let damageFlash = 0;
    let shakeIntensity = 0;
    let statusBanner: string | null = null;
    let bannerTimer = 0;
    let pointerLocked = false;
    let contextLost = false;

    const keys: Record<string, boolean> = {};
    let touchMoveX = 0;
    let touchMoveY = 0;
    let touchSprint = false;
    let isDraggingLook = false;
    let lastDragX = 0;
    let lastDragY = 0;

    const vibrate = (pattern: number | number[]) => {
      if (!hapticsEnabled) return;
      try {
        navigator.vibrate?.(pattern);
      } catch {
        // Ignore unsupported vibration
      }
    };

    const showBanner = (msg: string, duration = 3.2) => {
      statusBanner = msg;
      bannerTimer = duration;
    };

    const resetGame = (nextDiff?: Difficulty) => {
      if (nextDiff) {
        difficulty = nextDiff;
      }
      playerPos.copy(facility.playerStart);
      yaw = 0;
      pitch = -0.02;
      camYaw = 0;
      camPitch = -0.02;
      eyeHeight = STAND_EYE_HEIGHT;
      health = 100;
      stamina = 100;
      battery = difficulty === 'nightmare' ? 75 : 100;
      flashlightOn = true;
      isCrouching = false;
      fusesCollected = 0;
      notesCollected = 0;
      isHidden = false;
      hiddenLocker = null;
      pulseTimer = 0;
      pulseCooldown = 0;
      elapsedSeconds = 0;
      damageFlash = 0;
      shakeIntensity = 0;
      touchMoveX = 0;
      touchMoveY = 0;
      touchSprint = false;

      statusBanner =
        difficulty === 'nightmare'
          ? 'NIGHTMARE MODE: Recover 5 Fuse Cells. Watch your battery.'
          : 'Find 5 Fuse Cells to power the South Emergency Exit.';
      bannerTimer = 4.2;

      facility.interactables.forEach((item) => {
        if (item.kind !== 'fuse') {
          item.collected = false;
          if (item.kind === 'battery' || item.kind === 'medkit' || item.kind === 'note') {
            item.mesh.visible = true;
          }
        }
      });
      facility.randomizeFuseSelection(FUSES_REQUIRED);

      facility.exitIndicatorMat.color.setHex(0xdc2626);
      facility.exitIndicatorMat.emissive.setHex(0xdc2626);
      facility.exitLight.color.setHex(0xdc2626);

      stalker.reset(facility.stalkerStart);
      camera.fov = 72;
      camera.updateProjectionMatrix();
    };

    resetGame('standard');

    const findBestInteractable = (): InteractableItem | null => {
      if (isHidden && hiddenLocker) return hiddenLocker;
      camera.getWorldDirection(_lookDir);
      let best: InteractableItem | null = null;
      let bestScore = Infinity;

      for (const item of facility.interactables) {
        if (item.collected) continue;
        _toItem.subVectors(item.position, playerPos);
        _toItem.y = 0;
        const dist = _toItem.length();
        const maxRange = item.kind === 'exit' ? 3.2 : 2.6;
        if (dist > maxRange) continue;

        _toItem.normalize();
        const align = _lookDir.x * _toItem.x + _lookDir.z * _toItem.z;
        if (align < 0.2 && dist > 1.35) continue;

        const score = dist - align * 0.85;
        if (score < bestScore) {
          bestScore = score;
          best = item;
        }
      }
      return best;
    };

    const triggerInteract = () => {
      if (gameStateRef.current !== 'PLAYING') return;

      if (isHidden && hiddenLocker) {
        isHidden = false;
        playerPos.copy(preHidePos);
        hiddenLocker = null;
        horrorAudio.playLockerCreak();
        vibrate(25);
        showBanner('Stepped out of locker.', 1.8);
        return;
      }

      const target = findBestInteractable();
      if (!target) return;

      if (target.kind === 'fuse') {
        target.collected = true;
        target.mesh.visible = false;
        if (target.light) target.light.intensity = 0;
        fusesCollected += 1;
        horrorAudio.playPickup('fuse');
        vibrate(35);

        if (fusesCollected === 3) {
          horrorAudio.playEnrageRoar();
          stalker.alertToPosition(playerPos);
          showBanner('Fuse 3/5 — The Warden heard the breaker surge!', 3.6);
        } else if (fusesCollected >= FUSES_REQUIRED) {
          facility.exitIndicatorMat.color.setHex(0x22c55e);
          facility.exitIndicatorMat.emissive.setHex(0x22c55e);
          facility.exitLight.color.setHex(0x22c55e);
          horrorAudio.playPowerRestored();
          horrorAudio.playEnrageRoar();
          stalker.alertToPosition(playerPos);
          vibrate([60, 40, 80]);
          showBanner('ALL FUSES COLLECTED! Run to the South Emergency Exit!', 5.0);
        } else {
          showBanner(`Fuse Cell acquired (${fusesCollected}/${FUSES_REQUIRED}).`, 2.6);
        }
      } else if (target.kind === 'battery') {
        target.collected = true;
        target.mesh.visible = false;
        battery = Math.min(100, battery + 55);
        horrorAudio.playPickup('battery');
        vibrate(25);
        showBanner('Battery Pack installed (+55% charge).', 2.4);
      } else if (target.kind === 'medkit') {
        if (health >= maxHealth) {
          showBanner('Health is already full.', 1.8);
          return;
        }
        target.collected = true;
        target.mesh.visible = false;
        health = Math.min(maxHealth, health + 50);
        horrorAudio.playPickup('medkit');
        vibrate(30);
        showBanner('Trauma Kit applied (+50 HP).', 2.4);
      } else if (target.kind === 'note' && target.noteData) {
        target.collected = true;
        target.mesh.visible = false;
        notesCollected += 1;
        horrorAudio.playNoteRead();
        vibrate(20);
        onNoteDiscoveredRef.current(target.noteData);
      } else if (target.kind === 'locker') {
        preHidePos.copy(playerPos);
        isHidden = true;
        isCrouching = false;
        hiddenLocker = target;
        flashlightOn = false;
        if (target.frontDir) {
          yaw = Math.atan2(-target.frontDir.x, -target.frontDir.z);
          camYaw = yaw;
        }
        horrorAudio.playLockerCreak();
        vibrate(30);
        showBanner('Hidden inside locker. Stay quiet until danger passes.', 3.0);
      } else if (target.kind === 'exit') {
        if (fusesCollected >= FUSES_REQUIRED) {
          horrorAudio.playVictory();
          vibrate([50, 40, 100]);
          onGameStateChangeRef.current('VICTORY');
        } else {
          showBanner(
            `Exit Locked — ${FUSES_REQUIRED - fusesCollected} more Fuse Cells needed.`,
            2.8
          );
        }
      }
    };

    const toggleFlashlight = () => {
      if (gameStateRef.current !== 'PLAYING' || isHidden) return;
      if (!flashlightOn && battery <= 0.5) {
        showBanner('Flashlight battery depleted!', 2.0);
        horrorAudio.playFlashlightClick();
        return;
      }
      flashlightOn = !flashlightOn;
      horrorAudio.playFlashlightClick();
      vibrate(15);
    };

    const toggleCrouch = () => {
      if (gameStateRef.current !== 'PLAYING' || isHidden) return;
      isCrouching = !isCrouching;
      vibrate(12);
    };

    const triggerPulse = () => {
      if (gameStateRef.current !== 'PLAYING' || pulseCooldown > 0) return;
      pulseTimer = 3.8;
      pulseCooldown = 14.0;
      horrorAudio.playRadarPing();
      vibrate(25);
      if (stalker.position.distanceTo(playerPos) < 12 && !isHidden) {
        stalker.alertToPosition(playerPos);
      }
      showBanner('Motion Scanner Active (3.8s)', 2.0);
    };

    const requestLock = () => {
      // Only request pointer lock on desktop non-coarse pointers
      if (window.matchMedia('(pointer: coarse)').matches) return;
      try {
        const res = renderer.domElement.requestPointerLock?.() as unknown as
          | Promise<void>
          | undefined;
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      } catch {
        // Touch/drag fallback remains active
      }
    };

    controlsRef.current = {
      resetGame,
      setSensitivity: (val: number) => {
        sensitivity = val;
      },
      setHaptics: (enabled: boolean) => {
        hapticsEnabled = enabled;
      },
      requestLock,
      triggerInteract,
      toggleFlashlight,
      toggleCrouch,
      triggerPulse,
      setTouchMove: (nx: number, ny: number) => {
        touchMoveX = THREE.MathUtils.clamp(nx, -1, 1);
        touchMoveY = THREE.MathUtils.clamp(ny, -1, 1);
      },
      addTouchLook: (dx: number, dy: number) => {
        if (gameStateRef.current !== 'PLAYING') return;
        yaw -= dx * sensitivity * 1.45;
        pitch = THREE.MathUtils.clamp(pitch - dy * sensitivity * 1.45, -1.25, 1.25);
      },
      setTouchSprint: (sprinting: boolean) => {
        touchSprint = sprinting;
        if (sprinting && isCrouching) isCrouching = false;
      },
    };

    const onKeyDown = (e: KeyboardEvent) => {
      keys[e.code] = true;
      if (e.code === 'KeyE') {
        triggerInteract();
      } else if (e.code === 'KeyF') {
        toggleFlashlight();
      } else if (e.code === 'KeyC') {
        toggleCrouch();
      } else if (e.code === 'KeyQ') {
        triggerPulse();
      } else if (e.code === 'KeyP' || e.code === 'Escape') {
        if (gameStateRef.current === 'PLAYING') {
          onGameStateChangeRef.current('PAUSED');
        } else if (gameStateRef.current === 'PAUSED') {
          onGameStateChangeRef.current('PLAYING');
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keys[e.code] = false;
    };

    const onPointerLockChange = () => {
      pointerLocked = document.pointerLockElement === renderer.domElement;
    };

    const onMouseDown = (e: MouseEvent) => {
      if (gameStateRef.current !== 'PLAYING') return;
      if (e.button === 2) {
        e.preventDefault();
        toggleFlashlight();
        return;
      }
      if (e.button === 0) {
        if (!pointerLocked) {
          requestLock();
          isDraggingLook = true;
          lastDragX = e.clientX;
          lastDragY = e.clientY;
        } else {
          triggerInteract();
        }
      }
    };

    const onMouseUp = () => {
      isDraggingLook = false;
    };

    const onMouseMove = (e: MouseEvent) => {
      if (gameStateRef.current !== 'PLAYING') return;
      if (pointerLocked) {
        yaw -= e.movementX * sensitivity;
        pitch = THREE.MathUtils.clamp(pitch - e.movementY * sensitivity, -1.25, 1.25);
      } else if (isDraggingLook) {
        const dx = e.clientX - lastDragX;
        const dy = e.clientY - lastDragY;
        lastDragX = e.clientX;
        lastDragY = e.clientY;
        yaw -= dx * sensitivity * 1.35;
        pitch = THREE.MathUtils.clamp(pitch - dy * sensitivity * 1.35, -1.25, 1.25);
      }
    };

    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    const onResize = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };

    const onContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
    };
    const onContextRestored = () => {
      contextLost = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('resize', onResize);
    window.addEventListener('mouseup', onMouseUp);
    document.addEventListener('pointerlockchange', onPointerLockChange);
    renderer.domElement.addEventListener('mousedown', onMouseDown);
    renderer.domElement.addEventListener('mousemove', onMouseMove);
    renderer.domElement.addEventListener('contextmenu', onContextMenu);
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    let frameId = 0;
    let lastNow = performance.now();
    let hudEmitAcc = 0;
    let disposed = false;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.08, (now - lastNow) / 1000);
      lastNow = now;

      if (gameStateRef.current === 'PLAYING' && !contextLost) {
        elapsedSeconds += dt;
        pulseTimer = Math.max(0, pulseTimer - dt);
        pulseCooldown = Math.max(0, pulseCooldown - dt);

        if (bannerTimer > 0) {
          bannerTimer -= dt;
          if (bannerTimer <= 0) statusBanner = null;
        }
        if (damageFlash > 0) {
          damageFlash = Math.max(0, damageFlash - dt * 1.4);
        }
        if (shakeIntensity > 0) {
          shakeIntensity = Math.max(0, shakeIntensity - dt * 2.5);
        }

        if (keys['ArrowLeft']) yaw += 2.0 * dt;
        if (keys['ArrowRight']) yaw -= 2.0 * dt;

        const lookAlpha = 1 - Math.exp(-26 * dt);
        camYaw += (yaw - camYaw) * lookAlpha;
        camPitch += (pitch - camPitch) * lookAlpha;

        let isMoving = false;
        let isSprinting = false;
        let moveStrength = 0;

        if (!isHidden) {
          const kbForward =
            (keys['KeyW'] || keys['ArrowUp'] ? 1 : 0) -
            (keys['KeyS'] || keys['ArrowDown'] ? 1 : 0);
          const kbStrafe = (keys['KeyD'] ? 1 : 0) - (keys['KeyA'] ? 1 : 0);

          const inForward = kbForward !== 0 ? kbForward : touchMoveY;
          const inStrafe = kbStrafe !== 0 ? kbStrafe : touchMoveX;

          _forward.set(-Math.sin(camYaw), 0, -Math.cos(camYaw));
          _right.set(Math.cos(camYaw), 0, -Math.sin(camYaw));
          _move.set(0, 0, 0);
          _move.addScaledVector(_forward, inForward);
          _move.addScaledVector(_right, inStrafe);

          const mag = _move.length();
          if (mag > 0.08) {
            moveStrength = Math.min(1, mag);
            _move.divideScalar(mag);
            isMoving = true;

            const wantsSprint =
              Boolean(keys['ShiftLeft'] || keys['ShiftRight']) || touchSprint;
            if (wantsSprint && stamina > 3 && !isCrouching) {
              isSprinting = true;
              stamina = Math.max(0, stamina - 26 * dt);
            } else {
              stamina = Math.min(100, stamina + 14 * dt);
            }

            const baseSpeed = isSprinting ? 5.35 : isCrouching ? 1.95 : 3.25;
            const speed = baseSpeed * moveStrength;
            playerPos.addScaledVector(_move, speed * dt);
            resolveCircleWallCollision(playerPos, PLAYER_RADIUS, facility.wallBoxes);

            const bobRate = isSprinting ? 14 : isCrouching ? 6.5 : 9.2;
            headBobPhase += dt * bobRate * moveStrength;
            playerStepAcc += speed * dt;
            if (playerStepAcc >= (isSprinting ? 1.35 : 1.45)) {
              playerStepAcc = 0;
              horrorAudio.playFootstep(isSprinting, isCrouching);
            }
          } else {
            stamina = Math.min(100, stamina + 20 * dt);
          }
        } else {
          stamina = Math.min(100, stamina + 24 * dt);
        }

        // Smooth Eye Height for Crouch
        const targetEye = isCrouching ? CROUCH_EYE_HEIGHT : STAND_EYE_HEIGHT;
        eyeHeight = THREE.MathUtils.damp(eyeHeight, targetEye, 11, dt);

        const targetFov = isHidden ? 56 : isSprinting ? 77 : isCrouching ? 69 : 72;
        if (Math.abs(camera.fov - targetFov) > 0.05) {
          camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 9, dt);
          camera.updateProjectionMatrix();
        }

        if (isHidden && hiddenLocker) {
          const front = hiddenLocker.frontDir ?? _forward.set(0, 0, 1);
          camera.position.set(
            hiddenLocker.position.x + front.x * 0.14,
            1.52,
            hiddenLocker.position.z + front.z * 0.14
          );
          flashlightVm.group.visible = false;
        } else {
          flashlightVm.group.visible = true;
          const bobAmp = isSprinting ? 0.065 : isCrouching ? 0.022 : 0.038;
          const bobY = isMoving
            ? Math.sin(headBobPhase) * bobAmp
            : Math.sin(elapsedSeconds * 1.8) * 0.008;
          const shakeX = shakeIntensity > 0 ? (Math.random() - 0.5) * shakeIntensity * 0.18 : 0;
          const shakeY = shakeIntensity > 0 ? (Math.random() - 0.5) * shakeIntensity * 0.18 : 0;
          camera.position.set(playerPos.x + shakeX, eyeHeight + bobY + shakeY, playerPos.z);

          // Sway 3D hand flashlight viewmodel
          const vmSwayX = isMoving ? Math.cos(headBobPhase * 0.5) * 0.015 : Math.sin(elapsedSeconds * 1.5) * 0.003;
          const vmSwayY = isMoving ? Math.abs(Math.sin(headBobPhase)) * -0.018 : Math.cos(elapsedSeconds * 1.5) * 0.003;
          flashlightVm.group.position.x = THREE.MathUtils.damp(
            flashlightVm.group.position.x,
            0.24 + vmSwayX,
            12,
            dt
          );
          flashlightVm.group.position.y = THREE.MathUtils.damp(
            flashlightVm.group.position.y,
            (flashlightOn ? -0.21 : -0.3) + vmSwayY,
            12,
            dt
          );
          flashlightVm.group.rotation.x = THREE.MathUtils.damp(
            flashlightVm.group.rotation.x,
            flashlightOn ? 0.02 : -0.35,
            12,
            dt
          );
        }

        camera.rotation.y = camYaw;
        camera.rotation.x = camPitch;

        // Flashlight Battery Drain
        const drainRate = difficulty === 'nightmare' ? 1.85 : 1.35;
        if (flashlightOn && !isHidden) {
          battery = Math.max(0, battery - drainRate * dt);
          if (battery <= 0) {
            flashlightOn = false;
            horrorAudio.playFlashlightClick();
            showBanner('Flashlight battery died! Find a Battery Pack.', 2.6);
          }
        }

        if (flashlightOn && !isHidden) {
          let flicker = 1.0;
          if (battery < 22) {
            flicker = Math.sin(elapsedSeconds * 37) > 0.4 ? 0.35 : 0.95;
          }
          flashlight.intensity = 7.6 * flicker;
          flashlightVm.lensMat.emissiveIntensity = 2.2 * flicker;
          flashlight.position.copy(camera.position).addScaledVector(_right, 0.14);
          flashlight.position.y -= 0.1;
          camera.getWorldDirection(_lookDir);
          _targetWorld.copy(camera.position).addScaledVector(_lookDir, 10);
          flashlight.target.position.copy(_targetWorld);
          flashlight.target.updateMatrixWorld();
        } else {
          flashlight.intensity = 0;
          flashlightVm.lensMat.emissiveIntensity = 0.05;
        }

        closeGlow.position.copy(camera.position);

        for (const item of facility.interactables) {
          if (!item.collected && item.mesh.userData.spinPart) {
            const spin = item.mesh.userData.spinPart as THREE.Object3D;
            spin.rotation.y += dt * 1.4;
          }
        }

        for (const fl of facility.flickerLights) {
          const wave =
            Math.sin(elapsedSeconds * fl.speed + fl.phase) *
            Math.sin(elapsedSeconds * 23 + fl.phase * 2);
          const on = wave > -0.58 ? 1 : 0.12;
          fl.light.intensity = fl.baseIntensity * on;
          fl.fixtureMat.emissiveIntensity = 1.5 * on;
        }

        const posAttr = dustGeo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < dustCount; i++) {
          let py = posAttr.getY(i) + Math.sin(elapsedSeconds * 0.6 + i) * 0.002;
          if (py > 3.3) py = 0.25;
          posAttr.setY(i, py);
        }
        posAttr.needsUpdate = true;

        const enrageLevel = fusesCollected >= 5 ? 2 : fusesCollected >= 3 ? 1 : 0;

        const stalkerDist = stalker.update({
          dt,
          elapsed: elapsedSeconds,
          playerPos,
          playerHidden: isHidden,
          playerCrouching: isCrouching,
          flashlightOn,
          playerSprinting: isSprinting,
          difficulty,
          enrageLevel,
          wallMeshes: facility.wallMeshes,
          onStateChange: (nextState) => {
            if (nextState === 'CHASE') {
              horrorAudio.playChaseSting();
              vibrate([45, 30, 65]);
              showBanner('IT SPOTTED YOU! RUN OR HIDE IN A LOCKER!', 2.6);
            }
          },
          onHitPlayer: () => {
            const dmg = difficulty === 'nightmare' ? 60 : 50;
            health = Math.max(0, health - dmg);
            damageFlash = 1.0;
            shakeIntensity = 1.0;
            horrorAudio.playDamageHit();
            vibrate([120, 40, 180]);
            if (health <= 0) {
              onGameStateChangeRef.current('GAME_OVER');
            } else {
              stamina = Math.min(100, stamina + 45);
              showBanner('INJURED! Find a Trauma Kit or hide!', 2.6);
            }
          },
          onFootstep: (dist) => {
            horrorAudio.playStalkerFootstep(dist);
          },
        });

        if (stalkerDist < 17) {
          const proximity = 1 - stalkerDist / 17;
          const interval = THREE.MathUtils.lerp(1.05, 0.36, proximity);
          heartbeatTimer -= dt;
          if (heartbeatTimer <= 0) {
            heartbeatTimer = interval;
            horrorAudio.playHeartbeat(proximity);
          }
        }

        hudEmitAcc += dt;
        if (hudEmitAcc >= 0.075) {
          hudEmitAcc = 0;
          const target = findBestInteractable();
          let promptText: string | null = null;
          let promptKind = target?.kind ?? null;
          if (isHidden) {
            promptText = 'Exit Locker';
            promptKind = 'locker';
          } else if (target) {
            if (target.kind === 'exit') {
              promptText =
                fusesCollected >= FUSES_REQUIRED
                  ? 'Activate Emergency Exit'
                  : `Exit Locked (${fusesCollected}/${FUSES_REQUIRED} Fuses)`;
            } else if (target.kind === 'locker') {
              promptText = 'Hide in Locker';
            } else if (target.kind === 'note') {
              promptText = `Read ${target.label}`;
            } else {
              promptText = `Take ${target.label}`;
            }
          }

          // Motion Pulse Bearings
          let nearestDist: number | null = null;
          let nearestAngleDeg: number | null = null;
          if (pulseTimer > 0) {
            if (fusesCollected < FUSES_REQUIRED) {
              for (const item of facility.fuseItems) {
                if (item.collected) continue;
                const d = playerPos.distanceTo(item.position);
                if (nearestDist === null || d < nearestDist) {
                  nearestDist = d;
                  nearestAngleDeg = relativeAngleDeg(playerPos, camYaw, item.position);
                }
              }
            } else {
              const exitItem = facility.interactables.find((i) => i.kind === 'exit');
              if (exitItem) {
                nearestDist = playerPos.distanceTo(exitItem.position);
                nearestAngleDeg = relativeAngleDeg(playerPos, camYaw, exitItem.position);
              }
            }
          }

          onHudUpdateRef.current({
            health,
            maxHealth,
            stamina,
            battery,
            flashlightOn,
            isCrouching,
            isSprinting,
            fusesCollected,
            fusesRequired: FUSES_REQUIRED,
            notesCollected,
            notesTotal: LORE_NOTES.length,
            isHidden,
            pointerLocked,
            stalkerState: stalker.state,
            stalkerDistance: stalkerDist,
            promptText,
            promptKind,
            statusBanner,
            elapsedSeconds,
            damageFlash,
            pulseCooldown,
            pulse: {
              active: pulseTimer > 0,
              nearestFuseAngleDeg: nearestAngleDeg,
              nearestFuseDist: nearestDist,
              wardenAngleDeg: relativeAngleDeg(playerPos, camYaw, stalker.position),
              wardenDist: stalkerDist,
            },
          });
        }
      } else if (gameStateRef.current === 'TITLE_MENU' && !contextLost) {
        const t = now * 0.00035;
        camera.position.set(
          facility.playerStart.x + Math.sin(t) * 0.35,
          STAND_EYE_HEIGHT,
          facility.playerStart.z
        );
        camera.rotation.set(-0.02, Math.sin(t * 0.7) * 0.14, 0);
        flashlightVm.group.visible = false;
        flashlight.intensity = 5.5 + Math.sin(now * 0.009) * 0.8;
        flashlight.position.copy(camera.position);
        camera.getWorldDirection(_lookDir);
        _targetWorld.copy(camera.position).addScaledVector(_lookDir, 10);
        flashlight.target.position.copy(_targetWorld);
        flashlight.target.updateMatrixWorld();
      }

      if (!contextLost) {
        renderer.render(scene, camera);
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);

      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('mouseup', onMouseUp);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      renderer.domElement.removeEventListener('mousedown', onMouseDown);
      renderer.domElement.removeEventListener('mousemove', onMouseMove);
      renderer.domElement.removeEventListener('contextmenu', onContextMenu);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      horrorAudio.stopAmbientDrone();
      flashlightVm.dispose();
      dustGeo.dispose();
      dustMat.dispose();
      envTex.dispose();
      stalker.dispose();
      facility.dispose();
      materials.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [controlsRef]);

  return <div ref={mountRef} className="w-full h-full relative z-0" />;
};
