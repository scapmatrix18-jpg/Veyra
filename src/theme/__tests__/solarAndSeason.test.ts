/**
 * VERYA — Unit tests for solarAndSeason.ts (pure, zero-API)
 *
 * Run with: node --experimental-strip-types --test src/theme/__tests__/solarAndSeason.test.ts
 */

import {
  resolveAutoTheme,
  getSeason,
  getThermalBand,
  approximateSunriseSunset,
  getTimeOfDayPhase,
  type SolarSignals,
} from '../solarAndSeason.ts';

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

/* ------------------------------------------------------------------ */
/* Helpers                                                            */
/* ------------------------------------------------------------------ */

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
    sunrise: 420, // 7:00 AM
    sunset: 1140, // 7:00 PM
    timeOfDay: 'afternoon',
    season: 'winter',
    thermalBand: 'cool',
    thermalSource: 'heuristic',
    dataSource: 'Device clock',
    ...overrides,
  };
}

/* ------------------------------------------------------------------ */
/* resolveAutoTheme                                                   */
/* ------------------------------------------------------------------ */

describe('resolveAutoTheme — India (Asia/Kolkata) seasonal calendar', () => {
  it('January -> winter -> snow', () => {
    const signals = makeSignals({ month: 0, season: 'winter', timeOfDay: 'afternoon' });
    const result = resolveAutoTheme(signals);
    assert.strictEqual(result.primaryTheme, 'snow');
    assert.strictEqual(result.blendFactor, 0);
  });

  it('March -> spring -> sakura', () => {
    const signals = makeSignals({ month: 2, season: 'spring', timeOfDay: 'afternoon' });
    const result = resolveAutoTheme(signals);
    assert.strictEqual(result.primaryTheme, 'sakura');
  });

  it('May afternoon -> summer -> summer_solstice', () => {
    const signals = makeSignals({
      month: 4,
      season: 'summer',
      timeOfDay: 'afternoon',
    });
    const result = resolveAutoTheme(signals);
    assert.strictEqual(result.primaryTheme, 'summer_solstice');
  });

  it('August -> monsoon -> monsoon', () => {
    const signals = makeSignals({ month: 7, season: 'monsoon', timeOfDay: 'afternoon' });
    const result = resolveAutoTheme(signals);
    assert.strictEqual(result.primaryTheme, 'monsoon');
  });

  it('October -> autumn -> autumn_twilight', () => {
    const signals = makeSignals({ month: 9, season: 'autumn', timeOfDay: 'afternoon' });
    const result = resolveAutoTheme(signals);
    assert.strictEqual(result.primaryTheme, 'autumn_twilight');
  });
});

describe('resolveAutoTheme — time-of-day overrides', () => {
  it('Late night (2:00 AM) -> midnight_starlight regardless of season', () => {
    const signals = makeSignals({
      season: 'summer',
      timeOfDay: 'late_night',
    });
    const result = resolveAutoTheme(signals);
    assert.strictEqual(result.primaryTheme, 'midnight_starlight');
    assert.strictEqual(result.blendFactor, 0);
    assert.strictEqual(result.reason.includes('Late night'), true);
  });

  it('Dawn -> sakura_snow_blend with secondary season theme', () => {
    const signals = makeSignals({
      season: 'spring',
      timeOfDay: 'dawn',
    });
    const result = resolveAutoTheme(signals);
    assert.strictEqual(result.primaryTheme, 'sakura_snow_blend');
    assert.strictEqual(result.secondaryTheme, 'sakura');
    assert.strictEqual(result.blendFactor, 0.5);
  });

  it('Twilight -> sakura_snow_blend', () => {
    const signals = makeSignals({
      season: 'winter',
      timeOfDay: 'twilight',
    });
    const result = resolveAutoTheme(signals);
    assert.strictEqual(result.primaryTheme, 'sakura_snow_blend');
    assert.strictEqual(result.secondaryTheme, 'snow');
  });
});

