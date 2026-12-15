import React from 'react';

interface SnowParticle {
  id: number;
  leftPct: number;
  sizePx: number;
  durationSec: number;
  delaySec: number;
  driftPx: number;
  opacity: number;
}

interface PetalParticle {
  id: number;
  leftPct: number;
  sizePx: number;
  durationSec: number;
  delaySec: number;
  swayPx: number;
  rotDeg: number;
  variant: 0 | 1 | 2;
}

const SNOW_PARTICLES: readonly SnowParticle[] = Array.from({ length: 24 }, (_, idx) => ({
  id: idx,
  leftPct: (idx * 4.3 + 2) % 98,
  sizePx: 2 + (idx % 4),
  durationSec: 11 + (idx % 7) * 1.8,
  delaySec: -(idx * 0.9),
  driftPx: idx % 2 === 0 ? 28 : -24,
  opacity: 0.26 + (idx % 4) * 0.14,
}));

const PETAL_PARTICLES: readonly PetalParticle[] = Array.from({ length: 16 }, (_, idx) => ({
  id: idx,
  leftPct: (idx * 6.4 + 3) % 96,
  sizePx: 14 + (idx % 4) * 4,
  durationSec: 14 + (idx % 5) * 2.4,
  delaySec: -(idx * 1.3),
  swayPx: idx % 2 === 0 ? 64 : -56,
  rotDeg: (idx * 47) % 360,
  variant: (idx % 3) as 0 | 1 | 2,
}));

export const AmbientBlossomSnowLayer: React.FC<{ enabled: boolean }> = ({ enabled }) => {
  if (!enabled) return null;

  return (
    <div aria-hidden="true" className="fixed inset-0 pointer-events-none z-0 overflow-hidden">
      <style>{`
        @keyframes veryaSnowDrift {
          0% { transform: translate3d(0px, -12vh, 0); }
          50% { transform: translate3d(var(--snow-drift, 24px), 48vh, 0); }
          100% { transform: translate3d(calc(var(--snow-drift, 24px) * -0.4), 108vh, 0); }
        }
        @keyframes veryaPetalFall {
          0% { transform: translate3d(0px, -14vh, 0) rotate3d(1, 1, 1, var(--petal-rot, 0deg)); }
          35% { transform: translate3d(var(--petal-sway, 55px), 32vh, 0) rotate3d(1, -1, 1, calc(var(--petal-rot, 0deg) + 140deg)); }
          70% { transform: translate3d(calc(var(--petal-sway, 55px) * -0.5), 70vh, 0) rotate3d(-1, 1, 1, calc(var(--petal-rot, 0deg) + 260deg)); }
          100% { transform: translate3d(calc(var(--petal-sway, 55px) * 0.6), 110vh, 0) rotate3d(1, 1, -1, calc(var(--petal-rot, 0deg) + 390deg)); }
        }
        .verya-snow-flake { animation: veryaSnowDrift linear infinite; will-change: transform; }
        .verya-pink-petal { animation: veryaPetalFall ease-in-out infinite; will-change: transform; }
        @media (prefers-reduced-motion: reduce) {
          .verya-snow-flake, .verya-pink-petal { animation: none !important; display: none !important; }
        }
      `}</style>

      <div
        className="absolute -top-24 -left-24 w-96 h-96 rounded-full blur-3xl"
        style={{ background: 'radial-gradient(circle, rgba(255,126,182,0.14) 0%, transparent 70%)' }}
      />
      <div
        className="absolute top-1/3 -right-24 w-80 h-80 rounded-full blur-3xl"
        style={{ background: 'radial-gradient(circle, rgba(255,214,234,0.08) 0%, transparent 70%)' }}
      />

      {SNOW_PARTICLES.map((s) => (
        <span
          key={`snow-${s.id}`}
          className="verya-snow-flake absolute top-0 rounded-full bg-white"
          style={
            {
              left: `${s.leftPct}%`,
              width: `${s.sizePx}px`,
              height: `${s.sizePx}px`,
              opacity: s.opacity,
              boxShadow: '0 0 8px rgba(255, 235, 245, 0.85)',
              animationDuration: `${s.durationSec}s`,
              animationDelay: `${s.delaySec}s`,
              '--snow-drift': `${s.driftPx}px`,
            } as React.CSSProperties
          }
        />
      ))}

      {PETAL_PARTICLES.map((p) => {
        const fillColor = p.variant === 0 ? '#FF7EB6' : p.variant === 1 ? '#FFB7D5' : '#F472B6';
        return (
          <svg
            key={`petal-${p.id}`}
            viewBox="0 0 32 32"
            className="verya-pink-petal absolute top-0"
            style={
              {
                left: `${p.leftPct}%`,
                width: `${p.sizePx}px`,
                height: `${p.sizePx}px`,
                opacity: 0.55,
                filter: p.variant === 2 ? 'blur(0.7px)' : 'none',
                animationDuration: `${p.durationSec}s`,
                animationDelay: `${p.delaySec}s`,
                '--petal-sway': `${p.swayPx}px`,
                '--petal-rot': `${p.rotDeg}deg`,
              } as React.CSSProperties
            }
          >
            <path
              d="M16 2 C25 6, 29 17, 21 27 C17 31, 11 29, 8 23 C4 15, 8 6, 16 2 Z"
              fill={fillColor}
              fillOpacity="0.82"
            />
            <path
              d="M16 4 C15 12, 14 20, 13 27"
              stroke="#FFE4F0"
              strokeWidth="1"
              strokeOpacity="0.55"
              fill="none"
            />
          </svg>
        );
      })}
    </div>
  );
};
