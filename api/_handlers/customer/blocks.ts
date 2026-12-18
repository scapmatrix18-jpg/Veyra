import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { applyStrictCors } from '../../_lib/cors.js';
import { requireCustomer } from '../../_lib/auth.js';
import { enforceRateLimit } from '../../_lib/rateLimit.js';
import { getSupabaseAdmin } from '../../_lib/supabaseAdmin.js';
import { writeAuditLog } from '../../_lib/audit.js';
import { isNonEmptyString, parseJsonBody } from '../../_lib/validation.js';

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (applyStrictCors(req, res, ['GET', 'POST', 'OPTIONS'])) return;
  const actor = await requireCustomer(req, res);
  if (!actor) return;

  const supabase = getSupabaseAdmin();

  if (req.method === 'GET') {
    const { data } = await supabase
      .from('user_blocks')
      .select('id, blocked_companion_id, reason, is_active, created_at')
      .eq('blocker_user_id', actor.id)
      .eq('is_active', true);
    res.status(200).json({ blocks: data || [] });
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ code: 'METHOD_NOT_ALLOWED', error: 'Use GET or POST.' });
    return;
  }
  if (!(await enforceRateLimit(req, res, { keyPrefix: 'cust_block', subject: actor.id, limit: 15, windowSeconds: 600 }))) {
    return;
  }

  const body = parseJsonBody<{ companionId: string; reason?: string; active?: boolean }>(req.body);
  if (!isNonEmptyString(body.companionId, 2, 80)) {
    res.status(400).json({ code: 'INVALID_COMPANION_ID', error: 'companionId is required.' });
    return;
  }

  const isActive = body.active !== false;
  const blockId = `BLK-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
  const { data: block, error } = await supabase
    .from('user_blocks')
    .upsert(
      {
        id: blockId,
        blocker_user_id: actor.id,
        blocked_companion_id: body.companionId,
        reason: isNonEmptyString(body.reason, 1, 500) ? body.reason.trim() : null,
        is_active: isActive,
      },
      { onConflict: 'blocker_user_id,blocked_companion_id' }
    )
    .select('*')
    .single();

  if (error || !block) {
    res.status(500).json({ code: 'BLOCK_FAILED', error: 'Could not update companion block.' });
    return;
  }

  await writeAuditLog({
    actor: actor.email || actor.id,
    role: 'CUSTOMER',
    action: isActive ? 'BLOCK_COMPANION' : 'UNBLOCK_COMPANION',
    entity: body.companionId,
  });

  res.status(200).json({ block });
}
