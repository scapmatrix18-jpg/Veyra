/**
 * VERYA — Living Ambient Vibe Canvas
 *
 * Cursor-reactive, Zero-API atmosphere engine rendering 7 living themes:
 *   sakura_whisper, golden_honey, lofi_rain_glass, amber_dusk,
 *   frost_pearl, starlight_firefly, twilight_duet
 *
 * Features:
 *   - Slow breathing Aurora Mesh washes (CSS-driven, no per-frame cost).
 *   - Modular Canvas 2D particle routines per theme.
 *   - Gentle ~2s crossfade on theme switches.
 *   - Cursor/touch-reactive living physics (throttled via refs — zero React
 *     re-renders per frame):
 *       * sakura_whisper / amber_dusk / frost_pearl: particles drift away /
 *         swirl gently around pointer; tap creates a capped blossom ripple.
 *       * starlight_firefly: nearby fireflies drift warmly toward cursor,
 *         twinkle brighter.
 *       * lofi_rain_glass: subtle ring ripple on click/tap.
 *   - Full cleanup of rAF, resize, pointer, media-query, visibility listeners.
 *   - prefers-reduced-motion: static CSS aura only, zero heavy animation.
 *   - `enabled` defaults true; admin whisper mode via data-admin.
 */

import React, { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { useAmbientVibe } from '../../context/AmbientVibeContext';
import type { LivingThemeId } from '../../theme/livingThemeRegistry';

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
  baseSpeed: number;
  wind: number;
  sway: number;
  phase: number;
  color: string;
  subKind: ParticleKind;
  // Ripple/ripple birth state.
  rippleAge: number;
  rippleMax: number;
}

interface PointerState {
  x: number; // 0-1 normalized
  y: number; // 0-1 normalized
  active: boolean;
}

const RIPPLE_POOL_MAX = 8;
const CURSOR_INFLUENCE_RADIUS = 0.25; // normalized radius

/* ------------------------------------------------------------------ */
/* Theme -> particle profile                                          */
/* ------------------------------------------------------------------ */