describe('resolveAutoTheme — Southern Hemisphere flip', () => {
  it('Australia/Sydney in January (month 0) -> summer', () => {
    // Southern hemisphere: Jan is summer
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
    const result = resolveAutoTheme(signals);
    assert.strictEqual(result.primaryTheme, 'summer_solstice');
  });

  it('Australia/Sydney in July (month 6) -> winter -> snow', () => {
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
    const result = resolveAutoTheme(signals);
    assert.strictEqual(result.primaryTheme, 'snow');
  });
});

/* ------------------------------------------------------------------ */
/* getSeason                                                          */
/* ------------------------------------------------------------------ */

describe('getSeason', () => {
  const jan = new Date('2026-01-15');
  const mar = new Date('2026-03-15');
  const may = new Date('2026-05-15');
  const jun = new Date('2026-06-15');
  const aug = new Date('2026-08-15');
  const oct = new Date('2026-10-15');
  const dec = new Date('2026-12-15');

  it('South Asia: Jan -> winter', () => {
    assert.strictEqual(getSeason(jan, 'Asia/Kolkata', 'north', 'south-asia'), 'winter');
  });
  it('South Asia: Mar -> spring', () => {
    assert.strictEqual(getSeason(mar, 'Asia/Kolkata', 'north', 'south-asia'), 'spring');
  });
  it('South Asia: May -> summer', () => {
    assert.strictEqual(getSeason(may, 'Asia/Kolkata', 'north', 'south-asia'), 'summer');
  });
  it('South Asia: Aug -> monsoon', () => {
    assert.strictEqual(getSeason(aug, 'Asia/Kolkata', 'north', 'south-asia'), 'monsoon');
  });
  it('South Asia: Oct -> autumn', () => {
    assert.strictEqual(getSeason(oct, 'Asia/Kolkata', 'north', 'south-asia'), 'autumn');
  });
  it('South Asia: Dec -> winter', () => {
    assert.strictEqual(getSeason(dec, 'Asia/Kolkata', 'north', 'south-asia'), 'winter');
  });

  it('North hemisphere non-South-Asia: June -> summer', () => {
    assert.strictEqual(
      getSeason(jun, 'America/New_York', 'north', 'other'),
      'summer',
    );
  });
  it('North hemisphere non-South-Asia: Nov -> autumn', () => {
    assert.strictEqual(
      getSeason(oct, 'America/New_York', 'north', 'other'),
      'autumn',
    );
  });

  it('South hemisphere: Jan -> summer', () => {
    assert.strictEqual(
      getSeason(jan, 'Australia/Sydney', 'south', 'other'),
      'summer',
    );
  });
  it('South hemisphere: Jul -> winter', () => {
    assert.strictEqual(
      getSeason(aug, 'Australia/Sydney', 'south', 'other'),
      'winter',
    );
  });
});

/* ------------------------------------------------------------------ */
/* getThermalBand                                                     */
/* ------------------------------------------------------------------ */

