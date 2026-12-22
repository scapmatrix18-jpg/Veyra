import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { applyStrictCors } from '../../_lib/cors.js';
import { verifyBearerUser } from '../../_lib/auth.js';
import { enforceRateLimit } from '../../_lib/rateLimit.js';
import { getSupabaseAdmin } from '../../_lib/supabaseAdmin.js';
import { writeAuditLog } from '../../_lib/audit.js';
import { isNonEmptyString, parseJsonBody } from '../../_lib/validation.js';

interface IncidentBody {
  bookingId?: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  category?: string;
  description: string;
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (applyStrictCors(req, res, ['POST', 'OPTIONS'])) return;
  if (req.method !== 'POST') {
    res.status(405).json({ code: 'METHOD_NOT_ALLOWED', error: 'Use POST.' });
    return;
  }
  const actor = await verifyBearerUser(req, res);
  if (!actor) return;
  if (!(await enforceRateLimit(req, res, { keyPrefix: 'inc_post', subject: actor.id, limit: 10, windowSeconds: 600 }))) {
    return;
  }

  const body = parseJsonBody<IncidentBody>(req.body);
  if (
    !body.severity ||
    !['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].includes(body.severity) ||
    !isNonEmptyString(body.description, 5, 1500)
  ) {
    res.status(400).json({ code: 'INVALID_INCIDENT', error: 'Valid severity and description are required.' });
    return;
  }

  const supabase = getSupabaseAdmin();
  let verifiedBookingRef: string | null = null;

  if (isNonEmptyString(body.bookingId, 3, 80) && body.bookingId !== 'GENERAL') {
    const { data: bk } = await supabase
      .from('bookings')
      .select('id, customer_user_id, companion_id')
      .eq('id', body.bookingId)
      .maybeSingle();

    if (!bk) {
      res.status(404).json({ code: 'BOOKING_NOT_FOUND', error: 'Referenced booking not found.' });
      return;
    }

    const { data: comp } = await supabase
      .from('companion_profiles')
      .select('auth_user_id')
      .eq('id', bk.companion_id)
      .maybeSingle();

    const isParty = bk.customer_user_id === actor.id || comp?.auth_user_id === actor.id || actor.role === 'ADMIN';
    if (!isParty) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'You are not a verified party to this booking.' });
      return;
    }
    verifiedBookingRef = String(bk.id);
  }

  const incId = `INC-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString('hex')}`;
  const { data: incident, error } = await supabase
    .from('safety_incidents')
    .insert({
      id: incId,
      booking_id: verifiedBookingRef,
      reporter: actor.email || actor.id,
      severity: body.severity,
      category: isNonEmptyString(body.category, 2, 80) ? body.category.trim() : 'USER_SAFETY_REPORT',
      description: body.description.trim(),
      status: 'OPEN',
    })
    .select('*')
    .single();

  if (error || !incident) {
    res.status(500).json({ code: 'INCIDENT_INSERT_FAILED', error: 'Unable to log safety incident.' });
    return;
  }

  await writeAuditLog({
    actor: actor.email || actor.id,
    role: actor.role,
    action: 'LOG_SAFETY_INCIDENT',
    entity: `${incId} (${verifiedBookingRef}, ${body.severity})`,
  });

  res.status(201).json({ incident });
}
