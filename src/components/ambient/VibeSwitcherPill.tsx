import React from 'react';
import { useAmbientVibe, type AmbientVibeMode } from '../../context/AmbientVibeContext';

const MODES: ReadonlyArray<{ value: AmbientVibeMode; label: string }> = [
  { value: 'auto', label: 'Auto' },
  { value: 'sakura', label: 'Sakura' },
  { value: 'snow', label: 'Snow' },
  { value: 'off', label: 'Off' },
];

export const VibeSwitcherPill: React.FC = () => {
  const { mode, setMode } = useAmbientVibe();

  return (
    <label className="ambient-vibe-switcher inline-flex h-10 items-center rounded-full border px-2.5">
      <span className="sr-only">Ambient atmosphere</span>
      <select
        aria-label="Ambient atmosphere"
        value={mode}
        onChange={(event) => setMode(event.target.value as AmbientVibeMode)}
        className="max-w-[76px] appearance-none bg-transparent text-[11px] font-bold text-[#F8FAFC] outline-none"
      >
        {MODES.map((option) => (
          <option key={option.value} value={option.value} className="bg-[#14101B]">
            {option.label}
          </option>
        ))}
      </select>
      <span aria-hidden="true" className="ml-1 text-[9px] text-[#B8AEBF]">⌄</span>
    </label>
  );
};
