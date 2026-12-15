import type { GlobalConfig } from '../types/domain';

export const DAY_NAMES: readonly string[] = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function formatINR(paise: number): string {
  return `₹${Math.round(paise / 100).toLocaleString('en-IN')}`;
}

export function timeToMinutes(hhmm: string): number {
  const parts = hhmm.split(':');
  if (parts.length !== 2) return -1;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return -1;
  return h * 60 + m;
}

export function computeBookingLedgerClient(
  hourlyRatePaise: number,
  durationHours: number,
  cfg: GlobalConfig
): {
  subtotal_paise: number;
  travel_fee_paise: number;
  platform_fee_paise: number;
  gst_paise: number;
  total_paise: number;
  platform_commission_paise: number;
  companion_share_paise: number;
} {
  const subtotal_paise = Math.round(hourlyRatePaise) * Math.round(durationHours);
  const travel_fee_paise = Math.round(cfg.defaultTravelFeeINR * 100);
  const platform_fee_paise = Math.round(
    (subtotal_paise * cfg.customerPlatformFeePct) / 100
  );
  // 18% GST applies strictly on subtotal + platform_fee ONLY (never on travel_fee_paise)
  const gst_paise = Math.round(
    ((subtotal_paise + platform_fee_paise) * cfg.gstPct) / 100
  );
  const total_paise =
    subtotal_paise + travel_fee_paise + platform_fee_paise + gst_paise;
  const platform_commission_paise = Math.round(
    (subtotal_paise * cfg.platformCommissionPct) / 100
  );
  const companion_share_paise =
    subtotal_paise - platform_commission_paise + travel_fee_paise;

  return {
    subtotal_paise,
    travel_fee_paise,
    platform_fee_paise,
    gst_paise,
    total_paise,
    platform_commission_paise,
    companion_share_paise,
  };
}

export function computeCancellationRefundPreview(params: {
  bookingDate: string;
  startTime: string;
  totalPaise: number;
  cancelledBy: 'CUSTOMER' | 'PARTNER' | 'ADMIN';
}): { refundPaise: number; refundPct: 0 | 50 | 100 } {
  if (params.cancelledBy !== 'CUSTOMER') {
    return { refundPaise: params.totalPaise, refundPct: 100 };
  }
  const meetupMs = Date.parse(`${params.bookingDate}T${params.startTime}:00+05:30`);
  const hoursUntilStart = Number.isFinite(meetupMs)
    ? (meetupMs - Date.now()) / (1000 * 60 * 60)
    : 0;

  if (hoursUntilStart >= 24) {
    return { refundPaise: params.totalPaise, refundPct: 100 };
  }
  if (hoursUntilStart >= 6) {
    return { refundPaise: Math.round(params.totalPaise * 0.5), refundPct: 50 };
  }
  return { refundPaise: 0, refundPct: 0 };
}
