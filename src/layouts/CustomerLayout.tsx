import React from 'react';
import { Link, Outlet } from 'react-router-dom';
import { Calendar, Compass, Home, Shield, Snowflake, User, UserCheck } from 'lucide-react';
import { usePlatform } from '../context/PlatformContext';
import { VeryaLogo } from '../design-system/VeryaLogo';
import { FloatingDock, type DockNavItem } from '../design-system/FloatingDock';

export const CustomerLayout: React.FC = () => {
  const {
    ambientMotion,
    setAmbientMotion,
    lang,
    setLang,
    customerSession,
    bookings,
    isKillSwitchActive,
    globalConfig,
    platformFlags,
  } = usePlatform();

  const pendingCount = customerSession
    ? bookings.filter(
        (b) =>
          (b.customer_user_id === customerSession.auth_user_id ||
            b.customer_user_id === null) &&
          ['PAYMENT_PENDING', 'CONFIRMED'].includes(b.status)
      ).length
    : 0;

  const dockItems: DockNavItem[] = [
    { to: '/', label: lang === 'HI' ? 'होम' : 'Home', icon: <Home className="w-4 h-4" /> },
    { to: '/explore', label: lang === 'HI' ? 'खोजें' : 'Explore', icon: <Compass className="w-4 h-4" /> },
    {
      to: '/bookings',
      label: lang === 'HI' ? 'मेरी बुकिंग' : 'My Bookings',
      icon: <Calendar className="w-4 h-4" />,
      badge: pendingCount,
    },
    { to: '/support', label: lang === 'HI' ? 'सहायता' : 'Support', icon: <Shield className="w-4 h-4" /> },
    { to: '/account', label: lang === 'HI' ? 'खाता' : 'Account', icon: <User className="w-4 h-4" /> },
  ];

  return (
    <div className="min-h-screen pb-safe-dock flex flex-col">
      <header className="sticky top-0 z-30 backdrop-blur-2xl bg-[#09070D]/80 border-b border-pink-200/12">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between gap-2">
          <Link to="/" aria-label="VERYA Home">
            <VeryaLogo
              subtitle={
                customerSession
                  ? `${customerSession.full_name} • ${customerSession.status}`
                  : lang === 'HI'
                  ? '18+ सत्यापित सार्वजनिक स्थान'
                  : '18+ Public Commercial Venues'
              }
            />
          </Link>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setLang((prev) => (prev === 'EN' ? 'HI' : 'EN'))}
              className="h-10 px-3 rounded-full bg-white/[0.06] border border-pink-200/15 text-[11px] font-bold text-[#FFB3D1]"
              aria-label="Toggle language"
            >
              {lang === 'EN' ? 'हिन्दी' : 'EN'}
            </button>

            <button
              type="button"
              onClick={() => setAmbientMotion((prev) => !prev)}
              aria-label="Toggle Spring Snow and Petals"
              title="Toggle Spring Snow & Petals"
              className={`w-10 h-10 rounded-full border flex items-center justify-center transition-all ${
                ambientMotion
                  ? 'bg-pink-300/15 border-[#FF7EB6]/50 text-[#FF7EB6] shadow-[0_0_14px_rgba(255,126,182,0.28)]'
                  : 'bg-white/[0.05] border-white/10 text-[#B8AEBF]'
              }`}
            >
              <Snowflake className="w-4 h-4" />
            </button>

            {customerSession ? (
              <Link
                to="/account"
                className="h-10 px-3.5 rounded-full bg-white/[0.06] border border-pink-200/20 text-xs font-bold text-[#F8FAFC] flex items-center gap-1.5"
              >
                <UserCheck className="w-3.5 h-3.5 text-[#FF7EB6]" />
                {lang === 'HI' ? 'खाता' : 'Account'}
              </Link>
            ) : (
              <Link
                to="/login"
                className="h-10 px-4 rounded-full bg-gradient-to-r from-[#FF7EB6] to-[#FFB3D1] text-[#09070D] text-xs font-extrabold flex items-center"
              >
                {lang === 'HI' ? 'लॉगिन' : 'Sign In'}
              </Link>
            )}
          </div>
        </div>

        {isKillSwitchActive && (
          <div className="bg-red-500/20 border-t border-red-400/30 px-4 py-1.5 text-center text-[11px] font-semibold text-red-200">
            503 Service Notice: Bookings and checkouts are paused (
            {!globalConfig.bookingsEnabled
              ? 'bookingsEnabled=false'
              : platformFlags.maintenanceMode
              ? 'maintenanceMode=true'
              : 'rollbackFrozen=true'}
            ).
          </div>
        )}
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 pt-5">
        <Outlet />
      </main>

      {/* Compliance Footer (Static KYC pages only — zero Admin/Partner links) */}
      <footer className="max-w-5xl w-full mx-auto px-4 pt-10 pb-6 text-[11px] text-[#B8AEBF] flex flex-wrap items-center justify-between gap-3 border-t border-white/10 mt-10">
        <span>© 2026 VERYA • Strictly 18+ Public Commercial Venues</span>
        <div className="flex flex-wrap gap-3">
          <a href="/terms.html" className="hover:text-[#FFB3D1]">Terms</a>
          <a href="/privacy.html" className="hover:text-[#FFB3D1]">Privacy</a>
          <a href="/cancellation.html" className="hover:text-[#FFB3D1]">Cancellation</a>
          <a href="/service-policy.html" className="hover:text-[#FFB3D1]">Service Policy</a>
          <a href="/contact.html" className="hover:text-[#FFB3D1]">Contact</a>
        </div>
      </footer>

      <FloatingDock items={dockItems} />
    </div>
  );
};
