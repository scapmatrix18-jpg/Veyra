import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { applyStrictCors } from '../../../_lib/cors.js';
import { requireAdmin } from '../../../_lib/auth.js';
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
  const admin = await requireAdmin(req, res, ['SUPER_ADMIN', 'FINANCE_MANAGER']);
  if (!admin) return;
  if (!(await enforceRateLimit(req, res, { keyPrefix: 'admin_refund', subject: admin.id, limit: 20, windowSeconds: 60 }))) {
    return;
  }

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
    .select('id, status, total_paise, refund_paise, razorpay_payment_id, razorpay_refund_id')
    .eq('id', body.bookingId)
    .maybeSingle();

  if (!bk) {
    res.status(404).json({ code: 'BOOKING_NOT_FOUND', error: 'Booking not found.' });
    return;
  }
  if (bk.status !== 'REFUND_PENDING') {
    res.status(409).json({ code: 'INVALID_REFUND_STATE', error: 'Booking is not in REFUND_PENDING status.' });
    return;
  }
  if (bk.razorpay_refund_id) {
    res.status(409).json({ code: 'REFUND_ALREADY_PROCESSED', error: 'Refund already recorded for this booking.' });
    return;
  }

  const refundPaise = Number(bk.refund_paise);
  const totalPaise = Number(bk.total_paise);
  if (!bk.razorpay_payment_id || refundPaise <= 0 || refundPaise > totalPaise) {
    res.status(400).json({ code: 'INVALID_REFUND_AMOUNT', error: 'Missing payment ID or invalid refund_paise.' });
    return;
  }

  const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
  const receipt = `refund_${bk.id}`;

  const rzpResp = await fetch(
    `https://api.razorpay.com/v1/payments/${encodeURIComponent(String(bk.razorpay_payment_id))}/refund`,
    {
      method: 'POST',
      headers: {
        Authorization: `Basic ${authHeader}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: refundPaise,
        speed: 'normal',
        receipt,
        notes: { booking_id: bk.id, authorized_by: admin.id },
      }),
    }
  );

  const rzpJson = (await rzpResp.json()) as { id?: string; error?: { description?: string } };
  if (!rzpResp.ok || !rzpJson.id) {
    await writeAuditLog({
      actor: admin.email || admin.id,
      role: admin.adminRole || 'ADMIN',
      action: 'RAZORPAY_REFUND_FAILED',
      entity: `${bk.id} (${rzpResp.status})`,
    });
    res.status(502).json({ code: 'GATEWAY_REFUND_FAILED', error: 'Payment gateway rejected refund request.' });
    return;
  }

  const { data: updated, error: updErr } = await supabase
    .from('bookings')
    .update({
      status: 'REFUNDED',
      razorpay_refund_id: rzpJson.id,
      refunded_at: new Date().toISOString(),
      refunded_by: admin.id,
    })
    .eq('id', bk.id)
    .eq('status', 'REFUND_PENDING')
    .select('*')
    .single();

  if (updErr || !updated) {
    await writeAuditLog({
      actor: admin.email || admin.id,
      role: admin.adminRole || 'ADMIN',
      action: 'REFUND_PROCESS_CONFLICT',
      entity: `${bk.id} (already ${bk.status} or concurrently updated)`,
    });
    res.status(409).json({ code: 'REFUND_CONFLICT', error: 'Booking is no longer in REFUND_PENDING status.' });
    return;
  }

  await supabase.from('booking_events').insert({
    id: `EVT-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    booking_id: bk.id,
    event_type: 'REFUNDED',
    actor_label: admin.id,
    note: `Finance authorized Razorpay refund ${rzpJson.id} (${refundPaise} paise).`,
  });

  await writeAuditLog({
    actor: admin.email || admin.id,
    role: admin.adminRole || 'ADMIN',
    action: 'AUTHORISE_RAZORPAY_REFUND',
    entity: `${bk.id} -> ${rzpJson.id} (${refundPaise} paise)`,
  });

  res.status(200).json({ booking: updated, razorpayRefundId: rzpJson.id });
}
