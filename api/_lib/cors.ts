import type { VercelRequest, VercelResponse } from '@vercel/node';

const DEFAULT_METHODS = ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'];
const ALLOWED_HEADERS = 'Authorization, Content-Type, X-Idempotency-Key';

const STATIC_ORIGINS = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'https://veyra-vert-pi.vercel.app',
  'https://veyra-project-verya.vercel.app',
];

export function normalizeOrigin(value: string | undefined | null): string {
  if (!value) return '';
  let origin = value.trim().toLowerCase().replace(/\/+$/, '');
  if (!origin) return '';
  if (!/^https?:\/\//.test(origin)) origin = `https://${origin}`;
  return origin;
}

// Corrects the historical "veyra-vent" typo in configured origins only;
// incoming request Origins are never rewritten.
function normalizeConfiguredOrigin(value: string | undefined | null): string {
  return normalizeOrigin(value).replace(/\/\/veyra-vent(-pi)?\.vercel\.app$/, '//veyra-vert-pi.vercel.app');
}

function firstHeader(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] || '';
  return typeof value === 'string' ? value.split(',')[0].trim() : '';
}

function getAllowedOrigins(req: VercelRequest): Set<string> {
  const allowed = new Set<string>();
  const add = (value: string | undefined | null) => {
    const normalized = normalizeConfiguredOrigin(value);
    if (normalized && normalized !== 'https://*') allowed.add(normalized);
  };

  STATIC_ORIGINS.forEach(add);
  (process.env.APP_ORIGIN || '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)
    .forEach(add);
  add(process.env.VERCEL_URL);
  add(process.env.VERCEL_BRANCH_URL);
  add(process.env.VERCEL_PROJECT_PRODUCTION_URL);

  // Same-origin requests: the browser's Origin matches the host serving this function.
  const forwardedHost = firstHeader(req.headers['x-forwarded-host']);
  const host = firstHeader(req.headers.host);
  const proto = firstHeader(req.headers['x-forwarded-proto']) || 'https';
  for (const h of [forwardedHost, host]) {
    if (!h) continue;
    add(`${proto}://${h}`);
    add(`https://${h}`);
  }

  return allowed;
}

/**
 * Applies CORS headers. Returns true when the request has been fully handled
 * (preflight answered or origin rejected) and the caller must stop.
 */
export function applyStrictCors(
  req: VercelRequest,
  res: VercelResponse,
  methods: string[] = DEFAULT_METHODS
): boolean {
  const origin = normalizeOrigin(typeof req.headers.origin === 'string' ? req.headers.origin : '');
  const allowed = getAllowedOrigins(req);
  const originAllowed = !origin || allowed.has(origin);

  res.setHeader('Vary', 'Origin');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');

  if (origin && originAllowed) {
    res.setHeader('Access-Control-Allow-Origin', req.headers.origin as string);
    res.setHeader('Access-Control-Allow-Methods', methods.join(', '));
    res.setHeader('Access-Control-Allow-Headers', ALLOWED_HEADERS);
    res.setHeader('Access-Control-Max-Age', '600');
  }

  if (!originAllowed) {
    console.warn(`[cors] Rejected origin "${origin}" for ${req.method} ${req.url}`);
    res.status(403).json({
      code: 'CORS_ORIGIN_DENIED',
      error: `Origin ${origin} is not allowlisted. Add it to APP_ORIGIN.`,
    });
    return true;
  }

  if ((req.method || '').toUpperCase() === 'OPTIONS') {
    res.status(204).end();
    return true;
  }

  return false;
}
