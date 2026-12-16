import React from 'react';
import { Link, Outlet } from 'react-router-dom';
import {
  Building2,
  FileCheck2,
  LayoutDashboard,
  Link2,
  Sliders,
  Snowflake,
  Users,
  Wallet,
} from 'lucide-react';
import { usePlatform } from '../context/PlatformContext';
import { VeryaLogo } from '../design-system/VeryaLogo';
import { FloatingDock, type DockNavItem } from '../design-system/FloatingDock';
import type { AdminSubRole } from '../types/domain';

export const AdminLayout: React.FC = () => {
  const {
    apiMode,
    ambientMotion,
    setAmbientMotion,
    adminAuthenticated,
    adminSubRole,
    setAdminSubRole,
    companions,
    incidents,
  } = usePlatform();

  const pendingPartners = companions.filter((c) => c.status === 'PENDING').length;
  const openIncidents = incidents.filter((i) => i.status === 'OPEN').length;

  const dockItems: DockNavItem[] = [
    { to: '/admin/dashboard', label: 'Command Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
    {
      to: '/admin/verifications',
      label: 'KYC Verifications',
      icon: <FileCheck2 className="w-4 h-4" />,
      badge: pendingPartners,
    },
    { to: '/admin/partners', label: 'Partners & Customers', icon: <Users className="w-4 h-4" /> },
    { to: '/admin/cities', label: 'Cities, Venues & Categories', icon: <Building2 className="w-4 h-4" /> },
    {
      to: '/admin/payments',
      label: 'Payments, Refunds & Disputes',
      icon: <Wallet className="w-4 h-4" />,
      badge: openIncidents,
    },
    { to: '/admin/account-links', label: 'Account Links & Audit', icon: <Link2 className="w-4 h-4" /> },
    { to: '/admin/config', label: 'Config & Kill-Switch', icon: <Sliders className="w-4 h-4" /> },
  ];

  return (
    <div className="min-h-screen pb-safe-dock">
      <header className="sticky top-0 z-30 backdrop-blur-2xl bg-[#09070D]/80 border-b border-pink-200/12">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between gap-2">
          <Link to="/admin/dashboard">
            <VeryaLogo
              envBadge={`ADMIN • ${adminSubRole}`}
              subtitle={
                adminAuthenticated
                  ? 'Server-Enforced RBAC Command Center'
                  : '401 Sign In Required'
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
            {apiMode === 'demo' ? (
              <select
                value={adminSubRole}
                onChange={(e) => setAdminSubRole(e.target.value as AdminSubRole)}
                aria-label="Admin RBAC Sub-Role"
                className="h-10 px-3 rounded-full bg-[#14101B] border border-pink-200/25 text-[11px] font-bold text-[#FFB3D1]"
              >
                <option value="SUPER_ADMIN">SUPER_ADMIN</option>
                <option value="VERIFICATION_OFFICER">VERIFICATION_OFFICER</option>
                <option value="SAFETY_OFFICER">SAFETY_OFFICER</option>
                <option value="FINANCE_MANAGER">FINANCE_MANAGER</option>
              </select>
            ) : (
              <span
                title="Server-verified Admin RBAC role"
                className="h-10 px-3.5 rounded-full bg-[#14101B] border border-pink-200/25 text-[11px] font-bold text-[#FFB3D1] inline-flex items-center whitespace-nowrap"
              >
                {adminSubRole}
              </span>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 pt-5">
        <Outlet />
      </main>

      <FloatingDock items={dockItems} />
    </div>
  );
};
