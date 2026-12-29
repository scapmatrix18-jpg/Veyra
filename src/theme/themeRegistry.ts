/**
 * VERYA — Zero-API Adaptive Seasonal Theme Engine
 * Theme Registry: 7 cohesive obsidian-glass themes.
 *
 * All colors preserve VEYRA's calm luxury dark-twilight identity:
 * never garish neon, never blinding white backgrounds.
 */

export type ThemeId =
  | 'sakura'
  | 'summer_solstice'
  | 'monsoon'
  | 'autumn_twilight'
  | 'snow'
  | 'midnight_starlight'
  | 'sakura_snow_blend';

export type ThemeMode = 'auto' | ThemeId | 'off';

export interface ThemeParticleProfile {
  /** Particle primitive to render. */
  kind: 'petal' | 'snow' | 'rain' | 'dust' | 'leaf' | 'star' | 'blend';
  /** Base particle colors (alpha is applied per-particle at draw time). */
  colors: string[];
  /** Particle count for desktop viewports. */
  baseCountDesktop: number;
  /** Particle count for mobile viewports (< 768px). */
  baseCountMobile: number;
  /** Speed range (px per second, normalized by viewport dimension). */
  speedRange: [number, number];
  /** Global alpha multiplier applied to every particle of this theme. */
  alphaScale: number;
}

export interface ThemeTokens {
  auraPrimary: string;    // CSS color value for --veyra-aura-primary
  auraSecondary: string;  // CSS color value for --veyra-aura-secondary
  glassBorder: string;    // CSS color value for --veyra-glass-border
  accentGlow: string;     // CSS color value for --veyra-accent-glow
  surfaceTint: string;    // Subtle surface tint for glass cards
}

export interface ThemeEntry {
  id: ThemeId;
  /** Bilingual labels for the switcher UI. */
  label: { EN: string; HI: string };
  /** Single glyph/icon used in the switcher popover. */
  glyph: string;
  /** Canonical season this theme belongs to (for auto-resolver reasoning). */
  season: 'winter' | 'spring' | 'summer' | 'monsoon' | 'autumn';
  tokens: ThemeTokens;
  particles: ThemeParticleProfile;
}

/** Sakura — Spring / वसंत — Blossom pink petals + soft rose aura */
const SAKURA: ThemeEntry = {
  id: 'sakura',
  label: { EN: 'Sakura', HI: 'साकुरा' },
  glyph: '🌸',
  season: 'spring',
  tokens: {
    auraPrimary: 'rgba(244, 114, 182, 0.14)',
    auraSecondary: 'rgba(255, 200, 221, 0.08)',
    glassBorder: 'rgba(255, 143, 177, 0.18)',
    accentGlow: 'rgba(244, 114, 182, 0.15)',
    surfaceTint: 'rgba(244, 114, 182, 0.03)',
  },
  particles: {
    kind: 'petal',
    colors: ['#ff8fb1', '#ffc8dd', '#f472b6'],
    baseCountDesktop: 44,
    baseCountMobile: 20,
    speedRange: [12, 18],
    alphaScale: 0.58,
  },
};

/** Summer Solstice — Summer / गर्मी — Warm amber-rose gold aura + slow golden dust motes */
const SUMMER_SOLSTICE: ThemeEntry = {
  id: 'summer_solstice',
  label: { EN: 'Summer Solstice', HI: 'ग्रीष्मकाल' },
  glyph: '☀️',
  season: 'summer',
  tokens: {
    auraPrimary: 'rgba(251, 191, 36, 0.12)',
    auraSecondary: 'rgba(245, 158, 113, 0.07)',
    glassBorder: 'rgba(251, 146, 60, 0.16)',
    accentGlow: 'rgba(251, 191, 36, 0.13)',
    surfaceTint: 'rgba(251, 191, 36, 0.025)',
  },
  particles: {
    kind: 'dust',
    colors: ['#fbbf24', '#f59e0b', '#fdba74'],
    baseCountDesktop: 36,
    baseCountMobile: 16,
    speedRange: [6, 10],
    alphaScale: 0.42,
  },
};

/** Monsoon — Monsoon / बरसात — Deep teal-indigo mist + angled rain streaks + mist drift */
const MONSOON: ThemeEntry = {
  id: 'monsoon',
  label: { EN: 'Monsoon', HI: 'मानसून' },
  glyph: '🌧️',
  season: 'monsoon',
  tokens: {
    auraPrimary: 'rgba(59, 130, 246, 0.10)',
    auraSecondary: 'rgba(79, 70, 229, 0.06)',
    glassBorder: 'rgba(96, 165, 250, 0.16)',
    accentGlow: 'rgba(59, 130, 246, 0.11)',
    surfaceTint: 'rgba(59, 130, 246, 0.02)',
  },
  particles: {
    kind: 'rain',
    colors: ['#60a5fa', '#3b82f6', '#93c5fd'],
    baseCountDesktop: 52,
    baseCountMobile: 24,
    speedRange: [20, 32],
    alphaScale: 0.5,
  },
};

