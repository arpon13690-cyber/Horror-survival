import * as THREE from 'three';
import type { ProceduralMaterialSet } from './textures';
import type { FlickerLight, InteractableItem, LoreNoteData } from './types';

export const CELL_SIZE = 4.0;
export const WALL_HEIGHT = 3.6;

/**
 * 15x15 Blackwood Ward Sub-Basement Blueprint
 * # = Concrete Wall
 * . = Open Corridor
 * P = Player Start (South Lobby)
 * X = Emergency Exit Blast Door (South Wall)
 * E = Stalker Spawn (North-East Corridor)
 * F = Candidate Fuse Cell Pedestal (7 spots -> 5 activated per run!)
 * B = Flashlight Battery Pack
 * M = Medical Trauma Kit
 * L = Hiding Locker
 * W = Flickering Ceiling Fluorescent Light
 * G = Abandoned Hospital Gurney
 * N = Collectible Case File Note
 */
export const FACILITY_BLUEPRINT: readonly string[] = [
  '###############',
  '#F..#..F..#..F#',
  '#.#.#.#.#.#.#.#',
  '#W..N.W...WE.N#',
  '###.#.###.#.###',
  '#B..#..M..#..L#',
  '#.#.###.#.###.#',
  '#F#..F..#..F#.#',
  '#.#.###.#.###.#',
  '#L..#..W..#..B#',
  '###.#.###.#.###',
  '#G..W..L..W..G#',
  '#.#.###.#.###.#',
  '#B.N#..P.N#F.M#',
  '#######X#######',
];

export const GRID_ROWS = FACILITY_BLUEPRINT.length;
export const GRID_COLS = FACILITY_BLUEPRINT[0].length;

export const LORE_NOTES: LoreNoteData[] = [
  {
    id: 'note-1',
    title: 'Maintenance Memo #09-A',
    body: 'Sub-level breaker relays failed again at 02:14. Someone pulled five high-voltage fuse cells across the wards. Do NOT run near Sector North — noise draws Patient Zero.',
  },
  {
    id: 'note-2',
    title: 'Orderly Shift Log',
    body: 'He stops outside the steel storage lockers if you cut your flashlight first. Hold your breath and wait for the footsteps to fade down the corridor.',
  },
  {
    id: 'note-3',
    title: 'Dr. Vance — Incident 402',
    body: 'Every time we restore a breaker fuse, the emergency siren agitates him. Crouch through the side halls when the lights start flickering.',
  },
  {
    id: 'note-4',
    title: 'Scratched Escape Note',
    body: 'All five fuses power the South Elevator Blast Door. Keep your motion scanner ready when the darkness closes in.',
  },
];

export interface BuiltFacility {
  group: THREE.Group;
  wallBoxes: THREE.Box3[];
  wallMeshes: THREE.Mesh[];
  interactables: InteractableItem[];
  fuseItems: InteractableItem[];
  flickerLights: FlickerLight[];
  patrolPoints: THREE.Vector3[];
  playerStart: THREE.Vector3;
  stalkerStart: THREE.Vector3;
  exitLight: THREE.PointLight;
  exitIndicatorMat: THREE.MeshStandardMaterial;
  randomizeFuseSelection: (requiredCount: number) => void;
  dispose: () => void;
}

export function gridToWorld(col: number, row: number, y = 0): THREE.Vector3 {
  const offsetX = (GRID_COLS * CELL_SIZE) / 2;
  const offsetZ = (GRID_ROWS * CELL_SIZE) / 2;
  return new THREE.Vector3(
    col * CELL_SIZE + CELL_SIZE / 2 - offsetX,
    y,
    row * CELL_SIZE + CELL_SIZE / 2 - offsetZ
  );
}

export function worldToGrid(pos: THREE.Vector3): { col: number; row: number } {
  const offsetX = (GRID_COLS * CELL_SIZE) / 2;
  const offsetZ = (GRID_ROWS * CELL_SIZE) / 2;
  return {
    col: Math.floor((pos.x + offsetX) / CELL_SIZE),
    row: Math.floor((pos.z + offsetZ) / CELL_SIZE),
  };
}

export function isWallCell(col: number, row: number): boolean {
  if (row < 0 || row >= GRID_ROWS || col < 0 || col >= GRID_COLS) return true;
  const ch = FACILITY_BLUEPRINT[row][col];
  return ch === '#' || ch === 'X';
}

