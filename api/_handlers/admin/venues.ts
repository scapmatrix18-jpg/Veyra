import type { VercelRequest, VercelResponse } from '@vercel/node';
import { applyStrictCors } from '../../_lib/cors.js';
import { requireAdmin } from '../../_lib/auth.js';
import { getSupabaseAdmin } from '../../_lib/supabaseAdmin.js';
import { sendDbError } from '../../_lib/http.js';
import { writeAuditLog } from '../../_lib/audit.js';
import { validateVenueInput } from '../../_lib/venue.js';
import { parseJsonBody } from '../../_lib/validation.js';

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
  if (!venue) {
    res.status(400).json({ code: 'INVALID_VENUE', error: 'Venue object is required.' });
    return;
  }
  const validated = validateVenueInput(venue);
  if (!validated.ok) {
    res.status(validated.status).json({ code: validated.code, error: validated.error });
    return;
  }

  const { data: saved, error } = await supabase
    .from('approved_venues')
    .upsert(validated.venue, { onConflict: 'id' })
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
    entity: `${validated.venue.id} (${validated.venue.name})`,
  });
  res.status(200).json({ venue: saved });
}
