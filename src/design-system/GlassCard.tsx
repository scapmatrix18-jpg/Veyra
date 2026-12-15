import React from 'react';

export const GlassCard: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className = '' }) => (
  <div className={`rounded-[28px] verya-glass p-5 ${className}`}>{children}</div>
);