export function isWalkableCell(col: number, row: number): boolean {
  return !isWallCell(col, row);
}

export function buildFacility(
  materials: ProceduralMaterialSet,
  isSoftwareGl: boolean
): BuiltFacility {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const localMaterials: THREE.Material[] = [];

  const wallBoxes: THREE.Box3[] = [];
  const wallMeshes: THREE.Mesh[] = [];
  const interactables: InteractableItem[] = [];
  const fuseItems: InteractableItem[] = [];
  const flickerLights: FlickerLight[] = [];
  const patrolPoints: THREE.Vector3[] = [];

  let playerStart = gridToWorld(7, 13, 0);
  let stalkerStart = gridToWorld(11, 3, 0);

  const totalW = GRID_COLS * CELL_SIZE;
  const totalD = GRID_ROWS * CELL_SIZE;

  const floorGeo = new THREE.PlaneGeometry(totalW, totalD);
  const floorUv = floorGeo.attributes.uv;
  for (let i = 0; i < floorUv.count; i++) {
    floorUv.setXY(i, floorUv.getX(i) * GRID_COLS, floorUv.getY(i) * GRID_ROWS);
  }
  geometries.push(floorGeo);

  const floorMesh = new THREE.Mesh(floorGeo, materials.floor);
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.receiveShadow = !isSoftwareGl;
  group.add(floorMesh);

  const ceilGeo = new THREE.PlaneGeometry(totalW, totalD);
  const ceilUv = ceilGeo.attributes.uv;
  for (let i = 0; i < ceilUv.count; i++) {
    ceilUv.setXY(i, ceilUv.getX(i) * GRID_COLS, ceilUv.getY(i) * GRID_ROWS);
  }
  geometries.push(ceilGeo);

  const ceilMesh = new THREE.Mesh(ceilGeo, materials.ceiling);
  ceilMesh.rotation.x = Math.PI / 2;
  ceilMesh.position.y = WALL_HEIGHT;
  group.add(ceilMesh);

  const wallGeo = new THREE.BoxGeometry(CELL_SIZE, WALL_HEIGHT, CELL_SIZE);
  const baseboardGeo = new THREE.BoxGeometry(CELL_SIZE + 0.04, 0.16, CELL_SIZE + 0.04);
  const pipeGeo = new THREE.CylinderGeometry(0.055, 0.055, CELL_SIZE, 8);
  const decalGeo = new THREE.PlaneGeometry(2.2, 1.5);
  geometries.push(wallGeo, baseboardGeo, pipeGeo, decalGeo);

  const exitLight = new THREE.PointLight(0xdc2626, 2.2, 11, 1.8);
  const exitIndicatorMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    emissive: 0xdc2626,
    emissiveIntensity: 2.2,
    roughness: 0.25,
  });
  localMaterials.push(exitIndicatorMat);

  let itemCounter = 0;
  let noteIndex = 0;

  for (let r = 0; r < GRID_ROWS; r++) {
    for (let c = 0; c < GRID_COLS; c++) {
      const ch = FACILITY_BLUEPRINT[r][c];
      const cellCenter = gridToWorld(c, r, 0);

      if (ch === '#') {
        const wallMesh = new THREE.Mesh(wallGeo, materials.wall);
        wallMesh.position.set(cellCenter.x, WALL_HEIGHT / 2, cellCenter.z);
        wallMesh.castShadow = !isSoftwareGl;
        wallMesh.receiveShadow = !isSoftwareGl;
        group.add(wallMesh);
        wallMeshes.push(wallMesh);

        const base = new THREE.Mesh(baseboardGeo, materials.pillar);
        base.position.set(cellCenter.x, 0.08, cellCenter.z);
        group.add(base);

        // Environmental horror decals on select iconic walls
        if (r === 12 && c === 6) {
          const decal = new THREE.Mesh(decalGeo, materials.warningDecalHide);
          decal.position.set(cellCenter.x, 1.75, cellCenter.z + CELL_SIZE / 2 + 0.02);
          group.add(decal);
        } else if (r === 4 && c === 7) {
          const decal = new THREE.Mesh(decalGeo, materials.warningDecalRun);
          decal.position.set(cellCenter.x, 1.75, cellCenter.z + CELL_SIZE / 2 + 0.02);
          group.add(decal);
        }

        const box = new THREE.Box3().setFromCenterAndSize(
          new THREE.Vector3(cellCenter.x, WALL_HEIGHT / 2, cellCenter.z),
          new THREE.Vector3(CELL_SIZE, WALL_HEIGHT, CELL_SIZE)
        );
        wallBoxes.push(box);
        continue;
      }

      if (ch === 'X') {
        const doorGeo = new THREE.BoxGeometry(CELL_SIZE, WALL_HEIGHT, 0.7);
        geometries.push(doorGeo);
        const doorMesh = new THREE.Mesh(doorGeo, materials.exitDoor);
        doorMesh.position.set(cellCenter.x, WALL_HEIGHT / 2, cellCenter.z - 1.2);
        doorMesh.receiveShadow = !isSoftwareGl;
        group.add(doorMesh);
        wallMeshes.push(doorMesh);

        const box = new THREE.Box3().setFromCenterAndSize(
          new THREE.Vector3(cellCenter.x, WALL_HEIGHT / 2, cellCenter.z),
          new THREE.Vector3(CELL_SIZE, WALL_HEIGHT, CELL_SIZE)
        );
        wallBoxes.push(box);

        const beaconGroup = new THREE.Group();
        const housingGeo = new THREE.BoxGeometry(0.9, 0.28, 0.2);
        const bulbGeo = new THREE.BoxGeometry(0.66, 0.14, 0.22);
        geometries.push(housingGeo, bulbGeo);
        const housing = new THREE.Mesh(housingGeo, materials.rustedMetal);
        const bulb = new THREE.Mesh(bulbGeo, exitIndicatorMat);
        beaconGroup.add(housing, bulb);
        beaconGroup.position.set(cellCenter.x, 3.05, cellCenter.z - 1.62);
        group.add(beaconGroup);

        exitLight.position.set(cellCenter.x, 2.75, cellCenter.z - 2.1);
        group.add(exitLight);

        const switchGroup = createExitSwitchProp(
          materials,
          exitIndicatorMat,
          geometries,
          localMaterials
        );
        switchGroup.position.set(cellCenter.x + 1.15, 0, cellCenter.z - 1.72);
        group.add(switchGroup);

        interactables.push({
          id: 'exit-switch',
          kind: 'exit',
          mesh: switchGroup,
          position: new THREE.Vector3(cellCenter.x, 1.2, cellCenter.z - 1.7),
          collected: false,
          label: 'Emergency Exit Power Switch',
        });
        continue;
      }

      if ((r + c) % 3 === 0) {
        const pipe = new THREE.Mesh(pipeGeo, materials.rustedMetal);
        pipe.position.set(cellCenter.x + 1.4, WALL_HEIGHT - 0.12, cellCenter.z);
        pipe.rotation.x = Math.PI / 2;
        group.add(pipe);
      }

      if (ch === '.' || ch === 'W' || ch === 'L' || ch === 'E' || ch === 'N') {
        if ((r % 2 === 1 && c % 2 === 1) || ch === 'W') {
          patrolPoints.push(new THREE.Vector3(cellCenter.x, 0, cellCenter.z));
        }
      }

      if (ch === 'P') {
        playerStart = new THREE.Vector3(cellCenter.x, 0, cellCenter.z);
      } else if (ch === 'E') {
        stalkerStart = new THREE.Vector3(cellCenter.x, 0, cellCenter.z);
      } else if (ch === 'W') {
        const flicker = createCeilingFixture(
          cellCenter,
          materials,
          geometries,
          localMaterials,
          group
        );
        flickerLights.push(flicker);
      } else if (ch === 'F') {
        const fuseProp = createFuseCellProp(materials, geometries, localMaterials);
        fuseProp.position.set(cellCenter.x, 0, cellCenter.z);
        group.add(fuseProp);
        const light = fuseProp.userData.pointLight as THREE.PointLight | undefined;
        const item: InteractableItem = {
          id: `fuse-${++itemCounter}`,
          kind: 'fuse',
          mesh: fuseProp,
          position: new THREE.Vector3(cellCenter.x, 0.8, cellCenter.z),
          collected: false,
          label: 'High-Voltage Fuse Cell',
          light,
        };
        interactables.push(item);
        fuseItems.push(item);
      } else if (ch === 'B') {
        const batProp = createBatteryProp(materials, geometries, localMaterials);
        batProp.position.set(cellCenter.x, 0, cellCenter.z);
        group.add(batProp);
        interactables.push({
          id: `battery-${++itemCounter}`,
          kind: 'battery',
          mesh: batProp,
          position: new THREE.Vector3(cellCenter.x, 0.55, cellCenter.z),
          collected: false,
          label: 'Lithium Battery Pack',
        });
      } else if (ch === 'M') {
        const medProp = createMedkitProp(geometries, localMaterials);
        medProp.position.set(cellCenter.x, 0, cellCenter.z);
        group.add(medProp);
        interactables.push({
          id: `medkit-${++itemCounter}`,
          kind: 'medkit',
          mesh: medProp,
          position: new THREE.Vector3(cellCenter.x, 0.5, cellCenter.z),
          collected: false,
          label: 'Emergency Trauma Kit',
        });
      } else if (ch === 'N') {
        const noteData = LORE_NOTES[noteIndex % LORE_NOTES.length];
        noteIndex++;
        const noteProp = createNoteProp(materials, geometries, localMaterials);
        noteProp.position.set(cellCenter.x, 0, cellCenter.z);
        group.add(noteProp);
        interactables.push({
          id: noteData.id,
          kind: 'note',
          mesh: noteProp,
          position: new THREE.Vector3(cellCenter.x, 0.5, cellCenter.z),
          collected: false,
          label: noteData.title,
          noteData,
        });
      } else if (ch === 'G') {
        const gurney = createHospitalGurneyProp(materials, geometries, localMaterials);
        const rot = c < 7 ? 0.28 : -0.32;
        gurney.position.set(cellCenter.x + (c < 7 ? -0.45 : 0.45), 0, cellCenter.z);
        gurney.rotation.y = rot;
        group.add(gurney);

        const gBox = new THREE.Box3().setFromCenterAndSize(
          new THREE.Vector3(gurney.position.x, 0.55, gurney.position.z),
          new THREE.Vector3(1.1, 1.1, 1.9)
        );
        wallBoxes.push(gBox);
      } else if (ch === 'L') {
        const { lockerGroup, frontDir } = createLockerProp(
          r,
          c,
          materials,
          geometries,
          localMaterials
        );
        const offset = frontDir.clone().multiplyScalar(-1.32);
        lockerGroup.position.set(cellCenter.x + offset.x, 0, cellCenter.z + offset.z);
        group.add(lockerGroup);

        const lockerBox = new THREE.Box3().setFromCenterAndSize(
          new THREE.Vector3(lockerGroup.position.x, 1.05, lockerGroup.position.z),
          new THREE.Vector3(0.95, 2.1, 0.95)
        );
        wallBoxes.push(lockerBox);

        interactables.push({
          id: `locker-${++itemCounter}`,
          kind: 'locker',
          mesh: lockerGroup,
          position: new THREE.Vector3(lockerGroup.position.x, 1.15, lockerGroup.position.z),
          collected: false,
          label: 'Metal Storage Locker (Hide)',
          frontDir,
        });
      }
    }
  }

  const randomizeFuseSelection = (requiredCount: number) => {
    const indices = fuseItems.map((_, idx) => idx);
    for (let i = indices.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [indices[i], indices[j]] = [indices[j], indices[i]];
    }
    const activeSet = new Set(indices.slice(0, requiredCount));
    fuseItems.forEach((item, idx) => {
      const active = activeSet.has(idx);
      item.collected = !active;
      item.mesh.visible = active;
      if (item.light) {
        item.light.intensity = active ? 1.55 : 0;
      }
    });
  };

  return {
    group,
    wallBoxes,
    wallMeshes,
    interactables,
    fuseItems,
    flickerLights,
    patrolPoints,
    playerStart,
    stalkerStart,
    exitLight,
    exitIndicatorMat,
    randomizeFuseSelection,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      localMaterials.forEach((m) => m.dispose());
    },
  };
}

