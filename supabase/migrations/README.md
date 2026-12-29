# VERYA Additive PostgreSQL Migrations (`001a` – `006`)

**Status:** UNEXECUTED — Do NOT execute directly on production until tested in a disposable PostgreSQL 15+ / Supabase preview branch and backed up via `pg_dump`.

## Exact Execution Order
1. Take pre-change backup (`pg_dump --format=custom --no-owner --no-privileges --schema=public "$SUPABASE_DIRECT_DB_URL" -f "verya_pre_002_$(date +%Y%m%d_%H%M%S).dump"` + verify via `pg_restore --list`).
2. `001a_preflight_audit.sql` (Read-only PASS/FAIL schema + legacy data gate).
3. `001b_capture_pre_migration_baseline.sql` (Strictly one-time `ORIGINAL_PRE_002` baseline snapshot).
4. `002_verya_additive_extensions.sql` (Transactional additive schema, `auth.users(id)` FKs, `btree_gist` overlap exclusion, RLS, hardened SQL grants).
5. `004_validate_migrations.sql` (Read-only PASS/FAIL assertion suite `A1`–`A8`).
6. Emergency Rollback: `005_safe_non_destructive_rollback.sql` (freezes the 7 additive tables without deleting data).
7. Forward Recovery: `006_recovery_unfreeze_v2.sql` (pre-checked unfreeze + controlled fixture probes).

> `003_verya_draft_settings_template.sql` has been moved out of the auto-run preview sequence to `supabase/manual/003_verya_draft_settings_template.sql`. It remains OPTIONAL and requires explicit owner approval; all 5 keys stay `PENDING_OWNER_APPROVAL` and disabled. It is no longer executed as part of `001a` → `006`, so it cannot trigger `ABORT 003` on Supabase Preview.

## Required Supabase Storage Buckets Setup (Manual Owner Step)
Create two buckets in **Supabase Dashboard -> Storage** (or via SQL below after backup):
1. **`kyc-documents`** — **`public = false`** (strictly private; zero `anon`/`public` policies; accessed only via `POST /api/admin/verifications/signed-url` 60-second signed URLs with mandatory `audit_logs` entry).
2. **`companion-photos`** — **`public = true`** for approved gallery display (with ZERO `anon`/`public` `INSERT`/`UPDATE`/`DELETE` policies; uploads mediated exclusively through authenticated `POST /api/partner/photos/upload-url`).

```sql
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('kyc-documents', 'kyc-documents', FALSE, 5242880, ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']),
  ('companion-photos', 'companion-photos', TRUE, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO NOTHING;
```
