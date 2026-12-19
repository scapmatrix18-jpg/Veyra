import type { VercelRequest, VercelResponse } from '@vercel/node';
import { applyStrictCors } from '../_lib/cors.js';
import { getSupabaseAdmin, resolveSupabaseAdminEnv } from '../_lib/supabaseAdmin.js';

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (applyStrictCors(req, res, ['GET', 'OPTIONS'])) return;
  if (req.method !== 'GET') {
    res.status(405).json({ code: 'METHOD_NOT_ALLOWED', error: 'Use GET.' });
    return;
  }

  const { url, serviceKey, urlSource, keySource } = resolveSupabaseAdminEnv();
  const hasSupabaseUrl = Boolean(url);
  const hasServiceRoleKey = Boolean(serviceKey);

  let dbPingOk = false;
  let dbError: string | null = null;

  if (hasSupabaseUrl && hasServiceRoleKey) {
    try {
      const { error } = await getSupabaseAdmin().from('system_settings').select('key').limit(1);
      if (error) {
        dbError = [error.code, error.message, error.hint].filter(Boolean).join(' | ');
      } else {
        dbPingOk = true;
      }
    } catch (err) {
      dbError = err instanceof Error ? err.message : String(err);
    }
  } else {
    dbError = 'Supabase admin env vars missing; DB ping skipped.';
  }

  const ok = hasSupabaseUrl && hasServiceRoleKey && dbPingOk;
  res.status(ok ? 200 : 503).json({
    ok,
    hasSupabaseUrl,
    hasServiceRoleKey,
    supabaseUrlSource: urlSource,
    serviceKeySource: keySource,
    dbPingOk,
    dbError,
    vercelEnv: process.env.VERCEL_ENV || null,
  });
}
