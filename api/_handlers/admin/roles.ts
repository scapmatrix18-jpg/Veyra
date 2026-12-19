import type { VercelRequest, VercelResponse } from '@vercel/node';
import { applyStrictCors } from '../../_lib/cors.js';
import { requireAdmin, type AdminSubRole } from '../../_lib/auth.js';
import { enforceRateLimit } from '../../_lib/rateLimit.js';
import { getSupabaseAdmin } from '../../_lib/supabaseAdmin.js';
import { sendDbError } from '../../_lib/http.js';
import { writeAuditLog } from '../../_lib/audit.js';
import { isValidUuid, parseJsonBody } from '../../_lib/validation.js';

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (applyStrictCors(req, res, ['GET', 'POST', 'OPTIONS'])) return;
  const admin = await requireAdmin(req, res, ['SUPER_ADMIN']);
  if (!admin) return;
  if (!(await enforceRateLimit(req, res, { keyPrefix: 'admin_roles', subject: admin.id, limit: 20, windowSeconds: 60 }))) {
    return;
  }

  const supabase = getSupabaseAdmin();

  if (req.method === 'GET') {
    const { data: logs, error: logsErr } = await supabase
      .from('audit_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200);
    if (logsErr) {
      sendDbError(res, 'AUDIT_LOGS_LOAD_FAILED', 'Unable to load audit logs.', logsErr);
      return;
    }
    res.status(200).json({ auditLogs: logs || [] });
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ code: 'METHOD_NOT_ALLOWED', error: 'Use GET or POST.' });
    return;
  }

  const body = parseJsonBody<{ authUserId: string; adminRole: AdminSubRole }>(req.body);
  if (
    !isValidUuid(body.authUserId) ||
    !body.adminRole ||
    !['SUPER_ADMIN', 'VERIFICATION_OFFICER', 'SAFETY_OFFICER', 'FINANCE_MANAGER'].includes(body.adminRole)
  ) {
    res.status(400).json({ code: 'INVALID_ROLE_PAYLOAD', error: 'Valid authUserId UUID and adminRole required.' });
    return;
  }

  if (body.authUserId === admin.id && body.adminRole !== 'SUPER_ADMIN') {
    res.status(409).json({ code: 'SELF_LOCKOUT_PREVENTED', error: 'SUPER_ADMIN cannot demote their own active session.' });
    return;
  }

  const { error } = await supabase.auth.admin.updateUserById(body.authUserId, {
    app_metadata: { role: 'ADMIN', admin_role: body.adminRole },
  });

  if (error) {
    sendDbError(res, 'ROLE_UPDATE_FAILED', 'Unable to update Auth app_metadata.', error);
    return;
  }

  await writeAuditLog({
    actor: admin.email || admin.id,
    role: 'SUPER_ADMIN',
    action: 'ASSIGN_ADMIN_ROLE',
    entity: `${body.authUserId} -> ${body.adminRole}`,
  });

  res.status(200).json({ updated: { authUserId: body.authUserId, adminRole: body.adminRole } });
}
