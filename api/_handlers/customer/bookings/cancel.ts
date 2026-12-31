import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { applyStrictCors } from '../../../_lib/cors.js';
import { requireCustomer } from '../../../_lib/auth.js';
import { enforceRateLimit } from '../../../_lib/rateLimit.js';
import { getSupabaseAdmin } from '../../../_lib/supabaseAdmin.js';
import { computeCancellationRefundPaise } from '../../../_lib/pricing.js';
import { writeAuditLog } from '../../../_lib/audit.js';
import { isNonEmptyString, parseJsonBody } from '../../../_lib/validation.js';

interface CancelBody {
  bookingId: string;
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (applyStrictCors(req, res, ['POST', 'OPTIONS'])) return;
  if (req.method !== 'POST') {
    res.status(405).json({ code: 'METHOD_NOT_ALLOWED', error: 'Use POST.' });
    return;
  }
  const actor = await requireCustomer(req, res);
  if (!actor) return;
  if (!(await enforceRateLimit(req, res, { keyPrefix: 'cust_cancel', subject: actor.id, limit: 10, windowSeconds: 600 }))) {
    return;
  }

  const body = parseJsonBody<CancelBody>(req.body);
  if (!isNonEmptyString(body.bookingId, 3, 80)) {
    res.status(400).json({ code: 'INVALID_BOOKING_ID', error: 'bookingId is required.' });
    return;
  }

  const supabase = getSupabaseAdmin();
  const { data: bk } = await supabase
    .from('bookings')
    .select('id, customer_user_id, booking_date, start_time, total_paise, status, razorpay_payment_id')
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
    await writeAuditLog({ actor: actor.id, role: 'CUSTOMER', action: 'DENIED_CROSS_USER_CANCEL', entity: bk.id });
    res.status(403).json({ code: 'FORBIDDEN', error: 'You do not own this booking.' });
    return;
  }

  if (!['REQUESTED', 'PAYMENT_PENDING', 'CONFIRMED'].includes(String(bk.status))) {
    res.status(409).json({ code: 'INVALID_STATE', error: 'Booking cannot be cancelled in its current status.' });
    return;
  }

  const wasPaid = bk.status === 'CONFIRMED' && Boolean(bk.razorpay_payment_id);
  const { refundPaise, refundPct } = wasPaid
    ? computeCancellationRefundPaise({
        bookingDate: String(bk.booking_date),
        startTime: String(bk.start_time),
        totalPaise: Number(bk.total_paise),
        cancelledBy: 'CUSTOMER',
      })
    : { refundPaise: 0, refundPct: 0 as const };

  const nextStatus = wasPaid && refundPaise > 0 ? 'REFUND_PENDING' : 'CANCELLED';

  const { data: updated, error } = await supabase
    .from('bookings')
    .update({
      status: nextStatus,
      refund_paise: refundPaise,
      cancelled_by: 'CUSTOMER',
    })
    .eq('id', bk.id)
    .eq('customer_user_id', actor.id)
    .eq('status', bk.status)
    .select('*')
    .single();

  if (error) {
    res.status(500).json({ code: 'CANCEL_FAILED', error: 'Could not update booking cancellation.' });
    return;
  }
  if (!updated) {
    res.status(409).json({ code: 'CONCURRENT_UPDATE', error: 'Booking state changed concurrently. Reload and retry.' });
    return;
  }

  await supabase.from('booking_events').insert({
    id: `EVT-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    booking_id: bk.id,
    event_type: nextStatus,
    actor_label: actor.id,
    note: `Cancelled by customer (${refundPct}% eligible refund: ${refundPaise} paise).`,
  });

  await writeAuditLog({
    actor: actor.email || actor.id,
    role: 'CUSTOMER',
    action: 'CANCEL_BOOKING',
    entity: `${bk.id} -> ${nextStatus} (${refundPaise} paise)`,
  });

  res.status(200).json({ booking: updated, refundPct, refundPaise });
}
