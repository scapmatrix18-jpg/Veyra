import type { VercelRequest, VercelResponse } from '@vercel/node';

interface MemoryBucket {
  count: number;
  resetAt: number;
}

const memoryStore = new Map<string, MemoryBucket>();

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
      const incrResp = await fetch(
        `${upstashUrl.replace(/\/+$/, '')}/incr/${encodeURIComponent(bucketKey)}`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${upstashToken}` },
        }
      );
      const incrData = (await incrResp.json()) as { result?: number };
      const count = Number(incrData.result || 1);
      if (count === 1) {
        await fetch(
          `${upstashUrl.replace(/\/+$/, '')}/expire/${encodeURIComponent(bucketKey)}/${options.windowSeconds}`,
          {
            method: 'POST',
            headers: { Authorization: `Bearer ${upstashToken}` },
          }
        );
      }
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
