/**
 * VERYA — Unit tests for api/_lib/geofence.ts (pro-rata breach settlement)
 *
 * Run with: node --experimental-strip-types --test api/_lib/__tests__/geofence.test.ts
 */

import { calculateGeofenceBreachSettlement } from '../geofence.ts';

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

describe('calculateGeofenceBreachSettlement', () => {
  it('halfway through a 2h booking: 50% pro-rata, 50% penalty cut', () => {
    const s = calculateGeofenceBreachSettlement({
      baseSubtotalPaise: 200000,
      totalCustomerPaidPaise: 240000,
      elapsedInsideSeconds: 1800,
      totalBookedSeconds: 3600,
    });
    assert.strictEqual(s.insideRatio, 0.5);
    assert.strictEqual(s.insidePercent, 50);
    assert.strictEqual(s.proRataEarnedPaise, 100000);
    assert.strictEqual(s.penaltyCutPaise, 50000);
    assert.strictEqual(s.partnerNetAfterPenaltyPaise, 50000);
    assert.strictEqual(s.customerRefundPaise, 190000); // 240000 - 50000
  });

  it('fully inside -> full earnings, no penalty, no refund', () => {
    const s = calculateGeofenceBreachSettlement({
      baseSubtotalPaise: 200000,
      totalCustomerPaidPaise: 240000,
      elapsedInsideSeconds: 3600,
      totalBookedSeconds: 3600,
    });
    assert.strictEqual(s.insideRatio, 1);
    assert.strictEqual(s.proRataEarnedPaise, 200000);
    assert.strictEqual(s.penaltyCutPaise, 100000);
    assert.strictEqual(s.partnerNetAfterPenaltyPaise, 100000);
    assert.strictEqual(s.customerRefundPaise, 140000);
  });

  it('never inside -> zero earned, full refund capped at amount paid', () => {
    const s = calculateGeofenceBreachSettlement({
      baseSubtotalPaise: 200000,
      totalCustomerPaidPaise: 240000,
      elapsedInsideSeconds: 0,
      totalBookedSeconds: 3600,
    });
    assert.strictEqual(s.insideRatio, 0);
    assert.strictEqual(s.proRataEarnedPaise, 0);
    assert.strictEqual(s.partnerNetAfterPenaltyPaise, 0);
    assert.strictEqual(s.customerRefundPaise, 240000);
  });

  it('clamps ratio to [0, 1] and guards zero booked seconds', () => {
    const over = calculateGeofenceBreachSettlement({
      baseSubtotalPaise: 100000,
      totalCustomerPaidPaise: 100000,
      elapsedInsideSeconds: 99999,
      totalBookedSeconds: 100,
    });
    assert.strictEqual(over.insideRatio, 1);

    const zero = calculateGeofenceBreachSettlement({
      baseSubtotalPaise: 100000,
      totalCustomerPaidPaise: 100000,
      elapsedInsideSeconds: 0,
      totalBookedSeconds: 0,
    });
    assert.strictEqual(zero.insideRatio, 0);
    assert.strictEqual(zero.partnerNetAfterPenaltyPaise, 0);
  });
});
