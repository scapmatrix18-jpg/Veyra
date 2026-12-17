-- ============================================================================
-- VERYA Pre-Migration Baseline Capture 001b (STRICTLY ONE-TIME: ORIGINAL_PRE_002)
-- Run ONCE immediately after 001a_preflight_audit.sql passes and BEFORE 002.
-- Validates exact definitions of all 4 baseline tables (columns, PKs, CHECKs,
-- FKs, partial unique index, trigger definitions, ownership, RLS & grants),
-- blocks UPDATE/DELETE/TRUNCATE/LATE-INSERT, self-tests tamper detection,
-- and seals the one-time ORIGINAL_PRE_002 snapshot.
-- ============================================================================

BEGIN;

-- 1. Deterministic canonical row serialization + SHA-256 helper
CREATE OR REPLACE FUNCTION public.verya_canonical_row_sha256(
  p_row JSONB,
  p_columns TEXT[]
)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
STRICT
SET search_path = pg_catalog, public
AS $$
  SELECT pg_catalog.encode(
    pg_catalog.sha256(
      pg_catalog.convert_to(
        COALESCE(
          (
            SELECT pg_catalog.string_agg(
              col
              || '='
              || COALESCE(pg_catalog.jsonb_typeof(p_row -> col), 'missing')
              || ':'
              || COALESCE((p_row -> col)::text, 'NULL'),
              pg_catalog.chr(31)
              ORDER BY col COLLATE "C"
            )
            FROM pg_catalog.unnest(p_columns) AS col
          ),
          ''
        ),
        'UTF8'
      )
    ),
    'hex'
  );
$$;

REVOKE ALL ON FUNCTION public.verya_canonical_row_sha256(JSONB, TEXT[])
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verya_canonical_row_sha256(JSONB, TEXT[])
  TO service_role;

