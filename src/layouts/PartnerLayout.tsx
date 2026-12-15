import React from 'react';
import { Link, Outlet } from 'react-router-dom';
import {
  Calendar,
  Clock,
  DollarSign,
  LayoutDashboard,
  Settings,
  Snowflake,
  Wallet,
} from 'lucide-react';
import { usePlatform } from '../context/PlatformContext';
import { VeryaLogo } from '../design-system/VeryaLogo';
import { FloatingDock, type DockNavItem } from '../design-system/FloatingDock';

export const PartnerLayout: React.FC = () => {
  const {
    ambientMotion,
    setAmbientMotion,
    partnerSessionUserId,
    companions,
    bookings,
    isKillSwitchActive,
  } = usePlatform();

  const activePartner = partnerSessionUserId
    ? companions.find((c) => c.auth_user_id === partnerSessionUserId) || null
    : null;

  const pendingReqCount = activePartner
    ? bookings.filter(
        (b) => b.companion_id === activePartner.id && b.status === 'REQUESTED'
      ).length
    : 0;

  const dockItems: DockNavItem[] = [
    { to: '/partner/dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
    {
      to: '/partner/requests',
      label: 'Booking Requests',
      icon: <Calendar className="w-4 h-4" />,
      badge: pendingReqCount,
    },
    { to: '/partner/availability', label: 'Availability', icon: <Clock className="w-4 h-4" /> },
    { to: '/partner/pricing', label: 'Pricing & Profile', icon: <DollarSign className="w-4 h-4" /> },
    { to: '/partner/earnings', label: 'Earnings & Payouts', icon: <Wallet className="w-4 h-4" /> },
    { to: '/partner/settings', label: 'Settings & Verification', icon: <Settings className="w-4 h-4" /> },
  ];

  return (
    <div className="min-h-screen pb-safe-dock">
      <header className="sticky top-0 z-30 backdrop-blur-2xl bg-[#09070D]/80 border-b border-pink-200/12">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between gap-2">
          <Link to="/partner/dashboard">
            <VeryaLogo
              envBadge="PARTNER"
              subtitle={
                activePartner
                  ? `${activePartner.name} • ${activePartner.status} (${activePartner.app_metadata_role})`
                  : 'Partner Workspace'
              }
            />
          </Link>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setAmbientMotion((prev) => !prev)}
              aria-label="Toggle Spring Snow and Petals"
              className={`w-10 h-10 rounded-full border flex items-center justify-center ${
                ambientMotion
                  ? 'bg-pink-300/15 border-[#FF7EB6]/50 text-[#FF7EB6]'
                  : 'bg-white/[0.05] border-white/10 text-[#B8AEBF]'
              }`}
            >
              <Snowflake className="w-4 h-4" />
            </button>
            <Link
              to="/partner/login"
              className="h-10 px-3.5 rounded-full bg-white/[0.06] border border-pink-200/20 text-xs font-bold text-[#F8FAFC] flex items-center"
            >
              {activePartner ? 'Switch Partner' : 'Sign In'}
            </Link>
          </div>
        </div>

        {isKillSwitchActive && (
          <div className="bg-red-500/20 border-t border-red-400/30 px-4 py-1.5 text-center text-[11px] font-semibold text-red-200">
            503 Service Notice: Platform booking transitions are paused.
          </div>
        )}
      </header>

      <main className="max-w-5xl mx-auto px-4 pt-5">
        <Outlet />
      </main>

      <FloatingDock items={dockItems} />
    </div>
  );
};
