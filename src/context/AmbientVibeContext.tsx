/**
 * VERYA — Living Ambient Vibe Context
 *
 * Manages the Living, Cursor-Reactive, Zero-API Adaptive Atmosphere state:
 *   mode: 'auto' | LivingThemeId | 'off'
 *   activeTheme: resolved LivingThemeId (or 'off')
 *   resolvedContext: detected season / time phase / thermal band / source badge
 *   locationOptIn: opt-in geolocation status
 *   perfTier: device performance tier
 *   retention: ethical warm retention state (calm visits, mood, stamps)
 *   refreshNow(): force re-resolution
 *
 * Re-evaluates every 5 minutes and immediately on visibilitychange when
 * returning to the tab. Zero rapid polling.
 *
 * Backward compatible: legacy localStorage key 'veyra-ambient-vibe' values
 * ('auto' | 'sakura' | 'snow' | 'off') migrate seamlessly via aliases.
 */

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';

import {
  normalizeStoredLivingMode,
  type LivingThemeId,
  type LivingThemeMode,
} from '../theme/livingThemeRegistry';
import { livingThemeCssVar } from '../theme/livingThemeRegistry';
import {
  resolveSignals,
  resolveAutoTheme,
  type SolarSignals,
  type AutoThemeResult,
} from '../theme/livingSolarAndSeason';
import { detectDeviceCapabilities, type DeviceCapabilities } from '../theme/livingDeviceCapabilities';
import {
  buildLocationState,
  requestLocalLocation,
  clearCachedLocation,
  type LocationOptInState,
} from '../theme/livingLocationSignals';
import {
  getRetentionState,
  recordVisit,
  setPreferredMood,
  collectThemeStamp,
  advanceGreetingSeed,
  pickFreshGreeting,
  clearRetention,
  type RetentionState,
  type MoodId,
} from '../theme/livingRetentionStore';

const STORAGE_KEY = 'veyra-ambient-vibe';
const REEVALUATE_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes

export interface AmbientVibeContextValue {
  mode: LivingThemeMode;
  setMode: (mode: LivingThemeMode) => void;
  activeTheme: LivingThemeId | 'off';
  resolvedContext: SolarSignals | null;
  autoTheme: AutoThemeResult | null;
  perfTier: DeviceCapabilities;
  locationOptIn: LocationOptInState;
  retention: RetentionState;
  refreshNow: () => void;
  requestLocation: () => Promise<void>;
  clearLocation: () => void;
  pickGreeting: (themeId: LivingThemeId, timePhase: string, lang: 'EN' | 'HI') => string;
  selectMood: (moodId: MoodId | null) => void;
  stampTheme: (themeId: LivingThemeId) => void;
  clearRetention: () => void;
}

const AmbientVibeContext = createContext<AmbientVibeContextValue | null>(null);

function readStoredMode(): LivingThemeMode {
  if (typeof window === 'undefined') return 'auto';
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return normalizeStoredLivingMode(stored);
  } catch {
    return 'auto';
  }
}

function writeStoredMode(mode: LivingThemeMode): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    // Ambient mode remains usable when browser storage is unavailable.
  }
}

function vibeDatasetValue(mode: LivingThemeMode, activeTheme: LivingThemeId | 'off'): string {
  if (mode === 'off' || activeTheme === 'off') return 'off';
  return activeTheme;
}

