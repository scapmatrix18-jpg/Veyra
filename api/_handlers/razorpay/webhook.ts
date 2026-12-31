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
  id?: string;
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
    refund?: {
      entity?: {
        id?: string;
        payment_id?: string;
        amount?: number;
        currency?: string;
        status?: string;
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

  const razorpayEventId =
    typeof parsed.id === 'string' && parsed.id.trim().length > 0 ? parsed.id : null;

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

  // Idempotent dedup of repeated Razorpay webhook deliveries. The webhook_events
  // table is created by migration 007; until then, dedup is skipped safely.
  if (razorpayEventId) {
    try {
      const { error: dedupErr } = await supabase.from('webhook_events').insert({
        id: `WE-${crypto.randomBytes(4).toString('hex')}`,
        event_id: razorpayEventId,
        event_name: eventName,
        booking_id: bk.id,
        processed: false,
      });
      if (dedupErr && (dedupErr as { code?: string }).code === '23505') {
        // Unique violation on event_id: this exact webhook was already processed.
        res.status(200).json({ received: true, idempotent: true });
        return;
      }
    } catch {
      // Table not yet migrated — proceed without dedup.
    }
  }

  const markProcessed = async (): Promise<void> => {
    if (!razorpayEventId) return;
    try {
      await supabase
        .from('webhook_events')
        .update({ processed: true })
        .eq('event_id', razorpayEventId);
    } catch {
      // Best-effort only.
    }
  };

  const webhookError = async (action: string, entity: string, status = 500): Promise<void> => {
    await writeAuditLog({
      actor: 'razorpay-webhook',
      role: 'WEBHOOK',
      action,
      entity,
    });
    res.status(status).json({ code: 'WEBHOOK_PROCESSING_FAILED', error: 'Webhook event could not be applied.' });
    await markProcessed();
  };

  if (eventName === 'payment.captured') {
    if (Number(payment.amount) !== Number(bk.total_paise) || payment.currency !== 'INR') {
      await writeAuditLog({
        actor: 'razorpay-webhook',
        role: 'WEBHOOK',
        action: 'HIGH_WEBHOOK_AMOUNT_OR_CURRENCY_MISMATCH',
        entity: `${bk.id} expected=${bk.total_paise} INR got=${payment.amount} ${payment.currency}`,
      });
      res.status(400).json({ code: 'AMOUNT_MISMATCH', error: 'Exact integer paise and INR currency required.' });
      await markProcessed();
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
      await markProcessed();
      return;
    }

    const { error: capErr } = await supabase
      .from('bookings')
      .update({ status: 'CONFIRMED', razorpay_payment_id: payment.id })
      .eq('id', bk.id)
      .in('status', ['PAYMENT_PENDING', 'PAYMENT_FAILED']);
    if (capErr) {
      await webhookError('WEBHOOK_CAPTURE_UPDATE_FAILED', `${bk.id} <- ${payment.id}`);
      return;
    }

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
    await markProcessed();
  } else if (eventName === 'payment.failed') {
    if (bk.status === 'PAYMENT_PENDING') {
      const { error: failErr } = await supabase
        .from('bookings')
        .update({ status: 'PAYMENT_FAILED' })
        .eq('id', bk.id)
        .eq('status', 'PAYMENT_PENDING');
      if (failErr) {
        await webhookError('WEBHOOK_PAYMENT_FAILED_UPDATE_FAILED', `${bk.id} <- ${payment.id}`);
        return;
      }
      await writeAuditLog({
        actor: 'razorpay-webhook',
        role: 'WEBHOOK',
        action: 'WEBHOOK_PAYMENT_FAILED',
        entity: `${bk.id} (${payment.id})`,
      });
    }
    await markProcessed();
  } else if (eventName === 'refund.processed') {
    const refund = parsed.payload?.refund?.entity;
    if (refund && bk.razorpay_payment_id === payment.id) {
      const { error: rfErr } = await supabase
        .from('bookings')
        .update({ razorpay_refund_id: refund.id, status: 'REFUNDED' })
        .eq('id', bk.id)
        .eq('status', 'REFUND_PENDING');
      if (rfErr) {
        await webhookError('WEBHOOK_REFUND_UPDATE_FAILED', `${bk.id} refund ${refund.id}`);
        return;
      }
      await supabase.from('booking_events').insert({
        id: `EVT-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        booking_id: bk.id,
        event_type: 'REFUNDED',
        actor_label: 'razorpay-webhook',
        note: `Webhook refund.processed (${refund.id}).`,
      });
      await writeAuditLog({
        actor: 'razorpay-webhook',
        role: 'WEBHOOK',
        action: 'WEBHOOK_REFUND_PROCESSED',
        entity: `${bk.id} <- ${refund.id}`,
      });
    }
    await markProcessed();
  } else if (eventName === 'refund.failed') {
    const refund = parsed.payload?.refund?.entity;
    await writeAuditLog({
      actor: 'razorpay-webhook',
      role: 'WEBHOOK',
      action: 'WEBHOOK_REFUND_FAILED',
      entity: `${bk.id} refund ${refund?.id ?? 'unknown'}`,
    });
    await markProcessed();
  } else if (eventName.startsWith('payment.dispute.')) {
    await writeAuditLog({
      actor: 'razorpay-webhook',
      role: 'WEBHOOK',
      action: 'WEBHOOK_PAYMENT_DISPUTE',
      entity: `${bk.id} ${eventName}`,
    });
    await markProcessed();
  }

  res.status(200).json({ received: true });
}
