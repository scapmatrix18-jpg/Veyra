import { getBrowserSupabase } from './supabaseClient';
import type { ApiError } from '../types/domain';

export async function getAccessToken(): Promise<string | null> {
  const client = getBrowserSupabase();
  if (!client) return null;
  const { data } = await client.auth.getSession();
  return data.session?.access_token ?? null;
}

export async function apiRequest<TResponse>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    body?: unknown;
    requireAuth?: boolean;
    overrideToken?: string | null;
  } = {}
): Promise<{ ok: true; data: TResponse } | { ok: false; status: number; error: ApiError }> {
  const token = options.overrideToken ?? (await getAccessToken());
  if (options.requireAuth && !token) {
    return {
      ok: false,
      status: 401,
      error: { code: 'UNAUTHORIZED', error: 'Sign in required.' },
    };
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  try {
    const response = await fetch(path, {
      method: options.method || 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });

    const parsed = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        error: {
          code: typeof parsed.code === 'string' ? parsed.code : `HTTP_${response.status}`,
          error: typeof parsed.error === 'string' ? parsed.error : 'Request failed.',
        },
      };
    }

    return { ok: true, data: parsed as TResponse };
  } catch {
    return {
      ok: false,
      status: 503,
      error: { code: 'NETWORK_UNAVAILABLE', error: 'Unable to reach VERYA API.' },
    };
  }
}
