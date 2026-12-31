export interface PricingConfig {
  defaultTravelFeeINR: number;
  customerPlatformFeePct: number;
  gstPct: number;
  platformCommissionPct: number;
}

/**
 * Deterministic IST (+05:30) weekday for a YYYY-MM-DD booking date.
 * Mirrors `Date.prototype.getDay()` (0 = Sun ... 6 = Sat) without relying on
 * the local device timezone. Returns -1 for malformed dates.
 */
export function getISTWeekday(bookingDate: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(bookingDate));
  if (!m) return -1;
  const epochDay = Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86400000);
  // 1970-01-01 was a Thursday (epochDay 0 -> 4 where 0 = Sun).
  return (epochDay + 4) % 7;
}

export interface BookingLedgerPaise {
  subtotal_paise: number;
  travel_fee_paise: number;
  platform_fee_paise: number;
  gst_paise: number;
  total_paise: number;
  platform_commission_paise: number;
  companion_share_paise: number;
}

export const DEFAULT_PRICING_CONFIG: PricingConfig = {
  defaultTravelFeeINR: 150,
  customerPlatformFeePct: 5,
  gstPct: 18,
  platformCommissionPct: 20,
};

/**
 * Exact integer-paise marketplace calculation (locked business rules):
 * - subtotal_paise = hourly_rate_paise * duration_hours
 * - travel_fee_paise = defaultTravelFeeINR * 100 (default 15000)
 * - platform_fee_paise = round(subtotal_paise * customerPlatformFeePct / 100)
 * - gst_paise = round((subtotal_paise + platform_fee_paise) * gstPct / 100)
 *   (GST applies strictly on subtotal + platform_fee ONLY, never on travel_fee_paise)
 * - total_paise = subtotal_paise + travel_fee_paise + platform_fee_paise + gst_paise
 * - platform_commission_paise = round(subtotal_paise * platformCommissionPct / 100)
 * - companion_share_paise = subtotal_paise - platform_commission_paise + travel_fee_paise
 */
export function computeServerBookingLedger(
  hourlyRatePaise: number,
  durationHours: number,
  cfg: PricingConfig = DEFAULT_PRICING_CONFIG
): BookingLedgerPaise {
  const subtotal_paise = Math.round(hourlyRatePaise) * Math.round(durationHours);
  const travel_fee_paise = Math.round(cfg.defaultTravelFeeINR * 100);
  const platform_fee_paise = Math.round(
    (subtotal_paise * cfg.customerPlatformFeePct) / 100
  );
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

/**
 * Exact server-side cancellation refund tiers evaluated in IST (+05:30):
 * - >= 24 hours before meetup OR cancelled by Partner -> 100% (total_paise)
 * - >= 6 hours and < 24 hours before meetup -> 50% (Math.round(total_paise * 0.5))
 * - < 6 hours before meetup -> 0% (0)
 */
export function computeCancellationRefundPaise(params: {
  bookingDate: string; // YYYY-MM-DD
  startTime: string; // HH:MM 24h IST
  totalPaise: number;
  cancelledBy: 'CUSTOMER' | 'PARTNER' | 'ADMIN';
  nowMs?: number;
}): { refundPaise: number; refundPct: 0 | 50 | 100; hoursUntilStart: number } {
  const meetupIsoIst = `${params.bookingDate}T${params.startTime}:00+05:30`;
  const meetupMs = Date.parse(meetupIsoIst);
  const currentMs = params.nowMs ?? Date.now();
  const hoursUntilStart = Number.isFinite(meetupMs)
    ? (meetupMs - currentMs) / (1000 * 60 * 60)
    : 0;

  if (params.cancelledBy === 'PARTNER' || params.cancelledBy === 'ADMIN') {
    return { refundPaise: params.totalPaise, refundPct: 100, hoursUntilStart };
  }

  if (hoursUntilStart >= 24) {
    return { refundPaise: params.totalPaise, refundPct: 100, hoursUntilStart };
  }

  if (hoursUntilStart >= 6) {
    return {
      refundPaise: Math.round(params.totalPaise * 0.5),
      refundPct: 50,
      hoursUntilStart,
    };
  }

  return { refundPaise: 0, refundPct: 0, hoursUntilStart };
}
