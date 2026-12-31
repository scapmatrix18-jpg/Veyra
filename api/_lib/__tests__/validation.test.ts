/**
 * VERYA — Unit tests for api/_lib/validation.ts (chat safety filter)
 *
 * Run with: node --experimental-strip-types --test api/_lib/__tests__/validation.test.ts
 */

import { hasUnsafeChatContent, isValidUuid, isNonEmptyString, timeToMinutes } from '../validation.ts';

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

describe('hasUnsafeChatContent — word-boundary aware', () => {
  it('catches 10-digit mobile numbers', () => {
    assert.ok(hasUnsafeChatContent('call me at 9876543210'));
    assert.ok(hasUnsafeChatContent('my number is 9999999999'));
  });
  it('does not false-flag "instant", "flatware", or restaurant talk', () => {
    assert.ok(!hasUnsafeChatContent('I would like an instant confirmation'));
    assert.ok(!hasUnsafeChatContent('flatware is provided at the venue'));
    assert.ok(!hasUnsafeChatContent('instant results, no handles shared'));
  });
  it('catches off-platform handles and private-venue requests', () => {
    assert.ok(hasUnsafeChatContent('ping me on whatsapp'));
    assert.ok(hasUnsafeChatContent('DM on instagram'));
    assert.ok(hasUnsafeChatContent('telegram group'));
    assert.ok(hasUnsafeChatContent('book a hotel room instead'));
    assert.ok(hasUnsafeChatContent('private room booking'));
    assert.ok(hasUnsafeChatContent('rent a flat for the evening'));
    assert.ok(hasUnsafeChatContent('apartment at GK'));
    assert.ok(hasUnsafeChatContent('call me after'));
  });
  it('allows +91 only as part of the flagged pattern (country code alone flags)', () => {
    assert.ok(hasUnsafeChatContent('+91 9876543210'));
  });
});

describe('isValidUuid', () => {
  it('accepts valid v4 UUIDs', () => {
    assert.ok(isValidUuid('6ba7b814-9dad-11d1-80b4-00c04fd430c8'));
    assert.ok(isValidUuid('00000000-0000-4000-8000-00000000a001'));
  });
  it('rejects non-UUIDs', () => {
    assert.ok(!isValidUuid('comp-1'));
    assert.ok(!isValidUuid('not-a-uuid'));
    assert.ok(!isValidUuid(null));
    assert.ok(!isValidUuid(undefined));
  });
});

describe('isNonEmptyString', () => {
  it('accepts trimmed strings within bounds', () => {
    assert.ok(isNonEmptyString('  hello  '));
  });
  it('rejects non-strings and empties', () => {
    assert.ok(!isNonEmptyString(''));
    assert.ok(!isNonEmptyString('   '));
    assert.ok(!isNonEmptyString(null));
    assert.ok(!isNonEmptyString(123));
  });
});

describe('timeToMinutes', () => {
  it('parses HH:MM', () => {
    assert.strictEqual(timeToMinutes('10:30'), 630);
    assert.strictEqual(timeToMinutes('00:00'), 0);
    assert.strictEqual(timeToMinutes('23:59'), 1439);
  });
  it('rejects invalid formats', () => {
    assert.strictEqual(timeToMinutes('25:00'), -1);
    assert.strictEqual(timeToMinutes('10:60'), -1);
    assert.strictEqual(timeToMinutes('10:3'), -1);
    assert.strictEqual(timeToMinutes(''), -1);
  });
});
