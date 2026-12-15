-- ============================================================================
-- VERYA Non-Destructive Soft Rollback 005 (SAFELY REPEATABLE)
-- ZERO DROP, ZERO TRUNCATE, ZERO destructive ALTER.
--
-- Scope & Behaviour:
--   1. Freezes writes (INSERT, UPDATE, DELETE, TRUNCATE) on all 7 additive
--      tables ONLY; leaves existing bookings & companion_profiles writable for
--      in-flight Razorpay webhooks and emergency Admin actions unless frozen
--      under a separately approved maintenance window.
--   2. Handles optional 003 settings explicitly:
--        - If all 5 keys from 003 exist: updates platform_flags & ranking_config,
--          asserts ROW_COUNT = 1 for each, and re-verifies disabled JSON state.
--        - If 0/5 keys from 003 exist: explicitly skips 003 update (NO silent
--          zero-row UPDATE) and records SETTINGS_003_ABSENT in audit_logs.
--        - If 1..4 keys exist (partial/inconsistent state): ABORTS atomically.
--   3. Tests INSERT, UPDATE, DELETE, and TRUNCATE on ALL 7 target tables (28
--      probes total) with zero silent skips when tables are empty.
--   4. Proves via pre/post SHA-256 content hashes that 0 user rows were
--      deleted or modified on any of the 7 additive tables.
-- ============================================================================

BEGIN;

-- 1. Create freeze trigger function (statement-level; fires before FK checks)
CREATE OR REPLACE FUNCTION public.verya_block_writes_during_rollback()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  RAISE EXCEPTION 'ROLLBACK FREEZE: % blocked on public.% while VERYA v2 soft rollback is active. Existing rows remain preserved for export and recovery.',
    TG_OP, TG_TABLE_NAME;
END;
$$;

REVOKE ALL ON FUNCTION public.verya_block_writes_during_rollback()
  FROM PUBLIC, anon, authenticated;

-- 2. Execute pre-hash, explicit 003 handling, trigger install, 28 probes & post-hash
DO $$
DECLARE
  v_tables CONSTANT TEXT[] := ARRAY[
    'customer_profiles',
    'companion_availability',
    'companion_blocked_dates',
    'companion_photos',
    'chat_messages',
    'user_blocks',
    'verification_documents'
  ];
  v_tbl TEXT;
  v_pk_col TEXT;
  v_rel REGCLASS;
  v_mut_trg TEXT;
  v_trc_trg TEXT;
  v_enabled CHAR(1);
  v_fn REGPROCEDURE;
  v_cols TEXT[];
  v_cnt INTEGER;
  v_digest TEXT;
  v_post_cnt INTEGER;
  v_post_digest TEXT;
  v_pre_counts JSONB := '{}'::jsonb;
  v_pre_digests JSONB := '{}'::jsonb;
  v_003_cnt INTEGER;
  v_upd_rows INTEGER;
  v_settings_state TEXT;
  v_global_bookings_enabled TEXT;
  v_probe_sql TEXT;
