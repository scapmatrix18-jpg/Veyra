import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { applyStrictCors } from '../../../_lib/cors.js';
import { assertPlatformOperational, requireCustomer } from '../../../_lib/auth.js';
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
  const actor = await requireCustomer(req, res);
  if (!actor) return;
  if (!(await enforceRateLimit(req, res, { keyPrefix: 'cust_checkin', subject: actor.id, limit: 10, windowSeconds: 600 }))) {
    return;
  }
  if (!(await assertPlatformOperational(res))) return;

  const body = parseJsonBody<{ bookingId: string }>(req.body);
  if (!isNonEmptyString(body.bookingId, 3, 80)) {
    res.status(400).json({ code: 'INVALID_BOOKING_ID', error: 'bookingId is required.' });
    return;
  }

  const supabase = getSupabaseAdmin();
  const { data: bk } = await supabase
    .from('bookings')
    .select('id, customer_user_id, status')
    .eq('id', body.bookingId)
    .maybeSingle();

  if (!bk) {
    res.status(404).json({ code: 'BOOKING_NOT_FOUND', error: 'Booking not found.' });
    return;
  }
  if (!bk.customer_user_id) {
    res.status(409).json({ code: 'ACCOUNT_LINK_REQUIRED', error: 'Legacy booking requires Admin UUID linking.' });
    return;
  }
  if (bk.customer_user_id !== actor.id) {
    res.status(403).json({ code: 'FORBIDDEN', error: 'Verified UUID does not own this booking.' });
    return;
  }
  if (bk.status !== 'CONFIRMED') {
    res.status(409).json({ code: 'INVALID_TRANSITION', error: 'Only CONFIRMED bookings can check in.' });
    return;
  }

  const { data: updated, error } = await supabase
    .from('bookings')
    .update({ status: 'CHECKED_IN' })
    .eq('id', bk.id)
    .eq('status', 'CONFIRMED')
    .select('*')
    .single();

  if (error || !updated) {
    res.status(409).json({ code: 'CHECKIN_FAILED', error: 'Check-in state changed concurrently.' });
    return;
  }

  await supabase.from('booking_events').insert({
    id: `EVT-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    booking_id: bk.id,
    event_type: 'CHECKED_IN',
    actor_label: actor.id,
    note: 'Customer checked in at approved public commercial venue.',
  });

  await writeAuditLog({ actor: actor.email || actor.id, role: 'CUSTOMER', action: 'VENUE_CHECKIN', entity: bk.id });
  res.status(200).json({ booking: updated });
}
