import {MusicTrack} from './utils/helper';
import type {
  AlloyOption,
  BladeShapeId,
  GripId,
  GuardId,
  PartOption,
  PommelId,
  RoyalOrder,
} from './types';

/** Warm golden-sunset medieval smithy aesthetic palette. */
export const THEME = {
  background: '#1c120d',
  panelBg: '#23160f',
  panelBorder: '#8c5327',
  accentGold: '#f5b841',
  accentEmber: '#ff6b2b',
  accentEmerald: '#34d399',
  accentCrimson: '#ef4444',
  textPrimary: '#fef3c7',
  textMuted: '#d6b48c',
  fontDisplay: "'Cinzel', Georgia, serif",
  fontBody: "'Inter', system-ui, -apple-system, sans-serif",
};

/** Game configuration schema. */
export const CONFIG = {
  // --- Game ---
  title: {
    value: 'Forja de Filos',
    type: 'string',
    label: 'Título del Juego',
    group: 'GAME',
  },
  baseCanvasWidth: {
    value: 1280,
    type: 'number',
    label: 'Base Canvas Width',
    group: 'GAME',
  },
  baseCanvasHeight: {
    value: 720,
    type: 'number',
    label: 'Base Canvas Height',
    group: 'GAME',
  },

  // --- Camera ---
  fov: {
    value: 46,
    type: 'number',
    label: 'Field of View',
    group: 'Camera',
    min: 35,
    max: 75,
    step: 2,
  },
  cameraX: {
    value: 0,
    type: 'number',
    label: 'Camera X',
    group: 'Camera',
  },
  cameraY: {
    value: 3.6,
    type: 'number',
    label: 'Camera Y',
    group: 'Camera',
  },
  cameraZ: {
    value: 5.2,
    type: 'number',
    label: 'Camera Z',
    group: 'Camera',
  },

  // --- Visuals / Theme ---
  backgroundColor: {
    value: '#c97e46',
    type: 'color',
    label: 'Sky / Horizon Color',
    group: 'THEME',
  },
  primaryColor: {
    value: '#f5b841',
    type: 'color',
    label: 'Primary Color',
    group: 'THEME',
  },
  fontFamily: {
    value: "'Cinzel', Georgia, serif",
    type: 'string',
    label: 'Font Family',
    group: 'THEME',
  },
  ambientColor: {
    value: '#ffdfb8',
    type: 'color',
    label: 'Ambient Light Color',
    group: 'Visuals',
  },
  ambientIntensity: {
    value: 1.7,
    type: 'number',
    label: 'Ambient Intensity',
    group: 'Visuals',
    min: 1.5,
    max: 3.5,
    step: 0.1,
  },
  sunColor: {
    value: '#ffd79c',
    type: 'color',
    label: 'Sun Color',
    group: 'Visuals',
  },
  sunIntensity: {
    value: 3.6,
    type: 'number',
    label: 'Sun Intensity',
    group: 'Visuals',
    min: 3.0,
    max: 7.0,
    step: 0.2,
  },
  hemiSkyColor: {
    value: '#ffcb8c',
    type: 'color',
    label: 'Hemisphere Sky Color',
    group: 'Visuals',
  },
  hemiGroundColor: {
    value: '#6b4226',
    type: 'color',
    label: 'Hemisphere Ground Color',
    group: 'Visuals',
  },
  hemiIntensity: {
    value: 1.2,
    type: 'number',
    label: 'Hemisphere Intensity',
    group: 'Visuals',
    min: 0.5,
    max: 2.5,
    step: 0.1,
  },

  // --- Physics ---
  gravity: {
    value: -9.81,
    type: 'number',
    label: 'Gravity',
    group: 'Physics',
    min: -20,
    max: -2,
    step: 0.5,
  },

  // --- Forging Rules (Tunable via playground_config.json) ---
  timeLimit: {
    value: 95,
    type: 'number',
    label: 'Tiempo por Encargo (s)',
    group: 'Rules',
    min: 55,
    max: 160,
    step: 5,
  },
  maxHealth: {
    value: 100,
    type: 'number',
    label: 'Integridad Inicial (%)',
    group: 'Rules',
    min: 60,
    max: 150,
    step: 10,
  },
  heatRiseRate: {
    value: 36,
    type: 'number',
    label: 'Velocidad del Fuelle',
    group: 'Rules',
    min: 20,
    max: 60,
    step: 2,
  },
  heatCoolRate: {
    value: 11,
    type: 'number',
    label: 'Enfriamiento del Horno',
    group: 'Rules',
    min: 4,
    max: 22,
    step: 1,
  },
  anvilWindowScale: {
    value: 1.0,
    type: 'number',
    label: 'Ventana de Martilleo',
    group: 'Rules',
    min: 0.7,
    max: 1.5,
    step: 0.1,
  },
  grindSpeed: {
    value: 38,
    type: 'number',
    label: 'Velocidad de Afilado',
    group: 'Rules',
    min: 20,
    max: 70,
    step: 2,
  },
  overheatDamage: {
    value: 14,
    type: 'number',
    label: 'Daño por Sobrecalentamiento',
    group: 'Rules',
    min: 6,
    max: 28,
    step: 2,
  },
  enableCameraShake: {
    value: true,
    type: 'boolean',
    label: 'Vibración al Martillar',
    group: 'Rules',
  },

  // --- Controls ---
  touchDeadZone: {
    value: 0.15,
    type: 'number',
    label: 'Touch Dead Zone',
    group: 'CONTROLS',
  },
  touchSteerExpo: {
    value: 1.6,
    type: 'number',
    label: 'Touch Curve Expo',
    group: 'CONTROLS',
  },
  touchWindowBonus: {
    value: 0.045,
    type: 'number',
    label: 'Touch Timing Grace',
    group: 'CONTROLS',
  },

  // --- System ---
  targetFPS: {
    value: 60,
    type: 'number',
    label: 'Target FPS',
    group: 'SYSTEM',
  },
  stepMs: {
    value: 1000 / 60,
    type: 'number',
    label: 'Step MS',
    group: 'SYSTEM',
  },
  maxSubSteps: {
    value: 5,
    type: 'number',
    label: 'Max Sub Steps',
    group: 'SYSTEM',
  },

  // --- Audio ---
  defaultMusicVolume: {
    value: 0.22,
    type: 'number',
    label: 'Default Music Volume',
    group: 'AUDIO',
    min: 0,
    max: 1,
    step: 0.05,
  },
  defaultSfxVolume: {
    value: 0.65,
    type: 'number',
    label: 'Default SFX Volume',
    group: 'AUDIO',
    min: 0,
    max: 1,
    step: 0.05,
  },
  backgroundMusicUrl: {
    value:
      '',
    type: 'string',
    label: 'Background Music URL',
    group: 'Audio',
  },
};

