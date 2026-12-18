import type { VercelRequest, VercelResponse } from '@vercel/node';
import { applyStrictCors } from '../../_lib/cors.js';
import { loadRuntimeSettings, requireAdmin } from '../../_lib/auth.js';
import { enforceRateLimit } from '../../_lib/rateLimit.js';
import { getSupabaseAdmin } from '../../_lib/supabaseAdmin.js';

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
  if (!(await enforceRateLimit(req, res, { keyPrefix: 'admin_ov', subject: admin.id, limit: 60, windowSeconds: 60 }))) {
    return;
  }

  const supabase = getSupabaseAdmin();
  const [bookingsRes, compsRes, payoutsRes, incRes, settings] = await Promise.all([
    supabase.from('bookings').select('status, total_paise, platform_commission_paise, refund_paise'),
    supabase.from('companion_profiles').select('status, is_bookable'),
    supabase.from('payouts').select('status, net_payable_paise'),
    supabase.from('safety_incidents').select('status, severity'),
    loadRuntimeSettings(),
  ]);

  const bookings = bookingsRes.data || [];
  const comps = compsRes.data || [];
  const payouts = payoutsRes.data || [];
  const incidents = incRes.data || [];

  res.status(200).json({
    adminRole: admin.adminRole,
    kpis: {
      totalBookings: bookings.length,
      confirmedBookings: bookings.filter((b) => b.status === 'CONFIRMED').length,
      completedBookings: bookings.filter((b) => b.status === 'COMPLETED').length,
      refundPendingCount: bookings.filter((b) => b.status === 'REFUND_PENDING').length,
      gmvPaise: bookings
        .filter((b) => ['CONFIRMED', 'CHECKED_IN', 'IN_PROGRESS', 'COMPLETED'].includes(String(b.status)))
        .reduce((acc, b) => acc + Number(b.total_paise || 0), 0),
      commissionPaise: bookings
        .filter((b) => b.status === 'COMPLETED')
        .reduce((acc, b) => acc + Number(b.platform_commission_paise || 0), 0),
      approvedPartners: comps.filter((c) => c.status === 'APPROVED').length,
      pendingVerifications: comps.filter((c) => c.status === 'PENDING').length,
      pendingPayoutsPaise: payouts
        .filter((p) => p.status === 'PENDING_RECONCILIATION')
        .reduce((acc, p) => acc + Number(p.net_payable_paise || 0), 0),
      openSafetyIncidents: incidents.filter((i) => i.status === 'OPEN').length,
      rankingEnabled: settings.rankingEnabled,
    },
  });
}
