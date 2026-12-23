import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { getBrowserSupabase } from '../../services/supabaseClient';
import { getCanonicalAuthRedirectUrl } from '../../services/authRedirect';
import { usePlatform } from '../../context/PlatformContext';
import { BlossomButton } from '../../design-system/BlossomButton';

export type AuthPortal = 'customer' | 'partner' | 'admin';
type PortalLanguage = 'EN' | 'HI';

const PORTAL_ROUTES: Record<AuthPortal, { reset: string; login: string; label: string }> = {
  customer: { reset: '/reset-password', login: '/login', label: 'Customer' },
  partner: { reset: '/partner/reset-password', login: '/partner/login', label: 'Partner' },
  admin: { reset: '/admin/reset-password', login: '/admin/login', label: 'Admin' },
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RESEND_COOLDOWN_SECONDS = 60;
const VERIFY_TIMEOUT_MS = 8000;

function getErrorText(error: unknown): string {
  return error instanceof Error ? error.message.toLowerCase() : '';
}

function readRecoveryUrl(): {
  hasError: boolean;
  code: boolean;
  implicitAccessToken: string | null;
} {
  const query = new URLSearchParams(window.location.search);
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const hashToken = hash.get('type') === 'recovery' ? hash.get('access_token') : null;
  const queryToken = query.get('type') === 'recovery' ? query.get('access_token') : null;
  return {
    hasError: Boolean(
      query.get('error') ||
        query.get('error_code') ||
        hash.get('error') ||
        hash.get('error_code')
    ),
    code: Boolean(query.get('code')),
    implicitAccessToken: hashToken || queryToken,
  };
}

interface ForgotPasswordFormProps {
  portal: AuthPortal;
  onBack: () => void;
  lang?: PortalLanguage;
}

export const ForgotPasswordForm: React.FC<ForgotPasswordFormProps> = ({
  portal,
  onBack,
  lang = 'EN',
}) => {
  const { apiMode } = usePlatform();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [message, setMessage] = useState('');
  const [messageKind, setMessageKind] = useState<'info' | 'error'>('info');
  const cooldownTimer = useRef<number | null>(null);
  const isHindi = portal === 'customer' && lang === 'HI';

  useEffect(
    () => () => {
      if (cooldownTimer.current !== null) window.clearInterval(cooldownTimer.current);
    },
    []
  );

  const startCooldown = () => {
    setCooldown(RESEND_COOLDOWN_SECONDS);
    if (cooldownTimer.current !== null) window.clearInterval(cooldownTimer.current);
    cooldownTimer.current = window.setInterval(() => {
      setCooldown((remaining) => {
        if (remaining <= 1) {
          if (cooldownTimer.current !== null) window.clearInterval(cooldownTimer.current);
          cooldownTimer.current = null;
          return 0;
        }
        return remaining - 1;
      });
    }, 1000);
  };

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    setMessage('');

    if (!EMAIL_PATTERN.test(cleanEmail)) {
      setMessageKind('error');
      setMessage(isHindi ? 'कृपया एक मान्य ईमेल पता दर्ज करें।' : 'Enter a valid email address.');
      return;
    }
    if (cooldown > 0) return;

    if (apiMode === 'demo') {
      setMessageKind('info');
      setMessage('Password reset emails are available in live mode.');
      return;
    }

    const supabase = getBrowserSupabase();
    if (!supabase) {
      setMessageKind('error');
      setMessage('Password reset is temporarily unavailable. Please try again later.');
      return;
    }

    setBusy(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: getCanonicalAuthRedirectUrl(PORTAL_ROUTES[portal].reset),
      });
      if (error) {
        const errorText = getErrorText(error);
        if (
          error.status === 429 ||
          errorText.includes('rate limit') ||
          errorText.includes('too many') ||
          errorText.includes('security purposes') ||
          errorText.includes('60 seconds')
        ) {
          setMessageKind('info');
          setMessage('Too many requests. Please wait 60 seconds before trying again.');
          startCooldown();
        } else if (
          error.status === 404 ||
          errorText.includes('user not found') ||
          errorText.includes('email not found') ||
          errorText.includes('no user')
        ) {
          setMessageKind('info');
          setMessage(
            isHindi
              ? 'यदि इस ईमेल का खाता मौजूद है, तो पासवर्ड रीसेट लिंक भेज दिया गया है। कृपया इनबॉक्स और स्पैम फ़ोल्डर देखें।'
              : 'If an account exists for this email, a password reset link has been sent. Please check your inbox and spam folder.'
          );
          startCooldown();
        } else {
          setMessageKind('error');
          setMessage('We could not send the request right now. Please try again later.');
        }
        return;
      }

      setMessageKind('info');
      setMessage(
        isHindi
          ? 'यदि इस ईमेल का खाता मौजूद है, तो पासवर्ड रीसेट लिंक भेज दिया गया है। कृपया इनबॉक्स और स्पैम फ़ोल्डर देखें।'
          : 'If an account exists for this email, a password reset link has been sent. Please check your inbox and spam folder.'
      );
      startCooldown();
    } catch {
      setMessageKind('error');
      setMessage('We could not send the request right now. Please try again later.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4" aria-labelledby="forgot-password-title">
      <div>
        <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#93C5FD]">
          {PORTAL_ROUTES[portal].label} account security
        </p>
        <h2 id="forgot-password-title" className="mt-2 text-lg font-extrabold text-[#F8FAFC]">
          {isHindi ? 'पासवर्ड रीसेट करें' : 'Forgot your password?'}
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-[#B8AEBF]">
          {isHindi
            ? 'अपने खाते से जुड़ा ईमेल दर्ज करें।'
            : 'Enter the email address associated with your account.'}
        </p>
      </div>
      <form onSubmit={submit} className="space-y-3">
        <label className="sr-only" htmlFor={`${portal}-reset-email`}>Email address</label>
        <input
          id={`${portal}-reset-email`}
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder={isHindi ? 'ईमेल पता' : 'Email address'}
          className="auth-recovery-input"
        />
        <BlossomButton type="submit" className="w-full" disabled={busy || cooldown > 0}>
          {busy
            ? (isHindi ? 'भेजा जा रहा है…' : 'Sending…')
            : cooldown > 0
              ? `${isHindi ? 'पुनः प्रयास' : 'Resend available in'} ${cooldown}s`
              : (isHindi ? 'रीसेट लिंक भेजें' : 'Send reset link')}
        </BlossomButton>
      </form>
      {message && (
        <p
          role="status"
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
      <button
        type="button"
        onClick={onBack}
        className="auth-recovery-link"
      >
        {isHindi ? 'लॉगिन पर वापस जाएँ' : 'Back to sign in'}
      </button>
    </div>
  );
};

type ResetState = 'verifying' | 'ready' | 'invalid' | 'complete';

export const ResetPasswordPage: React.FC<{ portal: AuthPortal }> = ({ portal }) => {
  const { apiMode } = usePlatform();
  const navigate = useNavigate();
  const [state, setState] = useState<ResetState>('verifying');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [signOutWarning, setSignOutWarning] = useState(false);
  const portalRoutes = PORTAL_ROUTES[portal];
  const initialLink = useRef(readRecoveryUrl());

  useEffect(() => {
    if (apiMode === 'demo') {
      setState('invalid');
      setErrorMessage('Password reset is available in live mode.');
      return;
    }
    if (initialLink.current.hasError) {
      setState('invalid');
      setErrorMessage('This password reset link is invalid or has expired.');
      return;
    }

    const supabase = getBrowserSupabase();
    if (!supabase) {
      setState('invalid');
      setErrorMessage('Password reset is temporarily unavailable. Please request a new link later.');
      return;
    }

    let active = true;
    let timeoutId = 0;
    let authorized = false;
    const allowPasswordUpdate = () => {
      if (!active || authorized) return;
      authorized = true;
      window.clearTimeout(timeoutId);
      window.history.replaceState(window.history.state, '', window.location.pathname);
      setErrorMessage('');
      setState('ready');
    };

    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (
        session &&
        (event === 'PASSWORD_RECOVERY' ||
          (event === 'SIGNED_IN' && initialLink.current.code))
      ) {
        allowPasswordUpdate();
      }
    });

    void supabase.auth
      .getSession()
      .then(({ data: sessionData, error }) => {
        if (error && active && !authorized) {
          window.clearTimeout(timeoutId);
          setState('invalid');
          setErrorMessage('We could not verify this reset link. Please request a fresh link.');
        } else if (
          active &&
          sessionData.session &&
          initialLink.current.implicitAccessToken === sessionData.session.access_token
        ) {
          allowPasswordUpdate();
        }
      })
      .catch(() => {
        if (active && !authorized) {
          window.clearTimeout(timeoutId);
          setState('invalid');
          setErrorMessage('We could not verify this reset link. Please request a fresh link.');
        }
      });

    timeoutId = window.setTimeout(() => {
      if (active && !authorized) {
        setState('invalid');
        setErrorMessage('We could not verify this reset link. It may have expired or already been used.');
      }
    }, VERIFY_TIMEOUT_MS);

    return () => {
      active = false;
      window.clearTimeout(timeoutId);
      data.subscription.unsubscribe();
    };
  }, [apiMode]);

  useEffect(() => {
    if (state !== 'complete') return;
    const timer = window.setTimeout(
      () => navigate(portalRoutes.login, { replace: true }),
      4000
    );
    return () => window.clearTimeout(timer);
  }, [navigate, portalRoutes.login, state]);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage('');
    if (password.length < 8) {
      setErrorMessage('Use a password with at least 8 characters.');
      return;
    }
    if (password !== confirmation) {
      setErrorMessage('The passwords do not match.');
      return;
    }
    const supabase = getBrowserSupabase();
    if (!supabase) {
      setErrorMessage('Password reset is temporarily unavailable.');
      return;
    }

    setBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        const errorText = getErrorText(error);
        if (
          error.status === 401 ||
          error.status === 403 ||
          errorText.includes('session') ||
          errorText.includes('expired') ||
          errorText.includes('invalid token') ||
          errorText.includes('jwt')
        ) {
          setState('invalid');
          setErrorMessage('This password reset link is invalid or has expired. Request a fresh link to continue.');
        } else {
          setErrorMessage('Your password could not be updated. Please try again.');
        }
        return;
      }
      const { error: signOutError } = await supabase.auth.signOut();
      setSignOutWarning(Boolean(signOutError));
      setState('complete');
    } catch {
      setErrorMessage('Your password could not be updated. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="auth-recovery-card" aria-labelledby="reset-password-title">
      <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#93C5FD]">
        {portalRoutes.label} account security
      </p>
      <h1 id="reset-password-title" className="mt-2 text-xl font-extrabold text-[#F8FAFC]">
        {state === 'complete' ? 'Password updated' : 'Set a new password'}
      </h1>

      {state === 'verifying' && (
        <p role="status" aria-live="polite" className="mt-4 text-sm text-[#B8AEBF]">
          Verifying your secure reset link…
        </p>
      )}

      {state === 'ready' && (
        <form onSubmit={submit} className="mt-5 space-y-4">
          <PasswordField
            id={`${portal}-new-password`}
            label="New password"
            value={password}
            onChange={setPassword}
            visible={showPassword}
            onToggleVisibility={() => setShowPassword((visible) => !visible)}
            autoComplete="new-password"
          />
          <PasswordField
            id={`${portal}-confirm-password`}
            label="Confirm new password"
            value={confirmation}
            onChange={setConfirmation}
            visible={showConfirmation}
            onToggleVisibility={() => setShowConfirmation((visible) => !visible)}
            autoComplete="new-password"
          />
          <p className="text-[11px] text-[#B8AEBF]">Use at least 8 characters.</p>
          <BlossomButton type="submit" className="w-full" disabled={busy}>
            {busy ? 'Updating password…' : 'Update password'}
          </BlossomButton>
        </form>
      )}

      {state === 'invalid' && (
        <div className="mt-4 space-y-4">
          <p role="alert" className="text-sm leading-relaxed text-[#D8D2DE]">
            {errorMessage}
          </p>
          <Link
            to={portalRoutes.login}
            state={{ showForgotPassword: true }}
            className="auth-recovery-button"
          >
            Request a fresh reset link
          </Link>
        </div>
      )}

      {state === 'complete' && (
        <div className="mt-4 space-y-4">
          <p role="status" aria-live="polite" className="text-sm leading-relaxed text-[#D8D2DE]">
            {signOutWarning
              ? 'Your password is updated. Please sign out before signing in with your new password.'
              : 'Your password is updated. You have been signed out; sign in with your new password.'}
          </p>
          {signOutWarning && (
            <p className="text-xs leading-relaxed text-amber-200">
              Automatic sign-out could not be confirmed. Please sign out before using your new password.
            </p>
          )}
          <button
            type="button"
            onClick={() => navigate(portalRoutes.login, { replace: true })}
            className="auth-recovery-button"
          >
            Continue to {portalRoutes.label} sign in
          </button>
          <p className="text-center text-[11px] text-[#8E8795]">Returning to sign in shortly…</p>
        </div>
      )}

      {errorMessage && state === 'ready' && (
        <p role="alert" className="mt-4 text-xs leading-relaxed text-red-200">{errorMessage}</p>
      )}
    </section>
  );
};

interface PasswordFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  visible: boolean;
  onToggleVisibility: () => void;
  autoComplete: string;
}

const PasswordField: React.FC<PasswordFieldProps> = ({
  id,
  label,
  value,
  onChange,
  visible,
  onToggleVisibility,
  autoComplete,
}) => (
  <div className="space-y-1.5">
    <label htmlFor={id} className="text-xs font-semibold text-[#D8D2DE]">{label}</label>
    <div className="relative">
      <input
        id={id}
        type={visible ? 'text' : 'password'}
        autoComplete={autoComplete}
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
