import {Canvas, useFrame, useThree} from '@react-three/fiber';
import {Bloom, EffectComposer} from '@react-three/postprocessing';
import {Physics} from '@react-three/rapier';
import type {MutableRefObject} from 'react';
import React, {
  Component,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import {ForgeWorkshop} from './components/ForgeWorkshop';
import {SwordMesh} from './components/SwordMesh';
import type {TouchState} from './components/TouchControls';
import {
  ALLOYS,
  getConfig,
  getOrderForLevel,
  HEAT_DANGER_MIN,
  HEAT_SWEET_MAX,
  HEAT_SWEET_MIN,
} from './constants';
import {type InputSnapshot, useInput} from './input';
import type {
  ForgeCommandRef,
  ForgeStage,
  ForgeTelemetry,
  SwordBuild,
} from './types';
import {gameAudio, type GameState} from './utils/helper';

// ============================================================================
// MODULE-SCOPE PRE-ALLOCATED SCRATCH VARIABLES (ZERO GC IN useFrame)
// ============================================================================

const INITIAL_CAMERA_CONFIG = {
  fov: getConfig('fov'),
  near: 0.1,
  far: 160,
  position: [
    getConfig('cameraX'),
    getConfig('cameraY'),
    getConfig('cameraZ'),
  ] as [number, number, number],
};

const _camPos = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _camCurrentLook = new THREE.Vector3(0, 1.3, -0.8);
const _camDir = new THREE.Vector3();
const _sunFocus = new THREE.Vector3(0, 0, -0.5);
const _dummyObj = new THREE.Object3D();
const _tmpColor = new THREE.Color();

const STATION_CAMERAS: Record<
  ForgeStage,
  {pos: [number, number, number]; look: [number, number, number]}
> = {
  SMELT: {pos: [-1.15, 2.75, 1.45], look: [-2.85, 1.35, -1.6]},
  ANVIL: {pos: [0.05, 2.7, 1.85], look: [0, 1.18, -0.8]},
  QUENCH: {pos: [1.65, 2.65, 1.05], look: [2.65, 1.12, -1.65]},
  GRIND: {pos: [1.55, 2.25, 2.85], look: [3.2, 1.15, 0.8]},
  ASSEMBLE: {pos: [0, 2.2, 3.85], look: [0, 1.42, 1.35]},
};

const MAX_SPARKS = 96;
const MAX_STEAM = 48;

interface SparkParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  scale: number;
  isGold: boolean;
}

interface SteamParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  scale: number;
}

// ============================================================================
// PROPS & LIGHTING RIG
// ============================================================================

export interface GameProps {
  gameState: GameState;
  setGameState: React.Dispatch<React.SetStateAction<GameState>>;
  gameStateRef: MutableRefObject<GameState>;
  externalInputRef?: MutableRefObject<InputSnapshot>;
  touchRef: MutableRefObject<TouchState>;
  commandRef: MutableRefObject<ForgeCommandRef>;
  assistOnRef: MutableRefObject<boolean>;
  isPaused: boolean;
  completedSwords: SwordBuild[];
  onTelemetry: (telemetry: ForgeTelemetry) => void;
  onOrderComplete: (
    earnedScore: number,
    summary: NonNullable<ForgeTelemetry['lastOrderSummary']>,
    finalBuild: SwordBuild,
  ) => void;
  onOrderFailed: (reason: string) => void;
}

interface SceneProps {
  gameState: GameState;
  setGameState: React.Dispatch<React.SetStateAction<GameState>>;
  gameStateRef: MutableRefObject<GameState>;
  inputRef: MutableRefObject<InputSnapshot>;
  touchRef: MutableRefObject<TouchState>;
  commandRef: MutableRefObject<ForgeCommandRef>;
  assistOnRef: MutableRefObject<boolean>;
  isPaused: boolean;
  completedSwords: SwordBuild[];
  onTelemetry: (telemetry: ForgeTelemetry) => void;
  onOrderComplete: GameProps['onOrderComplete'];
  onOrderFailed: GameProps['onOrderFailed'];
}

function SunLight() {
  const lightRef = useRef<THREE.DirectionalLight>(null);

  useEffect(() => {
    if (lightRef.current) {
      lightRef.current.target.position.copy(_sunFocus);
      lightRef.current.target.updateMatrixWorld();
    }
  }, []);

  return (
    <directionalLight
      ref={lightRef}
      position={[10, 16, 11]}
      intensity={getConfig('sunIntensity')}
      color={getConfig('sunColor')}
      castShadow
      shadow-mapSize={[1024, 1024]}
      shadow-camera-near={1}
      shadow-camera-far={55}
      shadow-camera-left={-14}
      shadow-camera-right={14}
      shadow-camera-top={14}
      shadow-camera-bottom={-14}
      shadow-bias={-0.0005}
      shadow-normalBias={0.02}
    />
  );
}

// ============================================================================
// 3D BLACKSMITH HAMMER VISUAL
// ============================================================================

const ForgingHammer = React.memo(function ForgingHammer({
  hammerGroupRef,
}: {
  hammerGroupRef: React.RefObject<THREE.Group | null>;
}) {
  return (
    <group ref={hammerGroupRef} visible={false}>
      {/* Oak Handle */}
      <mesh position={[0, 0.32, 0.25]} rotation={[0.4, 0, 0]} castShadow>
        <cylinderGeometry args={[0.032, 0.04, 0.72, 10]} />
        <meshStandardMaterial color="#6e4426" roughness={0.82} />
      </mesh>
      {/* Forged Iron Head */}
      <mesh position={[0, 0.04, 0]} castShadow>
        <boxGeometry args={[0.16, 0.16, 0.34]} />
        <meshStandardMaterial color="#3c424a" metalness={0.88} roughness={0.3} />
      </mesh>
      {/* Peen Wedge End */}
      <mesh position={[0, 0.04, -0.19]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.04, 0.08, 0.09, 4]} />
        <meshStandardMaterial color="#555e69" metalness={0.9} roughness={0.25} />
      </mesh>
    </group>
  );
});

// ============================================================================
// INNER 3D SCENE & FORGING SIMULATION LOOP
// ============================================================================

