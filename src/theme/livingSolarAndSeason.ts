/**
 * VERYA — Living Zero-API Solar & Season Resolver
 *
 * Computes local atmospheric signals with ZERO network calls.
 * Time zone & device clock only; optional coarse geolocation for refinement.
 * Solar approximation is a compact NOAA-style equation.
 */

import type { LivingThemeId } from './livingThemeRegistry';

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

const SOUTH_ASIA_TIMEZONES = new Set([
  'Asia/Kolkata',
  'Asia/Colombo',
  'Asia/Dhaka',
  'Asia/Kathmandu',
  'Asia/Thimphu',
]);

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
]);

function isSouthAsiaTimezone(timezone: string): boolean {
  return SOUTH_ASIA_TIMEZONES.has(timezone);
}

function isSouthernHemisphereTimezone(timezone: string): boolean {
  return SOUTHERN_HEMISPHERE_TIMEZONES.has(timezone);
}

export function getLatitudeFromTimezone(timezone: string): number {
  if (timezone === 'Asia/Kolkata') return 28.6139;
  if (timezone === 'Asia/Colombo') return 6.9271;
  if (timezone === 'Asia/Dhaka') return 23.8103;
  if (timezone === 'Asia/Kathmandu') return 27.7172;
  if (timezone === 'Asia/Thimphu') return 27.4715;
  if (isSouthernHemisphereTimezone(timezone)) return -33.8688;
  return 40.7128;
}

export function getLongitudeFromTimezone(timezone: string): number {
  if (timezone === 'Asia/Kolkata') return 77.2090;
  if (timezone === 'Asia/Colombo') return 79.8612;
  if (timezone === 'Asia/Dhaka') return 90.4125;
  if (timezone === 'Asia/Kathmandu') return 85.3240;
  if (timezone === 'Asia/Thimphu') return 89.6390;
  if (isSouthernHemisphereTimezone(timezone)) return 151.2093;
  return -74.006;
}

export function approximateSunriseSunset(
  date: Date,
  latitude: number,
  longitude: number,
): { sunrise: number; sunset: number } {
  const dayOfYear = getDayOfYear(date);
  const gamma = (2 * Math.PI / 365) * (dayOfYear - 1 + (date.getUTCHours() - 12) / 24);

  const eqTime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));

  const declination =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);

  const tzHoursEast = -date.getTimezoneOffset() / 60;
  const timeOffset = eqTime + 4 * longitude - 60 * tzHoursEast;
  // NOAA convention: solar noon = 720 - timeOffset (minutes from midnight,
  // local time). 720 + timeOffset was the sign bug.
  const solarNoon = 720 - timeOffset;

  const zenith = toRadians(90.833);
  const latRad = toRadians(latitude);
  const cosOmega =
    (Math.cos(zenith) -
      Math.sin(latRad) * Math.sin(declination)) /
    (Math.cos(latRad) * Math.cos(declination));

  let omega: number;
  if (cosOmega >= 1) omega = 0;
  else if (cosOmega <= -1) omega = Math.PI;
  else omega = Math.acos(cosOmega);

  const timeOffsetMinutes = 4 * toDegrees(omega);
  const sunrise = clamp(solarNoon - timeOffsetMinutes, 0, MINUTES_PER_DAY);
  const sunset = clamp(solarNoon + timeOffsetMinutes, 0, MINUTES_PER_DAY);
  return { sunrise, sunset };
}

export type TimeOfDayPhase = 'dawn' | 'morning' | 'afternoon' | 'twilight' | 'night' | 'late_night';

export function getTimeOfDayPhase(
  date: Date,
  sunrise: number,
  sunset: number,
): TimeOfDayPhase {
  const minutes = date.getHours() * 60 + date.getMinutes();
  const dawnStart = Math.max(0, sunrise - 90);
  const dawnEnd = sunrise;
  const morningEnd = Math.min(sunrise + 240, 14 * 60);
  const twilightStart = Math.max(0, sunset - 60);
  const twilightEnd = Math.min(MINUTES_PER_DAY, sunset + 30);

  if (minutes >= dawnStart && minutes < dawnEnd) return 'dawn';
  if (minutes >= dawnEnd && minutes < morningEnd) return 'morning';
  if (minutes >= morningEnd && minutes < twilightStart) return 'afternoon';
  if (minutes >= twilightStart && minutes < twilightEnd) return 'twilight';
  if (minutes >= twilightEnd && minutes < MINUTES_PER_DAY) return 'night';
  return 'late_night';
}

