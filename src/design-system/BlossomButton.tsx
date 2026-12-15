import React from 'react';

export const BlossomButton: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: 'primary' | 'secondary' | 'danger';
  }
> = ({ variant = 'primary', className = '', children, ...props }) => {
  const styles = {
    primary:
      'bg-gradient-to-r from-[#FF7EB6] to-[#FFB3D1] text-[#09070D] font-extrabold shadow-[0_0_24px_rgba(255,126,182,0.45)] hover:brightness-105',
    secondary:
      'bg-white/[0.07] border border-pink-200/20 text-[#F8FAFC] font-bold hover:bg-white/[0.12]',
    danger:
      'bg-red-500/20 border border-red-400/35 text-red-200 font-bold hover:bg-red-500/30',
  }[variant];

  return (
    <button
      {...props}
      className={`min-h-[44px] px-5 rounded-full text-xs transition-all disabled:opacity-40 disabled:cursor-not-allowed ${styles} ${className}`}
    >
      {children}
    </button>
  );
};
