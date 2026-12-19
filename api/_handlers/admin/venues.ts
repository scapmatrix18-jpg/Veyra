import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { applyStrictCors } from '../../_lib/cors.js';
import { requireAdmin } from '../../_lib/auth.js';
import { getSupabaseAdmin } from '../../_lib/supabaseAdmin.js';
import { sendDbError } from '../../_lib/http.js';
import { writeAuditLog } from '../../_lib/audit.js';
import { isNonEmptyString, parseJsonBody } from '../../_lib/validation.js';

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (applyStrictCors(req, res, ['GET', 'PATCH', 'OPTIONS'])) return;
  const admin = await requireAdmin(req, res, ['SUPER_ADMIN']);
  if (!admin) return;
  const supabase = getSupabaseAdmin();

  if (req.method === 'GET') {
    const { data, error } = await supabase
      .from('approved_venues')
      .select('id, name, locality, address, category, active, lat, lng, geofence_radius_m')
      .order('name');
    if (error) {
      sendDbError(res, 'VENUES_LOAD_FAILED', 'Unable to load venues.', error);
      return;
    }
    res.status(200).json({ venues: data || [] });
    return;
  }

  if (req.method !== 'PATCH') {
    res.status(405).json({ code: 'METHOD_NOT_ALLOWED', error: 'Use GET or PATCH.' });
    return;
  }

  const body = parseJsonBody<{
    venue: {
      id?: string;
      name: string;
      locality: string;
      address: string;
      category?: string;
      active?: boolean;
      lat?: number | null;
      lng?: number | null;
      geofence_radius_m?: number;
    };
  }>(req.body);
  const venue = body.venue;
  if (
    !venue ||
    !isNonEmptyString(venue.name, 2, 120) ||
    !isNonEmptyString(venue.locality, 2, 80) ||
    !isNonEmptyString(venue.address, 4, 240)
  ) {
    res.status(400).json({ code: 'INVALID_VENUE', error: 'Venue name, locality, and public street address are required.' });
    return;
  }
  const latValid =
    venue.lat == null ||
    (typeof venue.lat === 'number' && Number.isFinite(venue.lat) && venue.lat >= -90 && venue.lat <= 90);
  const lngValid =
    venue.lng == null ||
    (typeof venue.lng === 'number' && Number.isFinite(venue.lng) && venue.lng >= -180 && venue.lng <= 180);
  if (!latValid || !lngValid) {
    res.status(400).json({ code: 'INVALID_COORDINATES', error: 'Venue coordinates are outside valid bounds.' });
    return;
  }
  const radius =
    venue.geofence_radius_m == null
      ? 300
      : Number(venue.geofence_radius_m);
  if (!Number.isFinite(radius) || radius < 0 || radius > 100000) {
    res.status(400).json({ code: 'INVALID_GEOFENCE_RADIUS', error: 'Geofence radius must be between 0 and 100000 meters.' });
    return;
  }

  const venueId = isNonEmptyString(venue.id, 2, 60)
    ? venue.id.trim()
    : `ven-${crypto.randomBytes(3).toString('hex')}`;
  const { data: saved, error } = await supabase
    .from('approved_venues')
    .upsert(
      {
        id: venueId,
        name: venue.name.trim(),
        locality: venue.locality.trim(),
        address: venue.address.trim(),
        category: isNonEmptyString(venue.category, 2, 80)
          ? venue.category.trim()
          : 'Commercial Plaza',
        active: venue.active !== false,
        lat: venue.lat ?? null,
        lng: venue.lng ?? null,
        geofence_radius_m: radius,
      },
      { onConflict: 'id' }
    )
    .select('id, name, locality, address, category, active, lat, lng, geofence_radius_m')
    .single();
  if (error || !saved) {
    sendDbError(res, 'VENUE_SAVE_FAILED', 'Could not save public venue.', error, 500);
    return;
  }
  await writeAuditLog({
    actor: admin.email || admin.id,
    role: 'SUPER_ADMIN',
    action: 'UPSERT_APPROVED_VENUE',
    entity: `${venueId} (${venue.name.trim()})`,
  });
  res.status(200).json({ venue: saved });
}
