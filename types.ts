// tslint:disable
/* eslint-disable */

/** 3D Vector. */
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** 3D Position as a tuple. */
export type Position3D = [number, number, number];

/** Represents an object in the 3D scene. */
export interface Entity3D {
  id: string | number;
  type?: string;
  position: Vec3 | Position3D;
  rotation?: Vec3 | Position3D;
  scale?: Vec3 | Position3D;
  velocity?: Vec3;
  active?: boolean;
  [key: string]: any;
}

/** Represents a particle in a particle system. */
export interface Particle {
  id: string | number;
  position: Vec3 | Position3D;
  velocity?: Vec3 | Position3D;
  life: number;
  maxLife: number;
  color?: string;
  size?: number;
  [key: string]: any;
}

/** Forging phase within each royal sword order. */
export type ForgeStage = 'SMELT' | 'ANVIL' | 'QUENCH' | 'GRIND' | 'ASSEMBLE';

export type AlloyId = 'iron' | 'steel' | 'gold' | 'silver' | 'obsidian';
export type BladeShapeId = 'dagger' | 'longsword' | 'scimitar' | 'rapier' | 'greatsword';
export type GuardId = 'straight' | 'cross' | 'curved' | 'winged';
export type GripId = 'leather' | 'oak' | 'crimson' | 'sapphire';
export type PommelId = 'orb' | 'crown' | 'gem';

export interface AlloyOption {
  id: AlloyId;
  name: string;
  color: string;
  metalness: number;
  roughness: number;
  runeColor?: string;
  swatch: string;
}

export interface PartOption<T extends string> {
  id: T;
  name: string;
  color?: string;
}

export interface SwordBuild {
  alloy: AlloyId;
  blade: BladeShapeId;
  guard: GuardId;
  grip: GripId;
  pommel: PommelId;
}

export interface RoyalOrder {
  level: number;
  title: string;
  client: string;
  alloy: AlloyId;
  blade: BladeShapeId;
  guard: GuardId;
  grip: GripId;
  pommel: PommelId;
  anvilStrikes: number;
  ringSpeed: number;
  timeBonusSec: number;
}

export interface ForgeTelemetry {
  stage: ForgeStage;
  heat: number; // 0..100
  integrity: number; // 0..100
  anvilDone: number;
  anvilTotal: number;
  anvilRingProgress: number; // 0..1 (sweet spot near 0.72..0.88)
  quenchCursor: number; // 0..1 oscillating needle
  quenchSweetMin: number;
  quenchSweetMax: number;
  grindProgress: number; // 0..100
  grindPressure: number; // 0..100
  qualityScore: number; // 0..100 accumulated craftsmanship
  lastFeedback: string;
  lastFeedbackTone: 'perfect' | 'good' | 'bad' | 'info';
  feedbackNonce: number;
  overheating: boolean;
  launchCountdown: number; // > 0 during pre-forge ready beat
  launchLabel: string;
  build: SwordBuild;
  lastOrderSummary?: {
    orderTitle: string;
    quality: number;
    fidelityMatches: number;
    timeBonus: number;
    earnedScore: number;
  };
}

export interface ForgeCommandRef {
  pumpHeld: boolean;
  grindHeld: boolean;
  strikeNonce: number;
  quenchNonce: number;
  advanceNonce: number;
  deliverNonce: number;
  build: SwordBuild;
}
