import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { applyStrictCors } from '../../_lib/cors.js';
import { verifyBearerUser } from '../../_lib/auth.js';
import { enforceRateLimit } from '../../_lib/rateLimit.js';
import { getSupabaseAdmin } from '../../_lib/supabaseAdmin.js';
import { writeAuditLog } from '../../_lib/audit.js';
import { hasUnsafeChatContent, isNonEmptyString, parseJsonBody } from '../../_lib/validation.js';

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (applyStrictCors(req, res, ['GET', 'POST', 'OPTIONS'])) return;
  const actor = await verifyBearerUser(req, res);
  if (!actor) return;

  const supabase = getSupabaseAdmin();
  const bookingId =
    req.method === 'GET'
      ? typeof req.query.bookingId === 'string'
        ? req.query.bookingId
        : ''
      : parseJsonBody<{ bookingId: string; body: string }>(req.body).bookingId || '';

  if (!isNonEmptyString(bookingId, 3, 80)) {
    res.status(400).json({ code: 'INVALID_BOOKING_ID', error: 'bookingId is required.' });
    return;
  }

  const { data: bk } = await supabase
    .from('bookings')
    .select('id, customer_user_id, companion_id, status')
    .eq('id', bookingId)
    .maybeSingle();

  if (!bk) {
    res.status(404).json({ code: 'BOOKING_NOT_FOUND', error: 'Booking not found.' });
    return;
  }

  const { data: comp } = await supabase
    .from('companion_profiles')
    .select('auth_user_id')
    .eq('id', bk.companion_id)
    .maybeSingle();

  const isCustomerParty = bk.customer_user_id === actor.id;
  const isPartnerParty = comp?.auth_user_id === actor.id && actor.role === 'PARTNER';

  if (!isCustomerParty && !isPartnerParty) {
    res.status(403).json({ code: 'FORBIDDEN', error: 'Chat restricted to verified booking parties.' });
    return;
  }

  if (isCustomerParty) {
    const { data: cp } = await supabase
      .from('customer_profiles')
      .select('status')
      .eq('auth_user_id', actor.id)
      .maybeSingle();
    if (cp?.status === 'SUSPENDED') {
      res.status(403).json({ code: 'ACCOUNT_SUSPENDED', error: 'Suspended accounts cannot access chat.' });
      return;
    }
  }

  if (req.method === 'GET') {
    const { data: msgs } = await supabase
      .from('chat_messages')
      .select('id, booking_id, sender_role, body, blocked_by_filter, created_at')
      .eq('booking_id', bk.id)
      .order('created_at', { ascending: true });
    res.status(200).json({ messages: msgs || [] });
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ code: 'METHOD_NOT_ALLOWED', error: 'Use GET or POST.' });
    return;
  }

  if (!(await enforceRateLimit(req, res, { keyPrefix: 'chat_send', subject: actor.id, limit: 30, windowSeconds: 60 }))) {
    return;
  }

  const parsed = parseJsonBody<{ bookingId: string; body: string }>(req.body);
  if (!isNonEmptyString(parsed.body, 1, 800)) {
    res.status(400).json({ code: 'EMPTY_MESSAGE', error: 'Message body is required.' });
    return;
  }

  const senderRole = isPartnerParty ? 'PARTNER' : 'CUSTOMER';
  const blocked = hasUnsafeChatContent(parsed.body);
  const msgId = `MSG-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;

  if (blocked) {
    await supabase.from('chat_messages').insert({
      id: msgId,
      booking_id: bk.id,
      sender_role: 'SYSTEM',
      sender_user_id: actor.id,
      body: 'Message blocked by VERYA Safety Guard: off-platform contact details or private venues are prohibited.',
      blocked_by_filter: true,
    });
    const incId = `INC-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString('hex')}`;
    await supabase.from('safety_incidents').insert({
      id: incId,
      booking_id: bk.id,
      reporter: `Moderated Chat (${senderRole})`,
      severity: 'HIGH',
      category: 'OFF_PLATFORM_OR_PRIVATE_VENUE',
      description: `Automated safety filter blocked prohibited contact or private-venue message on ${bk.id}.`,
      status: 'OPEN',
    });
    await writeAuditLog({ actor: actor.id, role: senderRole, action: 'CHAT_SAFETY_BLOCK', entity: `${bk.id} (${incId})` });
    res.status(422).json({ code: 'CHAT_SAFETY_BLOCKED', error: 'Off-platform contact or private-venue content is prohibited.' });
    return;
  }

  const { data: inserted, error } = await supabase
    .from('chat_messages')
    .insert({
      id: msgId,
      booking_id: bk.id,
      sender_role: senderRole,
      sender_user_id: actor.id,
      body: parsed.body.trim(),
      blocked_by_filter: false,
    })
    .select('id, booking_id, sender_role, body, blocked_by_filter, created_at')
    .single();

  if (error || !inserted) {
    res.status(500).json({ code: 'CHAT_SAVE_FAILED', error: 'Unable to send message.' });
    return;
  }

  res.status(201).json({ message: inserted });
}
