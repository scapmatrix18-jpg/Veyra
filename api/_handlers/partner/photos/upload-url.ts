import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { applyStrictCors } from '../../../_lib/cors.js';
import { requirePartner } from '../../../_lib/auth.js';
import { enforceRateLimit } from '../../../_lib/rateLimit.js';
import { getSupabaseAdmin } from '../../../_lib/supabaseAdmin.js';
import { writeAuditLog } from '../../../_lib/audit.js';
import { parseJsonBody } from '../../../_lib/validation.js';

const ALLOWED_IMAGE_MIME = ['image/jpeg', 'image/png', 'image/webp'];

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (applyStrictCors(req, res, ['POST', 'OPTIONS'])) return;
  if (req.method !== 'POST') {
    res.status(405).json({ code: 'METHOD_NOT_ALLOWED', error: 'Use POST.' });
    return;
  }
  const ctx = await requirePartner(req, res);
  if (!ctx) return;
  if (!(await enforceRateLimit(req, res, { keyPrefix: 'partner_photo_up', subject: ctx.actor.id, limit: 15, windowSeconds: 3600 }))) {
    return;
  }

  const body = parseJsonBody<{ contentType: string; sizeBytes?: number }>(req.body);
  if (!body.contentType || !ALLOWED_IMAGE_MIME.includes(body.contentType)) {
    res.status(400).json({ code: 'INVALID_MIME', error: 'Allowed image types: image/jpeg, image/png, image/webp.' });
    return;
  }
  if (typeof body.sizeBytes === 'number' && body.sizeBytes > 5 * 1024 * 1024) {
    res.status(400).json({ code: 'FILE_TOO_LARGE', error: 'Maximum portrait file size is 5 MB.' });
    return;
  }

  const ext = body.contentType.split('/')[1];
  const photoId = `PH-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
  const storagePath = `${ctx.companionId}/${photoId}.${ext}`;

  const supabase = getSupabaseAdmin();
  const { data: signed, error } = await supabase.storage
    .from('companion-photos')
    .createSignedUploadUrl(storagePath);

  if (error || !signed) {
    res.status(500).json({ code: 'STORAGE_URL_FAILED', error: 'Storage bucket companion-photos unavailable.' });
    return;
  }

  await supabase.from('companion_photos').insert({
    id: photoId,
    companion_id: ctx.companionId,
    storage_path: storagePath,
    is_primary: false,
    sort_order: 0,
    moderation_status: 'PENDING',
  });

  await writeAuditLog({
    actor: ctx.actor.email || ctx.actor.id,
    role: 'PARTNER',
    action: 'REQUEST_PHOTO_UPLOAD_URL',
    entity: storagePath,
  });

  res.status(200).json({ photoId, storagePath, uploadUrl: signed.signedUrl, token: signed.token });
}
