/**
 * VERYA — Unit tests for themeRegistry.ts
 *
 * Run with: node --experimental-strip-types --test src/theme/__tests__/themeRegistry.test.ts
 */

import {
  normalizeStoredMode,
  VALID_STORAGE_VALUES,
  THEME_BY_ID,
  themeCssVar,
  type ThemeId,
} from '../themeRegistry.ts';

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

describe('normalizeStoredMode', () => {
  it('Legacy "auto" -> auto', () => {
    assert.strictEqual(normalizeStoredMode('auto'), 'auto');
  });
  it('Legacy "sakura" -> sakura', () => {
    assert.strictEqual(normalizeStoredMode('sakura'), 'sakura');
  });
  it('Legacy "snow" -> snow', () => {
    assert.strictEqual(normalizeStoredMode('snow'), 'snow');
  });
  it('Legacy "off" -> off', () => {
    assert.strictEqual(normalizeStoredMode('off'), 'off');
  });
  it('New theme ids pass through', () => {
    assert.strictEqual(normalizeStoredMode('monsoon'), 'monsoon');
    assert.strictEqual(normalizeStoredMode('midnight_starlight'), 'midnight_starlight');
    assert.strictEqual(normalizeStoredMode('sakura_snow_blend'), 'sakura_snow_blend');
  });
  it('Null -> auto', () => {
    assert.strictEqual(normalizeStoredMode(null), 'auto');
  });
  it('Undefined -> auto', () => {
    assert.strictEqual(normalizeStoredMode(undefined as unknown as string | null), 'auto');
  });
  it('Corrupted/unknown value -> auto', () => {
    assert.strictEqual(normalizeStoredMode('garbage'), 'auto');
    assert.strictEqual(normalizeStoredMode('SAKURA'), 'auto'); // case-sensitive
    assert.strictEqual(normalizeStoredMode('  sakura  '), 'sakura'); // trimmed
    assert.strictEqual(normalizeStoredMode(''), 'auto');
  });
});

describe('VALID_STORAGE_VALUES', () => {
  it('Contains all legacy values', () => {
    assert.ok(VALID_STORAGE_VALUES.has('auto'));
    assert.ok(VALID_STORAGE_VALUES.has('sakura'));
    assert.ok(VALID_STORAGE_VALUES.has('snow'));
    assert.ok(VALID_STORAGE_VALUES.has('off'));
  });
  it('Contains all 7 theme ids', () => {
    const expected: ThemeId[] = [
      'sakura', 'summer_solstice', 'monsoon', 'autumn_twilight',
      'snow', 'midnight_starlight', 'sakura_snow_blend',
    ];
    for (const id of expected) {
      assert.ok(VALID_STORAGE_VALUES.has(id));
    }
  });
});

describe('THEME_BY_ID', () => {
  it('Has all 7 themes', () => {
    assert.strictEqual(THEME_BY_ID.size, 7);
  });
  it('Each theme has bilingual labels and glyph', () => {
    for (const [id, theme] of THEME_BY_ID) {
      assert.ok(theme.label.EN);
      assert.ok(theme.label.HI);
      assert.ok(theme.glyph);
      assert.ok(theme.id === id);
    }
  });
});

describe('themeCssVar', () => {
  it('Returns all 5 CSS custom properties for a theme', () => {
    const vars = themeCssVar('sakura');
    assert.ok(vars['--veyra-aura-primary']);
    assert.ok(vars['--veyra-aura-secondary']);
    assert.ok(vars['--veyra-glass-border']);
    assert.ok(vars['--veyra-accent-glow']);
    assert.ok(vars['--veyra-surface-tint']);
  });
  it('Returns empty object for unknown id', () => {
    const vars = themeCssVar('unknown' as ThemeId);
    assert.strictEqual(Object.keys(vars).length, 0);
  });
});
