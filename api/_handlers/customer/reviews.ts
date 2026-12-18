import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { applyStrictCors } from '../../_lib/cors.js';
import { requireCustomer } from '../../_lib/auth.js';
import { enforceRateLimit } from '../../_lib/rateLimit.js';
import { getSupabaseAdmin } from '../../_lib/supabaseAdmin.js';
import { writeAuditLog } from '../../_lib/audit.js';
import { isNonEmptyString, parseJsonBody } from '../../_lib/validation.js';

interface ReviewBody {
  bookingId: string;
  rating: number;
  text: string;
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (applyStrictCors(req, res, ['POST', 'OPTIONS'])) return;
  if (req.method !== 'POST') {
    res.status(405).json({ code: 'METHOD_NOT_ALLOWED', error: 'Use POST.' });
    return;
  }
  const actor = await requireCustomer(req, res);
  if (!actor) return;
  if (!(await enforceRateLimit(req, res, { keyPrefix: 'cust_rev', subject: actor.id, limit: 5, windowSeconds: 600 }))) {
    return;
  }

  const body = parseJsonBody<ReviewBody>(req.body);
  if (
    !isNonEmptyString(body.bookingId, 3, 80) ||
    typeof body.rating !== 'number' ||
    !Number.isInteger(body.rating) ||
    body.rating < 1 ||
    body.rating > 5 ||
    !isNonEmptyString(body.text, 5, 1000)
  ) {
    res.status(400).json({ code: 'INVALID_REVIEW', error: 'Valid bookingId, rating (1–5), and review text required.' });
    return;
  }

  const supabase = getSupabaseAdmin();
  const { data: bk } = await supabase
    .from('bookings')
    .select('id, customer_user_id, customer_name, companion_id, activity, status, reviewed')
    .eq('id', body.bookingId)
    .maybeSingle();

  if (!bk) {
    res.status(404).json({ code: 'BOOKING_NOT_FOUND', error: 'Booking not found.' });
    return;
  }
  if (!bk.customer_user_id) {
    res.status(409).json({ code: 'ACCOUNT_LINK_REQUIRED', error: 'Legacy booking requires Admin UUID linking.' });
    return;
  }
  if (bk.customer_user_id !== actor.id) {
    res.status(403).json({ code: 'FORBIDDEN', error: 'Verified UUID does not own this booking.' });
    return;
  }
  if (bk.status !== 'COMPLETED' || bk.reviewed === true) {
    res.status(409).json({ code: 'REVIEW_INELIGIBLE', error: 'Only unreviewed COMPLETED bookings can be reviewed.' });
    return;
  }

  const reviewId = `REV-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
  const { data: review, error } = await supabase
    .from('reviews')
    .insert({
      id: reviewId,
      booking_id: bk.id,
      companion_id: bk.companion_id,
      author_name: bk.customer_name,
      activity: bk.activity,
      rating: body.rating,
      text: body.text.trim(),
    })
    .select('*')
    .single();

  if (error || !review) {
    res.status(409).json({ code: 'DUPLICATE_REVIEW', error: 'Review already exists for this booking.' });
    return;
  }

  await supabase.from('bookings').update({ reviewed: true }).eq('id', bk.id);
  await writeAuditLog({
    actor: actor.email || actor.id,
    role: 'CUSTOMER',
    action: 'SUBMIT_REVIEW',
    entity: `${bk.id} (${body.rating}/5)`,
  });

  res.status(201).json({ review });
}
