import type { VercelRequest, VercelResponse } from '@vercel/node';
import { applyStrictCors } from '../_lib/cors.js';
import { getSupabaseAdmin, resolveSupabaseAdminEnv } from '../_lib/supabaseAdmin.js';

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (applyStrictCors(req, res, ['GET', 'OPTIONS'])) return;
  if (req.method !== 'GET') {
    res.status(405).json({ code: 'METHOD_NOT_ALLOWED', error: 'Use GET.' });
    return;
  }

  const { url, serviceKey } = resolveSupabaseAdminEnv();
  const hasSupabaseUrl = Boolean(url);
  const hasServiceRoleKey = Boolean(serviceKey);

  let dbPingOk = false;
  let dbError: string | null = null;

  if (hasSupabaseUrl && hasServiceRoleKey) {
    try {
      const { error } = await getSupabaseAdmin().from('system_settings').select('key').limit(1);
      if (error) {
        // Log server-side only; never return raw DB details/hints to clients.
        dbError = `[pg ${error.code}] ${error.message}`;
        console.error('[health] DB ping failed:', dbError);
      } else {
        dbPingOk = true;
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error('[health] DB ping error:', message);
      dbError = 'database unreachable';
    }
  } else {
    console.error('[health] Supabase admin env vars missing; DB ping skipped.');
  }

  const ok = hasSupabaseUrl && hasServiceRoleKey && dbPingOk;
  res.status(ok ? 200 : 503).json({
    ok,
    hasSupabaseUrl,
    hasServiceRoleKey,
    dbPingOk,
  });
}
