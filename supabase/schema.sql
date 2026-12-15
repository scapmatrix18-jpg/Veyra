-- ============================================================================
-- VERYA Preserved v1 Core Schema (9 Tables — Live Reference Snapshot)
-- DO NOT run destructive commands against live production data.
-- Additive v2 extensions live separately under supabase/migrations/001a..006.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.system_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.approved_venues (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  locality TEXT NOT NULL,
  address TEXT NOT NULL,
  category TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS public.companion_profiles (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  age_group TEXT NOT NULL,
  gender TEXT NOT NULL,
  locality TEXT NOT NULL,
  secondary_areas JSONB NOT NULL DEFAULT '[]'::jsonb,
  tier TEXT NOT NULL,
  hourly_rate_paise INTEGER NOT NULL,
  languages JSONB NOT NULL DEFAULT '[]'::jsonb,
  activities JSONB NOT NULL DEFAULT '[]'::jsonb,
  bio TEXT NOT NULL,
  boundaries TEXT NOT NULL,
  kyc_ref TEXT NOT NULL,
  id_verified BOOLEAN NOT NULL DEFAULT FALSE,
  interview_passed BOOLEAN NOT NULL DEFAULT FALSE,
  is_bookable BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'PENDING',
  avatar_initials TEXT NOT NULL,
  avatar_bg TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.bookings (
  id TEXT PRIMARY KEY,
  customer_name TEXT NOT NULL,
  customer_email TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  companion_id TEXT NOT NULL REFERENCES public.companion_profiles(id) ON DELETE RESTRICT,
  companion_name TEXT NOT NULL,
  companion_tier TEXT NOT NULL,
  activity TEXT NOT NULL,
  venue_id TEXT NOT NULL REFERENCES public.approved_venues(id) ON DELETE RESTRICT,
  venue_name TEXT NOT NULL,
  locality TEXT NOT NULL,
  booking_date DATE NOT NULL,
  start_time TEXT NOT NULL,
  duration_hours INTEGER NOT NULL CONSTRAINT bookings_duration_positive CHECK (duration_hours > 0),
  hourly_rate_paise INTEGER NOT NULL,
  subtotal_paise INTEGER NOT NULL,
  travel_fee_paise INTEGER NOT NULL,
  platform_fee_paise INTEGER NOT NULL,
  gst_paise INTEGER NOT NULL,
  total_paise INTEGER NOT NULL,
  companion_share_paise INTEGER NOT NULL,
  platform_commission_paise INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'REQUESTED',
  idempotency_key TEXT NOT NULL UNIQUE,
  payment_provider TEXT,
  razorpay_order_id TEXT,
  razorpay_payment_id TEXT UNIQUE,
  refund_paise INTEGER NOT NULL DEFAULT 0,
  reviewed BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT bookings_amounts_nonnegative CHECK (total_paise >= 0 AND refund_paise >= 0)
);

CREATE TABLE IF NOT EXISTS public.booking_events (
  id TEXT PRIMARY KEY,
  booking_id TEXT NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  actor_label TEXT NOT NULL,
  note TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.payouts (
  id TEXT PRIMARY KEY,
  booking_id TEXT NOT NULL UNIQUE REFERENCES public.bookings(id) ON DELETE CASCADE,
  companion_name TEXT NOT NULL,
  gross_base_paise INTEGER NOT NULL,
  platform_commission_paise INTEGER NOT NULL,
  travel_allowance_paise INTEGER NOT NULL,
  net_payable_paise INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING_RECONCILIATION',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.reviews (
  id TEXT PRIMARY KEY,
  booking_id TEXT NOT NULL UNIQUE REFERENCES public.bookings(id) ON DELETE CASCADE,
  companion_id TEXT NOT NULL REFERENCES public.companion_profiles(id) ON DELETE CASCADE,
  author_name TEXT NOT NULL,
  activity TEXT NOT NULL,
  rating INTEGER NOT NULL CONSTRAINT reviews_rating_range CHECK (rating BETWEEN 1 AND 5),
  text TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.safety_incidents (
  id TEXT PRIMARY KEY,
  booking_id TEXT NOT NULL,
  reporter TEXT NOT NULL,
  severity TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id TEXT PRIMARY KEY,
  actor TEXT NOT NULL,
  role TEXT NOT NULL,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_bookings_slot_lookup ON public.bookings (companion_id, booking_date);
CREATE INDEX IF NOT EXISTS idx_bookings_razorpay_order ON public.bookings (razorpay_order_id);
CREATE INDEX IF NOT EXISTS idx_booking_events_booking_id ON public.booking_events (booking_id);

ALTER TABLE public.system_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.approved_venues ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.companion_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.booking_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.safety_incidents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'approved_venues' AND policyname = 'public_read_active_venues'
  ) THEN
    CREATE POLICY public_read_active_venues
      ON public.approved_venues
      FOR SELECT
      TO anon, authenticated
      USING (active = TRUE);
  END IF;
END $$;
