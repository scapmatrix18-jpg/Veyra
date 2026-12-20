import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { applyStrictCors } from '../../_lib/cors.js';
import { verifyBearerUser } from '../../_lib/auth.js';
import { getSupabaseAdmin } from '../../_lib/supabaseAdmin.js';
import { parseJsonBody } from '../../_lib/validation.js';
import {
  calculateGeofenceBreachSettlement,
  haversineDistanceMeters,
} from '../../_lib/geofence.js';

const ACTIVE_STATUSES = ['CONFIRMED', 'CHECKED_IN', 'IN_PROGRESS'];
const GRACE_SECONDS = 120;

function finiteInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (applyStrictCors(req, res, ['POST', 'OPTIONS'])) return;
  if (req.method !== 'POST') {
    res.status(405).json({ code: 'METHOD_NOT_ALLOWED', error: 'Use POST.' });
    return;
  }

  const actor = await verifyBearerUser(req, res);
  if (!actor) return;
  const body = parseJsonBody<{ bookingId: string; lat: number; lng: number; accuracyMeters: number }>(req.body);
  if (
    typeof body.bookingId !== 'string' ||
    !finiteInRange(body.lat, -90, 90) ||
    !finiteInRange(body.lng, -180, 180) ||
    !finiteInRange(body.accuracyMeters, 0, 100000)
  ) {
    res.status(400).json({ code: 'INVALID_LOCATION', error: 'Valid bookingId, lat, lng, and accuracyMeters required.' });
    return;
  }

  const supabase = getSupabaseAdmin();
  const { data: booking, error: bookingError } = await supabase
    .from('bookings')
    .select('id, companion_id, customer_user_id, venue_id, status, booking_date, start_time, duration_hours, subtotal_paise, total_paise, geofence_breach_started_at, inside_geofence_seconds, partner_earned_paise, penalty_cut_paise, customer_refund_paise')
    .eq('id', body.bookingId)
    .maybeSingle();
  if (bookingError || !booking) {
    res.status(404).json({ code: 'BOOKING_NOT_FOUND', error: 'Booking not found.' });
    return;
  }
  if (!ACTIVE_STATUSES.includes(String(booking.status))) {
    res.status(409).json({ code: 'BOOKING_NOT_ACTIVE', error: 'Booking is not active.' });
    return;
  }

  const [{ data: companion }, { data: venue }] = await Promise.all([
    supabase
      .from('companion_profiles')
      .select('id, auth_user_id')
      .eq('id', booking.companion_id)
      .maybeSingle(),
    supabase
      .from('approved_venues')
      .select('lat, lng, geofence_radius_m')
      .eq('id', booking.venue_id)
      .maybeSingle(),
  ]);
  const isCustomer = booking.customer_user_id === actor.id;
  const isPartner = Boolean(companion?.auth_user_id && companion.auth_user_id === actor.id);
  if (!isCustomer && !isPartner) {
    res.status(403).json({ code: 'FORBIDDEN', error: 'You are not a participant in this booking.' });
    return;
  }

  const role = isCustomer ? 'CUSTOMER' : 'PARTNER';
  const venueLat = typeof venue?.lat === 'number' ? venue.lat : null;
  const venueLng = typeof venue?.lng === 'number' ? venue.lng : null;
  const hasVenueCoordinates = venueLat !== null && venueLng !== null;
  const distance = hasVenueCoordinates
    ? haversineDistanceMeters(body.lat, body.lng, venueLat as number, venueLng as number)
    : null;
  const radius = Math.max(0, Number(venue?.geofence_radius_m ?? 300));
  const isInside = distance !== null ? distance <= radius : null;

  const now = new Date();
  const previousPartnerPingRes = await supabase
    .from('booking_location_pings')
    .select('created_at, is_inside_geofence')
    .eq('booking_id', booking.id)
    .eq('role', 'PARTNER')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  let insideSeconds = Number(booking.inside_geofence_seconds || 0);
  if (role === 'PARTNER' && isInside === true) {
    const previous = previousPartnerPingRes.data;
    if (previous?.is_inside_geofence === true && previous.created_at) {
      const elapsed = Math.min(
        60,
        Math.max(0, (now.getTime() - Date.parse(String(previous.created_at))) / 1000)
      );
      insideSeconds += Math.floor(elapsed);
    }
  }

  const { error: pingError } = await supabase.from('booking_location_pings').insert({
    id: crypto.randomUUID(),
    booking_id: booking.id,
    user_id: actor.id,
    role,
    lat: body.lat,
    lng: body.lng,
    accuracy_m: body.accuracyMeters,
    distance_from_venue_m: distance,
    is_inside_geofence: isInside,
  });
  if (pingError) {
    res.status(500).json({ code: 'PING_SAVE_FAILED', error: 'Could not save location ping.' });
    return;
  }

  const bookingStartMs = Date.parse(`${booking.booking_date}T${booking.start_time}:00+05:30`);
  const bookingEndMs = Number.isFinite(bookingStartMs)
    ? bookingStartMs + Number(booking.duration_hours) * 60 * 60 * 1000
    : now.getTime();
  const totalBookedSeconds = Math.max(1, Number(booking.duration_hours) * 60 * 60);
  let breachStartedAt = booking.geofence_breach_started_at
    ? String(booking.geofence_breach_started_at)
    : null;
  let geofenceStatus = hasVenueCoordinates ? 'IN_GEOFENCE' : 'VENUE_LOCATION_UNAVAILABLE';

  if (role === 'PARTNER' && hasVenueCoordinates && now.getTime() < bookingEndMs) {
    if (isInside === false) {
      if (!breachStartedAt) {
        breachStartedAt = now.toISOString();
        await supabase
          .from('bookings')
          .update({ geofence_breach_started_at: breachStartedAt, inside_geofence_seconds: insideSeconds })
          .eq('id', booking.id);
        geofenceStatus = 'WARNING_OUT_OF_BOUNDS';
      } else {
        const breachElapsed = (now.getTime() - Date.parse(breachStartedAt)) / 1000;
        if (breachElapsed >= GRACE_SECONDS) {
          const settlement = calculateGeofenceBreachSettlement({
            baseSubtotalPaise: Number(booking.subtotal_paise || 0),
            totalCustomerPaidPaise: Number(booking.total_paise || 0),
            elapsedInsideSeconds: insideSeconds,
            totalBookedSeconds,
          });
          const cancelledStatus =
            settlement.customerRefundPaise > 0 ? 'REFUND_PENDING' : 'CANCELLED';
          const { error: cancelError } = await supabase
            .from('bookings')
            .update({
              status: cancelledStatus,
              cancelled_by: 'SYSTEM',
              geofence_breach_started_at: breachStartedAt,
              inside_geofence_seconds: insideSeconds,
              partner_earned_paise: settlement.partnerNetAfterPenaltyPaise,
              penalty_cut_paise: settlement.penaltyCutPaise,
              customer_refund_paise: settlement.customerRefundPaise,
              refund_paise: settlement.customerRefundPaise,
            })
            .eq('id', booking.id)
            .eq('status', booking.status);
          if (!cancelError) {
            await supabase.from('booking_events').insert({
              id: `BE-${crypto.randomBytes(8).toString('hex')}`,
              booking_id: booking.id,
              event_type: 'GEOFENCE_BREACH_AUTO_CANCELLED',
              actor_label: 'SYSTEM',
              note: `Partner remained outside venue geofence for ${GRACE_SECONDS}s.`,
            });
            await supabase.from('safety_incidents').insert({
              id: `SI-${crypto.randomBytes(8).toString('hex')}`,
              booking_id: booking.id,
              reporter: 'SYSTEM',
              severity: 'CRITICAL',
              category: 'GEOFENCE_BREACH',
              description: `Booking automatically cancelled after partner remained outside the venue geofence for ${GRACE_SECONDS}s.`,
              status: 'OPEN',
            });
            geofenceStatus = 'CANCELLED_GEOFENCE_BREACH';
          }
        } else {
          geofenceStatus = 'WARNING_OUT_OF_BOUNDS';
        }
      }
    } else if (isInside === true) {
      breachStartedAt = null;
      await supabase
        .from('bookings')
        .update({ geofence_breach_started_at: null, inside_geofence_seconds: insideSeconds })
        .eq('id', booking.id);
      geofenceStatus = 'IN_GEOFENCE';
    }
  } else if (role === 'PARTNER' && isInside === true) {
    await supabase
      .from('bookings')
      .update({ inside_geofence_seconds: insideSeconds })
      .eq('id', booking.id);
  }

  if (
    geofenceStatus === 'CANCELLED_GEOFENCE_BREACH' ||
    ['CANCELLED', 'REFUND_PENDING'].includes(String(booking.status))
  ) {
    geofenceStatus = 'CANCELLED_GEOFENCE_BREACH';
  } else if (breachStartedAt) {
    geofenceStatus = 'WARNING_OUT_OF_BOUNDS';
  }

  const [{ data: latestCustomer }, { data: latestPartner }] = await Promise.all([
    supabase
      .from('booking_location_pings')
      .select('lat, lng, accuracy_m, distance_from_venue_m, is_inside_geofence, created_at')
      .eq('booking_id', booking.id)
      .eq('role', 'CUSTOMER')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from('booking_location_pings')
      .select('lat, lng, accuracy_m, distance_from_venue_m, is_inside_geofence, created_at')
      .eq('booking_id', booking.id)
      .eq('role', 'PARTNER')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const settlement =
    geofenceStatus === 'CANCELLED_GEOFENCE_BREACH'
      ? calculateGeofenceBreachSettlement({
          baseSubtotalPaise: Number(booking.subtotal_paise || 0),
          totalCustomerPaidPaise: Number(booking.total_paise || 0),
          elapsedInsideSeconds: insideSeconds,
          totalBookedSeconds,
        })
      : null;
  const breachElapsed =
    breachStartedAt && geofenceStatus === 'WARNING_OUT_OF_BOUNDS'
      ? Math.max(0, (now.getTime() - Date.parse(breachStartedAt)) / 1000)
      : 0;

  res.status(200).json({
    geofenceStatus,
    graceRemainingSeconds:
      geofenceStatus === 'WARNING_OUT_OF_BOUNDS'
        ? Math.max(0, Math.ceil(GRACE_SECONDS - breachElapsed))
        : 0,
    distanceFromVenueM: distance,
    isInside,
    customerLocation: latestCustomer || null,
    partnerLocation: latestPartner || null,
    settlement,
  });
}