function createCeilingFixture(
  cellCenter: THREE.Vector3,
  materials: ProceduralMaterialSet,
  geometries: THREE.BufferGeometry[],
  localMaterials: THREE.Material[],
  parent: THREE.Group
): FlickerLight {
  const fixtureGroup = new THREE.Group();
  const bodyGeo = new THREE.BoxGeometry(1.4, 0.1, 0.34);
  const tubeGeo = new THREE.BoxGeometry(1.26, 0.06, 0.18);
  geometries.push(bodyGeo, tubeGeo);

  const fixtureMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    emissive: 0x8ea4b8,
    emissiveIntensity: 1.5,
    roughness: 0.25,
  });
  localMaterials.push(fixtureMat);

  const body = new THREE.Mesh(bodyGeo, materials.rustedMetal);
  const tube = new THREE.Mesh(tubeGeo, fixtureMat);
  tube.position.y = -0.05;
  fixtureGroup.add(body, tube);
  fixtureGroup.position.set(cellCenter.x, WALL_HEIGHT - 0.06, cellCenter.z);
  parent.add(fixtureGroup);

  const baseIntensity = 2.6;
  const light = new THREE.PointLight(0xaec8d6, baseIntensity, 10.5, 1.85);
  light.position.set(cellCenter.x, WALL_HEIGHT - 0.35, cellCenter.z);
  parent.add(light);

  return {
    light,
    fixtureMat,
    baseIntensity,
    phase: Math.random() * 100,
    speed: 3 + Math.random() * 6,
  };
}

