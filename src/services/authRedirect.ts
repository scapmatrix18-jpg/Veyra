const PRODUCTION_ORIGIN = 'https://veyra-vert-pi.vercel.app';

export function getCanonicalAuthRedirectUrl(path: string): string {
  const pathname = `/${path.replace(/^\/+/, '')}`;
  const { hostname, origin } = window.location;
  const isLocalhost = hostname === 'localhost' || hostname === '127.0.0.1';
  const configuredOrigin = import.meta.env.VITE_APP_ORIGIN?.trim();

  if (isLocalhost) {
    return new URL(pathname, origin).toString();
  }

  const productionHostname = new URL(PRODUCTION_ORIGIN).hostname;
  const isVercelPreview = hostname.endsWith('.vercel.app') && hostname !== productionHostname;
  let configuredCanonicalOrigin: string | null = null;
  if (configuredOrigin) {
    try {
      configuredCanonicalOrigin = new URL(configuredOrigin).origin;
    } catch {
      configuredCanonicalOrigin = null;
    }
  }
  const canonicalOrigin = configuredCanonicalOrigin || (isVercelPreview ? PRODUCTION_ORIGIN : origin);
  return new URL(pathname, canonicalOrigin).toString();
}
