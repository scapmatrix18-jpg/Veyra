import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MessageSquare, X } from 'lucide-react';
import { usePlatform } from '../../context/PlatformContext';
import { formatINR } from '../../services/pricing';
import { StatusBadge } from '../../design-system/StatusBadge';
import { BlossomButton } from '../../design-system/BlossomButton';
import { ChatModerationModal } from '../../design-system/ChatModerationModal';
import { ActiveBookingLocationTracker } from '../../components/ActiveBookingLocationTracker';

export const CustomerBookingsPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    apiMode,
    customerSession,
    bookings,
    venues,
    chatMessages,
    sendChatMessage,
    customerCheckIn,
    cancelCustomerBooking,
    submitVerifiedReview,
    notify,
  } = usePlatform();

  const [chatBookingId, setChatBookingId] = useState<string | null>(null);
  const [reviewBookingId, setReviewBookingId] = useState<string | null>(null);
  const [rating, setRating] = useState<number>(5);
  const [reviewText, setReviewText] = useState<string>('');

  // Strict verified-UUID isolation. In live mode never expose unlinked legacy
  // rows (customer_user_id === NULL) to arbitrary signed-in customers; the
  // legacy-link notice stays scoped to demo mode / Admin /admin/account-links.
  const myBookings = customerSession
    ? bookings.filter(
        (b) =>
          b.customer_user_id === customerSession.auth_user_id ||
          (apiMode !== 'live' && b.customer_user_id === null)
      )
    : [];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-extrabold text-[#F8FAFC]">My Bookings</h1>
        <span className="text-[11px] font-mono text-[#B8AEBF]">
          UUID: {customerSession?.auth_user_id || 'GUEST'}
        </span>
      </div>

      {myBookings.length === 0 ? (
        <div className="rounded-[28px] verya-glass p-6 text-center text-xs text-[#B8AEBF]">
          No bookings found for your verified UUID.
        </div>
      ) : (
        myBookings.map((bk) => (
          <div key={bk.id} className="rounded-[26px] verya-glass p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-xs font-mono font-bold text-[#FFB3D1]">{bk.id}</span>
                <h2 className="text-base font-extrabold text-[#F8FAFC]">
                  {bk.companion_name} • {bk.activity}
                </h2>
              </div>
              <StatusBadge status={bk.status} />
            </div>

            <p className="text-xs text-[#B8AEBF]">
              {bk.venue_name} ({bk.locality}) • {bk.booking_date} at {bk.start_time} (
              {bk.duration_hours}h) •{' '}
              <strong className="text-[#F8FAFC]">{formatINR(bk.total_paise)}</strong>
            </p>

            {['CONFIRMED', 'CHECKED_IN', 'IN_PROGRESS'].includes(bk.status) && (
              <ActiveBookingLocationTracker
                bookingId={bk.id}
                role="CUSTOMER"
                venueName={bk.venue_name}
                venueLat={venues.find((venue) => venue.id === bk.venue_id)?.lat}
                venueLng={venues.find((venue) => venue.id === bk.venue_id)?.lng}
              />
            )}

            {bk.customer_user_id === null && (
              <p className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-400/25 rounded-xl px-3 py-1.5">
                Unlinked legacy seed booking (customer_user_id = NULL). Actions return 409 ACCOUNT_LINK_REQUIRED until linked in /admin/account-links.
              </p>
            )}

            <div className="flex flex-wrap gap-2 pt-1">
              {bk.status === 'PAYMENT_PENDING' && (
                <BlossomButton
                  type="button"
                  onClick={() => {
                    if (bk.customer_user_id === null) {
                      notify(
                        'error',
                        '409 ACCOUNT_LINK_REQUIRED',
                        'Link this legacy booking UUID in /admin/account-links first.'
                      );
                      return;
                    }
                    navigate(`/checkout/${bk.id}`);
                  }}
                >
                  Complete Checkout
                </BlossomButton>
              )}

              {bk.status === 'CONFIRMED' && (
                <BlossomButton
                  type="button"
                  variant="secondary"
                  onClick={() => void customerCheckIn(bk.id)}
                >
                  Venue Check-In
                </BlossomButton>
              )}

              {['CONFIRMED', 'CHECKED_IN', 'IN_PROGRESS'].includes(bk.status) && (
                <BlossomButton
                  type="button"
                  variant="secondary"
                  onClick={() => setChatBookingId(bk.id)}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <MessageSquare className="w-3.5 h-3.5 text-[#FF7EB6]" />
                    Moderated Chat
                  </span>
                </BlossomButton>
              )}

              {bk.status === 'COMPLETED' && !bk.reviewed && (
                <BlossomButton type="button" onClick={() => setReviewBookingId(bk.id)}>
                  Leave Verified Review
                </BlossomButton>
              )}

              {['REQUESTED', 'PAYMENT_PENDING', 'CONFIRMED'].includes(bk.status) && (
                <BlossomButton
                  type="button"
                  variant="danger"
                  onClick={() => void cancelCustomerBooking(bk.id)}
                >
                  Cancel
                </BlossomButton>
              )}
            </div>
          </div>
        ))
      )}

      {chatBookingId && (
        <ChatModerationModal
          bookingId={chatBookingId}
          senderRole="CUSTOMER"
          messages={chatMessages}
          onSend={(bId, role, body) => void sendChatMessage(bId, role, body)}
          onClose={() => setChatBookingId(null)}
        />
      )}

      {reviewBookingId && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const ok = await submitVerifiedReview(reviewBookingId, rating, reviewText);
              if (ok) {
                setReviewBookingId(null);
                setReviewText('');
              }
            }}
            className="w-full max-w-md rounded-[28px] bg-[#14101B] border border-pink-200/20 p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-[#F8FAFC]">
                Verified Review • {reviewBookingId}
              </h3>
              <button
                type="button"
                onClick={() => setReviewBookingId(null)}
                className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex gap-2">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setRating(star)}
                  className={`w-10 h-10 rounded-full font-bold text-xs ${
                    rating >= star
                      ? 'bg-gradient-to-r from-[#FF7EB6] to-[#FFB3D1] text-[#09070D]'
                      : 'bg-white/10 text-[#B8AEBF]'
                  }`}
                >
                  {star}★
                </button>
              ))}
            </div>
            <textarea
              required
              rows={3}
              value={reviewText}
              onChange={(e) => setReviewText(e.target.value)}
              placeholder="Share feedback on punctuality and public-venue experience..."
              className="w-full p-3 rounded-2xl bg-[#09070D] border border-pink-200/20 text-xs text-[#F8FAFC]"
            />
            <BlossomButton type="submit" className="w-full">
              Publish Verified Review
            </BlossomButton>
          </form>
        </div>
      )}
    </div>
  );
};
