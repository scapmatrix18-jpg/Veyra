import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { applyStrictCors } from '../../_lib/cors.js';
import { assertPlatformOperational, requireCustomer } from '../../_lib/auth.js';
import { enforceRateLimit } from '../../_lib/rateLimit.js';
import { getSupabaseAdmin } from '../../_lib/supabaseAdmin.js';
import { computeServerBookingLedger, getISTWeekday } from '../../_lib/pricing.js';
import { writeAuditLog } from '../../_lib/audit.js';
import {
  DATE_REGEX,
  TIME_24H_REGEX,
  isNonEmptyString,
  parseJsonBody,
  timeToMinutes,
} from '../../_lib/validation.js';

interface CreateBookingBody {
  companionId: string;
  venueId: string;
  activity: string;
  bookingDate: string;
  startTime: string;
  durationHours: number;
  consentAccepted: boolean;
  idempotencyKey?: string;
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (applyStrictCors(req, res, ['GET', 'POST', 'OPTIONS'])) return;
  const actor = await requireCustomer(req, res);
  if (!actor) return;

  const supabase = getSupabaseAdmin();

  if (req.method === 'GET') {
    if (!(await enforceRateLimit(req, res, { keyPrefix: 'cust_bk_get', subject: actor.id, limit: 30, windowSeconds: 60 }))) {
      return;
    }
    const { data: rows, error } = await supabase
      .from('bookings')
      .select('*')
      .eq('customer_user_id', actor.id)
      .order('created_at', { ascending: false });

    if (error) {
      res.status(500).json({ code: 'DB_ERROR', error: 'Failed to load bookings.' });
      return;
    }
    res.status(200).json({ bookings: rows || [] });
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ code: 'METHOD_NOT_ALLOWED', error: 'Use GET or POST.' });
    return;
  }

  if (!(await enforceRateLimit(req, res, { keyPrefix: 'cust_bk_post', subject: actor.id, limit: 10, windowSeconds: 600 }))) {
    return;
  }

  const settings = await assertPlatformOperational(res);
  if (!settings) return;

  if (!actor.ageVerified) {
    res.status(403).json({ code: 'AGE_VERIFICATION_REQUIRED', error: '18+ verification is required.' });
    return;
  }

  const body = parseJsonBody<CreateBookingBody>(req.body);
  if (
    !isNonEmptyString(body.companionId, 2, 80) ||
    !isNonEmptyString(body.venueId, 2, 80) ||
    !isNonEmptyString(body.activity, 2, 120) ||
    typeof body.bookingDate !== 'string' ||
    !DATE_REGEX.test(body.bookingDate) ||
    typeof body.startTime !== 'string' ||
    !TIME_24H_REGEX.test(body.startTime) ||
    typeof body.durationHours !== 'number' ||
    !Number.isInteger(body.durationHours) ||
    body.durationHours < 1 ||
    body.durationHours > 6 ||
    body.consentAccepted !== true
  ) {
    res.status(400).json({ code: 'INVALID_BOOKING_PAYLOAD', error: 'Invalid booking fields or missing conduct consent.' });
    return;
  }

  if (settings.activeCategories.length > 0 && !settings.activeCategories.includes(body.activity)) {
    res.status(400).json({ code: 'CATEGORY_DISABLED', error: 'Selected activity category is not active.' });
    return;
  }

  const [{ data: comp }, { data: venue }, { data: custProfile }, { data: blockRow }] = await Promise.all([
    supabase
      .from('companion_profiles')
      .select('id, name, tier, locality, hourly_rate_paise, activities, status, is_bookable, auth_user_id')
      .eq('id', body.companionId)
      .maybeSingle(),
    supabase
      .from('approved_venues')
      .select('id, name, locality, active')
      .eq('id', body.venueId)
      .maybeSingle(),
    supabase
      .from('customer_profiles')
      .select('full_name, email, phone')
      .eq('auth_user_id', actor.id)
      .maybeSingle(),
    supabase
      .from('user_blocks')
      .select('id')
      .eq('blocker_user_id', actor.id)
      .eq('blocked_companion_id', body.companionId)
      .eq('is_active', true)
      .maybeSingle(),
  ]);

  if (!comp || comp.status !== 'APPROVED' || comp.is_bookable !== true) {
    res.status(403).json({ code: 'COMPANION_UNAVAILABLE', error: 'Companion is not approved or bookable.' });
    return;
  }

  if (comp.auth_user_id && comp.auth_user_id === actor.id) {
    res.status(403).json({ code: 'SELF_BOOKING_FORBIDDEN', error: 'Self-booking is not permitted.' });
    return;
  }

  if (blockRow) {
    res.status(403).json({ code: 'COMPANION_BLOCKED', error: 'Cannot book a blocked companion.' });
    return;
  }

  if (!venue || venue.active !== true) {
    res.status(400).json({ code: 'VENUE_INACTIVE', error: 'Selected public commercial venue is inactive.' });
    return;
  }

  if (settings.activeCities.length > 0 && !settings.activeCities.includes(String(venue.locality))) {
    res.status(400).json({ code: 'CITY_DISABLED', error: 'Bookings are disabled in the selected city.' });
    return;
  }

  const compActivities = Array.isArray(comp.activities) ? (comp.activities as string[]) : [];
  if (!compActivities.includes(body.activity)) {
    res.status(400).json({ code: 'ACTIVITY_NOT_OFFERED', error: 'Companion does not offer this activity.' });
    return;
  }

  const [{ data: blockedDate }, { data: weeklySlots }, { data: existingBookings }] = await Promise.all([
    supabase
      .from('companion_blocked_dates')
      .select('id')
      .eq('companion_id', comp.id)
      .eq('blocked_date', body.bookingDate)
      .maybeSingle(),
    supabase
      .from('companion_availability')
      .select('day_of_week, start_time, end_time')
      .eq('companion_id', comp.id)
      .eq('is_active', true),
    supabase
      .from('bookings')
      .select('id, start_time, duration_hours, status')
      .eq('companion_id', comp.id)
      .eq('booking_date', body.bookingDate),
  ]);

  if (blockedDate) {
    res.status(409).json({ code: 'DATE_BLOCKED', error: 'Companion is unavailable on the selected date.' });
    return;
  }

  const startMin = timeToMinutes(body.startTime);
  const endMin = startMin + body.durationHours * 60;
  const dow = getISTWeekday(body.bookingDate);
  if (dow < 0) {
    res.status(400).json({ code: 'INVALID_BOOKING_DATE', error: 'bookingDate must be YYYY-MM-DD.' });
    return;
  }
  // Reject past dates/times in IST (+05:30).
  const meetupMs = Date.parse(`${body.bookingDate}T${body.startTime}:00+05:30`);
  if (!Number.isFinite(meetupMs) || meetupMs <= Date.now()) {
    res.status(400).json({ code: 'PAST_DATETIME', error: 'Booking date/time must be in the future (IST).' });
    return;
  }

  if (!weeklySlots || weeklySlots.length === 0) {
    res.status(409).json({ code: 'OUTSIDE_AVAILABILITY', error: 'Companion has no active availability windows.' });
    return;
  }

  const fits = weeklySlots.some((slot) => {
      const s = timeToMinutes(String(slot.start_time).slice(0, 5));
      const e = timeToMinutes(String(slot.end_time).slice(0, 5));
      return Number(slot.day_of_week) === dow && startMin >= s && endMin <= e;
    });
    if (!fits) {
      res.status(409).json({ code: 'OUTSIDE_AVAILABILITY', error: 'Requested slot is outside companion availability.' });
      return;
    }

  const hasConflict = (existingBookings || []).some((bk) => {
    if (['CANCELLED', 'DECLINED', 'REFUNDED'].includes(String(bk.status))) return false;
    const exStart = timeToMinutes(String(bk.start_time));
    const exEnd = exStart + Number(bk.duration_hours) * 60;
    return startMin < exEnd && endMin > exStart;
  });

  if (hasConflict) {
    res.status(409).json({ code: 'SLOT_CONFLICT', error: 'Selected time overlaps with an existing booking.' });
    return;
  }

  const ledger = computeServerBookingLedger(
    Number(comp.hourly_rate_paise),
    body.durationHours,
    settings.globalConfig
  );

  const bookingId = `BK-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  const idempotencyKey = isNonEmptyString(body.idempotencyKey, 6, 120)
    ? body.idempotencyKey.trim()
    : `IDEMP-${actor.id.slice(0, 8)}-${Date.now()}`;

  // Idempotent retry: return the existing booking instead of duplicating.
  if (body.idempotencyKey) {
    const { data: existing } = await supabase
      .from('bookings')
      .select('id, status, razorpay_order_id, razorpay_payment_id')
      .eq('idempotency_key', idempotencyKey)
      .maybeSingle();
    if (existing) {
      res.status(200).json({ booking: existing });
      return;
    }
  }

  const { data: inserted, error: insErr } = await supabase
    .from('bookings')
    .insert({
      id: bookingId,
      customer_user_id: actor.id,
      customer_name: custProfile?.full_name || actor.email.split('@')[0],
      customer_email: custProfile?.email || actor.email,
      customer_phone: custProfile?.phone || '',
      companion_id: comp.id,
      companion_name: comp.name,
      companion_tier: comp.tier,
      activity: body.activity,
      venue_id: venue.id,
      venue_name: venue.name,
      locality: venue.locality,
      booking_date: body.bookingDate,
      start_time: body.startTime,
      duration_hours: body.durationHours,
      hourly_rate_paise: Number(comp.hourly_rate_paise),
      ...ledger,
      status: 'REQUESTED',
      idempotency_key: idempotencyKey,
      refund_paise: 0,
      reviewed: false,
    })
    .select('*')
    .single();

  if (insErr || !inserted) {
    res.status(409).json({ code: 'BOOKING_INSERT_FAILED', error: 'Could not create booking (duplicate key or conflict).' });
    return;
  }

  await supabase.from('booking_events').insert({
    id: `EVT-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    booking_id: bookingId,
    event_type: 'REQUESTED',
    actor_label: actor.id,
    note: 'Server-priced public-venue booking requested.',
  });

  await writeAuditLog({
    actor: actor.email || actor.id,
    role: 'CUSTOMER',
    action: 'CREATE_BOOKING',
    entity: `${bookingId} (${ledger.total_paise} paise)`,
  });

  res.status(201).json({ booking: inserted });
}
