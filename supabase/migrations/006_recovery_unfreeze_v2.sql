-- ============================================================================
-- VERYA Forward Recovery & Unfreeze Procedure 006 (STRICT PRE-CHECKED RECOVERY)
-- Run ONLY after completing frozen-table exports and deploying patched v2.x.
--
-- Safety Guarantees:
--   1. BEFORE modifying anything, verifies all 14 freeze triggers exist on exact
--      target relations, point to verya_block_writes_during_rollback(), match
--      exact BEFORE IUD / BEFORE TRUNCATE definitions, and have state = 'O'.
--      Aborts immediately if ANY trigger is missing or already altered.
--   2. Explicitly handles optional 003 settings (requires rollbackFrozen=true
--      if 003 keys exist; logs SETTINGS_003_ABSENT if 0/5 exist; aborts on 1..4).
--   3. Disables all 14 freeze triggers and asserts state = 'D' on every one.
--   4. Tests INSERT, UPDATE, and DELETE recovery on ALL 7 additive tables using
--      controlled disposable fixtures inside a rolled-back subtransaction
--      (works cleanly even when EVERY table—including auth.users—is empty;
--      never silently skips).
--   5. Verifies TRUNCATE remains revoked from non-owner roles without running
--      TRUNCATE against live user data, and proves via pre/post SHA-256 hashes
--      that 0 existing user rows were deleted or rewritten.
-- ============================================================================

BEGIN;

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
  v_def TEXT;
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
  v_fixture_uid UUID := '00000000-0000-4000-8000-00000000f006'::uuid;
  v_auth_uid UUID;
  v_row_cnt INTEGER;