function particleProfileFor(themeId: LivingThemeId | 'off' | 'auto'): {
  kind: ParticleKind;
  colors: string[];
  count: number;
  speedRange: [number, number];
  alphaScale: number;
} | null {
  if (themeId === 'off' || themeId === 'auto') return null;

  const profiles: Record<
    LivingThemeId,
    {
      kind: ParticleKind;
      colors: string[];
      countDesktop: number;
      countMobile: number;
      speedRange: [number, number];
      alphaScale: number;
    }
  > = {
    sakura_whisper: {
      kind: 'petal',
      colors: ['#ff8fb1', '#ffc8dd', '#f472b6'],
      countDesktop: 44,
      countMobile: 20,
      speedRange: [12, 18],
      alphaScale: 0.58,
    },
    golden_honey: {
      kind: 'dust',
      colors: ['#fbbf24', '#f59e0b', '#fdba74'],
      countDesktop: 36,
      countMobile: 16,
      speedRange: [6, 10],
      alphaScale: 0.42,
    },
    lofi_rain_glass: {
      kind: 'rain',
      colors: ['#60a5fa', '#3b82f6', '#93c5fd'],
      countDesktop: 52,
      countMobile: 24,
      speedRange: [20, 32],
      alphaScale: 0.5,
    },
    amber_dusk: {
      kind: 'leaf',
      colors: ['#a855f7', '#d97706', '#c0845f'],
      countDesktop: 34,
      countMobile: 16,
      speedRange: [10, 16],
      alphaScale: 0.5,
    },
    frost_pearl: {
      kind: 'snow',
      colors: ['#ffffff', '#dbeafe', '#93c5fd'],
      countDesktop: 44,
      countMobile: 20,
      speedRange: [10, 16],
      alphaScale: 0.58,
    },
    starlight_firefly: {
      kind: 'star',
      colors: ['#c4b5fd', '#a78bfa', '#e9d5ff'],
      countDesktop: 40,
      countMobile: 18,
      speedRange: [2, 6],
      alphaScale: 0.45,
    },
    twilight_duet: {
      kind: 'blend',
      colors: ['#ff8fb1', '#ffffff', '#ffc8dd', '#dbeafe'],
      countDesktop: 48,
      countMobile: 22,
      speedRange: [10, 16],
      alphaScale: 0.5,
    },
  };

  const p = profiles[themeId];
  if (!p) return null;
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

function makeParticle(
  kind: ParticleKind,
  colors: string[],
  index: number,
  speedRange: [number, number],
): Particle {
  const subKind =
    kind === 'blend' ? (index % 2 === 0 ? 'petal' : 'snow') : kind;
  return {
    kind: subKind,
    subKind,
    x: Math.random(),
    y: Math.random(),
    depth: 0.35 + Math.random() * 0.65,
    size: subKind === 'snow' ? 1.2 + Math.random() * 3.2 : 4 + Math.random() * 8,
    baseSpeed: randomIn(speedRange),
    wind: (Math.random() - 0.5) * 20,
    sway: 6 + Math.random() * 20,
    phase: Math.random() * Math.PI * 2,
    color: colors[Math.floor(Math.random() * colors.length)],
    rippleAge: 0,
    rippleMax: 0,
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

  // Pointer state — mutated directly from event listeners (zero React renders).
  const pointerRef = useRef<PointerState>({ x: 0.5, y: 0.5, active: false });
  const ripplePoolRef = useRef<Particle[]>([]);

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
    let lastPointerUpdate = 0;

    // Throttle pointer writes to ~30fps to avoid jitter from rapid move events.
    const throttlePointer = (nx: number, ny: number): void => {
      const now = performance.now();
      if (now - lastPointerUpdate < 33) return;
      lastPointerUpdate = now;
      pointerRef.current.x = nx;
      pointerRef.current.y = ny;
      pointerRef.current.active = true;
    };

    const onPointerMove = (event: PointerEvent): void => {
      if (width <= 0 || height <= 0) return;
      throttlePointer(event.clientX / width, event.clientY / height);
    };

    const onTouchMove = (event: TouchEvent): void => {
      if (width <= 0 || height <= 0 || event.touches.length === 0) return;
      const t = event.touches[0];
      throttlePointer(t.clientX / width, t.clientY / height);
    };

    const onPointerDown = (event: PointerEvent): void => {
      if (width <= 0 || height <= 0) return;
      throttlePointer(event.clientX / width, event.clientY / height);
      spawnRipple(event.clientX / width, event.clientY / height);
    };

    const onTouchStart = (event: TouchEvent): void => {
      if (width <= 0 || height <= 0 || event.touches.length === 0) return;
      const t = event.touches[0];
      throttlePointer(t.clientX / width, t.clientY / height);
      spawnRipple(t.clientX / width, t.clientY / height);
    };

    const spawnRipple = (nx: number, ny: number): void => {
      const profile = currentProfile;
      if (!profile) return;
      // Only blossom/ripple on non-rain, non-star themes; ring ripple for rain.
      const kinds = ['petal', 'leaf', 'snow', 'dust', 'blend'];
      if (!kinds.includes(profile.kind) && profile.kind !== 'rain') return;
      if (ripplePoolRef.current.length >= RIPPLE_POOL_MAX) return;

      const ripple = makeParticle(
        profile.kind === 'blend' ? 'petal' : profile.kind,
        profile.colors,
        0,
        profile.speedRange,
      );
      ripple.x = nx;
      ripple.y = ny;
      ripple.size = 2 + Math.random() * 6;
      ripple.baseSpeed = 0;
      ripple.rippleAge = 0;
      ripple.rippleMax = 40 + Math.random() * 40; // frames to fade
      ripplePoolRef.current.push(ripple);
    };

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
        ripplePoolRef.current = [];
        return;
      }
      particles = Array.from({ length: profile.count }, (_, i) =>
        makeParticle(profile.kind, profile.colors, i, profile.speedRange),
      );
      ripplePoolRef.current = [];
    };

    const render = (time: number): void => {
      if (!currentProfile) {
        context.clearRect(0, 0, width, height);
        frame = window.requestAnimationFrame(render);
        return;
      }

      const { alphaScale } = currentProfile;

      if (mode === 'off' || !enabled) {
        context.clearRect(0, 0, width, height);
        frame = window.requestAnimationFrame(render);
        return;
      }

      context.clearRect(0, 0, width, height);

      if (reducedMotion.matches) {
        frame = window.requestAnimationFrame(render);
        return;
      }

      const delta = previousTime ? Math.min((time - previousTime) / 1000, 0.05) : 0;
      previousTime = time;

      const isAdminWhisper = isAdmin;
      const adminAlphaScale = isAdminWhisper ? 0.26 : 1.0;

      const px = pointerRef.current.x;
      const py = pointerRef.current.y;
      const pointerActive = pointerRef.current.active;

      // Update and draw ripple pool.
      for (let i = ripplePoolRef.current.length - 1; i >= 0; i -= 1) {
        const r = ripplePoolRef.current[i];
        r.rippleAge += 1;
        if (r.rippleAge > r.rippleMax) {
          ripplePoolRef.current.splice(i, 1);
          continue;
        }
        const progress = r.rippleAge / r.rippleMax;
        const rippleAlpha = (1 - progress) * 0.6 * adminAlphaScale;
        const rippleSize = r.size * (1 + progress * 3);
        context.save();
        context.globalAlpha = rippleAlpha;
        context.fillStyle = r.color;
        context.strokeStyle = r.color;
        context.lineWidth = Math.max(0.65, rippleSize * 0.14);
        context.shadowColor = r.color;
        context.shadowBlur = rippleSize * 0.6;
        context.translate(r.x * width, r.y * height);
        if (r.kind === 'petal') {
          context.rotate(time / 2000 + r.phase);
          drawPetal(context, rippleSize);
        } else if (r.kind === 'rain') {
          // Circular arc ring ripple for rain (not a filled square).
          context.beginPath();
          context.arc(0, 0, rippleSize, 0, Math.PI * 2);
          context.stroke();
        } else {
          drawSnowflake(context, rippleSize);
        }
        context.restore();
      }

      for (const particle of particles) {
        let alpha = particle.depth * alphaScale * adminAlphaScale;
        if (alpha <= 0.005) continue;

        // Base physics.
        particle.y += (particle.baseSpeed * delta) / Math.max(height, 1);
        particle.x +=
          ((particle.wind +
            Math.sin(time / 1300 + particle.phase) * particle.sway) *
            delta) /
          Math.max(width, 1);

        // Cursor-reactive living physics.
        if (pointerActive) {
          const dx = px - particle.x;
          const dy = py - particle.y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < CURSOR_INFLUENCE_RADIUS && dist > 0.001) {
            const force = (1 - dist / CURSOR_INFLUENCE_RADIUS) * 0.02;
            // Gentle swirl/drift away or toward depending on theme.
            const toward =
              particle.kind === 'star' ? 1 : -1; // fireflies toward, others drift away
            particle.x += (dx / dist) * force * toward;
            particle.y += (dy / dist) * force * toward;
            // Brighter twinkle when cursor near.
            alpha = Math.min(alpha * 1.3, 0.9);
          }
        }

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

    const onResize = (): void => {
      resize();
    };

    resize();
    window.addEventListener('resize', onResize, { passive: true });
    document.addEventListener('visibilitychange', onVisibilityChange);
    const onReducedMotionChange = (): void => {
      // rAF loop continues; render() checks reducedMotion.matches each frame.
    };
    reducedMotion.addEventListener('change', onReducedMotionChange);

    // Pointer listeners — passive where possible.
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('touchstart', onTouchStart, { passive: true });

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
      reducedMotion.removeEventListener('change', onReducedMotionChange);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('touchstart', onTouchStart);
      // dataset.vibe is owned by AmbientVibeContext.applyThemeToRoot and is
      // managed on every theme switch here; do not wipe it during theme
      // transitions. Only clear the canvas pixels on teardown.
      context.clearRect(0, 0, width, height);
    };
  }, [enabled, activeTheme, mode, isAdmin]);

  return <canvas ref={canvasRef} aria-hidden="true" className={CANVAS_CLASS} />;
};
