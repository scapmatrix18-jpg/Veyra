import React, { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { usePlatform } from '../../context/PlatformContext';
import type { CompanionTier } from '../../types/domain';
import { BlossomButton } from '../../design-system/BlossomButton';
import {
  ForgotPasswordForm,
  OtpVerificationForm,
} from '../../components/auth/PasswordRecovery';
import { getBrowserSupabase } from '../../services/supabaseClient';

const FALLBACK_CITIES: readonly string[] = [
  'Gurugram',
  'South Delhi',
  'Central Delhi',
  'Noida',
];

export const PartnerAuthPages: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const {
    apiMode,
    companions,
    activeCityNames,
    guardrails,
    loginPartner,
    applyAsPartner,
  } = usePlatform();

  const isRegister = location.pathname === '/partner/register';
  const [showForgotPassword, setShowForgotPassword] = useState(
    Boolean((location.state as { showForgotPassword?: boolean } | null)?.showForgotPassword)
  );
  const [showSignupVerification, setShowSignupVerification] = useState(false);
  const [showExistingVerification, setShowExistingVerification] = useState(false);
  const [email, setEmail] = useState<string>(
    (location.state as { email?: string } | null)?.email || ''
  );
  const [password, setPassword] = useState<string>('');
  const [name, setName] = useState<string>('');
  const [locality, setLocality] = useState<string>('Gurugram');
  const [tier, setTier] = useState<CompanionTier>('Comfort');
  const [rate, setRate] = useState<string>('1199');
  const [bio, setBio] = useState<string>('');
  const [ageGroup, setAgeGroup] = useState<string>('25');
  const [gender, setGender] = useState<string>('Other');
  const [languages, setLanguages] = useState<string>('English, Hindi');
  const [activities, setActivities] = useState<string>('Coffee & conversation');
  const [boundariesDraft, setBoundariesDraft] = useState<string>('Strictly public commercial venues only.');

  const cityOptions = activeCityNames.length > 0 ? activeCityNames : FALLBACK_CITIES;

  return (
    <section className="max-w-lg mx-auto rounded-[28px] verya-glass p-6 space-y-5">
      <div className="flex gap-2 p-1 rounded-full bg-[#09070D]/80 border border-pink-200/15">
        <button
          type="button"
          onClick={() => navigate('/partner/login')}
          className={`flex-1 h-10 rounded-full text-xs font-bold ${
            !isRegister
              ? 'bg-gradient-to-r from-[#FF7EB6] to-[#FFB3D1] text-[#09070D]'
              : 'text-[#B8AEBF]'
          }`}
        >
          Partner Sign In
        </button>
        <button
          type="button"
          onClick={() => navigate('/partner/register')}
          className={`flex-1 h-10 rounded-full text-xs font-bold ${
            isRegister
              ? 'bg-gradient-to-r from-[#FF7EB6] to-[#FFB3D1] text-[#09070D]'
              : 'text-[#B8AEBF]'
          }`}
        >
          Partner Onboarding
        </button>
      </div>

      {isRegister && showSignupVerification ? (
        <div className="space-y-4">
          <p className="text-xs leading-relaxed text-[#B8AEBF]">
            Verify your email code to continue directly to Partner Onboarding.
          </p>
          <OtpVerificationForm
            email={email}
            type="signup"
            initialCooldown
            emailEditable
            onEmailChange={setEmail}
            verifyLabel="Verify & continue onboarding"
            onVerify={async (targetEmail, token) => {
              const supabase = getBrowserSupabase();
              if (!supabase) throw new Error('Auth is not configured.');
              const { error } = await supabase.auth.verifyOtp({
                email: targetEmail,
                token,
                type: 'signup',
              });
              if (error) throw error;
              const applied = await applyAsPartner({
                name,
                locality,
                tier,
                hourlyRateINR: Number(rate),
                bio,
                boundaries: boundariesDraft,
                ageGroup,
                gender,
                languages: languages.split(',').map((s) => s.trim()).filter(Boolean),
                activities: activities.split(',').map((s) => s.trim()).filter(Boolean),
                email: targetEmail,
              });
              if (applied === true) {
                navigate('/partner/dashboard');
              } else {
                setShowSignupVerification(false);
              }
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
            Back to onboarding form
          </button>
        </div>
      ) : isRegister ? (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const result = await applyAsPartner({
              name,
              locality,
              tier,
              hourlyRateINR: Number(rate),
              bio,
              boundaries: boundariesDraft,
              ageGroup,
              gender,
              languages: languages.split(',').map((s) => s.trim()).filter(Boolean),
              activities: activities.split(',').map((s) => s.trim()).filter(Boolean),
              email: apiMode === 'live' ? email : undefined,
              password: apiMode === 'live' ? password : undefined,
            });
            if (result === 'verification_required') setShowSignupVerification(true);
            else if (result) navigate('/partner/dashboard');
          }}
          className="space-y-3"
        >
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Full Legal Name"
            className="w-full h-11 px-4 rounded-2xl bg-[#09070D]/80 border border-pink-200/20 text-xs text-[#F8FAFC]"
          />
          {apiMode === 'live' && (
            <>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Partner Email Address"
                className="w-full h-11 px-4 rounded-2xl bg-[#09070D]/80 border border-pink-200/20 text-xs text-[#F8FAFC]"
              />
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password (min 8 characters)"
                className="w-full h-11 px-4 rounded-2xl bg-[#09070D]/80 border border-pink-200/20 text-xs text-[#F8FAFC]"
              />
            </>
          )}
          <div className="grid grid-cols-2 gap-2.5">
            <select
              value={locality}
              onChange={(e) => setLocality(e.target.value)}
              className="h-11 px-3 rounded-2xl bg-[#09070D]/80 border border-pink-200/20 text-xs text-[#F8FAFC]"
            >
              {cityOptions.map((city) => (
                <option key={city} value={city}>{city}</option>
              ))}
            </select>
            <select
              value={tier}
              onChange={(e) => setTier(e.target.value as CompanionTier)}
              className="h-11 px-3 rounded-2xl bg-[#09070D]/80 border border-pink-200/20 text-xs text-[#F8FAFC]"
            >
              <option value="Essential">Essential (₹499–₹899)</option>
              <option value="Comfort">Comfort (₹900–₹1499)</option>
              <option value="Signature">Signature (₹1500–₹2999)</option>
            </select>
          </div>
          <input
            type="number"
            required
            value={rate}
            onChange={(e) => setRate(e.target.value)}
            placeholder={`Hourly Rate (₹${guardrails[tier].minHourlyINR}–₹${guardrails[tier].maxHourlyINR})`}
            className="w-full h-11 px-4 rounded-2xl bg-[#09070D]/80 border border-pink-200/20 text-xs text-[#F8FAFC]"
          />
          <textarea
            required
            rows={3}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="Public-venue hosting biography & approved interests..."
            className="w-full p-3 rounded-2xl bg-[#09070D]/80 border border-pink-200/20 text-xs text-[#F8FAFC]"
          />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div>
              <label className="block text-[10px] font-bold text-[#B8AEBF] mb-1">Age (18+)</label>
              <input
                required
                type="number"
                min="18"
                value={ageGroup}
                onChange={(e) => setAgeGroup(e.target.value)}
                className="w-full h-11 px-3 rounded-2xl bg-[#09070D]/80 border border-pink-200/20 text-xs text-[#F8FAFC]"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-[#B8AEBF] mb-1">Gender</label>
              <input
                required
                value={gender}
                onChange={(e) => setGender(e.target.value)}
                className="w-full h-11 px-3 rounded-2xl bg-[#09070D]/80 border border-pink-200/20 text-xs text-[#F8FAFC]"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-[#B8AEBF] mb-1">Languages (comma separated)</label>
              <input
                required
                value={languages}
                onChange={(e) => setLanguages(e.target.value)}
                className="w-full h-11 px-3 rounded-2xl bg-[#09070D]/80 border border-pink-200/20 text-xs text-[#F8FAFC]"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-[#B8AEBF] mb-1">Activities (comma separated)</label>
              <input
                required
                value={activities}
                onChange={(e) => setActivities(e.target.value)}
                className="w-full h-11 px-3 rounded-2xl bg-[#09070D]/80 border border-pink-200/20 text-xs text-[#F8FAFC]"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-[#B8AEBF] mb-1">Public-venue boundaries</label>
              <input
                required
                value={boundariesDraft}
                onChange={(e) => setBoundariesDraft(e.target.value)}
                className="w-full h-11 px-3 rounded-2xl bg-[#09070D]/80 border border-pink-200/20 text-xs text-[#F8FAFC]"
              />
            </div>
          </div>
          <BlossomButton type="submit" className="w-full">
            Submit Partner Application
          </BlossomButton>
        </form>
      ) : showForgotPassword ? (
        <ForgotPasswordForm portal="partner" onBack={() => setShowForgotPassword(false)} />
      ) : showExistingVerification ? (
        <div className="space-y-4">
          <p className="text-xs leading-relaxed text-[#B8AEBF]">
            Verify the email you used during partner registration. After verification, continue your application.
          </p>
          <OtpVerificationForm
            email={email}
            type="signup"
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
              navigate('/partner/register', { replace: true, state: { email: targetEmail } });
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
            onClick={() => setShowExistingVerification(false)}
            className="auth-recovery-link"
          >
            Back to partner sign in
          </button>
        </div>
      ) : apiMode === 'live' ? (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const ok = await loginPartner(email, password);
            if (ok) navigate('/partner/dashboard');
          }}
          className="space-y-3"
        >
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Partner Email"
            className="w-full h-11 px-4 rounded-2xl bg-[#09070D]/80 border border-pink-200/20 text-xs text-[#F8FAFC]"
          />
          <input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            className="w-full h-11 px-4 rounded-2xl bg-[#09070D]/80 border border-pink-200/20 text-xs text-[#F8FAFC]"
          />
          <BlossomButton type="submit" className="w-full">
            Sign In to Partner Portal
          </BlossomButton>
          <button
            type="button"
            onClick={() => setShowForgotPassword(true)}
            className="auth-recovery-link w-full"
          >
            Forgot Password?
          </button>
          <button
            type="button"
            onClick={() => setShowExistingVerification(true)}
            className="auth-recovery-link w-full"
          >
            Verify existing unconfirmed email
          </button>
        </form>
      ) : (
        <div className="space-y-3">
          <div className="space-y-2.5">
            <p className="text-xs text-[#B8AEBF]">Select a verified Partner Auth UUID:</p>
            {companions.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={async () => {
                  const ok = await loginPartner(c.auth_user_id || '');
                  if (ok) navigate('/partner/dashboard');
                }}
                className="w-full p-3.5 rounded-2xl bg-[#09070D]/80 border border-pink-200/15 flex items-center justify-between text-left hover:border-[#FF7EB6]"
              >
                <div>
                  <p className="text-xs font-bold text-[#F8FAFC]">{c.name}</p>
                  <p className="text-[11px] font-mono text-[#B8AEBF]">
                    {c.auth_user_id || 'UNLINKED (NULL UUID)'} • role={c.app_metadata_role}
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-pink-300/15 text-[#FFB3D1]">
                  {c.status}
                </span>
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setShowForgotPassword(true)}
            className="auth-recovery-link w-full"
          >
            Forgot Password?
          </button>
        </div>
      )}
    </section>
  );
};
