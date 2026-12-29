/**
 * VERYA — Location Signals & Pluggable Weather Adapter
 *
 * Geolocation is STRICTLY OPT-IN. No browser permission prompt is ever
 * triggered automatically on page load. Coarse coordinates are rounded to
 * ~11 km precision and NEVER transmitted over the network.
 *
 * The WeatherSignalAdapter interface is a clean contract so a future
 * native app sensor (Capacitor / React Native) or opt-in weather service
 * can supply real readings without refactoring the resolver or UI.
 */

export interface ExternalWeatherReading {
  temperatureC: number;
  condition: 'clear' | 'cloudy' | 'rain' | 'snow' | 'mist' | 'unknown';
  humidity?: number;
  /** ISO timestamp of the reading. */
  recordedAt: string;
  source: 'device-sensor' | 'weather-service' | 'manual';
}

/**
 * Pluggable weather signal adapter. Default NullWeatherAdapter returns null
 * so the engine runs entirely on device clock + season heuristics by default.
 */
export interface WeatherSignalAdapter {
  /** Returns a reading or null if unavailable. Never throws. */
  read(): Promise<ExternalWeatherReading | null>;
}

/** Default adapter: no external weather source wired by default. */
export class NullWeatherAdapter implements WeatherSignalAdapter {
  async read(): Promise<ExternalWeatherReading | null> {
    return null;
  }
}

const LOCATION_STORAGE_KEY = 'veyra-ambient-location';
const LOCATION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

interface CachedLocation {
  latitude: number;
  longitude: number;
  timestamp: number;
}

/**
 * Round coordinates to ~11 km privacy radius (1 decimal place ≈ 111 km,
 * 2 decimals ≈ 11 km). We use 1 decimal for stronger privacy.
 */
export function roundCoordinate(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Read cached coarse location from localStorage if still within TTL. */
export function readCachedLocation(): { latitude: number; longitude: number } | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LOCATION_STORAGE_KEY);
    if (!raw) return null;
    const cached: CachedLocation = JSON.parse(raw);
    if (!cached || typeof cached.latitude !== 'number' || typeof cached.longitude !== 'number') {
      return null;
    }
    if (Date.now() - cached.timestamp > LOCATION_TTL_MS) {
      window.localStorage.removeItem(LOCATION_STORAGE_KEY);
      return null;
    }
    return { latitude: cached.latitude, longitude: cached.longitude };
  } catch {
    return null;
  }
}

/** Clear cached location from localStorage. */
export function clearCachedLocation(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(LOCATION_STORAGE_KEY);
  } catch {
    // Storage unavailable — nothing to clear.
  }
}

/**
 * Opt-in geolocation request. Only call this when the user explicitly clicks
 * "Refine with approximate location". Returns coarse rounded coords or null.
 * Never throws; failures degrade silently to timezone fallback.
 */
export async function requestLocalLocation(): Promise<{
  latitude: number;
  longitude: number;
} | null> {
  if (typeof window === 'undefined' || !navigator.geolocation) {
    return null;
  }

  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords;
        const coarse = {
          latitude: roundCoordinate(latitude),
          longitude: roundCoordinate(longitude),
        };
        try {
          const cached: CachedLocation = {
            latitude: coarse.latitude,
            longitude: coarse.longitude,
            timestamp: Date.now(),
          };
          window.localStorage.setItem(LOCATION_STORAGE_KEY, JSON.stringify(cached));
        } catch {
          // Storage unavailable — still return the coarse coords.
        }
        resolve(coarse);
      },
      () => {
        resolve(null);
      },
      {
        enableHighAccuracy: false,
        timeout: 10000,
        maximumAge: 0, // Always request fresh; never cache raw precision.
      },
    );
  });
}

export interface LocationOptInState {
  enabled: boolean;
  hasCached: boolean;
  location: { latitude: number; longitude: number } | null;
  source: 'timezone-fallback' | 'user-geolocation';
}

export function buildLocationState(): LocationOptInState {
  const cached = readCachedLocation();
  return {
    enabled: Boolean(cached),
    hasCached: Boolean(cached),
    location: cached ?? null,
    source: cached ? 'user-geolocation' : 'timezone-fallback',
  };
}
