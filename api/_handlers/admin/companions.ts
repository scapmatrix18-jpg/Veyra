import type { VercelRequest, VercelResponse } from '@vercel/node';
import { applyStrictCors } from '../../_lib/cors.js';
import { requireAdmin } from '../../_lib/auth.js';
import { enforceRateLimit } from '../../_lib/rateLimit.js';
import { getSupabaseAdmin } from '../../_lib/supabaseAdmin.js';
import { sendDbError } from '../../_lib/http.js';
import { writeAuditLog } from '../../_lib/audit.js';
import { isNonEmptyString, parseJsonBody } from '../../_lib/validation.js';

interface AdminCompanionPatch {
  companionId: string;
  idVerified?: boolean;
  interviewPassed?: boolean;
  status?: 'PENDING' | 'APPROVED' | 'SUSPENDED';
  isBookable?: boolean;
  tier?: 'Essential' | 'Comfort' | 'Signature';
  hourlyRatePaise?: number;
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (applyStrictCors(req, res, ['GET', 'PATCH', 'OPTIONS'])) return;
  const admin = await requireAdmin(req, res, [
    'SUPER_ADMIN',
    'VERIFICATION_OFFICER',
    'SAFETY_OFFICER',
  ]);
  if (!admin) return;
  if (!(await enforceRateLimit(req, res, { keyPrefix: 'admin_comp', subject: admin.id, limit: 60, windowSeconds: 60 }))) {
    return;
  }

  const supabase = getSupabaseAdmin();
  const canVerify = admin.adminRole === 'SUPER_ADMIN' || admin.adminRole === 'VERIFICATION_OFFICER';

  if (req.method === 'GET') {
    const columns = canVerify
      ? 'id, auth_user_id, slug, name, age_group, gender, locality, tier, hourly_rate_paise, kyc_ref, id_verified, interview_passed, is_bookable, status, created_at'
      : 'id, auth_user_id, slug, name, age_group, gender, locality, tier, hourly_rate_paise, id_verified, interview_passed, is_bookable, status, created_at';
    const { data, error } = await supabase
      .from('companion_profiles')
      .select(columns)
      .order('created_at', { ascending: false });

    if (error) {
      sendDbError(res, 'DB_ERROR', 'Unable to load companion profiles.', error);
      return;
    }
    res.status(200).json({ companions: data || [] });
    return;
  }

  if (req.method !== 'PATCH') {
    res.status(405).json({ code: 'METHOD_NOT_ALLOWED', error: 'Use GET or PATCH.' });
    return;
  }

  const body = parseJsonBody<AdminCompanionPatch>(req.body);
  if (!isNonEmptyString(body.companionId, 2, 80)) {
    res.status(400).json({ code: 'INVALID_COMPANION_ID', error: 'companionId is required.' });
    return;
  }

  const { data: comp } = await supabase
    .from('companion_profiles')
    .select('id, auth_user_id, id_verified, interview_passed, status')
    .eq('id', body.companionId)
    .maybeSingle();

  if (!comp) {
    res.status(404).json({ code: 'NOT_FOUND', error: 'Companion profile not found.' });
    return;
  }

  if (admin.adminRole === 'SAFETY_OFFICER') {
    if (body.status !== 'SUSPENDED') {
      res.status(403).json({ code: 'FORBIDDEN', error: 'SAFETY_OFFICER may only suspend companions.' });
      return;
    }
    const { data: suspended } = await supabase
      .from('companion_profiles')
      .update({ status: 'SUSPENDED', is_bookable: false })
      .eq('id', comp.id)
      .select('*')
      .single();
    await writeAuditLog({ actor: admin.email || admin.id, role: admin.adminRole, action: 'SUSPEND_COMPANION', entity: comp.id });
    res.status(200).json({ companion: suspended });
    return;
  }

  const nextIdVerified = body.idVerified ?? Boolean(comp.id_verified);
  const nextInterviewPassed = body.interviewPassed ?? Boolean(comp.interview_passed);
  const patch: Record<string, unknown> = {
    id_verified: nextIdVerified,
    interview_passed: nextInterviewPassed,
  };

  if (body.tier && ['Essential', 'Comfort', 'Signature'].includes(body.tier)) {
    patch.tier = body.tier;
  }
  if (typeof body.hourlyRatePaise === 'number' && body.hourlyRatePaise > 0) {
    patch.hourly_rate_paise = Math.round(body.hourlyRatePaise);
  }
  if (typeof body.isBookable === 'boolean') {
    patch.is_bookable = body.isBookable;
  }

  if (body.status === 'APPROVED') {
    if (!nextIdVerified || !nextInterviewPassed) {
      await writeAuditLog({
        actor: admin.email || admin.id,
        role: admin.adminRole || 'ADMIN',
        action: 'BLOCKED_UNVERIFIED_APPROVAL',
        entity: comp.id,
      });
      res.status(400).json({
        code: 'QA_GATE_BLOCKED',
        error: 'Both id_verified and interview_passed must be true before approval.',
      });
      return;
    }
    patch.status = 'APPROVED';
    patch.is_bookable = true;

    if (comp.auth_user_id) {
      const { error: promoteErr } = await supabase.auth.admin.updateUserById(String(comp.auth_user_id), {
        app_metadata: { role: 'PARTNER' },
      });
      if (promoteErr) {
        sendDbError(res, 'ROLE_PROMOTION_FAILED', 'Failed to promote Auth user to PARTNER role.', promoteErr);
        return;
      }
    }
  } else if (body.status === 'SUSPENDED') {
    patch.status = 'SUSPENDED';
    patch.is_bookable = false;
  } else if (body.status === 'PENDING') {
    patch.status = 'PENDING';
    patch.is_bookable = false;
  }

  const { data: updated, error } = await supabase
    .from('companion_profiles')
    .update(patch)
    .eq('id', comp.id)
    .select('*')
    .single();

  if (error || !updated) {
    sendDbError(res, 'UPDATE_FAILED', 'Unable to update companion.', error, 500);
    return;
  }

  await writeAuditLog({
    actor: admin.email || admin.id,
    role: admin.adminRole || 'ADMIN',
    action: body.status === 'APPROVED' ? 'APPROVE_PARTNER_AND_PROMOTE_ROLE' : 'ADMIN_EDIT_COMPANION',
    entity: `${comp.id} (status=${updated.status}, auth_user_id=${comp.auth_user_id || 'NULL'})`,
  });

  res.status(200).json({ companion: updated });
}
