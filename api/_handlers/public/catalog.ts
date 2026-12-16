import type { VercelRequest, VercelResponse } from '@vercel/node';
import { applyStrictCors } from '../../_lib/cors';
import { enforceRateLimit } from '../../_lib/rateLimit';
import { getSupabaseAdmin } from '../../_lib/supabaseAdmin';
import { loadRuntimeSettings } from '../../_lib/auth';

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (applyStrictCors(req, res, ['GET', 'OPTIONS'])) return;
  if (req.method !== 'GET') {
    res.status(405).json({ code: 'METHOD_NOT_ALLOWED', error: 'Use GET.' });
    return;
  }
  if (!(await enforceRateLimit(req, res, { keyPrefix: 'pub_catalog', limit: 60, windowSeconds: 60 }))) {
    return;
  }

  try {
    const supabase = getSupabaseAdmin();
    const settings = await loadRuntimeSettings();

    // Explicit non-PII column allowlist — NEVER select('*'), NEVER include kyc_ref
    const [venuesRes, companionsRes, reviewsRes, availRes, blockedRes] = await Promise.all([
      supabase
        .from('approved_venues')
        .select('id, name, locality, address, category, active')
        .eq('active', true),
      supabase
        .from('companion_profiles')
        .select(
          'id, slug, name, age_group, gender, locality, secondary_areas, tier, hourly_rate_paise, languages, activities, bio, boundaries, id_verified, interview_passed, is_bookable, status, avatar_initials, avatar_bg'
        )
        .eq('status', 'APPROVED')
        .eq('is_bookable', true),
      supabase
        .from('reviews')
        .select('id, booking_id, companion_id, author_name, activity, rating, text, created_at')
        .order('created_at', { ascending: false })
        .limit(100),
      supabase
        .from('companion_availability')
        .select('id, companion_id, day_of_week, start_time, end_time, is_active')
        .eq('is_active', true),
      supabase
        .from('companion_blocked_dates')
        .select('companion_id, blocked_date'),
    ]);

    const cityFilterActive = settings.activeCities.length > 0;
    const venues = (venuesRes.data || []).filter((v) =>
      cityFilterActive ? settings.activeCities.includes(String(v.locality)) : true
    );
    const companions = (companionsRes.data || []).filter((c) =>
      cityFilterActive ? settings.activeCities.includes(String(c.locality)) : true
    );

    res.status(200).json({
      venues,
      companions,
      reviews: reviewsRes.data || [],
      availability: availRes.data || [],
      blockedDates: blockedRes.data || [],
      activeCities: settings.activeCities,
      activeCategories: settings.activeCategories,
      pricing: {
        defaultTravelFeeINR: settings.globalConfig.defaultTravelFeeINR,
        customerPlatformFeePct: settings.globalConfig.customerPlatformFeePct,
        gstPct: settings.globalConfig.gstPct,
      },
      flags: {
        bookingsEnabled: settings.globalConfig.bookingsEnabled,
        maintenanceMode: settings.platformFlags.maintenanceMode,
        rollbackFrozen: settings.platformFlags.rollbackFrozen,
        rankingEnabled: settings.rankingEnabled,
      },
    });
  } catch {
    res.status(500).json({ code: 'CATALOG_ERROR', error: 'Unable to load public catalog.' });
  }
}
