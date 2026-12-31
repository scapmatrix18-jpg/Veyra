import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { usePlatform } from '../../context/PlatformContext';
import { formatINR } from '../../services/pricing';
import { BlossomButton } from '../../design-system/BlossomButton';
import { StatusBadge } from '../../design-system/StatusBadge';
import { ForgotPasswordForm } from '../../components/auth/PasswordRecovery';
import type { AdminSubRole } from '../../types/domain';

export const AdminLoginPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { apiMode, adminSubRole, loginAdmin } = usePlatform();
  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [showForgotPassword, setShowForgotPassword] = useState(
    Boolean((location.state as { showForgotPassword?: boolean } | null)?.showForgotPassword)
  );

  return (
    <section className="max-w-md mx-auto rounded-[28px] verya-glass p-6 space-y-4">
      <span className="px-3 py-1 rounded-full text-[10px] font-bold bg-red-500/20 text-red-200">
        401 Protected Route • Server JWT Required
      </span>
      <h1 className="text-lg font-extrabold text-[#F8FAFC]">Admin Control Center Sign In</h1>
      <p className="text-xs text-[#B8AEBF]">
        Hardcoded PIN fallback retired. Authenticate with a server-verified ADMIN JWT.
      </p>

      {showForgotPassword ? (
        <ForgotPasswordForm portal="admin" onBack={() => setShowForgotPassword(false)} />
      ) : apiMode === 'live' ? (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const ok = await loginAdmin(email, password);
            if (ok) navigate('/admin/dashboard');
          }}
          className="space-y-3"
        >
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Admin Email"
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
            Sign In to Admin Command Center
          </BlossomButton>
          <button
            type="button"
            onClick={() => setShowForgotPassword(true)}
            className="auth-recovery-link w-full"
          >
            Forgot Password?
          </button>
        </form>
      ) : (
        <div className="space-y-3">
          <BlossomButton
            type="button"
            className="w-full"
            onClick={async () => {
              const ok = await loginAdmin();
              if (ok) navigate('/admin/dashboard');
            }}
          >
            Authenticate as {adminSubRole}
          </BlossomButton>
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

export const AdminDashboardPage: React.FC = () => {
  const { bookings, companions, incidents, payouts, rankingConfig } = usePlatform();

  return (
    <section className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-3xl verya-glass p-4">
          <p className="text-[11px] text-[#B8AEBF]">Total Bookings</p>
          <p className="text-2xl font-black text-[#F8FAFC] mt-1">{bookings.length}</p>
        </div>
        <div className="rounded-3xl verya-glass p-4">
          <p className="text-[11px] text-[#B8AEBF]">Approved Partners</p>
          <p className="text-2xl font-black text-[#FF7EB6] mt-1">
            {companions.filter((c) => c.status === 'APPROVED').length}
          </p>
        </div>
        <div className="rounded-3xl verya-glass p-4">
          <p className="text-[11px] text-[#B8AEBF]">Open Safety Alerts</p>
          <p className="text-2xl font-black text-red-300 mt-1">
            {incidents.filter((i) => i.status === 'OPEN').length}
          </p>
        </div>
        <div className="rounded-3xl verya-glass p-4">
          <p className="text-[11px] text-[#B8AEBF]">Pending Payouts</p>
          <p className="text-xl font-mono font-black text-emerald-300 mt-1">
            {formatINR(
              payouts
                .filter((p) => p.status === 'PENDING_RECONCILIATION')
                .reduce((s, p) => s + p.net_payable_paise, 0)
            )}
          </p>
        </div>
      </div>

      <div className="rounded-3xl verya-glass p-4 text-xs text-[#B8AEBF] flex flex-wrap justify-between gap-2">
        <span>Production Ranking Status:</span>
        <span className="font-mono text-amber-300 font-bold">
          {rankingConfig.enabled ? 'ENABLED' : 'DISABLED (PENDING_OWNER_APPROVAL)'}
        </span>
      </div>
    </section>
  );
};

export const AdminVerificationsPage: React.FC = () => {
  const {
    adminSubRole,
    companions,
    verificationDocs,
    adminToggleVerifyFlag,
    adminApproveCompanion,
    adminGenerateSignedKycUrl,
    notify,
  } = usePlatform();

  const [signedUrl, setSignedUrl] = useState<{ compId: string; url: string; secs: number } | null>(
    null
  );

  useEffect(() => {
    if (!signedUrl || signedUrl.secs <= 0) {
      setSignedUrl(null);
      return;
    }
    const timer = window.setInterval(() => {
      setSignedUrl((prev) =>
        prev && prev.secs > 1 ? { ...prev, secs: prev.secs - 1 } : null
      );
    }, 1000);
    return () => window.clearInterval(timer);
  }, [signedUrl?.secs]);

  const canVerify =
    adminSubRole === 'SUPER_ADMIN' || adminSubRole === 'VERIFICATION_OFFICER';

  return (
    <section className="space-y-4">
      <h1 className="text-lg font-extrabold text-[#F8FAFC]">
        Partner KYC Verification & Role Promotion Queue
      </h1>
      {companions.map((comp) => {
        const govtDoc = verificationDocs.find(
          (d) => d.companion_id === comp.id && d.doc_type === 'GOVT_ID'
        );
        return (
          <div key={comp.id} className="rounded-[26px] verya-glass p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-extrabold text-[#F8FAFC]">
                {comp.name} ({comp.id})
              </h2>
              <p className="text-[11px] font-mono text-[#B8AEBF]">
                KYC Ref: {canVerify ? comp.kyc_ref : '[REDACTED]'} • role={comp.app_metadata_role}
              </p>
            </div>
            <StatusBadge status={comp.status} />
          </div>

          {signedUrl && signedUrl.compId === comp.id && (
            <div className="rounded-2xl bg-pink-400/15 border border-[#FF7EB6]/40 p-3 text-xs text-pink-100 font-mono break-all">
              Signed Private URL ({signedUrl.secs}s remaining): {signedUrl.url}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <BlossomButton
              type="button"
              variant="secondary"
              disabled={!govtDoc}
              onClick={async () => {
                if (!govtDoc) {
                  notify('error', '404 No KYC Document', 'No Govt ID document on file for this partner.');
                  return;
                }
                const url = await adminGenerateSignedKycUrl(comp.id, govtDoc.storage_path);
                if (url) setSignedUrl({ compId: comp.id, url, secs: 60 });
              }}
            >
              Generate 60s Signed KYC URL
            </BlossomButton>

            <BlossomButton
              type="button"
              variant="secondary"
              onClick={() => void adminToggleVerifyFlag(comp.id, 'id_verified')}
            >
              ID Verified: {comp.id_verified ? 'YES' : 'NO'}
            </BlossomButton>

            <BlossomButton
              type="button"
              variant="secondary"
              onClick={() => void adminToggleVerifyFlag(comp.id, 'interview_passed')}
            >
              Interview Passed: {comp.interview_passed ? 'YES' : 'NO'}
            </BlossomButton>

            <BlossomButton
              type="button"
              onClick={() => void adminApproveCompanion(comp.id)}
            >
              Approve & Promote to PARTNER
            </BlossomButton>
          </div>
        </div>
        );
      })}
    </section>
  );
};

export const AdminPartnersCustomersPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    companions,
    customers,
    adminApproveCompanion,
    adminSuspendCompanion,
    adminToggleCustomerStatus,
  } = usePlatform();

  return (
    <section className="space-y-6">
      <div className="space-y-3">
        <h1 className="text-lg font-extrabold text-[#F8FAFC]">Partners & Companions</h1>
        {companions.map((comp) => (
          <div
            key={comp.id}
            className="rounded-[26px] verya-glass p-4 flex flex-wrap items-center justify-between gap-3"
          >
            <div>
              <p className="text-sm font-extrabold text-[#F8FAFC]">
                {comp.name} • {comp.locality} ({comp.tier})
              </p>
              <p className="text-[11px] text-[#B8AEBF]">
                Status: {comp.status} • ID: {comp.id_verified ? 'Verified' : 'Pending'} •
                Interview: {comp.interview_passed ? 'Passed' : 'Pending'} • Role:{' '}
                {comp.app_metadata_role}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <BlossomButton
                type="button"
                onClick={async () => {
                  const ok = await adminApproveCompanion(comp.id);
                  if (!ok && (!comp.id_verified || !comp.interview_passed)) {
                    navigate('/admin/verifications');
                  }
                }}
              >
                Approve Partner
              </BlossomButton>
              <BlossomButton
                type="button"
                variant="danger"
                onClick={() => void adminSuspendCompanion(comp.id)}
              >
                Suspend
              </BlossomButton>
            </div>
          </div>
        ))}
      </div>

      <div className="space-y-3">
        <h2 className="text-lg font-extrabold text-[#F8FAFC]">Customers Directory</h2>
        {customers.map((cust) => (
          <div
            key={cust.auth_user_id}
            className="rounded-[26px] verya-glass p-4 flex flex-wrap items-center justify-between gap-3"
          >
            <div>
              <p className="text-sm font-bold text-[#F8FAFC]">
                {cust.full_name} ({cust.status})
              </p>
              <p className="text-[11px] font-mono text-[#B8AEBF]">
                {cust.auth_user_id} • {cust.email}
              </p>
            </div>
            <BlossomButton
              type="button"
              variant={cust.status === 'ACTIVE' ? 'danger' : 'secondary'}
              onClick={() => void adminToggleCustomerStatus(cust.auth_user_id)}
            >
              {cust.status === 'ACTIVE' ? 'Suspend Customer' : 'Reactivate Customer'}
            </BlossomButton>
          </div>
        ))}
      </div>
    </section>
  );
};

export const AdminCitiesVenuesPage: React.FC = () => {
  const {
    adminHydrating,
    cities,
    venues,
    categories,
    adminToggleCity,
    adminAddCity,
    adminAddVenue,
    adminToggleVenue,
    adminToggleCategory,
    adminAddCategory,
  } = usePlatform();

  const [cityName, setCityName] = useState<string>('');
  const [venueName, setVenueName] = useState<string>('');
  const [venueAddr, setVenueAddr] = useState<string>('');
  const [venueLocality, setVenueLocality] = useState<string>('Gurugram');
  const [venueLat, setVenueLat] = useState<string>('');
  const [venueLng, setVenueLng] = useState<string>('');
  const [venueRadius, setVenueRadius] = useState<string>('300');
  const [categoryName, setCategoryName] = useState<string>('');

  return (
    <section className="space-y-5">
      {adminHydrating && (
        <div aria-busy="true" aria-label="Loading cities, venues, and categories" className="space-y-3">
          <div className="h-24 rounded-[28px] bg-white/[0.06] animate-pulse" />
          <div className="h-32 rounded-[28px] bg-white/[0.06] animate-pulse" />
          <div className="h-20 rounded-[28px] bg-white/[0.06] animate-pulse" />
        </div>
      )}
      <div className="rounded-[28px] verya-glass p-5 space-y-3">
        <h1 className="text-base font-extrabold text-[#F8FAFC]">
          Cities & Service Locations (SUPER_ADMIN Only)
        </h1>
        <div className="flex flex-wrap gap-2">
          {cities.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => void adminToggleCity(c.id)}
              className={`h-10 px-4 rounded-full text-xs font-bold border ${
                c.active
                  ? 'bg-emerald-500/20 border-emerald-400/30 text-emerald-200'
                  : 'bg-red-500/15 border-red-400/30 text-red-200'
              }`}
            >
              {c.name}: {c.active ? 'ENABLED' : 'DISABLED'}
            </button>
          ))}
        </div>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await adminAddCity(cityName);
            setCityName('');
          }}
          className="flex gap-2"
        >
          <input
            value={cityName}
            onChange={(e) => setCityName(e.target.value)}
            placeholder="New NCR City Name"
            className="flex-1 h-11 px-4 rounded-2xl bg-[#09070D]/80 border border-pink-200/20 text-xs text-[#F8FAFC]"
          />
          <BlossomButton type="submit">Add City</BlossomButton>
        </form>
      </div>

      <div className="rounded-[28px] verya-glass p-5 space-y-3">
        <h2 className="text-base font-extrabold text-[#F8FAFC]">
          Approved Public Commercial Venues
        </h2>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await adminAddVenue(
              venueName,
              venueLocality,
              venueAddr,
              venueLat.trim() ? Number(venueLat) : null,
              venueLng.trim() ? Number(venueLng) : null,
              venueRadius.trim() ? Number(venueRadius) : 300
            );
            setVenueName('');
            setVenueAddr('');
            setVenueLat('');
            setVenueLng('');
            setVenueRadius('300');
          }}
          className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-2.5"
        >
          <input
            required
            value={venueName}
            onChange={(e) => setVenueName(e.target.value)}
            placeholder="Venue Name"
            className="h-11 px-3.5 rounded-2xl bg-[#09070D]/80 border border-pink-200/20 text-xs text-[#F8FAFC]"
          />
          <input
            required
            value={venueAddr}
            onChange={(e) => setVenueAddr(e.target.value)}
            placeholder="Public Street Address"
            className="h-11 px-3.5 rounded-2xl bg-[#09070D]/80 border border-pink-200/20 text-xs text-[#F8FAFC]"
          />
          <select
            value={venueLocality}
            onChange={(e) => setVenueLocality(e.target.value)}
            className="h-11 px-3 rounded-2xl bg-[#09070D]/80 border border-pink-200/20 text-xs text-[#F8FAFC]"
          >
            {cities.map((c) => (
              <option key={c.id} value={c.name}>{c.name}</option>
            ))}
          </select>
          <input
            value={venueLat}
            onChange={(e) => setVenueLat(e.target.value)}
            type="number"
            step="any"
            placeholder="Latitude"
            className="h-11 px-3.5 rounded-2xl bg-[#09070D]/80 border border-pink-200/20 text-xs text-[#F8FAFC]"
          />
          <input
            value={venueLng}
            onChange={(e) => setVenueLng(e.target.value)}
            type="number"
            step="any"
            placeholder="Longitude"
            className="h-11 px-3.5 rounded-2xl bg-[#09070D]/80 border border-pink-200/20 text-xs text-[#F8FAFC]"
          />
          <input
            value={venueRadius}
            onChange={(e) => setVenueRadius(e.target.value)}
            type="number"
            min="0"
            placeholder="Radius meters"
            className="h-11 px-3.5 rounded-2xl bg-[#09070D]/80 border border-pink-200/20 text-xs text-[#F8FAFC]"
          />
          <BlossomButton type="submit">Add Public Venue</BlossomButton>
        </form>

        <div className="space-y-2 pt-2">
          {venues.map((v) => (
            <div
              key={v.id}
              className="rounded-2xl bg-[#09070D]/75 border border-white/10 p-3 flex items-center justify-between gap-2 text-xs"
            >
              <div>
                <p className="font-bold text-[#F8FAFC]">
                  {v.name} ({v.locality})
                </p>
                <p className="text-[11px] text-[#B8AEBF]">{v.address}</p>
                {v.lat != null && v.lng != null && (
                  <p className="text-[10px] font-mono text-[#B8AEBF]">
                    {v.lat}, {v.lng} • {v.geofence_radius_m ?? 300}m
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => void adminToggleVenue(v.id)}
                className={`h-9 px-3.5 rounded-full text-[11px] font-bold ${
                  v.active ? 'bg-emerald-500/20 text-emerald-200' : 'bg-red-500/20 text-red-200'
                }`}
              >
                {v.active ? 'ACTIVE' : 'DISABLED'}
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-[28px] verya-glass p-5 space-y-3">
        <h2 className="text-base font-extrabold text-[#F8FAFC]">
          Approved Activity Categories
        </h2>
        <div className="flex flex-wrap gap-2">
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => void adminToggleCategory(cat.id)}
              className={`h-10 px-3.5 rounded-full text-xs font-bold border ${
                cat.active
                  ? 'bg-pink-300/15 border-pink-200/25 text-[#FFB3D1]'
                  : 'bg-white/[0.04] border-white/10 text-[#B8AEBF] line-through'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await adminAddCategory(categoryName);
            setCategoryName('');
          }}
          className="flex gap-2"
        >
          <input
            value={categoryName}
            onChange={(e) => setCategoryName(e.target.value)}
            placeholder="New approved public category"
            className="flex-1 h-11 px-4 rounded-2xl bg-[#09070D]/80 border border-pink-200/20 text-xs text-[#F8FAFC]"
          />
          <BlossomButton type="submit">Add Category</BlossomButton>
        </form>
      </div>
    </section>
  );
};

export const AdminPaymentsDisputesPage: React.FC = () => {
  const {
    payouts,
    bookings,
    incidents,
    adminSettlePayout,
    adminProcessRefund,
    adminResolveIncident,
  } = usePlatform();

  return (
    <section className="space-y-5">
      <div className="space-y-3">
        <h1 className="text-lg font-extrabold text-[#F8FAFC]">
          Partner Payouts (Booking-Scoped Safety Hold)
        </h1>
        {payouts.map((p) => {
          const linkedHold = incidents.some(
            (i) =>
              i.booking_id === p.booking_id &&
              i.status === 'OPEN' &&
              ['HIGH', 'CRITICAL'].includes(i.severity)
          );
          return (
            <div
              key={p.id}
              className="rounded-[26px] verya-glass p-4 flex flex-wrap items-center justify-between gap-3 text-xs"
            >
              <div>
                <p className="font-mono font-bold text-[#FFB3D1]">
                  {p.id} • Booking {p.booking_id} • {p.companion_name}
                </p>
                <p className="text-[#B8AEBF] mt-0.5">
                  Net Payable:{' '}
                  <strong className="text-emerald-300">{formatINR(p.net_payable_paise)}</strong> •{' '}
                  {p.status}
                </p>
              </div>
              {p.status === 'PENDING_RECONCILIATION' ? (
                <BlossomButton
                  type="button"
                  variant={linkedHold ? 'danger' : 'primary'}
                  onClick={() => void adminSettlePayout(p.id)}
                >
                  {linkedHold ? 'Blocked by Linked Incident' : 'Settle Payout'}
                </BlossomButton>
              ) : (
                <StatusBadge status="SETTLED" />
              )}
            </div>
          );
        })}
      </div>

      <div className="space-y-3">
        <h2 className="text-lg font-extrabold text-[#F8FAFC]">Refund Authorisation Queue</h2>
        {bookings
          .filter((b) => ['REFUND_PENDING', 'REFUNDED'].includes(b.status))
          .map((bk) => (
            <div
              key={bk.id}
              className="rounded-[26px] verya-glass p-4 flex items-center justify-between text-xs"
            >
              <div>
                <p className="font-mono font-bold text-[#FFB3D1]">
                  {bk.id} • {bk.status}
                </p>
                <p className="text-[#B8AEBF]">Eligible Refund: {formatINR(bk.refund_paise)}</p>
              </div>
              {bk.status === 'REFUND_PENDING' ? (
                <BlossomButton type="button" onClick={() => void adminProcessRefund(bk.id)}>
                  Authorise Refund
                </BlossomButton>
              ) : (
                <StatusBadge status="REFUNDED" />
              )}
            </div>
          ))}
      </div>

      <div className="space-y-3">
        <h2 className="text-lg font-extrabold text-[#F8FAFC]">Safety Incidents & Disputes</h2>
        {incidents.map((inc) => (
          <div
            key={inc.id}
            className="rounded-[26px] verya-glass p-4 flex flex-wrap items-center justify-between gap-3 text-xs"
          >
            <div>
              <p className="font-mono font-bold text-red-300">
                {inc.id} • Booking {inc.booking_id} • {inc.severity} ({inc.status})
              </p>
              <p className="text-[#B8AEBF] mt-0.5">{inc.description}</p>
            </div>
            {inc.status === 'OPEN' && (
              <BlossomButton
                type="button"
                variant="secondary"
                onClick={() => void adminResolveIncident(inc.id)}
              >
                Resolve Incident
              </BlossomButton>
            )}
          </div>
        ))}
      </div>
    </section>
  );
};

export const AdminAccountLinksAuditPage: React.FC = () => {
  const { bookings, customers, companions, auditLogs, adminLinkAccountUuid } = usePlatform();
  const [bkId, setBkId] = useState<string>(bookings[0]?.id || '');
  const [custUuid, setCustUuid] = useState<string>(customers[0]?.auth_user_id || '');
  const [compId, setCompId] = useState<string>(companions[0]?.id || '');
  const [partUuid, setPartUuid] = useState<string>('');

  return (
    <section className="space-y-5">
      <div className="rounded-[28px] verya-glass p-5 space-y-4">
        <h1 className="text-base font-extrabold text-[#F8FAFC]">
          Legacy Seed Record UUID Linking (SUPER_ADMIN Only)
        </h1>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <select
            value={bkId}
            onChange={(e) => setBkId(e.target.value)}
            className="h-11 px-3 rounded-2xl bg-[#09070D]/80 border border-pink-200/20 text-xs text-[#F8FAFC]"
          >
            {bookings.map((b) => (
              <option key={b.id} value={b.id}>
                {b.id} (uuid={b.customer_user_id || 'NULL'})
              </option>
            ))}
          </select>
          <select
            value={custUuid}
            onChange={(e) => setCustUuid(e.target.value)}
            className="h-11 px-3 rounded-2xl bg-[#09070D]/80 border border-pink-200/20 text-xs text-[#F8FAFC]"
          >
            {customers.map((c) => (
              <option key={c.auth_user_id} value={c.auth_user_id}>
                {c.auth_user_id} ({c.full_name})
              </option>
            ))}
          </select>
          <BlossomButton
            type="button"
            onClick={() => void adminLinkAccountUuid('BOOKING_CUSTOMER', bkId, custUuid)}
          >
            Link Booking UUID
          </BlossomButton>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <select
            value={compId}
            onChange={(e) => setCompId(e.target.value)}
            className="h-11 px-3 rounded-2xl bg-[#09070D]/80 border border-pink-200/20 text-xs text-[#F8FAFC]"
          >
            {companions.map((c) => (
              <option key={c.id} value={c.id}>
                {c.id} — {c.name} ({c.auth_user_id || 'NULL'})
              </option>
            ))}
          </select>
          <input
            value={partUuid}
            onChange={(e) => setPartUuid(e.target.value)}
            placeholder="Target auth.users UUID"
            className="h-11 px-3 rounded-2xl bg-[#09070D]/80 border border-pink-200/20 text-xs font-mono text-[#F8FAFC]"
          />
          <BlossomButton
            type="button"
            variant="secondary"
            onClick={() => void adminLinkAccountUuid('COMPANION_PARTNER', compId, partUuid)}
          >
            Link Partner UUID
          </BlossomButton>
        </div>
      </div>

      <div className="rounded-[28px] verya-glass p-5 space-y-2.5">
        <h2 className="text-sm font-extrabold text-[#F8FAFC]">
          Append-Only Audit Logs ({auditLogs.length})
        </h2>
        <div className="space-y-1.5 max-h-72 overflow-y-auto">
          {auditLogs.map((log) => (
            <div
              key={log.id}
              className="rounded-xl bg-[#09070D]/80 border border-white/10 px-3 py-2 text-[11px] font-mono flex flex-wrap justify-between gap-2"
            >
              <span className="text-[#FFB3D1]">
                [{log.role}] {log.action}
              </span>
              <span className="text-[#B8AEBF]">{log.entity}</span>
              <span className="text-zinc-500">{log.created_at}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

export const AdminConfigPage: React.FC = () => {
  const {
    globalConfig,
    platformFlags,
    adminSubRole,
    adminToggleKillSwitch,
    adminUpdatePricing,
    adminAssignSubRole,
  } = usePlatform();

  const [travelFee, setTravelFee] = useState<string>(String(globalConfig.defaultTravelFeeINR));
  const [commPct, setCommPct] = useState<string>(String(globalConfig.platformCommissionPct));
  const [targetRoleUuid, setTargetRoleUuid] = useState<string>('');
  const [targetSubRole, setTargetSubRole] = useState<AdminSubRole>(adminSubRole);

  useEffect(() => {
    setTravelFee(String(globalConfig.defaultTravelFeeINR));
    setCommPct(String(globalConfig.platformCommissionPct));
  }, [globalConfig.defaultTravelFeeINR, globalConfig.platformCommissionPct]);

  return (
    <section className="max-w-xl mx-auto space-y-5">
      <div className="rounded-[28px] verya-glass p-5 sm:p-6 space-y-4">
        <h1 className="text-lg font-extrabold text-[#F8FAFC]">
          Unified Kill-Switch & Maintenance Gate
        </h1>
        <p className="text-xs text-[#B8AEBF]">
          Mutations return 503 whenever bookingsEnabled=false OR maintenanceMode=true OR rollbackFrozen=true.
        </p>

        <div className="space-y-2.5 text-xs">
          <div className="flex items-center justify-between p-3.5 rounded-2xl bg-[#09070D]/80 border border-white/10">
            <span className="font-bold">global_config.bookingsEnabled</span>
            <BlossomButton
              type="button"
              variant={globalConfig.bookingsEnabled ? 'secondary' : 'danger'}
              onClick={() => void adminToggleKillSwitch('bookingsEnabled')}
            >
              {String(globalConfig.bookingsEnabled).toUpperCase()}
            </BlossomButton>
          </div>

          <div className="flex items-center justify-between p-3.5 rounded-2xl bg-[#09070D]/80 border border-white/10">
            <span className="font-bold">platform_flags.maintenanceMode</span>
            <BlossomButton
              type="button"
              variant={platformFlags.maintenanceMode ? 'danger' : 'secondary'}
              onClick={() => void adminToggleKillSwitch('maintenanceMode')}
            >
              {String(platformFlags.maintenanceMode).toUpperCase()}
            </BlossomButton>
          </div>

          <div className="flex items-center justify-between p-3.5 rounded-2xl bg-[#09070D]/80 border border-white/10">
            <span className="font-bold">platform_flags.rollbackFrozen</span>
            <BlossomButton
              type="button"
              variant={platformFlags.rollbackFrozen ? 'danger' : 'secondary'}
              onClick={() => void adminToggleKillSwitch('rollbackFrozen')}
            >
              {String(platformFlags.rollbackFrozen).toUpperCase()}
            </BlossomButton>
          </div>
        </div>
      </div>

      <div className="rounded-[28px] verya-glass p-5 space-y-3">
        <h2 className="text-base font-extrabold text-[#F8FAFC]">
          Pricing & Commission Rules (Live Booking API)
        </h2>
        <div className="grid grid-cols-2 gap-3 text-xs">
          <div>
            <label className="block text-[#B8AEBF] mb-1">Travel Allowance (INR)</label>
            <input
              type="number"
              value={travelFee}
              onChange={(e) => setTravelFee(e.target.value)}
              className="w-full h-11 px-3 rounded-2xl bg-[#09070D]/80 border border-pink-200/20 font-mono"
            />
          </div>
          <div>
            <label className="block text-[#B8AEBF] mb-1">Platform Commission (%)</label>
            <input
              type="number"
              value={commPct}
              onChange={(e) => setCommPct(e.target.value)}
              className="w-full h-11 px-3 rounded-2xl bg-[#09070D]/80 border border-pink-200/20 font-mono"
            />
          </div>
        </div>
        <BlossomButton
          type="button"
          onClick={() =>
            void adminUpdatePricing({
              ...globalConfig,
              defaultTravelFeeINR: Math.max(0, Number(travelFee) || 150),
              platformCommissionPct: Math.min(50, Math.max(0, Number(commPct) || 20)),
            })
          }
        >
          Save Pricing Configuration
        </BlossomButton>
      </div>

      <div className="rounded-[28px] verya-glass p-5 space-y-3">
        <h2 className="text-base font-extrabold text-[#F8FAFC]">
          Admin Role Assignment (app_metadata.admin_role)
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <input
            value={targetRoleUuid}
            onChange={(e) => setTargetRoleUuid(e.target.value)}
            className="h-11 px-3 rounded-2xl bg-[#09070D]/80 border border-pink-200/20 text-xs font-mono"
          />
          <select
            value={targetSubRole}
            onChange={(e) => setTargetSubRole(e.target.value as AdminSubRole)}
            className="h-11 px-3 rounded-2xl bg-[#09070D]/80 border border-pink-200/20 text-xs"
          >
            <option value="SUPER_ADMIN">SUPER_ADMIN</option>
            <option value="VERIFICATION_OFFICER">VERIFICATION_OFFICER</option>
            <option value="SAFETY_OFFICER">SAFETY_OFFICER</option>
            <option value="FINANCE_MANAGER">FINANCE_MANAGER</option>
          </select>
          <BlossomButton
            type="button"
            variant="secondary"
            onClick={() => void adminAssignSubRole(targetRoleUuid, targetSubRole)}
          >
            Assign Role
          </BlossomButton>
        </div>
      </div>
    </section>
  );
};

