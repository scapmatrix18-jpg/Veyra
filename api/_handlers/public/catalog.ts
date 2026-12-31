import type { VercelRequest, VercelResponse } from '@vercel/node';
import { applyStrictCors } from '../../_lib/cors.js';
import { enforceRateLimit } from '../../_lib/rateLimit.js';
import { getSupabaseAdmin } from '../../_lib/supabaseAdmin.js';
import { loadRuntimeSettings } from '../../_lib/auth.js';

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (applyStrictCors(req, res, ['GET', 'OPTIONS'])) return;
  res.setHeader('Cache-Control', 'no-store, max-age=0');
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
    const [venuesRes, companionsRes, reviewsRes, availRes, blockedRes] =
      await Promise.all([
      supabase
        .from('approved_venues')
        .select('id, name, locality, category, active')
        .eq('active', true),
      supabase
        .from('companion_profiles')
        .select(
          'id, slug, name, age_group, gender, locality, secondary_areas, tier, hourly_rate_paise, languages, activities, bio, boundaries, id_verified, interview_passed, is_bookable, status, avatar_initials, avatar_bg, portrait_hue, rating_avg, reviews_count, completed_count, svg_x, svg_y, radar_x_pct, radar_y_pct, companion_photos(storage_path, moderation_status, is_primary, sort_order)'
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

    const cities = settings.activeCities;
    const categories = settings.activeCategories;

    const cityFilterActive = cities.length > 0;
    const normalizedCities = cities.map((city) => String(city).trim().toLowerCase()).filter(Boolean);
    const venues = (venuesRes.data || []).filter((v) =>
      cityFilterActive
        ? normalizedCities.includes(String(v.locality).trim().toLowerCase())
        : true
    );
    const companions = (companionsRes.data || []).filter((c) => {
      if (!cityFilterActive) return true;

      const locality = String(c.locality || '').trim().toLowerCase();
      if (locality && normalizedCities.includes(locality)) return true;

      const areas = Array.isArray(c.secondary_areas) ? c.secondary_areas : [];
      return areas.some((area) =>
        typeof area === 'string'
        && normalizedCities.includes(area.trim().toLowerCase())
      );
    });

    res.status(200).json({
      venues,
      companions,
      reviews: reviewsRes.data || [],
      availability: availRes.data || [],
      blockedDates: blockedRes.data || [],
      // companions carrying at least one blocked date (server-side visibility hint;
      // user-specific blocks are computed client-side in PlatformContext).
      blockedDateCompanionIds: Array.from(
        new Set(
          (blockedRes.data || [])
            .map((row) => row.companion_id)
            .filter((id): id is string => typeof id === 'string')
        )
      ),
      // Backward-compatible alias for older consumers.
      blockedCompanionIds: Array.from(
        new Set(
          (blockedRes.data || [])
            .map((row) => row.companion_id)
            .filter((id): id is string => typeof id === 'string')
        )
      ),
      cities,
      categories,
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
        emergencyBookingFreeze: settings.platformFlags.rollbackFrozen,
      },
    });
  } catch {
    res.status(500).json({ code: 'CATALOG_ERROR', error: 'Unable to load public catalog.' });
  }
}