function ForgeScene({
  gameState,
  setGameState,
  gameStateRef,
  inputRef,
  touchRef,
  commandRef,
  assistOnRef,
  isPaused,
  completedSwords,
  onTelemetry,
  onOrderComplete,
  onOrderFailed,
}: SceneProps) {
  const {camera, size} = useThree();
  const order = useMemo(
    () => getOrderForLevel(gameState.level),
    [gameState.level],
  );

  // Refs for imperative 3D meshes
  const swordGroupRef = useRef<THREE.Group>(null);
  const hammerGroupRef = useRef<THREE.Group>(null);
  const anvilRingRef = useRef<THREE.Mesh>(null);
  const anvilRingMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const anvilTargetDotRef = useRef<THREE.Mesh>(null);
  const pedestalAuraRef = useRef<THREE.Mesh>(null);
  const sparksMeshRef = useRef<THREE.InstancedMesh>(null);
  const steamMeshRef = useRef<THREE.InstancedMesh>(null);

  // Workshop animation refs
  const furnaceHeatRef = useRef<number>(28);
  const bellowsCompressionRef = useRef<number>(0);
  const grindSpinSpeedRef = useRef<number>(1.8);

  // Discrete React visual state for SwordMesh props (only updates on stage/build/node change or throttled)
  const [visualStage, setVisualStage] = useState<ForgeStage>('SMELT');
  const [visualBuild, setVisualBuild] = useState<SwordBuild>(
    () => ({...commandRef.current.build}),
  );
  const [visualForgeProgress, setVisualForgeProgress] = useState(0);
  const [visualHeat, setVisualHeat] = useState(25);
  const [visualSharpness, setVisualSharpness] = useState(0);
  const [visualDamageFlash, setVisualDamageFlash] = useState(0);
  const [apprenticeCheer, setApprenticeCheer] = useState(false);

  // Pre-allocated particle pools
  const sparksPoolRef = useRef<SparkParticle[]>(
    Array.from({length: MAX_SPARKS}, () => ({
      active: false,
      x: 0,
      y: -10,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 0,
      maxLife: 0.6,
      scale: 0.035,
      isGold: false,
    })),
  );
  const steamPoolRef = useRef<SteamParticle[]>(
    Array.from({length: MAX_STEAM}, () => ({
      active: false,
      x: 0,
      y: -10,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 0,
      maxLife: 1.0,
      scale: 0.16,
    })),
  );

  // Mutable gameplay simulation state (updated at 60Hz inside useFrame)
  const simRef = useRef({
    stage: 'SMELT' as ForgeStage,
    heat: 22,
    integrity: getConfig('maxHealth'),
    timer: getConfig('timeLimit') + order.timeBonusSec,
    anvilDone: 0,
    anvilRingProgress: 0,
    anvilNodeX: 0,
    quenchCursor: 0.15,
    quenchDir: 1,
    quenchPlunged: false,
    quenchPlungeTimer: 0,
    grindProgress: 0,
    grindPressure: 0,
    grindSfxCooldown: 0,
    stageGuardTimer: 0,
    qualityHeat: 75,
    qualityAnvilSum: 0,
    qualityQuench: 80,
    hammerAnim: 0, // >0 while slamming
    damageFlash: 0,
    cameraShake: 0,
    stationPointerHeld: false,
    overheatSfxCooldown: 0,
    launchCountdown: 1.4,
    lastFeedback: 'Bombea el fuelle hasta la zona dorada',
    lastFeedbackTone: 'info' as ForgeTelemetry['lastFeedbackTone'],
    feedbackNonce: 0,
    cheerTimer: 0,
    telemetryAccum: 0,
    visualAccum: 0,
    timerDisplaySec: Math.ceil(getConfig('timeLimit') + order.timeBonusSec),
    finished: false,
    // Input edge-detection trackers
    prevConfirmKey: false,
    prevLeftKey: false,
    prevRightKey: false,
    prevStrikeNonce: commandRef.current.strikeNonce,
    prevQuenchNonce: commandRef.current.quenchNonce,
    prevAdvanceNonce: commandRef.current.advanceNonce,
    prevDeliverNonce: commandRef.current.deliverNonce,
    prevTouchStrike: 0,
    prevTouchQuench: 0,
    prevTouchAdvance: 0,
    prevTouchDeliver: 0,
  });

  // Reset simulation cleanly on mount/level change
  useEffect(() => {
    const startTimer = getConfig('timeLimit') + order.timeBonusSec;
    const startHealth = getConfig('maxHealth');
    const s = simRef.current;
    s.stage = 'SMELT';
    s.heat = 24;
    s.integrity = startHealth;
    s.timer = startTimer;
    s.anvilDone = 0;
    s.anvilRingProgress = 0;
    s.anvilNodeX = -0.35;
    s.quenchCursor = 0.2;
    s.quenchDir = 1;
    s.quenchPlunged = false;
    s.quenchPlungeTimer = 0;
    s.grindProgress = 0;
    s.grindPressure = 0;
    s.stageGuardTimer = 0;
    s.qualityHeat = 75;
    s.qualityAnvilSum = 0;
    s.qualityQuench = 80;
    s.hammerAnim = 0;
    s.damageFlash = 0;
    s.cameraShake = 0;
    s.stationPointerHeld = false;
    s.launchCountdown = 1.4;
    s.lastFeedback = 'Elige aleación y bombea el fuelle';
    s.lastFeedbackTone = 'info';
    s.feedbackNonce += 1;
    s.finished = false;
    s.timerDisplaySec = Math.ceil(startTimer);
    s.prevStrikeNonce = commandRef.current.strikeNonce;
    s.prevQuenchNonce = commandRef.current.quenchNonce;
    s.prevAdvanceNonce = commandRef.current.advanceNonce;
    s.prevDeliverNonce = commandRef.current.deliverNonce;

    setVisualStage('SMELT');
    setVisualBuild({...commandRef.current.build});
    setVisualForgeProgress(0);
    setVisualHeat(24);
    setVisualSharpness(0);
    setVisualDamageFlash(0);
    setGameState((prev) => ({
      ...prev,
      timer: Math.ceil(startTimer),
    }));
  }, [order, commandRef, setGameState]);

  const spawnSparks = useCallback(
    (
      x: number,
      y: number,
      z: number,
      count: number,
      speed = 3.6,
      isGold = false,
      dirBiasX = 0,
      dirBiasZ = 0,
    ) => {
      const pool = sparksPoolRef.current;
      let spawned = 0;
      for (let i = 0; i < pool.length && spawned < count; i++) {
        const p = pool[i];
        if (!p.active) {
          p.active = true;
          p.x = x + (Math.random() - 0.5) * 0.14;
          p.y = y + (Math.random() - 0.5) * 0.08;
          p.z = z + (Math.random() - 0.5) * 0.14;
          const angle = Math.random() * Math.PI * 2;
          const spd = speed * (0.45 + Math.random() * 0.85);
          p.vx = Math.cos(angle) * spd * 0.7 + dirBiasX;
          p.vy = 1.4 + Math.random() * speed * 0.95;
          p.vz = Math.sin(angle) * spd * 0.7 + dirBiasZ;
          p.maxLife = 0.35 + Math.random() * 0.45;
          p.life = p.maxLife;
          p.scale = 0.025 + Math.random() * 0.028;
          p.isGold = isGold;
          spawned++;
        }
      }
    },
    [],
  );

  const spawnSteam = useCallback((x: number, y: number, z: number, count: number) => {
    const pool = steamPoolRef.current;
    let spawned = 0;
    for (let i = 0; i < pool.length && spawned < count; i++) {
      const p = pool[i];
      if (!p.active) {
        p.active = true;
        p.x = x + (Math.random() - 0.5) * 0.4;
        p.y = y + Math.random() * 0.18;
        p.z = z + (Math.random() - 0.5) * 0.4;
        p.vx = (Math.random() - 0.5) * 0.45;
        p.vy = 1.1 + Math.random() * 1.3;
        p.vz = (Math.random() - 0.5) * 0.45;
        p.maxLife = 0.85 + Math.random() * 0.65;
        p.life = p.maxLife;
        p.scale = 0.14 + Math.random() * 0.18;
        spawned++;
      }
    }
  }, []);

  const pushFeedback = useCallback(
    (msg: string, tone: ForgeTelemetry['lastFeedbackTone']) => {
      const s = simRef.current;
      s.lastFeedback = msg;
      s.lastFeedbackTone = tone;
      s.feedbackNonce += 1;
    },
    [],
  );

  const triggerAnvilStrike = useCallback(() => {
    const s = simRef.current;
    if (s.stage !== 'ANVIL' || s.finished || s.launchCountdown > 0) return;

    s.hammerAnim = 1.0;
    const assist = assistOnRef.current;
    const usingTouch = touchRef.current.usingTouch;
    const windowScale =
      getConfig('anvilWindowScale') * (assist ? 1.28 : 1.0);
    const touchBonus = usingTouch ? getConfig('touchWindowBonus') : 0;

    const targetCenter = 0.77;
    const perfectHalf = 0.085 * windowScale + touchBonus;
    const goodHalf = 0.18 * windowScale + touchBonus * 1.4;
    const diff = Math.abs(s.anvilRingProgress - targetCenter);

    if (diff <= perfectHalf) {
      gameAudio.playSwordClash();
      s.anvilDone += 1;
      s.qualityAnvilSum += 100;
      s.anvilRingProgress = 0;
      s.cameraShake = getConfig('enableCameraShake') ? 0.14 : 0;
      s.cheerTimer = 0.9;
      setApprenticeCheer(true);
      spawnSparks(s.anvilNodeX, 1.24, -0.8, 30, 4.2, true);
      pushFeedback('¡GOLPE PERFECTO!', 'perfect');
    } else if (diff <= goodHalf) {
      gameAudio.playSwordClash();
      s.anvilDone += 1;
      s.qualityAnvilSum += 76;
      s.anvilRingProgress = 0;
      s.cameraShake = getConfig('enableCameraShake') ? 0.08 : 0;
      spawnSparks(s.anvilNodeX, 1.24, -0.8, 16, 3.2, false);
      pushFeedback('¡BUEN MARTILLAZO!', 'good');
    } else {
      gameAudio.playMeleePunch();
      gameAudio.playErrorBuzz();
      const dmg = assist ? 8 : 14;
      s.integrity = Math.max(0, s.integrity - dmg);
      s.damageFlash = 1.0;
      s.anvilRingProgress = 0;
      s.cameraShake = getConfig('enableCameraShake') ? 0.11 : 0;
      spawnSparks(s.anvilNodeX, 1.22, -0.8, 8, 2.2, false);
      pushFeedback('¡GOLPE IMPRECISO! -Integridad', 'bad');
    }

    // Move next target node along the blade on anvil
    const ratio = s.anvilDone / Math.max(1, order.anvilStrikes);
    setVisualForgeProgress(ratio);
    s.anvilNodeX = THREE.MathUtils.lerp(-0.42, 0.44, ratio);

    if (s.integrity <= 0) {
      s.finished = true;
      onOrderFailed('La hoja se quebró en el yunque.');
      return;
    }

    if (s.anvilDone >= order.anvilStrikes) {
      gameAudio.playConfirmSelect();
      s.stage = 'QUENCH';
      s.quenchCursor = 0.15;
      s.quenchDir = 1;
      s.quenchPlunged = false;
      setVisualStage('QUENCH');
      setVisualForgeProgress(1);
      pushFeedback('¡Hoja forjada! Sumérgela en el barril', 'good');
    }
  }, [assistOnRef, onOrderFailed, order.anvilStrikes, pushFeedback, spawnSparks, touchRef]);

  const triggerAdvanceFromSmelt = useCallback(() => {
    const s = simRef.current;
    if (s.stage !== 'SMELT' || s.finished || s.launchCountdown > 0) return;

    if (s.heat < 42) {
      gameAudio.playErrorBuzz();
      pushFeedback('¡Calienta más el lingote antes de forjar!', 'bad');
      return;
    }

    const assist = assistOnRef.current;
    const usingTouch = touchRef.current.usingTouch;
    const pad = (assist ? 6 : 0) + (usingTouch ? 3 : 0);
    const inSweet =
      s.heat >= HEAT_SWEET_MIN - pad && s.heat <= HEAT_SWEET_MAX + pad;

    if (inSweet) {
      s.qualityHeat = 100;
      pushFeedback('¡CALOR DORADO! Al yunque', 'perfect');
    } else {
      s.qualityHeat = 76;
      pushFeedback('Lingote listo. ¡Al yunque!', 'good');
    }

    gameAudio.playConfirmSelect();
    s.stage = 'ANVIL';
    s.anvilDone = 0;
    s.anvilRingProgress = 0;
    s.anvilNodeX = -0.42;
    s.stationPointerHeld = false;
    setVisualStage('ANVIL');
    setVisualForgeProgress(0.15);
  }, [assistOnRef, pushFeedback, touchRef]);

  const triggerQuenchPlunge = useCallback(() => {
    const s = simRef.current;
    if (s.stage !== 'QUENCH' || s.quenchPlunged || s.finished || s.launchCountdown > 0) {
      return;
    }

    const assist = assistOnRef.current;
    const usingTouch = touchRef.current.usingTouch;
    const pad = (assist ? 0.08 : 0) + (usingTouch ? 0.035 : 0);
    const sweetMin = 0.36 - pad;
    const sweetMax = 0.64 + pad;
    const inSweet = s.quenchCursor >= sweetMin && s.quenchCursor <= sweetMax;

    s.quenchPlunged = true;
    s.quenchPlungeTimer = 0.72;
    gameAudio.playPotionGulp();
    spawnSteam(2.65, 0.96, -1.65, 34);

    if (inSweet) {
      s.qualityQuench = 100;
      s.cheerTimer = 0.9;
      setApprenticeCheer(true);
      pushFeedback('¡TEMPLADO PERFECTO!', 'perfect');
    } else {
      s.qualityQuench = 72;
      const dmg = assist ? 4 : 7;
      s.integrity = Math.max(1, s.integrity - dmg);
      pushFeedback('Templado aceptable. Afilando...', 'good');
    }
  }, [assistOnRef, pushFeedback, spawnSteam, touchRef]);

  const triggerDeliverSword = useCallback(() => {
    const s = simRef.current;
    if (s.stage !== 'ASSEMBLE' || s.finished) return;
    s.finished = true;

    const b = commandRef.current.build;
    let matches = 0;
    if (b.alloy === order.alloy) matches++;
    if (b.blade === order.blade) matches++;
    if (b.guard === order.guard) matches++;
    if (b.grip === order.grip) matches++;
    if (b.pommel === order.pommel) matches++;

    const anvilAvg =
      s.qualityAnvilSum / Math.max(1, order.anvilStrikes);
    const craftAvg =
      s.qualityHeat * 0.22 +
      anvilAvg * 0.42 +
      s.qualityQuench * 0.16 +
      (s.integrity / Math.max(1, getConfig('maxHealth'))) * 20;
    const quality = Math.round(Math.min(100, Math.max(25, craftAvg)));
    const fidelityMult = 0.65 + matches * 0.14; // up to 1.35x for 5/5 blueprint match
    const timeBonus = Math.round(Math.max(0, s.timer) * 6);
    const earnedScore = Math.round(quality * 8 * fidelityMult + timeBonus);

    spawnSparks(0, 1.45, 1.35, 50, 4.5, true);
    setApprenticeCheer(true);

    onOrderComplete(
      earnedScore,
      {
        orderTitle: order.title,
        quality,
        fidelityMatches: matches,
        timeBonus,
        earnedScore,
      },
      {...b},
    );
  }, [commandRef, onOrderComplete, order, spawnSparks]);

  // Direct 3D station click/touch handlers
  const handleStationPointerDown = useCallback(
    (station: 'furnace' | 'anvil' | 'barrel' | 'grindstone') => {
      if (isPaused || gameStateRef.current.status !== 'PLAYING') return;
      const s = simRef.current;
      if (s.launchCountdown > 0.5) return;
      if (s.launchCountdown > 0) s.launchCountdown = 0;

      if (station === 'furnace' && s.stage === 'SMELT') {
        s.stationPointerHeld = true;
        gameAudio.playMeleePunch();
      } else if (station === 'anvil' && s.stage === 'ANVIL') {
        triggerAnvilStrike();
      } else if (station === 'barrel' && s.stage === 'QUENCH') {
        triggerQuenchPlunge();
      } else if (station === 'grindstone' && s.stage === 'GRIND') {
        s.stationPointerHeld = true;
      }
    },
    [gameStateRef, isPaused, triggerAnvilStrike, triggerQuenchPlunge],
  );

  const handleStationPointerUp = useCallback(() => {
    simRef.current.stationPointerHeld = false;
  }, []);

  // ============================================================================
  // MAIN 60HZ SIMULATION, CAMERA & PARTICLE UPDATE LOOP
  // ============================================================================

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.1);
    const elapsed = state.clock.getElapsedTime();
    const s = simRef.current;
    const status = gameStateRef.current.status;

    // Responsive Portrait FOV & Pullback Compensation (aspect < 1)
    const aspect = size.width / Math.max(1, size.height);
    const baseFov = getConfig('fov');
    if (camera instanceof THREE.PerspectiveCamera) {
      const targetFov =
        aspect < 1
          ? Math.min(78, baseFov / Math.pow(Math.max(aspect, 0.45), 0.42))
          : baseFov;
      if (Math.abs(camera.fov - targetFov) > 0.15) {
        camera.fov = targetFov;
        camera.updateProjectionMatrix();
      }
    }

    // Smooth station camera interpolation (runs even on START screen for lively background)
    const activeCamSpec =
      status === 'START'
        ? {
            pos: [
              Math.sin(elapsed * 0.25) * 2.2,
              3.2,
              4.6 + Math.cos(elapsed * 0.2) * 0.4,
            ] as [number, number, number],
            look: [0, 1.35, -0.8] as [number, number, number],
          }
        : STATION_CAMERAS[s.stage];

    const pullback =
      aspect < 1
        ? Math.min(1.55, 1 / Math.sqrt(Math.max(aspect, 0.45)))
        : 1.0;

    _camTarget.set(
      activeCamSpec.look[0],
      activeCamSpec.look[1],
      activeCamSpec.look[2],
    );
    _camPos.set(
      activeCamSpec.pos[0],
      activeCamSpec.pos[1],
      activeCamSpec.pos[2],
    );
    if (pullback > 1.01) {
      _camDir.subVectors(_camPos, _camTarget).multiplyScalar(pullback);
      _camPos.copy(_camTarget).add(_camDir);
    }
    if (s.cameraShake > 0.002 && !isPaused) {
      _camPos.x += (Math.random() - 0.5) * s.cameraShake;
      _camPos.y += (Math.random() - 0.5) * s.cameraShake;
      s.cameraShake = Math.max(0, s.cameraShake - dt * 0.9);
    }

    camera.position.lerp(_camPos, Math.min(1, dt * 4.5));
    _camCurrentLook.lerp(_camTarget, Math.min(1, dt * 5.2));
    camera.lookAt(_camCurrentLook);

    if (isPaused || status !== 'PLAYING' || s.finished) {
      return;
    }

    // Sync any sword build customizations made in App.tsx UI
    const cmd = commandRef.current;
    if (
      cmd.build.alloy !== visualBuild.alloy ||
      cmd.build.blade !== visualBuild.blade ||
      cmd.build.guard !== visualBuild.guard ||
      cmd.build.grip !== visualBuild.grip ||
      cmd.build.pommel !== visualBuild.pommel
    ) {
      setVisualBuild({...cmd.build});
    }

    // Read unified keyboard + touch + command inputs
    const actions = inputRef.current.actions;
    const t = touchRef.current;
    const confirmKey = actions.confirm;
    const confirmEdge = confirmKey && !s.prevConfirmKey;
    s.prevConfirmKey = confirmKey;

    const leftEdge = actions.left && !s.prevLeftKey;
    const rightEdge = actions.right && !s.prevRightKey;
    s.prevLeftKey = actions.left;
    s.prevRightKey = actions.right;

    if (s.stageGuardTimer > 0) {
      s.stageGuardTimer = Math.max(0, s.stageGuardTimer - dt);
    }

    // Launch countdown beat (freezes timer & heat loss until GO; breaks early after 0.5s on input)
    if (s.launchCountdown > 0) {
      s.launchCountdown = Math.max(0, s.launchCountdown - dt);
      const anyAct =
        confirmEdge ||
        cmd.pumpHeld ||
        Boolean(t.held.pump) ||
        s.stationPointerHeld;
      if (anyAct && s.launchCountdown < 0.9) {
        s.launchCountdown = 0;
      }
    } else {
      // Active Order Countdown Timer
      const assistTimerMult = assistOnRef.current ? 0.84 : 1.0;
      s.timer = Math.max(0, s.timer - dt * assistTimerMult);
      const dispSec = Math.ceil(s.timer);
      if (dispSec !== s.timerDisplaySec) {
        s.timerDisplaySec = dispSec;
        setGameState((prev) =>
          prev.timer === dispSec ? prev : {...prev, timer: dispSec},
        );
      }
      if (s.timer <= 0) {
        s.finished = true;
        onOrderFailed('¡Se acabó el tiempo del encargo!');
        return;
      }
    }

    // Apprentice cheer decay
    if (s.cheerTimer > 0) {
      s.cheerTimer -= dt;
      if (s.cheerTimer <= 0) setApprenticeCheer(false);
    }

    // Damage flash decay
    if (s.damageFlash > 0) {
      s.damageFlash = Math.max(0, s.damageFlash - dt * 2.4);
    }

    // Check discrete UI/touch command triggers
    const strikeTriggered =
      cmd.strikeNonce !== s.prevStrikeNonce ||
      (t.taps.strike ?? 0) !== s.prevTouchStrike;
    s.prevStrikeNonce = cmd.strikeNonce;
    s.prevTouchStrike = t.taps.strike ?? 0;

    const quenchTriggered =
      cmd.quenchNonce !== s.prevQuenchNonce ||
      (t.taps.quench ?? 0) !== s.prevTouchQuench;
    s.prevQuenchNonce = cmd.quenchNonce;
    s.prevTouchQuench = t.taps.quench ?? 0;

    const advanceTriggered =
      cmd.advanceNonce !== s.prevAdvanceNonce ||
      (t.taps.advance ?? 0) !== s.prevTouchAdvance;
    s.prevAdvanceNonce = cmd.advanceNonce;
    s.prevTouchAdvance = t.taps.advance ?? 0;

    const deliverTriggered =
      cmd.deliverNonce !== s.prevDeliverNonce ||
      (t.taps.deliver ?? 0) !== s.prevTouchDeliver;
    s.prevDeliverNonce = cmd.deliverNonce;
    s.prevTouchDeliver = t.taps.deliver ?? 0;

    // Keyboard A/D quick alloy cycling during SMELT
    if (s.stage === 'SMELT' && (leftEdge || rightEdge)) {
      const idx = ALLOYS.findIndex((a) => a.id === cmd.build.alloy);
      const nextIdx =
        (idx + (rightEdge ? 1 : -1) + ALLOYS.length) % ALLOYS.length;
      cmd.build = {...cmd.build, alloy: ALLOYS[nextIdx].id};
      setVisualBuild({...cmd.build});
      gameAudio.playCrispClick();
    }

    // ========================================================================
    // STAGE-SPECIFIC GAMEPLAY LOGIC & 3D SWORD PLACEMENT
    // ========================================================================

    if (s.stage === 'SMELT') {
      const pumping =
        s.launchCountdown <= 0 &&
        (actions.confirm ||
          actions.up ||
          cmd.pumpHeld ||
          Boolean(t.held.pump) ||
          s.stationPointerHeld);

      bellowsCompressionRef.current = THREE.MathUtils.lerp(
        bellowsCompressionRef.current,
        pumping ? 1 : 0,
        Math.min(1, dt * 10),
      );

      if (s.launchCountdown <= 0) {
        if (pumping) {
          s.heat = Math.min(100, s.heat + getConfig('heatRiseRate') * dt);
          if (Math.random() < dt * 18) {
            spawnSparks(-3.1, 1.32, -1.6, 1, 2.4, true);
          }
        } else {
          s.heat = Math.max(18, s.heat - getConfig('heatCoolRate') * dt);
        }

        if (s.heat >= HEAT_DANGER_MIN) {
          const dmgRate =
            getConfig('overheatDamage') * (assistOnRef.current ? 0.65 : 1.0);
          s.integrity = Math.max(0, s.integrity - dmgRate * dt);
          s.damageFlash = 0.7;
          s.overheatSfxCooldown -= dt;
          if (s.overheatSfxCooldown <= 0) {
            gameAudio.playErrorBuzz();
            s.overheatSfxCooldown = 0.65;
            pushFeedback('¡SOBRECALENTAMIENTO! Suelta el fuelle', 'bad');
          }
          if (s.integrity <= 0) {
            s.finished = true;
            onOrderFailed('¡El lingote se fundió por sobrecalentamiento!');
            return;
          }
        }
      }

      furnaceHeatRef.current = s.heat;

      if (advanceTriggered || (actions.down && s.launchCountdown <= 0)) {
        triggerAdvanceFromSmelt();
      }

      // Position ingot glowing inside hearth coals
      if (swordGroupRef.current) {
        swordGroupRef.current.position.set(-3.1, 1.32, -1.58);
        swordGroupRef.current.rotation.set(0.15, 0.42 + Math.PI / 2, 0);
        swordGroupRef.current.scale.setScalar(0.95);
      }
      if (hammerGroupRef.current) hammerGroupRef.current.visible = false;
      if (anvilRingRef.current) anvilRingRef.current.visible = false;
      if (anvilTargetDotRef.current) anvilTargetDotRef.current.visible = false;
      if (pedestalAuraRef.current) pedestalAuraRef.current.visible = false;
    } else if (s.stage === 'ANVIL') {
      const speed = order.ringSpeed * (assistOnRef.current ? 0.84 : 1.0);
      if (s.launchCountdown <= 0) {
        s.anvilRingProgress += dt * speed;
        if (s.anvilRingProgress >= 1.0) {
          s.anvilRingProgress = 0;
        }
      }

      if (confirmEdge || strikeTriggered) {
        triggerAnvilStrike();
      }

      // Position blade flat across the top of the iron anvil
      if (swordGroupRef.current) {
        swordGroupRef.current.position.set(-0.55, 1.18, -0.8);
        swordGroupRef.current.rotation.set(0, -Math.PI / 2, 0);
        swordGroupRef.current.scale.setScalar(0.92);
      }

      // Animate 3D Blacksmith Hammer above active forging node
      if (hammerGroupRef.current) {
        hammerGroupRef.current.visible = true;
        if (s.hammerAnim > 0) {
          s.hammerAnim = Math.max(0, s.hammerAnim - dt * 5.5);
        }
        const strikeDrop = Math.sin(s.hammerAnim * Math.PI);
        const idleBob = Math.sin(elapsed * 4.2) * 0.04;
        hammerGroupRef.current.position.set(
          s.anvilNodeX,
          1.78 - strikeDrop * 0.56 + idleBob,
          -0.68,
        );
        hammerGroupRef.current.rotation.set(
          -0.35 + strikeDrop * 0.82,
          0,
          0,
        );
      }

      // Update 3D rhythmic forging ring & hot spot
      const assist = assistOnRef.current;
      const usingTouch = touchRef.current.usingTouch;
      const windowScale = getConfig('anvilWindowScale') * (assist ? 1.28 : 1.0);
      const touchBonus = usingTouch ? getConfig('touchWindowBonus') : 0;
      const diff = Math.abs(s.anvilRingProgress - 0.77);
      const inPerfect = diff <= 0.085 * windowScale + touchBonus;
      const inGood = diff <= 0.18 * windowScale + touchBonus * 1.4;

      if (anvilRingRef.current && anvilRingMatRef.current) {
        anvilRingRef.current.visible = true;
        anvilRingRef.current.position.set(s.anvilNodeX, 1.24, -0.8);
        const ringScale = THREE.MathUtils.lerp(1.45, 0.24, s.anvilRingProgress);
        anvilRingRef.current.scale.setScalar(ringScale);
        if (inPerfect) {
          _tmpColor.set('#34d399');
        } else if (inGood) {
          _tmpColor.set('#facc15');
        } else if (s.anvilRingProgress > 0.9) {
          _tmpColor.set('#ef4444');
        } else {
          _tmpColor.set('#fb923c');
        }
        anvilRingMatRef.current.color.copy(_tmpColor);
        anvilRingMatRef.current.emissive.copy(_tmpColor);
        anvilRingMatRef.current.emissiveIntensity = inPerfect ? 2.6 : 1.5;
      }
      if (anvilTargetDotRef.current) {
        anvilTargetDotRef.current.visible = true;
        anvilTargetDotRef.current.position.set(s.anvilNodeX, 1.23, -0.8);
      }
      if (pedestalAuraRef.current) pedestalAuraRef.current.visible = false;
    } else if (s.stage === 'QUENCH') {
      if (hammerGroupRef.current) hammerGroupRef.current.visible = false;
      if (anvilRingRef.current) anvilRingRef.current.visible = false;
      if (anvilTargetDotRef.current) anvilTargetDotRef.current.visible = false;
      if (pedestalAuraRef.current) pedestalAuraRef.current.visible = false;

      if (!s.quenchPlunged) {
        const speed = assistOnRef.current ? 0.95 : 1.28;
        s.quenchCursor += s.quenchDir * dt * speed;
        if (s.quenchCursor >= 1) {
          s.quenchCursor = 1;
          s.quenchDir = -1;
        } else if (s.quenchCursor <= 0) {
          s.quenchCursor = 0;
          s.quenchDir = 1;
        }

        if (confirmEdge || quenchTriggered) {
          triggerQuenchPlunge();
        }

        if (swordGroupRef.current) {
          swordGroupRef.current.position.set(
            2.65,
            2.1 + Math.sin(elapsed * 3.5) * 0.06,
            -1.65,
          );
          swordGroupRef.current.rotation.set(-Math.PI / 2, 0, 0);
          swordGroupRef.current.scale.setScalar(0.88);
        }
      } else {
        s.quenchPlungeTimer -= dt;
        s.heat = Math.max(0, s.heat - dt * 130);
        if (Math.random() < dt * 24) {
          spawnSteam(2.65, 0.96, -1.65, 2);
        }
        if (swordGroupRef.current) {
          swordGroupRef.current.position.lerp(
            _camDir.set(2.65, 1.18, -1.65),
            Math.min(1, dt * 12),
          );
          swordGroupRef.current.rotation.set(-Math.PI / 2, 0, 0);
        }
        if (s.quenchPlungeTimer <= 0) {
          s.stage = 'GRIND';
          s.heat = 0;
          s.grindProgress = 0;
          s.grindPressure = 0;
          s.stationPointerHeld = false;
          setVisualStage('GRIND');
          setVisualHeat(0);
          pushFeedback('¡Afila la hoja contra la piedra!', 'info');
        }
      }
    } else if (s.stage === 'GRIND') {
      if (hammerGroupRef.current) hammerGroupRef.current.visible = false;
      if (anvilRingRef.current) anvilRingRef.current.visible = false;
      if (anvilTargetDotRef.current) anvilTargetDotRef.current.visible = false;
      if (pedestalAuraRef.current) pedestalAuraRef.current.visible = false;

      const grinding =
        actions.confirm ||
        actions.up ||
        cmd.grindHeld ||
        Boolean(t.held.grind) ||
        s.stationPointerHeld;

      grindSpinSpeedRef.current = THREE.MathUtils.lerp(
        grindSpinSpeedRef.current,
        grinding ? 11.5 : 2.2,
        Math.min(1, dt * 6),
      );

      if (grinding) {
        s.grindProgress = Math.min(
          100,
          s.grindProgress + getConfig('grindSpeed') * dt,
        );
        const pressureRate = assistOnRef.current ? 26 : 38;
        s.grindPressure = Math.min(100, s.grindPressure + pressureRate * dt);

        if (Math.random() < dt * 36) {
          spawnSparks(3.0, 1.48, 0.8, 2, 3.4, true, -1.8, 0.8);
        }
        s.grindSfxCooldown -= dt;
        if (s.grindSfxCooldown <= 0) {
          gameAudio.playCrispClick();
          s.grindSfxCooldown = 0.14;
        }

        if (s.grindPressure >= 94) {
          const dmg = assistOnRef.current ? 5 : 9;
          s.integrity = Math.max(0, s.integrity - dmg * dt);
          s.damageFlash = 0.55;
          if (s.integrity <= 0) {
            s.finished = true;
            onOrderFailed('¡La hoja se desgastó por exceso de presión!');
            return;
          }
        }
      } else {
        s.grindPressure = Math.max(0, s.grindPressure - 58 * dt);
      }

      // Position sword tangent to the spinning grindstone wheel
      if (swordGroupRef.current) {
        const pressOffset = grinding ? -0.08 : 0.12;
        swordGroupRef.current.position.set(
          3.02 + pressOffset,
          1.56 + (grinding ? Math.sin(elapsed * 45) * 0.01 : 0),
          0.95,
        );
        swordGroupRef.current.rotation.set(0.22, 0.72, 0.18);
        swordGroupRef.current.scale.setScalar(0.85);
      }

      if (s.grindProgress >= 100) {
        gameAudio.playConfirmSelect();
        s.stage = 'ASSEMBLE';
        s.stageGuardTimer = 0.55;
        s.stationPointerHeld = false;
        setVisualStage('ASSEMBLE');
        setVisualSharpness(100);
        pushFeedback('¡Ensambla las piezas según el plano real!', 'perfect');
      }
    } else if (s.stage === 'ASSEMBLE') {
      if (hammerGroupRef.current) hammerGroupRef.current.visible = false;
      if (anvilRingRef.current) anvilRingRef.current.visible = false;
      if (anvilTargetDotRef.current) anvilTargetDotRef.current.visible = false;

      if (s.stageGuardTimer <= 0 && (deliverTriggered || confirmEdge)) {
        triggerDeliverSword();
      }

      // Floating rotating showcase above royal velvet pedestal
      if (swordGroupRef.current) {
        swordGroupRef.current.position.set(
          0,
          1.46 + Math.sin(elapsed * 2.2) * 0.06,
          1.35,
        );
        swordGroupRef.current.rotation.set(-0.35, elapsed * 0.9, 0.18);
        swordGroupRef.current.scale.setScalar(1.0);
      }
      if (pedestalAuraRef.current) {
        pedestalAuraRef.current.visible = true;
        pedestalAuraRef.current.rotation.z = elapsed * 0.8;
      }
    }

    // ========================================================================
    // UPDATE INSTANCED 3D SPARK & STEAM PARTICLES (GRAVITY -Y)
    // ========================================================================
    if (sparksMeshRef.current) {
      const pool = sparksPoolRef.current;
      const g = getConfig('gravity');
      for (let i = 0; i < MAX_SPARKS; i++) {
        const p = pool[i];
        if (p.active) {
          p.life -= dt;
          if (p.life <= 0 || p.y < 0.02) {
            p.active = false;
            _dummyObj.position.set(0, -10, 0);
            _dummyObj.scale.setScalar(0.0001);
          } else {
            p.vy += g * 0.85 * dt;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.z += p.vz * dt;
            const sNorm = Math.max(0.001, (p.life / p.maxLife) * p.scale);
            _dummyObj.position.set(p.x, p.y, p.z);
            _dummyObj.scale.set(sNorm, sNorm * 2.2, sNorm);
            _dummyObj.rotation.set(p.vy, p.vx, 0);
          }
        } else {
          _dummyObj.position.set(0, -10, 0);
          _dummyObj.scale.setScalar(0.0001);
        }
        _dummyObj.updateMatrix();
        sparksMeshRef.current.setMatrixAt(i, _dummyObj.matrix);
      }
      sparksMeshRef.current.instanceMatrix.needsUpdate = true;
    }

    if (steamMeshRef.current) {
      const pool = steamPoolRef.current;
      for (let i = 0; i < MAX_STEAM; i++) {
        const p = pool[i];
        if (p.active) {
          p.life -= dt;
          if (p.life <= 0) {
            p.active = false;
            _dummyObj.position.set(0, -10, 0);
            _dummyObj.scale.setScalar(0.0001);
          } else {
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.z += p.vz * dt;
            const age = 1 - p.life / p.maxLife;
            const rad = p.scale * (0.6 + age * 1.4) * (1 - age * 0.75);
            _dummyObj.position.set(p.x, p.y, p.z);
            _dummyObj.scale.setScalar(Math.max(0.001, rad));
          }
        } else {
          _dummyObj.position.set(0, -10, 0);
          _dummyObj.scale.setScalar(0.0001);
        }
        _dummyObj.updateMatrix();
        steamMeshRef.current.setMatrixAt(i, _dummyObj.matrix);
      }
      steamMeshRef.current.instanceMatrix.needsUpdate = true;
    }

    // Throttled SwordMesh material visual updates (~12 Hz)
    s.visualAccum += dt;
    if (s.visualAccum >= 0.085) {
      s.visualAccum = 0;
      const roundedHeat = Math.round(s.heat);
      if (Math.abs(roundedHeat - visualHeat) >= 2) setVisualHeat(roundedHeat);
      const roundedSharp = Math.round(s.grindProgress);
      if (Math.abs(roundedSharp - visualSharpness) >= 3) {
        setVisualSharpness(roundedSharp);
      }
      const roundedFlash = Math.round(s.damageFlash * 10) / 10;
      if (roundedFlash !== visualDamageFlash) setVisualDamageFlash(roundedFlash);
    }

    // Throttled HUD telemetry snapshot (~16 Hz)
    s.telemetryAccum += dt;
    if (s.telemetryAccum >= 0.062) {
      s.telemetryAccum = 0;
      const pad =
        (assistOnRef.current ? 0.08 : 0) +
        (touchRef.current.usingTouch ? 0.035 : 0);
      const launchLabel =
        s.launchCountdown > 0.7
          ? '¡LISTO!'
          : s.launchCountdown > 0
            ? '¡FORJA!'
            : '';

      onTelemetry({
        stage: s.stage,
        heat: s.heat,
        integrity: s.integrity,
        anvilDone: s.anvilDone,
        anvilTotal: order.anvilStrikes,
        anvilRingProgress: s.anvilRingProgress,
        quenchCursor: s.quenchCursor,
        quenchSweetMin: 0.36 - pad,
        quenchSweetMax: 0.64 + pad,
        grindProgress: s.grindProgress,
        grindPressure: s.grindPressure,
        qualityScore: Math.round(
          (s.qualityHeat +
            (s.anvilDone > 0 ? s.qualityAnvilSum / s.anvilDone : 80)) /
            2,
        ),
        lastFeedback: s.lastFeedback,
        lastFeedbackTone: s.lastFeedbackTone,
        feedbackNonce: s.feedbackNonce,
        overheating: s.heat >= HEAT_DANGER_MIN || s.grindPressure >= 92,
        launchCountdown: s.launchCountdown,
        launchLabel,
        build: {...cmd.build},
      });
    }
  });

  const bgColor = getConfig('backgroundColor');

  return (
    <group>
      <color attach="background" args={[bgColor]} />
      <fog attach="fog" args={[bgColor, 18, 52]} />

      {/* Medieval Golden-Sunset Workshop & Exterior Hills */}
      <ForgeWorkshop
        furnaceHeatRef={furnaceHeatRef}
        bellowsCompressionRef={bellowsCompressionRef}
        grindSpinSpeedRef={grindSpinSpeedRef}
        apprenticeCheer={apprenticeCheer}
        completedSwords={completedSwords}
        onStationPointerDown={handleStationPointerDown}
        onStationPointerUp={handleStationPointerUp}
        paused={isPaused}
      />

      {/* Active Procedural Sword Being Forged */}
      <group ref={swordGroupRef} position={[-3.1, 1.32, -1.58]}>
        <SwordMesh
          build={visualBuild}
          forgeProgress={
            visualStage === 'SMELT'
              ? 0.05
              : visualStage === 'ANVIL'
                ? Math.max(0.15, visualForgeProgress)
                : 1
          }
          heat={visualStage === 'GRIND' || visualStage === 'ASSEMBLE' ? 0 : visualHeat}
          sharpness={visualStage === 'ASSEMBLE' ? 100 : visualSharpness}
          assembled={visualStage === 'ASSEMBLE'}
          damageFlash={visualDamageFlash}
        />
      </group>

      {/* 3D Animated Blacksmith Hammer */}
      <ForgingHammer hammerGroupRef={hammerGroupRef} />

      {/* 3D Rhythmic Forging Ring & Hot Spot on the Anvil */}
      <mesh
        ref={anvilRingRef}
        position={[0, 1.24, -0.8]}
        rotation={[-Math.PI / 2, 0, 0]}
        visible={false}
        onPointerDown={(e) => {
          e.stopPropagation();
          handleStationPointerDown('anvil');
        }}>
        <torusGeometry args={[0.38, 0.032, 10, 32]} />
        <meshStandardMaterial
          ref={anvilRingMatRef}
          color="#fb923c"
          emissive="#fb923c"
          emissiveIntensity={1.6}
          roughness={0.2}
        />
      </mesh>
      <mesh
        ref={anvilTargetDotRef}
        position={[0, 1.23, -0.8]}
        rotation={[-Math.PI / 2, 0, 0]}
        visible={false}>
        <ringGeometry args={[0.14, 0.19, 24]} />
        <meshStandardMaterial
          color="#fef08a"
          emissive="#facc15"
          emissiveIntensity={2.0}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Golden Pedestal Showcase Ring */}
      <mesh
        ref={pedestalAuraRef}
        position={[0, 0.9, 1.35]}
        rotation={[-Math.PI / 2, 0, 0]}
        visible={false}>
        <ringGeometry args={[0.52, 0.64, 32]} />
        <meshStandardMaterial
          color="#f5b841"
          emissive="#f59e0b"
          emissiveIntensity={1.8}
          transparent
          opacity={0.85}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Instanced 3D Sparks Pool */}
      <instancedMesh
        ref={sparksMeshRef}
        args={[undefined, undefined, MAX_SPARKS]}
        frustumCulled={false}>
        <octahedronGeometry args={[1, 0]} />
        <meshStandardMaterial
          color="#fff3b0"
          emissive="#ff952b"
          emissiveIntensity={3.0}
          roughness={0.1}
        />
      </instancedMesh>

      {/* Instanced 3D Quench Steam Pool */}
      <instancedMesh
        ref={steamMeshRef}
        args={[undefined, undefined, MAX_STEAM]}
        frustumCulled={false}>
        <dodecahedronGeometry args={[1, 0]} />
        <meshStandardMaterial
          color="#e2f1f8"
          transparent
          opacity={0.55}
          roughness={0.95}
          depthWrite={false}
        />
      </instancedMesh>
    </group>
  );
}

