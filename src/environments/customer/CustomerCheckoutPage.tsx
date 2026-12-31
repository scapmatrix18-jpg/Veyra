import React from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { CreditCard } from 'lucide-react';
import { usePlatform } from '../../context/PlatformContext';
import { formatINR } from '../../services/pricing';
import { BlossomButton } from '../../design-system/BlossomButton';

export const CustomerCheckoutPage: React.FC = () => {
  const { bookingId } = useParams<{ bookingId: string }>();
  const navigate = useNavigate();
  const { bookings, completeTestPayment } = usePlatform();

  const bk = bookings.find((b) => b.id === bookingId);
  if (!bk) {
    return (
      <div className="rounded-[28px] verya-glass p-6 text-center text-xs text-[#B8AEBF]">
        Booking not found.
      </div>
    );
  }

  return (
    <section className="max-w-md mx-auto rounded-[28px] verya-glass p-6 space-y-5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold text-[#FF7EB6] uppercase tracking-wider">
          Razorpay Checkout
        </span>
        <span className="text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-white/10 text-[#F8FAFC]">
          {bk.id}
        </span>
      </div>

      <div className="rounded-2xl bg-[#09070D]/80 border border-pink-200/15 p-4 space-y-1.5 text-xs">
        <p className="font-bold text-[#F8FAFC]">{bk.companion_name}</p>
        <p className="text-[#B8AEBF]">
          {bk.venue_name} • {bk.booking_date} at {bk.start_time} ({bk.duration_hours}h)
        </p>
        <p className="text-lg font-mono font-black text-[#FFB3D1] pt-2">
          {formatINR(bk.total_paise)}{' '}
          <span className="text-[11px] font-normal text-[#B8AEBF]">
            ({bk.total_paise} integer paise)
          </span>
        </p>
      </div>

      <BlossomButton
        type="button"
        className="w-full flex items-center justify-center gap-2"
        onClick={async () => {
          const ok = await completeTestPayment(bk.id);
          if (ok) navigate('/bookings');
        }}
      >
        <CreditCard className="w-4 h-4" />
        {typeof import.meta.env?.VITE_RAZORPAY_KEY_ID === 'string' &&
        import.meta.env.VITE_RAZORPAY_KEY_ID.startsWith('rzp_test_')
          ? 'Pay via Razorpay (Test Mode)'
          : 'Pay via Razorpay (Live Mode)'}
      </BlossomButton>
    </section>
  );
};
