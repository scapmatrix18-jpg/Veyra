/**
 * VERYA — Zero-API Solar & Season Resolver
 *
 * Computes local atmospheric signals with ZERO network calls.
 * All inputs come from the device clock, Intl time zone resolution,
 * and (optionally) user-opted-in coarse geolocation.
 *
 * The solar sunrise/sunset approximation is a compact NOAA-style equation.
 * The season/thermal resolvers are clearly typed as `source: 'heuristic'`
 * and never claim to be live sensor data.
 */

import type { ThemeId } from './themeRegistry';

/* ------------------------------------------------------------------ */
/* Helpers                                                            */
/* ------------------------------------------------------------------ */

const MINUTES_PER_DAY = 24 * 60;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function getDayOfYear(date: Date): number {
  const start = new Date(date.getFullYear(), 0, 0);
  const diff = date.getTime() - start.getTime();
  return Math.floor(diff / (1000 * 60 * 60 * 24));
}

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

function toDegrees(radians: number): number {
  return (radians * 180) / Math.PI;
}

/** IANA time zones that use the South Asian seasonal calendar. */
const SOUTH_ASIA_TIMEZONES = new Set([
  'Asia/Kolkata',
  'Asia/Colombo',
  'Asia/Dhaka',
  'Asia/Kathmandu',
  'Asia/Thimphu',
]);

/** IANA time zones clearly in the Southern Hemisphere. */
const SOUTHERN_HEMISPHERE_TIMEZONES = new Set([
  'Australia/Sydney',
  'Australia/Melbourne',
  'Australia/Brisbane',
  'Australia/Perth',
  'Australia/Adelaide',
  'Australia/Hobart',
  'Australia/Darwin',
  'Pacific/Auckland',
  'Pacific/Fiji',
  'Pacific/Guadalcanal',
  'Pacific/Noumea',
  'Pacific/Port_Moresby',
  'Asia/Jayapura',
  'Antarctica/Casey',
  'Antarctica/Davis',
  'Antarctica/Mawson',
  'Antarctica/Palmer',
  'Antarctica/Rothera',
  'America/Santiago',
  'America/Punta_Arenas',
  'America/Buenos_Aires',
  'America/Montevideo',
  'America/Sao_Paulo',
  'America/Argentina/Buenos_Aires',
  'Africa/Johannesburg',
  'Africa/Harare',
  'Africa/Maputo',
  'Africa/Windhoek',
  'Africa/Maseru',
  'Africa/Mbababane',
]);

function isSouthAsiaTimezone(timezone: string): boolean {
  return SOUTH_ASIA_TIMEZONES.has(timezone);
}

function isSouthernHemisphereTimezone(timezone: string): boolean {
  return SOUTHERN_HEMISPHERE_TIMEZONES.has(timezone);
}

/** Safe fallback latitude derived from the IANA time zone when geolocation is off. */
export function getLatitudeFromTimezone(timezone: string): number {
  // VEYRA's home market is Delhi NCR; default to ~28.6°N for Asia/Kolkata.
  if (timezone === 'Asia/Kolkata') return 28.6139;
  if (timezone === 'Asia/Colombo') return 6.9271;
  if (timezone === 'Asia/Dhaka') return 23.8103;
  if (timezone === 'Asia/Kathmandu') return 27.7172;
  if (timezone === 'Asia/Thimphu') return 27.4715;
  if (isSouthernHemisphereTimezone(timezone)) return -33.8688; // Sydney-ish default
  // Northern hemisphere default.
  return 40.7128; // New York-ish default
}

export function getLongitudeFromTimezone(timezone: string): number {
  if (timezone === 'Asia/Kolkata') return 77.2090;
  if (timezone === 'Asia/Colombo') return 79.8612;
  if (timezone === 'Asia/Dhaka') return 90.4125;
  if (timezone === 'Asia/Kathmandu') return 85.3240;
  if (timezone === 'Asia/Thimphu') return 89.6390;
  if (isSouthernHemisphereTimezone(timezone)) return 151.2093; // Sydney-ish
  return -74.006; // New York-ish default
}