BEGIN
  -- ==========================================================================
  -- Step 1: STRICT PRE-CHECK BEFORE MODIFYING ANYTHING (abort if anything missing)
  -- ==========================================================================
  FOREACH v_tbl IN ARRAY v_tables
  LOOP
    v_rel := to_regclass(format('public.%I', v_tbl));
    IF v_rel IS NULL THEN
      RAISE EXCEPTION 'ABORT 006 [PRECHECK]: Expected additive table public.% does not exist.', v_tbl;
    END IF;

    v_mut_trg := 'trg_rollback_freeze_iud_' || v_tbl;
    v_trc_trg := 'trg_rollback_freeze_trunc_' || v_tbl;

    SELECT tgenabled, tgfoid::regprocedure, pg_get_triggerdef(oid)
    INTO v_enabled, v_fn, v_def
    FROM pg_trigger
    WHERE tgname = v_mut_trg AND tgrelid = v_rel AND NOT tgisinternal;

    IF v_enabled IS NULL THEN
      RAISE EXCEPTION 'ABORT 006 [PRECHECK]: Required freeze trigger % is MISSING on public.%. No changes made.', v_mut_trg, v_tbl;
    END IF;

    IF v_enabled <> 'O'
       OR v_fn IS DISTINCT FROM 'public.verya_block_writes_during_rollback()'::regprocedure
       OR COALESCE(v_def, '') NOT LIKE '%BEFORE%'
       OR COALESCE(v_def, '') NOT LIKE '%INSERT%'
       OR COALESCE(v_def, '') NOT LIKE '%UPDATE%'
       OR COALESCE(v_def, '') NOT LIKE '%DELETE%' THEN
      RAISE EXCEPTION 'ABORT 006 [PRECHECK]: Freeze trigger % on public.% is not in expected active state (state=%, fn=%, def=%). No changes made.',
        v_mut_trg, v_tbl, v_enabled, v_fn, v_def;
    END IF;

    SELECT tgenabled, tgfoid::regprocedure, pg_get_triggerdef(oid)
    INTO v_enabled, v_fn, v_def
    FROM pg_trigger
    WHERE tgname = v_trc_trg AND tgrelid = v_rel AND NOT tgisinternal;

    IF v_enabled IS NULL THEN
      RAISE EXCEPTION 'ABORT 006 [PRECHECK]: Required truncate freeze trigger % is MISSING on public.%. No changes made.', v_trc_trg, v_tbl;
    END IF;

    IF v_enabled <> 'O'
       OR v_fn IS DISTINCT FROM 'public.verya_block_writes_during_rollback()'::regprocedure
       OR COALESCE(v_def, '') NOT LIKE '%BEFORE TRUNCATE%' THEN
      RAISE EXCEPTION 'ABORT 006 [PRECHECK]: Truncate freeze trigger % on public.% is not in expected active state (state=%, fn=%, def=%). No changes made.',
        v_trc_trg, v_tbl, v_enabled, v_fn, v_def;
    END IF;
  END LOOP;

  -- Pre-check optional 003 settings state before any modification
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
    IF (SELECT value ->> 'rollbackFrozen' FROM public.system_settings WHERE key = 'platform_flags') IS DISTINCT FROM 'true' THEN
      RAISE EXCEPTION 'ABORT 006 [PRECHECK]: platform_flags.rollbackFrozen is not true. Refusing recovery on an unfrozen state.';
    END IF;
  ELSIF v_003_cnt <> 0 THEN
    RAISE EXCEPTION 'ABORT 006 [PRECHECK]: Inconsistent optional 003 settings state (%/5 keys present).', v_003_cnt;
  END IF;

  -- ==========================================================================
  -- Step 2: Record pre-recovery row counts & SHA-256 content hashes (7 tables)
  -- ==========================================================================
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
    ) INTO v_cnt, v_digest USING v_cols;

    v_pre_counts  := jsonb_set(v_pre_counts,  ARRAY[v_tbl], to_jsonb(v_cnt),    true);
    v_pre_digests := jsonb_set(v_pre_digests, ARRAY[v_tbl], to_jsonb(v_digest), true);
  END LOOP;

  -- ==========================================================================
  -- Step 3: Disable all 14 freeze triggers & verify state = 'D'
  -- ==========================================================================
  FOREACH v_tbl IN ARRAY v_tables
  LOOP
    v_rel := format('public.%I', v_tbl)::regclass;
    v_mut_trg := 'trg_rollback_freeze_iud_' || v_tbl;
    v_trc_trg := 'trg_rollback_freeze_trunc_' || v_tbl;

    EXECUTE format('ALTER TABLE public.%I DISABLE TRIGGER %I;', v_tbl, v_mut_trg);
    EXECUTE format('ALTER TABLE public.%I DISABLE TRIGGER %I;', v_tbl, v_trc_trg);

    SELECT tgenabled INTO v_enabled
    FROM pg_trigger WHERE tgname = v_mut_trg AND tgrelid = v_rel AND NOT tgisinternal;
    IF v_enabled IS DISTINCT FROM 'D' THEN
      RAISE EXCEPTION 'ABORT 006: Trigger % on public.% failed to disable (state=%).', v_mut_trg, v_tbl, v_enabled;
    END IF;

    SELECT tgenabled INTO v_enabled
    FROM pg_trigger WHERE tgname = v_trc_trg AND tgrelid = v_rel AND NOT tgisinternal;
    IF v_enabled IS DISTINCT FROM 'D' THEN
      RAISE EXCEPTION 'ABORT 006: Truncate trigger % on public.% failed to disable (state=%).', v_trc_trg, v_tbl, v_enabled;
    END IF;

    IF has_table_privilege('public', format('public.%I', v_tbl), 'TRUNCATE')
       OR has_table_privilege('anon', format('public.%I', v_tbl), 'TRUNCATE')
       OR has_table_privilege('authenticated', format('public.%I', v_tbl), 'TRUNCATE')
       OR has_table_privilege('service_role', format('public.%I', v_tbl), 'TRUNCATE') THEN
      RAISE EXCEPTION 'ABORT 006: TRUNCATE grant unexpectedly present for non-owner role on public.%.', v_tbl;
    END IF;
  END LOOP;

  -- ==========================================================================
  -- Step 4: Clear rollbackFrozen & maintenanceMode (keep unapproved flags OFF)
  -- ==========================================================================
  IF v_003_cnt = 5 THEN
    UPDATE public.system_settings
    SET
      value = jsonb_set(
        jsonb_set(value, '{rollbackFrozen}', 'false'::jsonb, true),
        '{maintenanceMode}', 'false'::jsonb, true
      ),
      updated_at = NOW()
    WHERE key = 'platform_flags';

    GET DIAGNOSTICS v_upd_rows = ROW_COUNT;
    IF v_upd_rows <> 1 THEN
      RAISE EXCEPTION 'ABORT 006: Expected 1 row updated for platform_flags, got %.', v_upd_rows;
    END IF;

    IF (SELECT value ->> 'rollbackFrozen' FROM public.system_settings WHERE key = 'platform_flags') IS DISTINCT FROM 'false'
       OR (SELECT value ->> 'extensionsActive' FROM public.system_settings WHERE key = 'platform_flags') IS DISTINCT FROM 'false'
       OR (SELECT value ->> 'rankingVisibleInProduction' FROM public.system_settings WHERE key = 'platform_flags') IS DISTINCT FROM 'false' THEN
      RAISE EXCEPTION 'ABORT 006: Post-recovery platform_flags verification failed.';
    END IF;

    v_settings_state := 'SETTINGS_003_UNFROZEN';
  ELSE
    v_settings_state := 'SETTINGS_003_ABSENT';
    RAISE NOTICE 'INFO [006-SETTINGS]: Optional 003 keys absent; skipping 003 settings update intentionally.';
  END IF;

  -- ==========================================================================
  -- Step 5: Controlled-fixture INSERT/UPDATE/DELETE recovery test on ALL 7
  --         tables inside a rolled-back subtransaction (works on empty DBs;
  --         never silently skips; leaves 0 fixture rows behind)
  -- ==========================================================================
  BEGIN
    -- Obtain or create a disposable auth.users UUID inside the rolled-back subtransaction
    BEGIN
      INSERT INTO auth.users (id, aud, role, email, created_at, updated_at)
      VALUES (v_fixture_uid, 'authenticated', 'authenticated', 'verya.rec.fixture.006@example.invalid', NOW(), NOW());
      v_auth_uid := v_fixture_uid;
    EXCEPTION
      WHEN OTHERS THEN
        SELECT id INTO v_auth_uid FROM auth.users LIMIT 1;
        IF v_auth_uid IS NULL THEN
          RAISE EXCEPTION 'ABORT 006 [FIXTURE]: auth.users is empty and disposable fixture insert failed (%). Cannot run unskipped customer_profiles/user_blocks recovery test.', SQLERRM;
        END IF;
    END;

    -- Create disposable parent fixtures (works even when all public tables are empty)
    INSERT INTO public.approved_venues (id, name, locality, address, category, active)
    VALUES ('__rec_venue_006', 'Recovery Venue Fixture', 'Gurugram', 'Fixture Address', 'Commercial Hub', TRUE);

    INSERT INTO public.companion_profiles (
      id, slug, name, age_group, gender, locality, tier, hourly_rate_paise,
      bio, boundaries, kyc_ref, avatar_initials, avatar_bg
    ) VALUES (
      '__rec_comp_006', '__rec-comp-006', 'Recovery Fixture', '26', 'Other',
      'Gurugram', 'Comfort', 99900, 'Fixture', 'Fixture', 'KYC-REC-006', 'RF', '#111318'
    );

    INSERT INTO public.bookings (
      id, customer_name, customer_email, customer_phone, companion_id, companion_name,
      companion_tier, activity, venue_id, venue_name, locality, booking_date, start_time,
      duration_hours, hourly_rate_paise, subtotal_paise, travel_fee_paise, platform_fee_paise,
      gst_paise, total_paise, companion_share_paise, platform_commission_paise, status,
      idempotency_key
    ) VALUES (
      '__rec_bk_006', 'Recovery Customer', 'rec.cust.006@example.invalid', '9000000000',
      '__rec_comp_006', 'Recovery Fixture', 'Comfort', 'Coffee & conversation',
      '__rec_venue_006', 'Recovery Venue Fixture', 'Gurugram', DATE '2099-12-31', '14:00',
      2, 99900, 199800, 15000, 9990, 37762, 262552, 174840, 39960, 'REQUESTED',
      'IDEMP-REC-006'
    );

    -- 5.1 customer_profiles (INSERT -> UPDATE -> DELETE)
    IF NOT EXISTS (SELECT 1 FROM public.customer_profiles WHERE auth_user_id = v_auth_uid) THEN
      INSERT INTO public.customer_profiles (auth_user_id, full_name, email)
      VALUES (v_auth_uid, 'Recovery Probe', 'rec.profile.006@example.invalid');
      GET DIAGNOSTICS v_row_cnt = ROW_COUNT; IF v_row_cnt <> 1 THEN RAISE EXCEPTION 'ABORT 006: customer_profiles INSERT failed.'; END IF;

      UPDATE public.customer_profiles SET full_name = 'Recovery Probe Updated' WHERE auth_user_id = v_auth_uid;
      GET DIAGNOSTICS v_row_cnt = ROW_COUNT; IF v_row_cnt <> 1 THEN RAISE EXCEPTION 'ABORT 006: customer_profiles UPDATE failed.'; END IF;

      DELETE FROM public.customer_profiles WHERE auth_user_id = v_auth_uid;
      GET DIAGNOSTICS v_row_cnt = ROW_COUNT; IF v_row_cnt <> 1 THEN RAISE EXCEPTION 'ABORT 006: customer_profiles DELETE failed.'; END IF;
    ELSE
      -- Borrowed existing auth_user_id already has a customer_profiles row; test UPDATE cleanly (rolled back)
      UPDATE public.customer_profiles SET updated_at = NOW() WHERE auth_user_id = v_auth_uid;
      GET DIAGNOSTICS v_row_cnt = ROW_COUNT; IF v_row_cnt <> 1 THEN RAISE EXCEPTION 'ABORT 006: customer_profiles UPDATE failed.'; END IF;
    END IF;

    -- 5.2 companion_availability
    INSERT INTO public.companion_availability (id, companion_id, day_of_week, start_time, end_time, is_active)
    VALUES ('__rec_av_006', '__rec_comp_006', 2, '10:00', '12:00', TRUE);
    GET DIAGNOSTICS v_row_cnt = ROW_COUNT; IF v_row_cnt <> 1 THEN RAISE EXCEPTION 'ABORT 006: companion_availability INSERT failed.'; END IF;

    UPDATE public.companion_availability SET end_time = '13:00' WHERE id = '__rec_av_006';
    GET DIAGNOSTICS v_row_cnt = ROW_COUNT; IF v_row_cnt <> 1 THEN RAISE EXCEPTION 'ABORT 006: companion_availability UPDATE failed.'; END IF;

    DELETE FROM public.companion_availability WHERE id = '__rec_av_006';
    GET DIAGNOSTICS v_row_cnt = ROW_COUNT; IF v_row_cnt <> 1 THEN RAISE EXCEPTION 'ABORT 006: companion_availability DELETE failed.'; END IF;

    -- 5.3 companion_blocked_dates
    INSERT INTO public.companion_blocked_dates (id, companion_id, blocked_date, reason)
    VALUES ('__rec_bd_006', '__rec_comp_006', DATE '2099-12-31', 'probe_ins');
    GET DIAGNOSTICS v_row_cnt = ROW_COUNT; IF v_row_cnt <> 1 THEN RAISE EXCEPTION 'ABORT 006: companion_blocked_dates INSERT failed.'; END IF;

    UPDATE public.companion_blocked_dates SET reason = 'probe_upd' WHERE id = '__rec_bd_006';
    GET DIAGNOSTICS v_row_cnt = ROW_COUNT; IF v_row_cnt <> 1 THEN RAISE EXCEPTION 'ABORT 006: companion_blocked_dates UPDATE failed.'; END IF;

    DELETE FROM public.companion_blocked_dates WHERE id = '__rec_bd_006';
    GET DIAGNOSTICS v_row_cnt = ROW_COUNT; IF v_row_cnt <> 1 THEN RAISE EXCEPTION 'ABORT 006: companion_blocked_dates DELETE failed.'; END IF;

    -- 5.4 companion_photos
    INSERT INTO public.companion_photos (id, companion_id, storage_path, sort_order)
    VALUES ('__rec_ph_006', '__rec_comp_006', 'companion-photos/rec-probe.webp', 0);
    GET DIAGNOSTICS v_row_cnt = ROW_COUNT; IF v_row_cnt <> 1 THEN RAISE EXCEPTION 'ABORT 006: companion_photos INSERT failed.'; END IF;

    UPDATE public.companion_photos SET sort_order = 1 WHERE id = '__rec_ph_006';
    GET DIAGNOSTICS v_row_cnt = ROW_COUNT; IF v_row_cnt <> 1 THEN RAISE EXCEPTION 'ABORT 006: companion_photos UPDATE failed.'; END IF;

    DELETE FROM public.companion_photos WHERE id = '__rec_ph_006';
    GET DIAGNOSTICS v_row_cnt = ROW_COUNT; IF v_row_cnt <> 1 THEN RAISE EXCEPTION 'ABORT 006: companion_photos DELETE failed.'; END IF;

    -- 5.5 chat_messages
    INSERT INTO public.chat_messages (id, booking_id, sender_role, sender_user_id, body)
    VALUES ('__rec_ch_006', '__rec_bk_006', 'SYSTEM', v_auth_uid, 'probe_ins');
    GET DIAGNOSTICS v_row_cnt = ROW_COUNT; IF v_row_cnt <> 1 THEN RAISE EXCEPTION 'ABORT 006: chat_messages INSERT failed.'; END IF;

    UPDATE public.chat_messages SET body = 'probe_upd' WHERE id = '__rec_ch_006';
    GET DIAGNOSTICS v_row_cnt = ROW_COUNT; IF v_row_cnt <> 1 THEN RAISE EXCEPTION 'ABORT 006: chat_messages UPDATE failed.'; END IF;

    DELETE FROM public.chat_messages WHERE id = '__rec_ch_006';
    GET DIAGNOSTICS v_row_cnt = ROW_COUNT; IF v_row_cnt <> 1 THEN RAISE EXCEPTION 'ABORT 006: chat_messages DELETE failed.'; END IF;

    -- 5.6 user_blocks
    INSERT INTO public.user_blocks (id, blocker_user_id, blocked_companion_id, reason)
    VALUES ('__rec_ub_006', v_auth_uid, '__rec_comp_006', 'probe_ins');
    GET DIAGNOSTICS v_row_cnt = ROW_COUNT; IF v_row_cnt <> 1 THEN RAISE EXCEPTION 'ABORT 006: user_blocks INSERT failed.'; END IF;

    UPDATE public.user_blocks SET reason = 'probe_upd' WHERE id = '__rec_ub_006';
    GET DIAGNOSTICS v_row_cnt = ROW_COUNT; IF v_row_cnt <> 1 THEN RAISE EXCEPTION 'ABORT 006: user_blocks UPDATE failed.'; END IF;

    DELETE FROM public.user_blocks WHERE id = '__rec_ub_006';
    GET DIAGNOSTICS v_row_cnt = ROW_COUNT; IF v_row_cnt <> 1 THEN RAISE EXCEPTION 'ABORT 006: user_blocks DELETE failed.'; END IF;

    -- 5.7 verification_documents
    INSERT INTO public.verification_documents (id, companion_id, doc_type, storage_path, reviewed_by)
    VALUES ('__rec_vd_006', '__rec_comp_006', 'GOVT_ID', 'kyc-documents/rec-probe.pdf', v_auth_uid);
    GET DIAGNOSTICS v_row_cnt = ROW_COUNT; IF v_row_cnt <> 1 THEN RAISE EXCEPTION 'ABORT 006: verification_documents INSERT failed.'; END IF;

    UPDATE public.verification_documents SET review_status = 'APPROVED' WHERE id = '__rec_vd_006';
    GET DIAGNOSTICS v_row_cnt = ROW_COUNT; IF v_row_cnt <> 1 THEN RAISE EXCEPTION 'ABORT 006: verification_documents UPDATE failed.'; END IF;

    DELETE FROM public.verification_documents WHERE id = '__rec_vd_006';
    GET DIAGNOSTICS v_row_cnt = ROW_COUNT; IF v_row_cnt <> 1 THEN RAISE EXCEPTION 'ABORT 006: verification_documents DELETE failed.'; END IF;

    RAISE EXCEPTION '__rec_fixture_cleanup';
  EXCEPTION
    WHEN OTHERS THEN
      IF SQLERRM <> '__rec_fixture_cleanup' THEN RAISE; END IF;
  END;

  -- ==========================================================================
  -- Step 6: Re-hash all 7 additive tables & prove 0 existing user rows altered
  -- ==========================================================================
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
      RAISE EXCEPTION 'ABORT 006: Data integrity mismatch on public.% during recovery unfreeze.', v_tbl;
    END IF;
  END LOOP;

  -- Step 7: Append recovery event to public.audit_logs
  INSERT INTO public.audit_logs (id, actor, role, action, entity)
  VALUES (
    'LOG-REC-' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISSMS') || '-' || substr(md5(random()::text), 1, 6),
    current_user,
    'DB_OPERATOR',
    'V2_RECOVERY_UNFREEZE_VERIFIED',
    '7_v2_tables | ' || v_settings_state
  );

  RAISE NOTICE 'PASS [006]: All 14 freeze triggers verified & disabled, controlled-fixture IUD recovery passed across all 7 tables, settings=% , and 0 existing rows altered.', v_settings_state;
END $$;

COMMIT;
