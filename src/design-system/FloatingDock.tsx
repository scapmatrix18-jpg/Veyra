import React from 'react';
import { Link, useLocation } from 'react-router-dom';

export interface DockNavItem {
  to: string;
  label: string;
  icon: React.ReactNode;
  badge?: number;
}

export const FloatingDock: React.FC<{ items: DockNavItem[] }> = ({ items }) => {
  const { pathname } = useLocation();

  return (
    <nav
      aria-label="Primary environment dock"
      className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 max-w-[94vw]"
    >
      <div className="flex items-center gap-2 px-3 py-2 rounded-full backdrop-blur-2xl bg-[#14101B]/90 border border-pink-200/20 shadow-[0_20px_50px_rgba(0,0,0,0.85)] overflow-x-auto">
        {items.map((item) => {
          const active =
            item.to === '/'
              ? pathname === '/'
              : pathname === item.to || pathname.startsWith(`${item.to}/`);
          return (
            <Link
              key={item.to}
              to={item.to}
              title={item.label}
              aria-label={item.label}
              className={`relative w-11 h-11 rounded-full flex items-center justify-center shrink-0 transition-all duration-200 ${
                active
                  ? 'bg-gradient-to-br from-[#FF7EB6] to-[#FFB3D1] text-[#09070D] shadow-[0_0_22px_rgba(255,126,182,0.55)] scale-105'
                  : 'bg-white/[0.06] text-[#B8AEBF] hover:bg-white/[0.12] hover:text-[#F8FAFC]'
              }`}
            >
              {item.icon}
              {typeof item.badge === 'number' && item.badge > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[17px] h-[17px] px-1 rounded-full bg-red-500 text-white text-[9px] font-extrabold flex items-center justify-center">
                  {item.badge}
                </span>
              )}
            </Link>
          );
        })}
      </div>
    </nav>
  );
};
