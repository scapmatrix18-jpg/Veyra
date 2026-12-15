import React from 'react';

export const VeryaLogo: React.FC<{
  envBadge?: string;
  subtitle?: string;
}> = ({ envBadge, subtitle }) => {
  return (
    <div className="flex items-center gap-2.5 min-w-0">
      <div className="w-9 h-9 rounded-2xl bg-gradient-to-br from-[#FF7EB6] to-[#FFB3D1] text-[#09070D] font-display font-black text-sm flex items-center justify-center shadow-[0_0_20px_rgba(255,126,182,0.45)] shrink-0">
        V
      </div>
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="font-display text-sm font-extrabold tracking-[0.22em] text-[#F8FAFC]">
            VERYA
          </span>
          {envBadge && (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-pink-300/15 border border-pink-200/25 text-[#FFB3D1] whitespace-nowrap">
              {envBadge}
            </span>
          )}
        </div>
        {subtitle && (
          <p className="text-[10px] text-[#B8AEBF] truncate">{subtitle}</p>
        )}
      </div>
    </div>
  );
};
