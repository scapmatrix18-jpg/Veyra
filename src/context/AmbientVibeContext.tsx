import React, { createContext, useContext, useEffect, useState } from 'react';

export type AmbientVibeMode = 'auto' | 'sakura' | 'snow' | 'off';

interface AmbientVibeContextValue {
  mode: AmbientVibeMode;
  setMode: (mode: AmbientVibeMode) => void;
}

const STORAGE_KEY = 'veyra-ambient-vibe';
const AmbientVibeContext = createContext<AmbientVibeContextValue | null>(null);

function readStoredMode(): AmbientVibeMode {
  if (typeof window === 'undefined') return 'auto';
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return stored === 'sakura' || stored === 'snow' || stored === 'off' ? stored : 'auto';
  } catch {
    return 'auto';
  }
}

export const AmbientVibeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [mode, setMode] = useState<AmbientVibeMode>(readStoredMode);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(STORAGE_KEY, mode);
    } catch {
      // Ambient mode remains usable when browser storage is unavailable.
    }
  }, [mode]);

  return (
    <AmbientVibeContext.Provider value={{ mode, setMode }}>
      {children}
    </AmbientVibeContext.Provider>
  );
};

export function useAmbientVibe(): AmbientVibeContextValue {
  const context = useContext(AmbientVibeContext);
  if (!context) {
    throw new Error('useAmbientVibe must be used within AmbientVibeProvider');
  }
  return context;
}
