-- ============================================================================
-- VERYA Preflight Audit 001a (100% READ-ONLY — SAFELY REPEATABLE)
-- Run BEFORE 001b and 002 in Supabase SQL Editor.
-- Contains ZERO write statements.
-- Part 1: Hard PASS/FAIL preflight gate (aborts with FAIL exception on any
--         missing column, type mismatch, or incompatible legacy data row so
--         execution cannot proceed to 001b or 002).
-- Part 2: Read-only diagnostic audit reports for system_settings, ownership,
--         RLS, roles, grants, default ACLs, policies, functions, sequences,
--         views, and Storage buckets/policies.
-- ============================================================================

-- PART 1: EXPLICIT READ-ONLY PASS/FAIL GATE (HALTS ON MISMATCH)
DO $$
DECLARE
  v_col RECORD;
  v_actual_udt TEXT;
  v_actual_null TEXT;
  v_missing_or_bad TEXT := '';
  v_schema_err_cnt INTEGER := 0;
  v_bad_start_time_cnt INTEGER;
  v_bad_booking_num_cnt INTEGER;
  v_bad_review_rating_cnt INTEGER;
  v_settings_collisions TEXT;
BEGIN
  -- Gate 1: Verify exact column names & PostgreSQL UDT types across all 9 existing tables
  FOR v_col IN
    SELECT * FROM (VALUES
      ('system_settings',    'key',                       'text'),
      ('system_settings',    'value',                     'jsonb'),
      ('system_settings',    'updated_at',                'timestamptz'),
      ('approved_venues',    'id',                        'text'),
      ('approved_venues',    'name',                      'text'),
      ('approved_venues',    'locality',                  'text'),
      ('approved_venues',    'address',                   'text'),
      ('approved_venues',    'category',                  'text'),
      ('approved_venues',    'active',                    'bool'),
      ('companion_profiles', 'id',                        'text'),
      ('companion_profiles', 'slug',                      'text'),
      ('companion_profiles', 'name',                      'text'),
      ('companion_profiles', 'age_group',                 'text'),
      ('companion_profiles', 'gender',                    'text'),
      ('companion_profiles', 'locality',                  'text'),
      ('companion_profiles', 'secondary_areas',           'jsonb'),
      ('companion_profiles', 'tier',                      'text'),
      ('companion_profiles', 'hourly_rate_paise',         'int4'),
      ('companion_profiles', 'languages',                 'jsonb'),
      ('companion_profiles', 'activities',                'jsonb'),
      ('companion_profiles', 'bio',                       'text'),
      ('companion_profiles', 'boundaries',                'text'),
      ('companion_profiles', 'kyc_ref',                   'text'),
      ('companion_profiles', 'id_verified',               'bool'),
      ('companion_profiles', 'interview_passed',          'bool'),
      ('companion_profiles', 'is_bookable',               'bool'),
      ('companion_profiles', 'status',                    'text'),
      ('companion_profiles', 'avatar_initials',           'text'),
      ('companion_profiles', 'avatar_bg',                 'text'),
      ('companion_profiles', 'created_at',                'timestamptz'),
      ('bookings',           'id',                        'text'),
      ('bookings',           'customer_name',             'text'),
      ('bookings',           'customer_email',            'text'),
      ('bookings',           'customer_phone',            'text'),
      ('bookings',           'companion_id',              'text'),
      ('bookings',           'companion_name',            'text'),
      ('bookings',           'companion_tier',            'text'),
      ('bookings',           'activity',                  'text'),
      ('bookings',           'venue_id',                  'text'),
      ('bookings',           'venue_name',                'text'),
      ('bookings',           'locality',                  'text'),
      ('bookings',           'booking_date',              'date'),
      ('bookings',           'start_time',                'text'),
      ('bookings',           'duration_hours',            'int4'),
      ('bookings',           'hourly_rate_paise',         'int4'),
      ('bookings',           'subtotal_paise',            'int4'),
      ('bookings',           'travel_fee_paise',          'int4'),
      ('bookings',           'platform_fee_paise',        'int4'),
      ('bookings',           'gst_paise',                 'int4'),
      ('bookings',           'total_paise',               'int4'),
      ('bookings',           'companion_share_paise',     'int4'),
      ('bookings',           'platform_commission_paise', 'int4'),
      ('bookings',           'status',                    'text'),
      ('bookings',           'idempotency_key',           'text'),
      ('bookings',           'payment_provider',          'text'),
      ('bookings',           'razorpay_order_id',         'text'),
      ('bookings',           'razorpay_payment_id',       'text'),
      ('bookings',           'refund_paise',              'int4'),
      ('bookings',           'reviewed',                  'bool'),
      ('bookings',           'created_at',                'timestamptz'),
      ('booking_events',     'id',                        'text'),
      ('booking_events',     'booking_id',                'text'),
      ('booking_events',     'event_type',                'text'),
      ('booking_events',     'actor_label',               'text'),
      ('booking_events',     'note',                      'text'),
      ('booking_events',     'created_at',                'timestamptz'),
      ('payouts',            'id',                        'text'),
      ('payouts',            'booking_id',                'text'),
      ('payouts',            'companion_name',            'text'),
      ('payouts',            'gross_base_paise',          'int4'),
      ('payouts',            'platform_commission_paise', 'int4'),
      ('payouts',            'travel_allowance_paise',    'int4'),
      ('payouts',            'net_payable_paise',         'int4'),
      ('payouts',            'status',                    'text'),
      ('payouts',            'created_at',                'timestamptz'),
      ('reviews',            'id',                        'text'),
      ('reviews',            'booking_id',                'text'),
      ('reviews',            'companion_id',              'text'),
      ('reviews',            'author_name',               'text'),
      ('reviews',            'activity',                  'text'),
      ('reviews',            'rating',                    'int4'),
      ('reviews',            'text',                      'text'),
      ('reviews',            'created_at',                'timestamptz'),
      ('safety_incidents',   'id',                        'text'),
      ('safety_incidents',   'booking_id',                'text'),
      ('safety_incidents',   'reporter',                  'text'),
      ('safety_incidents',   'severity',                  'text'),
      ('safety_incidents',   'category',                  'text'),
      ('safety_incidents',   'description',               'text'),
      ('safety_incidents',   'status',                    'text'),
      ('safety_incidents',   'created_at',                'timestamptz'),
      ('audit_logs',         'id',                        'text'),
      ('audit_logs',         'actor',                     'text'),
      ('audit_logs',         'role',                      'text'),
      ('audit_logs',         'action',                    'text'),
      ('audit_logs',         'entity',                    'text'),
      ('audit_logs',         'created_at',                'timestamptz')
    ) AS t(tbl, col, expected_udt)
  LOOP
    SELECT c.udt_name, c.is_nullable
    INTO v_actual_udt, v_actual_null
    FROM information_schema.columns c
    WHERE c.table_schema = 'public'
      AND c.table_name = v_col.tbl
      AND c.column_name = v_col.col;

    IF v_actual_udt IS NULL THEN
      v_schema_err_cnt := v_schema_err_cnt + 1;
      v_missing_or_bad := v_missing_or_bad || format('MISSING public.%s.%s (expected %s); ', v_col.tbl, v_col.col, v_col.expected_udt);
    ELSIF v_actual_udt <> v_col.expected_udt THEN
      v_schema_err_cnt := v_schema_err_cnt + 1;
      v_missing_or_bad := v_missing_or_bad || format('TYPE_MISMATCH public.%s.%s (expected %s, actual %s); ', v_col.tbl, v_col.col, v_col.expected_udt, v_actual_udt);
    END IF;
  END LOOP;

  IF v_schema_err_cnt > 0 THEN
    RAISE EXCEPTION 'FAIL [001a-SCHEMA]: % schema mismatch/missing-column error(s) detected. DO NOT PROCEED to 001b or 002. Details: %',
      v_schema_err_cnt, v_missing_or_bad;
  END IF;

  RAISE NOTICE 'PASS [001a-SCHEMA]: All 9 existing tables and all 94 expected columns match exact names and PostgreSQL UDT types.';

  -- Gate 2: Read-only legacy data compatibility check (executes only after Gate 1 passes)
  SELECT count(*) INTO v_bad_start_time_cnt
  FROM public.bookings
  WHERE start_time IS NULL
     OR start_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$';

  IF v_bad_start_time_cnt > 0 THEN
    RAISE EXCEPTION 'FAIL [001a-START-TIME]: % legacy booking row(s) have NULL or non-24h HH:MM start_time. DO NOT PROCEED to 002; remediate manually without silent rewrites.', v_bad_start_time_cnt;
  END IF;

  SELECT count(*) INTO v_bad_booking_num_cnt
  FROM public.bookings
  WHERE duration_hours IS NULL OR duration_hours <= 0
     OR total_paise IS NULL OR total_paise < 0
     OR refund_paise IS NULL OR refund_paise < 0;

  IF v_bad_booking_num_cnt > 0 THEN
    RAISE EXCEPTION 'FAIL [001a-BOOKING-NUMBERS]: % legacy booking row(s) violate positive duration or non-negative total_paise/refund_paise. DO NOT PROCEED.', v_bad_booking_num_cnt;
  END IF;

  SELECT count(*) INTO v_bad_review_rating_cnt
  FROM public.reviews
  WHERE rating IS NULL OR rating NOT BETWEEN 1 AND 5;

  IF v_bad_review_rating_cnt > 0 THEN
    RAISE EXCEPTION 'FAIL [001a-REVIEW-RATING]: % legacy review row(s) have rating outside 1..5. DO NOT PROCEED.', v_bad_review_rating_cnt;
  END IF;

  RAISE NOTICE 'PASS [001a-DATA]: 0 incompatible legacy rows across bookings.start_time, bookings numeric ranges, and reviews.rating.';

  -- Gate 3: Report any pre-existing collision with optional 003 draft keys
  SELECT string_agg(key, ', ' ORDER BY key)
  INTO v_settings_collisions
  FROM public.system_settings
  WHERE key IN (
    'marketplace_cities',
    'marketplace_categories',
    'pricing_guardrails',
    'ranking_config',
    'platform_flags'
  );

  IF v_settings_collisions IS NOT NULL THEN
    RAISE NOTICE 'WARN [001a-003-COLLISION]: Pre-existing system_settings key(s) collide with optional 003 draft keys: [%]. Optional 003 will abort unless resolved.', v_settings_collisions;
  ELSE
    RAISE NOTICE 'PASS [001a-003-COLLISION]: 0 collisions with optional 003 draft settings keys.';
  END IF;

  RAISE NOTICE '=== PREFLIGHT 001a GATE RESULT: PASS ===';
