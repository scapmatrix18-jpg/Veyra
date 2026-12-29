/**
 * VERYA — Living Atmosphere Theme Registry
 *
 * 7 cohesive obsidian-glass themes for the cursor-reactive atmosphere engine.
 * All colors preserve VEYRA's calm luxury dark-twilight identity:
 * never garish neon, never blinding white backgrounds.
 *
 * Legacy aliases: 'sakura' -> 'sakura_whisper', 'snow' -> 'frost_pearl'.
 */

export type LivingThemeId =
  | 'sakura_whisper'
  | 'golden_honey'
  | 'lofi_rain_glass'
  | 'amber_dusk'
  | 'frost_pearl'
  | 'starlight_firefly'
  | 'twilight_duet';

export type LivingThemeMode = 'auto' | LivingThemeId | 'off';

export interface ThemeParticleProfile {
  kind: 'petal' | 'snow' | 'rain' | 'dust' | 'leaf' | 'star' | 'blend';
  colors: string[];
  baseCountDesktop: number;
  baseCountMobile: number;
  speedRange: [number, number];
  alphaScale: number;
}

export interface ThemeTokens {
  auraPrimary: string;
  auraSecondary: string;
  glassBorder: string;
  accentGlow: string;
  surfaceTint: string;
  textPrimary: string;
  textMuted: string;
}

export interface ThemeEntry {
  id: LivingThemeId;
  label: { EN: string; HI: string };
  glyph: string;
  season: 'winter' | 'spring' | 'summer' | 'monsoon' | 'autumn';
  tokens: ThemeTokens;
  particles: ThemeParticleProfile;
  greetingPool: { EN: string[]; HI: string[] };
}

/** Sakura Whisper — Spring / वसंत — Blossom pink aura + rotating sakura petals + soft blush ripple */
const SAKURA_WHISPER: ThemeEntry = {
  id: 'sakura_whisper',
  label: { EN: 'Sakura Whisper', HI: 'साकुरा फुसफुसाहट' },
  glyph: '🌸',
  season: 'spring',
  tokens: {
    auraPrimary: 'rgba(244, 114, 182, 0.14)',
    auraSecondary: 'rgba(255, 200, 221, 0.08)',
    glassBorder: 'rgba(255, 143, 177, 0.18)',
    accentGlow: 'rgba(244, 114, 182, 0.15)',
    surfaceTint: 'rgba(244, 114, 182, 0.03)',
    textPrimary: '#f8fafc',
    textMuted: '#b8aebf',
  },
  particles: {
    kind: 'petal',
    colors: ['#ff8fb1', '#ffc8dd', '#f472b6'],
    baseCountDesktop: 44,
    baseCountMobile: 20,
    speedRange: [12, 18],
    alphaScale: 0.58,
  },
  greetingPool: {
    EN: [
      'Morning light, soft as petals — shall we begin quietly?',
      'A gentle spring moment is waiting for you.',
      'Sakura whispers: a calm start to your day.',
    ],
    HI: [
      'सुबह की रोशनी, पंखुड़ियों जैसी नरम — क्या हम शांति से शुरू करें?',
      'वसंत का एक नरम पल आपका इंतज़ार कर रहा है।',
      'साकुरा फुसफुसाती है: दिन की शांत शुरुआत।',
    ],
  },
};

/** Golden Honey — Summer / गर्मी — Warm amber-rose gold aurora + floating sunlit dust motes */
const GOLDEN_HONEY: ThemeEntry = {
  id: 'golden_honey',
  label: { EN: 'Golden Honey', HI: 'सुनहरा शहद' },
  glyph: '☀️',
  season: 'summer',
  tokens: {
    auraPrimary: 'rgba(251, 191, 36, 0.12)',
    auraSecondary: 'rgba(245, 158, 113, 0.07)',
    glassBorder: 'rgba(251, 146, 60, 0.16)',
    accentGlow: 'rgba(251, 191, 36, 0.13)',
    surfaceTint: 'rgba(251, 191, 36, 0.025)',
    textPrimary: '#f8fafc',
    textMuted: '#b8aebf',
  },
  particles: {
    kind: 'dust',
    colors: ['#fbbf24', '#f59e0b', '#fdba74'],
    baseCountDesktop: 36,
    baseCountMobile: 16,
    speedRange: [6, 10],
    alphaScale: 0.42,
  },
  greetingPool: {
    EN: [
      'Golden afternoon warmth is here — time for a slow coffee.',
      'Sunlit dust motes dancing in the light.',
      'Summer hums: a warm, unhurried moment.',
    ],
    HI: [
      'सुनहरी दोपहर की गर्माहट यहाँ है — धीमी कॉफ़ी का समय।',
      'रोशनी में तैरती सुनहरी धूल के कण।',
      'गर्मी गुनगुनाती है: एक गर्म, अधीर ना पल।',
    ],
  },
};

