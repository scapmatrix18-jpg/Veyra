/**
 * VERYA — Living Device Capabilities & Performance Tiering
 */

export type PerfTier = 'high' | 'balanced' | 'low' | 'off';

export interface DeviceCapabilities {
  tier: PerfTier;
  dprCap: number;
  maxParticles: number;
  reducedMotion: boolean;
  reducedTransparency: boolean;
  hidden: boolean;
  isMobile: boolean;
  isPWA: boolean;
  isWebView: boolean;
  supportsOffscreenCanvas: boolean;
}

const MOBILE_BREAKPOINT = 768;

function isStandalonePWA(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

function isWebViewWrapper(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent.toLowerCase();
  const win = window as unknown as { webkit?: unknown };
  return (
    ua.includes('capacitor') ||
    ua.includes('cordova') ||
    (ua.includes('webkit') && !ua.includes('chrome') && typeof win.webkit !== 'undefined')
  );
}

function supportsOffscreenCanvas(): boolean {
  if (typeof window === 'undefined' || !window.OffscreenCanvas) return false;
  try {
    const canvas = new OffscreenCanvas(1, 1);
    return Boolean(canvas.getContext('2d'));
  } catch {
    return false;
  }
}

export function detectPerformanceTier(): PerfTier {
  if (typeof window === 'undefined') return 'off';

  const media = window.matchMedia('(prefers-reduced-motion: reduce)');
  const transMedia = window.matchMedia('(prefers-reduced-transparency: reduce)');
  if (media.matches || transMedia.matches || document.hidden) return 'off';

  const width = window.innerWidth;
  const isMobile = width < MOBILE_BREAKPOINT;

  const deviceMemory = (navigator as unknown as { deviceMemory?: number }).deviceMemory;
  const hardwareConcurrency = (navigator as unknown as { hardwareConcurrency?: number })
    .hardwareConcurrency;

  const isLowEnd =
    (deviceMemory != null && deviceMemory <= 2) ||
    (hardwareConcurrency != null && hardwareConcurrency <= 2) ||
    isMobile;

  if (isLowEnd) return 'low';
  if (isMobile) return 'balanced';
  return 'high';
}

export function capsForTier(tier: PerfTier): {
  dprCap: number;
  maxParticles: number;
  shadowBlur: boolean;
} {
  switch (tier) {
    case 'high': return { dprCap: 2, maxParticles: 60, shadowBlur: true };
    case 'balanced': return { dprCap: 1.5, maxParticles: 36, shadowBlur: false };
    case 'low': return { dprCap: 1, maxParticles: 18, shadowBlur: false };
    case 'off':
    default: return { dprCap: 1, maxParticles: 0, shadowBlur: false };
  }
}

export function detectDeviceCapabilities(): DeviceCapabilities {
  const tier = detectPerformanceTier();
  const caps = capsForTier(tier);
  const width = typeof window !== 'undefined' ? window.innerWidth : 0;
  const isMobile = width < MOBILE_BREAKPOINT;

  return {
    tier,
    dprCap: caps.dprCap,
    maxParticles: caps.maxParticles,
    reducedMotion:
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    reducedTransparency:
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-transparency: reduce)').matches,
    hidden: typeof document !== 'undefined' && document.hidden,
    isMobile,
    isPWA: isStandalonePWA(),
    isWebView: isWebViewWrapper(),
    supportsOffscreenCanvas: supportsOffscreenCanvas(),
  };
}

export function updateThemeColorMeta(color: string): void {
  if (typeof document === 'undefined') return;
  let meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.setAttribute('name', 'theme-color');
    document.head.appendChild(meta);
  }
  (meta as HTMLMetaElement).content = color;
}