function createFuseCellProp(
  materials: ProceduralMaterialSet,
  geometries: THREE.BufferGeometry[],
  localMaterials: THREE.Material[]
): THREE.Group {
  const g = new THREE.Group();
  const crateGeo = new THREE.BoxGeometry(0.68, 0.56, 0.68);
  const coreGeo = new THREE.CylinderGeometry(0.09, 0.09, 0.38, 12);
  const capGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.06, 12);
  const ringGeo = new THREE.TorusGeometry(0.11, 0.02, 8, 16);
  geometries.push(crateGeo, coreGeo, capGeo, ringGeo);

  const glowMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xf59e0b,
    emissiveIntensity: 2.5,
    roughness: 0.2,
    metalness: 0.3,
  });
  const copperMat = new THREE.MeshStandardMaterial({
    color: 0xb45309,
    roughness: 0.3,
    metalness: 0.85,
  });
  localMaterials.push(glowMat, copperMat);

  const crate = new THREE.Mesh(crateGeo, materials.rustedMetal);
  crate.position.y = 0.28;
  g.add(crate);

  const fusePivot = new THREE.Group();
  fusePivot.position.y = 0.78;
  const core = new THREE.Mesh(coreGeo, glowMat);
  const topCap = new THREE.Mesh(capGeo, copperMat);
  topCap.position.y = 0.19;
  const botCap = new THREE.Mesh(capGeo, copperMat);
  botCap.position.y = -0.19;
  const ring = new THREE.Mesh(ringGeo, copperMat);
  ring.rotation.x = Math.PI / 2;

  fusePivot.add(core, topCap, botCap, ring);
  fusePivot.rotation.z = 0.18;
  g.add(fusePivot);
  g.userData.spinPart = fusePivot;

  const pointLight = new THREE.PointLight(0xf59e0b, 1.55, 5.4, 2);
  pointLight.position.y = 0.9;
  g.add(pointLight);
  g.userData.pointLight = pointLight;

  return g;
}