-- 2. Baseline tables (IF NOT EXISTS — verified strictly in Steps 6 and 9)
CREATE TABLE IF NOT EXISTS public.migration_baseline_runs (
  baseline_tag TEXT PRIMARY KEY,
  run_kind TEXT NOT NULL,
  is_sealed BOOLEAN NOT NULL DEFAULT TRUE,
  captured_by TEXT NOT NULL DEFAULT current_user,
  captured_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_migration_baseline_runs_kind
    CHECK (run_kind IN ('ORIGINAL_PRE_002', 'SUBSEQUENT_CHECKPOINT')),
  CONSTRAINT chk_migration_baseline_runs_sealed
    CHECK (is_sealed = TRUE)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_migration_baseline_runs_original
  ON public.migration_baseline_runs (run_kind)
  WHERE (run_kind = 'ORIGINAL_PRE_002');

CREATE TABLE IF NOT EXISTS public.migration_baselines (
  baseline_tag TEXT NOT NULL,
  tablename TEXT NOT NULL,
  rls_enabled BOOLEAN NOT NULL,
  row_count INTEGER NOT NULL,
  captured_columns TEXT[] NOT NULL,
  pk_digest TEXT NOT NULL,
  content_digest TEXT NOT NULL,
  captured_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (baseline_tag, tablename),
  CONSTRAINT chk_migration_baselines_row_count CHECK (row_count >= 0),
  CONSTRAINT fk_migration_baselines_run
    FOREIGN KEY (baseline_tag) REFERENCES public.migration_baseline_runs(baseline_tag) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS public.migration_baseline_rows (
  baseline_tag TEXT NOT NULL,
  tablename TEXT NOT NULL,
  record_pk TEXT NOT NULL,
  row_sha256 TEXT NOT NULL,
  captured_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (baseline_tag, tablename, record_pk),
  CONSTRAINT fk_migration_baseline_rows_run
    FOREIGN KEY (baseline_tag) REFERENCES public.migration_baseline_runs(baseline_tag) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS public.migration_baseline_settings (
  baseline_tag TEXT NOT NULL,
  setting_key TEXT NOT NULL,
  setting_value JSONB NOT NULL,
  value_sha256 TEXT NOT NULL,
  captured_updated_at TIMESTAMPTZ,
  captured_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (baseline_tag, setting_key),
  CONSTRAINT fk_migration_baseline_settings_run
    FOREIGN KEY (baseline_tag) REFERENCES public.migration_baseline_runs(baseline_tag) ON DELETE RESTRICT
);

-- 3. Append-only trigger functions (blocks UPDATE, DELETE, TRUNCATE & late INSERT)
CREATE OR REPLACE FUNCTION public.verya_baseline_block_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  RAISE EXCEPTION 'IMMUTABLE BASELINE: % is forbidden on public.% (baseline tables are strictly append-only).',
    TG_OP, TG_TABLE_NAME;
END;
$$;

CREATE OR REPLACE FUNCTION public.verya_baseline_block_late_insert()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_captured_at TIMESTAMPTZ;
BEGIN
  SELECT r.captured_at INTO v_captured_at
  FROM public.migration_baseline_runs r
  WHERE r.baseline_tag = NEW.baseline_tag;

  IF v_captured_at IS NULL THEN
    RAISE EXCEPTION 'IMMUTABLE BASELINE: Unknown baseline_tag "%".', NEW.baseline_tag;
  END IF;

  IF v_captured_at < transaction_timestamp() THEN
    RAISE EXCEPTION 'IMMUTABLE BASELINE: Baseline "%" is already sealed (captured at %) and rejects further inserts.',
      NEW.baseline_tag, v_captured_at;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.verya_baseline_block_mutation()
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.verya_baseline_block_late_insert()
  FROM PUBLIC, anon, authenticated;

-- 4. Attach UPDATE/DELETE/TRUNCATE and late-INSERT triggers (scoped by tgname + tgrelid)
DO $$
DECLARE
  v_tbl TEXT;
  v_rel REGCLASS;
  v_mut_trg TEXT;
  v_trc_trg TEXT;
  v_ins_trg TEXT;
BEGIN
  FOREACH v_tbl IN ARRAY ARRAY[
    'migration_baseline_runs',
    'migration_baselines',
    'migration_baseline_rows',
    'migration_baseline_settings'
  ]
  LOOP
    v_rel := format('public.%I', v_tbl)::regclass;
    v_mut_trg := 'trg_immutable_mut_' || v_tbl;
    v_trc_trg := 'trg_immutable_trunc_' || v_tbl;

    IF NOT EXISTS (
      SELECT 1 FROM pg_trigger
      WHERE tgname = v_mut_trg AND tgrelid = v_rel AND NOT tgisinternal
    ) THEN
      EXECUTE format(
        'CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON public.%I FOR EACH STATEMENT EXECUTE FUNCTION public.verya_baseline_block_mutation();',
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
        'CREATE TRIGGER %I BEFORE TRUNCATE ON public.%I FOR EACH STATEMENT EXECUTE FUNCTION public.verya_baseline_block_mutation();',
        v_trc_trg, v_tbl
      );
    ELSE
      EXECUTE format('ALTER TABLE public.%I ENABLE TRIGGER %I;', v_tbl, v_trc_trg);
    END IF;
  END LOOP;

  FOREACH v_tbl IN ARRAY ARRAY[
    'migration_baselines',
    'migration_baseline_rows',
    'migration_baseline_settings'
  ]
  LOOP
    v_rel := format('public.%I', v_tbl)::regclass;
    v_ins_trg := 'trg_sealed_ins_' || v_tbl;

    IF NOT EXISTS (
      SELECT 1 FROM pg_trigger
      WHERE tgname = v_ins_trg AND tgrelid = v_rel AND NOT tgisinternal
    ) THEN
      EXECUTE format(
        'CREATE TRIGGER %I BEFORE INSERT ON public.%I FOR EACH ROW EXECUTE FUNCTION public.verya_baseline_block_late_insert();',
        v_ins_trg, v_tbl
      );
    ELSE
      EXECUTE format('ALTER TABLE public.%I ENABLE TRIGGER %I;', v_tbl, v_ins_trg);
    END IF;
  END LOOP;
END $$;

-- 5. Enable RLS and enforce exact grants on all 4 baseline tables
ALTER TABLE public.migration_baseline_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.migration_baselines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.migration_baseline_rows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.migration_baseline_settings ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  public.migration_baseline_runs,
  public.migration_baselines,
  public.migration_baseline_rows,
  public.migration_baseline_settings
FROM PUBLIC, anon, authenticated;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE
  public.migration_baseline_runs,
  public.migration_baselines,
  public.migration_baseline_rows,
  public.migration_baseline_settings
FROM service_role;

GRANT SELECT ON TABLE
  public.migration_baseline_runs,
  public.migration_baselines,
  public.migration_baseline_rows,
  public.migration_baseline_settings
TO service_role;

-- 6. Validate EXACT definitions of all 4 baseline tables:
--    columns, PKs, CHECKs, FKs, partial unique index, trigger definitions,
--    ownership, RLS, policies, and SQL grants
DO $$
DECLARE
  v_col RECORD;
  v_pk RECORD;
  v_con RECORD;
  v_fk RECORD;
  v_tbl TEXT;
  v_rel REGCLASS;
  v_actual_udt TEXT;
  v_actual_null TEXT;
  v_extra_cols TEXT;
  v_pk_cols TEXT[];
  v_idx_def TEXT;
  v_idx_unique BOOLEAN;
  v_trg_def TEXT;
  v_trg_enabled CHAR(1);
  v_trg_fn REGPROCEDURE;
  v_owner TEXT;
  v_rls BOOLEAN;
  v_pol_cnt INTEGER;
BEGIN
  -- 6.1 Exact columns (types, nullability & zero extra columns)
  FOR v_col IN
    SELECT * FROM (VALUES
      ('migration_baseline_runs',     'baseline_tag',        'text',        'NO'),
      ('migration_baseline_runs',     'run_kind',            'text',        'NO'),
      ('migration_baseline_runs',     'is_sealed',           'bool',        'NO'),
      ('migration_baseline_runs',     'captured_by',         'text',        'NO'),
      ('migration_baseline_runs',     'captured_at',         'timestamptz', 'NO'),
      ('migration_baselines',         'baseline_tag',        'text',        'NO'),
      ('migration_baselines',         'tablename',           'text',        'NO'),
      ('migration_baselines',         'rls_enabled',         'bool',        'NO'),
      ('migration_baselines',         'row_count',           'int4',        'NO'),
      ('migration_baselines',         'captured_columns',    '_text',       'NO'),
      ('migration_baselines',         'pk_digest',           'text',        'NO'),
      ('migration_baselines',         'content_digest',      'text',        'NO'),
      ('migration_baselines',         'captured_at',         'timestamptz', 'NO'),
      ('migration_baseline_rows',     'baseline_tag',        'text',        'NO'),
      ('migration_baseline_rows',     'tablename',           'text',        'NO'),
      ('migration_baseline_rows',     'record_pk',           'text',        'NO'),
      ('migration_baseline_rows',     'row_sha256',          'text',        'NO'),
      ('migration_baseline_rows',     'captured_at',         'timestamptz', 'NO'),
      ('migration_baseline_settings', 'baseline_tag',        'text',        'NO'),
      ('migration_baseline_settings', 'setting_key',         'text',        'NO'),
      ('migration_baseline_settings', 'setting_value',       'jsonb',       'NO'),
      ('migration_baseline_settings', 'value_sha256',        'text',        'NO'),
      ('migration_baseline_settings', 'captured_updated_at', 'timestamptz', 'YES'),
      ('migration_baseline_settings', 'captured_at',         'timestamptz', 'NO')
    ) AS t(tbl, col, udt, nullable)
  LOOP
    SELECT c.udt_name, c.is_nullable
    INTO v_actual_udt, v_actual_null
    FROM information_schema.columns c
    WHERE c.table_schema = 'public'
      AND c.table_name = v_col.tbl
      AND c.column_name = v_col.col;

    IF v_actual_udt IS NULL OR v_actual_udt <> v_col.udt OR v_actual_null <> v_col.nullable THEN
      RAISE EXCEPTION 'ABORT 001b [COLUMNS]: public.%.% mismatch (expected %/nullable=%, actual %/nullable=%).',
        v_col.tbl, v_col.col, v_col.udt, v_col.nullable, v_actual_udt, v_actual_null;
    END IF;
  END LOOP;

  SELECT string_agg(table_name || '.' || column_name, ', ' ORDER BY table_name, column_name)
  INTO v_extra_cols
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name IN (
      'migration_baseline_runs', 'migration_baselines',
      'migration_baseline_rows', 'migration_baseline_settings'
    )
    AND (table_name, column_name) NOT IN (
      ('migration_baseline_runs',     'baseline_tag'),
      ('migration_baseline_runs',     'run_kind'),
      ('migration_baseline_runs',     'is_sealed'),
      ('migration_baseline_runs',     'captured_by'),
      ('migration_baseline_runs',     'captured_at'),
      ('migration_baselines',         'baseline_tag'),
      ('migration_baselines',         'tablename'),
      ('migration_baselines',         'rls_enabled'),
      ('migration_baselines',         'row_count'),
      ('migration_baselines',         'captured_columns'),
      ('migration_baselines',         'pk_digest'),
      ('migration_baselines',         'content_digest'),
      ('migration_baselines',         'captured_at'),
      ('migration_baseline_rows',     'baseline_tag'),
      ('migration_baseline_rows',     'tablename'),
      ('migration_baseline_rows',     'record_pk'),
      ('migration_baseline_rows',     'row_sha256'),
      ('migration_baseline_rows',     'captured_at'),
      ('migration_baseline_settings', 'baseline_tag'),
      ('migration_baseline_settings', 'setting_key'),
      ('migration_baseline_settings', 'setting_value'),
      ('migration_baseline_settings', 'value_sha256'),
      ('migration_baseline_settings', 'captured_updated_at'),
      ('migration_baseline_settings', 'captured_at')
    );

  IF v_extra_cols IS NOT NULL THEN
    RAISE EXCEPTION 'ABORT 001b [EXTRA-COLUMNS]: Unexpected column(s) on baseline table(s): [%].', v_extra_cols;
  END IF;

  -- 6.2 Exact primary keys on all 4 baseline tables
  FOR v_pk IN
    SELECT * FROM (VALUES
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
      RAISE EXCEPTION 'ABORT 001b [PK]: public.% primary key mismatch (expected %, actual %).',
        v_pk.tbl, v_pk.expected_pk_cols, v_pk_cols;
    END IF;
  END LOOP;

  -- 6.3 Exact CHECK constraints on baseline tables
  FOR v_con IN
    SELECT * FROM (VALUES
      ('migration_baseline_runs', 'chk_migration_baseline_runs_kind',   'c'),
      ('migration_baseline_runs', 'chk_migration_baseline_runs_sealed', 'c'),
      ('migration_baselines',     'chk_migration_baselines_row_count',  'c')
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
      RAISE EXCEPTION 'ABORT 001b [CHECK]: Expected constraint % on public.% missing or unvalidated.', v_con.conname, v_con.tbl;
    END IF;
  END LOOP;

  -- 6.4 Exact Foreign Keys on baseline child tables
  FOR v_fk IN
    SELECT * FROM (VALUES
      ('migration_baselines',         'fk_migration_baselines_run'),
      ('migration_baseline_rows',     'fk_migration_baseline_rows_run'),
      ('migration_baseline_settings', 'fk_migration_baseline_settings_run')
    ) AS t(tbl, conname)
  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_constraint c
      JOIN pg_attribute a_src ON a_src.attrelid = c.conrelid AND a_src.attnum = c.conkey[1]
      JOIN pg_attribute a_ref ON a_ref.attrelid = c.confrelid AND a_ref.attnum = c.confkey[1]
      WHERE c.contype = 'f'
        AND c.conname = v_fk.conname
        AND c.connamespace = 'public'::regnamespace
        AND c.conrelid = format('public.%I', v_fk.tbl)::regclass
        AND c.confrelid = 'public.migration_baseline_runs'::regclass
        AND array_length(c.conkey, 1) = 1
        AND array_length(c.confkey, 1) = 1
        AND a_src.attname = 'baseline_tag'
        AND a_ref.attname = 'baseline_tag'
        AND c.confdeltype = 'r'
        AND c.convalidated = TRUE
    ) THEN
      RAISE EXCEPTION 'ABORT 001b [FK]: Foreign key % on public.% missing or misconfigured.', v_fk.conname, v_fk.tbl;
    END IF;
  END LOOP;

  -- 6.5 Exact partial unique index definition protecting ORIGINAL_PRE_002
  SELECT i.indisunique, pg_get_indexdef(i.indexrelid)
  INTO v_idx_unique, v_idx_def
  FROM pg_index i
  JOIN pg_class c_idx ON c_idx.oid = i.indexrelid
  WHERE i.indrelid = 'public.migration_baseline_runs'::regclass
    AND c_idx.relname = 'uq_migration_baseline_runs_original'
    AND c_idx.relnamespace = 'public'::regnamespace;

  IF v_idx_unique IS DISTINCT FROM TRUE
     OR COALESCE(v_idx_def, '') NOT LIKE '%(run_kind)%'
     OR COALESCE(v_idx_def, '') NOT LIKE '%ORIGINAL_PRE_002%' THEN
    RAISE EXCEPTION 'ABORT 001b [INDEX]: uq_migration_baseline_runs_original missing or definition mismatch (%).', v_idx_def;
  END IF;

  -- 6.6 Exact trigger definitions, ownership, RLS, policies, and SQL grants
  FOREACH v_tbl IN ARRAY ARRAY[
    'migration_baseline_runs',
    'migration_baselines',
    'migration_baseline_rows',
    'migration_baseline_settings'
  ]
  LOOP
    v_rel := format('public.%I', v_tbl)::regclass;

    -- Ownership check
    SELECT t.tableowner, t.rowsecurity INTO v_owner, v_rls
    FROM pg_tables t
    WHERE t.schemaname = 'public' AND t.tablename = v_tbl;

    IF v_owner IS DISTINCT FROM current_user
       OR v_owner IN ('anon', 'authenticated', 'service_role') THEN
      RAISE EXCEPTION 'ABORT 001b [OWNER]: public.% owner "%" does not match expected operator "%".', v_tbl, v_owner, current_user;
    END IF;

    IF v_rls IS DISTINCT FROM TRUE THEN
      RAISE EXCEPTION 'ABORT 001b [RLS]: public.% does not have RLS enabled.', v_tbl;
    END IF;

    SELECT count(*) INTO v_pol_cnt
    FROM pg_policies
    WHERE schemaname = 'public' AND tablename = v_tbl;

    IF v_pol_cnt > 0 THEN
      RAISE EXCEPTION 'ABORT 001b [POLICY]: public.% has % unexpected client RLS policy/policies.', v_tbl, v_pol_cnt;
    END IF;

    -- Grant checks
    IF has_table_privilege('public', format('public.%I', v_tbl), 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
       OR has_table_privilege('anon', format('public.%I', v_tbl), 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
       OR has_table_privilege('authenticated', format('public.%I', v_tbl), 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER') THEN
      RAISE EXCEPTION 'ABORT 001b [GRANTS-CLIENT]: PUBLIC/anon/authenticated retains privileges on public.%.', v_tbl;
    END IF;

    IF NOT has_table_privilege('service_role', format('public.%I', v_tbl), 'SELECT')
       OR has_table_privilege('service_role', format('public.%I', v_tbl), 'INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER') THEN
      RAISE EXCEPTION 'ABORT 001b [GRANTS-SERVICE]: service_role grants on public.% must be SELECT-only.', v_tbl;
    END IF;

    -- Mutation trigger verification
    SELECT tgenabled, tgfoid::regprocedure, pg_get_triggerdef(oid)
    INTO v_trg_enabled, v_trg_fn, v_trg_def
    FROM pg_trigger
    WHERE tgname = 'trg_immutable_mut_' || v_tbl
      AND tgrelid = v_rel
      AND NOT tgisinternal;

    IF v_trg_enabled IS DISTINCT FROM 'O'
       OR v_trg_fn IS DISTINCT FROM 'public.verya_baseline_block_mutation()'::regprocedure
       OR COALESCE(v_trg_def, '') NOT LIKE '%BEFORE%'
       OR COALESCE(v_trg_def, '') NOT LIKE '%UPDATE%'
       OR COALESCE(v_trg_def, '') NOT LIKE '%DELETE%'
       OR COALESCE(v_trg_def, '') NOT LIKE '%FOR EACH STATEMENT%' THEN
      RAISE EXCEPTION 'ABORT 001b [TRIGGER-MUT]: trg_immutable_mut_% definition or state mismatch (%).', v_tbl, v_trg_def;
    END IF;

    -- TRUNCATE trigger verification
    SELECT tgenabled, tgfoid::regprocedure, pg_get_triggerdef(oid)
    INTO v_trg_enabled, v_trg_fn, v_trg_def
    FROM pg_trigger
    WHERE tgname = 'trg_immutable_trunc_' || v_tbl
      AND tgrelid = v_rel
      AND NOT tgisinternal;

    IF v_trg_enabled IS DISTINCT FROM 'O'
       OR v_trg_fn IS DISTINCT FROM 'public.verya_baseline_block_mutation()'::regprocedure
       OR COALESCE(v_trg_def, '') NOT LIKE '%BEFORE TRUNCATE%'
       OR COALESCE(v_trg_def, '') NOT LIKE '%FOR EACH STATEMENT%' THEN
      RAISE EXCEPTION 'ABORT 001b [TRIGGER-TRUNC]: trg_immutable_trunc_% definition or state mismatch (%).', v_tbl, v_trg_def;
    END IF;
  END LOOP;

  -- Late-INSERT trigger verification on 3 child tables
  FOREACH v_tbl IN ARRAY ARRAY[
    'migration_baselines',
    'migration_baseline_rows',
    'migration_baseline_settings'
  ]
  LOOP
    v_rel := format('public.%I', v_tbl)::regclass;

    SELECT tgenabled, tgfoid::regprocedure, pg_get_triggerdef(oid)
    INTO v_trg_enabled, v_trg_fn, v_trg_def
    FROM pg_trigger
    WHERE tgname = 'trg_sealed_ins_' || v_tbl
      AND tgrelid = v_rel
      AND NOT tgisinternal;

    IF v_trg_enabled IS DISTINCT FROM 'O'
       OR v_trg_fn IS DISTINCT FROM 'public.verya_baseline_block_late_insert()'::regprocedure
       OR COALESCE(v_trg_def, '') NOT LIKE '%BEFORE INSERT%'
       OR COALESCE(v_trg_def, '') NOT LIKE '%FOR EACH ROW%' THEN
      RAISE EXCEPTION 'ABORT 001b [TRIGGER-INS]: trg_sealed_ins_% definition or state mismatch (%).', v_tbl, v_trg_def;
    END IF;
  END LOOP;
END $$;

-- 7. Self-test: prove canonical serializer + FULL OUTER JOIN detects
--    MODIFIED, DELETED, and INSERTED legacy rows (pure in-memory CTE; 0 writes)
DO $$
DECLARE
  v_cols CONSTANT TEXT[] := ARRAY['id', 'status', 'total_paise'];
  v_mod_cnt INTEGER;
  v_del_cnt INTEGER;
  v_ins_cnt INTEGER;
BEGIN
  WITH base_snap(record_pk, row_sha256) AS (
    VALUES
      ('BK-1', public.verya_canonical_row_sha256('{"id":"BK-1","status":"CONFIRMED","total_paise":1000}'::jsonb, v_cols)),
      ('BK-2', public.verya_canonical_row_sha256('{"id":"BK-2","status":"REQUESTED","total_paise":2000}'::jsonb, v_cols))
  ),
  mutated_live(record_pk, row_sha256) AS (
    VALUES
      ('BK-1', public.verya_canonical_row_sha256('{"id":"BK-1","status":"CONFIRMED","total_paise":1001}'::jsonb, v_cols)),
      ('BK-3', public.verya_canonical_row_sha256('{"id":"BK-3","status":"REQUESTED","total_paise":3000}'::jsonb, v_cols))
  ),
  diff AS (
    SELECT
      CASE
        WHEN b.record_pk IS NULL THEN 'INSERTED'
        WHEN l.record_pk IS NULL THEN 'DELETED'
        WHEN l.row_sha256 IS DISTINCT FROM b.row_sha256 THEN 'MODIFIED'
        ELSE 'UNCHANGED'
      END AS change_kind
    FROM mutated_live l
    FULL OUTER JOIN base_snap b ON b.record_pk = l.record_pk
  )
  SELECT
    count(*) FILTER (WHERE change_kind = 'MODIFIED'),
    count(*) FILTER (WHERE change_kind = 'DELETED'),
    count(*) FILTER (WHERE change_kind = 'INSERTED')
  INTO v_mod_cnt, v_del_cnt, v_ins_cnt
  FROM diff;

  IF v_mod_cnt <> 1 OR v_del_cnt <> 1 OR v_ins_cnt <> 1 THEN
    RAISE EXCEPTION 'ABORT 001b: Canonical diff self-test failed (MODIFIED=%, DELETED=%, INSERTED=%).',
      v_mod_cnt, v_del_cnt, v_ins_cnt;
  END IF;
END $$;

-- 8. Capture the one-time ORIGINAL_PRE_002 snapshot
DO $$
DECLARE
  v_tag CONSTANT TEXT := 'pre_002_baseline';
  v_tbl TEXT;
  v_rls BOOLEAN;
  v_pk_col TEXT;
  v_cols TEXT[];
  v_cnt INTEGER;
  v_pk_digest TEXT;
  v_content_digest TEXT;
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.migration_baseline_runs
    WHERE run_kind = 'ORIGINAL_PRE_002' OR baseline_tag = v_tag
  ) THEN
    RAISE EXCEPTION 'ABORT 001b: ORIGINAL_PRE_002 baseline ("%") is already sealed. Second capture is forbidden.', v_tag;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'bookings'
      AND column_name = 'customer_user_id'
  ) OR to_regclass('public.customer_profiles') IS NOT NULL THEN
    RAISE EXCEPTION 'ABORT 001b: Detected v2 objects already present. Cannot capture post-002 state as ORIGINAL_PRE_002.';
  END IF;

  INSERT INTO public.migration_baseline_runs (baseline_tag, run_kind, is_sealed)
  VALUES (v_tag, 'ORIGINAL_PRE_002', TRUE);

  FOREACH v_tbl IN ARRAY ARRAY[
    'approved_venues',
    'audit_logs',
    'booking_events',
    'bookings',
    'companion_profiles',
    'payouts',
    'reviews',
    'safety_incidents',
    'system_settings'
  ]
  LOOP
    SELECT t.rowsecurity INTO v_rls
    FROM pg_tables t
    WHERE t.schemaname = 'public' AND t.tablename = v_tbl;

    IF v_rls IS NULL THEN
      RAISE EXCEPTION 'ABORT 001b: Expected existing table public.% is missing.', v_tbl;
    END IF;

    v_pk_col := CASE WHEN v_tbl = 'system_settings' THEN 'key' ELSE 'id' END;

    SELECT array_agg(c.column_name::text ORDER BY c.ordinal_position)
    INTO v_cols
    FROM information_schema.columns c
    WHERE c.table_schema = 'public' AND c.table_name = v_tbl;

    EXECUTE format(
      $q$
      INSERT INTO public.migration_baseline_rows (baseline_tag, tablename, record_pk, row_sha256)
      SELECT
        $1,
        $2,
        t.%1$I::text,
        public.verya_canonical_row_sha256(to_jsonb(t), $3)
      FROM public.%2$I t
      $q$,
      v_pk_col,
      v_tbl
    ) USING v_tag, v_tbl, v_cols;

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
    INTO v_cnt, v_pk_digest, v_content_digest
    FROM public.migration_baseline_rows
    WHERE baseline_tag = v_tag AND tablename = v_tbl;

    INSERT INTO public.migration_baselines (
      baseline_tag, tablename, rls_enabled, row_count, captured_columns, pk_digest, content_digest
    )
    VALUES (
      v_tag, v_tbl, v_rls, v_cnt, v_cols, v_pk_digest, v_content_digest
    );
  END LOOP;

  INSERT INTO public.migration_baseline_settings (
    baseline_tag, setting_key, setting_value, value_sha256, captured_updated_at
  )
  SELECT
    v_tag,
    s.key,
    s.value,
    pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(s.value::text, 'UTF8')), 'hex'),
    s.updated_at
  FROM public.system_settings s;

  -- Self-verify TRUNCATE protection is active on all 4 baseline tables
  FOREACH v_tbl IN ARRAY ARRAY[
    'migration_baseline_runs',
    'migration_baselines',
    'migration_baseline_rows',
    'migration_baseline_settings'
  ]
  LOOP
    BEGIN
      EXECUTE format('TRUNCATE TABLE public.%I CASCADE;', v_tbl);
      RAISE EXCEPTION 'ABORT 001b: TRUNCATE on public.% was NOT blocked.', v_tbl;
    EXCEPTION
      WHEN OTHERS THEN
        IF SQLERRM NOT LIKE 'IMMUTABLE BASELINE:%' THEN RAISE; END IF;
    END;
  END LOOP;

  RAISE NOTICE 'PASS [001b]: Sealed ORIGINAL_PRE_002 baseline "%" across 9 existing tables; exact definitions, ownership, grants, and UPDATE/DELETE/TRUNCATE guards verified.', v_tag;
END $$;

COMMIT;