/** Autumn Twilight — Autumn / शरद — Plum-copper aura + drifting golden-copper leaves */
const AUTUMN_TWILIGHT: ThemeEntry = {
  id: 'autumn_twilight',
  label: { EN: 'Autumn Twilight', HI: 'शरद ऋतु' },
  glyph: '🍁',
  season: 'autumn',
  tokens: {
    auraPrimary: 'rgba(168, 85, 247, 0.11)',
    auraSecondary: 'rgba(217, 119, 6, 0.07)',
    glassBorder: 'rgba(192, 132, 95, 0.17)',
    accentGlow: 'rgba(168, 85, 247, 0.12)',
    surfaceTint: 'rgba(168, 85, 247, 0.025)',
  },
  particles: {
    kind: 'leaf',
    colors: ['#a855f7', '#d97706', '#c0845f'],
    baseCountDesktop: 34,
    baseCountMobile: 16,
    speedRange: [10, 16],
    alphaScale: 0.5,
  },
};

/** Snow — Winter / सर्दी — Ice-blue / pearl frost aura + lightweight crisp snowflakes */
const SNOW: ThemeEntry = {
  id: 'snow',
  label: { EN: 'Snow', HI: 'बर्फ़' },
  glyph: '❄️',
  season: 'winter',
  tokens: {
    auraPrimary: 'rgba(147, 197, 253, 0.12)',
    auraSecondary: 'rgba(219, 234, 254, 0.08)',
    glassBorder: 'rgba(147, 197, 253, 0.18)',
    accentGlow: 'rgba(147, 197, 253, 0.14)',
    surfaceTint: 'rgba(147, 197, 253, 0.025)',
  },
  particles: {
    kind: 'snow',
    colors: ['#ffffff', '#dbeafe', '#93c5fd'],
    baseCountDesktop: 44,
    baseCountMobile: 20,
    speedRange: [10, 16],
    alphaScale: 0.58,
  },
};

/** Midnight Starlight — Late Night — Deep obsidian violet-silver + twinkling stars/fireflies */
const MIDNIGHT_STARLIGHT: ThemeEntry = {
  id: 'midnight_starlight',
  label: { EN: 'Midnight Starlight', HI: 'मध्यरात्रि तारांकित' },
  glyph: '✦',
  season: 'winter',
  tokens: {
    auraPrimary: 'rgba(124, 58, 237, 0.08)',
    auraSecondary: 'rgba(168, 85, 247, 0.05)',
    glassBorder: 'rgba(196, 181, 253, 0.14)',
    accentGlow: 'rgba(124, 58, 237, 0.09)',
    surfaceTint: 'rgba(124, 58, 237, 0.015)',
  },
  particles: {
    kind: 'star',
    colors: ['#c4b5fd', '#a78bfa', '#e9d5ff'],
    baseCountDesktop: 40,
    baseCountMobile: 18,
    speedRange: [2, 6],
    alphaScale: 0.45,
  },
};

/** Sakura Snow Blend — Signature Twilight Blend 桜 • 雪 — dawn/dusk crossfade */
const SAKURA_SNO_BLEND: ThemeEntry = {
  id: 'sakura_snow_blend',
  label: { EN: 'Sakura × Snow', HI: 'साकुरा × बर्फ़' },
  glyph: '🌸❄️',
  season: 'spring',
  tokens: {
    auraPrimary: 'rgba(201, 150, 206, 0.10)',
    auraSecondary: 'rgba(179, 202, 241, 0.07)',
    glassBorder: 'rgba(220, 206, 234, 0.18)',
    accentGlow: 'rgba(197, 183, 236, 0.11)',
    surfaceTint: 'rgba(201, 150, 206, 0.025)',
  },
  particles: {
    kind: 'blend',
    colors: ['#ff8fb1', '#ffffff', '#ffc8dd', '#dbeafe'],
    baseCountDesktop: 48,
    baseCountMobile: 22,
    speedRange: [10, 16],
    alphaScale: 0.5,
  },
};

export const THEME_REGISTRY: ReadonlyArray<ThemeEntry> = [
  SAKURA,
  SUMMER_SOLSTICE,
  MONSOON,
  AUTUMN_TWILIGHT,
  SNOW,
  MIDNIGHT_STARLIGHT,
  SAKURA_SNO_BLEND,
];

export const THEME_BY_ID: ReadonlyMap<ThemeId, ThemeEntry> = new Map(
  THEME_REGISTRY.map((t) => [t.id, t]),
);

export const LEGACY_MODE_VALUES: ReadonlySet<string> = new Set([
  'auto',
  'sakura',
  'snow',
  'off',
]);

/** All valid storage values, including new theme ids. */
export const VALID_STORAGE_VALUES: ReadonlySet<string> = new Set([
  'auto',
  'off',
  ...THEME_REGISTRY.map((t) => t.id),
]);

/**
 * Resolve a stored/local mode value to a valid ThemeMode.
 * Legacy values ('sakura', 'snow', 'off', 'auto') migrate transparently.
 * Any corrupted/unknown value falls back to 'auto'.
 */
export function normalizeStoredMode(raw: string | null): ThemeMode {
  if (!raw) return 'auto';
  const trimmed = raw.trim();
  if (VALID_STORAGE_VALUES.has(trimmed)) {
    return trimmed as ThemeMode;
  }
  return 'auto';
}

export function themeCssVar(themeId: ThemeId): Record<string, string> {
  const theme = THEME_BY_ID.get(themeId);
  if (!theme) return {};
  return {
    '--veyra-aura-primary': theme.tokens.auraPrimary,
    '--veyra-aura-secondary': theme.tokens.auraSecondary,
    '--veyra-glass-border': theme.tokens.glassBorder,
    '--veyra-accent-glow': theme.tokens.accentGlow,
    '--veyra-surface-tint': theme.tokens.surfaceTint,
  };
}
