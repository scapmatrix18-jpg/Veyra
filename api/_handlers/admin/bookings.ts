import type { VercelRequest, VercelResponse } from '@vercel/node';
import { applyStrictCors } from '../../_lib/cors.js';
import { requireAdmin } from '../../_lib/auth.js';
import { enforceRateLimit } from '../../_lib/rateLimit.js';
import { getSupabaseAdmin } from '../../_lib/supabaseAdmin.js';
import { sendDbError } from '../../_lib/http.js';

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (applyStrictCors(req, res, ['GET', 'OPTIONS'])) return;
  if (req.method !== 'GET') {
    res.status(405).json({ code: 'METHOD_NOT_ALLOWED', error: 'Use GET.' });
    return;
  }
  const admin = await requireAdmin(req, res, [
    'SUPER_ADMIN',
    'VERIFICATION_OFFICER',
    'SAFETY_OFFICER',
    'FINANCE_MANAGER',
  ]);
  if (!admin) return;
  if (!(await enforceRateLimit(req, res, { keyPrefix: 'admin_bk', subject: admin.id, limit: 60, windowSeconds: 60 }))) {
    return;
  }

  const supabase = getSupabaseAdmin();
  const canSeePii = admin.adminRole === 'SUPER_ADMIN' || admin.adminRole === 'SAFETY_OFFICER';

  const columns = canSeePii
    ? '*'
    : 'id, customer_user_id, customer_name, companion_id, companion_name, companion_tier, activity, venue_id, venue_name, locality, booking_date, start_time, duration_hours, subtotal_paise, travel_fee_paise, platform_fee_paise, gst_paise, total_paise, companion_share_paise, platform_commission_paise, status, razorpay_order_id, razorpay_payment_id, razorpay_refund_id, refund_paise, reviewed, created_at';

  const [{ data: bookings, error: bookingsErr }, { data: payouts, error: payoutsErr }] = await Promise.all([
    supabase.from('bookings').select(columns).order('created_at', { ascending: false }).limit(200),
    supabase.from('payouts').select('*').order('created_at', { ascending: false }).limit(200),
  ]);

  if (bookingsErr || payoutsErr) {
    sendDbError(
      res,
      bookingsErr ? 'BOOKINGS_LOAD_FAILED' : 'PAYOUTS_LOAD_FAILED',
      'Unable to load bookings.',
      bookingsErr || payoutsErr
    );
    return;
  }

  res.status(200).json({ bookings: bookings || [], payouts: payouts || [] });
}
