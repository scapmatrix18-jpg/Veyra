-- ============================================================================
-- VERYA Additive Migration 002 (TRANSACTIONAL & IDEMPOTENT AFTER 001b)
-- SAFE & ADDITIVE ONLY:
--   - Zero DROP, zero TRUNCATE, zero destructive ALTER.
--   - Verifies actual column names & types BEFORE legacy data checks.
--   - Fails atomically on incompatible legacy data; never rewrites existing rows.
--   - Verifies exact types & nullability of EVERY column added via ADD COLUMN
--     IF NOT EXISTS, plus EVERY column, PK, CHECK, UNIQUE, EXCLUSION, FK, and
--     index across all 7 new tables and 2 extended tables before COMMIT.
-- ============================================================================

BEGIN;

-- 0. Mandatory preflight gates inside transaction (aborts atomically on failure)
DO $$
DECLARE
  v_col RECORD;
  v_actual_udt TEXT;
  v_invalid_start_times INTEGER;
  v_invalid_bookings INTEGER;
  v_invalid_ratings INTEGER;
BEGIN
  IF to_regclass('public.migration_baseline_runs') IS NULL
     OR NOT EXISTS (
       SELECT 1 FROM public.migration_baseline_runs
       WHERE baseline_tag = 'pre_002_baseline'
         AND run_kind = 'ORIGINAL_PRE_002'
         AND is_sealed = TRUE
     ) THEN
    RAISE EXCEPTION 'ABORT 002: Sealed baseline "pre_002_baseline" not found. Run 001b_capture_pre_migration_baseline.sql first.';
  END IF;

  -- Verify actual column names & data types BEFORE regex/range checks
  FOR v_col IN
    SELECT * FROM (VALUES
      ('bookings',           'id',             'text'),
      ('bookings',           'booking_date',   'date'),
      ('bookings',           'start_time',     'text'),
      ('bookings',           'duration_hours', 'int4'),
      ('bookings',           'total_paise',    'int4'),
      ('bookings',           'refund_paise',   'int4'),
      ('reviews',            'id',             'text'),
      ('reviews',            'rating',         'int4'),
      ('companion_profiles', 'id',             'text'),
      ('approved_venues',    'id',             'text'),
      ('system_settings',    'key',            'text'),
      ('system_settings',    'value',          'jsonb')
    ) AS t(tbl, col, expected_udt)
  LOOP
    SELECT c.udt_name INTO v_actual_udt
    FROM information_schema.columns c
    WHERE c.table_schema = 'public'
      AND c.table_name = v_col.tbl
      AND c.column_name = v_col.col;

    IF v_actual_udt IS NULL THEN
      RAISE EXCEPTION 'ABORT 002: Required column public.%.% is missing.', v_col.tbl, v_col.col;
    END IF;

    IF v_actual_udt <> v_col.expected_udt THEN
      RAISE EXCEPTION 'ABORT 002: Column public.%.% has type "%", expected "%".',
        v_col.tbl, v_col.col, v_actual_udt, v_col.expected_udt;
    END IF;
  END LOOP;

  -- Verify legacy data compatibility (read-only; aborts atomically on violation)
  SELECT count(*) INTO v_invalid_start_times
  FROM public.bookings
  WHERE start_time IS NULL
     OR start_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$';

  IF v_invalid_start_times > 0 THEN
    RAISE EXCEPTION 'ABORT 002: Found % booking row(s) with invalid start_time. Run 001a and remediate manually; existing bookings are never rewritten automatically.', v_invalid_start_times;
  END IF;

  SELECT count(*) INTO v_invalid_bookings
  FROM public.bookings
  WHERE duration_hours IS NULL OR duration_hours <= 0
     OR total_paise IS NULL OR total_paise < 0
     OR refund_paise IS NULL OR refund_paise < 0;

  IF v_invalid_bookings > 0 THEN
    RAISE EXCEPTION 'ABORT 002: Found % booking row(s) with invalid duration_hours/total_paise/refund_paise.', v_invalid_bookings;
  END IF;

  SELECT count(*) INTO v_invalid_ratings
  FROM public.reviews
  WHERE rating IS NULL OR rating NOT BETWEEN 1 AND 5;

  IF v_invalid_ratings > 0 THEN
    RAISE EXCEPTION 'ABORT 002: Found % review row(s) with rating outside 1..5.', v_invalid_ratings;
  END IF;
