import {useFrame} from '@react-three/fiber';
import {CuboidCollider, RigidBody} from '@react-three/rapier';
import React, {useMemo, useRef} from 'react';
import * as THREE from 'three';
import {getConfig} from '../constants';
import type {SwordBuild} from '../types';
import {createSeededRandom} from '../utils';
import {HumanoidCharacter} from './HumanoidCharacter';
import {SwordMesh} from './SwordMesh';

/** Procedural canvas texture helper (zero external image files). */
function createProceduralTexture(
  generator: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  size = 512,
  repeat = 1,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    generator(ctx, size, size);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeat, repeat);
  return texture;
}

/** Atmospheric golden-sunset haze wall dissolving distant horizon seams. */
function HazeWall({
  radius = 46,
  height = 18,
  color = '#c97e46',
}: {
  radius?: number;
  height?: number;
  color?: string;
}) {
  const texture = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 16;
    c.height = 256;
    const ctx = c.getContext('2d');
    if (ctx) {
      const gr = ctx.createLinearGradient(0, 256, 0, 0);
      const col = new THREE.Color(color);
      const r = Math.round(col.r * 255);
      const g = Math.round(col.g * 255);
      const b = Math.round(col.b * 255);
      gr.addColorStop(0, `rgba(${r}, ${g}, ${b}, 1)`);
      gr.addColorStop(0.55, `rgba(${r}, ${g}, ${b}, 0.25)`);
      gr.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
      ctx.fillStyle = gr;
      ctx.fillRect(0, 0, 16, 256);
    }
    return new THREE.CanvasTexture(c);
  }, [color]);

  return (
    <mesh position={[0, height * 0.35, 0]}>
      <cylinderGeometry args={[radius, radius, height, 48, 1, true]} />
      <meshBasicMaterial
        map={texture}
        transparent
        side={THREE.DoubleSide}
        fog={false}
        depthWrite={false}
      />
    </mesh>
  );
}

/** Flickering medieval smithy wall torch. */
function WallTorch({
  position,
  baseIntensity = 22,
}: {
  position: [number, number, number];
  baseIntensity?: number;
}) {
  const lightRef = useRef<THREE.PointLight>(null);
  const flameRef = useRef<THREE.Mesh>(null);

  useFrame(({clock}) => {
    const t = clock.getElapsedTime();
    const flicker =
      Math.sin(t * 14 + position[0]) * 0.16 +
      Math.sin(t * 27 + position[2]) * 0.08;
    if (lightRef.current) {
      lightRef.current.intensity = baseIntensity * (1 + flicker);
    }
    if (flameRef.current) {
      const s = 1 + flicker * 0.45;
      flameRef.current.scale.set(s, 1 + flicker * 0.8, s);
    }
  });

  return (
    <group position={position}>
      <mesh position={[0, -0.15, 0]} castShadow>
        <cylinderGeometry args={[0.045, 0.03, 0.52, 8]} />
        <meshStandardMaterial color="#4a3121" roughness={0.85} />
      </mesh>
      <mesh position={[0, 0.12, 0]}>
        <cylinderGeometry args={[0.08, 0.06, 0.12, 8]} />
        <meshStandardMaterial color="#2c2d30" metalness={0.8} roughness={0.4} />
      </mesh>
      <mesh ref={flameRef} position={[0, 0.28, 0]}>
        <coneGeometry args={[0.085, 0.26, 7]} />
        <meshStandardMaterial
          color="#ffaa33"
          emissive="#ff6b1a"
          emissiveIntensity={2.6}
          roughness={0.2}
        />
      </mesh>
      <pointLight
        ref={lightRef}
        color="#ff8c38"
        intensity={baseIntensity}
        distance={13}
        decay={1.4}
        position={[0, 0.35, 0.2]}
        castShadow={false}
      />
    </group>
  );
}

