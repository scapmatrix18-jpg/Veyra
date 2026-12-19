import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export class ServerConfigError extends Error {
  readonly code = 'SERVER_CONFIG_ERROR';
  readonly status = 500;
  constructor(message: string) {
    super(message);
    this.name = 'ServerConfigError';
  }
}

let cachedAdmin: SupabaseClient | null = null;

export function resolveSupabaseAdminEnv(): {
  url: string | undefined;
  serviceKey: string | undefined;
  urlSource: string | null;
  keySource: string | null;
} {
  const fromSupabaseUrl = process.env.SUPABASE_URL?.trim();
  const fromViteUrl = process.env.VITE_SUPABASE_URL?.trim();
  const fromServiceRole = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const fromSecret = process.env.SUPABASE_SECRET_KEY?.trim();

  return {
    url: fromSupabaseUrl || fromViteUrl || undefined,
    serviceKey: fromServiceRole || fromSecret || undefined,
    urlSource: fromSupabaseUrl ? 'SUPABASE_URL' : fromViteUrl ? 'VITE_SUPABASE_URL' : null,
    keySource: fromServiceRole
      ? 'SUPABASE_SERVICE_ROLE_KEY'
      : fromSecret
        ? 'SUPABASE_SECRET_KEY'
        : null,
  };
}

export function getSupabaseAdmin(): SupabaseClient {
  if (cachedAdmin) return cachedAdmin;

  const { url, serviceKey } = resolveSupabaseAdminEnv();
  const missing: string[] = [];
  if (!url) missing.push('SUPABASE_URL (or VITE_SUPABASE_URL)');
  if (!serviceKey) missing.push('SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_SECRET_KEY)');

  if (missing.length > 0) {
    const message = `Supabase admin client cannot start. Missing environment variable(s): ${missing.join(
      ', '
    )}. Add them in Vercel Project Settings > Environment Variables for this environment and redeploy.`;
    console.error(`[supabaseAdmin] ${message}`);
    throw new ServerConfigError(message);
  }

  cachedAdmin = createClient(url as string, serviceKey as string, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });

  return cachedAdmin;
}