// ============================================================================
// WEBGL PROBE & ERROR BOUNDARY (PRESERVED FROM TEMPLATE)
// ============================================================================

function canCreateWebGLContext(): boolean {
  if (typeof document === 'undefined') return true;
  try {
    const probeCanvas = document.createElement('canvas');
    probeCanvas.width = 1;
    probeCanvas.height = 1;
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    probeCanvas.width = 0;
    probeCanvas.height = 0;
    return true;
  } catch {
    return false;
  }
}

function WebGlUnavailableFallback() {
  return (
    <div
      role="alert"
      className="w-full h-full flex items-center justify-center bg-[#1c120d] text-amber-100 p-6 text-center text-sm">
      Los gráficos 3D no están disponibles en este dispositivo o navegador.
    </div>
  );
}

const WEBGL_CONTEXT_ERROR_RE = /webgl2? context/i;

interface CanvasErrorBoundaryProps {
  readonly children: React.ReactNode;
}
interface CanvasErrorBoundaryState {
  readonly error: Error | null;
}

class CanvasErrorBoundary extends Component {
  declare readonly props: CanvasErrorBoundaryProps;
  state: CanvasErrorBoundaryState = {error: null};

  static getDerivedStateFromError(error: Error): CanvasErrorBoundaryState {
    return {error};
  }

