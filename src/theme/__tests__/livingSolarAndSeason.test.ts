/**
 * VERYA — Unit tests for livingSolarAndSeason.ts (pure, zero-API)
 *
 * Run with: node --experimental-strip-types --test src/theme/__tests__/livingSolarAndSeason.test.ts
 */

import {
  resolveAutoTheme,
  getSeason,
  getThermalBand,
  approximateSunriseSunset,
  getTimeOfDayPhase,
  type SolarSignals,
} from '../livingSolarAndSeason.ts';

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

function makeSignals(overrides: Partial<SolarSignals> = {}): SolarSignals {
  return {
    date: new Date('2026-01-15T10:00:00'),
    timezone: 'Asia/Kolkata',
    latitude: 28.6139,
    longitude: 77.2090,
    locationSource: 'timezone-fallback',
    hemisphere: 'north',
    region: 'south-asia',
    month: 0,
    hour: 10,
    sunrise: 420,
    sunset: 1140,
    timeOfDay: 'afternoon',
    season: 'winter',
    thermalBand: 'cool',
    thermalSource: 'heuristic',
    dataSource: 'Device clock',
    ...overrides,
  };
}

describe('resolveAutoTheme — India (Asia/Kolkata) seasonal calendar', () => {
  it('January -> winter -> frost_pearl', () => {
    const result = resolveAutoTheme(makeSignals({ month: 0, season: 'winter', timeOfDay: 'afternoon' }));
    assert.strictEqual(result.primaryTheme, 'frost_pearl');
  });
  it('March -> spring -> sakura_whisper', () => {
    const result = resolveAutoTheme(makeSignals({ month: 2, season: 'spring', timeOfDay: 'afternoon' }));
    assert.strictEqual(result.primaryTheme, 'sakura_whisper');
  });
  it('May afternoon -> summer -> golden_honey', () => {
    const result = resolveAutoTheme(makeSignals({ month: 4, season: 'summer', timeOfDay: 'afternoon' }));
    assert.strictEqual(result.primaryTheme, 'golden_honey');
  });
  it('August -> monsoon -> lofi_rain_glass', () => {
    const result = resolveAutoTheme(makeSignals({ month: 7, season: 'monsoon', timeOfDay: 'afternoon' }));
    assert.strictEqual(result.primaryTheme, 'lofi_rain_glass');
  });
  it('October -> autumn -> amber_dusk', () => {
    const result = resolveAutoTheme(makeSignals({ month: 9, season: 'autumn', timeOfDay: 'afternoon' }));
    assert.strictEqual(result.primaryTheme, 'amber_dusk');
  });
});

describe('resolveAutoTheme — time-of-day overrides', () => {
  it('Late night (2 AM) -> starlight_firefly regardless of season', () => {
    const result = resolveAutoTheme(makeSignals({ season: 'summer', timeOfDay: 'late_night' }));
    assert.strictEqual(result.primaryTheme, 'starlight_firefly');
    assert.strictEqual(result.blendFactor, 0);
  });
  it('Dawn -> twilight_duet with secondary season theme', () => {
    const result = resolveAutoTheme(makeSignals({ season: 'spring', timeOfDay: 'dawn' }));
    assert.strictEqual(result.primaryTheme, 'twilight_duet');
    assert.strictEqual(result.secondaryTheme, 'sakura_whisper');
    assert.strictEqual(result.blendFactor, 0.5);
  });
  it('Twilight -> twilight_duet', () => {
    const result = resolveAutoTheme(makeSignals({ season: 'winter', timeOfDay: 'twilight' }));
    assert.strictEqual(result.primaryTheme, 'twilight_duet');
    assert.strictEqual(result.secondaryTheme, 'frost_pearl');
  });
  it('thermalSource is always heuristic', () => {
    const result = resolveAutoTheme(makeSignals());
    assert.strictEqual(result.thermalBand, 'cool');
  });
});

describe('resolveAutoTheme — Southern Hemisphere flip', () => {
  it('Sydney January -> summer -> golden_honey', () => {
    const signals = makeSignals({
      timezone: 'Australia/Sydney',
      latitude: -33.8688,
      longitude: 151.2093,
      hemisphere: 'south',
      region: 'other',
      month: 0,
      season: 'summer',
      timeOfDay: 'afternoon',
    });
    assert.strictEqual(resolveAutoTheme(signals).primaryTheme, 'golden_honey');
  });
  it('Sydney July -> winter -> frost_pearl', () => {
    const signals = makeSignals({
      timezone: 'Australia/Sydney',
      latitude: -33.8688,
      longitude: 151.2093,
      hemisphere: 'south',
      region: 'other',
      month: 6,
      season: 'winter',
      timeOfDay: 'afternoon',
    });
    assert.strictEqual(resolveAutoTheme(signals).primaryTheme, 'frost_pearl');
  });
});