BEGIN
  -- Step 2.1: Verify all 7 additive tables exist & record pre-rollback row counts + hashes
  FOREACH v_tbl IN ARRAY v_tables
  LOOP
    v_rel := to_regclass(format('public.%I', v_tbl));
    IF v_rel IS NULL THEN
      RAISE EXCEPTION 'ABORT 005: Expected additive table public.% does not exist.', v_tbl;
    END IF;

    v_pk_col := CASE WHEN v_tbl = 'customer_profiles' THEN 'auth_user_id' ELSE 'id' END;

    SELECT array_agg(c.column_name::text ORDER BY c.ordinal_position)
    INTO v_cols
    FROM information_schema.columns c
    WHERE c.table_schema = 'public' AND c.table_name = v_tbl;

    EXECUTE format(
      $q$
      SELECT
        count(*)::int,
        pg_catalog.encode(
          pg_catalog.sha256(
            pg_catalog.convert_to(
              COALESCE(
                string_agg(
                  t.%1$I::text || ':' || public.verya_canonical_row_sha256(to_jsonb(t), $1),
                  E'\n' ORDER BY t.%1$I::text COLLATE "C"
                ),
                'EMPTY_TABLE'
              ),
              'UTF8'
            )
          ),
          'hex'
        )
      FROM public.%2$I t
      $q$,
      v_pk_col, v_tbl
    ) INTO v_cnt, v_digest USING v_cols;

    v_pre_counts  := jsonb_set(v_pre_counts,  ARRAY[v_tbl], to_jsonb(v_cnt),    true);
    v_pre_digests := jsonb_set(v_pre_digests, ARRAY[v_tbl], to_jsonb(v_digest), true);
  END LOOP;

  -- Step 2.2: Explicit handling of optional 003 settings (NEVER silently succeed on 0 rows)
  SELECT count(*) INTO v_003_cnt
  FROM public.system_settings
  WHERE key IN (
    'marketplace_cities',
    'marketplace_categories',
    'pricing_guardrails',
    'ranking_config',
    'platform_flags'
  );

  IF v_003_cnt = 5 THEN
    UPDATE public.system_settings
    SET
      value = jsonb_set(
        jsonb_set(
          jsonb_set(
            jsonb_set(value, '{extensionsActive}', 'false'::jsonb, true),
            '{rankingVisibleInProduction}', 'false'::jsonb, true
          ),
          '{maintenanceMode}', 'true'::jsonb, true
        ),
        '{rollbackFrozen}', 'true'::jsonb, true
      ),
      updated_at = NOW()
    WHERE key = 'platform_flags';

    GET DIAGNOSTICS v_upd_rows = ROW_COUNT;
    IF v_upd_rows <> 1 THEN
      RAISE EXCEPTION 'ABORT 005: Expected 1 row updated for platform_flags, got %.', v_upd_rows;
    END IF;

    UPDATE public.system_settings
    SET
      value = jsonb_set(
        jsonb_set(value, '{enabled}', 'false'::jsonb, true),
        '{visibleInProduction}', 'false'::jsonb, true
      ),
      updated_at = NOW()
    WHERE key = 'ranking_config';

    GET DIAGNOSTICS v_upd_rows = ROW_COUNT;
    IF v_upd_rows <> 1 THEN
      RAISE EXCEPTION 'ABORT 005: Expected 1 row updated for ranking_config, got %.', v_upd_rows;
    END IF;

    -- Re-verify persisted disabled JSON state
    IF (SELECT value ->> 'rollbackFrozen' FROM public.system_settings WHERE key = 'platform_flags') IS DISTINCT FROM 'true'
       OR (SELECT value ->> 'maintenanceMode' FROM public.system_settings WHERE key = 'platform_flags') IS DISTINCT FROM 'true'
       OR (SELECT value ->> 'extensionsActive' FROM public.system_settings WHERE key = 'platform_flags') IS DISTINCT FROM 'false'
       OR (SELECT value ->> 'rankingVisibleInProduction' FROM public.system_settings WHERE key = 'platform_flags') IS DISTINCT FROM 'false'
       OR (SELECT value ->> 'enabled' FROM public.system_settings WHERE key = 'ranking_config') IS DISTINCT FROM 'false'
       OR (SELECT value ->> 'visibleInProduction' FROM public.system_settings WHERE key = 'ranking_config') IS DISTINCT FROM 'false' THEN
      RAISE EXCEPTION 'ABORT 005: Post-update settings verification failed on platform_flags/ranking_config.';
    END IF;

    v_settings_state := 'SETTINGS_003_FROZEN';
  ELSIF v_003_cnt = 0 THEN
    v_settings_state := 'SETTINGS_003_ABSENT';
    RAISE NOTICE 'INFO [005-SETTINGS]: Optional migration 003 was not executed (0/5 draft keys present). Skipping 003 settings update intentionally; recorded as SETTINGS_003_ABSENT.';
  ELSE
    RAISE EXCEPTION 'ABORT 005: Inconsistent optional 003 settings state (%/5 keys present). Resolve public.system_settings before running 005.', v_003_cnt;
  END IF;

  SELECT value ->> 'bookingsEnabled' INTO v_global_bookings_enabled
  FROM public.system_settings WHERE key = 'global_config';

  RAISE NOTICE 'INFO [005-GLOBAL-CONFIG]: Existing global_config was intentionally left unmodified (bookingsEnabled=%). Pause bookings via Admin or Vercel edge gate as required.',
    COALESCE(v_global_bookings_enabled, 'NULL');

  -- Step 2.3: Attach or re-enable IUD & TRUNCATE freeze triggers on all 7 tables
  FOREACH v_tbl IN ARRAY v_tables
  LOOP
    v_rel := format('public.%I', v_tbl)::regclass;
    v_mut_trg := 'trg_rollback_freeze_iud_' || v_tbl;
    v_trc_trg := 'trg_rollback_freeze_trunc_' || v_tbl;

    IF NOT EXISTS (
      SELECT 1 FROM pg_trigger
      WHERE tgname = v_mut_trg AND tgrelid = v_rel AND NOT tgisinternal
    ) THEN
      EXECUTE format(
        'CREATE TRIGGER %I BEFORE INSERT OR UPDATE OR DELETE ON public.%I FOR EACH STATEMENT EXECUTE FUNCTION public.verya_block_writes_during_rollback();',
        v_mut_trg, v_tbl
      );
    ELSE
      EXECUTE format('ALTER TABLE public.%I ENABLE TRIGGER %I;', v_tbl, v_mut_trg);
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM pg_trigger
      WHERE tgname = v_trc_trg AND tgrelid = v_rel AND NOT tgisinternal
    ) THEN
      EXECUTE format(
        'CREATE TRIGGER %I BEFORE TRUNCATE ON public.%I FOR EACH STATEMENT EXECUTE FUNCTION public.verya_block_writes_during_rollback();',
        v_trc_trg, v_tbl
      );
    ELSE
      EXECUTE format('ALTER TABLE public.%I ENABLE TRIGGER %I;', v_tbl, v_trc_trg);
    END IF;

    SELECT tgenabled, tgfoid::regprocedure INTO v_enabled, v_fn
    FROM pg_trigger
    WHERE tgname = v_mut_trg AND tgrelid = v_rel AND NOT tgisinternal;
    IF v_enabled IS DISTINCT FROM 'O' OR v_fn IS DISTINCT FROM 'public.verya_block_writes_during_rollback()'::regprocedure THEN
      RAISE EXCEPTION 'ABORT 005: Freeze trigger % on public.% state/function mismatch (state=%, fn=%).', v_mut_trg, v_tbl, v_enabled, v_fn;
    END IF;

    SELECT tgenabled, tgfoid::regprocedure INTO v_enabled, v_fn
    FROM pg_trigger
    WHERE tgname = v_trc_trg AND tgrelid = v_rel AND NOT tgisinternal;
    IF v_enabled IS DISTINCT FROM 'O' OR v_fn IS DISTINCT FROM 'public.verya_block_writes_during_rollback()'::regprocedure THEN
      RAISE EXCEPTION 'ABORT 005: Truncate trigger % on public.% state/function mismatch (state=%, fn=%).', v_trc_trg, v_tbl, v_enabled, v_fn;
    END IF;
  END LOOP;

  -- Step 2.4: Test INSERT, UPDATE, DELETE, and TRUNCATE on ALL 7 target tables (28 probes; 0 silent skips)
  FOREACH v_tbl IN ARRAY v_tables
  LOOP
    -- INSERT probe (statement-level BEFORE INSERT trigger fires before FK checks)
    v_probe_sql := CASE v_tbl
      WHEN 'customer_profiles' THEN
        $$INSERT INTO public.customer_profiles (auth_user_id, full_name, email) VALUES ('00000000-0000-4000-8000-00000000f005'::uuid, 'Freeze Probe', 'freeze.005@example.invalid');$$
      WHEN 'companion_availability' THEN
        $$INSERT INTO public.companion_availability (id, companion_id, day_of_week, start_time, end_time) VALUES ('__rb_ins_005', '__rb_comp_005', 1, '10:00', '12:00');$$
      WHEN 'companion_blocked_dates' THEN
        $$INSERT INTO public.companion_blocked_dates (id, companion_id, blocked_date, reason) VALUES ('__rb_ins_005', '__rb_comp_005', DATE '2099-12-30', 'freeze_probe');$$
      WHEN 'companion_photos' THEN
        $$INSERT INTO public.companion_photos (id, companion_id, storage_path) VALUES ('__rb_ins_005', '__rb_comp_005', 'companion-photos/probe.webp');$$
      WHEN 'chat_messages' THEN
        $$INSERT INTO public.chat_messages (id, booking_id, sender_role, body) VALUES ('__rb_ins_005', '__rb_bk_005', 'SYSTEM', 'freeze_probe');$$
      WHEN 'user_blocks' THEN
        $$INSERT INTO public.user_blocks (id, blocker_user_id, blocked_companion_id) VALUES ('__rb_ins_005', '00000000-0000-4000-8000-00000000f005'::uuid, '__rb_comp_005');$$
      WHEN 'verification_documents' THEN
        $$INSERT INTO public.verification_documents (id, companion_id, doc_type, storage_path) VALUES ('__rb_ins_005', '__rb_comp_005', 'GOVT_ID', 'kyc-documents/probe.pdf');$$
    END CASE;

    BEGIN
      EXECUTE v_probe_sql;
      RAISE EXCEPTION 'ABORT 005: INSERT probe was NOT blocked on public.%.', v_tbl;
    EXCEPTION
      WHEN OTHERS THEN
        IF SQLERRM NOT LIKE 'ROLLBACK FREEZE:%' THEN RAISE; END IF;
    END;

    -- UPDATE probe
    v_probe_sql := CASE v_tbl
      WHEN 'customer_profiles' THEN
        $$UPDATE public.customer_profiles SET full_name = 'Probe' WHERE auth_user_id = '00000000-0000-4000-8000-00000000f005'::uuid;$$
      WHEN 'companion_availability' THEN
        $$UPDATE public.companion_availability SET is_active = FALSE WHERE id = '__rb_nonexistent';$$
      WHEN 'companion_blocked_dates' THEN
        $$UPDATE public.companion_blocked_dates SET reason = 'Probe' WHERE id = '__rb_nonexistent';$$
      WHEN 'companion_photos' THEN
        $$UPDATE public.companion_photos SET sort_order = 1 WHERE id = '__rb_nonexistent';$$
      WHEN 'chat_messages' THEN
        $$UPDATE public.chat_messages SET body = 'Probe' WHERE id = '__rb_nonexistent';$$
      WHEN 'user_blocks' THEN
        $$UPDATE public.user_blocks SET is_active = FALSE WHERE id = '__rb_nonexistent';$$
      WHEN 'verification_documents' THEN
        $$UPDATE public.verification_documents SET review_status = 'REJECTED' WHERE id = '__rb_nonexistent';$$
    END CASE;

    BEGIN
      EXECUTE v_probe_sql;
      RAISE EXCEPTION 'ABORT 005: UPDATE probe was NOT blocked on public.%.', v_tbl;
    EXCEPTION
      WHEN OTHERS THEN
        IF SQLERRM NOT LIKE 'ROLLBACK FREEZE:%' THEN RAISE; END IF;
    END;

    -- DELETE probe
    v_probe_sql := CASE v_tbl
      WHEN 'customer_profiles' THEN
        $$DELETE FROM public.customer_profiles WHERE auth_user_id = '00000000-0000-4000-8000-00000000f005'::uuid;$$
      ELSE
        format('DELETE FROM public.%I WHERE id = ''__rb_nonexistent'';', v_tbl)
    END;

    BEGIN
      EXECUTE v_probe_sql;
      RAISE EXCEPTION 'ABORT 005: DELETE probe was NOT blocked on public.%.', v_tbl;
    EXCEPTION
      WHEN OTHERS THEN
        IF SQLERRM NOT LIKE 'ROLLBACK FREEZE:%' THEN RAISE; END IF;
    END;

    -- TRUNCATE probe
    BEGIN
      EXECUTE format('TRUNCATE TABLE public.%I;', v_tbl);
      RAISE EXCEPTION 'ABORT 005: TRUNCATE probe was NOT blocked on public.%.', v_tbl;
    EXCEPTION
      WHEN OTHERS THEN
        IF SQLERRM NOT LIKE 'ROLLBACK FREEZE:%' THEN RAISE; END IF;
    END;
  END LOOP;

  -- Step 2.5: Re-hash all 7 additive tables & prove 0 rows deleted or rewritten
  FOREACH v_tbl IN ARRAY v_tables
  LOOP
    v_pk_col := CASE WHEN v_tbl = 'customer_profiles' THEN 'auth_user_id' ELSE 'id' END;

    SELECT array_agg(c.column_name::text ORDER BY c.ordinal_position)
    INTO v_cols
    FROM information_schema.columns c
    WHERE c.table_schema = 'public' AND c.table_name = v_tbl;

    EXECUTE format(
      $q$
      SELECT
        count(*)::int,
        pg_catalog.encode(
          pg_catalog.sha256(
            pg_catalog.convert_to(
              COALESCE(
                string_agg(
                  t.%1$I::text || ':' || public.verya_canonical_row_sha256(to_jsonb(t), $1),
                  E'\n' ORDER BY t.%1$I::text COLLATE "C"
                ),
                'EMPTY_TABLE'
              ),
              'UTF8'
            )
          ),
          'hex'
        )
      FROM public.%2$I t
      $q$,
      v_pk_col, v_tbl
    ) INTO v_post_cnt, v_post_digest USING v_cols;

    IF v_post_cnt <> (v_pre_counts ->> v_tbl)::int
       OR v_post_digest <> (v_pre_digests ->> v_tbl) THEN
      RAISE EXCEPTION 'ABORT 005: Data integrity mismatch on public.% during rollback freeze.', v_tbl;
    END IF;
  END LOOP;

  -- Step 2.6: Append rollback event to public.audit_logs
  INSERT INTO public.audit_logs (id, actor, role, action, entity)
  VALUES (
    'LOG-RB-' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISSMS') || '-' || substr(md5(random()::text), 1, 6),
    current_user,
    'DB_OPERATOR',
    'V2_NON_DESTRUCTIVE_ROLLBACK_FREEZE',
    '7_v2_tables | ' || v_settings_state
  );

  RAISE NOTICE 'PASS [005]: 14 freeze triggers enabled, 28/28 INSERT/UPDATE/DELETE/TRUNCATE probes blocked, settings=% , and 0 user rows altered.', v_settings_state;
END $$;

COMMIT;