export const AmbientVibeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [mode, setMode] = useState<LivingThemeMode>(readStoredMode);
  const [activeTheme, setActiveTheme] = useState<LivingThemeId | 'off'>(
    mode === 'off' ? 'off' : (mode === 'auto' ? 'sakura_whisper' : mode),
  );
  const [resolvedContext, setResolvedContext] = useState<SolarSignals | null>(null);
  const [autoTheme, setAutoTheme] = useState<AutoThemeResult | null>(null);
  const [perfTier, setPerfTier] = useState<DeviceCapabilities>(() =>
    detectDeviceCapabilities(),
  );
  const [locationOptIn, setLocationOptIn] = useState<LocationOptInState>(() =>
    buildLocationState(),
  );
  const [retention, setRetention] = useState<RetentionState>(() => getRetentionState());

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const resolveRef = useRef<(() => void) | null>(null);

  const applyThemeToRoot = useCallback(
    (themeId: LivingThemeId | 'off') => {
      if (typeof document === 'undefined') return;
      const root = document.documentElement;
      const vibe = vibeDatasetValue(mode, themeId);

      if (root.dataset.vibe) delete root.dataset.vibe;
      if (vibe !== 'off') {
        root.dataset.vibe = vibe;
      }

      if (themeId !== 'off') {
        const tokens = livingThemeCssVar(themeId);
        Object.entries(tokens).forEach(([key, value]) => {
          root.style.setProperty(key, value);
        });
      }
    },
    [mode],
  );

  const resolve = useCallback((): void => {
    const signals = resolveSignals();
    setResolvedContext(signals);

    let result: AutoThemeResult;
    let nextActive: LivingThemeId | 'off';

    if (mode === 'off') {
      result = {
        primaryTheme: 'frost_pearl',
        blendFactor: 0,
        reason: 'Ambience off',
        timePhase: signals.timeOfDay,
        season: signals.season,
        thermalBand: signals.thermalBand,
      };
      nextActive = 'off';
    } else if (mode === 'auto') {
      result = resolveAutoTheme(signals);
      nextActive = result.primaryTheme;
    } else {
      result = {
        primaryTheme: mode,
        blendFactor: 0,
        reason: `Manual override — ${mode}`,
        timePhase: signals.timeOfDay,
        season: signals.season,
        thermalBand: signals.thermalBand,
      };
      nextActive = mode;
    }

    setAutoTheme(result);
    setActiveTheme(nextActive);
    applyThemeToRoot(nextActive);
  }, [mode, applyThemeToRoot]);

  useEffect(() => {
    resolveRef.current = resolve;
  }, [resolve]);

  useEffect(() => {
    writeStoredMode(mode);
  }, [mode]);

  useEffect(() => {
    resolve();
    setPerfTier(detectDeviceCapabilities());
    setLocationOptIn(buildLocationState());
    setRetention(recordVisit());
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    timerRef.current = setInterval(resolve, REEVALUATE_INTERVAL_MS);

    const onVisibilityChange = (): void => {
      if (!document.hidden) {
        resolve();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [resolve]);

  const setModeSafe = useCallback((next: LivingThemeMode): void => {
    setMode(next);
    if (next === 'off') {
      setActiveTheme('off');
      applyThemeToRoot('off');
    } else if (next === 'auto') {
      resolve();
    } else {
      setActiveTheme(next);
      applyThemeToRoot(next);
    }
  }, [resolve, applyThemeToRoot]);

  const refreshNow = useCallback((): void => {
    resolve();
  }, [resolve]);

  const requestLocation = useCallback(async (): Promise<void> => {
    const location = await requestLocalLocation();
    setLocationOptIn(buildLocationState());
    if (location && mode === 'auto') {
      const signals = resolveSignals({
        latitude: location.latitude,
        longitude: location.longitude,
      });
      setResolvedContext(signals);
      const result = resolveAutoTheme(signals);
      setAutoTheme(result);
      setActiveTheme(result.primaryTheme);
      applyThemeToRoot(result.primaryTheme);
    }
  }, [mode, applyThemeToRoot]);

  const clearLocation = useCallback((): void => {
    clearCachedLocation();
    setLocationOptIn(buildLocationState());
    if (mode === 'auto') {
      resolve();
    }
  }, [mode, resolve]);

  const pickGreeting = useCallback(
    (themeId: LivingThemeId, timePhase: string, lang: 'EN' | 'HI'): string => {
      const nextSeed = advanceGreetingSeed();
      return pickFreshGreeting(themeId, timePhase, lang, nextSeed);
    },
    [],
  );

  const selectMood = useCallback((moodId: MoodId | null): void => {
    setRetention(setPreferredMood(moodId));
  }, []);

  const stampTheme = useCallback((themeId: LivingThemeId): void => {
    setRetention(collectThemeStamp(themeId));
  }, []);

  const clearRetentionFn = useCallback((): void => {
    clearRetention();
    setRetention(getRetentionState());
  }, []);

  const value: AmbientVibeContextValue = {
    mode,
    setMode: setModeSafe,
    activeTheme,
    resolvedContext,
    autoTheme,
    perfTier,
    locationOptIn,
    retention,
    refreshNow,
    requestLocation,
    clearLocation,
    pickGreeting,
    selectMood,
    stampTheme,
    clearRetention: clearRetentionFn,
  };

  return (
    <AmbientVibeContext.Provider value={value}>{children}</AmbientVibeContext.Provider>
  );
};

export function useAmbientVibe(): AmbientVibeContextValue {
  const context = useContext(AmbientVibeContext);
  if (!context) {
    throw new Error('useAmbientVibe must be used within AmbientVibeProvider');
  }
  return context;
}

export type { LivingThemeId, LivingThemeMode, MoodId };