function createBatteryProp(
  materials: ProceduralMaterialSet,
  geometries: THREE.BufferGeometry[],
  localMaterials: THREE.Material[]
): THREE.Group {
  const g = new THREE.Group();
  const crateGeo = new THREE.BoxGeometry(0.55, 0.38, 0.48);
  const bodyGeo = new THREE.BoxGeometry(0.24, 0.22, 0.16);
  const termGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.05, 8);
  const stripGeo = new THREE.BoxGeometry(0.25, 0.04, 0.17);
  geometries.push(crateGeo, bodyGeo, termGeo, stripGeo);

  const batMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.4,
    metalness: 0.5,
  });
  const cyanMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 1.8,
    roughness: 0.2,
  });
  localMaterials.push(batMat, cyanMat);

  const crate = new THREE.Mesh(crateGeo, materials.pillar);
  crate.position.y = 0.19;
  g.add(crate);

  const batPivot = new THREE.Group();
  batPivot.position.y = 0.52;
  const body = new THREE.Mesh(bodyGeo, batMat);
  const strip = new THREE.Mesh(stripGeo, cyanMat);
  strip.position.y = 0.05;
  const t1 = new THREE.Mesh(termGeo, materials.lockerMetal);
  t1.position.set(-0.06, 0.13, 0);
  const t2 = new THREE.Mesh(termGeo, materials.lockerMetal);
  t2.position.set(0.06, 0.13, 0);
  batPivot.add(body, strip, t1, t2);
  g.add(batPivot);
  g.userData.spinPart = batPivot;

  return g;
}

