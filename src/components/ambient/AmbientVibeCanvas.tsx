import React, { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { useAmbientVibe } from '../../context/AmbientVibeContext';

type ParticleKind = 'sakura' | 'snow';

interface Particle {
  kind: ParticleKind;
  x: number;
  y: number;
  depth: number;
  size: number;
  speed: number;
  wind: number;
  sway: number;
  phase: number;
  color: string;
}

const SAKURA_COLORS = ['#ff8fb1', '#ffc8dd', '#f472b6'];
const SNOW_COLORS = ['#ffffff', '#dbeafe', '#93c5fd'];
const CYCLE_SECONDS = 76;
const BLEND_SECONDS = 6;
const BLEND_START = 35;

function ease(value: number): number {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}

function phaseFor(mode: string, elapsed: number): { sakura: number; snow: number; phase: string } {
  if (mode === 'sakura') return { sakura: 1, snow: 0, phase: 'sakura' };
  if (mode === 'snow') return { sakura: 0, snow: 1, phase: 'snow' };
  const time = (elapsed / 1000) % CYCLE_SECONDS;
  if (time < BLEND_SECONDS) {
    const progress = ease(time / BLEND_SECONDS);
    return { sakura: progress, snow: 1 - progress, phase: 'blend' };
  }
  if (time < BLEND_START) return { sakura: 1, snow: 0, phase: 'sakura' };
  if (time < BLEND_START + BLEND_SECONDS) {
    const progress = ease((time - BLEND_START) / BLEND_SECONDS);
    return { sakura: 1 - progress, snow: progress, phase: 'blend' };
  }
  return { sakura: 0, snow: 1, phase: 'snow' };
}

function makeParticles(count: number): Particle[] {
  return Array.from({ length: count }, (_, index) => {
    const isSakura = index % 2 === 0;
    return {
      kind: isSakura ? 'sakura' : 'snow',
      x: Math.random(),
      y: Math.random(),
      depth: 0.35 + Math.random() * 0.65,
      size: isSakura ? 5 + Math.random() * 7 : 1.2 + Math.random() * 3.2,
      speed: isSakura ? 12 + Math.random() * 18 : 8 + Math.random() * 18,
      wind: (Math.random() - 0.5) * 26,
      sway: 8 + Math.random() * 24,
      phase: Math.random() * Math.PI * 2,
      color: (isSakura ? SAKURA_COLORS : SNOW_COLORS)[
        Math.floor(Math.random() * 3)
      ],
    };
  });
}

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
          branchX * 0.58 - Math.cos(angle + side * 0.72) * size * 0.28 * end,
          branchY * 0.58 - Math.sin(angle + side * 0.72) * size * 0.28 * end
        );
      }
    }
  }
  context.stroke();
}

export const AmbientVibeCanvas: React.FC<{ enabled: boolean }> = ({ enabled }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { mode } = useAmbientVibe();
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
    const startedAt = performance.now();
    let width = 0;
    let height = 0;
    let frame = 0;
    let previousTime = 0;
    let particles: Particle[] = [];

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      const baseCount = width < 768 ? 20 : 44;
      particles = makeParticles(isAdmin ? Math.max(8, Math.round(baseCount * 0.2)) : baseCount);
    };

    const render = (time: number) => {
      const seasonal = phaseFor(mode, time - startedAt);
      const root = document.documentElement;
      if (mode === 'off' || !enabled) {
        root.dataset.vibe = 'off';
        context.clearRect(0, 0, width, height);
        return;
      }

      const nextVibe = mode === 'auto' ? seasonal.phase : mode;
      if (root.dataset.vibe !== nextVibe) root.dataset.vibe = nextVibe;
      context.clearRect(0, 0, width, height);
      if (reducedMotion.matches) {
        frame = 0;
        return;
      }

      const delta = previousTime ? Math.min((time - previousTime) / 1000, 0.05) : 0;
      previousTime = time;
      const sakuraAlpha = mode === 'auto' ? seasonal.sakura : mode === 'sakura' ? 1 : 0;
      const snowAlpha = mode === 'auto' ? seasonal.snow : mode === 'snow' ? 1 : 0;

      for (const particle of particles) {
        const alpha = (particle.kind === 'sakura' ? sakuraAlpha : snowAlpha) *
          particle.depth * (isAdmin ? 0.26 : 0.58);
        if (alpha <= 0.005) continue;
        particle.y += (particle.speed * delta) / Math.max(height, 1);
        particle.x += ((particle.wind + Math.sin(time / 1300 + particle.phase) * particle.sway) * delta) /
          Math.max(width, 1);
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
        context.shadowColor = particle.color;
        context.shadowBlur = particle.kind === 'snow' ? size * 2.2 : size * 0.75;
        context.translate(
          particle.x * width,
          particle.y * height + Math.sin(time / 900 + particle.phase) * particle.sway * 0.24
        );
        if (particle.kind === 'sakura') {
          context.rotate(time / 2600 + particle.phase);
          drawPetal(context, size);
        } else {
          drawSnowflake(context, size);
        }
        context.restore();
      }
      frame = window.requestAnimationFrame(render);
    };

    const start = () => {
      if (document.hidden || frame) return;
      if (mode === 'off' || !enabled) {
        render(performance.now());
        return;
      }
      previousTime = 0;
      frame = window.requestAnimationFrame(render);
    };
    const onVisibilityChange = () => {
      if (document.hidden && frame) {
        window.cancelAnimationFrame(frame);
        frame = 0;
      } else {
        start();
      }
    };
    const onMotionChange = () => {
      if (frame) window.cancelAnimationFrame(frame);
      frame = 0;
      if (reducedMotion.matches) {
        render(performance.now());
      } else {
        start();
      }
    };

    resize();
    window.addEventListener('resize', resize, { passive: true });
    document.addEventListener('visibilitychange', onVisibilityChange);
    reducedMotion.addEventListener('change', onMotionChange);
    if (reducedMotion.matches) render(performance.now());
    else start();

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      reducedMotion.removeEventListener('change', onMotionChange);
      if (document.documentElement.dataset.vibe) delete document.documentElement.dataset.vibe;
    };
  }, [enabled, isAdmin, mode]);

  return <canvas ref={canvasRef} aria-hidden="true" className="ambient-vibe-canvas" />;
};
