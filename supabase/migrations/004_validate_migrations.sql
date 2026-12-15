-- ============================================================================
-- VERYA Migration Validation Suite 004 (100% READ-ONLY PASS/FAIL ASSERTIONS)
-- SAFELY REPEATABLE. Verifies A1 through A8 against exact expected schema,
-- emits a complete structured PASS/FAIL summary report via RAISE NOTICE, and
-- raises an explicit FAIL EXCEPTION on any mismatch.
-- ============================================================================

DO $$
DECLARE
  v_tag CONSTANT TEXT := 'pre_002_baseline';
  v_rec RECORD;
  v_fk RECORD;
  v_con RECORD;
  v_pk RECORD;
  v_idx RECORD;
  v_pol RECORD;
  v_fn RECORD;
  v_seq RECORD;
  v_vw RECORD;
  v_acl RECORD;
  v_tbl TEXT;
  v_curr_rls BOOLEAN;
  v_curr_cnt INTEGER;
  v_curr_pk_digest TEXT;
  v_curr_content_digest TEXT;
  v_ins_pks TEXT;
  v_del_pks TEXT;
  v_mod_pks TEXT;
  v_null_check_cnt INTEGER;
  v_base_settings_cnt INTEGER;
  v_curr_settings_cnt INTEGER;
  v_extra_keys TEXT[];
  v_unapproved_keys TEXT[];
  v_approved_extra_cnt INTEGER;
  v_rls_off_tables TEXT;
  v_missing_tables TEXT;
  v_captured_at TIMESTAMPTZ;
  v_kyc_public BOOLEAN;
  v_storage_rls_off TEXT;
  v_bad_storage_policies TEXT;
  v_val_json JSONB;
  v_pk_cols TEXT[];
  v_venue_qual TEXT;
  v_fn_cnt INTEGER := 0;
  v_seq_cnt INTEGER := 0;
  v_vw_cnt INTEGER := 0;
  v_overlap_status TEXT := 'EXECUTED_PASS';
  v_003_status TEXT;
  v_report TEXT := E'\n================ VERYA 004 FINAL VALIDATION REPORT ================\n';
