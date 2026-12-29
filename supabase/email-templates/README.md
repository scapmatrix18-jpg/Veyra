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

## OTP Configuration

For project `ejmxmksekvgiineiyvgf`, open **Authentication → Sign In / Providers → Email** and review:

- **Email OTP Length:** choose 6, 7, or 8 digits. The app accepts all three lengths.
- **Email OTP Expiration:** choose the validity period for emailed codes; the UI reports invalid or expired codes and allows a resend.

The customer signup, partner signup, and password recovery flows use Supabase Auth's email OTP and `verifyOtp`; they do not depend on clickable confirmation/reset links, email redirect URLs, or Vercel Preview access. Other auth templates and flows may still use redirect URLs.

The default Supabase mailer is rate limited (approximately 2 emails per hour). Configure custom SMTP in **Project Settings → Auth → SMTP Settings** to use a production mail provider and adjust delivery capacity.

The OTP-only reference templates `01-confirm-signup.html` and `05-reset-password.html` use `{{ .Token }}` and `{{ .Email }}`. No clickable confirmation or reset links are included.
