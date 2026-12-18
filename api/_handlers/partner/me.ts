import type { VercelRequest, VercelResponse } from '@vercel/node';
import { applyStrictCors } from '../../_lib/cors.js';
import { loadRuntimeSettings, requirePartner, verifyBearerUser } from '../../_lib/auth.js';
import { enforceRateLimit } from '../../_lib/rateLimit.js';
import { getSupabaseAdmin } from '../../_lib/supabaseAdmin.js';
import { writeAuditLog } from '../../_lib/audit.js';
import { isNonEmptyString, parseJsonBody } from '../../_lib/validation.js';

interface UpdatePartnerBody {
  bio?: string;
  boundaries?: string;
  activities?: string[];
  languages?: string[];
  hourlyRateINR?: number;
  isBookable?: boolean;
}

const DEFAULT_TIER_BOUNDS: Record<string, { minHourlyINR: number; maxHourlyINR: number }> = {
  Essential: { minHourlyINR: 499, maxHourlyINR: 899 },
  Comfort: { minHourlyINR: 900, maxHourlyINR: 1499 },
  Signature: { minHourlyINR: 1500, maxHourlyINR: 2999 },
};

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (applyStrictCors(req, res, ['GET', 'PATCH', 'OPTIONS'])) return;

  const supabase = getSupabaseAdmin();

  if (req.method === 'GET') {
    const actor = await verifyBearerUser(req, res);
    if (!actor) return;
    if (!(await enforceRateLimit(req, res, { keyPrefix: 'partner_me_get', subject: actor.id, limit: 30, windowSeconds: 60 }))) {
      return;
    }

    const { data, error } = await supabase
      .from('companion_profiles')
      .select(
        'id, auth_user_id, slug, name, age_group, gender, locality, secondary_areas, tier, hourly_rate_paise, languages, activities, bio, boundaries, id_verified, interview_passed, is_bookable, status, avatar_initials, avatar_bg'
      )
      .eq('auth_user_id', actor.id)
      .maybeSingle();

    if (error) {
      res.status(500).json({ code: 'DB_ERROR', error: 'Unable to load companion application.' });
      return;
    }

    if (!data) {
      res.status(404).json({
        code: 'PARTNER_PROFILE_NOT_FOUND',
        error: 'No companion application found for this account.',
      });
      return;
    }

    res.status(200).json({ profile: data, appMetadataRole: actor.role });
    return;
  }

  if (req.method !== 'PATCH') {
    res.status(405).json({ code: 'METHOD_NOT_ALLOWED', error: 'Use GET or PATCH.' });
    return;
  }

  const ctx = await requirePartner(req, res);
  if (!ctx) return;
  if (!(await enforceRateLimit(req, res, { keyPrefix: 'partner_me', subject: ctx.actor.id, limit: 30, windowSeconds: 60 }))) {
    return;
  }

  const body = parseJsonBody<UpdatePartnerBody>(req.body);
  const settings = await loadRuntimeSettings();
  const patch: Record<string, unknown> = {};

  if (body.bio !== undefined) {
    if (!isNonEmptyString(body.bio, 10, 1200)) {
      res.status(400).json({ code: 'INVALID_BIO', error: 'Bio must be 10–1200 characters.' });
      return;
    }
    patch.bio = body.bio.trim();
  }

  if (body.boundaries !== undefined) {
    if (!isNonEmptyString(body.boundaries, 5, 600)) {
      res.status(400).json({ code: 'INVALID_BOUNDARIES', error: 'Boundaries must be 5–600 characters.' });
      return;
    }
    patch.boundaries = body.boundaries.trim();
  }

  if (Array.isArray(body.activities)) {
    const validActs =
      settings.activeCategories.length > 0
        ? body.activities.filter((a) => settings.activeCategories.includes(a))
        : body.activities;
    if (validActs.length === 0) {
      res.status(400).json({ code: 'INVALID_ACTIVITIES', error: 'Select at least one active approved activity.' });
      return;
    }
    patch.activities = validActs;
  }

  if (Array.isArray(body.languages) && body.languages.length > 0) {
    patch.languages = body.languages.slice(0, 8);
  }

  if (typeof body.hourlyRateINR === 'number') {
    const rule = settings.pricingGuardrails[ctx.tier] || DEFAULT_TIER_BOUNDS[ctx.tier];
    if (
      !Number.isFinite(body.hourlyRateINR) ||
      body.hourlyRateINR < rule.minHourlyINR ||
      body.hourlyRateINR > rule.maxHourlyINR
    ) {
      res.status(400).json({
        code: 'RATE_OUTSIDE_GUARDRAIL',
        error: `${ctx.tier} tier allows INR ${rule.minHourlyINR}–${rule.maxHourlyINR}/hr.`,
      });
      return;
    }
    patch.hourly_rate_paise = Math.round(body.hourlyRateINR * 100);
  }

  if (typeof body.isBookable === 'boolean') {
    if (ctx.companionStatus !== 'APPROVED' && body.isBookable) {
      res.status(403).json({ code: 'APPROVAL_REQUIRED', error: 'Admin approval required before enabling bookings.' });
      return;
    }
    patch.is_bookable = body.isBookable;
  }

  if (Object.keys(patch).length === 0) {
    res.status(400).json({ code: 'NO_VALID_FIELDS', error: 'No editable partner fields supplied.' });
    return;
  }

  const { data: updated, error } = await supabase
    .from('companion_profiles')
    .update(patch)
    .eq('id', ctx.companionId)
    .eq('auth_user_id', ctx.actor.id)
    .select(
      'id, slug, name, locality, tier, hourly_rate_paise, languages, activities, bio, boundaries, is_bookable, status'
    )
    .single();

  if (error || !updated) {
    res.status(500).json({ code: 'UPDATE_FAILED', error: 'Unable to update partner profile.' });
    return;
  }

  await writeAuditLog({
    actor: ctx.actor.email || ctx.actor.id,
    role: 'PARTNER',
    action: 'PARTNER_UPDATE_PROFILE',
    entity: `${ctx.companionId} (${Object.keys(patch).join(',')})`,
  });

  res.status(200).json({ profile: updated });
}
