/**
 * VERYA — Unit tests for livingThemeRegistry.ts
 *
 * Run with: node --experimental-strip-types --test src/theme/__tests__/livingThemeRegistry.test.ts
 */

import {
  normalizeStoredLivingMode,
  VALID_LIVING_STORAGE_VALUES,
  LIVING_THEME_BY_ID,
  livingThemeCssVar,
  LEGACY_THEME_ALIASES,
  type LivingThemeId,
} from '../livingThemeRegistry.ts';

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

describe('normalizeStoredLivingMode', () => {
  it('Legacy "auto" -> auto', () => {
    assert.strictEqual(normalizeStoredLivingMode('auto'), 'auto');
  });
  it('Legacy "sakura" -> sakura_whisper (alias)', () => {
    assert.strictEqual(normalizeStoredLivingMode('sakura'), 'sakura_whisper');
  });
  it('Legacy "snow" -> frost_pearl (alias)', () => {
    assert.strictEqual(normalizeStoredLivingMode('snow'), 'frost_pearl');
  });
  it('Legacy "off" -> off', () => {
    assert.strictEqual(normalizeStoredLivingMode('off'), 'off');
  });
  it('New theme ids pass through', () => {
    assert.strictEqual(normalizeStoredLivingMode('golden_honey'), 'golden_honey');
    assert.strictEqual(normalizeStoredLivingMode('lofi_rain_glass'), 'lofi_rain_glass');
    assert.strictEqual(normalizeStoredLivingMode('amber_dusk'), 'amber_dusk');
    assert.strictEqual(normalizeStoredLivingMode('frost_pearl'), 'frost_pearl');
    assert.strictEqual(normalizeStoredLivingMode('starlight_firefly'), 'starlight_firefly');
    assert.strictEqual(normalizeStoredLivingMode('twilight_duet'), 'twilight_duet');
  });
  it('Null -> auto', () => {
    assert.strictEqual(normalizeStoredLivingMode(null), 'auto');
  });
  it('Corrupted/unknown value -> auto', () => {
    assert.strictEqual(normalizeStoredLivingMode('garbage'), 'auto');
    assert.strictEqual(normalizeStoredLivingMode('SAKURA'), 'auto');
    assert.strictEqual(normalizeStoredLivingMode(''), 'auto');
  });
});

describe('LEGACY_THEME_ALIASES', () => {
  it('Maps sakura -> sakura_whisper', () => {
    assert.strictEqual(LEGACY_THEME_ALIASES.get('sakura'), 'sakura_whisper');
  });
  it('Maps snow -> frost_pearl', () => {
    assert.strictEqual(LEGACY_THEME_ALIASES.get('snow'), 'frost_pearl');
  });
});

describe('VALID_LIVING_STORAGE_VALUES', () => {
  it('Contains all legacy values', () => {
    assert.ok(VALID_LIVING_STORAGE_VALUES.has('auto'));
    assert.ok(VALID_LIVING_STORAGE_VALUES.has('off'));
  });
  it('Contains all 7 living theme ids', () => {
    const expected: LivingThemeId[] = [
      'sakura_whisper', 'golden_honey', 'lofi_rain_glass', 'amber_dusk',
      'frost_pearl', 'starlight_firefly', 'twilight_duet',
    ];
    for (const id of expected) {
      assert.ok(VALID_LIVING_STORAGE_VALUES.has(id));
    }
  });
});

describe('LIVING_THEME_BY_ID', () => {
  it('Has all 7 themes', () => {
    assert.strictEqual(LIVING_THEME_BY_ID.size, 7);
  });
  it('Each theme has bilingual labels, glyph, tokens', () => {
    for (const [id, theme] of LIVING_THEME_BY_ID) {
      assert.ok(theme.label.EN);
      assert.ok(theme.label.HI);
      assert.ok(theme.glyph);
      assert.strictEqual(theme.id, id);
      assert.ok(theme.tokens.auraPrimary);
      assert.ok(theme.tokens.auraSecondary);
      assert.ok(theme.tokens.glassBorder);
      assert.ok(theme.tokens.accentGlow);
      assert.ok(theme.tokens.surfaceTint);
      assert.ok(theme.tokens.textPrimary);
      assert.ok(theme.tokens.textMuted);
      assert.ok(theme.particles.colors.length > 0);
      assert.ok(theme.particles.baseCountDesktop > 0);
      assert.ok(theme.particles.baseCountMobile > 0);
      assert.ok(theme.greetingPool.EN.length > 0);
      assert.ok(theme.greetingPool.HI.length > 0);
    }
  });
});

describe('livingThemeCssVar', () => {
  it('Returns all 7 CSS custom properties', () => {
    const vars = livingThemeCssVar('sakura_whisper');
    assert.ok(vars['--veyra-aura-primary']);
    assert.ok(vars['--veyra-aura-secondary']);
    assert.ok(vars['--veyra-glass-border']);
    assert.ok(vars['--veyra-accent-glow']);
    assert.ok(vars['--veyra-surface-tint']);
    assert.ok(vars['--veyra-text-primary']);
    assert.ok(vars['--veyra-text-muted']);
  });
  it('Returns empty object for unknown id', () => {
    const vars = livingThemeCssVar('unknown' as LivingThemeId);
    assert.strictEqual(Object.keys(vars).length, 0);
  });
});
