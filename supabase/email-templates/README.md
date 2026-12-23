# VEYRA authentication email templates

These static HTML references use Supabase Auth's Go template variables. Paste each file into the matching slot at **Supabase Dashboard → Authentication → Emails → Templates** for project `ejmxmksekvgiineiyvgf`.

| File | Dashboard template slot |
| --- | --- |
| `01-confirm-signup.html` | Confirm signup |
| `02-invite-user.html` | Invite user |
| `03-magic-link.html` | Magic Link |
| `04-change-email.html` | Change Email Address |
| `05-reset-password.html` | Reset Password |
| `06-reauthentication.html` | Reauthentication |

## URL Configuration

At **Authentication → URL Configuration**, set:

- **Site URL:** `https://veyra-vert-pi.vercel.app`
- **Redirect URLs:**
  - `https://veyra-vert-pi.vercel.app/login`
  - `https://veyra-vert-pi.vercel.app/partner/login`
  - `http://localhost:5173/login`
  - `http://localhost:5173/partner/login`
  - `http://127.0.0.1:5173/login`
  - `http://127.0.0.1:5173/partner/login`

Do not whitelist protected Vercel Preview deployments. The frontend sends confirmation redirects to the canonical production origin from preview hosts, preserves localhost origins for local development, and supports a custom canonical origin through the optional frontend build setting `VITE_APP_ORIGIN`. Add the corresponding custom-domain login URLs to Supabase Redirect URLs if using that setting.

The templates use `{{ .ConfirmationURL }}` for one-time links and `{{ .Token }}` for reauthentication. Link/code expiration follows the project's configured Auth settings.
