import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { applyStrictCors } from '../../_lib/cors.js';
import { requirePartner } from '../../_lib/auth.js';
import { enforceRateLimit } from '../../_lib/rateLimit.js';
import { getSupabaseAdmin } from '../../_lib/supabaseAdmin.js';
import { DATE_REGEX, TIME_24H_REGEX, isNonEmptyString, parseJsonBody, timeToMinutes } from '../../_lib/validation.js';

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (applyStrictCors(req, res, ['GET', 'POST', 'DELETE', 'OPTIONS'])) return;
  const ctx = await requirePartner(req, res);
  if (!ctx) return;
  if (!(await enforceRateLimit(req, res, { keyPrefix: 'partner_avail', subject: ctx.actor.id, limit: 30, windowSeconds: 60 }))) {
    return;
  }

  const supabase = getSupabaseAdmin();

  if (req.method === 'GET') {
    const [{ data: slots }, { data: blocked }] = await Promise.all([
      supabase
        .from('companion_availability')
        .select('id, day_of_week, start_time, end_time, is_active')
        .eq('companion_id', ctx.companionId)
        .order('day_of_week', { ascending: true }),
      supabase
        .from('companion_blocked_dates')
        .select('id, blocked_date, reason')
        .eq('companion_id', ctx.companionId)
        .order('blocked_date', { ascending: true }),
    ]);
    res.status(200).json({ slots: slots || [], blockedDates: blocked || [] });
    return;
  }

  if (req.method === 'POST') {
    const body = parseJsonBody<{
      kind: 'slot' | 'blocked_date';
      dayOfWeek?: number;
      startTime?: string;
      endTime?: string;
      blockedDate?: string;
      reason?: string;
    }>(req.body);

    if (body.kind === 'blocked_date') {
      if (typeof body.blockedDate !== 'string' || !DATE_REGEX.test(body.blockedDate)) {
        res.status(400).json({ code: 'INVALID_DATE', error: 'blockedDate must be YYYY-MM-DD.' });
        return;
      }
      const { data, error } = await supabase
        .from('companion_blocked_dates')
        .insert({
          id: `BLKDATE-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          companion_id: ctx.companionId,
          blocked_date: body.blockedDate,
          reason: isNonEmptyString(body.reason, 1, 200) ? body.reason.trim() : null,
        })
        .select('*')
        .single();
      if (error) {
        res.status(409).json({ code: 'DUPLICATE_BLOCKED_DATE', error: 'Date is already blocked.' });
        return;
      }
      res.status(201).json({ blockedDate: data });
      return;
    }

    if (
      typeof body.dayOfWeek !== 'number' ||
      !Number.isInteger(body.dayOfWeek) ||
      body.dayOfWeek < 0 ||
      body.dayOfWeek > 6 ||
      typeof body.startTime !== 'string' ||
      typeof body.endTime !== 'string' ||
      !TIME_24H_REGEX.test(body.startTime) ||
      !TIME_24H_REGEX.test(body.endTime) ||
      timeToMinutes(body.endTime) <= timeToMinutes(body.startTime)
    ) {
      res.status(400).json({ code: 'INVALID_SLOT', error: 'Valid dayOfWeek (0–6) and 24h startTime < endTime required.' });
      return;
    }

    const { data, error } = await supabase
      .from('companion_availability')
      .insert({
        id: `AV-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        companion_id: ctx.companionId,
        day_of_week: body.dayOfWeek,
        start_time: body.startTime,
        end_time: body.endTime,
        is_active: true,
      })
      .select('*')
      .single();

    if (error) {
      res.status(409).json({ code: 'OVERLAP_EXCLUSION', error: 'Slot overlaps an existing active availability window.' });
      return;
    }
    res.status(201).json({ slot: data });
    return;
  }

  if (req.method === 'DELETE') {
    const id = typeof req.query.id === 'string' ? req.query.id : '';
    const kind = req.query.kind === 'blocked_date' ? 'companion_blocked_dates' : 'companion_availability';
    if (!isNonEmptyString(id, 2, 80)) {
      res.status(400).json({ code: 'INVALID_ID', error: 'id query parameter is required.' });
      return;
    }
    const { error: delErr } = await supabase
      .from(kind)
      .delete()
      .eq('id', id)
      .eq('companion_id', ctx.companionId);
    if (delErr) {
      res.status(500).json({ code: 'DELETE_FAILED', error: 'Could not delete the availability record.' });
      return;
    }
    res.status(200).json({ deleted: id });
    return;
  }

  res.status(405).json({ code: 'METHOD_NOT_ALLOWED', error: 'Use GET, POST, or DELETE.' });
}
