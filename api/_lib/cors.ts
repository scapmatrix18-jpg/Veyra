import type { VercelRequest, VercelResponse } from '@vercel/node';

function getAllowedOrigins(): string[] {
  const raw = process.env.APP_ORIGIN || '';
  const list = raw
    .split(',')
    .map((item) => item.trim().replace(/\/+$/, ''))
    .filter((item) => item.length > 0 && item !== '*');

  if (process.env.NODE_ENV !== 'production') {
    list.push('http://localhost:5173', 'http://127.0.0.1:5173', 'http://veyra-vent-pi.vercel.app');
  }
  return list;
}

export function applyStrictCors(
  req: VercelRequest,
  res: VercelResponse,
  methods: string[] = ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS']
): boolean {
  const origin =
    typeof req.headers.origin === 'string'
      ? req.headers.origin.replace(/\/+$/, '')
      : '';
  const allowed = getAllowedOrigins();

  res.setHeader('Vary', 'Origin');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');

  if (origin && allowed.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', methods.join(', '));
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Authorization, Content-Type, X-Idempotency-Key'
    );
    res.setHeader('Access-Control-Max-Age', '600');
  }

  if (req.method === 'OPTIONS') {
    if (origin && !allowed.includes(origin)) {
      res.status(403).json({ code: 'CORS_ORIGIN_DENIED', error: 'Origin not allowlisted.' });
      return true;
    }
    res.status(204).end();
    return true;
  }

  if (origin && allowed.length > 0 && !allowed.includes(origin)) {
    res.status(403).json({ code: 'CORS_ORIGIN_DENIED', error: 'Origin not allowlisted.' });
    return true;
  }

  return false;
}
