const PRODUCTION_ORIGIN = 'https://veyra-vert-pi.vercel.app';
// `veyra-project-verya.vercel.app` is treated as a production alias, not a Vercel preview,
// so it is NOT rewritten to PRODUCTION_ORIGIN when intentionally accessed directly.
const PRODUCTION_ALIAS_HOSTNAME = 'veyra-project-verya.vercel.app';

export function getCanonicalAuthRedirectUrl(path: string): string {
  const pathname = `/${path.replace(/^\/+/, '')}`;
  const { hostname, origin } = window.location;
  const isLocalhost = hostname === 'localhost' || hostname === '127.0.0.1';
  const configuredOrigin = import.meta.env.VITE_APP_ORIGIN?.trim();

  if (isLocalhost) {
    return new URL(pathname, origin).toString();
  }

  const productionHostname = new URL(PRODUCTION_ORIGIN).hostname;
  const isVercelPreview =
    hostname.endsWith('.vercel.app') &&
    hostname !== productionHostname &&
    hostname !== PRODUCTION_ALIAS_HOSTNAME;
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
