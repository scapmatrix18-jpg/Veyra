import type { VercelRequest, VercelResponse } from '@vercel/node';

interface MemoryBucket {
  count: number;
  resetAt: number;
}

const memoryStore = new Map<string, MemoryBucket>();

/**
 * Lazily prune expired in-memory buckets so long-running servers do not leak
 * entries for one-off subjects (e.g. IP-based rate limits).
 */
function pruneMemoryStore(): void {
  const now = Date.now();
  for (const [key, bucket] of memoryStore.entries()) {
    if (now >= bucket.resetAt) memoryStore.delete(key);
  }
}

export function getClientIp(req: VercelRequest): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

export async function enforceRateLimit(
  req: VercelRequest,
  res: VercelResponse,
  options: { keyPrefix: string; subject?: string; limit: number; windowSeconds: number }
): Promise<boolean> {
  const subject = options.subject || getClientIp(req);
  const bucketKey = `verya:rl:${options.keyPrefix}:${subject}`;
  const upstashUrl = process.env.UPSTASH_REDIS_REST_URL;
  const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN;

  if (upstashUrl && upstashToken) {
    try {
      const base = upstashUrl.replace(/\/+$/, '');
      // Atomic pipeline: INCR + TTL in one round-trip (avoids the INCR→EXPIRE
      // race where a key is incremented but never expires).
      const pipeResp = await fetch(`${base}/pipeline`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${upstashToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify([
          ['INCR', bucketKey],
          ['EXPIRE', bucketKey, String(options.windowSeconds)],
        ]),
      });
      const pipeData = (await pipeResp.json()) as {
        result?: Array<{ result?: number }>;
      };
      const count = Number(pipeData.result?.[0]?.result || 1);
      if (count > options.limit) {
        res.setHeader('Retry-After', String(options.windowSeconds));
        res.status(429).json({
          code: 'RATE_LIMIT_EXCEEDED',
          error: 'Too many requests. Please retry shortly.',
        });
        return false;
      }
      return true;
    } catch {
      // Fall back to stateless in-memory window if Redis is unreachable.
    }
  }

  const now = Date.now();
  const windowMs = options.windowSeconds * 1000;
  pruneMemoryStore();
  const current = memoryStore.get(bucketKey);

  if (!current || now >= current.resetAt) {
    memoryStore.set(bucketKey, { count: 1, resetAt: now + windowMs });
    return true;
  }

  current.count += 1;
  if (current.count > options.limit) {
    const retryAfter = Math.max(1, Math.ceil((current.resetAt - now) / 1000));
    res.setHeader('Retry-After', String(retryAfter));
    res.status(429).json({
      code: 'RATE_LIMIT_EXCEEDED',
      error: 'Too many requests. Please retry shortly.',
    });
    return false;
  }

  return true;
}
