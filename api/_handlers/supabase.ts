import type { VercelRequest, VercelResponse } from '@vercel/node';
import { applyStrictCors } from '../_lib/cors.js';
import { verifyBearerUser } from '../_lib/auth.js';

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (applyStrictCors(req, res, ['GET', 'POST', 'OPTIONS'])) return;

  const actor = await verifyBearerUser(req, res);
  if (!actor) return;

  res.status(410).json({
    code: 'LEGACY_ENDPOINT_RETIRED',
    error: 'Use role-scoped v2 endpoints (/api/public/catalog, /api/customer/*, /api/partner/*, /api/admin/*).',
  });
}
