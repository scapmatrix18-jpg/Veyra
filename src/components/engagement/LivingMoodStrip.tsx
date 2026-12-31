/**
 * VERYA — Living Mood Strip (Customer Portal Only)
 *
 * Compact, non-intrusive single Liquid Glass bar placed near the top of the
 * Customer discovery/home view. Zero pushy popups/modals.
 *
 * Ethical Hook Loop (Trigger → Effortless Action → Warm Variable Reward →
 * Personal Investment):
 *   - Trigger: warm live greeting rotated by time phase & theme.
 *   - Effortless Action: 1-tap mood chips.
 *   - Warm Variable Reward: gentle ripple + collected theme stamp badge.
 *   - Personal Investment: mood preference + stamp collection remembered locally.
 *
 * No red notification dots, no guilt copy, no fake timers, no coercion.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { Coffee, BookOpen, Sparkles, ChevronRight } from 'lucide-react';
import { usePlatform } from '../../context/PlatformContext';
import { useAmbientVibe, type MoodId, type LivingThemeId } from '../../context/AmbientVibeContext';
import { advanceGreetingSeed, pickFreshGreeting } from '../../theme/livingRetentionStore';

const MOOD_CHIPS: ReadonlyArray<{
  id: MoodId;
  label: { EN: string; HI: string };
  icon: React.ElementType;
  glyph: string;
}> = [
  {
    id: 'quiet_coffee',
    label: { EN: 'Quiet Coffee', HI: 'शांत कॉफ़ी' },
    icon: Coffee,
    glyph: '☕',
  },
  {
    id: 'evening_walk',
    label: { EN: 'Evening Walk', HI: 'शाम की सैर' },
    icon: Sparkles,
    glyph: '🚶‍♂️',
  },
  {
    id: 'books_talk',
    label: { EN: 'Books & Talk', HI: 'पुस्तकें और बातचीत' },
    icon: BookOpen,
    glyph: '📖',
  },
  {
    id: 'surprise_me',
    label: { EN: 'Surprise Me', HI: 'आश्चर्यचकित करें' },
    icon: Sparkles,
    glyph: '✨',
  },
];

const THEME_STAMP_GLYPHS: Record<string, string> = {
  sakura_whisper: '🌸',
  golden_honey: '☀️',
  lofi_rain_glass: '🌧️',
  amber_dusk: '🍁',
  frost_pearl: '❄️',
  starlight_firefly: '✦',
  twilight_duet: '🌸❄️',
};

export const LivingMoodStrip: React.FC<{
  onMoodSelect?: (moodId: MoodId) => void;
}> = ({ onMoodSelect }) => {
  const { lang } = usePlatform();
  const {
    activeTheme,
    resolvedContext,
    retention,
    setMode,
    selectMood,
  } = useAmbientVibe();

  const [selectedMood, setSelectedMood] = useState<MoodId | null>(
    retention.preferredMoodId,
  );
  const [showTray, setShowTray] = useState(false);

  const timePhase = resolvedContext?.timeOfDay ?? 'afternoon';
  const greetingTheme = activeTheme !== 'off' ? activeTheme : 'sakura_whisper';
  // Deterministic greeting from the current seed — NO localStorage write
  // during render (seed rotation happens in the effect below).
  const greeting = pickFreshGreeting(greetingTheme, timePhase, lang, retention.greetingSeed);

  const handleMood = useCallback((moodId: MoodId): void => {
    setSelectedMood(moodId);
    selectMood(moodId);
    onMoodSelect?.(moodId);
  }, [selectMood, onMoodSelect]);

  const handleSurprise = useCallback((): void => {
    const pool = MOOD_CHIPS.filter((chip) => chip.id !== 'surprise_me');
    const random = pool[Math.floor(Math.random() * pool.length)];
    setSelectedMood(random.id);
    selectMood(random.id);
    onMoodSelect?.(random.id);
  }, [selectMood, onMoodSelect]);

  // Advance the greeting rotation after render so each cycle shows a fresh
  // greeting without writing to localStorage during render.
  useEffect(() => {
    if (activeTheme !== 'off') {
      void advanceGreetingSeed();
    }
  }, [activeTheme, timePhase, lang]);

  const toggleTray = useCallback((): void => {
    setShowTray((prev) => !prev);
  }, []);

  const collectedCount = retention.collectedThemeStamps.length;
  const hasCurrentThemeStamp =
    activeTheme !== 'off' &&
    retention.collectedThemeStamps.includes(activeTheme);

  return (
    <section
      className="veyra-liquid-surface veyra-mood-strip rounded-[20px] p-3 sm:p-4 mb-5 border border-white/10"
    >
      {/* Header: greeting + context chip */}
      <div className="veyra-mood-strip__header">
        <div className="flex-1">
          <p className="veyra-mood-strip__greeting">{greeting}</p>
          {resolvedContext && (
            <p className="veyra-mood-strip__subtitle">
              {lang === 'HI'
                ? `${resolvedContext.season} • ${resolvedContext.timeOfDay.replace('_', ' ')}`
                : `${resolvedContext.season.charAt(0).toUpperCase() + resolvedContext.season.slice(1)} • ${resolvedContext.timeOfDay.replace('_', ' ')}`}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={toggleTray}
          aria-expanded={showTray}
          className="h-9 px-2.5 rounded-full text-[9px] font-bold text-[#B8AEBF] hover:text-[#F8FAFC] hover:bg-white/[0.04] transition-colors"
        >
          {showTray
            ? lang === 'HI'
              ? 'मोड़ें'
              : 'Collapse'
            : lang === 'HI'
              ? 'मोहरें'
              : 'Stamps'
          } <ChevronRight className="w-3 h-3 ml-0.5" />
        </button>
      </div>

      {/* Mood chips */}
      <div className="veyra-mood-strip__chips">
        {MOOD_CHIPS.map((chip) => {
          const isSelected = selectedMood === chip.id;
          const Icon = chip.icon;
          return (
            <button
              key={chip.id}
              type="button"
              role="button"
              aria-pressed={isSelected}
              onClick={
                chip.id === 'surprise_me' ? handleSurprise : () => handleMood(chip.id)
              }
              className={`flex items-center gap-2 px-3 py-2 rounded-xl text-[11px] font-bold transition-all ${
                isSelected
                  ? 'bg-[#FF7EB6]/20 text-[#FFB3D1] border border-[#FF7EB6]/30 shadow-[0_0_14px_rgba(255,126,182,0.25)]'
                  : 'text-[#B8AEBF] border border-white/5 hover:bg-white/[0.03] hover:text-[#F8FAFC] hover:border-white/10'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${isSelected ? 'text-[#FFB3D1]' : 'text-[#8E8795]'}`} />
              <span>{chip.glyph}</span>
              <span className="hidden sm:inline">{lang === 'HI' ? chip.label.HI : chip.label.EN}</span>
            </button>
          );
        })}
      </div>

      {/* Stamp tray (collapsible) */}
      {showTray && (
        <div className="veyra-stamp-tray">
          <div
            className="veyra-stamp-tray__header"
            onClick={toggleTray}
            role="button"
            tabIndex={0}
          >
            <span>
              {collectedCount}
              {lang === 'HI' ? ' शांत विज़िट' : ' calm visits'} ·
              {collectedCount}
              {lang === 'HI' ? ' संध्या मोहरें' : ' twilight stamps'}
            </span>
            <span className="text-[9px] text-[#B8AEBF]">
              {lang === 'HI' ? 'अर्जित की गई थीम मोहरें' : 'Collected theme stamps'}
            </span>
          </div>
          <div className="veyra-stamp-tray__grid">
            {Object.entries(THEME_STAMP_GLYPHS).map(([themeId, glyph]) => {
              const livingThemeId = themeId as LivingThemeId;
              const collected = retention.collectedThemeStamps.includes(livingThemeId);
              const isCurrent =
                activeTheme !== 'off' && livingThemeId === activeTheme;
              return (
                <button
                  key={themeId}
                  type="button"
                  onClick={() => void setMode(livingThemeId)}
                  className={`veyra-stamp ${collected || isCurrent ? 'collected' : ''} ${isCurrent ? 'ring-1 ring-[#FFB3D1]' : ''}`}
                  title={collected || isCurrent ? 'Collected' : 'Not yet experienced'}
                  aria-label={
                    collected || isCurrent
                      ? `Collected: ${livingThemeId}`
                      : `Experience: ${livingThemeId}`
                  }
                >
                  {glyph}
                </button>
              );
            })}
            {!hasCurrentThemeStamp && activeTheme !== 'off' && (
              <div className="text-[9px] text-[#B8AEBF] mt-1">
                {lang === 'HI'
                  ? 'वर्तमान थीम का अनुभव करें एक मोहर अर्जित करने के लिए'
                  : 'Experience the current theme to earn its stamp'}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
