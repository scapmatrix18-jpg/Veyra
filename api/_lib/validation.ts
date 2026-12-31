export const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
export const TIME_24H_REGEX = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
export const UNSAFE_CHAT_REGEX =
  /(?:\b\d{10}\b|\+91|\b(?:whatsapp|insta|instagram|telegram|hotel)\b|private\s*room|\bflat\b|\bapartment\b|call\s*me)/i;

export function isValidUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value.trim());
}

export function isNonEmptyString(
  value: unknown,
  minLen = 1,
  maxLen = 2000
): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  return trimmed.length >= minLen && trimmed.length <= maxLen;
}

export function timeToMinutes(hhmm: string): number {
  if (!TIME_24H_REGEX.test(hhmm)) return -1;
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function hasUnsafeChatContent(body: string): boolean {
  return UNSAFE_CHAT_REGEX.test(body);
}

export function parseJsonBody<T>(raw: unknown): Partial<T> {
  if (raw && typeof raw === 'object') {
    return raw as Partial<T>;
  }
  if (typeof raw === 'string' && raw.trim().length > 0) {
    try {
      return JSON.parse(raw) as Partial<T>;
    } catch {
      return {};
    }
  }
  return {};
}
