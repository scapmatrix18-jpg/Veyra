import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Check, X } from 'lucide-react';
import { usePlatform } from '../../context/PlatformContext';
import { computeBookingLedgerClient, formatINR, tomorrowDateIST } from '../../services/pricing';
import { BlossomButton } from '../../design-system/BlossomButton';

export const BookingFlowPage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const {
    companions,
    activeCategoryNames,
    activeVenues,
    globalConfig,
    createCustomerBooking,
  } = usePlatform();

  const comp = companions.find((c) => c.slug === slug && c.status === 'APPROVED');
  const eligibleActivities = comp
    ? comp.activities.filter((a) => activeCategoryNames.includes(a))
    : [];

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [activity, setActivity] = useState<string>(eligibleActivities[0] || '');
  const [bookingDate, setBookingDate] = useState<string>(tomorrowDateIST());
  const [startTime, setStartTime] = useState<string>('15:00');
  const [durationHours, setDurationHours] = useState<number>(2);
  const [venueId, setVenueId] = useState<string>('');
  const [consentAccepted, setConsentAccepted] = useState<boolean>(false);

  // Reset consent and initialize valid activity/venue whenever companion changes
  useEffect(() => {
    setStep(1);
    setConsentAccepted(false);
    setActivity(eligibleActivities[0] || '');
    const matching = comp
      ? activeVenues.filter((v) => v.locality === comp.locality)
      : activeVenues;
    const defaultVenue = matching[0] || activeVenues[0];
    setVenueId(defaultVenue ? defaultVenue.id : '');
  }, [comp?.id]);

  if (!comp) {
    return (
      <div className="rounded-[28px] verya-glass p-6 text-center text-xs text-[#B8AEBF]">
        Companion unavailable for booking.
      </div>
    );
  }

  const ledger = computeBookingLedgerClient(
    comp.hourly_rate_paise,
    durationHours,
    globalConfig
  );

  return (
    <section className="max-w-xl mx-auto rounded-[28px] verya-glass p-5 sm:p-6 space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#FF7EB6]">
            Step {step} of 4 • Public-Venue Booking
          </span>
          <h1 className="text-lg font-extrabold text-[#F8FAFC]">Book {comp.name}</h1>
        </div>
        <button
          type="button"
          onClick={() => navigate('/explore')}
          aria-label="Close booking wizard"
          className="w-10 h-10 rounded-full bg-white/[0.06] flex items-center justify-center text-[#B8AEBF]"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-4 gap-2">
        {[1, 2, 3, 4].map((s) => (
          <div
            key={s}
            className={`h-1.5 rounded-full ${s <= step ? 'bg-[#FF7EB6]' : 'bg-white/10'}`}
          />
        ))}
      </div>

      {step === 1 && (
        <div className="space-y-4">
          <p className="text-xs text-[#B8AEBF]">Select an approved public activity category:</p>
          {eligibleActivities.length === 0 ? (
            <div className="rounded-2xl bg-red-500/15 border border-red-400/30 p-4 text-xs text-red-200">
              0 active approved categories are available for this companion.
            </div>
          ) : (
            <div className="space-y-2">
              {eligibleActivities.map((act) => (
                <button
                  key={act}
                  type="button"
                  onClick={() => setActivity(act)}
                  className={`w-full min-h-[46px] px-4 py-3 rounded-2xl border text-left text-xs font-bold flex items-center justify-between ${
                    activity === act
                      ? 'bg-pink-400/20 border-[#FF7EB6] text-[#F8FAFC]'
                      : 'bg-[#09070D]/70 border-white/10 text-[#B8AEBF]'
                  }`}
                >
                  <span>{act}</span>
                  {activity === act && <Check className="w-4 h-4 text-[#FF7EB6]" />}
                </button>
              ))}
            </div>
          )}
          <BlossomButton
            type="button"
            className="w-full"
            disabled={eligibleActivities.length === 0 || !activity}
            onClick={() => setStep(2)}
          >
            Continue to Date & Time
          </BlossomButton>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-[#B8AEBF] mb-1">Date</label>
              <input
                type="date"
                value={bookingDate}
                onChange={(e) => setBookingDate(e.target.value)}
                className="w-full h-11 px-3 rounded-2xl bg-[#09070D]/80 border border-pink-200/20 text-xs text-[#F8FAFC]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#B8AEBF] mb-1">Start (24h)</label>
              <input
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full h-11 px-3 rounded-2xl bg-[#09070D]/80 border border-pink-200/20 text-xs text-[#F8FAFC]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#B8AEBF] mb-1">Duration</label>
              <select
                value={durationHours}
                onChange={(e) => setDurationHours(Number(e.target.value))}
                className="w-full h-11 px-3 rounded-2xl bg-[#09070D]/80 border border-pink-200/20 text-xs text-[#F8FAFC]"
              >
                {[1, 2, 3, 4, 5, 6].map((h) => (
                  <option key={h} value={h}>{h} hour{h > 1 ? 's' : ''}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex gap-2">
            <BlossomButton type="button" variant="secondary" onClick={() => setStep(1)}>
              Back
            </BlossomButton>
            <BlossomButton type="button" className="flex-1" onClick={() => setStep(3)}>
              Continue to Public Venue
            </BlossomButton>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="space-y-4">
          <p className="text-xs text-[#B8AEBF]">Choose a vetted public commercial venue:</p>
          {activeVenues.length === 0 ? (
            <div className="rounded-2xl bg-red-500/15 border border-red-400/30 p-4 text-xs text-red-200">
              0 active public commercial venues are available in enabled cities.
            </div>
          ) : (
            <div className="space-y-2">
              {activeVenues.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setVenueId(v.id)}
                  className={`w-full p-3.5 rounded-2xl border text-left ${
                    venueId === v.id
                      ? 'bg-pink-400/20 border-[#FF7EB6]'
                      : 'bg-[#09070D]/70 border-white/10'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#F8FAFC]">{v.name}</span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/10 text-[#FFB3D1]">
                      {v.locality}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#B8AEBF] mt-1">{v.address || v.locality}</p>
                </button>
              ))}
            </div>
          )}
          <div className="flex gap-2">
            <BlossomButton type="button" variant="secondary" onClick={() => setStep(2)}>
              Back
            </BlossomButton>
            <BlossomButton
              type="button"
              className="flex-1"
              disabled={activeVenues.length === 0 || !venueId}
              onClick={() => setStep(4)}
            >
              Review Ledger & Submit
            </BlossomButton>
          </div>
        </div>
      )}

      {step === 4 && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-[#09070D]/80 border border-pink-200/15 p-4 space-y-2 text-xs">
            <div className="flex justify-between text-[#B8AEBF]">
              <span>Base ({formatINR(comp.hourly_rate_paise)} × {durationHours}h)</span>
              <span className="font-mono text-[#F8FAFC]">{formatINR(ledger.subtotal_paise)}</span>
            </div>
            <div className="flex justify-between text-[#B8AEBF]">
              <span>Flat Travel Allowance</span>
              <span className="font-mono text-[#F8FAFC]">{formatINR(ledger.travel_fee_paise)}</span>
            </div>
            <div className="flex justify-between text-[#B8AEBF]">
              <span>Platform Fee ({globalConfig.customerPlatformFeePct}%)</span>
              <span className="font-mono text-[#F8FAFC]">{formatINR(ledger.platform_fee_paise)}</span>
            </div>
            <div className="flex justify-between text-[#B8AEBF]">
              <span>GST ({globalConfig.gstPct}% on Base + Fee)</span>
              <span className="font-mono text-[#F8FAFC]">{formatINR(ledger.gst_paise)}</span>
            </div>
            <div className="border-t border-white/10 pt-2 flex justify-between font-extrabold text-sm text-[#FFB3D1]">
              <span>Total Payable</span>
              <span className="font-mono">
                {formatINR(ledger.total_paise)} ({ledger.total_paise} paise)
              </span>
            </div>
          </div>

          <label className="flex items-start gap-2.5 text-xs text-[#B8AEBF] cursor-pointer">
            <input
              type="checkbox"
              checked={consentAccepted}
              onChange={(e) => setConsentAccepted(e.target.checked)}
              className="mt-0.5 accent-[#FF7EB6]"
            />
            <span>
              I confirm I am 18+ and agree to meet strictly at the selected public commercial venue with zero off-platform contact exchange.
            </span>
          </label>

          <div className="flex gap-2">
            <BlossomButton type="button" variant="secondary" onClick={() => setStep(3)}>
              Back
            </BlossomButton>
            <BlossomButton
              type="button"
              className="flex-1"
              onClick={async () => {
                const ok = await createCustomerBooking({
                  companionId: comp.id,
                  venueId,
                  activity,
                  bookingDate,
                  startTime,
                  durationHours,
                  consentAccepted,
                });
                if (ok) navigate('/bookings');
              }}
            >
              Send Booking Request
            </BlossomButton>
          </div>
        </div>
      )}
    </section>
  );
};
