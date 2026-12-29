/**
 * VERYA — Vibe Switcher Pill (Upgraded)
 *
 * Compact obsidian-glass popover/sheet triggered by the existing header pill.
 * Fully keyboard accessible, ESC / outside-click to close, zero layout shift
 * on mobile headers.
 *
 * Shows:
 *   - Active auto detection summary chip (no raw coordinates ever displayed)
 *   - Auto (Smart Device) + all 7 themes + Off (EN/HI labels when lang === 'HI')
 *   - Privacy-safe "Refine with approximate location" toggle (opt-in, off by default)
 *   - One-line privacy note
 */

import React, { useCallback, useRef, useState } from 'react';
import { usePlatform } from '../../context/PlatformContext';
import { useAmbientVibe } from '../../context/AmbientVibeContext';
import type { ThemeId, ThemeMode } from '../../theme/themeRegistry';
import { THEME_BY_ID } from '../../theme/themeRegistry';

const POPOVER_ID = 'veyra-vibe-popover';

type SwitcherOption = { value: ThemeMode; label: string; glyph: string };

function buildOptions(lang: 'EN' | 'HI'): SwitcherOption[] {
  const t = (id: ThemeId) => (lang === 'HI' ? THEME_BY_ID.get(id)!.label.HI : THEME_BY_ID.get(id)!.label.EN);
  const g = (id: ThemeId) => THEME_BY_ID.get(id)!.glyph;

  return [
    { value: 'auto', label: lang === 'HI' ? 'ऑटो (स्मार्ट डिवाइस)' : 'Auto (Smart Device)', glyph: '🤖' },
    { value: 'sakura', label: t('sakura'), glyph: g('sakura') },
    { value: 'summer_solstice', label: t('summer_solstice'), glyph: g('summer_solstice') },
    { value: 'monsoon', label: t('monsoon'), glyph: g('monsoon') },
    { value: 'autumn_twilight', label: t('autumn_twilight'), glyph: g('autumn_twilight') },
    { value: 'snow', label: t('snow'), glyph: g('snow') },
    { value: 'midnight_starlight', label: t('midnight_starlight'), glyph: g('midnight_starlight') },
    { value: 'sakura_snow_blend', label: t('sakura_snow_blend'), glyph: g('sakura_snow_blend') },
    { value: 'off', label: lang === 'HI' ? 'बंद' : 'Off', glyph: '⭘' },
  ];
}

