import * as THREE from 'three';

export type GameState = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'GAME_OVER' | 'VICTORY';

export type Difficulty = 'standard' | 'nightmare';

export type StalkerState = 'PATROL' | 'INVESTIGATE' | 'CHASE' | 'SEARCH';

export type InteractableKind = 'fuse' | 'battery' | 'medkit' | 'locker' | 'note' | 'exit';

export interface LoreNoteData {
  id: string;
  title: string;
  body: string;
}

export interface InteractableItem {
  id: string;
  kind: InteractableKind;
  mesh: THREE.Group;
  position: THREE.Vector3;
  collected: boolean;
  label: string;
  frontDir?: THREE.Vector3;
  light?: THREE.PointLight;
  noteData?: LoreNoteData;
}

export interface FlickerLight {
  light: THREE.PointLight;
  fixtureMat: THREE.MeshStandardMaterial;
  baseIntensity: number;
  phase: number;
  speed: number;
}

export interface PulseIndicator {
  active: boolean;
  nearestFuseAngleDeg: number | null;
  nearestFuseDist: number | null;
  wardenAngleDeg: number;
  wardenDist: number;
}

export interface HudState {
  health: number;
  maxHealth: number;
  stamina: number;
  battery: number;
  flashlightOn: boolean;
  isCrouching: boolean;
  isSprinting: boolean;
  fusesCollected: number;
  fusesRequired: number;
  notesCollected: number;
  notesTotal: number;
  isHidden: boolean;
  pointerLocked: boolean;
  stalkerState: StalkerState;
  stalkerDistance: number;
  promptText: string | null;
  promptKind: InteractableKind | null;
  statusBanner: string | null;
  elapsedSeconds: number;
  damageFlash: number;
  pulseCooldown: number;
  pulse: PulseIndicator;
}

export interface CareerStats {
  escapes: number;
  bestStandardTime: number | null;
  bestNightmareTime: number | null;
  discoveredNotes: string[];
}