  componentDidCatch(error: Error): void {
    if (WEBGL_CONTEXT_ERROR_RE.test(error?.message ?? '')) {
      console.error(error);
    }
  }

  render(): React.ReactNode {
    const {error} = this.state;
    if (error) {
      if (!WEBGL_CONTEXT_ERROR_RE.test(error.message ?? '')) {
        throw error;
      }
      return <WebGlUnavailableFallback />;
    }
    return this.props.children;
  }
}

// ============================================================================
// ROOT GAME COMPONENT
// ============================================================================

export function Game({
  gameState,
  setGameState,
  gameStateRef,
  externalInputRef,
  touchRef,
  commandRef,
  assistOnRef,
  isPaused,
  completedSwords,
  onTelemetry,
  onOrderComplete,
  onOrderFailed,
}: GameProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  // Preserve template useInput binding so desktop keyboard always stays active
  const inputRef = useInput(containerRef, {enabled: true, externalInputRef});
  const [webGlAvailable, setWebGlAvailable] = useState(canCreateWebGLContext);

  const createGlRenderer = useCallback(
    (defaultProps: Record<string, unknown>) => {
      try {
        const context =
          !defaultProps.context &&
          defaultProps.canvas instanceof HTMLCanvasElement
            ? (defaultProps.canvas.getContext('webgl2', {
                alpha: false,
                antialias: false,
                powerPreference: 'high-performance',
                preserveDrawingBuffer: false,
              }) ?? undefined)
            : undefined;
        const renderer = new THREE.WebGLRenderer({
          ...defaultProps,
          ...(context ? {context} : {}),
          alpha: false,
          antialias: false,
          powerPreference: 'high-performance',
          preserveDrawingBuffer: false,
        });
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.05;
        return renderer;
      } catch (err) {
        console.error(err);
        setWebGlAvailable(false);
        return new Promise<never>(() => {});
      }
    },
    [],
  );

  return (
    <div ref={containerRef} className="w-full h-full canvas-wrapper">
      {webGlAvailable ? (
        <CanvasErrorBoundary>
          <Canvas
            shadows
            dpr={[1, 1.25]}
            camera={INITIAL_CAMERA_CONFIG}
            gl={createGlRenderer}
            style={{width: '100%', height: '100%'}}>
            <Suspense fallback={null}>
              {/* Inlined 3-Point Physically-Based Lighting Rig */}
              <ambientLight
                color={getConfig('ambientColor')}
                intensity={getConfig('ambientIntensity')}
              />
              <SunLight />
              <hemisphereLight
                color={getConfig('hemiSkyColor')}
                groundColor={getConfig('hemiGroundColor')}
                intensity={getConfig('hemiIntensity')}
              />

              <Physics
                gravity={[0, getConfig('gravity'), 0]}
                timeStep={1 / 60}
                interpolate={false}
                paused={isPaused}>
                <ForgeScene
                  gameState={gameState}
                  setGameState={setGameState}
                  gameStateRef={gameStateRef}
                  inputRef={inputRef}
                  touchRef={touchRef}
                  commandRef={commandRef}
                  assistOnRef={assistOnRef}
                  isPaused={isPaused}
                  completedSwords={completedSwords}
                  onTelemetry={onTelemetry}
                  onOrderComplete={onOrderComplete}
                  onOrderFailed={onOrderFailed}
                />
              </Physics>

              <EffectComposer multisampling={4}>
                <Bloom
                  luminanceThreshold={1.15}
                  luminanceSmoothing={0.85}
                  intensity={0.45}
                  mipmapBlur
                />
              </EffectComposer>
            </Suspense>
          </Canvas>
        </CanvasErrorBoundary>
      ) : (
        <WebGlUnavailableFallback />
      )}
    </div>
  );
}