export type SeasonName = 'winter' | 'spring' | 'summer' | 'monsoon' | 'autumn';

function southAsiaSeason(month: number): SeasonName {
  if (month === 11 || month === 0) return 'winter';
  if (month === 1 || month === 2) return 'spring';
  if (month >= 3 && month <= 5) return 'summer';
  if (month >= 6 && month <= 8) return 'monsoon';
  return 'autumn';
}

function northSeason(month: number): SeasonName {
  if (month === 11 || month === 0 || month === 1) return 'winter';
  if (month >= 2 && month <= 4) return 'spring';
  if (month >= 5 && month <= 7) return 'summer';
  return 'autumn';
}

function southSeason(month: number): SeasonName {
  if (month >= 5 && month <= 7) return 'winter';
  if (month >= 8 && month <= 10) return 'spring';
  if (month === 11 || month === 0 || month === 1) return 'summer';
  return 'autumn';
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

export type ThermalBand = 'cold' | 'cool' | 'mild' | 'warm' | 'hot' | 'humid';

export interface ThermalBandResult {
  band: ThermalBand;
  source: 'heuristic';
}

export function getThermalBand(
  season: SeasonName,
  timeOfDay: TimeOfDayPhase,
): ThermalBandResult {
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
  if (timeOfDay === 'afternoon') return { band: 'hot', source: 'heuristic' };
  return { band: 'warm', source: 'heuristic' };
}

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
  const thermalBand = getThermalBand(season, timeOfDay).band;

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

export interface AutoThemeResult {
  primaryTheme: LivingThemeId;
  secondaryTheme?: LivingThemeId;
  blendFactor: number;
  reason: string;
  timePhase: TimeOfDayPhase;
  season: SeasonName;
  thermalBand: ThermalBand;
}

function seasonToTheme(season: SeasonName): LivingThemeId {
  switch (season) {
    case 'monsoon': return 'lofi_rain_glass';
    case 'summer': return 'golden_honey';
    case 'winter': return 'frost_pearl';
    case 'spring': return 'sakura_whisper';
    case 'autumn': return 'amber_dusk';
  }
}

/**
 * Deterministic mapping from signals to living theme.
 */
export function resolveAutoTheme(signals: SolarSignals): AutoThemeResult {
  const { season, timeOfDay } = signals;

  if (timeOfDay === 'late_night') {
    return {
      primaryTheme: 'starlight_firefly',
      blendFactor: 0,
      reason: 'Late night — obsidian starlight',
      timePhase: 'late_night',
      season,
      thermalBand: signals.thermalBand,
    };
  }

  if (timeOfDay === 'dawn' || timeOfDay === 'twilight') {
    const seasonTheme = seasonToTheme(season);
    return {
      primaryTheme: 'twilight_duet',
      secondaryTheme:
        seasonTheme === 'twilight_duet' ? undefined : seasonTheme,
      blendFactor: 0.5,
      reason: 'Dawn/dusk twilight duet',
      timePhase: timeOfDay,
      season,
      thermalBand: signals.thermalBand,
    };
  }

  const primaryTheme = seasonToTheme(season);

  let reason: string;
  switch (season) {
    case 'monsoon':
      reason = `Monsoon ${timeOfDay} — mist and rain`;
      break;
    case 'summer':
      reason =
        timeOfDay === 'afternoon'
          ? 'Peak summer afternoon — golden honey'
          : 'Summer — warm amber-gold';
      break;
    case 'winter':
      reason =
        timeOfDay === 'morning' || timeOfDay === 'afternoon'
          ? 'Winter daylight — crisp frost'
          : 'Winter evening — ice-blue calm';
      break;
    case 'spring':
      reason = 'Spring — cherry blossom whisper';
      break;
    case 'autumn':
      reason = 'Autumn twilight — plum-copper leaves';
      break;
  }

  return {
    primaryTheme,
    blendFactor: 0,
    reason,
    timePhase: timeOfDay,
    season,
    thermalBand: signals.thermalBand,
  };
}
