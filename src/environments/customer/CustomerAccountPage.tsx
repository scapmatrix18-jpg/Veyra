import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LogOut } from 'lucide-react';
import { usePlatform } from '../../context/PlatformContext';
import { BlossomButton } from '../../design-system/BlossomButton';

export const CustomerAccountPage: React.FC = () => {
  const navigate = useNavigate();
  const { customerSession, logoutCustomer, updateCustomerPrefs, userBlocks, companions, toggleBlockCompanion } =
    usePlatform();

  const [notifBooking, setNotifBooking] = useState<boolean>(
    customerSession?.notification_prefs.booking_updates ?? true
  );
  const [notifSafety, setNotifSafety] = useState<boolean>(
    customerSession?.notification_prefs.safety_alerts ?? true
  );

  if (!customerSession) return null;

  const myBlocks = userBlocks.filter(
    (b) => b.blocker_user_id === customerSession.auth_user_id && b.is_active
  );

  return (
    <section className="max-w-lg mx-auto rounded-[28px] verya-glass p-6 space-y-5">
      <h1 className="text-lg font-extrabold text-[#F8FAFC]">Customer Account & Preferences</h1>

      <div className="rounded-2xl bg-[#09070D]/80 border border-pink-200/15 p-4 space-y-1 text-xs">
        <p className="font-bold text-[#F8FAFC]">{customerSession.full_name}</p>
        <p className="text-[#B8AEBF]">{customerSession.email} • {customerSession.phone}</p>
        <p className="font-mono text-[11px] text-[#FFB3D1]">
          UUID: {customerSession.auth_user_id} • 18+ Verified: {String(customerSession.age_verified)}
        </p>
      </div>

      <div className="space-y-2.5 text-xs">
        <label className="flex items-center justify-between p-3 rounded-2xl bg-[#09070D]/70 border border-white/10">
          <span>Booking Status Notifications</span>
          <input
            type="checkbox"
            checked={notifBooking}
            onChange={(e) => setNotifBooking(e.target.checked)}
            className="accent-[#FF7EB6]"
          />
        </label>
        <label className="flex items-center justify-between p-3 rounded-2xl bg-[#09070D]/70 border border-white/10">
          <span>Public-Venue Safety Alerts</span>
          <input
            type="checkbox"
            checked={notifSafety}
            onChange={(e) => setNotifSafety(e.target.checked)}
            className="accent-[#FF7EB6]"
          />
        </label>
        <BlossomButton
          type="button"
          variant="secondary"
          onClick={() => updateCustomerPrefs(notifBooking, notifSafety)}
        >
          Save Notification Preferences
        </BlossomButton>
      </div>

      {myBlocks.length > 0 && (
        <div className="space-y-2 pt-2 border-t border-white/10">
          <h2 className="text-xs font-bold text-[#FFB3D1]">Blocked Companions</h2>
          {myBlocks.map((b) => {
            const comp = companions.find((c) => c.id === b.blocked_companion_id);
            return (
              <div
                key={b.id}
                className="flex items-center justify-between text-xs bg-[#09070D]/70 px-3 py-2 rounded-xl"
              >
                <span>{comp?.name || b.blocked_companion_id}</span>
                <button
                  type="button"
                  onClick={() => void toggleBlockCompanion(b.blocked_companion_id)}
                  className="text-[#FF7EB6] font-bold"
                >
                  Unblock
                </button>
              </div>
            );
          })}
        </div>
      )}

      <BlossomButton
        type="button"
        variant="danger"
        onClick={async () => {
          await logoutCustomer();
          navigate('/login');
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
