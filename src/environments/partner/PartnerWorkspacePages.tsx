import React, { useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { LogOut, MessageSquare } from 'lucide-react';
import { usePlatform } from '../../context/PlatformContext';
import { DAY_NAMES, formatINR, formatRating, tomorrowDateIST } from '../../services/pricing';
import { BlossomButton } from '../../design-system/BlossomButton';
import { StatusBadge } from '../../design-system/StatusBadge';
import { ChatModerationModal } from '../../design-system/ChatModerationModal';
import { PartnerUnderReviewGate } from './PartnerUnderReviewGate';
import { ActiveBookingLocationTracker } from '../../components/ActiveBookingLocationTracker';

function useCurrentApprovedPartner() {
  const { partnerSessionUserId, companions } = usePlatform();
  const partner = partnerSessionUserId
    ? companions.find((c) => c.auth_user_id === partnerSessionUserId) || null
    : null;
  const isApproved =
    Boolean(partner) &&
    partner?.status === 'APPROVED' &&
    partner?.app_metadata_role === 'PARTNER';
  return { partner, isApproved };
}

export const PartnerDashboardPage: React.FC = () => {
  const { bookings, payouts, globalConfig, togglePartnerBookable } = usePlatform();
  const { partner, isApproved } = useCurrentApprovedPartner();
  if (!partner) return <Navigate to="/partner/register" replace />;
  if (!isApproved) return <PartnerUnderReviewGate partner={partner} />;

  const partnerSharePct = 100 - Number(globalConfig.platformCommissionPct || 20);
  const myBookings = bookings.filter((b) => b.companion_id === partner.id);
  const myPayouts = payouts.filter((p) => p.companion_id === partner.id);

  return (
    <section className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-3xl verya-glass p-4">
          <p className="text-[11px] text-[#B8AEBF]">Pending Requests</p>
          <p className="text-2xl font-black text-[#FF7EB6] mt-1">
            {myBookings.filter((b) => b.status === 'REQUESTED').length}
          </p>
        </div>
        <div className="rounded-3xl verya-glass p-4">
          <p className="text-[11px] text-[#B8AEBF]">Active / Confirmed</p>
          <p className="text-2xl font-black text-[#F8FAFC] mt-1">
            {myBookings.filter((b) => ['CONFIRMED', 'CHECKED_IN', 'IN_PROGRESS'].includes(b.status)).length}
          </p>
        </div>
        <div className="rounded-3xl verya-glass p-4">
          <p className="text-[11px] text-[#B8AEBF]">
            Net Earnings ({partnerSharePct}% + Travel)
          </p>
          <p className="text-xl font-mono font-black text-emerald-300 mt-1">
            {formatINR(myPayouts.reduce((s, p) => s + p.net_payable_paise, 0))}
          </p>
        </div>
        <div className="rounded-3xl verya-glass p-4">
          <p className="text-[11px] text-[#B8AEBF]">Discovery Status</p>
          <button
            type="button"
            onClick={() => void togglePartnerBookable()}
            className={`mt-1.5 h-9 px-3 rounded-full text-xs font-extrabold ${
              partner.is_bookable
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                : 'bg-amber-500/20 text-amber-200 border border-amber-400/30'
            }`}
          >
            {partner.is_bookable ? 'LIVE / BOOKABLE' : 'PAUSED'}
          </button>
        </div>
      </div>
    </section>
  );
};

export const PartnerRequestsPage: React.FC = () => {
  const { bookings, venues, chatMessages, sendChatMessage, transitionPartnerBooking } = usePlatform();
  const { partner, isApproved } = useCurrentApprovedPartner();
  const [chatBookingId, setChatBookingId] = useState<string | null>(null);

  if (!partner) return null;
  if (!isApproved) return <PartnerUnderReviewGate partner={partner} />;

  const myBookings = bookings.filter((b) => b.companion_id === partner.id);

  return (
    <section className="space-y-4">
      <h1 className="text-lg font-extrabold text-[#F8FAFC]">
        Scoped Booking Requests ({myBookings.length})
      </h1>
      {myBookings.map((bk) => (
        <div key={bk.id} className="rounded-[26px] verya-glass p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-xs font-mono text-[#FFB3D1]">{bk.id}</span>
              <h2 className="text-base font-extrabold text-[#F8FAFC]">
                {bk.activity} • {bk.venue_name}
              </h2>
            </div>
            <StatusBadge status={bk.status} />
          </div>

          <p className="text-xs text-[#B8AEBF]">
            {bk.booking_date} at {bk.start_time} ({bk.duration_hours}h) • Your Net Share:{' '}
            <strong className="text-emerald-300">{formatINR(bk.companion_share_paise)}</strong>{' '}
            (Customer email & phone masked)
          </p>

          {['CONFIRMED', 'CHECKED_IN', 'IN_PROGRESS'].includes(bk.status) && (
            <ActiveBookingLocationTracker
              bookingId={bk.id}
              role="PARTNER"
              venueName={bk.venue_name}
              venueLat={venues.find((venue) => venue.id === bk.venue_id)?.lat}
              venueLng={venues.find((venue) => venue.id === bk.venue_id)?.lng}
            />
          )}

          <div className="flex flex-wrap gap-2">
            {bk.status === 'REQUESTED' && (
              <>
                <BlossomButton
                  type="button"
                  onClick={() => void transitionPartnerBooking(bk.id, 'PAYMENT_PENDING')}
                >
                  Accept Request
                </BlossomButton>
                <BlossomButton
                  type="button"
                  variant="danger"
                  onClick={() => void transitionPartnerBooking(bk.id, 'DECLINED')}
                >
                  Decline
                </BlossomButton>
              </>
            )}
            {bk.status === 'CONFIRMED' && (
              <BlossomButton
                type="button"
                variant="secondary"
                onClick={() => void transitionPartnerBooking(bk.id, 'CHECKED_IN')}
              >
                Partner Venue Check-In
              </BlossomButton>
            )}
            {bk.status === 'CHECKED_IN' && (
              <BlossomButton
                type="button"
                variant="secondary"
                onClick={() => void transitionPartnerBooking(bk.id, 'IN_PROGRESS')}
              >
                Start Session
              </BlossomButton>
            )}
            {bk.status === 'IN_PROGRESS' && (
              <BlossomButton
                type="button"
                onClick={() => void transitionPartnerBooking(bk.id, 'COMPLETED')}
              >
                Complete Session & Queue Payout
              </BlossomButton>
            )}
            {['CONFIRMED', 'CHECKED_IN', 'IN_PROGRESS'].includes(bk.status) && (
              <BlossomButton
                type="button"
                variant="secondary"
                onClick={() => setChatBookingId(bk.id)}
              >
                <span className="inline-flex items-center gap-1.5">
                  <MessageSquare className="w-3.5 h-3.5 text-[#FF7EB6]" />
                  Moderated Chat
                </span>
              </BlossomButton>
            )}
          </div>
        </div>
      ))}

      {chatBookingId && (
        <ChatModerationModal
          bookingId={chatBookingId}
          senderRole="PARTNER"
          messages={chatMessages}
          onSend={(bId, role, body) => void sendChatMessage(bId, role, body)}
          onClose={() => setChatBookingId(null)}
        />
      )}
    </section>
  );
};

export const PartnerAvailabilityPage: React.FC = () => {
  const {
    availability,
    blockedDates,
    addPartnerAvailability,
    removePartnerAvailability,
    addPartnerBlockedDate,
  } = usePlatform();
  const { partner, isApproved } = useCurrentApprovedPartner();

  const [day, setDay] = useState<number>(1);
  const [start, setStart] = useState<string>('10:00');
  const [end, setEnd] = useState<string>('18:00');
  const [blockDate, setBlockDate] = useState<string>(tomorrowDateIST());

  if (!partner) return null;
  if (!isApproved) return <PartnerUnderReviewGate partner={partner} />;

  const mySlots = availability.filter((s) => s.companion_id === partner.id);
  const myBlocks = blockedDates.filter((b) => b.companion_id === partner.id);

  return (
    <section className="max-w-xl mx-auto rounded-[28px] verya-glass p-5 space-y-4">
      <h1 className="text-lg font-extrabold text-[#F8FAFC]">
        Weekly Availability & Blocked Dates
      </h1>
      <div className="grid grid-cols-3 gap-2">
        <select
          value={day}
          onChange={(e) => setDay(Number(e.target.value))}
          className="h-11 px-3 rounded-2xl bg-[#09070D]/80 border border-pink-200/20 text-xs text-[#F8FAFC]"
        >
          {DAY_NAMES.map((d, idx) => (
            <option key={d} value={idx}>{d}</option>
          ))}
        </select>
        <input
          type="time"
          value={start}
          onChange={(e) => setStart(e.target.value)}
          className="h-11 px-3 rounded-2xl bg-[#09070D]/80 border border-pink-200/20 text-xs text-[#F8FAFC]"
        />
        <input
          type="time"
          value={end}
          onChange={(e) => setEnd(e.target.value)}
          className="h-11 px-3 rounded-2xl bg-[#09070D]/80 border border-pink-200/20 text-xs text-[#F8FAFC]"
        />
      </div>
      <BlossomButton
        type="button"
        onClick={() => void addPartnerAvailability(day, start, end)}
      >
        Add Weekly Slot
      </BlossomButton>

      <div className="flex flex-wrap gap-2">
        {mySlots.map((sl) => (
          <span
            key={sl.id}
            className="px-3 py-1.5 rounded-full text-xs font-mono bg-white/[0.06] border border-pink-200/15 text-[#F8FAFC] flex items-center gap-2"
          >
            {DAY_NAMES[sl.day_of_week]} {sl.start_time}–{sl.end_time}
            <button
              type="button"
              onClick={() => void removePartnerAvailability(sl.id)}
              className="text-red-300"
              aria-label="Remove slot"
            >
              ×
            </button>
          </span>
        ))}
      </div>

      <div className="pt-3 border-t border-white/10 space-y-2">
        <div className="flex gap-2">
          <input
            type="date"
            value={blockDate}
            onChange={(e) => setBlockDate(e.target.value)}
            className="h-11 px-3 rounded-2xl bg-[#09070D]/80 border border-pink-200/20 text-xs text-[#F8FAFC]"
          />
          <BlossomButton
            type="button"
            variant="secondary"
            onClick={() => void addPartnerBlockedDate(blockDate, 'Partner unavailable')}
          >
            Block Date
          </BlossomButton>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {myBlocks.map((b) => (
            <span
              key={b.id}
              className="px-2.5 py-1 rounded-full text-[11px] font-mono bg-red-500/15 text-red-200"
            >
              {b.blocked_date}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
};

export const PartnerPricingProfilePage: React.FC = () => {
  const {
    guardrails,
    globalConfig,
    savePartnerRate,
    savePartnerProfile,
    requestPartnerUploadUrl,
  } = usePlatform();
  const { partner, isApproved } = useCurrentApprovedPartner();

  const [rateDraft, setRateDraft] = useState<string>('1199');
  const [bioDraft, setBioDraft] = useState<string>('');
  const [boundariesDraft, setBoundariesDraft] = useState<string>('');
  const [photoPath, setPhotoPath] = useState<string | null>(null);

  useEffect(() => {
    if (partner) {
      setRateDraft(String(Math.round(partner.hourly_rate_paise / 100)));
      setBioDraft(partner.bio);
      setBoundariesDraft(partner.boundaries);
    }
  }, [partner?.id]);

  if (!partner) return null;
  if (!isApproved) return <PartnerUnderReviewGate partner={partner} />;

  const rule = guardrails[partner.tier];
  const partnerSharePct = 100 - Number(globalConfig.platformCommissionPct || 20);
  const numericDraft = Number(rateDraft);
  const validDraft =
    Number.isFinite(numericDraft) &&
    numericDraft >= rule.minHourlyINR &&
    numericDraft <= rule.maxHourlyINR;

  return (
    <section className="max-w-xl mx-auto rounded-[28px] verya-glass p-5 sm:p-6 space-y-5">
      <div>
        <h1 className="text-lg font-extrabold text-[#F8FAFC]">
          Hourly Rate, Profile & Portrait Photos
        </h1>
        <p className="text-xs text-[#B8AEBF] mt-0.5">
          {partner.tier} tier guardrail: ₹{rule.minHourlyINR} – ₹{rule.maxHourlyINR}/hr
        </p>
      </div>

      {/* Controlled draft input — partner can freely backspace & type before saving */}
      <div className="space-y-2">
        <label className="block text-xs font-bold text-[#FFB3D1]">Hourly Rate (INR)</label>
        <div className="flex gap-2">
          <input
            type="number"
            value={rateDraft}
            onChange={(e) => setRateDraft(e.target.value)}
            className="flex-1 h-11 px-4 rounded-2xl bg-[#09070D]/80 border border-pink-200/20 text-sm font-mono text-[#F8FAFC]"
          />
          <BlossomButton type="button" onClick={() => void savePartnerRate(numericDraft)}>
            Save Hourly Rate
          </BlossomButton>
        </div>
        <p className={`text-[11px] ${validDraft ? 'text-emerald-300' : 'text-amber-300'}`}>
          {validDraft
            ? `Valid rate • Your ${partnerSharePct}% base share: ₹${Math.round((numericDraft * partnerSharePct) / 100)}/hr + ₹${globalConfig.defaultTravelFeeINR} travel`
            : `Enter a value between ₹${rule.minHourlyINR} and ₹${rule.maxHourlyINR} before saving.`}
        </p>
      </div>

      <div className="space-y-2.5 pt-2 border-t border-white/10">
        <label className="block text-xs font-bold text-[#FFB3D1]">Public Hosting Bio</label>
        <textarea
          rows={3}
          value={bioDraft}
          onChange={(e) => setBioDraft(e.target.value)}
          className="w-full p-3 rounded-2xl bg-[#09070D]/80 border border-pink-200/20 text-xs text-[#F8FAFC]"
        />
        <label className="block text-xs font-bold text-[#FFB3D1]">
          Public-Venue Boundaries
        </label>
        <input
          value={boundariesDraft}
          onChange={(e) => setBoundariesDraft(e.target.value)}
          className="w-full h-11 px-3 rounded-2xl bg-[#09070D]/80 border border-pink-200/20 text-xs text-[#F8FAFC]"
        />
        <div className="flex flex-wrap gap-2 pt-1">
          <BlossomButton
            type="button"
            variant="secondary"
            onClick={() => void savePartnerProfile(bioDraft, boundariesDraft)}
          >
            Save Bio & Boundaries
          </BlossomButton>
          <BlossomButton
            type="button"
            variant="secondary"
            onClick={async () => {
              const p = await requestPartnerUploadUrl('photo');
              if (p) setPhotoPath(p);
            }}
          >
            Upload Portrait Photo
          </BlossomButton>
        </div>
        {photoPath && (
          <p className="text-[11px] font-mono text-[#B8AEBF]">
            Uploaded to companion-photos: {photoPath} (pending moderation)
          </p>
        )}
      </div>
    </section>
  );
};

export const PartnerEarningsPage: React.FC = () => {
  const { payouts, globalConfig } = usePlatform();
  const { partner, isApproved } = useCurrentApprovedPartner();
  if (!partner) return null;
  if (!isApproved) return <PartnerUnderReviewGate partner={partner} />;

  const commissionPct = Number(globalConfig.platformCommissionPct || 20);
  const myPayouts = payouts.filter((p) => p.companion_id === partner.id);

  return (
    <section className="max-w-2xl mx-auto space-y-4">
      <h1 className="text-lg font-extrabold text-[#F8FAFC]">Earnings & Payout History</h1>
      {myPayouts.length === 0 ? (
        <div className="rounded-3xl verya-glass p-6 text-xs text-[#B8AEBF]">
          No completed session payouts yet.
        </div>
      ) : (
        myPayouts.map((p) => (
          <div
            key={p.id}
            className="rounded-3xl verya-glass p-4 flex items-center justify-between text-xs"
          >
            <div>
              <p className="font-mono font-bold text-[#FFB3D1]">
                {p.id} • Booking {p.booking_id}
              </p>
              <p className="text-[#B8AEBF] mt-0.5">
                Gross {formatINR(p.gross_base_paise)} − {commissionPct}% Comm{' '}
                {formatINR(p.platform_commission_paise)} + Travel{' '}
                {formatINR(p.travel_allowance_paise)}
              </p>
            </div>
            <div className="text-right space-y-1">
              <p className="text-sm font-mono font-extrabold text-emerald-300">
                {formatINR(p.net_payable_paise)}
              </p>
              <StatusBadge status={p.status} />
            </div>
          </div>
        ))
      )}
    </section>
  );
};

export const PartnerSettingsPage: React.FC = () => {
  const navigate = useNavigate();
  const { logoutPartner } = usePlatform();
  const { partner } = useCurrentApprovedPartner();
  if (!partner) return null;

  return (
    <section className="max-w-lg mx-auto rounded-[28px] verya-glass p-6 space-y-4">
      <h1 className="text-lg font-extrabold text-[#F8FAFC]">Partner Account Settings</h1>
      <div className="rounded-2xl bg-[#09070D]/80 border border-pink-200/15 p-4 space-y-1 text-xs">
        <p className="font-bold text-[#F8FAFC]">{partner.name}</p>
        <p className="font-mono text-[11px] text-[#FFB3D1]">
          Auth UUID: {partner.auth_user_id} • Role: {partner.app_metadata_role}
        </p>
        <p className="text-[#B8AEBF]">
          Status: {partner.status} • Rating: {formatRating(partner.rating_avg)}★ ({partner.reviews_count} verified reviews)
        </p>
      </div>
      <BlossomButton
        type="button"
        variant="danger"
        onClick={async () => {
          await logoutPartner();
          navigate('/partner/login');
        }}
      >
        <span className="inline-flex items-center gap-2">
          <LogOut className="w-4 h-4" />
          Sign Out
        </span>
      </BlossomButton>
    </section>
  );
};
