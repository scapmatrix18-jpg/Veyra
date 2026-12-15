import React from 'react';
import type { Companion } from '../types/domain';

export const EditorialPortraitBackdrop: React.FC<{
  id: string;
  initials: string;
  hue: Companion['portrait_hue'];
}> = ({ id, initials, hue }) => {
  const palette = {
    rose: { top: '#3B162B', mid: '#1E1122', rim: '#FF7EB6', coat: '#150F1D' },
    violet: { top: '#2A183D', mid: '#171124', rim: '#E879F9', coat: '#120E1C' },
    amber: { top: '#3A211C', mid: '#1C131B', rim: '#FBBF24', coat: '#141019' },
    crimson: { top: '#3F1426', mid: '#1B101E', rim: '#FB7185', coat: '#130D1A' },
  }[hue];

  return (
    <svg
      viewBox="0 0 360 460"
      preserveAspectRatio="xMidYMid slice"
      className="absolute inset-0 w-full h-full"
    >
      <defs>
        <radialGradient id={`studio-${id}`} cx="50%" cy="24%" r="72%">
          <stop offset="0%" stopColor={palette.top} />
          <stop offset="55%" stopColor={palette.mid} />
          <stop offset="100%" stopColor="#09070D" />
        </radialGradient>
        <linearGradient id={`rim-${id}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={palette.rim} stopOpacity="0.55" />
          <stop offset="100%" stopColor="#09070D" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`coat-${id}`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#261D33" />
          <stop offset="100%" stopColor={palette.coat} />
        </linearGradient>
      </defs>

      <rect width="360" height="460" fill={`url(#studio-${id})`} />
      <circle cx="180" cy="128" r="118" fill={`url(#rim-${id})`} opacity="0.45" />
      <rect
        x="42"
        y="36"
        width="276"
        height="340"
        rx="138"
        fill="none"
        stroke="#FFB3D1"
        strokeOpacity="0.12"
        strokeWidth="1.2"
      />
      <circle
        cx="180"
        cy="144"
        r="46"
        fill={`url(#coat-${id})`}
        stroke={palette.rim}
        strokeOpacity="0.35"
        strokeWidth="1.5"
      />
      <path
        d="M84 358 C92 258, 134 218, 180 218 C226 218, 268 258, 276 358 Z"
        fill={`url(#coat-${id})`}
        stroke={palette.rim}
        strokeOpacity="0.28"
        strokeWidth="1.5"
      />
      <text
        x="180"
        y="153"
        textAnchor="middle"
        fill="#F8FAFC"
        fontSize="26"
        fontWeight="800"
        letterSpacing="3"
        opacity="0.92"
      >
        {initials}
      </text>
    </svg>
  );
};