/** Lofi Rain Glass — Monsoon / बरसात — Deep teal-indigo mist + rain streaks + splash halos */
const LOFI_RAIN_GLASS: ThemeEntry = {
  id: 'lofi_rain_glass',
  label: { EN: 'Lofi Rain Glass', HI: 'लोफ़ी बारिश कांच' },
  glyph: '🌧️',
  season: 'monsoon',
  tokens: {
    auraPrimary: 'rgba(59, 130, 246, 0.10)',
    auraSecondary: 'rgba(79, 70, 229, 0.06)',
    glassBorder: 'rgba(96, 165, 250, 0.16)',
    accentGlow: 'rgba(59, 130, 246, 0.11)',
    surfaceTint: 'rgba(59, 130, 246, 0.02)',
    textPrimary: '#f8fafc',
    textMuted: '#b8aebf',
  },
  particles: {
    kind: 'rain',
    colors: ['#60a5fa', '#3b82f6', '#93c5fd'],
    baseCountDesktop: 52,
    baseCountMobile: 24,
    speedRange: [20, 32],
    alphaScale: 0.5,
  },
  greetingPool: {
    EN: [
      'Rain taps the glass — perfect for quiet coffee and good talk.',
      'A misty monsoon moment, soft and close.',
      'Lo-fi rain: the world slows down just for you.',
    ],
    HI: [
      'बारिश कांच पर थपथपाती है — शांत कॉफ़ी और अच्छी बातचीत के लिए सही।',
      'बरसात का एक धुंधला पल, नरम और करीब।',
      'लो-फ़ी बारिश: दुनिया आपके लिए धीमी हो जाती है।',
    ],
  },
};

/** Amber Dusk — Autumn / शरद — Plum-copper twilight mesh + drifting golden-copper leaves */
const AMBER_DUSK: ThemeEntry = {
  id: 'amber_dusk',
  label: { EN: 'Amber Dusk', HI: 'अंबर साँझ' },
  glyph: '🍁',
  season: 'autumn',
  tokens: {
    auraPrimary: 'rgba(168, 85, 247, 0.11)',
    auraSecondary: 'rgba(217, 119, 6, 0.07)',
    glassBorder: 'rgba(192, 132, 95, 0.17)',
    accentGlow: 'rgba(168, 85, 247, 0.12)',
    surfaceTint: 'rgba(168, 85, 247, 0.025)',
    textPrimary: '#f8fafc',
    textMuted: '#b8aebf',
  },
  particles: {
    kind: 'leaf',
    colors: ['#a855f7', '#d97706', '#c0845f'],
    baseCountDesktop: 34,
    baseCountMobile: 16,
    speedRange: [10, 16],
    alphaScale: 0.5,
  },
  greetingPool: {
    EN: [
      'Copper dusk is settling — a lovely time for an evening walk.',
      'Plum-twilight glow: the day bows out gently.',
      'Amber dusk: warm hues, soft conversations.',
    ],
    HI: [
      'ताँबे जैसी साँझ छा रही है — शाम की सैर के लिए एक प्यारा समय।',
      'बैंगनी-साँझ की चमक: दिन नरमी से विदा लेता है।',
      'अंबर साँझ: गर्म रंग, नरम बातचीत।',
    ],
  },
};

/** Frost Pearl — Winter / सर्दी — Ice-blue / pearl frost aurora + delicate snowflakes */
const FROST_PEARL: ThemeEntry = {
  id: 'frost_pearl',
  label: { EN: 'Frost Pearl', HI: 'पाला मोती' },
  glyph: '❄️',
  season: 'winter',
  tokens: {
    auraPrimary: 'rgba(147, 197, 253, 0.12)',
    auraSecondary: 'rgba(219, 234, 254, 0.08)',
    glassBorder: 'rgba(147, 197, 253, 0.18)',
    accentGlow: 'rgba(147, 197, 253, 0.14)',
    surfaceTint: 'rgba(147, 197, 253, 0.025)',
    textPrimary: '#f8fafc',
    textMuted: '#b8aebf',
  },
  particles: {
    kind: 'snow',
    colors: ['#ffffff', '#dbeafe', '#93c5fd'],
    baseCountDesktop: 44,
    baseCountMobile: 20,
    speedRange: [10, 16],
    alphaScale: 0.58,
  },
  greetingPool: {
    EN: [
      'Crisp winter stillness — wrapped in quiet, warm inside.',
      'Frost pearls drift: the world holds its breath.',
      'Winter calm: a soft, icy lullaby.',
    ],
    HI: [
      'सर्दी की कुरकुरी खामोशी — चुप में लिपटा, अंदर गर्माहट।',
      'पाले के मोती तैरते हैं: दुनिया साँस रोकती है।',
      'सर्दी की शांति: एक नरम, बर्फीली लोरी।',
    ],
  },
};