function createMedkitProp(
  geometries: THREE.BufferGeometry[],
  localMaterials: THREE.Material[]
): THREE.Group {
  const g = new THREE.Group();
  const standGeo = new THREE.BoxGeometry(0.56, 0.42, 0.46);
  const caseGeo = new THREE.BoxGeometry(0.32, 0.12, 0.24);
  const crossVGeo = new THREE.BoxGeometry(0.05, 0.02, 0.14);
  const crossHGeo = new THREE.BoxGeometry(0.14, 0.02, 0.05);
  geometries.push(standGeo, caseGeo, crossVGeo, crossHGeo);

  const standMat = new THREE.MeshStandardMaterial({
    color: 0x2a2d30,
    roughness: 0.8,
  });
  const whiteMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.35,
  });
  const redMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0x991b1b,
    emissiveIntensity: 0.9,
    roughness: 0.3,
  });
  localMaterials.push(standMat, whiteMat, redMat);

  const stand = new THREE.Mesh(standGeo, standMat);
  stand.position.y = 0.21;
  g.add(stand);

  const kitPivot = new THREE.Group();
  kitPivot.position.y = 0.5;
  const box = new THREE.Mesh(caseGeo, whiteMat);
  const cv = new THREE.Mesh(crossVGeo, redMat);
  cv.position.y = 0.065;
  const ch = new THREE.Mesh(crossHGeo, redMat);
  ch.position.y = 0.065;
  kitPivot.add(box, cv, ch);
  g.add(kitPivot);
  g.userData.spinPart = kitPivot;

  return g;
}

function createNoteProp(
  materials: ProceduralMaterialSet,
  geometries: THREE.BufferGeometry[],
  localMaterials: THREE.Material[]
): THREE.Group {
  const g = new THREE.Group();
  const stoolGeo = new THREE.BoxGeometry(0.46, 0.44, 0.46);
  const paperGeo = new THREE.BoxGeometry(0.24, 0.018, 0.31);
  const clipGeo = new THREE.BoxGeometry(0.1, 0.026, 0.04);
  geometries.push(stoolGeo, paperGeo, clipGeo);

  const paperMat = new THREE.MeshStandardMaterial({
    color: 0xe6dec8,
    emissive: 0x3b3525,
    emissiveIntensity: 0.45,
    roughness: 0.75,
  });
  localMaterials.push(paperMat);

  const stool = new THREE.Mesh(stoolGeo, materials.pillar);
  stool.position.y = 0.22;
  const paper = new THREE.Mesh(paperGeo, paperMat);
  paper.position.y = 0.45;
  paper.rotation.y = 0.35;
  const clip = new THREE.Mesh(clipGeo, materials.rustedMetal);
  clip.position.set(0.03, 0.465, -0.11);
  clip.rotation.y = 0.35;

  g.add(stool, paper, clip);
  return g;
}

function createHospitalGurneyProp(
  materials: ProceduralMaterialSet,
  geometries: THREE.BufferGeometry[],
  localMaterials: THREE.Material[]
): THREE.Group {
  const g = new THREE.Group();
  const frameGeo = new THREE.BoxGeometry(0.84, 0.08, 1.78);
  const mattressGeo = new THREE.BoxGeometry(0.76, 0.14, 1.7);
  const legGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.62, 6);
  const wheelGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.04, 10);
  const railGeo = new THREE.CylinderGeometry(0.018, 0.018, 1.25, 6);
  geometries.push(frameGeo, mattressGeo, legGeo, wheelGeo, railGeo);

  const pillowMat = new THREE.MeshStandardMaterial({
    color: 0x9ca3af,
    roughness: 0.9,
  });
  localMaterials.push(pillowMat);

  const frame = new THREE.Mesh(frameGeo, materials.lockerMetal);
  frame.position.y = 0.62;
  const mattress = new THREE.Mesh(mattressGeo, materials.gurneySheet);
  mattress.position.y = 0.72;
  g.add(frame, mattress);

  const legOffsets: [number, number][] = [
    [-0.36, -0.78],
    [0.36, -0.78],
    [-0.36, 0.78],
    [0.36, 0.78],
  ];
  for (const [lx, lz] of legOffsets) {
    const leg = new THREE.Mesh(legGeo, materials.rustedMetal);
    leg.position.set(lx, 0.31, lz);
    const wheel = new THREE.Mesh(wheelGeo, materials.pillar);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(lx, 0.06, lz);
    g.add(leg, wheel);
  }

  const railL = new THREE.Mesh(railGeo, materials.lockerMetal);
  railL.rotation.x = Math.PI / 2;
  railL.position.set(-0.42, 0.82, 0);
  const railR = new THREE.Mesh(railGeo, materials.lockerMetal);
  railR.rotation.x = Math.PI / 2;
  railR.position.set(0.42, 0.82, 0);
  g.add(railL, railR);

  return g;
}

