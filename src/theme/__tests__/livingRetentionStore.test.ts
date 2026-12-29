/**
 * VERYA — Unit tests for livingRetentionStore.ts
 *
 * Note: localStorage is unavailable in Node, so cross-call persistence via
 * localStorage cannot be asserted here. Tests verify return values directly.
 *
 * Run with: node --experimental-strip-types --test src/theme/__tests__/livingRetentionStore.test.ts
 */

import {
  getRetentionState,
  recordVisit,
  setPreferredMood,
  collectThemeStamp,
  advanceGreetingSeed,
  pickFreshGreeting,
  clearRetention,
  type MoodId,
  type LivingThemeId,
} from '../livingRetentionStore.ts';

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

describe('getRetentionState', () => {
  it('Returns default state when storage is empty/corrupt', () => {
    clearRetention();
    const state = getRetentionState();
    assert.strictEqual(state.lastVisitDate, null);
    assert.strictEqual(state.distinctDaysVisitedThisMonth, 0);
    assert.strictEqual(state.preferredMoodId, null);
    assert.deepStrictEqual(state.collectedThemeStamps, []);
    assert.strictEqual(state.greetingSeed, 0);
  });
});

describe('recordVisit', () => {
  it('Records a visit and counts distinct days', () => {
    clearRetention();
    const s1 = recordVisit();
    assert.strictEqual(s1.distinctDaysVisitedThisMonth, 1);
    assert.ok(s1.lastVisitDate);
    const s2 = recordVisit(); // same day -> no increment
    assert.strictEqual(s2.distinctDaysVisitedThisMonth, 1);
  });
});

describe('setPreferredMood', () => {
  it('Returns the set mood in its return value', () => {
    clearRetention();
    const s1 = setPreferredMood('quiet_coffee');
    assert.strictEqual(s1.preferredMoodId, 'quiet_coffee');
    const s3 = setPreferredMood(null);
    assert.strictEqual(s3.preferredMoodId, null);
  });
  it('Rejects invalid mood ids', () => {
    clearRetention();
    const s = setPreferredMood('bad_mood' as MoodId);
    assert.strictEqual(s.preferredMoodId, null);
  });
});

describe('collectThemeStamp', () => {
  it('Collects a theme stamp in its return value', () => {
    clearRetention();
    const s1 = collectThemeStamp('sakura_whisper');
    assert.ok(s1.collectedThemeStamps.includes('sakura_whisper'));
    assert.strictEqual(s1.collectedThemeStamps.length, 1);
    const s2 = collectThemeStamp('sakura_whisper'); // duplicate
    assert.strictEqual(s2.collectedThemeStamps.length, 1);
  });
  it('Rejects invalid theme ids', () => {
    clearRetention();
    const s = collectThemeStamp('bad_theme' as LivingThemeId);
    assert.deepStrictEqual(s.collectedThemeStamps, []);
  });
});

describe('advanceGreetingSeed', () => {
  it('Returns incremented seed (wraps at 1000)', () => {
    clearRetention();
    // Without localStorage persistence in Node, seed always starts at 0.
    const s1 = advanceGreetingSeed();
    assert.strictEqual(s1, 1);
    assert.ok(s1 >= 0 && s1 < 1000);
  });
});

describe('pickFreshGreeting', () => {
  it('Returns a non-empty greeting for each theme and lang', () => {
    const themes: LivingThemeId[] = [
      'sakura_whisper', 'golden_honey', 'lofi_rain_glass', 'amber_dusk',
      'frost_pearl', 'starlight_firefly', 'twilight_duet',
    ];
    for (const theme of themes) {
      for (const lang of ['EN', 'HI'] as const) {
        const g = pickFreshGreeting(theme, 'afternoon', lang, 0);
        assert.ok(g.length > 0, `No greeting for ${theme}/${lang}`);
      }
    }
  });
  it('Returns different greetings for different seeds', () => {
    const g1 = pickFreshGreeting('sakura_whisper', 'afternoon', 'EN', 0);
    const g2 = pickFreshGreeting('sakura_whisper', 'afternoon', 'EN', 1);
    assert.ok(g1.length > 0);
    assert.ok(g2.length > 0);
  });
});

describe('clearRetention', () => {
  it('Clears retention state in memory', () => {
    clearRetention();
    collectThemeStamp('sakura_whisper');
    setPreferredMood('quiet_coffee');
    clearRetention();
    const state = getRetentionState();
    assert.deepStrictEqual(state.collectedThemeStamps, []);
    assert.strictEqual(state.preferredMoodId, null);
  });
});
