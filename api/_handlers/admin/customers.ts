import type { VercelRequest, VercelResponse } from '@vercel/node';
import { applyStrictCors } from '../../_lib/cors.js';
import { requireAdmin } from '../../_lib/auth.js';
import { enforceRateLimit } from '../../_lib/rateLimit.js';
import { getSupabaseAdmin } from '../../_lib/supabaseAdmin.js';
import { sendDbError } from '../../_lib/http.js';
import { writeAuditLog } from '../../_lib/audit.js';
import { isValidUuid, parseJsonBody } from '../../_lib/validation.js';

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (applyStrictCors(req, res, ['GET', 'PATCH', 'OPTIONS'])) return;
  const admin = await requireAdmin(req, res, ['SUPER_ADMIN', 'SAFETY_OFFICER']);
  if (!admin) return;
  if (!(await enforceRateLimit(req, res, { keyPrefix: 'admin_cust', subject: admin.id, limit: 60, windowSeconds: 60 }))) {
    return;
  }

  const supabase = getSupabaseAdmin();

  if (req.method === 'GET') {
    const { data, error } = await supabase
      .from('customer_profiles')
      .select('auth_user_id, full_name, email, phone, age_verified, status, created_at')
      .order('created_at', { ascending: false });
    if (error) {
      sendDbError(res, 'DB_ERROR', 'Unable to load customers.', error);
      return;
    }
    res.status(200).json({ customers: data || [] });
    return;
  }

  if (req.method !== 'PATCH') {
    res.status(405).json({ code: 'METHOD_NOT_ALLOWED', error: 'Use GET or PATCH.' });
    return;
  }

  const body = parseJsonBody<{ authUserId: string; status: 'ACTIVE' | 'SUSPENDED' }>(req.body);
  if (!isValidUuid(body.authUserId) || !body.status || !['ACTIVE', 'SUSPENDED'].includes(body.status)) {
    res.status(400).json({ code: 'INVALID_REQUEST', error: 'Valid authUserId UUID and status (ACTIVE|SUSPENDED) required.' });
    return;
  }

  const { data: updated, error } = await supabase
    .from('customer_profiles')
    .update({ status: body.status, updated_at: new Date().toISOString() })
    .eq('auth_user_id', body.authUserId)
    .select('*')
    .single();

  if (error || !updated) {
    sendDbError(res, 'CUSTOMER_NOT_FOUND', 'Customer profile not found.', error, 404);
    return;
  }

  await writeAuditLog({
    actor: admin.email || admin.id,
    role: admin.adminRole || 'ADMIN',
    action: `CUSTOMER_${body.status}`,
    entity: body.authUserId,
  });

  res.status(200).json({ customer: updated });
}
