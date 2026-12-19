import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { applyStrictCors } from '../../_lib/cors.js';
import { requireAdmin } from '../../_lib/auth.js';
import { enforceRateLimit } from '../../_lib/rateLimit.js';
import { getSupabaseAdmin } from '../../_lib/supabaseAdmin.js';
import { sendDbError } from '../../_lib/http.js';
import { writeAuditLog } from '../../_lib/audit.js';
import { isNonEmptyString, parseJsonBody } from '../../_lib/validation.js';

const ALLOWED_SETTINGS_KEYS = [
  'global_config',
  'platform_flags',
  'marketplace_cities',
  'marketplace_categories',
  'pricing_guardrails',
  'ranking_config',
] as const;

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (applyStrictCors(req, res, ['GET', 'PATCH', 'OPTIONS'])) return;
  const admin = await requireAdmin(req, res, ['SUPER_ADMIN']);
  if (!admin) return;
  if (!(await enforceRateLimit(req, res, { keyPrefix: 'admin_cfg', subject: admin.id, limit: 30, windowSeconds: 60 }))) {
    return;
  }

  const supabase = getSupabaseAdmin();

  if (req.method === 'GET') {
    const [{ data: settings, error: settingsErr }, { data: venues, error: venuesErr }] = await Promise.all([
      supabase.from('system_settings').select('key, value, updated_at').order('key'),
      supabase.from('approved_venues').select('*').order('name'),
    ]);
    if (settingsErr || venuesErr) {
      sendDbError(
        res,
        settingsErr ? 'SETTINGS_LOAD_FAILED' : 'VENUES_LOAD_FAILED',
        'Unable to load admin configuration.',
        settingsErr || venuesErr
      );
      return;
    }
    res.status(200).json({ settings: settings || [], venues: venues || [] });
    return;
  }

  if (req.method !== 'PATCH') {
    res.status(405).json({ code: 'METHOD_NOT_ALLOWED', error: 'Use GET or PATCH.' });
    return;
  }

  const body = parseJsonBody<{
    action: 'UPDATE_SETTING' | 'UPSERT_VENUE' | 'TOGGLE_VENUE';
    key?: string;
    value?: Record<string, unknown>;
    venue?: { id?: string; name: string; locality: string; address: string; category?: string; active?: boolean; lat?: number | null; lng?: number | null; geofence_radius_m?: number };
    venueId?: string;
    active?: boolean;
  }>(req.body);

  if (body.action === 'UPDATE_SETTING') {
    if (
      !body.key ||
      !ALLOWED_SETTINGS_KEYS.includes(body.key as (typeof ALLOWED_SETTINGS_KEYS)[number]) ||
      !body.value ||
      typeof body.value !== 'object'
    ) {
      res.status(400).json({ code: 'INVALID_SETTING', error: 'Allowed system_settings key and JSON object value required.' });
      return;
    }

    const { data: updated, error } = await supabase
      .from('system_settings')
      .upsert({ key: body.key, value: body.value, updated_at: new Date().toISOString() }, { onConflict: 'key' })
      .select('*')
      .single();

    if (error || !updated) {
      sendDbError(res, 'SETTING_UPDATE_FAILED', 'Could not update setting.', error, 500);
      return;
    }

    await writeAuditLog({
      actor: admin.email || admin.id,
      role: 'SUPER_ADMIN',
      action: 'UPDATE_SYSTEM_SETTING',
      entity: body.key,
    });
    res.status(200).json({ setting: updated });
    return;
  }

  if (body.action === 'UPSERT_VENUE' && body.venue) {
    if (
      !isNonEmptyString(body.venue.name, 2, 120) ||
      !isNonEmptyString(body.venue.locality, 2, 80) ||
      !isNonEmptyString(body.venue.address, 4, 240)
    ) {
      res.status(400).json({ code: 'INVALID_VENUE', error: 'Venue name, locality, and public street address are required.' });
      return;
    }
    const venueId = isNonEmptyString(body.venue.id, 2, 60)
      ? body.venue.id.trim()
      : `ven-${crypto.randomBytes(3).toString('hex')}`;

    const { data: saved, error } = await supabase
      .from('approved_venues')
      .upsert(
        {
          id: venueId,
          name: body.venue.name.trim(),
          locality: body.venue.locality.trim(),
          address: body.venue.address.trim(),
          category: isNonEmptyString(body.venue.category, 2, 80) ? body.venue.category.trim() : 'Commercial Plaza',
          active: body.venue.active !== false,
          lat: body.venue.lat ?? null,
          lng: body.venue.lng ?? null,
          geofence_radius_m:
            body.venue.geofence_radius_m == null
              ? 300
              : Number(body.venue.geofence_radius_m),
        },
        { onConflict: 'id' }
      )
      .select('*')
      .single();

    if (error || !saved) {
      sendDbError(res, 'VENUE_SAVE_FAILED', 'Could not save public venue.', error, 500);
      return;
    }

    await writeAuditLog({
      actor: admin.email || admin.id,
      role: 'SUPER_ADMIN',
      action: 'UPSERT_APPROVED_VENUE',
      entity: `${venueId} (${body.venue.name.trim()})`,
    });
    res.status(200).json({ venue: saved });
    return;
  }

  if (body.action === 'TOGGLE_VENUE' && isNonEmptyString(body.venueId, 2, 60) && typeof body.active === 'boolean') {
    const { data: saved, error } = await supabase
      .from('approved_venues')
      .update({ active: body.active })
      .eq('id', body.venueId)
      .select('*')
      .single();

    if (error || !saved) {
      sendDbError(res, 'VENUE_NOT_FOUND', 'Venue not found.', error, 404);
      return;
    }

    await writeAuditLog({
      actor: admin.email || admin.id,
      role: 'SUPER_ADMIN',
      action: body.active ? 'ENABLE_VENUE' : 'DISABLE_VENUE',
      entity: body.venueId,
    });
    res.status(200).json({ venue: saved });
    return;
  }

  res.status(400).json({ code: 'UNKNOWN_ACTION', error: 'Specify UPDATE_SETTING, UPSERT_VENUE, or TOGGLE_VENUE.' });
}
