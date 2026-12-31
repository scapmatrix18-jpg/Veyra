# VERYA Platform v2 — Three Independent Environments

Modular React 18 + Vite 5 + TypeScript + Tailwind CSS + Vercel Serverless API + Supabase + Razorpay implementation of the **VERYA** Delhi NCR public-venue activity companionship marketplace.

## Three Isolated Environments
- **Customer Panel (`/`):** Discovery, portrait cards, 3D Isometric NCR Public Venue Radar, companion profiles, availability check, 4-step public-venue booking wizard, Razorpay Checkout, UUID-scoped booking history, moderated chat, verified post-completion reviews, report/block (`user_blocks`), `EN / हिन्दी` toggle, and flag-gated `/rankings` (`ranking_config.enabled = false`).
- **Partner Portal (`/partner/*`):** Independent onboarding & login, locked Application Under Review screen until Admin approval, operational dashboard, booking requests (`REQUESTED -> PAYMENT_PENDING/DECLINED`, `CONFIRMED -> CHECKED_IN -> IN_PROGRESS -> COMPLETED`), overlap-safe weekly availability & blocked dates, controlled-draft hourly pricing within Admin guardrails, photo & private KYC signed upload URLs, and payout history (Customer PII masked).
- **Admin Control Center (`/admin/*`):** 16 routes with server-enforced 4-role RBAC (`SUPER_ADMIN`, `VERIFICATION_OFFICER`, `SAFETY_OFFICER`, `FINANCE_MANAGER`), KYC verification with 60-second signed URLs + `app_metadata.role = 'PARTNER'` promotion, legacy UUID `/admin/account-links`, live city/venue/category/pricing governance, booking-scoped payout holds, Finance-authorized idempotent Razorpay refunds, disputes, unified kill-switch (`global_config.bookingsEnabled` + `platform_flags.maintenanceMode` + `platform_flags.rollbackFrozen`), and immutable `audit_logs`.

## Security Highlights
- Legacy `api/supabase.ts` locked (`401 Unauthorized` unauthenticated — zero 8-table leak).
- Strict `APP_ORIGIN` CORS allowlist (never `*`).
- Strict verified Supabase Auth JWT UUID ownership across all Customer & Partner endpoints (zero email fallback; unlinked legacy rows return `409 ACCOUNT_LINK_REQUIRED`).
- Exact server-side integer-paise pricing (18% GST on `subtotal + platform_fee` only — never on `travel_fee_paise`) and IST cancellation refund tiers (`100%` >= 24h or partner cancel, `50%` 6–24h, `0%` < 6h).
- Hardened Razorpay `create-order`, `verify-payment`, `webhook` (raw-body `timingSafeEqual`, exact integer paise + `INR`, replay guard, terminal-state protection), and Admin-only `refunds/process`.

## Local Development & Verification
```bash
npm install
npm run typecheck   # runs tsc --noEmit
npm run build       # runs tsc --noEmit && vite build
npm run dev         # local preview (set VITE_API_MODE=demo for offline mock mode)
```

## Manual Production Handover (BLOCKED BY CONFIGURATION)
1. Rotate the legacy Supabase secret key in Supabase, then configure `SUPABASE_SERVICE_ROLE_KEY` in Vercel.
2. Set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` for server routes, plus `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` for the browser.
3. Provision your initial `SUPER_ADMIN` in Supabase Auth with `app_metadata: {"role":"ADMIN","admin_role":"SUPER_ADMIN"}`.
4. Update `public/contact.html` with real legal entity, Delhi NCR registered street address + PIN, support phone/email, and Grievance Redressal Officer email.
5. Create `kyc-documents` (`public = false`) and `companion-photos` buckets in Supabase Storage.
6. Test `supabase/migrations/001a` through `006` plus the additive catch-up `007_catchup_live_and_hardening.sql` + `pg_dump`/`pg_restore` in a disposable PostgreSQL database before any production run.
7. Complete Razorpay Test Mode QA before switching to Live Mode after KYC approval.

## Vercel Hobby Plan Single-Function Architecture
- All 33 endpoint handlers live under `api/_handlers/` (underscore-prefixed so Vercel does not count them as separate Serverless Functions) alongside shared helpers in `api/_lib/`, all routed through `api/index.ts` (33 route keys).
- A single catch-all entrypoint `api/[...route].ts` dispatches every `/api/...` route (1 Serverless Function total) while preserving raw request streams (`bodyParser: false`) for `/api/razorpay/webhook` HMAC verification.
