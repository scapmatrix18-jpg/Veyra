import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { applyStrictCors } from '../../../_lib/cors.js';
import { assertPlatformOperational, requirePartner } from '../../../_lib/auth.js';
import { enforceRateLimit } from '../../../_lib/rateLimit.js';
import { getSupabaseAdmin } from '../../../_lib/supabaseAdmin.js';
import { writeAuditLog } from '../../../_lib/audit.js';
import { isNonEmptyString, parseJsonBody } from '../../../_lib/validation.js';

type PartnerTargetStatus =
  | 'PAYMENT_PENDING'
  | 'DECLINED'
  | 'CHECKED_IN'
  | 'IN_PROGRESS'
  | 'COMPLETED';

const ALLOWED_TRANSITIONS: Record<string, PartnerTargetStatus[]> = {
  REQUESTED: ['PAYMENT_PENDING', 'DECLINED'],
  CONFIRMED: ['CHECKED_IN'],
  CHECKED_IN: ['IN_PROGRESS'],
  IN_PROGRESS: ['COMPLETED'],
};

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (applyStrictCors(req, res, ['POST', 'OPTIONS'])) return;
  if (req.method !== 'POST') {
    res.status(405).json({ code: 'METHOD_NOT_ALLOWED', error: 'Use POST.' });
    return;
  }
  const ctx = await requirePartner(req, res);
  if (!ctx) return;
  if (!(await enforceRateLimit(req, res, { keyPrefix: 'partner_trans', subject: ctx.actor.id, limit: 20, windowSeconds: 600 }))) {
    return;
  }
  if (!(await assertPlatformOperational(res))) return;

  const body = parseJsonBody<{ bookingId: string; nextStatus: PartnerTargetStatus }>(req.body);
  if (
    !isNonEmptyString(body.bookingId, 3, 80) ||
    !body.nextStatus ||
    !['PAYMENT_PENDING', 'DECLINED', 'CHECKED_IN', 'IN_PROGRESS', 'COMPLETED'].includes(body.nextStatus)
  ) {
    res.status(400).json({ code: 'INVALID_TRANSITION', error: 'Valid bookingId and allowed partner target status required.' });
    return;
  }

  const supabase = getSupabaseAdmin();
  const { data: bk } = await supabase
    .from('bookings')
    .select('id, companion_id, companion_name, status, subtotal_paise, platform_commission_paise, travel_fee_paise, companion_share_paise')
    .eq('id', body.bookingId)
    .maybeSingle();

  if (!bk) {
    res.status(404).json({ code: 'BOOKING_NOT_FOUND', error: 'Booking not found.' });
    return;
  }
  if (bk.companion_id !== ctx.companionId) {
    await writeAuditLog({ actor: ctx.actor.id, role: 'PARTNER', action: 'DENIED_CROSS_PARTNER_TRANSITION', entity: bk.id });
    res.status(403).json({ code: 'FORBIDDEN', error: 'You are not assigned to this booking.' });
    return;
  }

  const allowedNext = ALLOWED_TRANSITIONS[String(bk.status)] || [];
  if (!allowedNext.includes(body.nextStatus)) {
    res.status(409).json({
      code: 'ILLEGAL_STATE_JUMP',
      error: `Transition ${bk.status} -> ${body.nextStatus} is not permitted.`,
    });
    return;
  }

  const { data: updated, error } = await supabase
    .from('bookings')
    .update({ status: body.nextStatus })
    .eq('id', bk.id)
    .eq('status', bk.status)
    .select('id, status, companion_id, booking_date, start_time')
    .single();

  if (error || !updated) {
    res.status(409).json({ code: 'CONCURRENT_UPDATE', error: 'Booking state changed concurrently.' });
    return;
  }

  if (bk.status === 'IN_PROGRESS' && body.nextStatus === 'COMPLETED') {
    await supabase
      .from('payouts')
      .upsert(
        {
          id: `PAY-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString('hex')}`,
          booking_id: bk.id,
          companion_name: bk.companion_name,
          gross_base_paise: Number(bk.subtotal_paise),
          platform_commission_paise: Number(bk.platform_commission_paise),
          travel_allowance_paise: Number(bk.travel_fee_paise),
          net_payable_paise: Number(bk.companion_share_paise),
          status: 'PENDING_RECONCILIATION',
        },
        { onConflict: 'booking_id', ignoreDuplicates: true }
      );
  }

  await supabase.from('booking_events').insert({
    id: `EVT-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    booking_id: bk.id,
    event_type: body.nextStatus,
    actor_label: ctx.actor.id,
    note: `Partner transitioned booking from ${bk.status} to ${body.nextStatus}.`,
  });

  await writeAuditLog({
    actor: ctx.actor.email || ctx.actor.id,
    role: 'PARTNER',
    action: `PARTNER_TRANSITION_${body.nextStatus}`,
    entity: bk.id,
  });

  res.status(200).json({ booking: updated });
}