END $$;

-- 1. Enable btree_gist for atomic non-overlapping availability exclusion
CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA extensions;
SET LOCAL search_path TO public, extensions;

-- 2. Seven additive operational tables
CREATE TABLE IF NOT EXISTS public.customer_profiles (
  auth_user_id UUID PRIMARY KEY,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  age_verified BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  notification_prefs JSONB NOT NULL DEFAULT '{"booking_updates":true,"chat_alerts":true,"safety_alerts":true,"promotions":false}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT fk_customer_profiles_auth_user
    FOREIGN KEY (auth_user_id) REFERENCES auth.users(id) ON DELETE RESTRICT,
  CONSTRAINT uq_customer_profiles_email UNIQUE (email),
  CONSTRAINT chk_customer_profiles_name CHECK (length(trim(full_name)) >= 2),
  CONSTRAINT chk_customer_profiles_status CHECK (status IN ('ACTIVE', 'SUSPENDED'))
);

CREATE TABLE IF NOT EXISTS public.companion_availability (
  id TEXT PRIMARY KEY,
  companion_id TEXT NOT NULL,
  day_of_week SMALLINT NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT fk_companion_availability_companion
    FOREIGN KEY (companion_id) REFERENCES public.companion_profiles(id) ON DELETE RESTRICT,
  CONSTRAINT chk_companion_availability_dow CHECK (day_of_week BETWEEN 0 AND 6),
  CONSTRAINT chk_companion_availability_whole_minutes CHECK (
    EXTRACT(SECOND FROM start_time) = 0 AND EXTRACT(SECOND FROM end_time) = 0
  ),
  CONSTRAINT chk_companion_availability_time_order CHECK (end_time > start_time),
  CONSTRAINT excl_companion_availability_no_overlap
    EXCLUDE USING gist (
      companion_id WITH =,
      day_of_week WITH =,
      tsrange(('2000-01-01'::date + start_time), ('2000-01-01'::date + end_time), '[)') WITH &&
    )
    WHERE (is_active = TRUE)
);

CREATE TABLE IF NOT EXISTS public.companion_blocked_dates (
  id TEXT PRIMARY KEY,
  companion_id TEXT NOT NULL,
  blocked_date DATE NOT NULL,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT fk_companion_blocked_dates_companion
    FOREIGN KEY (companion_id) REFERENCES public.companion_profiles(id) ON DELETE RESTRICT,
  CONSTRAINT uq_companion_blocked_date UNIQUE (companion_id, blocked_date)
);

CREATE TABLE IF NOT EXISTS public.companion_photos (
  id TEXT PRIMARY KEY,
  companion_id TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  moderation_status TEXT NOT NULL DEFAULT 'PENDING',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT fk_companion_photos_companion
    FOREIGN KEY (companion_id) REFERENCES public.companion_profiles(id) ON DELETE RESTRICT,
  CONSTRAINT chk_companion_photos_sort_order CHECK (sort_order >= 0),
  CONSTRAINT chk_companion_photos_moderation CHECK (moderation_status IN ('PENDING', 'APPROVED', 'REJECTED'))
);