export const VibeSwitcherPill: React.FC = () => {
  const { lang } = usePlatform();
  const {
    mode,
    setMode,
    activeTheme,
    resolvedContext,
    locationOptIn,
    requestLocation,
    clearLocation,
  } = useAmbientVibe();

  const [open, setOpen] = useState(false);
  const [locationRefining, setLocationRefining] = useState(Boolean(locationOptIn.enabled));
  const pillRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const options = buildOptions(lang);
  const currentOption = options.find((o) => o.value === mode);
  const currentTheme = activeTheme === 'off' ? null : THEME_BY_ID.get(activeTheme as ThemeId);

  const close = useCallback(() => setOpen(false), []);

  const handleOptionSelect = useCallback(
    (value: ThemeMode): void => {
      setMode(value);
      close();
    },
    [setMode, close],
  );

  const toggleLocation = useCallback(async (): Promise<void> => {
    if (locationRefining) {
      clearLocation();
      setLocationRefining(false);
      close();
      return;
    }
    await requestLocation();
    setLocationRefining(true);
    close();
  }, [locationRefining, requestLocation, clearLocation]);

  // Outside click / ESC handling.
  useCallback((): (() => void) => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        close();
      }
    };
    const onClick = (event: MouseEvent): void => {
      const pill = pillRef.current;
      const popover = popoverRef.current;
      if (pill && !pill.contains(event.target as Node)) {
        if (popover && !popover.contains(event.target as Node)) {
          close();
        }
      }
    };
    if (open) {
      document.addEventListener('keydown', onKeyDown);
      document.addEventListener('mousedown', onClick);
    }
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onClick);
    };
  }, [open, close]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-summary chip text (never raw coordinates).
  const summaryChip = useCallback((): string => {
    if (mode === 'off') return lang === 'HI' ? 'बंद' : 'Off';
    if (mode !== 'auto') {
      const t = currentTheme;
      return t ? `${t.glyph} ${lang === 'HI' ? t.label.HI : t.label.EN}` : mode;
    }
    if (!resolvedContext) return lang === 'HI' ? 'ऑटो…' : 'Auto…';
    const seasonLabel =
      lang === 'HI'
        ? {
            winter: 'शीत',
            spring: 'वसंत',
            summer: 'ग्रीष्म',
            monsoon: 'मानसून',
            autumn: 'शरद',
          }[resolvedContext.season] ?? resolvedContext.season
        : resolvedContext.season;
    const timeLabel = resolvedContext.timeOfDay.replace('_', ' ');
    return `${seasonLabel} · ${timeLabel} · ${resolvedContext.dataSource}`;
  }, [mode, lang, currentTheme, resolvedContext]);

  return (
    <div className="relative inline-block" role="group" aria-label="Ambient atmosphere">
      <button
        ref={pillRef}
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={open ? POPOVER_ID : undefined}
        className="ambient-vibe-switcher inline-flex h-10 items-center rounded-full border px-3 py-1 text-[11px] font-bold text-[#F8FAFC] outline-none focus-visible:ring-2 focus-visible:ring-[#ffc8dd] focus-visible:outline-none"
        onClick={() => setOpen((prev) => !prev)}
      >
        <span className="mr-1">{currentOption?.glyph ?? '🤖'}</span>
        <span className="hidden sm:inline">{currentOption?.label ?? 'Auto'}</span>
        <span aria-hidden="true" className="ml-1 text-[9px] text-[#B8AEBF]">⌄</span>
      </button>

      {open && (
        <div
          ref={popoverRef}
          id={POPOVER_ID}
          role="menu"
          aria-labelledby="veyra-vibe-pill"
          className="absolute right-0 mt-2 w-72 rounded-[20px] border border-white/10 bg-[#09070D]/90 backdrop-blur-2xl p-2 shadow-2xl z-40 text-xs"
        >
          {/* Auto summary chip */}
          <div className="flex items-center gap-2 px-3 py-2 bg-white/[0.04] border border-white/5 rounded-lg mb-2">
            <span className="text-[10px] text-[#B8AEBF]">Sensing</span>
            <span className="flex-1 text-[10px] font-mono text-[#F8FAFC] truncate">
              {summaryChip()}
            </span>
          </div>

          <div className="space-y-0.5">
            {options.map((option) => (
              <button
                key={option.value}
                role="menuitem"
                type="button"
                onClick={() => handleOptionSelect(option.value)}
                className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-left transition-colors ${
                  mode === option.value
                    ? 'bg-[#FF7EB6]/20 text-[#FFB3D1] border border-[#FF7EB6]/30'
                    : 'text-[#B8AEBF] hover:bg-white/[0.03] hover:text-[#F8FAFC]'
                }`}
              >
                <span className="w-5 text-center">{option.glyph}</span>
                <span>{option.label}</span>
              </button>
            ))}
          </div>

          <div className="mt-3 border-t border-white/10 pt-2">
            {/* Location opt-in toggle */}
            <button
              role="menuitemcheckbox"
              aria-checked={locationRefining}
              type="button"
              onClick={toggleLocation}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-left transition-colors hover:bg-white/[0.03]"
            >
              <span className="w-5 text-center">
                {locationRefining ? '📍' : '📍'}
              </span>
              <div className="flex-1">
                <div className="text-[10px] font-bold text-[#F8FAFC]">
                  {lang === 'HI' ? 'अनुमानित स्थान से परिशोधित करें' : 'Refine with approximate location'}
                </div>
                <div className="text-[9px] text-[#B8AEBF]">
                  {lang === 'HI'
                    ? '≈11 किमी वृत, कभी नेटवर्क पर नहीं भेजा जाता'
                    : '≈11 km radius, never sent over the network'}
                </div>
              </div>
              {locationRefining && (
                <span className="text-[10px] text-[#FFB3D1] font-bold">✔</span>
              )}
            </button>

            {locationOptIn.enabled && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  clearLocation();
                  setLocationRefining(false);
                }}
                className="w-full flex items-center gap-2 px-3 py-1.5 rounded-lg text-left text-[9px] text-red-300/70 hover:bg-red-500/10"
              >
                <span className="w-5 text-center">🗑️</span>
                <span>{lang === 'HI' ? 'स्थान हटाएं' : 'Clear location'}</span>
              </button>
            )}

            {/* Privacy note */}
            <div className="mt-2 px-3 py-1.5">
              <p className="text-[9px] leading-tight text-[#8E8795]">
                {lang === 'HI'
                  ? 'डिवाइस घड़ी, मौसम और वैकल्पिक स्थानीय क्षेत्र का उपयोग करता है। लाइव मौसम सेंसर ऐप मोड में आ रहा है।'
                  : 'Uses device clock, season & optional local area — live weather sensor coming in app mode.'}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
