import React, {useMemo} from 'react';
import * as THREE from 'three';
import {getAlloyOption, getGripOption} from '../constants';
import type {SwordBuild} from '../types';

export interface SwordMeshProps {
  build: SwordBuild;
  /** 0 = raw ingot bar, 0..1 = hammering elongation, 1 = fully shaped blade */
  forgeProgress?: number;
  /** 0..100 heat value driving real-time thermal emissive color */
  heat?: number;
  /** 0..100 polish/sharpness value reducing roughness */
  sharpness?: number;
  /** Whether crossguard, grip and pommel are mounted */
  assembled?: boolean;
  /** Crimson flash intensity 0..1 on overheating or bad strike */
  damageFlash?: number;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
  [key: string]: any;
}

/**
 * Computes realistic blacksmith blackbody emissive color from metal heat (0..100).
 */
function computeHeatEmissive(heat: number, damageFlash: number): {
  color: string;
  intensity: number;
} {
  if (damageFlash > 0.1) {
    return {color: '#ff1f1f', intensity: 1.4 + damageFlash * 1.4};
  }
  if (heat < 20) {
    return {color: '#000000', intensity: 0};
  }
  if (heat < 48) {
    return {color: '#7a1208', intensity: ((heat - 20) / 28) * 0.7};
  }
  if (heat < 72) {
    return {color: '#df3f0a', intensity: 0.7 + ((heat - 48) / 24) * 0.9};
  }
  if (heat < 90) {
    return {color: '#ff8a1f', intensity: 1.6 + ((heat - 72) / 18) * 0.8};
  }
  return {color: '#ffe885', intensity: 2.5 + ((heat - 90) / 10) * 1.1};
}

/**
 * Procedural 3D Sword Mesh oriented along -Z (tip at -Z, pommel at +Z).
 * Morphs cleanly from glowing molten ingot -> hammered blade -> sharpened & assembled royal weapon.
 */
