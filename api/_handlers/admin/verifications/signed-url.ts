import type { VercelRequest, VercelResponse } from '@vercel/node';
import { applyStrictCors } from '../../../_lib/cors.js';
import { requireAdmin } from '../../../_lib/auth.js';
import { enforceRateLimit } from '../../../_lib/rateLimit.js';
import { getSupabaseAdmin } from '../../../_lib/supabaseAdmin.js';
import { writeAuditLog } from '../../../_lib/audit.js';
import { isNonEmptyString, parseJsonBody } from '../../../_lib/validation.js';

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (applyStrictCors(req, res, ['POST', 'OPTIONS'])) return;
  if (req.method !== 'POST') {
    res.status(405).json({ code: 'METHOD_NOT_ALLOWED', error: 'Use POST.' });
    return;
  }
  const admin = await requireAdmin(req, res, ['SUPER_ADMIN', 'VERIFICATION_OFFICER']);
  if (!admin) return;
  if (!(await enforceRateLimit(req, res, { keyPrefix: 'admin_kyc_url', subject: admin.id, limit: 30, windowSeconds: 60 }))) {
    return;
  }

  const body = parseJsonBody<{ companionId: string; storagePath: string }>(req.body);
  if (!isNonEmptyString(body.companionId, 2, 80) || !isNonEmptyString(body.storagePath, 4, 240)) {
    res.status(400).json({ code: 'INVALID_REQUEST', error: 'companionId and storagePath are required.' });
    return;
  }

  if (body.storagePath.includes('..') || !body.storagePath.startsWith(`${body.companionId}/`)) {
    res.status(400).json({ code: 'INVALID_STORAGE_PATH', error: 'storagePath must belong to the requested companionId.' });
    return;
  }

  const supabase = getSupabaseAdmin();
  const { data: signed, error } = await supabase.storage
    .from('kyc-documents')
    .createSignedUrl(body.storagePath, 60);

  if (error || !signed?.signedUrl) {
    res.status(404).json({ code: 'DOCUMENT_UNAVAILABLE', error: 'Private KYC document not found.' });
    return;
  }

  await writeAuditLog({
    actor: admin.email || admin.id,
    role: admin.adminRole || 'ADMIN',
    action: 'GENERATE_60S_SIGNED_KYC_URL',
    entity: body.storagePath,
  });

  res.status(200).json({ signedUrl: signed.signedUrl, expiresInSeconds: 60 });
}
