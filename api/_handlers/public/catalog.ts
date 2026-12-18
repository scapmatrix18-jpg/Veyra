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
    const [venuesRes, companionsRes, reviewsRes, availRes, blockedRes, systemSettingsRes] =
      await Promise.all([
      supabase
        .from('approved_venues')
        .select('id, name, locality, address, category, active, lat, lng, geofence_radius_m')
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
      supabase
        .from('system_settings')
        .select('key, value')
        .limit(1)
        .maybeSingle(),
      ]);

    const systemSettings = (systemSettingsRes.data || {}) as Record<string, unknown>;
    const enabledCitiesValue = systemSettings.enabled_cities;
    const approvedCategoriesValue = systemSettings.approved_categories;
    const systemSettingValue =
      systemSettings.value && typeof systemSettings.value === 'object'
        ? (systemSettings.value as Record<string, unknown>)
        : {};
    const keyValueItems = Array.isArray(systemSettingValue.items)
      ? systemSettingValue.items
      : [];
    const keyValueNames = keyValueItems
      .map((item) =>
        typeof item === 'string'
          ? item
          : (item as { name?: unknown; active?: unknown })?.active === true
            ? (item as { name?: unknown }).name
            : undefined
      )
      .filter((item): item is string => typeof item === 'string');
    const keyValueCities =
      systemSettings.key === 'marketplace_cities' ? keyValueNames : [];
    const keyValueCategories =
      systemSettings.key === 'marketplace_categories' ? keyValueNames : [];
    const enabledCities = Array.isArray(enabledCitiesValue)
      ? enabledCitiesValue
          .map((item) => typeof item === 'string' ? item : (item as { name?: unknown })?.name)
          .filter((item): item is string => typeof item === 'string')
      : [];
    const approvedCategories = Array.isArray(approvedCategoriesValue)
      ? approvedCategoriesValue
          .map((item) => typeof item === 'string' ? item : (item as { name?: unknown })?.name)
          .filter((item): item is string => typeof item === 'string')
      : [];
    const cities =
      enabledCities.length > 0
        ? enabledCities
        : keyValueCities.length > 0
          ? keyValueCities
          : settings.activeCities;
    const categories =
      approvedCategories.length > 0
        ? approvedCategories
        : keyValueCategories.length > 0
          ? keyValueCategories
          : settings.activeCategories;

    const cityFilterActive = cities.length > 0;
    const venues = (venuesRes.data || []).filter((v) =>
      cityFilterActive ? cities.includes(String(v.locality)) : true
    );
    const companions = (companionsRes.data || []).filter((c) =>
      cityFilterActive ? cities.includes(String(c.locality)) : true
    );

    res.status(200).json({
      venues,
      companions,
      reviews: reviewsRes.data || [],
      availability: availRes.data || [],
      blockedDates: blockedRes.data || [],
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
        maintenanceMode:
          typeof systemSettings.maintenance_mode === 'boolean'
            ? systemSettings.maintenance_mode
            : settings.platformFlags.maintenanceMode,
        rollbackFrozen: settings.platformFlags.rollbackFrozen,
        rankingEnabled: settings.rankingEnabled,
        emergencyBookingFreeze:
          typeof systemSettings.emergency_booking_freeze === 'boolean'
            ? systemSettings.emergency_booking_freeze
            : settings.platformFlags.rollbackFrozen,
      },
    });
  } catch {
    res.status(500).json({ code: 'CATALOG_ERROR', error: 'Unable to load public catalog.' });
  }
}
