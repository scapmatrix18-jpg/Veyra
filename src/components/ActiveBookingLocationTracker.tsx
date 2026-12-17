import React, { useEffect, useRef, useState } from 'react';
import { apiRequest } from '../services/apiClient';

interface LocationPoint {
  lat: number;
  lng: number;
  accuracy_m?: number;
  distance_from_venue_m?: number | null;
  is_inside_geofence?: boolean | null;
  created_at?: string;
}

interface Settlement {
  insideRatio: number;
  insidePercent: number;
  proRataEarnedPaise: number;
  penaltyCutPaise: number;
  partnerNetAfterPenaltyPaise: number;
  customerRefundPaise: number;
}

interface PingResponse {
  geofenceStatus: string;
  graceRemainingSeconds: number;
  distanceFromVenueM: number | null;
  isInside: boolean | null;
  customerLocation: LocationPoint | null;
  partnerLocation: LocationPoint | null;
  settlement: Settlement | null;
}

interface Props {
  bookingId: string;
  role: 'CUSTOMER' | 'PARTNER';
  venueName: string;
  venueLat?: number | null;
  venueLng?: number | null;
}

const formatPaise = (paise: number) => `₹${(paise / 100).toFixed(2)}`;

export const ActiveBookingLocationTracker: React.FC<Props> = ({
  bookingId,
  role,
  venueName,
  venueLat,
  venueLng,
}) => {
  const latestPosition = useRef<GeolocationPosition | null>(null);
  const [response, setResponse] = useState<PingResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!navigator.geolocation) {
      setError('Live geolocation is not supported by this browser.');
      return;
    }

    let wakeLock: { release: () => Promise<void> } | null = null;
    const requestWakeLock = async () => {
      try {
        if ('wakeLock' in navigator) {
          const wakeLockApi = (
            navigator as unknown as {
              wakeLock: {
                request: (type: 'screen') => Promise<{ release: () => Promise<void> }>;
              };
            }
          ).wakeLock;
          wakeLock = await wakeLockApi.request('screen');
        }
      } catch {
        // Wake lock is an optional best-effort safety enhancement.
      }
    };
    void requestWakeLock();

    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        latestPosition.current = position;
      },
      () => setError('Location permission is required for live safety tracking.')
    );

    const postLatest = async () => {
      const position = latestPosition.current;
      if (!position) return;
      const result = await apiRequest<PingResponse>('/api/bookings/location-ping', {
        method: 'POST',
        requireAuth: true,
        body: {
          bookingId,
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracyMeters: position.coords.accuracy,
        },
      });
      if (result.ok) {
        setResponse(result.data);
        setError(null);
      } else {
        setError(result.error.error);
      }
    };

    void postLatest();
    const intervalId = window.setInterval(() => void postLatest(), 15000);
    return () => {
      navigator.geolocation.clearWatch(watchId);
      window.clearInterval(intervalId);
      void wakeLock?.release();
    };
  }, [bookingId]);

  const grace = response?.graceRemainingSeconds ?? 0;
  const customer = response?.customerLocation;
  const partner = response?.partnerLocation;
  const mapLink = (point: LocationPoint | null | undefined) =>
    point ? `https://www.google.com/maps?q=${point.lat},${point.lng}` : null;
  const ownLocation = role === 'CUSTOMER' ? customer : partner;
  const latestTimestamp = ownLocation?.created_at
    ? new Date(ownLocation.created_at).toLocaleTimeString()
    : 'Waiting for ping';

  return (
    <div className="rounded-2xl border border-cyan-300/20 bg-cyan-400/[0.06] p-3 space-y-2">
      <p className="text-[11px] font-bold text-cyan-100">Live Safety Tracking • {venueName}</p>
      <p className="text-[10px] text-[#B8AEBF]">
        Keep this tab open for live safety tracking. Locations are shared with the booking participants.
      </p>
      {error && <p className="text-[11px] text-amber-300">{error}</p>}
      {response && (
        <>
          <p className="text-xs text-[#F8FAFC]">
            Distance from venue:{' '}
            <strong>
              {response.distanceFromVenueM == null
                ? 'Unavailable'
                : `${Math.round(response.distanceFromVenueM)} m`}
            </strong>
          </p>
          <p className="text-[10px] font-mono text-[#B8AEBF]">Latest {role} ping: {latestTimestamp}</p>
          <div className="flex flex-wrap gap-2">
            {mapLink(customer) && (
              <a className="text-[11px] underline text-cyan-200" href={mapLink(customer)!} target="_blank" rel="noreferrer">
                Customer Google Maps pin
              </a>
            )}
            {mapLink(partner) && (
              <a className="text-[11px] underline text-cyan-200" href={mapLink(partner)!} target="_blank" rel="noreferrer">
                Partner Google Maps pin
              </a>
            )}
            {venueLat != null && venueLng != null && (
              <a
                className="text-[11px] underline text-cyan-200"
                href={`https://www.google.com/maps?q=${venueLat},${venueLng}`}
                target="_blank"
                rel="noreferrer"
              >
                Venue pin
              </a>
            )}
          </div>
          {response.geofenceStatus === 'WARNING_OUT_OF_BOUNDS' && (
            <div className="animate-pulse rounded-xl border border-red-400 bg-red-600/35 p-3 text-center">
              <p className="text-sm font-black text-red-100">⚠ ALERT: OUT OF GEOFENCE ⚠</p>
              <p className="text-lg font-mono font-black text-white">{grace}s remaining</p>
            </div>
          )}
          {response.geofenceStatus === 'CANCELLED_GEOFENCE_BREACH' && response.settlement && (
            <div className="rounded-xl border border-red-400/50 bg-red-950/40 p-3 space-y-1 text-xs">
              <p className="font-black text-red-200">AUTO-CANCELLED: GEOFENCE BREACH</p>
              <p>Time inside: {response.settlement.insidePercent.toFixed(2)}%</p>
              <p>Pro-rata earned: {formatPaise(response.settlement.proRataEarnedPaise)}</p>
              <p>50% penalty cut: {formatPaise(response.settlement.penaltyCutPaise)}</p>
              <p>Partner payout: {formatPaise(response.settlement.partnerNetAfterPenaltyPaise)}</p>
              <p>Customer refund: {formatPaise(response.settlement.customerRefundPaise)}</p>
            </div>
          )}
        </>
      )}
    </div>
  );
};
