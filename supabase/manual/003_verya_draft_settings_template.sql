-- ============================================================================
-- VERYA Draft Settings Template 003 (OPTIONAL & STRICTLY ONE-TIME)
-- SUBJECT TO EXPLICIT OWNER APPROVAL BEFORE EXECUTION.
-- Safety guarantees:
--   1. Existing public.system_settings.global_config is NEVER modified.
--   2. Aborts atomically if ANY of the 5 draft keys already exists (never uses
--      ON CONFLICT DO NOTHING to silently skip a pre-existing setting).
--   3. All 5 draft keys remain PENDING_OWNER_APPROVAL and disabled/empty.
-- ============================================================================

BEGIN;

DO $$
DECLARE
  v_existing_keys TEXT;
BEGIN
  SELECT string_agg(key, ', ' ORDER BY key)
  INTO v_existing_keys
  FROM public.system_settings
  WHERE key IN (
    'marketplace_cities',
    'marketplace_categories',
    'pricing_guardrails',
    'ranking_config',
    'platform_flags'
  );

  IF v_existing_keys IS NOT NULL THEN
    RAISE EXCEPTION 'ABORT 003: Pre-existing system_settings key(s) detected: [%]. Inspect values via 001a_preflight_audit.sql before taking action.', v_existing_keys;
  END IF;
END $$;

INSERT INTO public.system_settings (key, value) VALUES
  (
    'marketplace_cities',
    '{
      "approvalStatus": "PENDING_OWNER_APPROVAL",
      "items": []
    }'::jsonb
  ),
  (
    'marketplace_categories',
    '{
      "approvalStatus": "PENDING_OWNER_APPROVAL",
      "items": []
    }'::jsonb
  ),
  (
    'pricing_guardrails',
    '{
      "approvalStatus": "PENDING_OWNER_APPROVAL",
      "enforced": false,
      "tiers": {}
    }'::jsonb
  ),
  (
    'ranking_config',
    '{
      "approvalStatus": "PENDING_OWNER_APPROVAL",
      "enabled": false,
      "visibleInProduction": false,
      "weights": null
    }'::jsonb
  ),
  (
    'platform_flags',
    '{
      "approvalStatus": "PENDING_OWNER_APPROVAL",
      "maintenanceMode": false,
      "extensionsActive": false,
      "rankingVisibleInProduction": false,
      "rollbackFrozen": false
    }'::jsonb
  );

COMMIT;
