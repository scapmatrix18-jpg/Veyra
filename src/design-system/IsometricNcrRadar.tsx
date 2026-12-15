import React from 'react';
import { BadgeCheck, Eye, MapPin } from 'lucide-react';
import type { ApprovedVenue, Companion } from '../types/domain';
import { formatINR } from '../services/pricing';

export const IsometricNcrRadar: React.FC<{
  activeVenues: ApprovedVenue[];
  companions: Companion[];
  selectedCompId: string;
  onSelectCompanion: (id: string) => void;
  onOpenProfile: (slug: string) => void;
  onStartBooking: (comp: Companion) => void;
}> = ({
  activeVenues,
  companions,
  selectedCompId,
  onSelectCompanion,
  onOpenProfile,
  onStartBooking,
}) => {
  const selectedComp =
    companions.find((c) => c.id === selectedCompId) || companions[0] || null;
  const routePoints = activeVenues.map((v) => `${v.svg_x},${v.svg_y}`).join(' ');

  return (
    <div className="rounded-[28px] verya-glass p-3.5 space-y-3">
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-[#FF7EB6] animate-pulse shadow-[0_0_12px_#FF7EB6]" />
          <span className="text-[11px] font-bold uppercase tracking-wider text-pink-200">
            Delhi NCR Public Venue Radar
          </span>
        </div>
        <span className="text-[10px] font-mono px-2.5 py-0.5 rounded-full bg-white/[0.06] border border-pink-200/15 text-[#B8AEBF]">
          {activeVenues.length} Active Hubs • {companions.length} Live
        </span>
      </div>

      {/* Exact Aspect-Locked 5:4 Coordinate Wrapper (viewBox 0 0 400 320 === xPct/yPct) */}
      <div className="relative w-full aspect-[5/4] rounded-2xl overflow-hidden bg-[#09070D] border border-pink-200/15">
        <svg
          viewBox="0 0 400 320"
          preserveAspectRatio="none"
          className="absolute inset-0 w-full h-full"
        >
          <defs>
            <radialGradient id="radarGlowBg" cx="50%" cy="50%" r="65%">
              <stop offset="0%" stopColor="#261630" />
              <stop offset="100%" stopColor="#09070D" />
            </radialGradient>
            <linearGradient id="pinkRouteGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FF7EB6" />
              <stop offset="50%" stopColor="#FFE4F0" />
              <stop offset="100%" stopColor="#FF7EB6" />
            </linearGradient>
          </defs>

          <rect width="400" height="320" fill="url(#radarGlowBg)" />

          {[
            { x: 52, y: 54, w: 68, h: 42 },
            { x: 148, y: 44, w: 76, h: 48 },
            { x: 266, y: 66, w: 80, h: 46 },
            { x: 44, y: 142, w: 74, h: 52 },
            { x: 138, y: 152, w: 84, h: 54 },
            { x: 256, y: 168, w: 94, h: 58 },
            { x: 76, y: 226, w: 88, h: 46 },
            { x: 204, y: 236, w: 96, h: 48 },
          ].map((b, i) => (
            <g key={i} opacity="0.88">
              <polygon
                points={`${b.x},${b.y + 12} ${b.x + b.w / 2},${b.y} ${b.x + b.w},${b.y + 12} ${b.x + b.w / 2},${b.y + 24}`}
                fill="#1E1729"
                stroke="#FFB3D1"
                strokeOpacity="0.14"
                strokeWidth="1"
              />
              <polygon
                points={`${b.x},${b.y + 12} ${b.x + b.w / 2},${b.y + 24} ${b.x + b.w / 2},${b.y + b.h} ${b.x},${b.y + b.h - 12}`}
                fill="#130E1B"
                stroke="#FFB3D1"
                strokeOpacity="0.08"
                strokeWidth="1"
              />
              <polygon
                points={`${b.x + b.w / 2},${b.y + 24} ${b.x + b.w},${b.y + 12} ${b.x + b.w},${b.y + b.h - 12} ${b.x + b.w / 2},${b.y + b.h}`}
                fill="#0E0A14"
                stroke="#FFB3D1"
                strokeOpacity="0.08"
                strokeWidth="1"
              />
            </g>
          ))}

          {activeVenues.length > 1 && (
            <>
              <polyline
                points={routePoints}
                fill="none"
                stroke="#FF7EB6"
                strokeOpacity="0.28"
                strokeWidth="8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <polyline
                points={routePoints}
                fill="none"
                stroke="url(#pinkRouteGrad)"
                strokeWidth="2.5"
                strokeDasharray="6 5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </>
          )}

          {activeVenues.map((v) => (
            <g key={v.id}>
              <circle cx={v.svg_x} cy={v.svg_y} r="8" fill="#FF7EB6" fillOpacity="0.22" />
              <circle cx={v.svg_x} cy={v.svg_y} r="3.5" fill="#FFE4F0" />
            </g>
          ))}
        </svg>

        {companions.map((comp) => {
          const isSelected = selectedComp?.id === comp.id;
          return (
            <button
              key={comp.id}
              type="button"
              onClick={() => onSelectCompanion(comp.id)}
              style={{
                left: `${comp.radar_x_pct}%`,
                top: `${comp.radar_y_pct}%`,
              }}
              aria-label={`Select ${comp.name} in ${comp.locality}`}
              className={`-translate-x-1/2 -translate-y-1/2 absolute flex flex-col items-center transition-transform duration-200 focus:outline-none ${
                isSelected ? 'scale-110 z-20' : 'scale-95 opacity-90 hover:scale-105 z-10'
              }`}
            >
              <span
                className={`w-11 h-11 rounded-full flex items-center justify-center text-xs font-extrabold border-2 transition-all ${
                  isSelected
                    ? 'bg-gradient-to-br from-[#FF7EB6] to-[#FFB3D1] text-[#09070D] border-white shadow-[0_0_22px_rgba(255,126,182,0.75)]'
                    : 'bg-[#14101B]/95 text-[#F8FAFC] border-[#FF7EB6]/60'
                }`}
              >
                {comp.avatar_initials}
              </span>
              <span className="mt-1 px-2 py-0.5 rounded-full text-[9px] font-bold bg-[#09070D]/90 border border-pink-200/20 text-pink-100 whitespace-nowrap">
                {comp.locality}
              </span>
            </button>
          );
        })}
      </div>

      {selectedComp ? (
        <div className="rounded-2xl bg-white/[0.05] border border-pink-200/15 p-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-full bg-gradient-to-br from-[#FF7EB6] to-[#FFB3D1] text-[#09070D] font-extrabold text-sm flex items-center justify-center shrink-0">
              {selectedComp.avatar_initials}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <p className="text-sm font-bold text-[#F8FAFC] truncate">
                  {selectedComp.name}, {selectedComp.age_group}
                </p>
                <BadgeCheck className="w-4 h-4 text-[#22C55E] shrink-0" />
              </div>
              <p className="text-[11px] text-[#B8AEBF] flex items-center gap-1 truncate">
                <MapPin className="w-3 h-3 text-[#FF7EB6] shrink-0" />
                {selectedComp.locality} • {selectedComp.tier} • {formatINR(selectedComp.hourly_rate_paise)}/hr
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onOpenProfile(selectedComp.slug)}
              className="w-11 h-11 rounded-full bg-white/[0.07] border border-pink-200/15 flex items-center justify-center text-[#F8FAFC] hover:bg-white/15"
              aria-label="Inspect profile"
            >
              <Eye className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onStartBooking(selectedComp)}
              className="h-11 px-4 rounded-full bg-gradient-to-r from-[#FF7EB6] to-[#FFB3D1] text-[#09070D] text-xs font-extrabold shadow-[0_0_20px_rgba(255,126,182,0.4)]"
            >
              Book
            </button>
          </div>
        </div>
      ) : (
        <p className="text-xs text-[#B8AEBF] text-center py-2">
          No active companions available in enabled cities.
        </p>
      )}
    </div>
  );
};