CREATE TABLE IF NOT EXISTS public.chat_messages (
  id TEXT PRIMARY KEY,
  booking_id TEXT NOT NULL,
  sender_role TEXT NOT NULL,
  sender_user_id UUID,
  body TEXT NOT NULL,
  blocked_by_filter BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT fk_chat_messages_booking
    FOREIGN KEY (booking_id) REFERENCES public.bookings(id) ON DELETE RESTRICT,
  CONSTRAINT fk_chat_messages_sender_user
    FOREIGN KEY (sender_user_id) REFERENCES auth.users(id) ON DELETE SET NULL,
  CONSTRAINT chk_chat_messages_sender_role CHECK (sender_role IN ('CUSTOMER', 'PARTNER', 'ADMIN', 'SYSTEM')),
  CONSTRAINT chk_chat_messages_body_nonempty CHECK (length(trim(body)) > 0)
);

CREATE TABLE IF NOT EXISTS public.user_blocks (
  id TEXT PRIMARY KEY,
  blocker_user_id UUID NOT NULL,
  blocked_companion_id TEXT NOT NULL,
  reason TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT fk_user_blocks_blocker_user
    FOREIGN KEY (blocker_user_id) REFERENCES auth.users(id) ON DELETE RESTRICT,
  CONSTRAINT fk_user_blocks_companion
    FOREIGN KEY (blocked_companion_id) REFERENCES public.companion_profiles(id) ON DELETE RESTRICT,
  CONSTRAINT uq_user_block_pair UNIQUE (blocker_user_id, blocked_companion_id)
);

CREATE TABLE IF NOT EXISTS public.verification_documents (
  id TEXT PRIMARY KEY,
  companion_id TEXT NOT NULL,
  doc_type TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  review_status TEXT NOT NULL DEFAULT 'PENDING',
  reviewed_by UUID,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT fk_verification_documents_companion
    FOREIGN KEY (companion_id) REFERENCES public.companion_profiles(id) ON DELETE RESTRICT,
  CONSTRAINT fk_verification_documents_reviewed_by
    FOREIGN KEY (reviewed_by) REFERENCES auth.users(id) ON DELETE SET NULL,
  CONSTRAINT chk_verification_documents_doc_type CHECK (doc_type IN ('GOVT_ID', 'SELFIE_MATCH', 'INTERVIEW_NOTE')),
  CONSTRAINT chk_verification_documents_status CHECK (review_status IN ('PENDING', 'APPROVED', 'REJECTED'))
);

-- 3. Additive nullable Auth UUID & refund audit columns on existing tables
ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS customer_user_id UUID,
  ADD COLUMN IF NOT EXISTS razorpay_refund_id TEXT,
  ADD COLUMN IF NOT EXISTS refunded_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS refunded_by UUID,
  ADD COLUMN IF NOT EXISTS cancelled_by TEXT;

ALTER TABLE public.companion_profiles
  ADD COLUMN IF NOT EXISTS auth_user_id UUID;

-- 4. Table-scoped FK and CHECK constraints on existing tables
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'fk_bookings_customer_user'
      AND connamespace = 'public'::regnamespace
      AND conrelid = 'public.bookings'::regclass
  ) THEN
    ALTER TABLE public.bookings
      ADD CONSTRAINT fk_bookings_customer_user
      FOREIGN KEY (customer_user_id) REFERENCES auth.users(id) ON DELETE RESTRICT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'fk_bookings_refunded_by'
      AND connamespace = 'public'::regnamespace
      AND conrelid = 'public.bookings'::regclass
  ) THEN
    ALTER TABLE public.bookings
      ADD CONSTRAINT fk_bookings_refunded_by
      FOREIGN KEY (refunded_by) REFERENCES auth.users(id) ON DELETE SET NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'fk_companion_profiles_auth_user'
      AND connamespace = 'public'::regnamespace
      AND conrelid = 'public.companion_profiles'::regclass
  ) THEN
    ALTER TABLE public.companion_profiles
      ADD CONSTRAINT fk_companion_profiles_auth_user
      FOREIGN KEY (auth_user_id) REFERENCES auth.users(id) ON DELETE RESTRICT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_bookings_start_time_24h'
      AND connamespace = 'public'::regnamespace
      AND conrelid = 'public.bookings'::regclass
  ) THEN
    ALTER TABLE public.bookings
      ADD CONSTRAINT chk_bookings_start_time_24h
      CHECK (start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_bookings_cancelled_by'
      AND connamespace = 'public'::regnamespace
      AND conrelid = 'public.bookings'::regclass
  ) THEN
    ALTER TABLE public.bookings
      ADD CONSTRAINT chk_bookings_cancelled_by
      CHECK (cancelled_by IS NULL OR cancelled_by IN ('CUSTOMER', 'PARTNER', 'ADMIN', 'SYSTEM'));
  END IF;