/* ------------------------------------------------------------------ */
/* NOAA-style compact sunrise/sunset approximation                    */
/* ------------------------------------------------------------------ */

/**
 * Approximate sunrise and sunset times (in minutes from local midnight)
 * for a given date, latitude, and longitude using the NOAA algorithm.
 * Returns clamped values in [0, 1440]; polar day/night are handled.
 */
export function approximateSunriseSunset(
  date: Date,
  latitude: number,
  longitude: number,
): { sunrise: number; sunset: number } {
  const dayOfYear = getDayOfYear(date);
  const gamma = (2 * Math.PI / 365) * (dayOfYear - 1 + (date.getUTCHours() - 12) / 24);

  // Equation of time (minutes).
  const eqTime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));

  // Solar declination (radians).
  const declination =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);

  // Timezone: positive east of UTC.
  const tzHoursEast = -date.getTimezoneOffset() / 60;
  const timeOffset = eqTime + 4 * longitude - 60 * tzHoursEast;

  // Solar noon (minutes from local midnight).
  const solarNoon = 720 + timeOffset;

  // Hour angle for sunrise/sunset at zenith 90.833° (accounts for refraction + solar radius).
  const zenith = toRadians(90.833);
  const latRad = toRadians(latitude);
  const cosOmega =
    (Math.cos(zenith) -
      Math.sin(latRad) * Math.sin(declination)) /
    (Math.cos(latRad) * Math.cos(declination));

  let omega: number;
  if (cosOmega >= 1) {
    omega = 0; // Polar night: sun never rises.
  } else if (cosOmega <= -1) {
    omega = Math.PI; // Polar day: sun never sets.
  } else {
    omega = Math.acos(cosOmega);
  }

  const timeOffsetMinutes = 4 * toDegrees(omega); // 4 minutes per degree.

  const sunrise = clamp(solarNoon - timeOffsetMinutes, 0, MINUTES_PER_DAY);
  const sunset = clamp(solarNoon + timeOffsetMinutes, 0, MINUTES_PER_DAY);

  return { sunrise, sunset };
}

/* ------------------------------------------------------------------ */
/* Time-of-day phase                                                  */
/* ------------------------------------------------------------------ */

export type TimeOfDayPhase = 'dawn' | 'morning' | 'afternoon' | 'twilight' | 'night' | 'late_night';

export function getTimeOfDayPhase(
  date: Date,
  sunrise: number,
  sunset: number,
): TimeOfDayPhase {
  const minutes = date.getHours() * 60 + date.getMinutes();

  const dawnStart = Math.max(0, sunrise - 90); // 90 min before sunrise
  const dawnEnd = sunrise;
  const morningEnd = Math.min(sunrise + 240, 14 * 60); // sunrise + 4h, capped 14:00
  const twilightStart = Math.max(0, sunset - 60);
  const twilightEnd = Math.min(MINUTES_PER_DAY, sunset + 30);

  if (minutes >= dawnStart && minutes < dawnEnd) return 'dawn';
  if (minutes >= dawnEnd && minutes < morningEnd) return 'morning';
  if (minutes >= morningEnd && minutes < twilightStart) return 'afternoon';
  if (minutes >= twilightStart && minutes < twilightEnd) return 'twilight';
  if (minutes >= twilightEnd && minutes < MINUTES_PER_DAY) return 'night';
  return 'late_night'; // midnight to pre-dawn
}

/* ------------------------------------------------------------------ */
/* Season resolver                                                    */
/* ------------------------------------------------------------------ */

export type SeasonName = 'winter' | 'spring' | 'summer' | 'monsoon' | 'autumn';

/**
 * Meteorological season for South Asia (India calendar):
 *   Winter: Dec–Jan, Spring: Feb–Mar, Summer: Apr–Jun,
 *   Monsoon: Jul–Sep, Autumn: Oct–Nov
 */
