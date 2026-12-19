import type { VercelResponse } from '@vercel/node';

interface DbErrorLike {
  message?: string;
  code?: string;
  details?: string | null;
  hint?: string | null;
}

/**
 * Sends a JSON error that includes the real Supabase/PostgREST message so
 * failures like missing columns or RLS violations are visible to the admin UI.
 */
export function sendDbError(
  res: VercelResponse,
  code: string,
  fallback: string,
  error: DbErrorLike | null | undefined,
  statusWhenNoDbError = 500
): void {
  const isRealDbError = Boolean(error && error.code !== 'PGRST116');
  const status = isRealDbError ? 500 : statusWhenNoDbError;
  const parts = [error?.message || fallback];
  if (error?.details) parts.push(`Details: ${error.details}`);
  if (error?.hint) parts.push(`Hint: ${error.hint}`);
  const message = parts.join(' | ');
  console.error(`[api] ${code}: ${message}${error?.code ? ` (pg ${error.code})` : ''}`);
  res.status(status).json({
    code,
    error: message,
    dbCode: error?.code || null,
  });
}