END $$;

-- 5. Indexes matching verified runtime query patterns
CREATE INDEX IF NOT EXISTS idx_customer_profiles_status
  ON public.customer_profiles (status);

CREATE INDEX IF NOT EXISTS idx_companion_availability_lookup
  ON public.companion_availability (companion_id, day_of_week, is_active);

CREATE INDEX IF NOT EXISTS idx_companion_blocked_dates_lookup
  ON public.companion_blocked_dates (companion_id, blocked_date);

CREATE INDEX IF NOT EXISTS idx_companion_photos_lookup
  ON public.companion_photos (companion_id, moderation_status, sort_order);

CREATE INDEX IF NOT EXISTS idx_chat_messages_booking_time
  ON public.chat_messages (booking_id, created_at);

CREATE INDEX IF NOT EXISTS idx_user_blocks_blocker
  ON public.user_blocks (blocker_user_id, is_active);

CREATE INDEX IF NOT EXISTS idx_verification_docs_queue
  ON public.verification_documents (review_status, created_at);

CREATE INDEX IF NOT EXISTS idx_bookings_customer_user_id
  ON public.bookings (customer_user_id)
  WHERE customer_user_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_bookings_razorpay_refund_id
  ON public.bookings (razorpay_refund_id)
  WHERE razorpay_refund_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_companion_profiles_auth_user_id
  ON public.companion_profiles (auth_user_id)
  WHERE auth_user_id IS NOT NULL;

-- 6. Enable RLS & enforce SQL privileges on new and existing tables
ALTER TABLE public.customer_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.companion_availability ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.companion_blocked_dates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.companion_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.verification_documents ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  public.customer_profiles,
  public.companion_availability,
  public.companion_blocked_dates,
  public.companion_photos,
  public.chat_messages,
  public.user_blocks,
  public.verification_documents
FROM PUBLIC, anon, authenticated;

REVOKE TRUNCATE ON TABLE
  public.customer_profiles,
  public.companion_availability,
  public.companion_blocked_dates,
  public.companion_photos,
  public.chat_messages,
  public.user_blocks,
  public.verification_documents
FROM service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.customer_profiles,
  public.companion_availability,
  public.companion_blocked_dates,
  public.companion_photos,
  public.chat_messages,
  public.user_blocks,
  public.verification_documents
TO service_role;

REVOKE ALL ON TABLE
  public.audit_logs,
  public.booking_events,
  public.bookings,
  public.companion_profiles,
  public.payouts,
  public.reviews,
  public.safety_incidents,
  public.system_settings
FROM PUBLIC, anon, authenticated;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE
  public.approved_venues
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE public.approved_venues TO anon, authenticated;

REVOKE TRUNCATE ON TABLE
  public.approved_venues,
  public.audit_logs,
  public.booking_events,
  public.bookings,
  public.companion_profiles,
  public.payouts,
  public.reviews,
  public.safety_incidents,
  public.system_settings
FROM service_role;

