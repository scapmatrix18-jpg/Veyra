import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { applyStrictCors } from '../../_lib/cors.js';
import { loadRuntimeSettings, verifyBearerUser } from '../../_lib/auth.js';
import { enforceRateLimit } from '../../_lib/rateLimit.js';
import { getSupabaseAdmin } from '../../_lib/supabaseAdmin.js';
import { writeAuditLog } from '../../_lib/audit.js';
import { isNonEmptyString, parseJsonBody } from '../../_lib/validation.js';

interface ApplyBody {
  name: string;
  ageGroup: string;
  gender: string;
  locality: string;
  tier: 'Essential' | 'Comfort' | 'Signature';
  hourlyRateINR: number;
  languages?: string[];
  activities?: string[];
  bio: string;
  boundaries: string;
}

const DEFAULT_TIER_BOUNDS: Record<string, { minHourlyINR: number; maxHourlyINR: number }> = {
  Essential: { minHourlyINR: 499, maxHourlyINR: 899 },
  Comfort: { minHourlyINR: 900, maxHourlyINR: 1499 },
  Signature: { minHourlyINR: 1500, maxHourlyINR: 2999 },
};

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (applyStrictCors(req, res, ['POST', 'OPTIONS'])) return;
  if (req.method !== 'POST') {
    res.status(405).json({ code: 'METHOD_NOT_ALLOWED', error: 'Use POST.' });
    return;
  }
  const actor = await verifyBearerUser(req, res);
  if (!actor) return;
  if (!(await enforceRateLimit(req, res, { keyPrefix: 'partner_apply', subject: actor.id, limit: 3, windowSeconds: 3600 }))) {
    return;
  }

  const body = parseJsonBody<ApplyBody>(req.body);
  if (
    !isNonEmptyString(body.name, 2, 100) ||
    !isNonEmptyString(body.locality, 2, 80) ||
    !body.tier ||
    !['Essential', 'Comfort', 'Signature'].includes(body.tier) ||
    typeof body.hourlyRateINR !== 'number' ||
    !Number.isFinite(body.hourlyRateINR) ||
    !isNonEmptyString(body.bio, 10, 1200)
  ) {
    res.status(400).json({ code: 'INVALID_APPLICATION', error: 'Complete partner onboarding fields are required.' });
    return;
  }

  const settings = await loadRuntimeSettings();
  const rule = settings.pricingGuardrails[body.tier] || DEFAULT_TIER_BOUNDS[body.tier];
  if (body.hourlyRateINR < rule.minHourlyINR || body.hourlyRateINR > rule.maxHourlyINR) {
    res.status(400).json({
      code: 'RATE_OUTSIDE_GUARDRAIL',
      error: `${body.tier} tier requires hourly rate between INR ${rule.minHourlyINR} and INR ${rule.maxHourlyINR}.`,
    });
    return;
  }

  const supabase = getSupabaseAdmin();
  const { data: existing } = await supabase
    .from('companion_profiles')
    .select(
      'id, auth_user_id, slug, name, age_group, gender, locality, secondary_areas, tier, hourly_rate_paise, languages, activities, bio, boundaries, id_verified, interview_passed, is_bookable, status, avatar_initials, avatar_bg'
    )
    .eq('auth_user_id', actor.id)
    .maybeSingle();

  if (existing) {
    res.status(200).json({ application: existing });
    return;
  }

  const compId = `comp-${crypto.randomBytes(4).toString('hex')}`;
  const slug = `${body.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${compId.slice(-4)}`;
  const initials = body.name
    .trim()
    .split(/\s+/)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('')
    .slice(0, 2) || 'VP';

  const { data: created, error } = await supabase
    .from('companion_profiles')
    .insert({
      id: compId,
      auth_user_id: actor.id,
      slug,
      name: body.name.trim(),
      age_group: isNonEmptyString(body.ageGroup, 2, 20) ? body.ageGroup.trim() : '25',
      gender: isNonEmptyString(body.gender, 2, 30) ? body.gender.trim() : 'Other',
      locality: body.locality.trim(),
      secondary_areas: [],
      tier: body.tier,
      hourly_rate_paise: Math.round(body.hourlyRateINR * 100),
      languages: Array.isArray(body.languages) && body.languages.length > 0 ? body.languages : ['English', 'Hindi'],
      activities: Array.isArray(body.activities) && body.activities.length > 0 ? body.activities : ['Coffee & conversation'],
      bio: body.bio.trim(),
      boundaries: isNonEmptyString(body.boundaries, 5, 600)
        ? body.boundaries.trim()
        : 'Strictly public commercial venues only.',
      kyc_ref: `KYC-PENDING-${compId.toUpperCase()}`,
      id_verified: false,
      interview_passed: false,
      is_bookable: false,
      status: 'PENDING',
      avatar_initials: initials,
      avatar_bg: '#14101B',
    })
    .select('id, slug, name, locality, tier, hourly_rate_paise, status, is_bookable')
    .single();

  if (error || !created) {
    res.status(500).json({ code: 'APPLY_FAILED', error: 'Unable to save partner application.' });
    return;
  }

  await writeAuditLog({
    actor: actor.email || actor.id,
    role: 'APPLICANT',
    action: 'SUBMIT_PARTNER_APPLICATION',
    entity: `${compId} (status=PENDING, role unchanged until Admin approval)`,
  });

  res.status(201).json({ application: created });
}
