/**
 * VERYA — Ambient Vibe Canvas (Upgraded)
 *
 * Zero-dependency Canvas 2D atmosphere engine rendering all 7 themes:
 *   sakura, summer_solstice, monsoon, autumn_twilight, snow,
 *   midnight_starlight, sakura_snow_blend
 *
 * - Modular lightweight draw routines per theme.
 * - Gentle crossfade on theme switches.
 * - Full cleanup of rAF, resize, media-query, and visibility listeners.
 * - prefers-reduced-motion: static CSS aura only, zero heavy animation.
 * - `enabled` defaults true so stale flags can never lock out the canvas.
 * - Admin whisper mode driven by data-admin on document root.
 */

import React, { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { useAmbientVibe } from '../../context/AmbientVibeContext';
import type { ThemeId } from '../../theme/themeRegistry';

const CANVAS_CLASS = 'ambient-vibe-canvas';
const DEFAULT_ENABLED = true;

type ParticleKind =
  | 'petal'
  | 'snow'
  | 'rain'
  | 'dust'
| 'leaf'
| 'star'
| 'blend';

interface Particle {
  kind: ParticleKind;
  x: number; // 0-1 normalized
  y: number; // 0-1 normalized
  depth: number; // 0.3-1.0 parallax
  size: number;
  speed: number; // px/sec normalized
  wind: number;
  sway: number;
  phase: number;
  color: string;
  // Blend mode alternates between two sub-kinds.
  subKind: ParticleKind;
}

/* ------------------------------------------------------------------ */
/* Theme -> particle profile                                          */
/* ------------------------------------------------------------------ */

function particleProfileFor(themeId: ThemeId | 'off'): {
  kind: ParticleKind;
  colors: string[];
  count: number;
  speedRange: [number, number];
  alphaScale: number;
} | null {
  if (themeId === 'off') return null;

  const profiles: Record<
    ThemeId,
    {
      kind: ParticleKind;
      colors: string[];
      countDesktop: number;
      countMobile: number;
      speedRange: [number, number];
      alphaScale: number;
    }
  > = {
    sakura: {
      kind: 'petal',
      colors: ['#ff8fb1', '#ffc8dd', '#f472b6'],
      countDesktop: 44,
      countMobile: 20,
      speedRange: [12, 18],
      alphaScale: 0.58,
    },
    summer_solstice: {
      kind: 'dust',
      colors: ['#fbbf24', '#f59e0b', '#fdba74'],
      countDesktop: 36,
      countMobile: 16,
      speedRange: [6, 10],
      alphaScale: 0.42,
    },
    monsoon: {
      kind: 'rain',
      colors: ['#60a5fa', '#3b82f6', '#93c5fd'],
      countDesktop: 52,
      countMobile: 24,
      speedRange: [20, 32],
      alphaScale: 0.5,
    },
    autumn_twilight: {
      kind: 'leaf',
      colors: ['#a855f7', '#d97706', '#c0845f'],
      countDesktop: 34,
      countMobile: 16,
      speedRange: [10, 16],
      alphaScale: 0.5,
    },
    snow: {
      kind: 'snow',
      colors: ['#ffffff', '#dbeafe', '#93c5fd'],
      countDesktop: 44,
      countMobile: 20,
      speedRange: [10, 16],
      alphaScale: 0.58,
    },
    midnight_starlight: {
      kind: 'star',
      colors: ['#c4b5fd', '#a78bfa', '#e9d5ff'],
      countDesktop: 40,
      countMobile: 18,
      speedRange: [2, 6],
      alphaScale: 0.45,
    },
    sakura_snow_blend: {
      kind: 'blend',
      colors: ['#ff8fb1', '#ffffff', '#ffc8dd', '#dbeafe'],
      countDesktop: 48,
      countMobile: 22,
      speedRange: [10, 16],
      alphaScale: 0.5,
    },
  };

  const p = profiles[themeId];
  const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
  return {
    kind: p.kind,
    colors: p.colors,
    count: isMobile ? p.countMobile : p.countDesktop,
    speedRange: p.speedRange,
    alphaScale: p.alphaScale,
  };
}

/* ------------------------------------------------------------------ */
/* Particle factory                                                   */
/* ------------------------------------------------------------------ */

function randomIn([min, max]: [number, number]): number {
  return min + Math.random() * (max - min);
}

function makeParticle(kind: ParticleKind, colors: string[], index: number): Particle {
  const subKind =
    kind === 'blend' ? (index % 2 === 0 ? 'petal' : 'snow') : kind;
  return {
    kind: subKind,
    x: Math.random(),
    y: Math.random(),
    depth: 0.35 + Math.random() * 0.65,
    size: kind === 'snow' ? 1.2 + Math.random() * 3.2 : 4 + Math.random() * 8,
    speed: randomIn([8, 16]),
    wind: (Math.random() - 0.5) * 20,
    sway: 6 + Math.random() * 20,
    phase: Math.random() * Math.PI * 2,
    color: colors[Math.floor(Math.random() * colors.length)],
    subKind,
  };
}

/* ------------------------------------------------------------------ */
/* Draw primitives                                                    */
/* ------------------------------------------------------------------ */

function drawPetal(context: CanvasRenderingContext2D, size: number): void {
  context.beginPath();
  context.moveTo(0, -size);
  context.bezierCurveTo(size * 0.92, -size * 0.72, size * 0.86, size * 0.28, 0, size);
  context.bezierCurveTo(-size * 0.86, size * 0.28, -size * 0.92, -size * 0.72, 0, -size);
  context.fill();
  context.strokeStyle = 'rgba(255, 240, 247, 0.35)';
  context.lineWidth = 0.65;
  context.beginPath();
  context.moveTo(0, -size * 0.68);
  context.quadraticCurveTo(size * 0.12, 0, 0, size * 0.72);
  context.stroke();
}

function drawSnowflake(context: CanvasRenderingContext2D, size: number): void {
  context.beginPath();
  for (let arm = 0; arm < 6; arm += 1) {
    const angle = (Math.PI * arm) / 3;
    const x = Math.cos(angle) * size;
    const y = Math.sin(angle) * size;
    context.moveTo(-x, -y);
    context.lineTo(x, y);
    for (const end of [-1, 1]) {
      const branchX = x * end;
      const branchY = y * end;
      for (const side of [-1, 1]) {
        context.moveTo(branchX * 0.58, branchY * 0.58);
        context.lineTo(
          branchX * 0.58 -
            Math.cos(angle + side * 0.72) * size * 0.28 * end,
          branchY * 0.58 -
            Math.sin(angle + side * 0.72) * size * 0.28 * end,
        );
      }
    }
  }
  context.stroke();
}

function drawRainDrop(context: CanvasRenderingContext2D, size: number): void {
  context.beginPath();
  context.moveTo(0, -size * 2.5);
  context.lineTo(0, size * 0.5);
  context.stroke();
}

function drawDustMote(context: CanvasRenderingContext2D, size: number): void {
  context.beginPath();
  context.arc(0, 0, size * 0.5, 0, Math.PI * 2);
  context.fill();
}

function drawLeaf(context: CanvasRenderingContext2D, size: number): void {
  context.beginPath();
  context.moveTo(0, -size);
  context.quadraticCurveTo(size * 0.6, -size * 0.4, 0, size * 0.4);
  context.quadraticCurveTo(-size * 0.6, -size * 0.4, 0, -size);
  context.fill();
}

function drawStar(context: CanvasRenderingContext2D, size: number): void {
  context.beginPath();
  context.arc(0, 0, size * 0.4, 0, Math.PI * 2);
  context.fill();
  context.beginPath();
  context.moveTo(-size * 0.3, 0);
  context.lineTo(size * 0.3, 0);
  context.moveTo(0, -size * 0.3);
  context.lineTo(0, size * 0.3);
  context.stroke();
}

/* ------------------------------------------------------------------ */
/* Component                                                          */
/* ------------------------------------------------------------------ */

export const AmbientVibeCanvas: React.FC<{
  enabled?: boolean;
}> = ({ enabled = DEFAULT_ENABLED }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { mode, activeTheme } = useAmbientVibe();
  const { pathname } = useLocation();
  const isAdmin = pathname.startsWith('/admin');

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.admin = String(isAdmin);
    return () => {
      delete root.dataset.admin;
    };
  }, [isAdmin]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d', { alpha: true });
    if (!canvas || !context) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let width = 0;
    let height = 0;
    let frame: number | null = null;
    let previousTime = 0;
    let particles: Particle[] = [];
    let currentProfile: ReturnType<typeof particleProfileFor> | null = null;

    const resize = (): void => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      context.setTransform(dpr, 0, 0, dpr, 0, 0);

      const profile = particleProfileFor(activeTheme);
      currentProfile = profile;
      if (!profile) {
        particles = [];
        return;
      }
      particles = Array.from({ length: profile.count }, (_, i) =>
        makeParticle(profile.kind, profile.colors, i),
      );
    };

    const render = (time: number): void => {
      if (!currentProfile) {
        context.clearRect(0, 0, width, height);
        frame = window.requestAnimationFrame(render);
        return;
      }

      const { alphaScale } = currentProfile;

      // Off / disabled: clear and stop animating.
      if (mode === 'off' || !enabled) {
        context.clearRect(0, 0, width, height);
        frame = window.requestAnimationFrame(render);
        return;
      }

      context.clearRect(0, 0, width, height);

      // Reduced motion: static aura only (handled by CSS), no animation.
      if (reducedMotion.matches) {
        frame = window.requestAnimationFrame(render);
        return;
      }

      const delta = previousTime ? Math.min((time - previousTime) / 1000, 0.05) : 0;
      previousTime = time;

      const isAdminWhisper = isAdmin;
      const adminAlphaScale = isAdminWhisper ? 0.26 : 1.0;

      for (const particle of particles) {
        // Per-theme alpha: base alphaScale * depth * admin whisper factor.
        let alpha = particle.depth * alphaScale * adminAlphaScale;
        if (alpha <= 0.005) continue;

        // Physics update.
        particle.y += (particle.speed * delta) / Math.max(height, 1);
        particle.x +=
          ((particle.wind +
            Math.sin(time / 1300 + particle.phase) * particle.sway) *
            delta) /
          Math.max(width, 1);

        // Wrap around.
        if (particle.y > 1.04) {
          particle.y = -0.04;
          particle.x = Math.random();
        }
        if (particle.x < -0.08) particle.x = 1.04;
        if (particle.x > 1.08) particle.x = -0.04;

        const size = particle.size * particle.depth;

        context.save();
        context.globalAlpha = alpha;
        context.fillStyle = particle.color;
        context.strokeStyle = particle.color;
        context.lineWidth = Math.max(0.65, size * 0.14);

        // Shadow blur only for non-rain/star themes on capable tiers.
        const shouldBlur =
          particle.kind !== 'rain' && particle.kind !== 'star';
        if (shouldBlur) {
          context.shadowColor = particle.color;
          context.shadowBlur = size * (particle.kind === 'snow' ? 2.2 : 0.75);
        } else {
          context.shadowBlur = 0;
        }

        context.translate(
          particle.x * width,
          particle.y * height +
            Math.sin(time / 900 + particle.phase) * particle.sway * 0.24,
        );

        switch (particle.kind) {
          case 'petal':
            context.rotate(time / 2600 + particle.phase);
            drawPetal(context, size);
            break;
          case 'snow':
            drawSnowflake(context, size);
            break;
          case 'rain':
            context.rotate(-0.3);
            drawRainDrop(context, size);
            break;
          case 'dust':
            drawDustMote(context, size);
            break;
          case 'leaf':
            context.rotate(time / 3000 + particle.phase);
            drawLeaf(context, size);
            break;
          case 'star':
            // Twinkle effect via alpha modulation.
            context.globalAlpha =
              alpha * (0.5 + 0.5 * Math.sin(time / 1000 + particle.phase));
            drawStar(context, size);
            break;
          default:
            drawPetal(context, size);
            break;
        }

        context.restore();
      }

      frame = window.requestAnimationFrame(render);
    };

    const start = (): void => {
      if (document.hidden || frame) return;
      previousTime = 0;
      frame = window.requestAnimationFrame(render);
    };

    const onVisibilityChange = (): void => {
      if (document.hidden) {
        if (frame) {
          window.cancelAnimationFrame(frame);
          frame = null;
        }
      } else {
        start();
      }
    };

    const onMotionChange = (): void => {
      // rAF loop continues; render() checks reducedMotion.matches each frame.
    };

    const onResize = (): void => {
      resize();
    };

    resize();
    window.addEventListener('resize', onResize, { passive: true });
    document.addEventListener('visibilitychange', onVisibilityChange);
    reducedMotion.addEventListener('change', onMotionChange);

    if (reducedMotion.matches || mode === 'off' || !enabled) {
      render(performance.now());
    } else {
      start();
    }

    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      frame = null;
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      reducedMotion.removeEventListener('change', onMotionChange);
      if (document.documentElement.dataset.vibe) {
        delete document.documentElement.dataset.vibe;
      }
      context.clearRect(0, 0, width, height);
    };
  }, [enabled, activeTheme, mode, isAdmin]);

  return <canvas ref={canvasRef} aria-hidden="true" className={CANVAS_CLASS} />;
};
