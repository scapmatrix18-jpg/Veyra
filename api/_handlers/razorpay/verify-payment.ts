import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { applyStrictCors } from '../../_lib/cors.js';
import { requireCustomer } from '../../_lib/auth.js';
import { enforceRateLimit } from '../../_lib/rateLimit.js';
import { getSupabaseAdmin } from '../../_lib/supabaseAdmin.js';
import { writeAuditLog } from '../../_lib/audit.js';
import { isNonEmptyString, parseJsonBody } from '../../_lib/validation.js';

interface VerifyBody {
  bookingId: string;
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (applyStrictCors(req, res, ['POST', 'OPTIONS'])) return;
  if (req.method !== 'POST') {
    res.status(405).json({ code: 'METHOD_NOT_ALLOWED', error: 'Use POST.' });
    return;
  }
  const actor = await requireCustomer(req, res);
  if (!actor) return;
  if (!(await enforceRateLimit(req, res, { keyPrefix: 'rzp_verify', subject: actor.id, limit: 15, windowSeconds: 600 }))) {
    return;
  }

  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keySecret) {
    res.status(500).json({ code: 'RAZORPAY_SECRET_MISSING', error: 'Payment verification secret not configured.' });
    return;
  }

  const body = parseJsonBody<VerifyBody>(req.body);
  if (
    !isNonEmptyString(body.bookingId, 3, 80) ||
    !isNonEmptyString(body.razorpay_order_id, 6, 120) ||
    !isNonEmptyString(body.razorpay_payment_id, 6, 120) ||
    !isNonEmptyString(body.razorpay_signature, 16, 200)
  ) {
    res.status(400).json({ code: 'INVALID_VERIFY_PAYLOAD', error: 'All Razorpay verification fields are required.' });
    return;
  }

  const supabase = getSupabaseAdmin();
  const { data: bk } = await supabase
    .from('bookings')
    .select('id, customer_user_id, status, razorpay_order_id, razorpay_payment_id')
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

  if (bk.razorpay_order_id !== body.razorpay_order_id) {
    res.status(400).json({ code: 'ORDER_ID_MISMATCH', error: 'razorpay_order_id does not match booking record.' });
    return;
  }

  const expectedHex = crypto
    .createHmac('sha256', keySecret)
    .update(`${body.razorpay_order_id}|${body.razorpay_payment_id}`)
    .digest('hex');

  const expectedBuf = Buffer.from(expectedHex, 'utf8');
  const providedBuf = Buffer.from(body.razorpay_signature.trim(), 'utf8');
  const validSig =
    expectedBuf.length === providedBuf.length &&
    crypto.timingSafeEqual(expectedBuf, providedBuf);

  if (!validSig) {
    await writeAuditLog({
      actor: actor.email || actor.id,
      role: 'CUSTOMER',
      action: 'RAZORPAY_INVALID_SIGNATURE',
      entity: bk.id,
    });
    res.status(403).json({ code: 'INVALID_SIGNATURE', error: 'Payment signature verification failed.' });
    return;
  }

  if (bk.status === 'CONFIRMED' && bk.razorpay_payment_id === body.razorpay_payment_id) {
    res.status(200).json({ verified: true, bookingId: bk.id, status: 'CONFIRMED', idempotent: true });
    return;
  }

  if (!['PAYMENT_PENDING', 'PAYMENT_FAILED'].includes(String(bk.status))) {
    res.status(409).json({ code: 'INVALID_BOOKING_STATE', error: `Booking is already in ${bk.status} state.` });
    return;
  }

  const { data: updated, error } = await supabase
    .from('bookings')
    .update({
      status: 'CONFIRMED',
      razorpay_payment_id: body.razorpay_payment_id,
    })
    .eq('id', bk.id)
    .in('status', ['PAYMENT_PENDING', 'PAYMENT_FAILED'])
    .select('id, status, razorpay_payment_id')
    .single();

  if (error || !updated) {
    res.status(409).json({ code: 'CONFIRM_CONFLICT', error: 'Duplicate payment ID or concurrent confirmation.' });
    return;
  }

  await supabase.from('booking_events').insert({
    id: `EVT-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    booking_id: bk.id,
    event_type: 'CONFIRMED',
    actor_label: actor.id,
    note: `Razorpay payment ${body.razorpay_payment_id} verified via HMAC-SHA256.`,
  });

  await writeAuditLog({
    actor: actor.email || actor.id,
    role: 'CUSTOMER',
    action: 'RAZORPAY_PAYMENT_VERIFIED',
    entity: `${bk.id} -> ${body.razorpay_payment_id}`,
  });

  res.status(200).json({ verified: true, booking: updated });
}