// Merge customized config values if present (injected by Playground)
const {playgroundConfig} = globalThis as {
  playgroundConfig?: Record<string, unknown>;
};
if (playgroundConfig) {
  for (const [key, value] of Object.entries(playgroundConfig)) {
    if (key in CONFIG) {
      Object.assign(CONFIG[key as keyof typeof CONFIG], {value});
    }
  }
}

/** Type helper for reading values in game code. */
export type ConfigKey = keyof typeof CONFIG;

/**
 * Gets a configuration value by key.
 */
export function getConfig<K extends ConfigKey>(
  key: K,
): (typeof CONFIG)[K]['value'] {
  return CONFIG[key].value;
}

/** Optional presets for the game. */
export const PRESETS = {};

// ============================================================================
// SWORDSMITHING CATALOG & 5 ROYAL ORDERS
// ============================================================================

export const TOTAL_LEVELS = 5;

export const HEAT_SWEET_MIN = 65;
export const HEAT_SWEET_MAX = 86;
export const HEAT_DANGER_MIN = 93;

export const ALLOYS: readonly AlloyOption[] = [
  {
    id: 'iron',
    name: 'Hierro',
    color: '#7a828c',
    metalness: 0.78,
    roughness: 0.42,
    swatch: '#7a828c',
  },
  {
    id: 'steel',
    name: 'Acero',
    color: '#c2ccd6',
    metalness: 0.9,
    roughness: 0.24,
    swatch: '#c2ccd6',
  },
  {
    id: 'gold',
    name: 'Bronce Solar',
    color: '#e6b245',
    metalness: 0.92,
    roughness: 0.22,
    swatch: '#e6b245',
  },
  {
    id: 'silver',
    name: 'Plata Lunar',
    color: '#e5eef7',
    metalness: 0.96,
    roughness: 0.14,
    runeColor: '#67e8f9',
    swatch: '#dbeafe',
  },
  {
    id: 'obsidian',
    name: 'Obsidiana',
    color: '#2e253b',
    metalness: 0.85,
    roughness: 0.18,
    runeColor: '#ff7b29',
    swatch: '#4c3a6e',
  },
];

