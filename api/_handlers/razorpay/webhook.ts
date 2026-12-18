import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getSupabaseAdmin } from '../../_lib/supabaseAdmin.js';
import { writeAuditLog } from '../../_lib/audit.js';

// Raw body preservation (bodyParser: false) is enforced at the catch-all entrypoint api/[...route].ts
async function readRawBody(req: VercelRequest): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks);
}

interface RazorpayWebhookPayload {
  event?: string;
  payload?: {
    payment?: {
      entity?: {
        id?: string;
        order_id?: string;
        amount?: number;
        currency?: string;
      };
    };
  };
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== 'POST') {
    res.status(405).json({ code: 'METHOD_NOT_ALLOWED', error: 'Use POST.' });
    return;
  }

  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!webhookSecret) {
    res.status(500).json({ code: 'WEBHOOK_SECRET_MISSING', error: 'RAZORPAY_WEBHOOK_SECRET not configured.' });
    return;
  }

  const sigHeader = req.headers['x-razorpay-signature'];
  if (typeof sigHeader !== 'string' || sigHeader.trim().length === 0) {
    res.status(401).json({ code: 'MISSING_SIGNATURE', error: 'Missing x-razorpay-signature header.' });
    return;
  }

  const rawBody = await readRawBody(req);
  const expectedHex = crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
  const expectedBuf = Buffer.from(expectedHex, 'utf8');
  const providedBuf = Buffer.from(sigHeader.trim(), 'utf8');

  if (expectedBuf.length !== providedBuf.length || !crypto.timingSafeEqual(expectedBuf, providedBuf)) {
    await writeAuditLog({
      actor: 'razorpay-webhook',
      role: 'WEBHOOK',
      action: 'WEBHOOK_INVALID_SIGNATURE',
      entity: 'api/razorpay/webhook',
    });
    res.status(403).json({ code: 'INVALID_WEBHOOK_SIGNATURE', error: 'Webhook signature mismatch.' });
    return;
  }

  let parsed: RazorpayWebhookPayload;
  try {
    parsed = JSON.parse(rawBody.toString('utf8')) as RazorpayWebhookPayload;
  } catch {
    res.status(400).json({ code: 'INVALID_JSON', error: 'Malformed webhook body.' });
    return;
  }

  const eventName = parsed.event || '';
  const payment = parsed.payload?.payment?.entity;
  if (!payment?.order_id || !payment?.id) {
    res.status(200).json({ received: true, ignored: true });
    return;
  }

  const supabase = getSupabaseAdmin();
  const { data: bk } = await supabase
    .from('bookings')
    .select('id, status, total_paise, razorpay_payment_id')
    .eq('razorpay_order_id', payment.order_id)
    .maybeSingle();

  if (!bk) {
    res.status(200).json({ received: true, unmatchedOrder: payment.order_id });
    return;
  }

  if (bk.razorpay_payment_id === payment.id && bk.status === 'CONFIRMED') {
    res.status(200).json({ received: true, idempotent: true });
    return;
  }

  if (eventName === 'payment.captured') {
    if (Number(payment.amount) !== Number(bk.total_paise) || payment.currency !== 'INR') {
      await writeAuditLog({
        actor: 'razorpay-webhook',
        role: 'WEBHOOK',
        action: 'HIGH_WEBHOOK_AMOUNT_OR_CURRENCY_MISMATCH',
        entity: `${bk.id} expected=${bk.total_paise} INR got=${payment.amount} ${payment.currency}`,
      });
      res.status(400).json({ code: 'AMOUNT_MISMATCH', error: 'Exact integer paise and INR currency required.' });
      return;
    }

    if (['CANCELLED', 'REFUND_PENDING', 'REFUNDED', 'COMPLETED', 'DECLINED'].includes(String(bk.status))) {
      await writeAuditLog({
        actor: 'razorpay-webhook',
        role: 'WEBHOOK',
        action: 'HIGH_LATE_CAPTURE_RECONCILIATION_ALERT',
        entity: `${bk.id} already ${bk.status} on late payment ${payment.id}`,
      });
      res.status(200).json({ received: true, flaggedForReconciliation: true });
      return;
    }

    await supabase
      .from('bookings')
      .update({ status: 'CONFIRMED', razorpay_payment_id: payment.id })
      .eq('id', bk.id)
      .in('status', ['PAYMENT_PENDING', 'PAYMENT_FAILED']);

    await supabase.from('booking_events').insert({
      id: `EVT-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      booking_id: bk.id,
      event_type: 'CONFIRMED',
      actor_label: 'razorpay-webhook',
      note: `Webhook payment.captured verified (${payment.id}, ${payment.amount} paise).`,
    });

    await writeAuditLog({
      actor: 'razorpay-webhook',
      role: 'WEBHOOK',
      action: 'WEBHOOK_PAYMENT_CAPTURED',
      entity: `${bk.id} -> ${payment.id}`,
    });
  } else if (eventName === 'payment.failed') {
    if (bk.status === 'PAYMENT_PENDING') {
      await supabase
        .from('bookings')
        .update({ status: 'PAYMENT_FAILED' })
        .eq('id', bk.id)
        .eq('status', 'PAYMENT_PENDING');

      await writeAuditLog({
        actor: 'razorpay-webhook',
        role: 'WEBHOOK',
        action: 'WEBHOOK_PAYMENT_FAILED',
        entity: `${bk.id} (${payment.id})`,
      });
    }
  }

  res.status(200).json({ received: true });
}
