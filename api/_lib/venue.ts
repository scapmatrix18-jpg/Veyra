import crypto from 'node:crypto';
import { isNonEmptyString } from './validation.js';

export interface VenueInput {
  id?: string;
  name: string;
  locality: string;
  address: string;
  category?: string;
  active?: boolean;
  lat?: number | null;
  lng?: number | null;
  geofence_radius_m?: number;
}

export interface SanitizedVenue {
  id: string;
  name: string;
  locality: string;
  address: string;
  category: string;
  active: boolean;
  lat: number | null;
  lng: number | null;
  geofence_radius_m: number;
}

export type VenueValidationResult =
  | { ok: true; venue: SanitizedVenue }
  | { ok: false; code: string; error: string; status: number };

const DEFAULT_GEOFENCE_RADIUS_M = 300;
const DEFAULT_CATEGORY = 'Commercial Plaza';

/**
 * Single source of truth for venue validation/sanitization, shared by
 * api/_handlers/admin/venues.ts and api/_handlers/admin/config.ts so both
 * entrypoints enforce identical lat/lng/geofence rules.
 */
export function validateVenueInput(input: VenueInput): VenueValidationResult {
  if (
    !isNonEmptyString(input.name, 2, 120) ||
    !isNonEmptyString(input.locality, 2, 80) ||
    !isNonEmptyString(input.address, 4, 240)
  ) {
    return {
      ok: false,
      code: 'INVALID_VENUE',
      error: 'Venue name, locality, and public street address are required.',
      status: 400,
    };
  }

  const latValid =
    input.lat == null ||
    (typeof input.lat === 'number' && Number.isFinite(input.lat) && input.lat >= -90 && input.lat <= 90);
  const lngValid =
    input.lng == null ||
    (typeof input.lng === 'number' && Number.isFinite(input.lng) && input.lng >= -180 && input.lng <= 180);
  if (!latValid || !lngValid) {
    return {
      ok: false,
      code: 'INVALID_COORDINATES',
      error: 'Venue coordinates are outside valid bounds.',
      status: 400,
    };
  }

  const radius =
    input.geofence_radius_m == null ? DEFAULT_GEOFENCE_RADIUS_M : Number(input.geofence_radius_m);
  if (!Number.isFinite(radius) || radius < 0 || radius > 100000) {
    return {
      ok: false,
      code: 'INVALID_GEOFENCE_RADIUS',
      error: 'Geofence radius must be between 0 and 100000 meters.',
      status: 400,
    };
  }

  const venueId = isNonEmptyString(input.id, 2, 60)
    ? input.id.trim()
    : `ven-${crypto.randomBytes(3).toString('hex')}`;

  return {
    ok: true,
    venue: {
      id: venueId,
      name: input.name.trim(),
      locality: input.locality.trim(),
      address: input.address.trim(),
      category: isNonEmptyString(input.category, 2, 80) ? input.category.trim() : DEFAULT_CATEGORY,
      active: input.active !== false,
      lat: input.lat ?? null,
      lng: input.lng ?? null,
      geofence_radius_m: radius,
    },
  };
}
