import React, { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { getBrowserSupabase } from '../../services/supabaseClient';
import { getCanonicalAuthRedirectUrl } from '../../services/authRedirect';
import { usePlatform } from '../../context/PlatformContext';
import { BlossomButton } from '../../design-system/BlossomButton';

export type AuthPortal = 'customer' | 'partner' | 'admin';
type OtpType = 'signup' | 'recovery';
type RecoveryStep = 'email' | 'code' | 'password' | 'complete';
type PortalLanguage = 'EN' | 'HI';

const PORTAL_ROUTES: Record<AuthPortal, { reset: string; login: string; label: string }> = {
  customer: { reset: '/reset-password', login: '/login', label: 'Customer' },
  partner: { reset: '/partner/reset-password', login: '/partner/login', label: 'Partner' },
  admin: { reset: '/admin/reset-password', login: '/admin/login', label: 'Admin' },
};

// Explicit per-portal reset paths (never `${portal}/reset-password`).
const RESET_PATHS: Record<AuthPortal, string> = {
  customer: '/reset-password',
  partner: '/partner/reset-password',
  admin: '/admin/reset-password',
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RESEND_COOLDOWN_SECONDS = 60;

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message.toLowerCase();
  if (typeof error === 'object' && error !== null && 'message' in error) {
    return String(error.message).toLowerCase();
  }
  return '';
}

function isRateLimited(error: unknown): boolean {
  const message = errorMessage(error);
  return (
    (typeof error === 'object' && error !== null && 'status' in error && error.status === 429) ||
    message.includes('rate limit') ||
    message.includes('too many') ||
    message.includes('security purposes') ||
    message.includes('60 seconds')
  );
}

interface OtpVerificationFormProps {
  email: string;
  type: OtpType;
  onVerify: (email: string, token: string) => Promise<void>;
  onResend: (email: string) => Promise<void>;
  emailEditable?: boolean;
  autoResend?: boolean;
  initialCooldown?: boolean;
  onEmailChange?: (email: string) => void;
  verifyLabel?: string;
}

export const OtpVerificationForm: React.FC<OtpVerificationFormProps> = ({
  email,
  type,
  onVerify,
  onResend,
  emailEditable = false,
  autoResend = false,
  initialCooldown = false,
  onEmailChange,
  verifyLabel = 'Verify code',
}) => {
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [changeEmail, setChangeEmail] = useState(emailEditable && !email);
  const [message, setMessage] = useState('');
  const [messageKind, setMessageKind] = useState<'info' | 'error'>('info');
  const timerRef = useRef<number | null>(null);

  const startCooldown = () => {
    setCooldown(RESEND_COOLDOWN_SECONDS);
    if (timerRef.current !== null) window.clearInterval(timerRef.current);
    timerRef.current = window.setInterval(() => {
      setCooldown((remaining) => {
        if (remaining <= 1) {
          if (timerRef.current !== null) window.clearInterval(timerRef.current);
          timerRef.current = null;
          return 0;
        }
        return remaining - 1;
      });
    }, 1000);
  };

  const resend = async (targetEmail: string) => {
    setBusy(true);
    setMessage('');
    try {
      await onResend(targetEmail.trim().toLowerCase());
      setMessageKind('info');
      setMessage('If this email can receive a code, a new code has been sent. Check your inbox and spam folder.');
      setToken('');
      startCooldown();
    } catch (error) {
      setMessageKind(isRateLimited(error) ? 'info' : 'error');
      setMessage(
        isRateLimited(error)
          ? 'Too many requests. Please wait before requesting another code.'
          : 'We could not resend a code right now. Please try again later.'
      );
      if (isRateLimited(error)) startCooldown();
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!autoResend) return;
    void resend(email);
    // The first resend is intentionally triggered only when entering this flow.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (initialCooldown && !autoResend) startCooldown();
    // The initial code was sent by the parent before this form mounted.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
    },
    []
  );

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setMessage('');
    if (!/^\d{6,8}$/.test(token)) {
      setMessageKind('error');
      setMessage('Enter the 6–8 digit code from your email.');
      return;
    }

    setBusy(true);
    try {
      await onVerify(email.trim().toLowerCase(), token);
    } catch (error) {
      setToken('');
      setMessageKind(isRateLimited(error) ? 'info' : 'error');
      setMessage(
        isRateLimited(error)
          ? 'Too many verification attempts. Please wait before trying again.'
          : 'That code is invalid or expired. Check the code or request a new one.'
      );
    } finally {
      setBusy(false);
    }
  };

  const updateToken = (value: string) => setToken(value.replace(/[^\d]/g, '').slice(0, 8));

  return (
    <div className="space-y-4" data-otp-type={type}>
      <div>
        <h2 className="text-lg font-extrabold text-[#F8FAFC]">Enter your email code</h2>
        <p className="mt-1 break-all text-xs text-[#B8AEBF]">{email}</p>
      </div>

      {changeEmail && emailEditable && onEmailChange && (
        <div className="space-y-2">
          <label className="text-xs font-semibold text-[#D8D2DE]" htmlFor="otp-change-email">
            Email address
          </label>
          <input
            id="otp-change-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => onEmailChange(event.target.value)}
            className="auth-recovery-input"
          />
        </div>
      )}

      <form onSubmit={submit} className="space-y-3">
        <label className="sr-only" htmlFor="email-otp-code">Email verification code</label>
        <input
          id="email-otp-code"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6,8}"
          minLength={6}
          maxLength={8}
          required
          value={token}
          onChange={(event) => updateToken(event.target.value)}
          onPaste={(event) => {
            event.preventDefault();
            updateToken(event.clipboardData.getData('text'));
          }}
          placeholder="6–8 digit code"
          aria-describedby="otp-code-hint"
          className="auth-recovery-input text-center font-mono text-lg tracking-[0.35em]"
        />
        <p id="otp-code-hint" className="text-[11px] text-[#8E8795]">
          Paste your code; spaces and dashes are ignored.
        </p>
        <BlossomButton type="submit" className="w-full" disabled={busy}>
          {busy ? 'Verifying…' : verifyLabel}
        </BlossomButton>
      </form>

      {message && (
        <p
          role={messageKind === 'error' ? 'alert' : 'status'}
          aria-live="polite"
          className={`rounded-2xl border px-3.5 py-3 text-xs leading-relaxed ${
            messageKind === 'error'
              ? 'border-red-300/30 bg-red-950/35 text-red-100'
              : 'border-blue-200/20 bg-blue-950/25 text-blue-100'
          }`}
        >
          {message}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        {emailEditable && onEmailChange && (
          <button
            type="button"
            onClick={() => {
              setChangeEmail((value) => !value);
              setToken('');
            }}
            className="auth-recovery-link"
          >
            {changeEmail ? 'Keep this email' : 'Change email'}
          </button>
        )}
        <button
          type="button"
          disabled={busy || cooldown > 0}
          onClick={() => void resend(email)}
          className="auth-recovery-link ml-auto disabled:cursor-not-allowed disabled:opacity-50"
        >
          {cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend code'}
        </button>
      </div>
    </div>
  );
};

interface ForgotPasswordFormProps {
  portal: AuthPortal;
  onBack: () => void;
  lang?: PortalLanguage;
}

export const ForgotPasswordForm: React.FC<ForgotPasswordFormProps> = ({
  portal,
  onBack,
  lang = 'EN',
}) => (
  <PasswordRecoveryFlow portal={portal} lang={lang} onBack={onBack} />
);

export const ResetPasswordPage: React.FC<{ portal: AuthPortal }> = ({ portal }) => (
  <section className="auth-recovery-card">
    <PasswordRecoveryFlow portal={portal} />
  </section>
);

const PasswordRecoveryFlow: React.FC<{
  portal: AuthPortal;
  onBack?: () => void;
  lang?: PortalLanguage;
}> = ({ portal, onBack, lang = 'EN' }) => {
  const { apiMode } = usePlatform();
  const [step, setStep] = useState<RecoveryStep>('email');
  const [email, setEmail] = useState('');
  const [verifiedEmail, setVerifiedEmail] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [signOutWarning, setSignOutWarning] = useState(false);
  const routes = PORTAL_ROUTES[portal];
  const isHindi = portal === 'customer' && lang === 'HI';

  // Direct recovery-link support: if a recovery link (?code= / #access_token=)
  // was already exchanged by the browser client (detectSessionInUrl: true),
  // skip the OTP step and go straight to password reset. This avoids
  // double-consuming the code and works alongside the OTP path.
  useEffect(() => {
    const checkExistingRecoverySession = async (): Promise<void> => {
      if (step !== 'email') return;
      const sb = getBrowserSupabase();
      if (!sb) return;
      const { data } = await sb.auth.getSession();
      if (data?.session?.user && data.session.user.email) {
        setVerifiedEmail(data.session.user.email);
        setStep('password');
      }
    };
    void checkExistingRecoverySession();
  }, [step]);

  const submitEmail = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setMessage('');
    const cleanEmail = email.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(cleanEmail)) {
      setMessage('Enter a valid email address.');
      return;
    }
    if (apiMode === 'demo') {
      setMessage('Email verification codes are available in live mode.');
      return;
    }

    setBusy(true);
    const supabase = getBrowserSupabase();
    if (!supabase) {
      setMessage('Password reset is temporarily unavailable. Please try again later.');
      setBusy(false);
      return;
    }
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: getCanonicalAuthRedirectUrl(RESET_PATHS[portal]),
      });
      if (error && isRateLimited(error)) {
        setMessage('Too many requests. Please wait before requesting another code.');
        return;
      }
      setEmail(cleanEmail);
      setVerifiedEmail(cleanEmail);
      setStep('code');
      setMessage(
        isHindi
          ? 'यदि इस ईमेल का खाता मौजूद है, तो सत्यापन कोड भेजा गया है। कृपया इनबॉक्स और स्पैम फ़ोल्डर देखें।'
          : 'If an account exists for this email, a verification code has been sent. Please check your inbox and spam folder.'
      );
    } catch {
      setMessage(
        isHindi
          ? 'यदि इस ईमेल का खाता मौजूद है, तो सत्यापन कोड भेजा गया है। कृपया इनबॉक्स और स्पैम फ़ोल्डर देखें।'
          : 'If an account exists for this email, a verification code has been sent. Please check your inbox and spam folder.'
      );
      setEmail(cleanEmail);
      setVerifiedEmail(cleanEmail);
      setStep('code');
    } finally {
      setBusy(false);
    }
  };

  const verifyCode = async (targetEmail: string, token: string) => {
    const supabase = getBrowserSupabase();
    if (!supabase) throw new Error('unavailable');
    const { error } = await supabase.auth.verifyOtp({
      email: targetEmail,
      token,
      type: 'recovery',
    });
    if (error) throw error;
    setVerifiedEmail(targetEmail);
    setStep('password');
  };

  const resendCode = async (targetEmail: string) => {
    const cleanEmail = targetEmail.trim().toLowerCase();
    const supabase = getBrowserSupabase();
    if (!supabase) throw new Error('unavailable');
    const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail);
    if (error) throw error;
  };

  const updatePassword = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setMessage('');
    if (password.length < 8) {
      setMessage('Use a password with at least 8 characters.');
      return;
    }
    if (password !== confirmation) {
      setMessage('The passwords do not match.');
      return;
    }
    const supabase = getBrowserSupabase();
    if (!supabase) {
      setMessage('Password reset is temporarily unavailable.');
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        setMessage(
          errorMessage(error).includes('session') || errorMessage(error).includes('expired')
            ? 'Your verification session expired. Request a new code to continue.'
            : 'Your password could not be updated. Please try again.'
        );
        if (errorMessage(error).includes('session') || errorMessage(error).includes('expired')) {
          setStep('email');
        }
        return;
      }
      const { error: signOutError } = await supabase.auth.signOut();
      setSignOutWarning(Boolean(signOutError));
      setStep('complete');
    } catch {
      setMessage('Your password could not be updated. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (step !== 'complete') return;
    const timer = window.setTimeout(() => {
      window.location.assign(routes.login);
    }, 4000);
    return () => window.clearTimeout(timer);
  }, [routes.login, step]);

  if (apiMode === 'demo' && step === 'email') {
    return (
      <div className="space-y-4">
        <RecoveryHeading portal={portal} />
        <p role="status" className="rounded-2xl border border-blue-200/20 bg-blue-950/25 px-3.5 py-3 text-xs text-blue-100">
          Email verification codes are available in live mode.
        </p>
        {onBack && <BackButton onClick={onBack} />}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {step !== 'complete' && <RecoveryHeading portal={portal} />}

      {step === 'email' && (
        <>
          <p className="text-xs leading-relaxed text-[#B8AEBF]">
            {isHindi ? 'अपने खाते से जुड़ा ईमेल दर्ज करें।' : 'Enter the email address associated with your account.'}
          </p>
          <form onSubmit={submitEmail} className="space-y-3">
            <label className="sr-only" htmlFor={`${portal}-recovery-email`}>Email address</label>
            <input
              id={`${portal}-recovery-email`}
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder={isHindi ? 'ईमेल पता' : 'Email address'}
              className="auth-recovery-input"
            />
            <BlossomButton type="submit" className="w-full" disabled={busy}>
              {busy ? 'Sending…' : 'Send verification code'}
            </BlossomButton>
          </form>
          {message && <p role="status" aria-live="polite" className="auth-recovery-message">{message}</p>}
        </>
      )}

      {step === 'code' && (
        <>
          <p role="status" aria-live="polite" className="auth-recovery-message">
            If an account exists for this email, a verification code has been sent. Please check your inbox and spam folder.
          </p>
          <OtpVerificationForm
            email={verifiedEmail}
            type="recovery"
            initialCooldown
            onVerify={verifyCode}
            onResend={resendCode}
            emailEditable
            onEmailChange={setEmail}
          />
        </>
      )}

      {step === 'password' && (
        <form onSubmit={updatePassword} className="space-y-4">
          <p className="text-xs text-[#B8AEBF]">Code verified for {verifiedEmail}</p>
          <PasswordField
            id={`${portal}-new-password`}
            label="New password"
            value={password}
            onChange={setPassword}
            visible={showPassword}
            onToggleVisibility={() => setShowPassword((visible) => !visible)}
          />
          <PasswordField
            id={`${portal}-confirm-password`}
            label="Confirm new password"
            value={confirmation}
            onChange={setConfirmation}
            visible={showConfirmation}
            onToggleVisibility={() => setShowConfirmation((visible) => !visible)}
          />
          <p className="text-[11px] text-[#B8AEBF]">Use at least 8 characters.</p>
          <BlossomButton type="submit" className="w-full" disabled={busy}>
            {busy ? 'Updating password…' : 'Update password'}
          </BlossomButton>
          {message && <p role="alert" className="auth-recovery-message">{message}</p>}
        </form>
      )}

      {step === 'complete' && (
        <div className="space-y-4">
          <p role="status" aria-live="polite" className="text-sm leading-relaxed text-[#D8D2DE]">
            {signOutWarning
              ? 'Your password is updated. Please sign out before signing in with your new password.'
              : 'Your password is updated and you have been signed out. Sign in with your new password.'}
          </p>
          <a href={routes.login} className="auth-recovery-button">
            Continue to {routes.label} sign in
          </a>
          <p className="text-center text-[11px] text-[#8E8795]">Returning to sign in shortly…</p>
        </div>
      )}

      {onBack && step === 'email' && <BackButton onClick={onBack} />}
    </div>
  );
};

const RecoveryHeading: React.FC<{ portal: AuthPortal }> = ({ portal }) => (
  <>
    <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#93C5FD]">
      {PORTAL_ROUTES[portal].label} account security
    </p>
    <h2 className="text-lg font-extrabold text-[#F8FAFC]">Reset your password</h2>
  </>
);

const BackButton: React.FC<{ onClick: () => void }> = ({ onClick }) => (
  <button type="button" onClick={onClick} className="auth-recovery-link">
    Back to sign in
  </button>
);

interface PasswordFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  visible: boolean;
  onToggleVisibility: () => void;
}

const PasswordField: React.FC<PasswordFieldProps> = ({
  id,
  label,
  value,
  onChange,
  visible,
  onToggleVisibility,
}) => (
  <div className="space-y-1.5">
    <label htmlFor={id} className="text-xs font-semibold text-[#D8D2DE]">{label}</label>
    <div className="relative">
      <input
        id={id}
        type={visible ? 'text' : 'password'}
        autoComplete="new-password"
        minLength={8}
        required
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="auth-recovery-input pr-12"
      />
      <button
        type="button"
        onClick={onToggleVisibility}
        aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
        aria-pressed={visible}
        className="auth-password-visibility"
      >
        {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  </div>
);