function southAsiaSeason(month: number): SeasonName {
  // month is 0-indexed: 0=Jan ... 11=Dec
  if (month === 11 || month === 0) return 'winter'; // Dec, Jan
  if (month === 1 || month === 2) return 'spring'; // Feb, Mar
  if (month >= 3 && month <= 5) return 'summer'; // Apr, May, Jun
  if (month >= 6 && month <= 8) return 'monsoon'; // Jul, Aug, Sep
  return 'autumn'; // Oct, Nov
}

/** Northern hemisphere meteorological seasons. */
function northSeason(month: number): SeasonName {
  if (month === 11 || month === 0 || month === 1) return 'winter'; // Dec, Jan, Feb
  if (month >= 2 && month <= 4) return 'spring'; // Mar, Apr, May
  if (month >= 5 && month <= 7) return 'summer'; // Jun, Jul, Aug
  return 'autumn'; // Sep, Oct, Nov
}

/** Southern hemisphere meteorological seasons (flipped). */
function southSeason(month: number): SeasonName {
  if (month >= 5 && month <= 7) return 'winter'; // Jun, Jul, Aug
  if (month >= 8 && month <= 10) return 'spring'; // Sep, Oct, Nov
  if (month === 11 || month === 0 || month === 1) return 'summer'; // Dec, Jan, Feb
  return 'autumn'; // Mar, Apr, May
}

export function getSeason(
  date: Date,
  _timezone: string,
  hemisphere: 'north' | 'south',
  region: 'south-asia' | 'other',
): SeasonName {
  const month = date.getMonth();

  if (region === 'south-asia') return southAsiaSeason(month);
  if (hemisphere === 'south') return southSeason(month);
  return northSeason(month);
}

/* ------------------------------------------------------------------ */
/* Thermal band heuristic                                             */
/* ------------------------------------------------------------------ */

export type ThermalBand = 'cold' | 'cool' | 'mild' | 'warm' | 'hot' | 'humid';

export interface ThermalBandResult {
  band: ThermalBand;
  source: 'heuristic';
}

export function getThermalBand(
  season: SeasonName,
  timeOfDay: TimeOfDayPhase,
  _region: 'south-asia' | 'other',
): ThermalBandResult {
  // Monsoon is always humid regardless of time of day.
  if (season === 'monsoon') return { band: 'humid', source: 'heuristic' };

  if (season === 'winter') {
    if (timeOfDay === 'night' || timeOfDay === 'late_night')
      return { band: 'cold', source: 'heuristic' };
    return { band: 'cool', source: 'heuristic' };
  }

  if (season === 'autumn') {
    if (timeOfDay === 'morning') return { band: 'cool', source: 'heuristic' };
    return { band: 'mild', source: 'heuristic' };
  }

  if (season === 'spring') {
    if (timeOfDay === 'afternoon') return { band: 'warm', source: 'heuristic' };
    return { band: 'mild', source: 'heuristic' };
  }

  // Summer
  if (timeOfDay === 'afternoon') return { band: 'hot', source: 'heuristic' };
  return { band: 'warm', source: 'heuristic' };
}

/* ------------------------------------------------------------------ */
/* Signal aggregation                                                 */
/* ------------------------------------------------------------------ */

export type DataSource = 'Device clock' | 'Device + Local area';

export interface SolarSignals {
  date: Date;
  timezone: string;
  latitude: number;
  longitude: number;
  locationSource: 'timezone-fallback' | 'user-geolocation';
  hemisphere: 'north' | 'south';
  region: 'south-asia' | 'other';
  month: number;
  hour: number;
  sunrise: number;
  sunset: number;
  timeOfDay: TimeOfDayPhase;
  season: SeasonName;
  thermalBand: ThermalBand;
  thermalSource: 'heuristic';
  dataSource: DataSource;
}