END $$;

-- PART 2: READ-ONLY DIAGNOSTIC AUDIT REPORTS

-- 1. Existing public.system_settings keys and full JSONB values
SELECT
  key,
  value,
  updated_at,
  (key IN (
    'marketplace_cities',
    'marketplace_categories',
    'pricing_guardrails',
    'ranking_config',
    'platform_flags'
  )) AS collides_with_003_draft_key,
  value ->> 'enabled' AS reported_enabled,
  value ->> 'extensionsActive' AS reported_extensions_active,
  value ->> 'bookingsEnabled' AS reported_bookings_enabled,
  value ->> 'approvalStatus' AS reported_approval_status
FROM public.system_settings
ORDER BY key;

-- 2. Table ownership, RLS enablement, and FORCE RLS status in schema public
SELECT
  t.tablename,
  t.tableowner,
  t.rowsecurity AS rls_enabled,
  c.relforcerowsecurity AS force_rls_enabled
FROM pg_tables t
JOIN pg_class c
  ON c.relname = t.tablename
 AND c.relnamespace = 'public'::regnamespace
WHERE t.schemaname = 'public'
ORDER BY t.tablename;

-- 3. Role attributes and RLS bypass inspection
SELECT
  rolname,
  rolsuper,
  rolbypassrls,
  rolcreaterole,
  rolcreatedb,
  rolcanlogin
