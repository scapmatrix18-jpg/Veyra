/**
 * VERYA — Device Capabilities & Performance Tiering
 *
 * Pure detection of device capabilities and app/browser context.
 * No network calls, no heavy dependencies.
 */

export type PerfTier = 'high' | 'balanced' | 'low' | 'off';

export interface DeviceCapabilities {
  tier: PerfTier;
  dprCap: number;            // Max canvas device-pixel-ratio
  maxParticles: number;      // Recommended max particle count
  reducedMotion: boolean;
  hidden: boolean;           // document.hidden at time of detection
  isMobile: boolean;         // viewport < 768px
  isPWA: boolean;            // Standalone app mode
  isWebView: boolean;        // Capacitor / WebView wrapper hint
  supportsOffscreenCanvas: boolean;
}

const MOBILE_BREAKPOINT = 768;

/** Detect whether the app is running as a standalone installed PWA. */
function isStandalonePWA(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

/** Heuristic hint for Capacitor / WebView wrappers. */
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

/** Check if OffscreenCanvas is available (worker rendering hint). */
function supportsOffscreenCanvas(): boolean {
  if (typeof window === 'undefined' || !window.OffscreenCanvas) return false;
  try {
    const canvas = new OffscreenCanvas(1, 1);
    return Boolean(canvas.getContext('2d'));
  } catch {
    return false;
  }
}

/**
 * Detect the device performance tier.
 *   high   — desktop-class, lots of memory/cores, no reduced motion
 *   balanced — mobile but capable, or desktop with reduced motion
 *   low    — low-memory / low-core mobile device
 *   off    — prefers-reduced-motion or document hidden
 */
export function detectPerformanceTier(): PerfTier {
  if (typeof window === 'undefined') return 'off';

  const media = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (media.matches || document.hidden) return 'off';

  const width = window.innerWidth;
  const isMobile = width < MOBILE_BREAKPOINT;

  // Hardware hints, guarded for Safari / older browsers.
  const deviceMemory = (navigator as unknown as { deviceMemory?: number }).deviceMemory;
  const hardwareConcurrency = (navigator as unknown as { hardwareConcurrency?: number }).hardwareConcurrency;

  const isLowEnd =
    (deviceMemory != null && deviceMemory <= 2) ||
    (hardwareConcurrency != null && hardwareConcurrency <= 2) ||
    isMobile;

  if (isLowEnd) return 'low';
  if (isMobile) return 'balanced';
  return 'high';
}

/** Derive canvas rendering caps from the performance tier. */
export function capsForTier(tier: PerfTier): {
  dprCap: number;
  maxParticles: number;
  shadowBlur: boolean;
} {
  switch (tier) {
    case 'high':
      return { dprCap: 2, maxParticles: 60, shadowBlur: true };
    case 'balanced':
      return { dprCap: 1.5, maxParticles: 36, shadowBlur: false };
    case 'low':
      return { dprCap: 1, maxParticles: 18, shadowBlur: false };
    case 'off':
    default:
      return { dprCap: 1, maxParticles: 0, shadowBlur: false };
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
    hidden: typeof document !== 'undefined' && document.hidden,
    isMobile,
    isPWA: isStandalonePWA(),
    isWebView: isWebViewWrapper(),
    supportsOffscreenCanvas: supportsOffscreenCanvas(),
  };
}

/**
 * Update the theme-color <meta> tag so mobile browsers and installed PWAs
 * tint the status bar / address bar to match the active obsidian theme.
 * Safe to call when no meta tag exists.
 */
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
