/**
 * VERYA — Living Location Signals & Pluggable Weather Adapter
 *
 * Geolocation is STRICTLY OPT-IN. No browser permission prompt is ever
 * triggered automatically on page load. Coarse coordinates are rounded to
 * ~11 km precision and NEVER transmitted over the network.
 */

export interface ExternalWeatherReading {
  temperatureC: number;
  condition: 'clear' | 'cloudy' | 'rain' | 'snow' | 'mist' | 'unknown';
  humidity?: number;
  recordedAt: string;
  source: 'device-sensor' | 'weather-service' | 'manual';
}

export interface WeatherSignalAdapter {
  read(): Promise<ExternalWeatherReading | null>;
}

export class NullWeatherAdapter implements WeatherSignalAdapter {
  async read(): Promise<ExternalWeatherReading | null> {
    return null;
  }
}

const LOCATION_STORAGE_KEY = 'veyra-living-location';
const LOCATION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

interface CachedLocation {
  latitude: number;
  longitude: number;
  timestamp: number;
}

export function roundCoordinate(value: number): number {
  return Math.round(value * 10) / 10;
}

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

export function clearCachedLocation(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(LOCATION_STORAGE_KEY);
  } catch {
    // Storage unavailable — nothing to clear.
  }
}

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
          // Storage unavailable — still return coarse coords.
        }
        resolve(coarse);
      },
      () => resolve(null),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 0 },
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
