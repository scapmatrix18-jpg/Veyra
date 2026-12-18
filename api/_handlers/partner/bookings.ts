import type { VercelRequest, VercelResponse } from '@vercel/node';
import { applyStrictCors } from '../../_lib/cors.js';
import { requirePartner } from '../../_lib/auth.js';
import { enforceRateLimit } from '../../_lib/rateLimit.js';
import { getSupabaseAdmin } from '../../_lib/supabaseAdmin.js';

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (applyStrictCors(req, res, ['GET', 'OPTIONS'])) return;
  if (req.method !== 'GET') {
    res.status(405).json({ code: 'METHOD_NOT_ALLOWED', error: 'Use GET.' });
    return;
  }
  const ctx = await requirePartner(req, res);
  if (!ctx) return;
  if (!(await enforceRateLimit(req, res, { keyPrefix: 'partner_bk', subject: ctx.actor.id, limit: 30, windowSeconds: 60 }))) {
    return;
  }

  const supabase = getSupabaseAdmin();
  const { data: bookings, error } = await supabase
    .from('bookings')
    .select(
      'id, customer_name, companion_id, companion_name, companion_tier, activity, venue_id, venue_name, locality, booking_date, start_time, duration_hours, subtotal_paise, travel_fee_paise, companion_share_paise, platform_commission_paise, status, created_at'
    )
    .eq('companion_id', ctx.companionId)
    .order('created_at', { ascending: false });

  if (error) {
    res.status(500).json({ code: 'DB_ERROR', error: 'Unable to load partner bookings.' });
    return;
  }

  const bookingIds = (bookings || []).map((b) => String(b.id));
  const { data: payouts } =
    bookingIds.length > 0
      ? await supabase
          .from('payouts')
          .select('id, booking_id, companion_name, gross_base_paise, platform_commission_paise, travel_allowance_paise, net_payable_paise, status, created_at')
          .in('booking_id', bookingIds)
          .order('created_at', { ascending: false })
      : { data: [] };

  res.status(200).json({
    bookings: bookings || [],
    payouts: payouts || [],
  });
}
