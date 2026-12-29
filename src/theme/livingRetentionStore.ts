/**
 * VERYA — Ethical Warm Retention Store
 *
 * Minimal, non-PII local delight state. Everything stays in localStorage,
 * guarded with try/catch. No shaming, no fake urgency, no guilt copy.
 *
 * Tracked:
 *   - lastVisitDate (ISO date string)
 *   - distinctDaysVisitedThisMonth (max 31, no reset penalty)
 *   - preferredMoodId
 *   - collectedThemeStamps[] (experience a theme -> collect its stamp)
 *   - greetingSeed (rotates greeting selection across sessions)
 */

const STORAGE_KEY = 'veyra-living-retention';

export type MoodId = 'quiet_coffee' | 'evening_walk' | 'books_talk' | 'surprise_me';

export type LivingThemeId =
  | 'sakura_whisper'
  | 'golden_honey'
  | 'lofi_rain_glass'
  | 'amber_dusk'
  | 'frost_pearl'
  | 'starlight_firefly'
  | 'twilight_duet';

export interface RetentionState {
  lastVisitDate: string | null;
  distinctDaysVisitedThisMonth: number;
  preferredMoodId: MoodId | null;
  collectedThemeStamps: LivingThemeId[];
  greetingSeed: number;
}

interface RawRetentionState {
  lastVisitDate?: string | null;
  distinctDaysVisitedThisMonth?: number;
  preferredMoodId?: MoodId | null;
  collectedThemeStamps?: unknown[];
  greetingSeed?: unknown;
}

const VALID_THEME_STAMPS: ReadonlySet<LivingThemeId> = new Set([
  'sakura_whisper', 'golden_honey', 'lofi_rain_glass', 'amber_dusk',
  'frost_pearl', 'starlight_firefly', 'twilight_duet',
]);

const VALID_MOOD_IDS: ReadonlySet<MoodId> = new Set([
  'quiet_coffee', 'evening_walk', 'books_talk', 'surprise_me',
]);

function readRaw(): RawRetentionState {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed: RawRetentionState = JSON.parse(raw);
    return parsed;
  } catch {
    return {};
  }
}

function writeRaw(state: RawRetentionState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage unavailable — retention stays in memory only.
  }
}

