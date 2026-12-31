import type { VercelRequest, VercelResponse } from '@vercel/node';
import { applyStrictCors } from '../../_lib/cors.js';
import { assertPlatformOperational, requireCustomer } from '../../_lib/auth.js';
import { enforceRateLimit } from '../../_lib/rateLimit.js';
import { getSupabaseAdmin } from '../../_lib/supabaseAdmin.js';
import { writeAuditLog } from '../../_lib/audit.js';
import { isNonEmptyString, parseJsonBody } from '../../_lib/validation.js';

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (applyStrictCors(req, res, ['POST', 'OPTIONS'])) return;
  if (req.method !== 'POST') {
    res.status(405).json({ code: 'METHOD_NOT_ALLOWED', error: 'Use POST.' });
    return;
  }
  const actor = await requireCustomer(req, res);
  if (!actor) return;
  if (!(await enforceRateLimit(req, res, { keyPrefix: 'rzp_order', subject: actor.id, limit: 10, windowSeconds: 600 }))) {
    return;
  }
  if (!(await assertPlatformOperational(res))) return;

  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) {
    res.status(500).json({ code: 'RAZORPAY_CONFIG_MISSING', error: 'Razorpay credentials are not configured.' });
    return;
  }

  const body = parseJsonBody<{ bookingId: string }>(req.body);
  if (!isNonEmptyString(body.bookingId, 3, 80)) {
    res.status(400).json({ code: 'INVALID_BOOKING_ID', error: 'bookingId is required.' });
    return;
  }

  const supabase = getSupabaseAdmin();
  const { data: bk } = await supabase
    .from('bookings')
    .select('id, customer_user_id, total_paise, status, razorpay_order_id, razorpay_payment_id')
    .eq('id', body.bookingId)
    .maybeSingle();

  if (!bk) {
    res.status(404).json({ code: 'BOOKING_NOT_FOUND', error: 'Booking record not found.' });
    return;
  }
  if (!bk.customer_user_id) {
    res.status(409).json({ code: 'ACCOUNT_LINK_REQUIRED', error: 'Legacy booking requires Admin UUID linking.' });
    return;
  }
  if (bk.customer_user_id !== actor.id) {
    await writeAuditLog({ actor: actor.id, role: 'CUSTOMER', action: 'DENIED_CROSS_USER_ORDER', entity: bk.id });
    res.status(403).json({ code: 'FORBIDDEN', error: 'Verified UUID does not own this booking.' });
    return;
  }
  if (!['PAYMENT_PENDING', 'PAYMENT_FAILED'].includes(String(bk.status))) {
    res.status(409).json({ code: 'INVALID_PAYMENT_STATE', error: 'Booking must be in PAYMENT_PENDING or PAYMENT_FAILED status.' });
    return;
  }

  const amountPaise = Number(bk.total_paise);
  if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
    res.status(400).json({ code: 'INVALID_AMOUNT', error: 'Booking total_paise is invalid.' });
    return;
  }

  // Reuse an existing unpaid Razorpay order for the same amount instead of
  // creating a duplicate order on checkout retries. Amount changes supersede
  // the previous order with a fresh one.
  if (
    bk.razorpay_order_id &&
    !bk.razorpay_payment_id &&
    ['PAYMENT_PENDING', 'PAYMENT_FAILED'].includes(String(bk.status))
  ) {
    const { error: reuseErr } = await supabase
      .from('bookings')
      .update({ payment_provider: 'RAZORPAY', razorpay_order_id: bk.razorpay_order_id })
      .eq('id', bk.id)
      .eq('customer_user_id', actor.id);
    if (reuseErr) {
      res.status(500).json({ code: 'ORDER_REUSE_FAILED', error: 'Could not refresh booking order link.' });
      return;
    }
    res.status(200).json({ orderId: bk.razorpay_order_id, amountPaise, currency: 'INR', keyId });
    return;
  }

  const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
  const orderResp = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${authHeader}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: amountPaise,
      currency: 'INR',
      receipt: bk.id,
      notes: { booking_id: bk.id, customer_user_id: actor.id },
    }),
  });

  const orderJson = (await orderResp.json()) as { id?: string; amount?: number; currency?: string };
  if (!orderResp.ok || !orderJson.id) {
    res.status(502).json({ code: 'GATEWAY_ORDER_FAILED', error: 'Unable to create Razorpay order.' });
    return;
  }

  const { data: updated, error: updErr } = await supabase
    .from('bookings')
    .update({ payment_provider: 'RAZORPAY', razorpay_order_id: orderJson.id })
    .eq('id', bk.id)
    .eq('customer_user_id', actor.id)
    .select('id, razorpay_order_id')
    .single();
  if (updErr || !updated) {
    res.status(500).json({ code: 'ORDER_LINK_FAILED', error: 'Could not link Razorpay order to booking.' });
    return;
  }

  res.status(200).json({
    orderId: orderJson.id,
    amountPaise,
    currency: 'INR',
    keyId,
  });
}