FROM pg_roles
WHERE rolname IN ('anon', 'authenticated', 'service_role', 'authenticator', 'postgres')
ORDER BY rolname;

-- 4. Current table grants for anon, authenticated, service_role, and PUBLIC
SELECT
  table_name,
  grantee,
  string_agg(privilege_type, ', ' ORDER BY privilege_type) AS privileges
FROM information_schema.role_table_grants
WHERE table_schema = 'public'
  AND grantee IN ('anon', 'authenticated', 'service_role', 'PUBLIC')
GROUP BY table_name, grantee
ORDER BY table_name, grantee;

-- 5. Default privileges (pg_default_acl) affecting future objects in schema public
SELECT
  r.rolname AS grantor_role,
  COALESCE(n.nspname, '<GLOBAL>') AS schema_name,
  d.defaclobjtype AS object_type,
  d.defaclacl AS default_acl
FROM pg_default_acl d
JOIN pg_roles r ON r.oid = d.defaclrole
LEFT JOIN pg_namespace n ON n.oid = d.defaclnamespace
WHERE n.nspname = 'public' OR d.defaclnamespace = 0
ORDER BY r.rolname, schema_name, d.defaclobjtype;

-- 6. Existing RLS policies in schema public
SELECT
  tablename,
  policyname,
  permissive,
  roles,
  cmd,
  qual,
  with_check
FROM pg_policies
WHERE schemaname = 'public'
ORDER BY tablename, policyname;

-- 7. Functions, sequences, views & RPC execute grants in schema public
SELECT
  p.proname AS function_name,
  pg_get_function_identity_arguments(p.oid) AS args,
  p.prosecdef AS is_security_definer,
  has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_can_exec,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth_can_exec
FROM pg_proc p
WHERE p.pronamespace = 'public'::regnamespace
ORDER BY p.proname;

SELECT
  sequencename,
  sequenceowner,
  has_sequence_privilege('anon', format('public.%I', sequencename), 'USAGE, SELECT, UPDATE') AS anon_has_priv,
  has_sequence_privilege('authenticated', format('public.%I', sequencename), 'USAGE, SELECT, UPDATE') AS auth_has_priv
FROM pg_sequences
WHERE schemaname = 'public'
ORDER BY sequencename;

SELECT
  viewname,
  viewowner,
  has_table_privilege('anon', format('public.%I', viewname), 'SELECT') AS anon_can_select,
  has_table_privilege('authenticated', format('public.%I', viewname), 'SELECT') AS auth_can_select
FROM pg_views
WHERE schemaname = 'public'
ORDER BY viewname;

-- 8. Supabase Storage buckets & storage.objects/buckets RLS policies
SELECT
  id AS bucket_id,
  name AS bucket_name,
  public AS is_public_bucket,
  file_size_limit,
  allowed_mime_types,
  created_at
FROM storage.buckets
ORDER BY id;

SELECT
  tablename,
  policyname,
  permissive,
  roles,
  cmd,
  qual,
  with_check
FROM pg_policies
WHERE schemaname = 'storage'
  AND tablename IN ('buckets', 'objects')
ORDER BY tablename, policyname;
