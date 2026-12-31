/**
 * VERYA — Unit tests for api/_lib/pricing.ts (server-side ledger & refunds)
 *
 * Run with: node --experimental-strip-types --test api/_lib/__tests__/pricing.test.ts
 */

import {
  computeServerBookingLedger,
  computeCancellationRefundPaise,
  getISTWeekday,
  DEFAULT_PRICING_CONFIG,
} from '../pricing.ts';

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

describe('getISTWeekday — deterministic IST (+05:30) weekday (0 = Sun)', () => {
  it('Thursday 2026-01-01 -> 4', () => {
    assert.strictEqual(getISTWeekday('2026-01-01'), 4);
  });
  it('Thursday 2026-12-31 -> 4', () => {
    assert.strictEqual(getISTWeekday('2026-12-31'), 4);
  });
  it('Sunday 2026-01-04 -> 0', () => {
    assert.strictEqual(getISTWeekday('2026-01-04'), 0);
  });
  it('Saturday 2026-01-10 -> 6', () => {
    assert.strictEqual(getISTWeekday('2026-01-10'), 6);
  });
  it('malformed date -> -1', () => {
    assert.strictEqual(getISTWeekday('not-a-date'), -1);
    assert.strictEqual(getISTWeekday(''), -1);
  });
});

describe('computeServerBookingLedger — locked integer-paise rules', () => {
  it('2h at ₹1200/hr with default config', () => {
    const ledger = computeServerBookingLedger(120000, 2, DEFAULT_PRICING_CONFIG);
    assert.strictEqual(ledger.subtotal_paise, 240000);
    assert.strictEqual(ledger.travel_fee_paise, 15000);
    assert.strictEqual(ledger.platform_fee_paise, 12000); // 5% of subtotal
    assert.strictEqual(ledger.gst_paise, 45360); // 18% on subtotal + platform_fee only
    assert.strictEqual(ledger.total_paise, 312360);
    assert.strictEqual(ledger.platform_commission_paise, 48000); // 20% of subtotal
    assert.strictEqual(ledger.companion_share_paise, 207000); // subtotal - commission + travel
  });

  it('rounds platform fee and GST to integer paise', () => {
    const ledger = computeServerBookingLedger(99999, 1, DEFAULT_PRICING_CONFIG);
    assert.strictEqual(ledger.subtotal_paise, 99999);
    assert.strictEqual(ledger.platform_fee_paise, 5000); // 4999.95 -> 5000
    assert.ok(Number.isInteger(ledger.gst_paise));
    assert.ok(Number.isInteger(ledger.total_paise));
  });
});

describe('computeCancellationRefundPaise — IST tiers', () => {
  const base = {
    totalPaise: 10000,
    cancelledBy: 'CUSTOMER' as const,
  };

  it('>= 24h before meetup -> 100%', () => {
    const future = new Date(Date.now() + 30 * 60 * 60 * 1000);
    const r = computeCancellationRefundPaise({
      ...base,
      bookingDate: future.toISOString().slice(0, 10),
      startTime: future.toISOString().slice(11, 16),
    });
    assert.strictEqual(r.refundPct, 100);
    assert.strictEqual(r.refundPaise, 10000);
    assert.ok(r.hoursUntilStart > 24);
  });

  it('6-24h before meetup -> 50%', () => {
    const future = new Date(Date.now() + 12 * 60 * 60 * 1000);
    const r = computeCancellationRefundPaise({
      ...base,
      bookingDate: future.toISOString().slice(0, 10),
      startTime: future.toISOString().slice(11, 16),
    });
    assert.strictEqual(r.refundPct, 50);
    assert.strictEqual(r.refundPaise, 5000);
  });

  it('< 6h before meetup -> 0%', () => {
    const future = new Date(Date.now() + 3 * 60 * 60 * 1000);
    const r = computeCancellationRefundPaise({
      ...base,
      bookingDate: future.toISOString().slice(0, 10),
      startTime: future.toISOString().slice(11, 16),
    });
    assert.strictEqual(r.refundPct, 0);
    assert.strictEqual(r.refundPaise, 0);
  });

  it('partner or admin cancel -> 100% regardless of timing', () => {
    const soon = new Date(Date.now() + 1 * 60 * 60 * 1000);
    const r = computeCancellationRefundPaise({
      ...base,
      cancelledBy: 'PARTNER',
      bookingDate: soon.toISOString().slice(0, 10),
      startTime: soon.toISOString().slice(11, 16),
    });
    assert.strictEqual(r.refundPct, 100);
    assert.strictEqual(r.refundPaise, 10000);
  });

  it('past meetup -> 0% refund (hoursUntilStart <= 0)', () => {
    const past = new Date(Date.now() - 10 * 60 * 60 * 1000);
    const r = computeCancellationRefundPaise({
      ...base,
      bookingDate: past.toISOString().slice(0, 10),
      startTime: past.toISOString().slice(11, 16),
    });
    assert.strictEqual(r.refundPct, 0);
    assert.strictEqual(r.refundPaise, 0);
  });
});
