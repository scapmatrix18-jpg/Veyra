import crypto from 'node:crypto';
import { getSupabaseAdmin } from './supabaseAdmin.js';

export async function writeAuditLog(params: {
  actor: string;
  role: string;
  action: string;
  entity: string;
}): Promise<void> {
  try {
    const supabase = getSupabaseAdmin();
    const id = `LOG-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    await supabase.from('audit_logs').insert({
      id,
      actor: params.actor,
      role: params.role,
      action: params.action,
      entity: params.entity,
    });
  } catch {
    // Audit logging must not leak internal database details to API responses.
  }
}