export function getRetentionState(): RetentionState {
  const raw = readRaw();
  const stamps = Array.isArray(raw.collectedThemeStamps)
    ? raw.collectedThemeStamps.filter((s): s is LivingThemeId =>
        VALID_THEME_STAMPS.has(s as LivingThemeId),
      )
    : [];
  return {
    lastVisitDate: typeof raw.lastVisitDate === 'string' ? raw.lastVisitDate : null,
    distinctDaysVisitedThisMonth: typeof raw.distinctDaysVisitedThisMonth === 'number'
      ? clamp(raw.distinctDaysVisitedThisMonth, 0, 31)
      : 0,
    preferredMoodId:
      typeof raw.preferredMoodId === 'string' &&
      VALID_MOOD_IDS.has(raw.preferredMoodId as MoodId)
        ? raw.preferredMoodId
        : null,
    collectedThemeStamps: [...new Set(stamps)],
    greetingSeed: typeof raw.greetingSeed === 'number' ? raw.greetingSeed : 0,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function recordVisit(): RetentionState {
  const state = getRetentionState();
  const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD

  let nextDistinct = state.distinctDaysVisitedThisMonth;
  if (state.lastVisitDate !== today) {
    // New distinct day — count it, capped at 31 (no shaming reset penalty).
    nextDistinct = clamp(state.distinctDaysVisitedThisMonth + 1, 0, 31);
  }

  const next: RawRetentionState = {
    ...state,
    lastVisitDate: today,
    distinctDaysVisitedThisMonth: nextDistinct,
  };
  writeRaw(next);

  return {
    lastVisitDate: today,
    distinctDaysVisitedThisMonth: nextDistinct,
    preferredMoodId: state.preferredMoodId,
    collectedThemeStamps: state.collectedThemeStamps,
    greetingSeed: state.greetingSeed,
  };
}

export function setPreferredMood(moodId: MoodId | null): RetentionState {
  const state = getRetentionState();
  const valid =
    moodId === null || VALID_MOOD_IDS.has(moodId);
  const next: RawRetentionState = {
    ...state,
    preferredMoodId: valid ? moodId : null,
  };
  writeRaw(next);
  return { ...state, preferredMoodId: valid ? moodId : null };
}

export function collectThemeStamp(themeId: LivingThemeId): RetentionState {
  const state = getRetentionState();
  if (VALID_THEME_STAMPS.has(themeId) && !state.collectedThemeStamps.includes(themeId)) {
    const next: RawRetentionState = {
      ...state,
      collectedThemeStamps: [...state.collectedThemeStamps, themeId],
    };
    writeRaw(next);
    return {
      ...state,
      collectedThemeStamps: [...state.collectedThemeStamps, themeId],
    };
  }
  return state;
}

export function advanceGreetingSeed(): number {
  const state = getRetentionState();
  const nextSeed = (state.greetingSeed + 1) % 1000;
  writeRaw({ ...state, greetingSeed: nextSeed });
  return nextSeed;
}

export function clearRetention(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // no-op
  }
}

/**
 * Pick a fresh, poetic greeting for the current theme/time phase/lang.
 * Deterministic rotation via greetingSeed; never manipulative pressure.
 */
const GREETINGS: Record<
  LivingThemeId,
  { EN: string[]; HI: string[] }
> = {
  sakura_whisper: {
    EN: [
      'Morning light, soft as petals — shall we begin quietly?',
      'Sakura whispers: a calm start to your day.',
      'A gentle spring moment is waiting for you.',
    ],
    HI: [
      'सुबह की रोशनी, पंखुड़ियों जैसी नरम — क्या हम शांति से शुरू करें?',
      'साकुरा फुसफुसाती है: दिन की शांत शुरुआत।',
      'वसंत का एक नरम पल आपका इंतज़ार कर रहा है।',
    ],
  },
  golden_honey: {
    EN: [
      'Golden afternoon warmth is here — time for a slow coffee.',
      'Summer hums: a warm, unhurried moment.',
      'Sunlit dust motes dancing in the light.',
    ],
    HI: [
      'सुनहरी दोपहर की गर्माहट यहाँ है — धीमी कॉफ़ी का समय।',
      'गर्मी गुनगुनाती है: एक गर्म, अधीर ना पल।',
      'रोशनी में तैरती सुनहरी धूल के कण।',
    ],
  },
  lofi_rain_glass: {
    EN: [
      'Rain taps the glass — perfect for quiet coffee and good talk.',
      'Lo-fi rain: the world slows down just for you.',
      'A misty monsoon moment, soft and close.',
    ],
    HI: [
      'बारिश कांच पर थपथपाती है — शांत कॉफ़ी और अच्छी बातचीत के लिए सही।',
      'लो-फ़ी बारिश: दुनिया आपके लिए धीमी हो जाती है।',
      'बरसात का एक धुंधला पल, नरम और करीब।',
    ],
  },
  amber_dusk: {
    EN: [
      'Copper dusk is settling — a lovely time for an evening walk.',
      'Amber dusk: warm hues, soft conversations.',
      'Plum-twilight glow: the day bows out gently.',
    ],
    HI: [
      'ताँबे जैसी साँझ छा रही है — शाम की सैर के लिए एक प्यारा समय।',
      'अंबर साँझ: गर्म रंग, नरम बातचीत।',
      'बैंगनी-साँझ की चमक: दिन नरमी से विदा लेता है।',
    ],
  },
  frost_pearl: {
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
  starlight_firefly: {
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
  twilight_duet: {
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

export function pickFreshGreeting(
  themeId: LivingThemeId,
  timePhase: string,
  lang: 'EN' | 'HI',
  seed: number,
): string {
  const pool = GREETINGS[themeId]?.[lang] || GREETINGS.sakura_whisper[lang];
  if (!pool || pool.length === 0) return '';
  // Use time phase + seed to rotate gently but deterministically.
  const phaseIndex =
    timePhase === 'dawn' || timePhase === 'twilight' ? 2 :
    timePhase === 'late_night' ? 1 : 0;
  const index = (seed + phaseIndex) % pool.length;
  return pool[index];
}
