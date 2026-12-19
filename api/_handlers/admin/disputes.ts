import type { VercelRequest, VercelResponse } from '@vercel/node';
import { applyStrictCors } from '../../_lib/cors.js';
import { requireAdmin } from '../../_lib/auth.js';
import { enforceRateLimit } from '../../_lib/rateLimit.js';
import { getSupabaseAdmin } from '../../_lib/supabaseAdmin.js';
import { sendDbError } from '../../_lib/http.js';
import { writeAuditLog } from '../../_lib/audit.js';
import { isNonEmptyString, parseJsonBody } from '../../_lib/validation.js';

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (applyStrictCors(req, res, ['GET', 'PATCH', 'OPTIONS'])) return;
  const admin = await requireAdmin(req, res, ['SUPER_ADMIN', 'SAFETY_OFFICER']);
  if (!admin) return;
  if (!(await enforceRateLimit(req, res, { keyPrefix: 'admin_disp', subject: admin.id, limit: 60, windowSeconds: 60 }))) {
    return;
  }

  const supabase = getSupabaseAdmin();

  if (req.method === 'GET') {
    const { data } = await supabase
      .from('safety_incidents')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200);
    res.status(200).json({ incidents: data || [] });
    return;
  }

  if (req.method !== 'PATCH') {
    res.status(405).json({ code: 'METHOD_NOT_ALLOWED', error: 'Use GET or PATCH.' });
    return;
  }

  const body = parseJsonBody<{ incidentId: string; status: 'OPEN' | 'RESOLVED' }>(req.body);
  if (!isNonEmptyString(body.incidentId, 3, 80) || !body.status || !['OPEN', 'RESOLVED'].includes(body.status)) {
    res.status(400).json({ code: 'INVALID_REQUEST', error: 'incidentId and status (OPEN|RESOLVED) required.' });
    return;
  }

  const { data: updated, error } = await supabase
    .from('safety_incidents')
    .update({ status: body.status })
    .eq('id', body.incidentId)
    .select('*')
    .single();

  if (error || !updated) {
    sendDbError(res, 'INCIDENT_NOT_FOUND', 'Incident not found.', error, 404);
    return;
  }

  await writeAuditLog({
    actor: admin.email || admin.id,
    role: admin.adminRole || 'ADMIN',
    action: `INCIDENT_${body.status}`,
    entity: body.incidentId,
  });

  res.status(200).json({ incident: updated });
}