/** Surrounding golden sunset valley with undulating hills and 48 scattered trees/rocks. */
const OutdoorValley = React.memo(function OutdoorValley() {
  const terrainGeometry = useMemo(() => {
    const size = 96;
    const geom = new THREE.PlaneGeometry(size, size, 40, 40);
    const pos = geom.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const yPlane = pos.getY(i); // maps to -Z after rotation
      const dist = Math.hypot(x, yPlane);
      let h = -0.18;
      if (dist > 8.5) {
        const ring = Math.min(1, (dist - 8.5) / 14);
        const wave =
          Math.sin(x * 0.14) * Math.cos(yPlane * 0.13) * 2.2 +
          Math.sin(x * 0.28 + yPlane * 0.21) * 0.9;
        h += ring * (1.5 + wave);
      }
      if (dist > 36) {
        const drop = (dist - 36) / 12;
        h -= drop * drop * 3.5;
      }
      pos.setZ(i, h);
    }
    geom.computeVertexNormals();
    return geom;
  }, []);

  const grassTex = useMemo(
    () =>
      createProceduralTexture(
        (ctx, w, h) => {
          ctx.fillStyle = '#4c5f2b';
          ctx.fillRect(0, 0, w, h);
          const rng = createSeededRandom(4021);
          for (let i = 0; i < 4500; i++) {
            const x = rng() * w;
            const y = rng() * h;
            const s = 2 + rng() * 3;
            const r = rng();
            ctx.fillStyle =
              r < 0.35 ? '#5d7334' : r < 0.7 ? '#3d4f22' : '#7a6e38';
            ctx.fillRect(x, y, s, s);
          }
        },
        256,
        12,
      ),
    [],
  );

  const props = useMemo(() => {
    const rng = createSeededRandom(9137);
    const items: Array<{
      id: number;
      kind: 'pine' | 'oak' | 'boulder' | 'shrub';
      x: number;
      y: number;
      z: number;
      scale: number;
      yaw: number;
      tint: string;
    }> = [];
    const pineTints = ['#234424', '#2d5227', '#3b5c2a'];
    const oakTints = ['#5c6e26', '#7d6926', '#945a24'];
    const rockTints = ['#6b6157', '#595149', '#7a6f64'];

    let attempts = 0;
    while (items.length < 52 && attempts < 400) {
      attempts++;
      const angle = rng() * Math.PI * 2;
      const radius = 10.5 + rng() * 25;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      // Leave front camera corridor relatively clear
      if (z > 4 && Math.abs(x) < 7) continue;

      const ring = Math.min(1, (radius - 8.5) / 14);
      const wave =
        Math.sin(x * 0.14) * Math.cos(-z * 0.13) * 2.2 +
        Math.sin(x * 0.28 - z * 0.21) * 0.9;
      const y = -0.18 + ring * (1.5 + wave);

      const roll = rng();
      const kind =
        roll < 0.42
          ? 'pine'
          : roll < 0.7
            ? 'oak'
            : roll < 0.86
              ? 'boulder'
              : 'shrub';
      const palette =
        kind === 'pine'
          ? pineTints
          : kind === 'oak' || kind === 'shrub'
            ? oakTints
            : rockTints;
      items.push({
        id: items.length,
        kind,
        x,
        y,
        z,
        scale: 0.75 + rng() * 0.65,
        yaw: rng() * Math.PI * 2,
        tint: palette[Math.floor(rng() * palette.length)],
      });
    }
    return items;
  }, []);

  return (
    <group>
      <mesh
        geometry={terrainGeometry}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow>
        <meshStandardMaterial map={grassTex} roughness={0.94} />
      </mesh>
      {props.map((p) => (
        <group
          key={p.id}
          position={[p.x, p.y, p.z]}
          rotation={[0, p.yaw, 0]}
          scale={p.scale}>
          {p.kind === 'pine' && (
            <>
              <mesh position={[0, 1.8, 0]} castShadow>
                <cylinderGeometry args={[0.14, 0.26, 3.6, 6]} />
                <meshStandardMaterial color="#4a3324" roughness={0.95} />
              </mesh>
              <mesh position={[0, 3.1, 0]} castShadow>
                <coneGeometry args={[1.45, 2.4, 6]} />
                <meshStandardMaterial color={p.tint} roughness={0.85} flatShading />
              </mesh>
              <mesh position={[0, 4.4, 0]} castShadow>
                <coneGeometry args={[1.1, 2.0, 6]} />
                <meshStandardMaterial color={p.tint} roughness={0.85} flatShading />
              </mesh>
            </>
          )}
          {p.kind === 'oak' && (
            <>
              <mesh position={[0, 1.5, 0]} castShadow>
                <cylinderGeometry args={[0.2, 0.34, 3.0, 7]} />
                <meshStandardMaterial color="#593f2b" roughness={0.92} />
              </mesh>
              <mesh position={[0, 3.3, 0]} castShadow>
                <dodecahedronGeometry args={[1.4, 1]} />
                <meshStandardMaterial color={p.tint} roughness={0.82} flatShading />
              </mesh>
              <mesh position={[0.9, 2.9, 0.2]} castShadow>
                <dodecahedronGeometry args={[0.95, 1]} />
                <meshStandardMaterial color={p.tint} roughness={0.82} flatShading />
              </mesh>
            </>
          )}
          {p.kind === 'boulder' && (
            <mesh position={[0, 0.55, 0]} castShadow receiveShadow>
              <icosahedronGeometry args={[1.05, 0]} />
              <meshStandardMaterial color={p.tint} roughness={0.9} flatShading />
            </mesh>
          )}
          {p.kind === 'shrub' && (
            <mesh position={[0, 0.45, 0]} castShadow>
              <dodecahedronGeometry args={[0.68, 0]} />
              <meshStandardMaterial color={p.tint} roughness={0.88} flatShading />
            </mesh>
          )}
        </group>
      ))}
      <HazeWall color={getConfig('backgroundColor')} radius={44} height={20} />
    </group>
  );
});

