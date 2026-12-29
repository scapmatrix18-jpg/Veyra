/**
 * VERYA — Unit tests for locationSignals.ts
 *
 * Run with: node --experimental-strip-types --test src/theme/__tests__/locationSignals.test.ts
 */

import { roundCoordinate } from '../locationSignals.ts';

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

describe('roundCoordinate (privacy guard)', () => {
  it('Rounds to 1 decimal place (~11 km radius)', () => {
    assert.strictEqual(roundCoordinate(28.6139), 28.6);
    assert.strictEqual(roundCoordinate(77.2090), 77.2);
    assert.strictEqual(roundCoordinate(-33.8688), -33.9);
    assert.strictEqual(roundCoordinate(151.2093), 151.2);
  });
  it('Never returns more than 1 decimal place', () => {
    const val = roundCoordinate(12.345678);
    const str = String(val);
    const decimals = str.split('.')[1]?.length ?? 0;
    assert.ok(decimals <= 1);
  });
  it('Handles whole numbers', () => {
    assert.strictEqual(roundCoordinate(40), 40);
    assert.strictEqual(roundCoordinate(0), 0);
  });
  it('Handles negatives', () => {
    // Math.round(-0.5) === -0 in JS; -0 == 0, still 1 decimal precision.
    assert.strictEqual(Object.is(roundCoordinate(-0.05), -0) || roundCoordinate(-0.05) === 0, true);
    assert.strictEqual(roundCoordinate(-179.99), -180);
  });
});