BEGIN
  -- ==========================================================================
  -- A1. Sealed baseline existence & append-only immutability
  -- ==========================================================================
  SELECT r.captured_at INTO v_captured_at
  FROM public.migration_baseline_runs r
  WHERE r.baseline_tag = v_tag
    AND r.run_kind = 'ORIGINAL_PRE_002'
    AND r.is_sealed = TRUE;

  IF v_captured_at IS NULL THEN
    RAISE EXCEPTION 'FAIL [A1-RUN]: Sealed ORIGINAL_PRE_002 baseline "%" is missing.', v_tag;
  END IF;

  SELECT count(*) INTO v_curr_cnt
  FROM public.migration_baselines
  WHERE baseline_tag = v_tag;

  IF v_curr_cnt <> 9 THEN
    RAISE EXCEPTION 'FAIL [A1-COUNT]: Expected 9 baseline rows for "%", found %.', v_tag, v_curr_cnt;
  END IF;

  BEGIN
    UPDATE public.migration_baselines SET row_count = row_count WHERE baseline_tag = v_tag;
    RAISE EXCEPTION 'FAIL [A1-IMMUTABLE-UPDATE]: UPDATE on migration_baselines was NOT blocked.';
  EXCEPTION
    WHEN OTHERS THEN
      IF SQLERRM NOT LIKE 'IMMUTABLE BASELINE:%' THEN RAISE; END IF;
  END;

  BEGIN
    DELETE FROM public.migration_baselines WHERE baseline_tag = v_tag;
    RAISE EXCEPTION 'FAIL [A1-IMMUTABLE-DELETE]: DELETE on migration_baselines was NOT blocked.';
  EXCEPTION
    WHEN OTHERS THEN
      IF SQLERRM NOT LIKE 'IMMUTABLE BASELINE:%' THEN RAISE; END IF;
  END;

  BEGIN
    TRUNCATE TABLE public.migration_baseline_rows;
    RAISE EXCEPTION 'FAIL [A1-IMMUTABLE-TRUNCATE]: TRUNCATE on migration_baseline_rows was NOT blocked.';
  EXCEPTION
    WHEN OTHERS THEN
      IF SQLERRM NOT LIKE 'IMMUTABLE BASELINE:%' THEN RAISE; END IF;
  END;

  IF v_captured_at < transaction_timestamp() THEN
    BEGIN
      INSERT INTO public.migration_baselines (
        baseline_tag, tablename, rls_enabled, row_count, captured_columns, pk_digest, content_digest
      ) VALUES (v_tag, '__tamper_probe', TRUE, 0, ARRAY['id'], '0', '0');
      RAISE EXCEPTION 'FAIL [A1-SEALED-INSERT]: Late INSERT into sealed baseline was NOT blocked.';
    EXCEPTION
      WHEN OTHERS THEN
        IF SQLERRM NOT LIKE 'IMMUTABLE BASELINE:%' THEN RAISE; END IF;
    END;
  END IF;

  v_report := v_report || 'PASS | A1 | Sealed ORIGINAL_PRE_002 baseline + UPDATE/DELETE/TRUNCATE/LATE-INSERT guards' || E'\n';

  -- ==========================================================================
  -- A2. Exact full-row content integrity of all 8 non-settings original tables
  -- ==========================================================================
  FOR v_rec IN
    SELECT tablename, rls_enabled, row_count, captured_columns, pk_digest, content_digest
    FROM public.migration_baselines
    WHERE baseline_tag = v_tag
      AND tablename <> 'system_settings'
    ORDER BY tablename
  LOOP
    SELECT t.rowsecurity INTO v_curr_rls
    FROM pg_tables t
    WHERE t.schemaname = 'public' AND t.tablename = v_rec.tablename;

    IF v_curr_rls IS DISTINCT FROM TRUE THEN
      RAISE EXCEPTION 'FAIL [A2-RLS]: Original table public.% has RLS disabled.', v_rec.tablename;
    END IF;

    EXECUTE format(
      $q$
      WITH live_rows AS (
        SELECT
          t.id::text AS record_pk,
          public.verya_canonical_row_sha256(to_jsonb(t), $1) AS row_sha256
        FROM public.%1$I t
      )
      SELECT
        count(*)::int,
        pg_catalog.encode(
          pg_catalog.sha256(
            pg_catalog.convert_to(COALESCE(string_agg(record_pk, ',' ORDER BY record_pk COLLATE "C"), 'EMPTY_TABLE'), 'UTF8')
          ),
          'hex'
        ),
        pg_catalog.encode(
          pg_catalog.sha256(
            pg_catalog.convert_to(COALESCE(string_agg(record_pk || ':' || row_sha256, E'\n' ORDER BY record_pk COLLATE "C"), 'EMPTY_TABLE'), 'UTF8')
          ),
          'hex'
        )
      FROM live_rows
      $q$,
      v_rec.tablename
    ) INTO v_curr_cnt, v_curr_pk_digest, v_curr_content_digest USING v_rec.captured_columns;

    IF v_curr_cnt <> v_rec.row_count
       OR v_curr_pk_digest <> v_rec.pk_digest
       OR v_curr_content_digest <> v_rec.content_digest THEN
      EXECUTE format(
        $q$
        WITH live_rows AS (
          SELECT
            t.id::text AS record_pk,
            public.verya_canonical_row_sha256(to_jsonb(t), $1) AS row_sha256
          FROM public.%1$I t
        ),
        base_rows AS (
          SELECT record_pk, row_sha256
          FROM public.migration_baseline_rows
          WHERE baseline_tag = $2 AND tablename = $3
        )
        SELECT
          COALESCE(string_agg(l.record_pk, ', ' ORDER BY l.record_pk) FILTER (WHERE b.record_pk IS NULL), 'NONE'),
          COALESCE(string_agg(b.record_pk, ', ' ORDER BY b.record_pk) FILTER (WHERE l.record_pk IS NULL), 'NONE'),
          COALESCE(string_agg(l.record_pk, ', ' ORDER BY l.record_pk) FILTER (WHERE b.record_pk IS NOT NULL AND l.record_pk IS NOT NULL AND l.row_sha256 IS DISTINCT FROM b.row_sha256), 'NONE')
        FROM live_rows l
        FULL OUTER JOIN base_rows b ON b.record_pk = l.record_pk
        $q$,
        v_rec.tablename
      ) INTO v_ins_pks, v_del_pks, v_mod_pks USING v_rec.captured_columns, v_tag, v_rec.tablename;

      RAISE EXCEPTION 'FAIL [A2-CONTENT]: Original table public.% mutated vs baseline (rows % -> % | INSERTED=[%] | DELETED=[%] | MODIFIED=[%]).',
        v_rec.tablename, v_rec.row_count, v_curr_cnt, v_ins_pks, v_del_pks, v_mod_pks;
    END IF;
  END LOOP;

  SELECT count(*) INTO v_null_check_cnt
  FROM public.bookings b
  JOIN public.migration_baseline_rows r
    ON r.baseline_tag = v_tag AND r.tablename = 'bookings' AND r.record_pk = b.id
  WHERE b.customer_user_id IS NOT NULL
     OR b.razorpay_refund_id IS NOT NULL
     OR b.refunded_at IS NOT NULL
     OR b.refunded_by IS NOT NULL
     OR b.cancelled_by IS NOT NULL;

  IF v_null_check_cnt > 0 THEN
    RAISE EXCEPTION 'FAIL [A2-BOOKING-NEWCOLS]: % baseline booking row(s) had new columns silently populated.', v_null_check_cnt;
  END IF;

  SELECT count(*) INTO v_null_check_cnt
  FROM public.companion_profiles cp
  JOIN public.migration_baseline_rows r
    ON r.baseline_tag = v_tag AND r.tablename = 'companion_profiles' AND r.record_pk = cp.id
  WHERE cp.auth_user_id IS NOT NULL;

  IF v_null_check_cnt > 0 THEN
    RAISE EXCEPTION 'FAIL [A2-COMP-NEWCOLS]: % baseline companion_profiles row(s) had auth_user_id silently populated.', v_null_check_cnt;
  END IF;

  v_report := v_report || 'PASS | A2 | All 8 original non-settings tables match exact baseline row counts & SHA-256 content hashes' || E'\n';

  -- ==========================================================================
  -- A3. Exact public.system_settings validation & 003 draft disabled checks
  -- ==========================================================================
  SELECT count(*) INTO v_base_settings_cnt
  FROM public.migration_baseline_settings
  WHERE baseline_tag = v_tag;

  SELECT count(*) INTO v_curr_settings_cnt
  FROM public.system_settings;

  FOR v_rec IN
    SELECT setting_key, setting_value, value_sha256
    FROM public.migration_baseline_settings
    WHERE baseline_tag = v_tag
    ORDER BY setting_key
  LOOP
    SELECT s.value INTO v_val_json
    FROM public.system_settings s
    WHERE s.key = v_rec.setting_key;

    IF v_val_json IS NULL THEN
      RAISE EXCEPTION 'FAIL [A3-MISSING-KEY]: Original system_settings key "%" was deleted.', v_rec.setting_key;
    END IF;

    IF v_val_json IS DISTINCT FROM v_rec.setting_value
       OR pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(v_val_json::text, 'UTF8')), 'hex') <> v_rec.value_sha256 THEN
      RAISE EXCEPTION 'FAIL [A3-MODIFIED-KEY]: Original system_settings key "%" value was modified.', v_rec.setting_key;
    END IF;
  END LOOP;

  SELECT COALESCE(array_agg(s.key ORDER BY s.key), ARRAY[]::text[])
  INTO v_extra_keys
  FROM public.system_settings s
  WHERE NOT EXISTS (
    SELECT 1 FROM public.migration_baseline_settings b
    WHERE b.baseline_tag = v_tag AND b.setting_key = s.key
  );

  SELECT COALESCE(array_agg(k ORDER BY k), ARRAY[]::text[])
  INTO v_unapproved_keys
  FROM unnest(v_extra_keys) AS k
  WHERE k NOT IN (
    'marketplace_cities',
    'marketplace_categories',
    'pricing_guardrails',
    'ranking_config',
    'platform_flags'
  );

  IF array_length(v_unapproved_keys, 1) IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL [A3-UNAPPROVED-KEYS]: Unexpected system_settings key(s) added: %.', v_unapproved_keys;
  END IF;

  v_approved_extra_cnt := COALESCE(array_length(v_extra_keys, 1), 0);

  IF v_approved_extra_cnt NOT IN (0, 5) THEN
    RAISE EXCEPTION 'FAIL [A3-PARTIAL-003]: Expected 0 (003 not run) or 5 (complete 003) approved draft keys, found % (%).',
      v_approved_extra_cnt, v_extra_keys;
  END IF;

  IF v_curr_settings_cnt <> v_base_settings_cnt + v_approved_extra_cnt THEN
    RAISE EXCEPTION 'FAIL [A3-COUNT]: system_settings count mismatch (expected %, found %).',
      v_base_settings_cnt + v_approved_extra_cnt, v_curr_settings_cnt;
  END IF;

  IF v_approved_extra_cnt = 5 THEN
    IF EXISTS (
      SELECT 1 FROM public.system_settings
      WHERE key = ANY(v_extra_keys)
        AND COALESCE(value ->> 'approvalStatus', '') <> 'PENDING_OWNER_APPROVAL'
    ) THEN
      RAISE EXCEPTION 'FAIL [A3-APPROVAL-STATUS]: All 5 draft settings keys must carry approvalStatus = PENDING_OWNER_APPROVAL.';
    END IF;

    IF (SELECT value ->> 'enabled' FROM public.system_settings WHERE key = 'ranking_config') IS DISTINCT FROM 'false'
       OR (SELECT value ->> 'visibleInProduction' FROM public.system_settings WHERE key = 'ranking_config') IS DISTINCT FROM 'false'
       OR (SELECT value -> 'weights' FROM public.system_settings WHERE key = 'ranking_config') IS DISTINCT FROM 'null'::jsonb THEN
      RAISE EXCEPTION 'FAIL [A3-RANKING]: ranking_config must remain disabled with null weights until explicitly approved.';
    END IF;

    IF (SELECT value ->> 'extensionsActive' FROM public.system_settings WHERE key = 'platform_flags') IS DISTINCT FROM 'false'
       OR (SELECT value ->> 'rankingVisibleInProduction' FROM public.system_settings WHERE key = 'platform_flags') IS DISTINCT FROM 'false' THEN
      RAISE EXCEPTION 'FAIL [A3-FLAGS]: platform_flags must keep extensionsActive & rankingVisibleInProduction = false.';
    END IF;

    IF (SELECT value ->> 'enforced' FROM public.system_settings WHERE key = 'pricing_guardrails') IS DISTINCT FROM 'false'
       OR (SELECT value -> 'tiers' FROM public.system_settings WHERE key = 'pricing_guardrails') IS DISTINCT FROM '{}'::jsonb THEN
      RAISE EXCEPTION 'FAIL [A3-GUARDRAILS]: pricing_guardrails must remain unenforced with empty tiers until approved.';
    END IF;

    IF (SELECT value -> 'items' FROM public.system_settings WHERE key = 'marketplace_cities') IS DISTINCT FROM '[]'::jsonb
       OR (SELECT value -> 'items' FROM public.system_settings WHERE key = 'marketplace_categories') IS DISTINCT FROM '[]'::jsonb THEN
      RAISE EXCEPTION 'FAIL [A3-DRAFT-ITEMS]: marketplace_cities & marketplace_categories draft items must remain empty until approved.';
    END IF;

    v_003_status := '003_PRESENT_ALL_5_DRAFT_DISABLED';
  ELSE
    v_003_status := '003_NOT_RUN_ORIGINAL_KEYS_ONLY';
  END IF;

  v_report := v_report || 'PASS | A3 | Original system_settings exact match (' || v_003_status || ')' || E'\n';

  -- ==========================================================================
  -- A4. Expected 20 tables in schema public & RLS enabled on all public tables
  -- ==========================================================================
  SELECT string_agg(expected.tbl, ', ' ORDER BY expected.tbl)
  INTO v_missing_tables
  FROM unnest(ARRAY[
    'approved_venues', 'audit_logs', 'booking_events', 'bookings',
    'companion_profiles', 'payouts', 'reviews', 'safety_incidents', 'system_settings',
    'customer_profiles', 'companion_availability', 'companion_blocked_dates',
    'companion_photos', 'chat_messages', 'user_blocks', 'verification_documents',
    'migration_baseline_runs', 'migration_baselines',
    'migration_baseline_rows', 'migration_baseline_settings'
  ]) AS expected(tbl)
  LEFT JOIN pg_tables t ON t.schemaname = 'public' AND t.tablename = expected.tbl
  WHERE t.tablename IS NULL;

  IF v_missing_tables IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL [A4-TABLES]: Missing expected public table(s): [%].', v_missing_tables;
  END IF;

  SELECT string_agg(tablename, ', ' ORDER BY tablename)
  INTO v_rls_off_tables
  FROM pg_tables
  WHERE schemaname = 'public' AND rowsecurity = FALSE;

  IF v_rls_off_tables IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL [A4-RLS]: Public table(s) with RLS disabled: [%].', v_rls_off_tables;
  END IF;

  v_report := v_report || 'PASS | A4 | All 20 expected public tables exist and every table in schema public has RLS enabled' || E'\n';

  -- ==========================================================================
  -- A5. Exact Foreign-Key Verification (all 22 FKs: 6 original + 13 v2 + 3 baseline)
  -- ==========================================================================
  FOR v_fk IN
    SELECT * FROM (VALUES
      -- 6 existing FKs
      ('fk_bookings_companion',                'public', 'bookings',                    'companion_id',         'public', 'companion_profiles',      'id',           'r'),
      ('fk_bookings_venue',                    'public', 'bookings',                    'venue_id',             'public', 'approved_venues',         'id',           'r'),
      ('fk_events_booking',                    'public', 'booking_events',              'booking_id',           'public', 'bookings',                'id',           'c'),
      ('fk_payouts_booking',                   'public', 'payouts',                     'booking_id',           'public', 'bookings',                'id',           'c'),
      ('fk_reviews_booking',                   'public', 'reviews',                     'booking_id',           'public', 'bookings',                'id',           'c'),
      ('fk_reviews_companion',                 'public', 'reviews',                     'companion_id',         'public', 'companion_profiles',      'id',           'c'),
      -- 13 additive v2 FKs
      ('fk_customer_profiles_auth_user',       'public', 'customer_profiles',           'auth_user_id',         'auth',   'users',                   'id',           'r'),
      ('fk_companion_availability_companion',  'public', 'companion_availability',      'companion_id',         'public', 'companion_profiles',      'id',           'r'),
      ('fk_companion_blocked_dates_companion', 'public', 'companion_blocked_dates',     'companion_id',         'public', 'companion_profiles',      'id',           'r'),
      ('fk_companion_photos_companion',        'public', 'companion_photos',            'companion_id',         'public', 'companion_profiles',      'id',           'r'),
      ('fk_chat_messages_booking',             'public', 'chat_messages',               'booking_id',           'public', 'bookings',                'id',           'r'),
      ('fk_chat_messages_sender_user',         'public', 'chat_messages',               'sender_user_id',       'auth',   'users',                   'id',           'n'),
      ('fk_user_blocks_blocker_user',          'public', 'user_blocks',                 'blocker_user_id',      'auth',   'users',                   'id',           'r'),
      ('fk_user_blocks_companion',             'public', 'user_blocks',                 'blocked_companion_id', 'public', 'companion_profiles',      'id',           'r'),
      ('fk_verification_documents_companion',  'public', 'verification_documents',      'companion_id',         'public', 'companion_profiles',      'id',           'r'),
      ('fk_verification_documents_reviewed_by','public', 'verification_documents',      'reviewed_by',          'auth',   'users',                   'id',           'n'),
      ('fk_bookings_customer_user',            'public', 'bookings',                    'customer_user_id',     'auth',   'users',                   'id',           'r'),
      ('fk_bookings_refunded_by',              'public', 'bookings',                    'refunded_by',          'auth',   'users',                   'id',           'n'),
      ('fk_companion_profiles_auth_user',      'public', 'companion_profiles',          'auth_user_id',         'auth',   'users',                   'id',           'r'),
      -- 3 baseline FKs
      ('fk_migration_baselines_run',           'public', 'migration_baselines',         'baseline_tag',         'public', 'migration_baseline_runs', 'baseline_tag', 'r'),
      ('fk_migration_baseline_rows_run',       'public', 'migration_baseline_rows',     'baseline_tag',         'public', 'migration_baseline_runs', 'baseline_tag', 'r'),
      ('fk_migration_baseline_settings_run',   'public', 'migration_baseline_settings', 'baseline_tag',         'public', 'migration_baseline_runs', 'baseline_tag', 'r')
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
      RAISE EXCEPTION 'FAIL [A5-FK]: Foreign key % on %.%(%) -> %.%(%) [del=%] missing or mismatched.',
        v_fk.conname, v_fk.src_schema, v_fk.src_table, v_fk.src_col,
        v_fk.ref_schema, v_fk.ref_table, v_fk.ref_col, v_fk.del_type;
    END IF;
  END LOOP;

  v_report := v_report || 'PASS | A5 | All 22 foreign keys verified (source, target, column, delete rule, convalidated=true)' || E'\n';

  -- ==========================================================================
  -- A6. Primary Keys, Table-Scoped Constraints, All 14 Indexes & Controlled
  --     Fixture Overlap Exclusion Proof
  -- ==========================================================================
  FOR v_pk IN
    SELECT * FROM (VALUES
      ('system_settings',             ARRAY['key']),
      ('approved_venues',             ARRAY['id']),
      ('companion_profiles',          ARRAY['id']),
      ('bookings',                    ARRAY['id']),
      ('booking_events',              ARRAY['id']),
      ('payouts',                     ARRAY['id']),
      ('reviews',                     ARRAY['id']),
      ('safety_incidents',            ARRAY['id']),
      ('audit_logs',                  ARRAY['id']),
      ('customer_profiles',           ARRAY['auth_user_id']),
      ('companion_availability',      ARRAY['id']),
      ('companion_blocked_dates',     ARRAY['id']),
      ('companion_photos',            ARRAY['id']),
      ('chat_messages',               ARRAY['id']),
      ('user_blocks',                 ARRAY['id']),
      ('verification_documents',      ARRAY['id']),
      ('migration_baseline_runs',     ARRAY['baseline_tag']),
      ('migration_baselines',         ARRAY['baseline_tag', 'tablename']),
      ('migration_baseline_rows',     ARRAY['baseline_tag', 'tablename', 'record_pk']),
      ('migration_baseline_settings', ARRAY['baseline_tag', 'setting_key'])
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
      RAISE EXCEPTION 'FAIL [A6-PK]: Primary key mismatch on public.% (expected %, actual %).',
        v_pk.tbl, v_pk.expected_pk_cols, v_pk_cols;
    END IF;
  END LOOP;

  FOR v_con IN
    SELECT * FROM (VALUES
      -- Existing core table checks
      ('bookings',                'bookings_duration_positive',               'c'),
      ('bookings',                'bookings_amounts_nonnegative',             'c'),
      ('bookings',                'chk_bookings_start_time_24h',              'c'),
      ('bookings',                'chk_bookings_cancelled_by',                'c'),
      ('reviews',                 'reviews_rating_range',                     'c'),
      -- Baseline table checks
      ('migration_baseline_runs', 'chk_migration_baseline_runs_kind',         'c'),
      ('migration_baseline_runs', 'chk_migration_baseline_runs_sealed',       'c'),
      ('migration_baselines',     'chk_migration_baselines_row_count',        'c'),
      -- 7 new additive table checks, uniques & overlap exclusion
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
      ('verification_documents',  'chk_verification_documents_status',        'c')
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
      RAISE EXCEPTION 'FAIL [A6-CONSTRAINT]: Expected constraint % (type %) on public.% missing or unvalidated.',
        v_con.conname, v_con.contype, v_con.tbl;
    END IF;
  END LOOP;

  FOR v_idx IN
    SELECT * FROM (VALUES
      ('bookings',                'idx_bookings_slot_lookup'),
      ('bookings',                'idx_bookings_razorpay_order'),
      ('booking_events',          'idx_booking_events_booking_id'),
      ('customer_profiles',       'idx_customer_profiles_status'),
      ('companion_availability',  'idx_companion_availability_lookup'),
      ('companion_blocked_dates', 'idx_companion_blocked_dates_lookup'),
      ('companion_photos',        'idx_companion_photos_lookup'),
      ('chat_messages',           'idx_chat_messages_booking_time'),
      ('user_blocks',             'idx_user_blocks_blocker'),
      ('verification_documents',  'idx_verification_docs_queue'),
      ('bookings',                'idx_bookings_customer_user_id'),
      ('bookings',                'uq_bookings_razorpay_refund_id'),
      ('companion_profiles',      'uq_companion_profiles_auth_user_id'),
      ('migration_baseline_runs', 'uq_migration_baseline_runs_original')
    ) AS t(tbl, idxname)
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_indexes
      WHERE schemaname = 'public'
        AND tablename = v_idx.tbl
        AND indexname = v_idx.idxname
    ) THEN
      RAISE EXCEPTION 'FAIL [A6-INDEX]: Expected index % on public.% is missing.', v_idx.idxname, v_idx.tbl;
    END IF;
  END LOOP;

  -- Live overlap exclusion proof using a controlled disposable fixture (works even on empty tables;
  -- rolled back cleanly via subtransaction; explicitly reports if skipped due to active 005 freeze)
  IF EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'trg_rollback_freeze_iud_companion_availability'
      AND tgrelid = 'public.companion_availability'::regclass
      AND NOT tgisinternal
      AND tgenabled = 'O'
  ) THEN
    v_overlap_status := 'SKIPPED_005_FREEZE_ACTIVE';
  ELSE
    BEGIN
      INSERT INTO public.companion_profiles (
        id, slug, name, age_group, gender, locality, tier, hourly_rate_paise,
        bio, boundaries, kyc_ref, avatar_initials, avatar_bg
      ) VALUES (
        '__val_comp_a6', '__val-comp-a6', 'Validation Fixture', '25', 'Other',
        'Gurugram', 'Comfort', 99900, 'Fixture', 'Fixture', 'KYC-FIX', 'VF', '#111318'
      );

      INSERT INTO public.companion_availability (id, companion_id, day_of_week, start_time, end_time, is_active)
      VALUES ('__val_slot_1', '__val_comp_a6', 1, '10:00', '12:00', TRUE);

      -- Adjacent [12:00, 14:00) MUST succeed
      INSERT INTO public.companion_availability (id, companion_id, day_of_week, start_time, end_time, is_active)
      VALUES ('__val_slot_adj', '__val_comp_a6', 1, '12:00', '14:00', TRUE);

      -- Overlapping [11:00, 13:00) MUST raise exclusion_violation
      BEGIN
        INSERT INTO public.companion_availability (id, companion_id, day_of_week, start_time, end_time, is_active)
        VALUES ('__val_slot_ovl', '__val_comp_a6', 1, '11:00', '13:00', TRUE);
        RAISE EXCEPTION 'FAIL [A6-OVERLAP]: Overlapping availability slot was NOT blocked.';
      EXCEPTION
        WHEN exclusion_violation THEN
          NULL;
      END;

      RAISE EXCEPTION '__val_a6_cleanup';
    EXCEPTION
      WHEN OTHERS THEN
        IF SQLERRM <> '__val_a6_cleanup' THEN RAISE; END IF;
    END;
  END IF;

  v_report := v_report || 'PASS | A6 | 20 PKs, 23 constraints, 14 indexes verified; overlap exclusion=' || v_overlap_status || E'\n';

  -- ==========================================================================
  -- A7. Role-Aware RLS Policy Verification across schema public
  -- ==========================================================================
  SELECT p.qual INTO v_venue_qual
  FROM pg_policies p
  WHERE p.schemaname = 'public'
    AND p.tablename = 'approved_venues'
    AND p.policyname = 'public_read_active_venues'
    AND p.cmd = 'SELECT'
    AND p.permissive = 'PERMISSIVE'
    AND (SELECT array_agg(r ORDER BY r) FROM unnest(p.roles) AS r) = ARRAY['anon', 'authenticated']::name[];

  IF v_venue_qual IS NULL OR COALESCE(v_venue_qual, '') NOT ILIKE '%active%' THEN
    RAISE EXCEPTION 'FAIL [A7-VENUE-POLICY]: public_read_active_venues (SELECT for anon, authenticated checking active) on public.approved_venues is missing or misconfigured (qual=%).', v_venue_qual;
  END IF;

  FOR v_pol IN
    SELECT tablename, policyname, permissive, roles, cmd, qual, with_check
    FROM pg_policies
    WHERE schemaname = 'public'
      AND NOT (tablename = 'approved_venues' AND policyname = 'public_read_active_venues')
    ORDER BY tablename, policyname
  LOOP
    RAISE NOTICE 'POLICY AUDIT: public.% -> "%" (cmd=%, roles=%, permissive=%, qual=%, with_check=%)',
      v_pol.tablename, v_pol.policyname, v_pol.cmd, v_pol.roles, v_pol.permissive, v_pol.qual, v_pol.with_check;

    IF v_pol.tablename IN (
      'audit_logs', 'booking_events', 'bookings', 'companion_profiles',
      'payouts', 'reviews', 'safety_incidents', 'system_settings',
      'customer_profiles', 'companion_availability', 'companion_blocked_dates',
      'companion_photos', 'chat_messages', 'user_blocks', 'verification_documents',
      'migration_baseline_runs', 'migration_baselines',
      'migration_baseline_rows', 'migration_baseline_settings'
    ) THEN
      RAISE EXCEPTION 'FAIL [A7-LOCKED-POLICY]: Unexpected client RLS policy "%" (roles=%, cmd=%) found on server-only locked table public.%.',
        v_pol.policyname, v_pol.roles, v_pol.cmd, v_pol.tablename;
    END IF;

    IF v_pol.tablename = 'approved_venues' AND v_pol.cmd <> 'SELECT' THEN
      RAISE EXCEPTION 'FAIL [A7-VENUE-WRITE]: Non-SELECT policy "%" (cmd=%, roles=%) found on public.approved_venues.',
        v_pol.policyname, v_pol.cmd, v_pol.roles;
    END IF;
  END LOOP;

  v_report := v_report || 'PASS | A7 | Exact RLS policy posture verified (approved_venues SELECT only; 19 locked tables have 0 client policies)' || E'\n';

  -- ==========================================================================
  -- A8. Database Access Security: Roles, Grants, Default ACLs, Functions/RPC,
  --     Sequences, Views, and Supabase Storage Policies
  -- ==========================================================================
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon' AND rolsuper = FALSE AND rolbypassrls = FALSE)
     OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated' AND rolsuper = FALSE AND rolbypassrls = FALSE)
     OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    RAISE EXCEPTION 'FAIL [A8-ROLES]: Expected Supabase roles (anon/authenticated with rolbypassrls=false, service_role) failed verification.';
  END IF;

  IF NOT has_table_privilege('anon', 'public.approved_venues', 'SELECT')
     OR NOT has_table_privilege('authenticated', 'public.approved_venues', 'SELECT') THEN
    RAISE EXCEPTION 'FAIL [A8-VENUE-GRANT]: anon/authenticated lost SELECT grant on public.approved_venues.';
  END IF;

  FOREACH v_tbl IN ARRAY ARRAY[
    'approved_venues', 'audit_logs', 'booking_events', 'bookings',
    'companion_profiles', 'payouts', 'reviews', 'safety_incidents', 'system_settings',
    'customer_profiles', 'companion_availability', 'companion_blocked_dates',
    'companion_photos', 'chat_messages', 'user_blocks', 'verification_documents',
    'migration_baseline_runs', 'migration_baselines',
    'migration_baseline_rows', 'migration_baseline_settings'
  ]
  LOOP
    IF has_table_privilege('public', format('public.%I', v_tbl), 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER') THEN
      RAISE EXCEPTION 'FAIL [A8-PUBLIC-GRANT]: Pseudo-role PUBLIC retains table grant on public.%.', v_tbl;
    END IF;

    IF has_table_privilege('anon', format('public.%I', v_tbl), 'INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
       OR has_table_privilege('authenticated', format('public.%I', v_tbl), 'INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER') THEN
      RAISE EXCEPTION 'FAIL [A8-CLIENT-WRITE]: anon or authenticated retains non-SELECT grant on public.%.', v_tbl;
    END IF;

    IF v_tbl <> 'approved_venues' AND (
         has_table_privilege('anon', format('public.%I', v_tbl), 'SELECT')
         OR has_table_privilege('authenticated', format('public.%I', v_tbl), 'SELECT')
       ) THEN
      RAISE EXCEPTION 'FAIL [A8-CLIENT-READ]: anon or authenticated retains direct SELECT grant on locked table public.%.', v_tbl;
    END IF;

    IF has_table_privilege('service_role', format('public.%I', v_tbl), 'TRUNCATE') THEN
      RAISE EXCEPTION 'FAIL [A8-SERVICE-TRUNCATE]: service_role retains TRUNCATE grant on public.%.', v_tbl;
    END IF;
  END LOOP;

  FOREACH v_tbl IN ARRAY ARRAY[
    'migration_baseline_runs', 'migration_baselines',
    'migration_baseline_rows', 'migration_baseline_settings'
  ]
  LOOP
    IF NOT has_table_privilege('service_role', format('public.%I', v_tbl), 'SELECT')
       OR has_table_privilege('service_role', format('public.%I', v_tbl), 'INSERT, UPDATE, DELETE, TRUNCATE') THEN
      RAISE EXCEPTION 'FAIL [A8-BASELINE-GRANT]: service_role grants on baseline table public.% must be SELECT-only.', v_tbl;
    END IF;
  END LOOP;

  -- Report default privileges in public (advisory notice for Supabase default ACLs)
  FOR v_acl IN
    SELECT r.rolname, d.defaclobjtype, d.defaclacl::text AS acl_txt
    FROM pg_default_acl d
    JOIN pg_roles r ON r.oid = d.defaclrole
    JOIN pg_namespace n ON n.oid = d.defaclnamespace
    WHERE n.nspname = 'public'
      AND (d.defaclacl::text ILIKE '%anon=%' OR d.defaclacl::text ILIKE '%authenticated=%')
  LOOP
    RAISE NOTICE 'ADVISORY [A8-DEFAULT-ACL]: Default ACL on schema public by "%" (type=%) grants anon/authenticated on FUTURE objects: %. Explicit REVOKE remains mandatory in every future migration.',
      v_acl.rolname, v_acl.defaclobjtype, v_acl.acl_txt;
  END LOOP;

  -- Verify required helper/trigger functions exist and ZERO public functions expose client RPC EXECUTE
  FOREACH v_tbl IN ARRAY ARRAY[
    'verya_canonical_row_sha256',
    'verya_baseline_block_mutation',
    'verya_baseline_block_late_insert'
  ]
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_proc
      WHERE pronamespace = 'public'::regnamespace AND proname = v_tbl
    ) THEN
      RAISE EXCEPTION 'FAIL [A8-FN-MISSING]: Expected function public.% is missing.', v_tbl;
    END IF;
  END LOOP;

  FOR v_fn IN
    SELECT
      p.oid,
      p.proname,
      pg_get_function_identity_arguments(p.oid) AS args,
      p.prosecdef
    FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
    ORDER BY p.proname
  LOOP
    v_fn_cnt := v_fn_cnt + 1;

    IF v_fn.prosecdef IS TRUE THEN
      RAISE EXCEPTION 'FAIL [A8-FN-SECDEF]: Function public.%(%) uses SECURITY DEFINER without explicit approval.',
        v_fn.proname, v_fn.args;
    END IF;

    IF has_function_privilege('public', v_fn.oid, 'EXECUTE')
       OR has_function_privilege('anon', v_fn.oid, 'EXECUTE')
       OR has_function_privilege('authenticated', v_fn.oid, 'EXECUTE') THEN
      RAISE EXCEPTION 'FAIL [A8-RPC-EXEC]: Function public.%(%) exposes EXECUTE to PUBLIC/anon/authenticated via PostgREST RPC.',
        v_fn.proname, v_fn.args;
    END IF;
  END LOOP;

  -- Verify sequences in schema public
  FOR v_seq IN
    SELECT sequencename
    FROM pg_sequences
    WHERE schemaname = 'public'
    ORDER BY sequencename
  LOOP
    v_seq_cnt := v_seq_cnt + 1;
    IF has_sequence_privilege('public', format('public.%I', v_seq.sequencename), 'USAGE, SELECT, UPDATE')
       OR has_sequence_privilege('anon', format('public.%I', v_seq.sequencename), 'USAGE, SELECT, UPDATE')
       OR has_sequence_privilege('authenticated', format('public.%I', v_seq.sequencename), 'USAGE, SELECT, UPDATE') THEN
      RAISE EXCEPTION 'FAIL [A8-SEQ-GRANT]: Sequence public.% exposes grants to PUBLIC/anon/authenticated.', v_seq.sequencename;
    END IF;
  END LOOP;

  -- Verify views & materialized views in schema public
  FOR v_vw IN
    SELECT viewname AS relname, 'view' AS kind FROM pg_views WHERE schemaname = 'public'
    UNION ALL
    SELECT matviewname AS relname, 'matview' AS kind FROM pg_matviews WHERE schemaname = 'public'
    ORDER BY relname
  LOOP
    v_vw_cnt := v_vw_cnt + 1;
    IF has_table_privilege('public', format('public.%I', v_vw.relname), 'SELECT')
       OR has_table_privilege('anon', format('public.%I', v_vw.relname), 'SELECT')
       OR has_table_privilege('authenticated', format('public.%I', v_vw.relname), 'SELECT') THEN
      RAISE EXCEPTION 'FAIL [A8-VIEW-GRANT]: Unapproved % public.% grants SELECT to PUBLIC/anon/authenticated.',
        v_vw.kind, v_vw.relname;
    END IF;
  END LOOP;

  -- Verify Supabase Storage RLS, private kyc-documents bucket, and object policies
  IF to_regclass('storage.buckets') IS NOT NULL AND to_regclass('storage.objects') IS NOT NULL THEN
    SELECT string_agg(tablename, ', ' ORDER BY tablename)
    INTO v_storage_rls_off
    FROM pg_tables
    WHERE schemaname = 'storage'
      AND tablename IN ('buckets', 'objects')
      AND rowsecurity = FALSE;

    IF v_storage_rls_off IS NOT NULL THEN
      RAISE EXCEPTION 'FAIL [A8-STORAGE-RLS]: Storage table(s) have RLS disabled: [%].', v_storage_rls_off;
    END IF;

    SELECT b.public INTO v_kyc_public
    FROM storage.buckets b
    WHERE b.id = 'kyc-documents' OR b.name = 'kyc-documents'
    LIMIT 1;

    IF v_kyc_public IS TRUE THEN
      RAISE EXCEPTION 'FAIL [A8-STORAGE-KYC]: Storage bucket "kyc-documents" MUST have public = FALSE.';
    END IF;

    SELECT string_agg(policyname, ', ' ORDER BY policyname)
    INTO v_bad_storage_policies
    FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND (
        ((roles && ARRAY['anon', 'public']::name[])
          AND (COALESCE(qual, '') ILIKE '%kyc-documents%' OR COALESCE(with_check, '') ILIKE '%kyc-documents%'))
        OR ((roles && ARRAY['anon', 'public']::name[])
          AND cmd IN ('INSERT', 'UPDATE', 'DELETE', 'ALL')
          AND (COALESCE(qual, '') ILIKE '%companion-photos%' OR COALESCE(with_check, '') ILIKE '%companion-photos%'))
      );

    IF v_bad_storage_policies IS NOT NULL THEN
      RAISE EXCEPTION 'FAIL [A8-STORAGE-POLICY]: Unsafe anon/public storage.objects policy detected: [%].', v_bad_storage_policies;
    END IF;
  END IF;

  v_report := v_report || format(
    'PASS | A8 | Roles, 20-table grants, %s public function(s), %s sequence(s), %s view(s), and Storage policies verified',
    v_fn_cnt, v_seq_cnt, v_vw_cnt
  ) || E'\n';
  v_report := v_report || '==================================================================' || E'\n';
  v_report := v_report || 'OVERALL RESULT: PASS (ALL 8 ASSERTION GROUPS A1-A8 PASSED)' || E'\n';
  v_report := v_report || '==================================================================';

  RAISE NOTICE '%', v_report;
END $$;

-- Read-only tabular summary snapshot (runs only if all A1-A8 assertions above PASS)
SELECT
  t.tablename,
  t.rowsecurity AS rls_enabled,
  has_table_privilege('anon', format('public.%I', t.tablename), 'SELECT') AS anon_select,
  has_table_privilege('anon', format('public.%I', t.tablename), 'INSERT, UPDATE, DELETE, TRUNCATE') AS anon_write,
  has_table_privilege('service_role', format('public.%I', t.tablename), 'TRUNCATE') AS service_truncate,
  (SELECT count(*) FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = t.tablename) AS rls_policy_count,
  (SELECT count(*) FROM pg_constraint c WHERE c.connamespace = 'public'::regnamespace AND c.conrelid = format('public.%I', t.tablename)::regclass) AS constraint_count,
  (SELECT count(*) FROM pg_indexes i WHERE i.schemaname = 'public' AND i.tablename = t.tablename) AS index_count
FROM pg_tables t
WHERE t.schemaname = 'public'
ORDER BY t.tablename;