/** Starlight Firefly — Late Night (10 PM–4:30 AM) — Deep obsidian violet-silver + bioluminescent fireflies */
const STARLIGHT_FIREFLY: ThemeEntry = {
  id: 'starlight_firefly',
  label: { EN: 'Starlight Firefly', HI: 'तारांकित जुगनू' },
  glyph: '✦',
  season: 'winter',
  tokens: {
    auraPrimary: 'rgba(124, 58, 237, 0.08)',
    auraSecondary: 'rgba(168, 85, 247, 0.05)',
    glassBorder: 'rgba(196, 181, 253, 0.14)',
    accentGlow: 'rgba(124, 58, 237, 0.09)',
    surfaceTint: 'rgba(124, 58, 237, 0.015)',
    textPrimary: '#f8fafc',
    textMuted: '#b8aebf',
  },
  particles: {
    kind: 'star',
    colors: ['#c4b5fd', '#a78bfa', '#e9d5ff'],
    baseCountDesktop: 40,
    baseCountMobile: 18,
    speedRange: [2, 6],
    alphaScale: 0.45,
  },
  greetingPool: {
    EN: [
      'Late night stillness — fireflies blink their quiet hello.',
      'Obsidian sky, silver stars: rest is nearby.',
      'Starlight hums: a soft, late-night lullaby.',
    ],
    HI: [
      'रात की गहरी खामोशी — जुगनू चुपके से नमस्ते कहते हैं।',
      'ओब्सिडियन आकाश, चांदी के तारे: आराम करीब है।',
      'तारांकित रोशनी गुनगुनाती है: एक नरम, रात की लोरी।',
    ],
  },
};

/** Twilight Duet — Dawn/Dusk Signature 桜 • 雪 — living crossfade between Sakura & Snow */
const TWILIGHT_DUET: ThemeEntry = {
  id: 'twilight_duet',
  label: { EN: 'Twilight Duet', HI: 'संध्या दोहा' },
  glyph: '🌸❄️',
  season: 'spring',
  tokens: {
    auraPrimary: 'rgba(201, 150, 206, 0.10)',
    auraSecondary: 'rgba(179, 202, 241, 0.07)',
    glassBorder: 'rgba(220, 206, 234, 0.18)',
    accentGlow: 'rgba(197, 183, 236, 0.11)',
    surfaceTint: 'rgba(201, 150, 206, 0.025)',
    textPrimary: '#f8fafc',
    textMuted: '#b8aebf',
  },
  particles: {
    kind: 'blend',
    colors: ['#ff8fb1', '#ffffff', '#ffc8dd', '#dbeafe'],
    baseCountDesktop: 48,
    baseCountMobile: 22,
    speedRange: [10, 16],
    alphaScale: 0.5,
  },
  greetingPool: {
    EN: [
      'Dawn blush meets frost hush — the day turns softly.',
      'Sakura and snow hold hands at twilight.',
      'Twilight duet: a quiet in-between moment, just for you.',
    ],
    HI: [
      'सुबह का लाली पाले की खामोशी से मिलता है — दिन नरमी से मुड़ता है।',
      'साकुरा और बर्फ़ साँझ पर हाथ मिलाते हैं।',
      'संध्या दोहा: एक चुप, बीच का पल, सिर्फ़ आपके लिए।',
    ],
  },
};

export const LIVING_THEME_REGISTRY: ReadonlyArray<ThemeEntry> = [
  SAKURA_WHISPER,
  GOLDEN_HONEY,
  LOFI_RAIN_GLASS,
  AMBER_DUSK,
  FROST_PEARL,
  STARLIGHT_FIREFLY,
  TWILIGHT_DUET,
];

export const LIVING_THEME_BY_ID: ReadonlyMap<LivingThemeId, ThemeEntry> = new Map(
  LIVING_THEME_REGISTRY.map((t) => [t.id, t]),
);

/** Legacy theme id aliases -> new living theme ids. */
export const LEGACY_THEME_ALIASES: ReadonlyMap<string, LivingThemeId> = new Map([
  ['sakura', 'sakura_whisper'],
  ['snow', 'frost_pearl'],
]);

export const VALID_LIVING_STORAGE_VALUES: ReadonlySet<string> = new Set([
  'auto',
  'off',
  ...LIVING_THEME_REGISTRY.map((t) => t.id),
]);

export function normalizeStoredLivingMode(raw: string | null): LivingThemeMode {
  if (!raw) return 'auto';
  const trimmed = raw.trim();
  // Resolve legacy alias first.
  const alias = LEGACY_THEME_ALIASES.get(trimmed);
  if (alias) return alias;
  if (VALID_LIVING_STORAGE_VALUES.has(trimmed)) {
    return trimmed as LivingThemeMode;
  }
  return 'auto';
}

export function livingThemeCssVar(themeId: LivingThemeId): Record<string, string> {
  const theme = LIVING_THEME_BY_ID.get(themeId);
  if (!theme) return {};
  return {
    '--veyra-aura-primary': theme.tokens.auraPrimary,
    '--veyra-aura-secondary': theme.tokens.auraSecondary,
    '--veyra-glass-border': theme.tokens.glassBorder,
    '--veyra-accent-glow': theme.tokens.accentGlow,
    '--veyra-surface-tint': theme.tokens.surfaceTint,
    '--veyra-text-primary': theme.tokens.textPrimary,
    '--veyra-text-muted': theme.tokens.textMuted,
  };
}

