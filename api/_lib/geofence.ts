export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const earthRadiusM = 6371000;
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return earthRadiusM * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function calculateGeofenceBreachSettlement({
  baseSubtotalPaise,
  totalCustomerPaidPaise,
  elapsedInsideSeconds,
  totalBookedSeconds,
}: {
  baseSubtotalPaise: number;
  totalCustomerPaidPaise: number;
  elapsedInsideSeconds: number;
  totalBookedSeconds: number;
}): {
  insideRatio: number;
  insidePercent: number;
  proRataEarnedPaise: number;
  penaltyCutPaise: number;
  partnerNetAfterPenaltyPaise: number;
  customerRefundPaise: number;
} {
  const insideRatio = Math.max(
    0,
    Math.min(1, elapsedInsideSeconds / Math.max(1, totalBookedSeconds))
  );
  const proRataEarnedPaise = Math.round(baseSubtotalPaise * insideRatio);
  const penaltyCutPaise = Math.round(proRataEarnedPaise * 0.5);
  const partnerNetAfterPenaltyPaise = Math.max(
    0,
    proRataEarnedPaise - penaltyCutPaise
  );
  const customerRefundPaise = Math.min(
    totalCustomerPaidPaise,
    Math.max(0, totalCustomerPaidPaise - partnerNetAfterPenaltyPaise)
  );
  return {
    insideRatio,
    insidePercent: insideRatio * 100,
    proRataEarnedPaise,
    penaltyCutPaise,
    partnerNetAfterPenaltyPaise,
    customerRefundPaise,
  };
}
