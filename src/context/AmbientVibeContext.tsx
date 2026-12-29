/**
 * VERYA — Ambient Vibe Context (Upgraded)
 *
 * Manages the Zero-API adaptive atmosphere engine state:
 *   mode: 'auto' | ThemeId | 'off'
 *   activeTheme: resolved ThemeId (or 'off')
 *   resolvedContext: detected season / time phase / thermal band / source badge
 *   locationOptIn: opt-in geolocation status
 *   perfTier: device performance tier
 *   refreshNow(): force re-resolution
 *
 * Re-evaluates every 5 minutes and immediately on visibilitychange when
 * returning to the tab. Zero rapid polling.
 *
 * Backward compatible: legacy localStorage key 'veyra-ambient-vibe' values
 * ('auto' | 'sakura' | 'snow' | 'off') migrate seamlessly.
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
  normalizeStoredMode,
  type ThemeId,
  type ThemeMode,
} from '../theme/themeRegistry';
import { themeCssVar } from '../theme/themeRegistry';
import {
  resolveSignals,
  resolveAutoTheme,
  type SolarSignals,
  type AutoThemeResult,
} from '../theme/solarAndSeason';
import { detectDeviceCapabilities, type DeviceCapabilities } from '../theme/deviceCapabilities';
import {
  buildLocationState,
  requestLocalLocation,
  clearCachedLocation,
  type LocationOptInState,
} from '../theme/locationSignals';

const STORAGE_KEY = 'veyra-ambient-vibe';
const REEVALUATE_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes

export interface AmbientVibeContextValue {
  /** User-facing mode: 'auto' | ThemeId | 'off'. */
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
  /** Currently resolved theme id (or 'off'). */
  activeTheme: ThemeId | 'off';
  /** Last resolved atmospheric signals. */
  resolvedContext: SolarSignals | null;
  /** Last auto-theme resolution result. */
  autoTheme: AutoThemeResult | null;
  /** Device performance tier. */
  perfTier: DeviceCapabilities;
  /** Location opt-in state. */
  locationOptIn: LocationOptInState;
  /** Force a re-resolution of season/time/theme. */
  refreshNow: () => void;
  /** Request coarse location (opt-in only). */
  requestLocation: () => Promise<void>;
  /** Clear cached location. */
  clearLocation: () => void;
}

const AmbientVibeContext = createContext<AmbientVibeContextValue | null>(null);

function readStoredMode(): ThemeMode {
  if (typeof window === 'undefined') return 'auto';
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return normalizeStoredMode(stored);
  } catch {
    return 'auto';
  }
}

function writeStoredMode(mode: ThemeMode): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    // Ambient mode remains usable when browser storage is unavailable.
  }
}

/**
 * Map the resolved theme to the dataset.vibe value used by CSS.
 * 'off' -> 'off'; everything else -> theme id (used as data-vibe attribute).
 */
function vibeDatasetValue(mode: ThemeMode, activeTheme: ThemeId | 'off'): string {
  if (mode === 'off' || activeTheme === 'off') return 'off';
  return activeTheme;
}

export const AmbientVibeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [mode, setMode] = useState<ThemeMode>(readStoredMode);
  const [activeTheme, setActiveTheme] = useState<ThemeId | 'off'>(
    mode === 'off' ? 'off' : (mode as ThemeId),
  );
  const [resolvedContext, setResolvedContext] = useState<SolarSignals | null>(null);
  const [autoTheme, setAutoTheme] = useState<AutoThemeResult | null>(null);
  const [perfTier, setPerfTier] = useState<DeviceCapabilities>(() =>
    detectDeviceCapabilities(),
  );
  const [locationOptIn, setLocationOptIn] = useState<LocationOptInState>(() =>
    buildLocationState(),
  );

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const resolveRef = useRef<(() => void) | null>(null);

  /** Apply CSS custom properties + data-vibe attribute to the document root. */
  const applyThemeToRoot = useCallback(
    (themeId: ThemeId | 'off') => {
      if (typeof document === 'undefined') return;
      const root = document.documentElement;
      const vibe = vibeDatasetValue(mode, themeId);

      // Clear previous data-vibe.
      if (root.dataset.vibe) delete root.dataset.vibe;
      if (vibe !== 'off') {
        root.dataset.vibe = vibe;
      }

      // Apply CSS custom properties for the active theme (unless off).
      if (themeId !== 'off') {
        const tokens = themeCssVar(themeId);
        Object.entries(tokens).forEach(([key, value]) => {
          root.style.setProperty(key, value);
        });
      }
    },
    [mode],
  );

  /** Full signal resolution + theme application. */
  const resolve = useCallback((): void => {
    const signals = resolveSignals();
    setResolvedContext(signals);

    let result: AutoThemeResult;
    let nextActive: ThemeId | 'off';

    if (mode === 'off') {
      result = { primaryTheme: 'snow', blendFactor: 0, reason: 'Ambience off' };
      nextActive = 'off';
    } else if (mode === 'auto') {
      result = resolveAutoTheme(signals);
      nextActive = result.primaryTheme;
    } else {
      // Explicit theme override.
      result = {
        primaryTheme: mode,
        blendFactor: 0,
        reason: `Manual override — ${mode}`,
      };
      nextActive = mode;
    }

    setAutoTheme(result);
    setActiveTheme(nextActive);
    applyThemeToRoot(nextActive);
  }, [mode, applyThemeToRoot]);

  // Store latest resolver for the interval timer.
  useEffect(() => {
    resolveRef.current = resolve;
  }, [resolve]);

  // Persist mode to localStorage on change.
  useEffect(() => {
    writeStoredMode(mode);
  }, [mode]);

  // Initial resolution + device capabilities.
  useEffect(() => {
    resolve();
    setPerfTier(detectDeviceCapabilities());
    setLocationOptIn(buildLocationState());
  }, []);

  // Re-evaluate every 5 minutes.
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

  const setModeSafe = useCallback((next: ThemeMode): void => {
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
      // Re-resolve with user-provided coordinates.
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

  const value: AmbientVibeContextValue = {
    mode,
    setMode: setModeSafe,
    activeTheme,
    resolvedContext,
    autoTheme,
    perfTier,
    locationOptIn,
    refreshNow,
    requestLocation,
    clearLocation,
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
