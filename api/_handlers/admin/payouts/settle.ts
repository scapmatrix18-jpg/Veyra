import type { VercelRequest, VercelResponse } from '@vercel/node';
import { applyStrictCors } from '../../../_lib/cors.js';
import { requireAdmin } from '../../../_lib/auth.js';
import { enforceRateLimit } from '../../../_lib/rateLimit.js';
import { getSupabaseAdmin } from '../../../_lib/supabaseAdmin.js';
import { sendDbError } from '../../../_lib/http.js';
import { writeAuditLog } from '../../../_lib/audit.js';
import { isNonEmptyString, parseJsonBody } from '../../../_lib/validation.js';

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (applyStrictCors(req, res, ['POST', 'OPTIONS'])) return;
  if (req.method !== 'POST') {
    res.status(405).json({ code: 'METHOD_NOT_ALLOWED', error: 'Use POST.' });
    return;
  }
  const admin = await requireAdmin(req, res, ['SUPER_ADMIN', 'FINANCE_MANAGER']);
  if (!admin) return;
  if (!(await enforceRateLimit(req, res, { keyPrefix: 'admin_payout', subject: admin.id, limit: 30, windowSeconds: 60 }))) {
    return;
  }

  const body = parseJsonBody<{ payoutId: string }>(req.body);
  if (!isNonEmptyString(body.payoutId, 3, 80)) {
    res.status(400).json({ code: 'INVALID_PAYOUT_ID', error: 'payoutId is required.' });
    return;
  }

  const supabase = getSupabaseAdmin();
  const { data: payout } = await supabase
    .from('payouts')
    .select('id, booking_id, status, net_payable_paise')
    .eq('id', body.payoutId)
    .maybeSingle();

  if (!payout) {
    res.status(404).json({ code: 'PAYOUT_NOT_FOUND', error: 'Payout not found.' });
    return;
  }
  if (payout.status !== 'PENDING_RECONCILIATION') {
    res.status(409).json({ code: 'ALREADY_SETTLED', error: 'Payout is already settled.' });
    return;
  }

  const [{ data: bk }, { data: openIncidents }] = await Promise.all([
    supabase.from('bookings').select('status').eq('id', payout.booking_id).maybeSingle(),
    supabase
      .from('safety_incidents')
      .select('id, severity')
      .eq('booking_id', payout.booking_id)
      .eq('status', 'OPEN')
      .in('severity', ['HIGH', 'CRITICAL']),
  ]);

  if (!bk || bk.status !== 'COMPLETED') {
    res.status(409).json({ code: 'BOOKING_NOT_COMPLETED', error: 'Linked booking must be COMPLETED before settlement.' });
    return;
  }

  if (openIncidents && openIncidents.length > 0) {
    res.status(409).json({
      code: 'BOOKING_SAFETY_HOLD',
      error: `Linked booking ${payout.booking_id} has an OPEN HIGH/CRITICAL safety incident.`,
    });
    return;
  }

  const { data: updated, error } = await supabase
    .from('payouts')
    .update({ status: 'SETTLED' })
    .eq('id', payout.id)
    .eq('status', 'PENDING_RECONCILIATION')
    .select('*')
    .single();

  if (error || !updated) {
    sendDbError(res, 'SETTLE_CONFLICT', 'Payout state changed concurrently.', error, 409);
    return;
  }

  await writeAuditLog({
    actor: admin.email || admin.id,
    role: admin.adminRole || 'ADMIN',
    action: 'SETTLE_PAYOUT',
    entity: `${payout.id} (${payout.booking_id}, ${payout.net_payable_paise} paise)`,
  });

  res.status(200).json({ payout: updated });
}