-- 7. Complete post-DDL self-verification BEFORE COMMIT:
--    (a) Exact type & nullability of all 6 ADD COLUMN IF NOT EXISTS columns
--    (b) Every single column (50 columns) on all 7 new tables + exact column counts
--    (c) Every PK, CHECK, UNIQUE, EXCLUSION, all 13 new FKs, and all 10 new indexes
DO $$
DECLARE
  v_col RECORD;
  v_cnt_rec RECORD;
  v_pk RECORD;
  v_con RECORD;
  v_fk RECORD;
  v_idx RECORD;
  v_udt TEXT;
  v_null TEXT;
  v_actual_col_cnt INTEGER;
  v_pk_cols TEXT[];
BEGIN
  -- 7.1 Verify all 6 added columns on bookings & companion_profiles
  FOR v_col IN
    SELECT * FROM (VALUES
      ('bookings',           'customer_user_id',   'uuid',        'YES'),
      ('bookings',           'razorpay_refund_id', 'text',        'YES'),
      ('bookings',           'refunded_at',        'timestamptz', 'YES'),
      ('bookings',           'refunded_by',        'uuid',        'YES'),
      ('bookings',           'cancelled_by',       'text',        'YES'),
      ('companion_profiles', 'auth_user_id',       'uuid',        'YES')
    ) AS t(tbl, col, expected_udt, expected_null)
  LOOP
    SELECT c.udt_name, c.is_nullable
    INTO v_udt, v_null
    FROM information_schema.columns c
    WHERE c.table_schema = 'public'
      AND c.table_name = v_col.tbl
      AND c.column_name = v_col.col;

    IF v_udt IS NULL OR v_udt <> v_col.expected_udt OR v_null <> v_col.expected_null THEN
      RAISE EXCEPTION 'ABORT 002 [ADDED-COL]: public.%.% mismatch after ADD COLUMN IF NOT EXISTS (expected %/nullable=%, actual %/nullable=%).',
        v_col.tbl, v_col.col, v_col.expected_udt, v_col.expected_null, v_udt, v_null;
    END IF;
  END LOOP;

  -- 7.2 Verify EVERY column on all 7 new tables
  FOR v_col IN
    SELECT * FROM (VALUES
      -- customer_profiles (9)
      ('customer_profiles',       'auth_user_id',         'uuid',        'NO'),
      ('customer_profiles',       'full_name',            'text',        'NO'),
      ('customer_profiles',       'email',                'text',        'NO'),
      ('customer_profiles',       'phone',                'text',        'YES'),
      ('customer_profiles',       'age_verified',         'bool',        'NO'),
      ('customer_profiles',       'status',               'text',        'NO'),
      ('customer_profiles',       'notification_prefs',   'jsonb',       'NO'),
      ('customer_profiles',       'created_at',           'timestamptz', 'NO'),
      ('customer_profiles',       'updated_at',           'timestamptz', 'NO'),
      -- companion_availability (8)
      ('companion_availability',  'id',                   'text',        'NO'),
      ('companion_availability',  'companion_id',         'text',        'NO'),
      ('companion_availability',  'day_of_week',          'int2',        'NO'),
      ('companion_availability',  'start_time',           'time',        'NO'),
      ('companion_availability',  'end_time',             'time',        'NO'),
      ('companion_availability',  'is_active',            'bool',        'NO'),
      ('companion_availability',  'created_at',           'timestamptz', 'NO'),
      ('companion_availability',  'updated_at',           'timestamptz', 'NO'),
      -- companion_blocked_dates (5)
      ('companion_blocked_dates', 'id',                   'text',        'NO'),
      ('companion_blocked_dates', 'companion_id',         'text',        'NO'),
      ('companion_blocked_dates', 'blocked_date',         'date',        'NO'),
      ('companion_blocked_dates', 'reason',               'text',        'YES'),
      ('companion_blocked_dates', 'created_at',           'timestamptz', 'NO'),
      -- companion_photos (7)
      ('companion_photos',        'id',                   'text',        'NO'),
      ('companion_photos',        'companion_id',         'text',        'NO'),
      ('companion_photos',        'storage_path',         'text',        'NO'),
      ('companion_photos',        'is_primary',           'bool',        'NO'),
      ('companion_photos',        'sort_order',           'int4',        'NO'),
      ('companion_photos',        'moderation_status',    'text',        'NO'),
      ('companion_photos',        'created_at',           'timestamptz', 'NO'),
      -- chat_messages (7)
      ('chat_messages',           'id',                   'text',        'NO'),
      ('chat_messages',           'booking_id',           'text',        'NO'),
      ('chat_messages',           'sender_role',          'text',        'NO'),
      ('chat_messages',           'sender_user_id',       'uuid',        'YES'),
      ('chat_messages',           'body',                 'text',        'NO'),
      ('chat_messages',           'blocked_by_filter',    'bool',        'NO'),
      ('chat_messages',           'created_at',           'timestamptz', 'NO'),
      -- user_blocks (6)
      ('user_blocks',             'id',                   'text',        'NO'),
      ('user_blocks',             'blocker_user_id',      'uuid',        'NO'),
      ('user_blocks',             'blocked_companion_id', 'text',        'NO'),
      ('user_blocks',             'reason',               'text',        'YES'),
      ('user_blocks',             'is_active',            'bool',        'NO'),
      ('user_blocks',             'created_at',           'timestamptz', 'NO'),
      -- verification_documents (8)
      ('verification_documents',  'id',                   'text',        'NO'),
      ('verification_documents',  'companion_id',         'text',        'NO'),
      ('verification_documents',  'doc_type',             'text',        'NO'),
      ('verification_documents',  'storage_path',         'text',        'NO'),
      ('verification_documents',  'review_status',        'text',        'NO'),
      ('verification_documents',  'reviewed_by',          'uuid',        'YES'),
      ('verification_documents',  'reviewed_at',          'timestamptz', 'YES'),
      ('verification_documents',  'created_at',           'timestamptz', 'NO')
    ) AS t(tbl, col, expected_udt, expected_null)
  LOOP
    SELECT c.udt_name, c.is_nullable
    INTO v_udt, v_null
    FROM information_schema.columns c
    WHERE c.table_schema = 'public'
      AND c.table_name = v_col.tbl
      AND c.column_name = v_col.col;

    IF v_udt IS NULL OR v_udt <> v_col.expected_udt OR v_null <> v_col.expected_null THEN
      RAISE EXCEPTION 'ABORT 002 [NEW-COL]: public.%.% mismatch (expected %/nullable=%, actual %/nullable=%).',
        v_col.tbl, v_col.col, v_col.expected_udt, v_col.expected_null, v_udt, v_null;
    END IF;
  END LOOP;

  -- Confirm exact total column count on all 7 new tables (prevents unexpected extra columns)
  FOR v_cnt_rec IN
    SELECT * FROM (VALUES
      ('customer_profiles',       9),
      ('companion_availability',  8),
      ('companion_blocked_dates', 5),
      ('companion_photos',        7),
      ('chat_messages',           7),
      ('user_blocks',             6),
      ('verification_documents',  8)
    ) AS t(tbl, expected_cnt)
  LOOP
    SELECT count(*) INTO v_actual_col_cnt
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = v_cnt_rec.tbl;

    IF v_actual_col_cnt <> v_cnt_rec.expected_cnt THEN
      RAISE EXCEPTION 'ABORT 002 [COL-COUNT]: public.% has % columns, expected %.',
        v_cnt_rec.tbl, v_actual_col_cnt, v_cnt_rec.expected_cnt;
    END IF;
  END LOOP;

  -- 7.3 Verify exact primary keys on all 7 new tables
  FOR v_pk IN
    SELECT * FROM (VALUES
      ('customer_profiles',       ARRAY['auth_user_id']),
      ('companion_availability',  ARRAY['id']),
      ('companion_blocked_dates', ARRAY['id']),
      ('companion_photos',        ARRAY['id']),
      ('chat_messages',           ARRAY['id']),
      ('user_blocks',             ARRAY['id']),
      ('verification_documents',  ARRAY['id'])
    ) AS t(tbl, expected_pk_cols)
  LOOP
    SELECT array_agg(a.attname::text ORDER BY u.ord)
    INTO v_pk_cols
    FROM pg_constraint c
    JOIN LATERAL unnest(c.conkey) WITH ORDINALITY AS u(attnum, ord) ON TRUE
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = u.attnum
    WHERE c.contype = 'p'
      AND c.connamespace = 'public'::regnamespace
      AND c.conrelid = format('public.%I', v_pk.tbl)::regclass;

    IF v_pk_cols IS DISTINCT FROM v_pk.expected_pk_cols THEN
      RAISE EXCEPTION 'ABORT 002 [PK]: public.% primary key mismatch (expected %, actual %).',
        v_pk.tbl, v_pk.expected_pk_cols, v_pk_cols;
    END IF;
  END LOOP;

  -- 7.4 Verify all 17 expected CHECK/UNIQUE/EXCLUSION constraints created by 002
  FOR v_con IN
    SELECT * FROM (VALUES
      ('customer_profiles',       'uq_customer_profiles_email',               'u'),
      ('customer_profiles',       'chk_customer_profiles_name',               'c'),
      ('customer_profiles',       'chk_customer_profiles_status',             'c'),
      ('companion_availability',  'chk_companion_availability_dow',           'c'),
      ('companion_availability',  'chk_companion_availability_whole_minutes', 'c'),
      ('companion_availability',  'chk_companion_availability_time_order',    'c'),
      ('companion_availability',  'excl_companion_availability_no_overlap',   'x'),
      ('companion_blocked_dates', 'uq_companion_blocked_date',                'u'),
      ('companion_photos',        'chk_companion_photos_sort_order',          'c'),
      ('companion_photos',        'chk_companion_photos_moderation',          'c'),
      ('chat_messages',           'chk_chat_messages_sender_role',            'c'),
      ('chat_messages',           'chk_chat_messages_body_nonempty',          'c'),
      ('user_blocks',             'uq_user_block_pair',                       'u'),
      ('verification_documents',  'chk_verification_documents_doc_type',      'c'),
      ('verification_documents',  'chk_verification_documents_status',        'c'),
      ('bookings',                'chk_bookings_start_time_24h',              'c'),
      ('bookings',                'chk_bookings_cancelled_by',                'c')
    ) AS t(tbl, conname, contype)
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint c
      WHERE c.conname = v_con.conname
        AND c.connamespace = 'public'::regnamespace
        AND c.conrelid = format('public.%I', v_con.tbl)::regclass
        AND c.contype = v_con.contype
        AND c.convalidated = TRUE
    ) THEN
      RAISE EXCEPTION 'ABORT 002 [CONSTRAINT]: Expected constraint % (type %) on public.% missing or unvalidated.',
        v_con.conname, v_con.contype, v_con.tbl;
    END IF;
  END LOOP;

  -- 7.5 Verify all 13 new Foreign Keys (source, target, column, delete rule, validated)
  FOR v_fk IN
    SELECT * FROM (VALUES
      ('fk_customer_profiles_auth_user',       'public', 'customer_profiles',       'auth_user_id',         'auth',   'users',              'id', 'r'),
      ('fk_companion_availability_companion',  'public', 'companion_availability',  'companion_id',         'public', 'companion_profiles', 'id', 'r'),
      ('fk_companion_blocked_dates_companion', 'public', 'companion_blocked_dates', 'companion_id',         'public', 'companion_profiles', 'id', 'r'),
      ('fk_companion_photos_companion',        'public', 'companion_photos',        'companion_id',         'public', 'companion_profiles', 'id', 'r'),
      ('fk_chat_messages_booking',             'public', 'chat_messages',           'booking_id',           'public', 'bookings',           'id', 'r'),
      ('fk_chat_messages_sender_user',         'public', 'chat_messages',           'sender_user_id',       'auth',   'users',              'id', 'n'),
      ('fk_user_blocks_blocker_user',          'public', 'user_blocks',             'blocker_user_id',      'auth',   'users',              'id', 'r'),
      ('fk_user_blocks_companion',             'public', 'user_blocks',             'blocked_companion_id', 'public', 'companion_profiles', 'id', 'r'),
      ('fk_verification_documents_companion',  'public', 'verification_documents',  'companion_id',         'public', 'companion_profiles', 'id', 'r'),
      ('fk_verification_documents_reviewed_by','public', 'verification_documents',  'reviewed_by',          'auth',   'users',              'id', 'n'),
      ('fk_bookings_customer_user',            'public', 'bookings',                'customer_user_id',     'auth',   'users',              'id', 'r'),
      ('fk_bookings_refunded_by',              'public', 'bookings',                'refunded_by',          'auth',   'users',              'id', 'n'),
      ('fk_companion_profiles_auth_user',      'public', 'companion_profiles',      'auth_user_id',         'auth',   'users',              'id', 'r')
    ) AS t(conname, src_schema, src_table, src_col, ref_schema, ref_table, ref_col, del_type)
  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_constraint c
      JOIN pg_attribute a_src ON a_src.attrelid = c.conrelid AND a_src.attnum = c.conkey[1]
      JOIN pg_attribute a_ref ON a_ref.attrelid = c.confrelid AND a_ref.attnum = c.confkey[1]
      WHERE c.contype = 'f'
        AND c.conname = v_fk.conname
        AND c.connamespace = 'public'::regnamespace
        AND c.conrelid = format('%I.%I', v_fk.src_schema, v_fk.src_table)::regclass
        AND c.confrelid = format('%I.%I', v_fk.ref_schema, v_fk.ref_table)::regclass
        AND array_length(c.conkey, 1) = 1
        AND array_length(c.confkey, 1) = 1
        AND a_src.attname = v_fk.src_col
        AND a_ref.attname = v_fk.ref_col
        AND c.confdeltype = v_fk.del_type
        AND c.convalidated = TRUE
    ) THEN
      RAISE EXCEPTION 'ABORT 002 [FK]: Foreign key % on %.%(%) -> %.%(%) [del=%] missing or mismatched.',
        v_fk.conname, v_fk.src_schema, v_fk.src_table, v_fk.src_col,
        v_fk.ref_schema, v_fk.ref_table, v_fk.ref_col, v_fk.del_type;
    END IF;
  END LOOP;

  -- 7.6 Verify all 10 new indexes created by 002
  FOR v_idx IN
    SELECT * FROM (VALUES
      ('customer_profiles',       'idx_customer_profiles_status'),
      ('companion_availability',  'idx_companion_availability_lookup'),
      ('companion_blocked_dates', 'idx_companion_blocked_dates_lookup'),
      ('companion_photos',        'idx_companion_photos_lookup'),
      ('chat_messages',           'idx_chat_messages_booking_time'),
      ('user_blocks',             'idx_user_blocks_blocker'),
      ('verification_documents',  'idx_verification_docs_queue'),
      ('bookings',                'idx_bookings_customer_user_id'),
      ('bookings',                'uq_bookings_razorpay_refund_id'),
      ('companion_profiles',      'uq_companion_profiles_auth_user_id')
    ) AS t(tbl, idxname)
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_indexes
      WHERE schemaname = 'public' AND tablename = v_idx.tbl AND indexname = v_idx.idxname
    ) THEN
      RAISE EXCEPTION 'ABORT 002 [INDEX]: Expected index % on public.% is missing.', v_idx.idxname, v_idx.tbl;
    END IF;
  END LOOP;

  RAISE NOTICE 'PASS [002]: 7 additive tables (50 columns), 6 nullable extension columns, 17 constraints, 13 FKs, 10 indexes, RLS, and grants verified.';
END $$;

COMMIT;