describe('getThermalBand', () => {
  it('Monsoon always humid', () => {
    assert.strictEqual(
      getThermalBand('monsoon', 'morning', 'south-asia').band,
      'humid',
    );
    assert.strictEqual(
      getThermalBand('monsoon', 'afternoon', 'other').band,
      'humid',
    );
  });

  it('Winter night -> cold', () => {
    assert.strictEqual(
      getThermalBand('winter', 'night', 'other').band,
      'cold',
    );
    assert.strictEqual(
      getThermalBand('winter', 'late_night', 'other').band,
      'cold',
    );
  });
  it('Winter day -> cool', () => {
    assert.strictEqual(
      getThermalBand('winter', 'morning', 'other').band,
      'cool',
    );
    assert.strictEqual(
      getThermalBand('winter', 'afternoon', 'other').band,
      'cool',
    );
  });

  it('Summer afternoon -> hot', () => {
    assert.strictEqual(
      getThermalBand('summer', 'afternoon', 'other').band,
      'hot',
    );
  });
  it('Summer morning -> warm', () => {
    assert.strictEqual(
      getThermalBand('summer', 'morning', 'other').band,
      'warm',
    );
  });

  it('Spring afternoon -> warm', () => {
    assert.strictEqual(
      getThermalBand('spring', 'afternoon', 'other').band,
      'warm',
    );
  });
  it('Spring morning -> mild', () => {
    assert.strictEqual(
      getThermalBand('spring', 'morning', 'other').band,
      'mild',
    );
  });

  it('Autumn morning -> cool', () => {
    assert.strictEqual(
      getThermalBand('autumn', 'morning', 'other').band,
      'cool',
    );
  });
  it('Autumn afternoon -> mild', () => {
    assert.strictEqual(
      getThermalBand('autumn', 'afternoon', 'other').band,
      'mild',
    );
  });

  it('Thermal band source is always heuristic', () => {
    const result = getThermalBand('summer', 'afternoon', 'other');
    assert.strictEqual(result.source, 'heuristic');
  });
});

/* ------------------------------------------------------------------ */
/* approximateSunriseSunset                                           */
/* ------------------------------------------------------------------ */

describe('approximateSunriseSunset', () => {
  it('Returns clamped values in [0, 1440] for Delhi in January', () => {
    const date = new Date('2026-01-15T10:00:00');
    const { sunrise, sunset } = approximateSunriseSunset(date, 28.6139, 77.2090);
    assert.ok(sunrise >= 0 && sunrise <= 1440);
    assert.ok(sunset >= 0 && sunset <= 1440);
    assert.ok(sunrise < sunset);
  });

  it('Returns clamped values for Sydney in July', () => {
    const date = new Date('2026-07-15T10:00:00');
    const { sunrise, sunset } = approximateSunriseSunset(date, -33.8688, 151.2093);
    assert.ok(sunrise >= 0 && sunrise <= 1440);
    assert.ok(sunset >= 0 && sunset <= 1440);
    assert.ok(sunrise < sunset);
  });
});

/* ------------------------------------------------------------------ */
/* getTimeOfDayPhase                                                  */
/* ------------------------------------------------------------------ */

describe('getTimeOfDayPhase', () => {
  it('Pre-dawn (before sunrise-90) -> late_night', () => {
    // 3:00 AM = 180 min, sunrise ~7:00 = 420 min, dawnStart = 330
    // 180 < 330 => late_night
    const date = new Date('2026-01-15T03:00:00');
    assert.strictEqual(getTimeOfDayPhase(date, 420, 1140), 'late_night');
  });

  it('Dawn window (sunrise-90 to sunrise) -> dawn', () => {
    const date = new Date('2026-01-15T06:00:00'); // 360 min, sunrise 420, dawnStart 330
    assert.strictEqual(getTimeOfDayPhase(date, 420, 1140), 'dawn');
  });

  it('Morning (sunrise to sunrise+4h) -> morning', () => {
    const date = new Date('2026-01-15T09:00:00'); // 540 min
    assert.strictEqual(getTimeOfDayPhase(date, 420, 1140), 'morning');
  });

  it('Afternoon -> afternoon', () => {
    const date = new Date('2026-01-15T14:00:00'); // 840 min
    assert.strictEqual(getTimeOfDayPhase(date, 420, 1140), 'afternoon');
  });

  it('Twilight (sunset-60 to sunset+30) -> twilight', () => {
    const date = new Date('2026-01-15T18:00:00'); // 1080 min, sunset 1140, twilightStart 1080
    assert.strictEqual(getTimeOfDayPhase(date, 420, 1140), 'twilight');
  });

  it('Night (after twilight to midnight) -> night', () => {
    const date = new Date('2026-01-15T21:00:00'); // 1260 min
    assert.strictEqual(getTimeOfDayPhase(date, 420, 1140), 'night');
  });
});