export function resolveSignals(options?: {
  latitude?: number;
  longitude?: number;
}): SolarSignals {
  const date = new Date();
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const month = date.getMonth();
  const hour = date.getHours();

  let latitude: number;
  let longitude: number;
  let locationSource: 'timezone-fallback' | 'user-geolocation';

  if (options?.latitude != null && options?.longitude != null) {
    latitude = options.latitude;
    longitude = options.longitude;
    locationSource = 'user-geolocation';
  } else {
    latitude = getLatitudeFromTimezone(timezone);
    longitude = getLongitudeFromTimezone(timezone);
    locationSource = 'timezone-fallback';
  }

  const hemisphere = latitude >= 0 ? 'north' : 'south';
  const region = isSouthAsiaTimezone(timezone) ? 'south-asia' : 'other';

  const { sunrise, sunset } = approximateSunriseSunset(date, latitude, longitude);
  const timeOfDay = getTimeOfDayPhase(date, sunrise, sunset);
  const season = getSeason(date, timezone, hemisphere, region);
  const thermalBand = getThermalBand(season, timeOfDay, region).band;

  return {
    date,
    timezone,
    latitude,
    longitude,
    locationSource,
    hemisphere,
    region,
    month,
    hour,
    sunrise,
    sunset,
    timeOfDay,
    season,
    thermalBand,
    thermalSource: 'heuristic',
    dataSource: locationSource === 'user-geolocation' ? 'Device + Local area' : 'Device clock',
  };
}

/* ------------------------------------------------------------------ */
/* Auto theme resolver                                                */
/* ------------------------------------------------------------------ */

function seasonToTheme(season: SeasonName): ThemeId {
  switch (season) {
    case 'monsoon':
      return 'monsoon';
    case 'summer':
      return 'summer_solstice';
    case 'winter':
      return 'snow';
    case 'spring':
      return 'sakura';
    case 'autumn':
      return 'autumn_twilight';
  }
}

export interface AutoThemeResult {
  primaryTheme: ThemeId;
  secondaryTheme?: ThemeId;
  blendFactor: number;
  reason: string;
}

/**
 * Deterministic mapping from (season, timeOfDay, thermalBand) to a theme.
 * Pure function — no network, no side effects.
 */
export function resolveAutoTheme(signals: SolarSignals): AutoThemeResult {
  const { season, timeOfDay } = signals;

  // Late night always resolves to midnight starlight.
  if (timeOfDay === 'late_night') {
    return {
      primaryTheme: 'midnight_starlight',
      blendFactor: 0,
      reason: 'Late night — obsidian starlight',
    };
  }

  // Dawn / dusk: gentle blend toward the signature twilight theme.
  if (timeOfDay === 'dawn' || timeOfDay === 'twilight') {
    const seasonTheme = seasonToTheme(season);
    return {
      primaryTheme: 'sakura_snow_blend',
      secondaryTheme:
        seasonTheme === 'sakura_snow_blend' ? undefined : seasonTheme,
      blendFactor: 0.5,
      reason: 'Dawn/dusk twilight blend',
    };
  }

  // Season-based primary theme.
  const primaryTheme = seasonToTheme(season);

  let reason: string;
  switch (season) {
    case 'monsoon':
      reason = `Monsoon ${timeOfDay} — mist and rain`;
      break;
    case 'summer':
      reason =
        timeOfDay === 'afternoon'
          ? 'Peak summer afternoon — golden dust'
          : 'Summer — warm amber-gold';
      break;
    case 'winter':
      reason =
        timeOfDay === 'morning' || timeOfDay === 'afternoon'
          ? 'Winter daylight — crisp frost'
          : 'Winter evening — ice-blue calm';
      break;
    case 'spring':
      reason = 'Spring — cherry blossom drift';
      break;
    case 'autumn':
      reason = 'Autumn twilight — plum-copper leaves';
      break;
  }

  return {
    primaryTheme,
    blendFactor: 0,
    reason,
  };
}