function createLockerProp(
  row: number,
  col: number,
  materials: ProceduralMaterialSet,
  geometries: THREE.BufferGeometry[],
  localMaterials: THREE.Material[]
): { lockerGroup: THREE.Group; frontDir: THREE.Vector3 } {
  const g = new THREE.Group();

  let frontDir = new THREE.Vector3(0, 0, 1);
  let rotY = 0;
  if (isWallCell(col, row - 1)) {
    frontDir = new THREE.Vector3(0, 0, 1);
    rotY = 0;
  } else if (isWallCell(col, row + 1)) {
    frontDir = new THREE.Vector3(0, 0, -1);
    rotY = Math.PI;
  } else if (isWallCell(col - 1, row)) {
    frontDir = new THREE.Vector3(1, 0, 0);
    rotY = Math.PI / 2;
  } else if (isWallCell(col + 1, row)) {
    frontDir = new THREE.Vector3(-1, 0, 0);
    rotY = -Math.PI / 2;
  }

  const bodyGeo = new THREE.BoxGeometry(0.92, 2.15, 0.72);
  const doorGeo = new THREE.BoxGeometry(0.82, 2.02, 0.06);
  const slatGeo = new THREE.BoxGeometry(0.54, 0.035, 0.08);
  const handleGeo = new THREE.BoxGeometry(0.05, 0.22, 0.09);
  geometries.push(bodyGeo, doorGeo, slatGeo, handleGeo);

  const darkSlatsMat = new THREE.MeshStandardMaterial({
    color: 0x0b0d0e,
    roughness: 0.9,
  });
  localMaterials.push(darkSlatsMat);

  const body = new THREE.Mesh(bodyGeo, materials.lockerMetal);
  body.position.y = 1.075;
  const door = new THREE.Mesh(doorGeo, materials.lockerMetal);
  door.position.set(0, 1.075, 0.35);

  const handle = new THREE.Mesh(handleGeo, materials.rustedMetal);
  handle.position.set(0.3, 1.05, 0.39);

  g.add(body, door, handle);

  for (let i = 0; i < 4; i++) {
    const slatTop = new THREE.Mesh(slatGeo, darkSlatsMat);
    slatTop.position.set(0, 1.82 - i * 0.075, 0.365);
    g.add(slatTop);
  }

  g.rotation.y = rotY;
  return { lockerGroup: g, frontDir };
}

function createExitSwitchProp(
  materials: ProceduralMaterialSet,
  indicatorMat: THREE.MeshStandardMaterial,
  geometries: THREE.BufferGeometry[],
  localMaterials: THREE.Material[]
): THREE.Group {
  const g = new THREE.Group();
  const boxGeo = new THREE.BoxGeometry(0.42, 0.62, 0.22);
  const leverGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.26, 8);
  const knobGeo = new THREE.SphereGeometry(0.05, 10, 10);
  const ledGeo = new THREE.SphereGeometry(0.055, 10, 10);
  geometries.push(boxGeo, leverGeo, knobGeo, ledGeo);

  const knobMat = new THREE.MeshStandardMaterial({
    color: 0xb91c1c,
    roughness: 0.4,
  });
  localMaterials.push(knobMat);

  const box = new THREE.Mesh(boxGeo, materials.rustedMetal);
  box.position.y = 1.35;
  const lever = new THREE.Mesh(leverGeo, materials.lockerMetal);
  lever.position.set(0.12, 1.38, 0.14);
  lever.rotation.x = 0.5;
  const knob = new THREE.Mesh(knobGeo, knobMat);
  knob.position.set(0.12, 1.48, 0.2);
  const led = new THREE.Mesh(ledGeo, indicatorMat);
  led.position.set(-0.08, 1.5, 0.12);

  g.add(box, lever, knob, led);
  return g;
}