export interface ForgeWorkshopProps {
  furnaceHeatRef: React.MutableRefObject<number>;
  bellowsCompressionRef: React.MutableRefObject<number>;
  grindSpinSpeedRef: React.MutableRefObject<number>;
  apprenticeCheer: boolean;
  completedSwords: SwordBuild[];
  onStationPointerDown: (station: 'furnace' | 'anvil' | 'barrel' | 'grindstone') => void;
  onStationPointerUp: () => void;
  paused: boolean;
}

export const ForgeWorkshop = React.memo(function ForgeWorkshop({
  furnaceHeatRef,
  bellowsCompressionRef,
  grindSpinSpeedRef,
  apprenticeCheer,
  completedSwords,
  onStationPointerDown,
  onStationPointerUp,
  paused,
}: ForgeWorkshopProps) {
  const furnaceLightRef = useRef<THREE.PointLight>(null);
  const coalMeshRef = useRef<THREE.MeshStandardMaterial>(null);
  const bellowsTopRef = useRef<THREE.Group>(null);
  const grindWheelRef = useRef<THREE.Group>(null);
  const waterRef = useRef<THREE.Mesh>(null);

  const cobbleTex = useMemo(
    () =>
      createProceduralTexture(
        (ctx, w, h) => {
          ctx.fillStyle = '#47403a';
          ctx.fillRect(0, 0, w, h);
          const rng = createSeededRandom(1204);
          const rows = 8;
          const cols = 8;
          const rh = h / rows;
          const rw = w / cols;
          for (let r = 0; r < rows; r++) {
            const offset = (r % 2) * (rw * 0.5);
            for (let c = -1; c <= cols; c++) {
              const shade = 58 + Math.floor(rng() * 34);
              ctx.fillStyle = `rgb(${shade + 10}, ${shade + 4}, ${shade - 4})`;
              ctx.fillRect(
                c * rw + offset + 3,
                r * rh + 3,
                rw - 6,
                rh - 6,
              );
            }
          }
          ctx.strokeStyle = '#241f1b';
          ctx.lineWidth = 4;
          for (let r = 0; r <= rows; r++) {
            ctx.beginPath();
            ctx.moveTo(0, r * rh);
            ctx.lineTo(w, r * rh);
            ctx.stroke();
          }
        },
        512,
        4,
      ),
    [],
  );

  const woodTex = useMemo(
    () =>
      createProceduralTexture(
        (ctx, w, h) => {
          ctx.fillStyle = '#5c3c24';
          ctx.fillRect(0, 0, w, h);
          const rng = createSeededRandom(7788);
          for (let i = 0; i < 65; i++) {
            const y = rng() * h;
            ctx.fillStyle = rng() > 0.5 ? '#4a2e1a' : '#704a2d';
            ctx.fillRect(0, y, w, 2 + rng() * 5);
          }
        },
        256,
        2,
      ),
    [],
  );

  useFrame(({clock}, delta) => {
    if (paused) return;
    const dt = Math.min(delta, 0.1);
    const t = clock.getElapsedTime();
    const heatFactor = Math.max(0.25, furnaceHeatRef.current / 100);

    if (furnaceLightRef.current) {
      const flicker = Math.sin(t * 19) * 3.5 + Math.cos(t * 31) * 2.0;
      furnaceLightRef.current.intensity = 22 + heatFactor * 36 + flicker;
    }
    if (coalMeshRef.current) {
      coalMeshRef.current.emissiveIntensity =
        1.1 + heatFactor * 2.1 + Math.sin(t * 14) * 0.25;
    }
    if (bellowsTopRef.current) {
      const comp = bellowsCompressionRef.current;
      bellowsTopRef.current.rotation.z = THREE.MathUtils.lerp(0.32, 0.04, comp);
    }
    if (grindWheelRef.current) {
      grindWheelRef.current.rotation.z -= grindSpinSpeedRef.current * dt;
    }
    if (waterRef.current) {
      waterRef.current.position.y = 0.88 + Math.sin(t * 2.8) * 0.012;
    }
  });

  return (
    <group>
      {/* Outdoor Golden Sunset Valley & Trees */}
      <OutdoorValley />

      {/* Solid Stone Smithy Floor Slab (Top strictly at Y = 0) */}
      <RigidBody type="fixed" friction={1}>
        <CuboidCollider args={[6.5, 0.4, 5.2]} position={[0, -0.4, -0.5]} />
        <mesh position={[0, -0.4, -0.5]} receiveShadow>
          <boxGeometry args={[13.0, 0.8, 10.4]} />
          <meshStandardMaterial map={cobbleTex} roughness={0.9} />
        </mesh>
      </RigidBody>

      {/* Perimeter Stone Curbs & Invisible Physics Bounds */}
      <RigidBody type="fixed">
        <CuboidCollider args={[0.3, 3, 5.5]} position={[-6.4, 3, -0.5]} />
        <CuboidCollider args={[0.3, 3, 5.5]} position={[6.4, 3, -0.5]} />
        <CuboidCollider args={[6.5, 3, 0.3]} position={[0, 3, -5.6]} />
        <CuboidCollider args={[6.5, 3, 0.3]} position={[0, 3, 4.6]} />
      </RigidBody>

      {/* Low Rear Stone Workshop Wall & Timber Pillars (Open-sided smithy) */}
      <group>
        {/* Back wall masonry */}
        <mesh position={[0, 0.9, -4.4]} castShadow receiveShadow>
          <boxGeometry args={[12.4, 1.8, 0.45]} />
          <meshStandardMaterial map={cobbleTex} roughness={0.92} />
        </mesh>
        {/* 4 Timber Roof Pillars */}
        {[
          [-5.6, -4.2],
          [5.6, -4.2],
          [-5.6, 3.4],
          [5.6, 3.4],
        ].map(([px, pz], i) => (
          <mesh key={`pillar-${i}`} position={[px, 2.4, pz]} castShadow receiveShadow>
            <boxGeometry args={[0.42, 4.8, 0.42]} />
            <meshStandardMaterial map={woodTex} roughness={0.85} />
          </mesh>
        ))}
        {/* Overhead Timber Beams */}
        <mesh position={[0, 4.75, -4.2]} castShadow>
          <boxGeometry args={[12.2, 0.38, 0.42]} />
          <meshStandardMaterial map={woodTex} roughness={0.85} />
        </mesh>
        <mesh position={[-5.6, 4.75, -0.4]} castShadow>
          <boxGeometry args={[0.42, 0.38, 8.2]} />
          <meshStandardMaterial map={woodTex} roughness={0.85} />
        </mesh>
        <mesh position={[5.6, 4.75, -0.4]} castShadow>
          <boxGeometry args={[0.42, 0.38, 8.2]} />
          <meshStandardMaterial map={woodTex} roughness={0.85} />
        </mesh>
      </group>

      {/* Flickering Wall Torches */}
      <WallTorch position={[-4.5, 2.35, -4.05]} baseIntensity={20} />
      <WallTorch position={[4.5, 2.35, -4.05]} baseIntensity={20} />

      {/* ================================================================ */}
      {/* STATION 1: STONE FURNACE & BELLOWS at [-3.1, 0, -1.7]            */}
      {/* ================================================================ */}
      <group
        position={[-3.1, 0, -1.7]}
        rotation={[0, 0.42, 0]}
        onPointerDown={(e) => {
          e.stopPropagation();
          onStationPointerDown('furnace');
        }}
        onPointerUp={(e) => {
          e.stopPropagation();
          onStationPointerUp();
        }}>
        {/* Hearth Base */}
        <mesh position={[0, 0.52, 0]} castShadow receiveShadow>
          <boxGeometry args={[2.15, 1.04, 1.65]} />
          <meshStandardMaterial color="#5a5049" roughness={0.92} />
        </mesh>
        {/* Hearth Rim */}
        <mesh position={[0, 1.08, 0]} castShadow receiveShadow>
          <boxGeometry args={[2.3, 0.14, 1.8]} />
          <meshStandardMaterial color="#423a35" roughness={0.88} />
        </mesh>
        {/* Back Stone Hood & Chimney */}
        <mesh position={[0, 2.0, -0.45]} castShadow receiveShadow>
          <boxGeometry args={[2.0, 1.8, 0.85]} />
          <meshStandardMaterial color="#4e4640" roughness={0.92} />
        </mesh>
        <mesh position={[0, 3.6, -0.45]} castShadow>
          <boxGeometry args={[1.35, 1.7, 0.8]} />
          <meshStandardMaterial color="#423b36" roughness={0.94} />
        </mesh>
        {/* Side Arch Cheeks */}
        <mesh position={[-0.86, 1.48, 0.28]} castShadow>
          <boxGeometry args={[0.35, 0.8, 0.95]} />
          <meshStandardMaterial color="#524943" roughness={0.9} />
        </mesh>
        <mesh position={[0.86, 1.48, 0.28]} castShadow>
          <boxGeometry args={[0.35, 0.8, 0.95]} />
          <meshStandardMaterial color="#524943" roughness={0.9} />
        </mesh>
        {/* Glowing Coal Bed */}
        <mesh position={[0, 1.18, 0.12]}>
          <boxGeometry args={[1.35, 0.18, 0.96]} />
          <meshStandardMaterial
            ref={coalMeshRef}
            color="#3b1208"
            emissive="#ff520d"
            emissiveIntensity={2.0}
            roughness={0.6}
          />
        </mesh>
        {/* Dynamic Furnace Point Light */}
        <pointLight
          ref={furnaceLightRef}
          color="#ff7828"
          intensity={38}
          distance={12}
          decay={1.4}
          position={[0, 1.6, 0.55]}
          castShadow={false}
        />

        {/* Animated Leather & Oak Bellows beside hearth */}
        <group position={[1.45, 0.78, 0.15]} rotation={[0, -0.25, 0]}>
          {/* Stand */}
          <mesh position={[0, -0.4, 0]} castShadow>
            <boxGeometry args={[0.25, 0.78, 0.45]} />
            <meshStandardMaterial map={woodTex} roughness={0.85} />
          </mesh>
          {/* Bottom board */}
          <mesh position={[0, 0, 0]} castShadow>
            <boxGeometry args={[0.88, 0.08, 0.62]} />
            <meshStandardMaterial color="#6e4426" roughness={0.8} />
          </mesh>
          {/* Leather pleats */}
          <mesh position={[0, 0.16, 0]}>
            <boxGeometry args={[0.72, 0.26, 0.5]} />
            <meshStandardMaterial color="#3b2217" roughness={0.9} />
          </mesh>
          {/* Hinged Top Board */}
          <group ref={bellowsTopRef} position={[-0.4, 0.06, 0]}>
            <mesh position={[0.42, 0.22, 0]} castShadow>
              <boxGeometry args={[0.88, 0.08, 0.62]} />
              <meshStandardMaterial color="#7c4e2d" roughness={0.78} />
            </mesh>
            {/* Brass handle */}
            <mesh position={[0.92, 0.22, 0]}>
              <cylinderGeometry args={[0.04, 0.04, 0.28, 8]} />
              <meshStandardMaterial color="#d49a3a" metalness={0.8} roughness={0.3} />
            </mesh>
          </group>
          {/* Iron Nozzle */}
          <mesh position={[-0.52, 0.05, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.06, 0.1, 0.34, 8]} />
            <meshStandardMaterial color="#373c42" metalness={0.85} roughness={0.4} />
          </mesh>
        </group>
      </group>

      {/* ================================================================ */}
      {/* STATION 2: FORGED IRON ANVIL at [0, 0, -0.8]                     */}
      {/* ================================================================ */}
      <group
        position={[0, 0, -0.8]}
        onPointerDown={(e) => {
          e.stopPropagation();
          onStationPointerDown('anvil');
        }}
        onPointerUp={(e) => {
          e.stopPropagation();
          onStationPointerUp();
        }}>
        {/* Heavy Oak Stump */}
        <mesh position={[0, 0.36, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.56, 0.62, 0.72, 12]} />
          <meshStandardMaterial map={woodTex} roughness={0.9} />
        </mesh>
        {/* Iron Stump Bands */}
        <mesh position={[0, 0.56, 0]}>
          <cylinderGeometry args={[0.575, 0.575, 0.07, 12]} />
          <meshStandardMaterial color="#2f3338" metalness={0.85} roughness={0.42} />
        </mesh>
        {/* Anvil Foot */}
        <mesh position={[0, 0.77, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.88, 0.14, 0.52]} />
          <meshStandardMaterial color="#34383e" metalness={0.84} roughness={0.38} />
        </mesh>
        {/* Anvil Waist */}
        <mesh position={[0, 0.9, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.56, 0.22, 0.38]} />
          <meshStandardMaterial color="#2f3339" metalness={0.85} roughness={0.4} />
        </mesh>
        {/* Anvil Top Face (top at Y = 1.12) */}
        <mesh position={[0, 1.04, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.38, 0.16, 0.48]} />
          <meshStandardMaterial color="#4b525c" metalness={0.9} roughness={0.28} />
        </mesh>
        {/* Anvil Horn (+X side) */}
        <mesh
          position={[0.92, 1.04, 0]}
          rotation={[0, 0, -Math.PI / 2]}
          castShadow>
          <coneGeometry args={[0.17, 0.58, 10]} />
          <meshStandardMaterial color="#464d56" metalness={0.88} roughness={0.32} />
        </mesh>
      </group>

      {/* ================================================================ */}
      {/* STATION 3: WATER QUENCH BARREL at [2.65, 0, -1.65]               */}
      {/* ================================================================ */}
      <group
        position={[2.65, 0, -1.65]}
        onPointerDown={(e) => {
          e.stopPropagation();
          onStationPointerDown('barrel');
        }}
        onPointerUp={(e) => {
          e.stopPropagation();
          onStationPointerUp();
        }}>
        {/* Barrel Body */}
        <mesh position={[0, 0.52, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.54, 0.48, 1.04, 16]} />
          <meshStandardMaterial map={woodTex} roughness={0.85} />
        </mesh>
        {/* Iron Hoops */}
        {[0.2, 0.52, 0.86].map((hy, idx) => (
          <mesh key={`hoop-${idx}`} position={[0, hy, 0]}>
            <cylinderGeometry args={[0.545, 0.545, 0.06, 16]} />
            <meshStandardMaterial color="#2e3238" metalness={0.85} roughness={0.4} />
          </mesh>
        ))}
        {/* Dark Interior Rim */}
        <mesh position={[0, 1.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.47, 0.54, 16]} />
          <meshStandardMaterial color="#4f331e" roughness={0.9} />
        </mesh>
        {/* Shimmering Quench Water Surface */}
        <mesh ref={waterRef} position={[0, 0.88, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.48, 20]} />
          <meshStandardMaterial
            color="#1c88b8"
            emissive="#0e4f73"
            emissiveIntensity={0.45}
            roughness={0.12}
            metalness={0.35}
          />
        </mesh>
      </group>

      {/* ================================================================ */}
      {/* STATION 4: SPINNING GRINDSTONE WHEEL at [3.2, 0, 0.8]            */}
      {/* ================================================================ */}
      <group
        position={[3.2, 0, 0.8]}
        rotation={[0, -0.55, 0]}
        onPointerDown={(e) => {
          e.stopPropagation();
          onStationPointerDown('grindstone');
        }}
        onPointerUp={(e) => {
          e.stopPropagation();
          onStationPointerUp();
        }}>
        {/* Wooden A-Frame Legs */}
        {[
          [-0.45, -0.28],
          [0.45, -0.28],
          [-0.45, 0.28],
          [0.45, 0.28],
        ].map(([lx, lz], i) => (
          <mesh key={`gleg-${i}`} position={[lx, 0.48, lz]} castShadow>
            <boxGeometry args={[0.12, 0.96, 0.12]} />
            <meshStandardMaterial map={woodTex} roughness={0.86} />
          </mesh>
        ))}
        {/* Horizontal Trough Frame */}
        <mesh position={[0, 0.88, -0.28]} castShadow>
          <boxGeometry args={[1.15, 0.12, 0.12]} />
          <meshStandardMaterial map={woodTex} roughness={0.85} />
        </mesh>
        <mesh position={[0, 0.88, 0.28]} castShadow>
          <boxGeometry args={[1.15, 0.12, 0.12]} />
          <meshStandardMaterial map={woodTex} roughness={0.85} />
        </mesh>
        {/* Rotating Sandstone Grindstone Wheel */}
        <group ref={grindWheelRef} position={[0, 1.05, 0]}>
          <mesh rotation={[Math.PI / 2, 0, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.52, 0.52, 0.28, 22]} />
            <meshStandardMaterial color="#b3a082" roughness={0.94} />
          </mesh>
          {/* Stone grain spoke markings so spin is super visible */}
          <mesh position={[0, 0, 0.145]}>
            <boxGeometry args={[0.88, 0.08, 0.02]} />
            <meshStandardMaterial color="#8f7d62" roughness={0.95} />
          </mesh>
          <mesh position={[0, 0, 0.145]} rotation={[0, 0, Math.PI / 2]}>
            <boxGeometry args={[0.88, 0.08, 0.02]} />
            <meshStandardMaterial color="#8f7d62" roughness={0.95} />
          </mesh>
          {/* Iron axle */}
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.07, 0.07, 0.78, 10]} />
            <meshStandardMaterial color="#383e45" metalness={0.88} roughness={0.35} />
          </mesh>
        </group>
      </group>

      {/* ================================================================ */}
      {/* STATION 5: ROYAL ASSEMBLY PEDESTAL at [0, 0, 1.35]               */}
      {/* ================================================================ */}
      <group position={[0, 0, 1.35]}>
        <mesh position={[0, 0.4, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.45, 0.8, 0.75]} />
          <meshStandardMaterial map={woodTex} roughness={0.82} />
        </mesh>
        {/* Crimson Royal Velvet Cloth */}
        <mesh position={[0, 0.82, 0]} receiveShadow>
          <boxGeometry args={[1.32, 0.06, 0.64]} />
          <meshStandardMaterial color="#7f1d1d" roughness={0.95} />
        </mesh>
        {/* Gold Trim Corners */}
        <mesh position={[0, 0.8, 0]}>
          <boxGeometry args={[1.48, 0.05, 0.78]} />
          <meshStandardMaterial color="#c99636" metalness={0.85} roughness={0.28} />
        </mesh>
      </group>

      {/* ================================================================ */}
      {/* WEAPON RACK DISPLAYING COMPLETED SWORDS at [-3.4, 0, 1.4]        */}
      {/* ================================================================ */}
      <group position={[-3.4, 0, 1.4]} rotation={[0, 0.6, 0]}>
        <mesh position={[-0.75, 0.9, 0]} castShadow>
          <boxGeometry args={[0.14, 1.8, 0.24]} />
          <meshStandardMaterial map={woodTex} roughness={0.85} />
        </mesh>
        <mesh position={[0.75, 0.9, 0]} castShadow>
          <boxGeometry args={[0.14, 1.8, 0.24]} />
          <meshStandardMaterial map={woodTex} roughness={0.85} />
        </mesh>
        <mesh position={[0, 0.2, 0]} castShadow>
          <boxGeometry args={[1.65, 0.14, 0.34]} />
          <meshStandardMaterial map={woodTex} roughness={0.85} />
        </mesh>
        <mesh position={[0, 1.4, 0]} castShadow>
          <boxGeometry args={[1.65, 0.12, 0.18]} />
          <meshStandardMaterial map={woodTex} roughness={0.85} />
        </mesh>
        {completedSwords.slice(-4).map((sw, i) => (
          <SwordMesh
            key={`rack-${i}`}
            build={sw}
            forgeProgress={1}
            sharpness={100}
            heat={0}
            assembled={true}
            scale={0.62}
            position={[-0.48 + i * 0.32, 1.05, 0.12]}
            rotation={[Math.PI / 2, 0, 0]}
          />
        ))}
      </group>

      {/* ================================================================ */}
      {/* APPRENTICE BLACKSMITH NPC AT ORDER COUNTER                       */}
      {/* ================================================================ */}
      <group position={[-0.95, 0, -2.95]} rotation={[0, Math.PI, 0]}>
        <HumanoidCharacter
          state={apprenticeCheer ? 'action' : 'idle'}
          toolType="pickaxe"
          skinColor="#e8b892"
          clothesColor="#6e2c1a"
          pantsColor="#2b211b"
        />
      </group>
    </group>
  );
});
