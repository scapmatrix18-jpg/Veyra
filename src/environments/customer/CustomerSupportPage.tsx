import React, { useState } from 'react';
import { usePlatform } from '../../context/PlatformContext';
import type { IncidentSeverity } from '../../types/domain';
import { BlossomButton } from '../../design-system/BlossomButton';

export const CustomerSupportPage: React.FC = () => {
  const { apiMode, customerSession, bookings, submitSafetyIncident } = usePlatform();

  const myBookings = customerSession
    ? bookings.filter(
        (b) =>
          b.customer_user_id === customerSession.auth_user_id ||
          (apiMode !== 'live' && b.customer_user_id === null)
      )
    : [];

  const [bookingId, setBookingId] = useState<string>('');
  const [severity, setSeverity] = useState<IncidentSeverity>('MEDIUM');
  const [description, setDescription] = useState<string>('');

  return (
    <section className="max-w-xl mx-auto rounded-[28px] verya-glass p-5 sm:p-6 space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-extrabold text-[#F8FAFC]">Safety & Support Center</h1>
        <span className="px-3 py-1 rounded-full text-[11px] font-bold bg-red-500/20 border border-red-400/30 text-red-200">
          Emergency: 112
        </span>
      </div>

      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!description.trim()) return;
          const ok = await submitSafetyIncident(bookingId, severity, description);
          if (ok) setDescription('');
        }}
        className="space-y-3"
      >
        <div>
          <label className="block text-[11px] font-bold text-[#B8AEBF] mb-1">
            Related Booking (Your Verified Bookings)
          </label>
          <select
            value={bookingId}
            onChange={(e) => setBookingId(e.target.value)}
            className="w-full h-11 px-3 rounded-2xl bg-[#09070D]/80 border border-pink-200/20 text-xs text-[#F8FAFC]"
          >
            <option value="">General / No specific booking</option>
            {myBookings.map((b) => (
              <option key={b.id} value={b.id}>
                {b.id} — {b.companion_name} ({b.booking_date})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-[#B8AEBF] mb-1">Severity</label>
          <select
            value={severity}
            onChange={(e) => setSeverity(e.target.value as IncidentSeverity)}
            className="w-full h-11 px-3 rounded-2xl bg-[#09070D]/80 border border-pink-200/20 text-xs text-[#F8FAFC]"
          >
            <option value="LOW">LOW</option>
            <option value="MEDIUM">MEDIUM</option>
            <option value="HIGH">HIGH</option>
            <option value="CRITICAL">CRITICAL</option>
          </select>
        </div>

        <textarea
          required
          rows={3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Describe the safety or support concern..."
          className="w-full p-3 rounded-2xl bg-[#09070D]/80 border border-pink-200/20 text-xs text-[#F8FAFC]"
        />

        <BlossomButton type="submit" className="w-full">
          Submit Safety Report
        </BlossomButton>
      </form>
    </section>
  );
};
