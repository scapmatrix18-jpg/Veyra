import React from 'react';

export const StatusBadge: React.FC<{ status: string }> = ({ status }) => {
  const upper = status.toUpperCase();
  const cls =
    upper === 'APPROVED' || upper === 'CONFIRMED' || upper === 'COMPLETED' || upper === 'SETTLED' || upper === 'ACTIVE'
      ? 'bg-emerald-500/20 border-emerald-400/35 text-emerald-200'
      : upper === 'PENDING' || upper === 'PAYMENT_PENDING' || upper === 'REFUND_PENDING' || upper === 'PENDING_RECONCILIATION'
      ? 'bg-amber-500/20 border-amber-400/35 text-amber-200'
      : upper === 'SUSPENDED' || upper === 'CANCELLED' || upper === 'DECLINED' || upper === 'CRITICAL' || upper === 'HIGH'
      ? 'bg-red-500/20 border-red-400/35 text-red-200'
      : 'bg-pink-300/15 border-pink-200/25 text-[#FFB3D1]';

  return (
    <span className={`px-3 py-1 rounded-full text-[11px] font-bold border ${cls}`}>
      {status}
    </span>
  );
};