export const SwordMesh = React.memo(function SwordMesh({
  build,
  forgeProgress = 1,
  heat = 0,
  sharpness = 0,
  assembled = true,
  damageFlash = 0,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  scale = 1,
}: SwordMeshProps) {
  const alloy = getAlloyOption(build.alloy);
  const gripOpt = getGripOption(build.grip);

  const dims = useMemo(() => {
    switch (build.blade) {
      case 'dagger':
        return {length: 0.95, width: 0.14, thickness: 0.036, curve: 0};
      case 'scimitar':
        return {length: 1.48, width: 0.17, thickness: 0.034, curve: 0.22};
      case 'rapier':
        return {length: 1.62, width: 0.075, thickness: 0.028, curve: 0};
      case 'greatsword':
        return {length: 1.88, width: 0.23, thickness: 0.048, curve: 0};
      case 'longsword':
      default:
        return {length: 1.52, width: 0.15, thickness: 0.038, curve: 0};
    }
  }, [build.blade]);

  const progress = Math.max(0, Math.min(1, forgeProgress));
  const sharpRatio = Math.max(0, Math.min(1, sharpness / 100));
  const heatGlow = computeHeatEmissive(heat, damageFlash);

  // Morph between thick short ingot (progress=0) and refined tapered blade (progress=1)
  const curLen = THREE.MathUtils.lerp(0.62, dims.length, progress);
  const curWidth = THREE.MathUtils.lerp(0.24, dims.width, progress);
  const curThick = THREE.MathUtils.lerp(0.11, dims.thickness, progress);
  const bladeRoughness = Math.max(
    0.08,
    alloy.roughness * (1.25 - sharpRatio * 0.65),
  );

  // Accent metal for guard & pommel
  const trimColor =
    build.alloy === 'obsidian'
      ? '#d49a3a'
      : build.alloy === 'silver'
        ? '#cbd5e1'
        : build.alloy === 'gold'
          ? '#f6d365'
          : '#b8863b';

  const bladeSegments = 5;
  const segLen = curLen / bladeSegments;

  return (
    <group position={position} rotation={rotation} scale={scale}>
      {/* Tang / Base */}
      <mesh position={[0, 0, 0.22]} castShadow>
        <boxGeometry args={[0.055, 0.026, 0.44]} />
        <meshStandardMaterial
          color={alloy.color}
          metalness={alloy.metalness}
          roughness={bladeRoughness + 0.15}
          emissive={heatGlow.color}
          emissiveIntensity={heatGlow.intensity * 0.55}
        />
      </mesh>

      {/* Main Procedural Blade Segments (extending toward -Z) */}
      {Array.from({length: bladeSegments}, (_, idx) => {
        const t0 = idx / bladeSegments;
        const tMid = (idx + 0.5) / bladeSegments;
        const taper =
          progress < 0.2
            ? 1
            : idx === bladeSegments - 1
              ? 0.42
              : 1 - t0 * 0.18;
        const w = curWidth * taper;
        const curveX =
          dims.curve * progress * Math.pow(tMid, 1.8);
        const curveRotY =
          dims.curve * progress * tMid * 0.45;
        const zPos = -(idx + 0.5) * segLen;

        return (
          <group
            key={`seg-${idx}`}
            position={[curveX, 0, zPos]}
            rotation={[0, -curveRotY, 0]}>
            {/* Core beveled blade body */}
            <mesh castShadow receiveShadow>
              <boxGeometry args={[w, curThick, segLen + 0.012]} />
              <meshStandardMaterial
                color={alloy.color}
                metalness={alloy.metalness}
                roughness={bladeRoughness}
                emissive={heatGlow.color}
                emissiveIntensity={heatGlow.intensity}
              />
            </mesh>
            {/* Central spine ridge for faceted steel look */}
            {progress > 0.35 && (
              <mesh position={[0, curThick * 0.45, 0]}>
                <boxGeometry args={[w * 0.36, curThick * 0.42, segLen]} />
                <meshStandardMaterial
                  color={alloy.color}
                  metalness={Math.min(1, alloy.metalness + 0.08)}
                  roughness={Math.max(0.06, bladeRoughness - 0.08)}
                  emissive={alloy.runeColor && sharpRatio > 0.4 && heat < 25 ? alloy.runeColor : heatGlow.color}
                  emissiveIntensity={
                    alloy.runeColor && sharpRatio > 0.4 && heat < 25
                      ? 0.9 * sharpRatio
                      : heatGlow.intensity * 0.9
                  }
                />
              </mesh>
            )}
            {/* Sharp gleaming edge bevel strips once sharpened */}
            {progress > 0.5 && sharpRatio > 0.1 && (
              <>
                <mesh position={[w * 0.5, 0, 0]}>
                  <boxGeometry args={[0.014, curThick * 0.32, segLen]} />
                  <meshStandardMaterial
                    color="#f8fafc"
                    metalness={0.98}
                    roughness={0.08}
                    emissive="#ffffff"
                    emissiveIntensity={0.22 * sharpRatio}
                  />
                </mesh>
                {build.blade !== 'scimitar' && (
                  <mesh position={[-w * 0.5, 0, 0]}>
                    <boxGeometry args={[0.014, curThick * 0.32, segLen]} />
                    <meshStandardMaterial
                      color="#f8fafc"
                      metalness={0.98}
                      roughness={0.08}
                      emissive="#ffffff"
                      emissiveIntensity={0.22 * sharpRatio}
                    />
                  </mesh>
                )}
              </>
            )}
          </group>
        );
      })}

      {/* Pointed Blade Tip at -Z */}
      {progress > 0.25 && (
        <mesh
          position={[
            dims.curve * progress * 1.15,
            0,
            -curLen - curWidth * 0.55 * progress,
          ]}
          rotation={[-Math.PI / 2, 0, -dims.curve * progress * 0.5]}
          scale={[1, 1, curThick / Math.max(0.05, curWidth * 0.55)]}
          castShadow>
          <coneGeometry args={[curWidth * 0.32, curWidth * 1.15 * progress, 4]} />
          <meshStandardMaterial
            color={alloy.color}
            metalness={alloy.metalness}
            roughness={bladeRoughness}
            emissive={heatGlow.color}
            emissiveIntensity={heatGlow.intensity}
          />
        </mesh>
      )}

      {/* Greatsword Ricasso Notches */}
      {build.blade === 'greatsword' && progress > 0.6 && (
        <group position={[0, 0, -0.34]}>
          <mesh position={[curWidth * 0.65, 0, 0]} rotation={[0, 0, 0.35]}>
            <boxGeometry args={[0.09, curThick * 0.7, 0.05]} />
            <meshStandardMaterial
              color={alloy.color}
              metalness={alloy.metalness}
              roughness={bladeRoughness}
              emissive={heatGlow.color}
              emissiveIntensity={heatGlow.intensity}
            />
          </mesh>
          <mesh position={[-curWidth * 0.65, 0, 0]} rotation={[0, 0, -0.35]}>
            <boxGeometry args={[0.09, curThick * 0.7, 0.05]} />
            <meshStandardMaterial
              color={alloy.color}
              metalness={alloy.metalness}
              roughness={bladeRoughness}
              emissive={heatGlow.color}
              emissiveIntensity={heatGlow.intensity}
            />
          </mesh>
        </group>
      )}

      {/* Assembled Crossguard, Grip, and Pommel */}
      {assembled && (
        <group>
          {/* CROSSGUARD */}
          {build.guard === 'straight' && (
            <mesh position={[0, 0, 0.02]} castShadow>
              <boxGeometry args={[0.42, 0.075, 0.075]} />
              <meshStandardMaterial color={trimColor} metalness={0.85} roughness={0.28} />
            </mesh>
          )}
          {build.guard === 'cross' && (
            <group position={[0, 0, 0.02]}>
              <mesh castShadow>
                <boxGeometry args={[0.56, 0.075, 0.08]} />
                <meshStandardMaterial color={trimColor} metalness={0.88} roughness={0.24} />
              </mesh>
              <mesh position={[0, 0, -0.02]} castShadow>
                <boxGeometry args={[0.16, 0.11, 0.11]} />
                <meshStandardMaterial color={trimColor} metalness={0.9} roughness={0.2} />
              </mesh>
              <mesh position={[-0.29, 0, 0]} castShadow>
                <sphereGeometry args={[0.052, 10, 10]} />
                <meshStandardMaterial color={trimColor} metalness={0.9} roughness={0.22} />
              </mesh>
              <mesh position={[0.29, 0, 0]} castShadow>
                <sphereGeometry args={[0.052, 10, 10]} />
                <meshStandardMaterial color={trimColor} metalness={0.9} roughness={0.22} />
              </mesh>
            </group>
          )}
          {build.guard === 'curved' && (
            <group position={[0, 0, 0.02]}>
              <mesh position={[0, 0, 0]} castShadow>
                <boxGeometry args={[0.24, 0.08, 0.08]} />
                <meshStandardMaterial color={trimColor} metalness={0.88} roughness={0.22} />
              </mesh>
              <mesh position={[-0.19, 0, -0.06]} rotation={[0, 0.45, 0]} castShadow>
                <boxGeometry args={[0.24, 0.065, 0.065]} />
                <meshStandardMaterial color={trimColor} metalness={0.88} roughness={0.22} />
              </mesh>
              <mesh position={[0.19, 0, -0.06]} rotation={[0, -0.45, 0]} castShadow>
                <boxGeometry args={[0.24, 0.065, 0.065]} />
                <meshStandardMaterial color={trimColor} metalness={0.88} roughness={0.22} />
              </mesh>
            </group>
          )}
          {build.guard === 'winged' && (
            <group position={[0, 0, 0.02]}>
              <mesh castShadow>
                <boxGeometry args={[0.26, 0.1, 0.09]} />
                <meshStandardMaterial color={trimColor} metalness={0.92} roughness={0.2} />
              </mesh>
              <mesh position={[-0.24, 0, -0.07]} rotation={[0, 0.55, 0.1]} castShadow>
                <boxGeometry args={[0.32, 0.06, 0.11]} />
                <meshStandardMaterial color={trimColor} metalness={0.92} roughness={0.2} />
              </mesh>
              <mesh position={[0.24, 0, -0.07]} rotation={[0, -0.55, -0.1]} castShadow>
                <boxGeometry args={[0.32, 0.06, 0.11]} />
                <meshStandardMaterial color={trimColor} metalness={0.92} roughness={0.2} />
              </mesh>
              <mesh position={[0, 0.055, 0]}>
                <octahedronGeometry args={[0.055, 0]} />
                <meshStandardMaterial
                  color="#38bdf8"
                  emissive="#38bdf8"
                  emissiveIntensity={0.8}
                  roughness={0.15}
                  metalness={0.3}
                />
              </mesh>
            </group>
          )}

          {/* WRAPPED GRIP */}
          <group position={[0, 0, 0.25]}>
            <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
              <cylinderGeometry args={[0.044, 0.052, 0.38, 12]} />
              <meshStandardMaterial
                color={gripOpt.color ?? '#6b3e26'}
                roughness={0.78}
                metalness={0.1}
              />
            </mesh>
            {/* Grip wrap rings */}
            {[-0.12, -0.04, 0.04, 0.12].map((rz, idx) => (
              <mesh key={`ring-${idx}`} position={[0, 0, rz]}>
                <torusGeometry args={[0.05, 0.009, 6, 14]} />
                <meshStandardMaterial color={trimColor} metalness={0.85} roughness={0.3} />
              </mesh>
            ))}
          </group>

          {/* POMMEL */}
          <group position={[0, 0, 0.47]}>
            {build.pommel === 'orb' && (
              <mesh castShadow>
                <sphereGeometry args={[0.082, 14, 14]} />
                <meshStandardMaterial color={trimColor} metalness={0.9} roughness={0.2} />
              </mesh>
            )}
            {build.pommel === 'crown' && (
              <group>
                <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
                  <cylinderGeometry args={[0.09, 0.065, 0.11, 6]} />
                  <meshStandardMaterial color={trimColor} metalness={0.92} roughness={0.18} />
                </mesh>
                <mesh position={[0, 0, 0.065]}>
                  <octahedronGeometry args={[0.062, 0]} />
                  <meshStandardMaterial color={trimColor} metalness={0.95} roughness={0.15} />
                </mesh>
              </group>
            )}
            {build.pommel === 'gem' && (
              <group>
                <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
                  <torusGeometry args={[0.072, 0.022, 8, 16]} />
                  <meshStandardMaterial color={trimColor} metalness={0.92} roughness={0.2} />
                </mesh>
                <mesh>
                  <octahedronGeometry args={[0.072, 0]} />
                  <meshStandardMaterial
                    color={build.grip === 'sapphire' ? '#38bdf8' : '#f43f5e'}
                    emissive={build.grip === 'sapphire' ? '#0284c7' : '#e11d48'}
                    emissiveIntensity={1.1}
                    roughness={0.1}
                    metalness={0.2}
                  />
                </mesh>
              </group>
            )}
          </group>
        </group>
      )}
    </group>
  );
});