export const BLADE_SHAPES: readonly PartOption<BladeShapeId>[] = [
  {id: 'dagger', name: 'Daga'},
  {id: 'longsword', name: 'Espada'},
  {id: 'scimitar', name: 'Cimitarra'},
  {id: 'rapier', name: 'Estoque'},
  {id: 'greatsword', name: 'Mandoble'},
];

export const GUARDS: readonly PartOption<GuardId>[] = [
  {id: 'straight', name: 'Recta'},
  {id: 'cross', name: 'Cruzada'},
  {id: 'curved', name: 'Curva'},
  {id: 'winged', name: 'Alada'},
];

export const GRIPS: readonly PartOption<GripId>[] = [
  {id: 'leather', name: 'Cuero', color: '#6b3e26'},
  {id: 'oak', name: 'Roble', color: '#9c6631'},
  {id: 'crimson', name: 'Carmesí', color: '#9e1c2b'},
  {id: 'sapphire', name: 'Zafiro', color: '#1d4f8a'},
];

export const POMMELS: readonly PartOption<PommelId>[] = [
  {id: 'orb', name: 'Esfera'},
  {id: 'crown', name: 'Corona'},
  {id: 'gem', name: 'Gema'},
];

export const ROYAL_ORDERS: readonly RoyalOrder[] = [
  {
    level: 1,
    title: 'Daga de Explorador',
    client: 'Capitán de Exploradores',
    alloy: 'iron',
    blade: 'dagger',
    guard: 'straight',
    grip: 'leather',
    pommel: 'orb',
    anvilStrikes: 4,
    ringSpeed: 0.68,
    timeBonusSec: 0,
  },
  {
    level: 2,
    title: 'Espada de Guardia',
    client: 'Sargento de la Muralla',
    alloy: 'steel',
    blade: 'longsword',
    guard: 'cross',
    grip: 'oak',
    pommel: 'crown',
    anvilStrikes: 5,
    ringSpeed: 0.78,
    timeBonusSec: 5,
  },
  {
    level: 3,
    title: 'Cimitarra Solar',
    client: 'Emisario del Desierto',
    alloy: 'gold',
    blade: 'scimitar',
    guard: 'curved',
    grip: 'crimson',
    pommel: 'gem',
    anvilStrikes: 5,
    ringSpeed: 0.88,
    timeBonusSec: 10,
  },
  {
    level: 4,
    title: 'Estoque Lunar',
    client: 'Duelista de la Corte',
    alloy: 'silver',
    blade: 'rapier',
    guard: 'winged',
    grip: 'sapphire',
    pommel: 'gem',
    anvilStrikes: 6,
    ringSpeed: 0.96,
    timeBonusSec: 15,
  },
  {
    level: 5,
    title: 'Mandoble Real',
    client: 'Campeón del Reino',
    alloy: 'obsidian',
    blade: 'greatsword',
    guard: 'winged',
    grip: 'crimson',
    pommel: 'crown',
    anvilStrikes: 7,
    ringSpeed: 1.05,
    timeBonusSec: 20,
  },
];

export function getOrderForLevel(level: number): RoyalOrder {
  const idx = Math.max(0, Math.min(ROYAL_ORDERS.length - 1, Math.floor(level) - 1));
  return ROYAL_ORDERS[idx];
}

export function getAlloyOption(id: string): AlloyOption {
  return ALLOYS.find((a) => a.id === id) ?? ALLOYS[0];
}

export function getGripOption(id: string): PartOption<GripId> {
  return GRIPS.find((g) => g.id === id) ?? GRIPS[0];
}

export const STAGE_LABELS: Record<string, string> = {
  SMELT: '1. Fundición',
  ANVIL: '2. Yunque',
  QUENCH: '3. Templado',
  GRIND: '4. Afilado',
  ASSEMBLE: '5. Ensamblaje',
};

/** Background music tracks available for the game to use. */
export const AVAILABLE_MUSIC_TRACKS: readonly MusicTrack[] = [
  {
    name: 'tavern_tales',
    url: '',
    description:
      'Lively medieval folk dance with lute and hurdy-gurdy. Use this for medieval, tavern or kingdom games.',
  },
  {
    name: 'heroes_journey',
    url: '',
    description:
      'Uplifting orchestral adventure with horns, flute and harp. Use this for fantasy, RPG or exploration games.',
  },
  {
    name: 'meadow_morning',
    url: '',
    description:
      'Cozy acoustic folk with guitar, ukulele and glockenspiel. Use this for farming, life sim or crafting games.',
  },
  {
    name: 'titan_clash',
    url: '',
    description:
      'Epic, relentless orchestral battle music with war drums and brass. Use this for boss fights or intense final levels.',
  },
];
