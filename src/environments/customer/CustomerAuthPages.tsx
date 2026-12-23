import React, { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { usePlatform } from '../../context/PlatformContext';
import { BlossomButton } from '../../design-system/BlossomButton';
import {
  ForgotPasswordForm,
  OtpVerificationForm,
} from '../../components/auth/PasswordRecovery';
import { getBrowserSupabase } from '../../services/supabaseClient';

export const CustomerAuthPages: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { apiMode, customers, loginCustomer, registerCustomer, lang } = usePlatform();

  const isRegister = location.pathname === '/register';
  const [showForgotPassword, setShowForgotPassword] = useState(
    Boolean((location.state as { showForgotPassword?: boolean } | null)?.showForgotPassword)
  );
  const [showSignupVerification, setShowSignupVerification] = useState(false);
  const [email, setEmail] = useState<string>(
    apiMode === 'demo' ? 'devansh.preview@example.invalid' : ''
  );
  const [password, setPassword] = useState<string>('');
  const [fullName, setFullName] = useState<string>('');
  const [phone, setPhone] = useState<string>('');
  const [ageConfirmed, setAgeConfirmed] = useState<boolean>(false);

  return (
    <section className="max-w-md mx-auto rounded-[28px] verya-glass p-6 space-y-5">
      <div className="flex gap-2 p-1 rounded-full bg-[#09070D]/80 border border-pink-200/15">
        <button
          type="button"
          onClick={() => navigate('/login')}
          className={`flex-1 h-10 rounded-full text-xs font-bold ${
            !isRegister
              ? 'bg-gradient-to-r from-[#FF7EB6] to-[#FFB3D1] text-[#09070D]'
              : 'text-[#B8AEBF]'
          }`}
        >
          Customer Login
        </button>
        <button
          type="button"
          onClick={() => navigate('/register')}
          className={`flex-1 h-10 rounded-full text-xs font-bold ${
            isRegister
              ? 'bg-gradient-to-r from-[#FF7EB6] to-[#FFB3D1] text-[#09070D]'
              : 'text-[#B8AEBF]'
          }`}
        >
          18+ Register
        </button>
      </div>

      {!isRegister && showForgotPassword ? (
        <ForgotPasswordForm
          portal="customer"
          lang={lang}
          onBack={() => setShowForgotPassword(false)}
        />
      ) : isRegister && showSignupVerification ? (
        <div className="space-y-4">
          <p className="text-xs leading-relaxed text-[#B8AEBF]">
            A verification code was sent to your email. Enter it to activate your customer account.
          </p>
          <OtpVerificationForm
            email={email}
            type="signup"
            initialCooldown
            emailEditable
            onEmailChange={setEmail}
            onVerify={async (targetEmail, token) => {
              const supabase = getBrowserSupabase();
              if (!supabase) throw new Error('Auth is not configured.');
              const { error } = await supabase.auth.verifyOtp({
                email: targetEmail,
                token,
                type: 'signup',
              });
              if (error) throw error;
              navigate('/');
            }}
            onResend={async (targetEmail) => {
              const supabase = getBrowserSupabase();
              if (!supabase) throw new Error('Auth is not configured.');
              const { error } = await supabase.auth.resend({
                type: 'signup',
                email: targetEmail,
              });
              if (error) throw error;
            }}
          />
          <button
            type="button"
            onClick={() => setShowSignupVerification(false)}
            className="auth-recovery-link"
          >
            Back to registration
          </button>
        </div>
      ) : !isRegister ? (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const ok = await loginCustomer(email, password);
            if (ok) navigate('/');
          }}
          className="space-y-3"
        >
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Customer Email"
            className="w-full h-11 px-4 rounded-2xl bg-[#09070D]/80 border border-pink-200/20 text-xs text-[#F8FAFC]"
          />
          {apiMode === 'live' && (
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password"
              className="w-full h-11 px-4 rounded-2xl bg-[#09070D]/80 border border-pink-200/20 text-xs text-[#F8FAFC]"
            />
          )}
          {apiMode === 'demo' && (
            <div className="flex flex-wrap gap-1.5">
              {customers.map((c) => (
                <button
                  key={c.auth_user_id}
                  type="button"
                  onClick={() => setEmail(c.email)}
                  className="px-2.5 py-1 rounded-full text-[10px] bg-white/[0.06] border border-pink-200/15 text-[#FFB3D1]"
                >
                  {c.full_name} ({c.status})
                </button>
              ))}
            </div>
          )}
          <BlossomButton type="submit" className="w-full">
            Sign In with Verified UUID
          </BlossomButton>
          <button
            type="button"
            onClick={() => setShowForgotPassword(true)}
            className="auth-recovery-link w-full"
          >
            {lang === 'HI' ? 'पासवर्ड भूल गए?' : 'Forgot Password?'}
          </button>
        </form>
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const ok = await registerCustomer({
              fullName,
              email,
              phone,
              password,
              ageConfirmed,
            });
            if (ok === 'verification_required') {
              setShowSignupVerification(true);
            } else if (ok) {
              navigate('/');
            }
          }}
          className="space-y-3"
        >
          <input
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Full Name"
            className="w-full h-11 px-4 rounded-2xl bg-[#09070D]/80 border border-pink-200/20 text-xs text-[#F8FAFC]"
          />
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email Address"
            className="w-full h-11 px-4 rounded-2xl bg-[#09070D]/80 border border-pink-200/20 text-xs text-[#F8FAFC]"
          />
          <input
            required
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="10-digit mobile number"
            className="w-full h-11 px-4 rounded-2xl bg-[#09070D]/80 border border-pink-200/20 text-xs text-[#F8FAFC]"
          />
          {apiMode === 'live' && (
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password (min 8 characters)"
              className="w-full h-11 px-4 rounded-2xl bg-[#09070D]/80 border border-pink-200/20 text-xs text-[#F8FAFC]"
            />
          )}
          <label className="flex items-center gap-2 text-xs text-[#B8AEBF]">
            <input
              type="checkbox"
              checked={ageConfirmed}
              onChange={(e) => setAgeConfirmed(e.target.checked)}
              className="accent-[#FF7EB6]"
            />
            I confirm I am 18 years of age or older.
          </label>
          <BlossomButton type="submit" className="w-full">
            Create 18+ Customer Account
          </BlossomButton>
        </form>
      )}
    </section>
  );
};
