-- ============================================================================
-- VERYA Migration 007 — Live catch-up & hardening (ADDITIVE ONLY)
--
-- Idempotently defines the live-DB objects referenced by v2 runtime code that
-- migration 002 did not create, plus safety hardening:
--   - approved_venues.lat / lng / geofence_radius_m (venue geofencing)
--   - bookings geofence/settlement columns (location-ping auto-cancel)
--   - safety_incidents.booking_id nullable ('General' safety reports)
--   - booking_location_pings table (venue presence pings)
--   - webhook_events dedup table (Razorpay webhook idempotency)
--   - handle_new_auth_user_customer_profile trigger (doc + best-effort create)
--
-- Safety: zero DROP / zero TRUNCATE / zero DELETE. RLS is preserved; new tables
-- are service_role-only (every API path authenticates via Supabase service
-- role). Review and run manually against a disposable preview clone BEFORE
-- production, with a pg_dump backup first. Never executed automatically.
-- ============================================================================

BEGIN;

-- 1. approved_venues: geofence columns (referenced by api/_handlers/admin/venues.ts
--    and api/_handlers/admin/config.ts via validateVenueInput).
ALTER TABLE public.approved_venues
  ADD COLUMN IF NOT EXISTS lat double precision,
  ADD COLUMN IF NOT EXISTS lng double precision,
  ADD COLUMN IF NOT EXISTS geofence_radius_m integer DEFAULT 300;

-- 2. bookings: geofence breach & settlement columns (referenced by
--    api/_handlers/bookings/location-ping.ts). cancelled_by already exists from
--    migration 002; the rest are additive here.
ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS geofence_breach_started_at timestamptz,
  ADD COLUMN IF NOT EXISTS inside_geofence_seconds integer DEFAULT 0,
  ADD COLUMN IF NOT EXISTS partner_earned_paise integer DEFAULT 0,
  ADD COLUMN IF NOT EXISTS penalty_cut_paise integer DEFAULT 0,
  ADD COLUMN IF NOT EXISTS customer_refund_paise integer DEFAULT 0;

-- Indexes matching verified runtime query patterns.
CREATE INDEX IF NOT EXISTS idx_bookings_geofence_breach
  ON public.bookings (geofence_breach_started_at)
  WHERE geofence_breach_started_at IS NOT NULL;

-- 3. safety_incidents.booking_id: nullable so 'General' (no specific booking)
--    safety reports never fail a NOT NULL violation.
ALTER TABLE public.safety_incidents
  ALTER COLUMN booking_id DROP NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'fk_safety_incidents_booking'
      AND connamespace = 'public'::regnamespace
      AND conrelid = 'public.safety_incidents'::regclass
  ) THEN
    ALTER TABLE public.safety_incidents
      ADD CONSTRAINT fk_safety_incidents_booking
      FOREIGN KEY (booking_id) REFERENCES public.bookings(id) ON DELETE SET NULL;
  END IF;
END $$;

-- 4. booking_location_pings table (location-ping handler writes here).
CREATE TABLE IF NOT EXISTS public.booking_location_pings (
  id TEXT PRIMARY KEY,
  booking_id TEXT NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('CUSTOMER', 'PARTNER')),
  lat double precision NOT NULL,
  lng double precision NOT NULL,
  accuracy_m double precision NOT NULL,
  distance_from_venue_m double precision,
  is_inside_geofence boolean,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_booking_location_pings_lookup
  ON public.booking_location_pings (booking_id, role, created_at DESC);

-- 5. webhook_events: idempotent dedup of Razorpay webhook deliveries.
CREATE TABLE IF NOT EXISTS public.webhook_events (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL UNIQUE,
  event_name TEXT NOT NULL,
  booking_id TEXT,
  processed BOOLEAN NOT NULL DEFAULT FALSE,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_webhook_events_event_id
  ON public.webhook_events (event_id);

-- 6. handle_new_auth_user_customer_profile trigger: on new auth.users row,
--    insert a matching customer_profiles record (best-effort; idempotent guard).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'handle_new_auth_user_customer_profile'
      AND NOT tgisinternal
  ) THEN
    CREATE OR REPLACE FUNCTION public.handle_new_auth_user_customer_profile()
    RETURNS TRIGGER AS $$
    DECLARE
      v_email TEXT := COALESCE(NEW.raw_user_meta_data ->> 'email', NEW.email);
    BEGIN
      INSERT INTO public.customer_profiles (auth_user_id, full_name, email)
      VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data ->> 'full_name', split_part(v_email, '@', 1), 'Customer'), v_email)
      ON CONFLICT (auth_user_id) DO NOTHING;
      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql SECURITY DEFINER;

    CREATE TRIGGER handle_new_auth_user_customer_profile
    AFTER INSERT ON auth.users
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_new_auth_user_customer_profile();
  END IF;
END $$;

-- 7. RLS + grants on the two new additive tables (service_role-only; mirrors 002).
ALTER TABLE public.booking_location_pings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.booking_location_pings, public.webhook_events FROM PUBLIC, anon, authenticated;
REVOKE TRUNCATE ON TABLE public.booking_location_pings, public.webhook_events FROM service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.booking_location_pings, public.webhook_events TO service_role;

-- ============================================================================
-- Verification query block (run after applying; every row should be present):
-- ============================================================================
SELECT
  (SELECT count(*) FROM information_schema.columns WHERE table_schema='public' AND table_name='approved_venues' AND column_name IN ('lat','lng','geofence_radius_m')) AS approved_venues_geofence_cols,
  (SELECT count(*) FROM information_schema.columns WHERE table_schema='public' AND table_name='bookings' AND column_name IN ('geofence_breach_started_at','inside_geofence_seconds','partner_earned_paise','penalty_cut_paise','customer_refund_paise')) AS bookings_settlement_cols,
  (SELECT is_nullable FROM information_schema.columns WHERE table_schema='public' AND table_name='safety_incidents' AND column_name='booking_id') AS safety_incidents_booking_id_nullable,
  (SELECT to_regclass('public.booking_location_pings') IS NOT NULL) AS booking_location_pings_exists,
  (SELECT to_regclass('public.webhook_events') IS NOT NULL) AS webhook_events_exists,
  (SELECT to_regclass('public.handle_new_auth_user_customer_profile()') IS NOT NULL) AS auth_trigger_exists;

COMMIT;
