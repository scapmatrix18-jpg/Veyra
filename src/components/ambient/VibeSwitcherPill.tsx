/**
 * VERYA — Living Vibe Switcher Pill
 *
 * Sleek obsidian Liquid Glass popover/sheet triggered by the existing header
 * pill. Keyboard accessible, ESC / outside-click to close, zero mobile header
 * overflow.
 *
 * Shows:
 *   - Active auto detection summary chip (no raw coordinates ever displayed)
 *   - Auto (Smart Device) + all 7 living themes (EN/HI) + Off
 *   - Opt-in "Refine with approximate area" toggle & Clear button
 *   - Honest footer note
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { usePlatform } from '../../context/PlatformContext';
import { useAmbientVibe } from '../../context/AmbientVibeContext';
import {
  LIVING_THEME_BY_ID,
  type LivingThemeId,
} from '../../theme/livingThemeRegistry';

const POPOVER_ID = 'veyra-living-vibe-popover';

type SwitcherOption = { value: LivingThemeMode; label: string; glyph: string };

type LivingThemeMode = 'auto' | LivingThemeId | 'off';

function buildOptions(lang: 'EN' | 'HI'): SwitcherOption[] {
  const t = (id: LivingThemeId) =>
    lang === 'HI'
      ? LIVING_THEME_BY_ID.get(id)!.label.HI
      : LIVING_THEME_BY_ID.get(id)!.label.EN;
  const g = (id: LivingThemeId) => LIVING_THEME_BY_ID.get(id)!.glyph;

  return [
    { value: 'auto', label: lang === 'HI' ? 'ऑटो (स्मार्ट डिवाइस)' : 'Auto (Smart Device)', glyph: '🤖' },
    { value: 'sakura_whisper', label: t('sakura_whisper'), glyph: g('sakura_whisper') },
    { value: 'golden_honey', label: t('golden_honey'), glyph: g('golden_honey') },
    { value: 'lofi_rain_glass', label: t('lofi_rain_glass'), glyph: g('lofi_rain_glass') },
    { value: 'amber_dusk', label: t('amber_dusk'), glyph: g('amber_dusk') },
    { value: 'frost_pearl', label: t('frost_pearl'), glyph: g('frost_pearl') },
    { value: 'starlight_firefly', label: t('starlight_firefly'), glyph: g('starlight_firefly') },
    { value: 'twilight_duet', label: t('twilight_duet'), glyph: g('twilight_duet') },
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
  const currentTheme =
    activeTheme === 'off' ? null : LIVING_THEME_BY_ID.get(activeTheme as LivingThemeId);

  const close = useCallback(() => setOpen(false), []);

  const handleOptionSelect = useCallback(
    (value: LivingThemeMode): void => {
      setMode(value);
      close();
      // Return focus to the pill when the popover closes.
      void pillRef.current?.focus();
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
    void pillRef.current?.focus();
  }, [locationRefining, requestLocation, clearLocation]);

  // Outside click / ESC handling with full cleanup and focus restoration.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        close();
        void pillRef.current?.focus();
      }
    };
    const onClick = (event: MouseEvent): void => {
      const pill = pillRef.current;
      const popover = popoverRef.current;
      if (pill && !pill.contains(event.target as Node)) {
        if (popover && !popover.contains(event.target as Node)) {
          close();
          void pillRef.current?.focus();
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
  }, [open, close]);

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
          aria-labelledby="veyra-living-vibe-pill"
          className="absolute right-0 mt-2 w-72 rounded-[20px] border border-white/10 bg-[#09070D]/90 backdrop-blur-2xl p-2 shadow-2xl z-40 text-xs"
        >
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
            <button
              role="menuitemcheckbox"
              aria-checked={locationRefining}
              type="button"
              onClick={toggleLocation}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-left transition-colors hover:bg-white/[0.03]"
            >
              <span className="w-5 text-center">📍</span>
              <div className="flex-1">
                <div className="text-[10px] font-bold text-[#F8FAFC]">
                  {lang === 'HI' ? 'अनुमानित क्षेत्र से परिशोधित करें' : 'Refine with approximate area'}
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
                <span>{lang === 'HI' ? 'क्षेत्र हटाएं' : 'Clear area'}</span>
              </button>
            )}

            <div className="mt-2 px-3 py-1.5">
              <p className="text-[9px] leading-tight text-[#8E8795]">
                {lang === 'HI'
                  ? 'डिवाइस घड़ी, मौसम और वैकल्पिक स्थानीय क्षेत्र का उपयोग करता है। लाइव सेंसर मोड भविष्य के ऐप के लिए तैयार।'
                  : 'Lives on your device clock & season · live sensor mode ready for future app.'}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
