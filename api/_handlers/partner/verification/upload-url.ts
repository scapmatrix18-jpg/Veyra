import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { applyStrictCors } from '../../../_lib/cors.js';
import { verifyBearerUser } from '../../../_lib/auth.js';
import { enforceRateLimit } from '../../../_lib/rateLimit.js';
import { getSupabaseAdmin } from '../../../_lib/supabaseAdmin.js';
import { writeAuditLog } from '../../../_lib/audit.js';
import { parseJsonBody } from '../../../_lib/validation.js';

const ALLOWED_KYC_MIME = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (applyStrictCors(req, res, ['POST', 'OPTIONS'])) return;
  if (req.method !== 'POST') {
    res.status(405).json({ code: 'METHOD_NOT_ALLOWED', error: 'Use POST.' });
    return;
  }
  const actor = await verifyBearerUser(req, res);
  if (!actor) return;
  if (!(await enforceRateLimit(req, res, { keyPrefix: 'kyc_up', subject: actor.id, limit: 6, windowSeconds: 3600 }))) {
    return;
  }

  const supabase = getSupabaseAdmin();
  const { data: comp } = await supabase
    .from('companion_profiles')
    .select('id')
    .eq('auth_user_id', actor.id)
    .maybeSingle();

  if (!comp) {
    res.status(409).json({ code: 'APPLICATION_REQUIRED', error: 'Submit partner application before uploading KYC documents.' });
    return;
  }

  const body = parseJsonBody<{
    docType: 'GOVT_ID' | 'SELFIE_MATCH' | 'INTERVIEW_NOTE';
    contentType: string;
    sizeBytes?: number;
  }>(req.body);

  if (
    !body.docType ||
    !['GOVT_ID', 'SELFIE_MATCH', 'INTERVIEW_NOTE'].includes(body.docType) ||
    !body.contentType ||
    !ALLOWED_KYC_MIME.includes(body.contentType)
  ) {
    res.status(400).json({ code: 'INVALID_KYC_UPLOAD', error: 'Valid docType and PDF/JPEG/PNG/WEBP contentType required.' });
    return;
  }
  if (typeof body.sizeBytes === 'number' && body.sizeBytes > 5 * 1024 * 1024) {
    res.status(400).json({ code: 'FILE_TOO_LARGE', error: 'Maximum KYC document size is 5 MB.' });
    return;
  }

  const ext = body.contentType === 'application/pdf' ? 'pdf' : body.contentType.split('/')[1];
  const docId = `DOC-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
  const storagePath = `${comp.id}/${docId}.${ext}`;

  const { data: signed, error } = await supabase.storage
    .from('kyc-documents')
    .createSignedUploadUrl(storagePath);

  if (error || !signed) {
    res.status(500).json({ code: 'STORAGE_URL_FAILED', error: 'Private bucket kyc-documents unavailable.' });
    return;
  }

  const { error: insertError } = await supabase.from('verification_documents').insert({
    id: docId,
    companion_id: comp.id,
    doc_type: body.docType,
    storage_path: storagePath,
    review_status: 'PENDING',
  });
  if (insertError) {
    res.status(500).json({
      code: 'VERIFICATION_DOCUMENT_LINK_FAILED',
      error: 'Document row could not be linked to the partner profile.',
    });
    return;
  }

  await writeAuditLog({
    actor: actor.email || actor.id,
    role: actor.role,
    action: 'UPLOAD_PRIVATE_KYC_DOC',
    entity: `${comp.id}/${docId}`,
  });

  res.status(200).json({ docId, storagePath, uploadUrl: signed.signedUrl, token: signed.token });
}