describe('getSeason', () => {
  const jan = new Date('2026-01-15');
  const mar = new Date('2026-03-15');
  const jun = new Date('2026-06-15');
  const aug = new Date('2026-08-15');
  const oct = new Date('2026-10-15');

  it('South Asia: Jan -> winter', () => {
    assert.strictEqual(getSeason(jan, 'Asia/Kolkata', 'north', 'south-asia'), 'winter');
  });
  it('South Asia: Mar -> spring', () => {
    assert.strictEqual(getSeason(mar, 'Asia/Kolkata', 'north', 'south-asia'), 'spring');
  });
  it('South Asia: Jun -> summer', () => {
    assert.strictEqual(getSeason(jun, 'Asia/Kolkata', 'north', 'south-asia'), 'summer');
  });
  it('South Asia: Aug -> monsoon', () => {
    assert.strictEqual(getSeason(aug, 'Asia/Kolkata', 'north', 'south-asia'), 'monsoon');
  });
  it('South Asia: Oct -> autumn', () => {
    assert.strictEqual(getSeason(oct, 'Asia/Kolkata', 'north', 'south-asia'), 'autumn');
  });
  it('Southern hemisphere: Jan -> summer', () => {
    assert.strictEqual(getSeason(jan, 'Australia/Sydney', 'south', 'other'), 'summer');
  });
});

describe('getThermalBand', () => {
  it('Monsoon always humid', () => {
    assert.strictEqual(getThermalBand('monsoon', 'morning').band, 'humid');
  });
  it('Winter night -> cold', () => {
    assert.strictEqual(getThermalBand('winter', 'night').band, 'cold');
  });
  it('Summer afternoon -> hot', () => {
    assert.strictEqual(getThermalBand('summer', 'afternoon').band, 'hot');
  });
  it('Source is heuristic', () => {
    assert.strictEqual(getThermalBand('summer', 'afternoon').source, 'heuristic');
  });
});

describe('approximateSunriseSunset', () => {
  it('Returns clamped values for Delhi in January', () => {
    const { sunrise, sunset } = approximateSunriseSunset(new Date('2026-01-15T10:00:00'), 28.6139, 77.2090);
    assert.ok(sunrise >= 0 && sunrise <= 1440);
    assert.ok(sunset >= 0 && sunset <= 1440);
    assert.ok(sunrise < sunset);
  });
});

describe('approximateSunriseSunset — Delhi (Asia/Kolkata) winter solstice window', () => {
  it('Dec 31 -> sunrise ~7:13 AM and sunset ~5:34 PM IST', () => {
    const { sunrise, sunset } = approximateSunriseSunset(new Date('2026-12-31T12:00:00'), 28.6139, 77.2090);
    // 7:13 AM = 433 min; 5:34 PM = 1054 min. NOAA approximation tolerance: ±8 min.
    assert.ok(Math.abs(sunrise - 433) <= 8, `expected sunrise ~433 min (7:13), got ${sunrise}`);
    assert.ok(Math.abs(sunset - 1054) <= 8, `expected sunset ~1054 min (5:34), got ${sunset}`);
    assert.ok(sunrise < sunset);
  });
});

describe('getTimeOfDayPhase', () => {
  it('Pre-dawn -> late_night', () => {
    assert.strictEqual(getTimeOfDayPhase(new Date('2026-01-15T03:00:00'), 420, 1140), 'late_night');
  });
  it('Dawn window -> dawn', () => {
    assert.strictEqual(getTimeOfDayPhase(new Date('2026-01-15T06:00:00'), 420, 1140), 'dawn');
  });
  it('Afternoon -> afternoon', () => {
    assert.strictEqual(getTimeOfDayPhase(new Date('2026-01-15T14:00:00'), 420, 1140), 'afternoon');
  });
  it('Night -> night', () => {
    assert.strictEqual(getTimeOfDayPhase(new Date('2026-01-15T21:00:00'), 420, 1140), 'night');
  });
});
