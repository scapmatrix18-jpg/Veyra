import type { VercelRequest, VercelResponse } from '@vercel/node';
import { applyStrictCors } from '../../_lib/cors.js';
import { requireAdmin } from '../../_lib/auth.js';
import { enforceRateLimit } from '../../_lib/rateLimit.js';
import { getSupabaseAdmin } from '../../_lib/supabaseAdmin.js';
import { sendDbError } from '../../_lib/http.js';
import { writeAuditLog } from '../../_lib/audit.js';
import { isNonEmptyString, isValidUuid, parseJsonBody } from '../../_lib/validation.js';

interface AccountLinkBody {
  targetType: 'BOOKING_CUSTOMER' | 'COMPANION_PARTNER';
  recordId: string;
  authUserId: string;
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (applyStrictCors(req, res, ['POST', 'OPTIONS'])) return;
  if (req.method !== 'POST') {
    res.status(405).json({ code: 'METHOD_NOT_ALLOWED', error: 'Use POST.' });
    return;
  }
  const admin = await requireAdmin(req, res, ['SUPER_ADMIN']);
  if (!admin) return;
  if (!(await enforceRateLimit(req, res, { keyPrefix: 'admin_links', subject: admin.id, limit: 20, windowSeconds: 60 }))) {
    return;
  }

  const body = parseJsonBody<AccountLinkBody>(req.body);
  if (
    !body.targetType ||
    !['BOOKING_CUSTOMER', 'COMPANION_PARTNER'].includes(body.targetType) ||
    !isNonEmptyString(body.recordId, 2, 80) ||
    !isValidUuid(body.authUserId)
  ) {
    res.status(400).json({ code: 'INVALID_LINK_PAYLOAD', error: 'Valid targetType, recordId, and authUserId UUID required.' });
    return;
  }

  const supabase = getSupabaseAdmin();
  const { data: userRes, error: userErr } = await supabase.auth.admin.getUserById(body.authUserId);
  if (userErr || !userRes?.user) {
    res.status(404).json({ code: 'AUTH_USER_NOT_FOUND', error: 'Target auth.users UUID does not exist.' });
    return;
  }

  if (body.targetType === 'BOOKING_CUSTOMER') {
    const { data: updated, error } = await supabase
      .from('bookings')
      .update({ customer_user_id: body.authUserId })
      .eq('id', body.recordId)
      .select('id, customer_user_id, status')
      .single();

    if (error || !updated) {
      sendDbError(res, 'BOOKING_NOT_FOUND', 'Booking record not found.', error, 404);
      return;
    }

    await writeAuditLog({
      actor: admin.email || admin.id,
      role: 'SUPER_ADMIN',
      action: 'LINK_LEGACY_BOOKING_UUID',
      entity: `${body.recordId} -> ${body.authUserId}`,
    });

    res.status(200).json({ linked: updated });
    return;
  }

  const { data: existingLink } = await supabase
    .from('companion_profiles')
    .select('id')
    .eq('auth_user_id', body.authUserId)
    .maybeSingle();

  if (existingLink && existingLink.id !== body.recordId) {
    res.status(409).json({ code: 'DUPLICATE_PARTNER_UUID', error: 'Auth UUID is already linked to another companion.' });
    return;
  }

  const { data: comp, error: compErr } = await supabase
    .from('companion_profiles')
    .update({ auth_user_id: body.authUserId })
    .eq('id', body.recordId)
    .select('id, auth_user_id, status')
    .single();

  if (compErr || !comp) {
    sendDbError(res, 'COMPANION_NOT_FOUND', 'Companion record not found.', compErr, 404);
    return;
  }

  if (comp.status === 'APPROVED') {
    const { error: promoteErr } = await supabase.auth.admin.updateUserById(
      body.authUserId,
      { app_metadata: { role: 'PARTNER' } }
    );
    if (promoteErr) {
      await writeAuditLog({
        actor: admin.email || admin.id,
        role: 'SUPER_ADMIN',
        action: 'LINK_LEGACY_COMPANION_UUID_ROLE_PROMOTION_FAILED',
        entity: `${body.recordId} -> ${body.authUserId}`,
      });
      res.status(500).json({
        code: 'ROLE_PROMOTION_FAILED',
        error: 'Companion linked but Auth role promotion to PARTNER failed.',
      });
      return;
    }
  }

  await writeAuditLog({
    actor: admin.email || admin.id,
    role: 'SUPER_ADMIN',
    action: 'LINK_LEGACY_COMPANION_UUID',
    entity: `${body.recordId} -> ${body.authUserId}`,
  });

  res.status(200).json({ linked: comp });
}
