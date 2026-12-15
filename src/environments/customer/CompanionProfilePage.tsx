import React from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, BadgeCheck, Ban, MapPin, ShieldCheck, Star } from 'lucide-react';
import { usePlatform } from '../../context/PlatformContext';
import { DAY_NAMES, formatINR } from '../../services/pricing';
import { EditorialPortraitBackdrop } from '../../design-system/EditorialPortraitBackdrop';
import { BlossomButton } from '../../design-system/BlossomButton';

export const CompanionProfilePage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const {
    companions,
    availability,
    reviews,
    customerSession,
    toggleBlockCompanion,
    notify,
  } = usePlatform();

  const comp = companions.find((c) => c.slug === slug && c.status === 'APPROVED');
  if (!comp) {
    return (
      <div className="rounded-[28px] verya-glass p-8 text-center space-y-3">
        <p className="text-sm font-bold text-[#F8FAFC]">Companion profile unavailable</p>
        <Link to="/explore" className="text-xs text-[#FF7EB6] underline">
          Return to Explore
        </Link>
      </div>
    );
  }

  const compSlots = availability.filter((s) => s.companion_id === comp.id && s.is_active);
  const compReviews = reviews.filter((r) => r.companion_id === comp.id);

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <div className="relative rounded-[28px] overflow-hidden min-h-[380px] bg-[#14101B] border border-pink-200/20 shadow-[0_24px_60px_rgba(0,0,0,0.8)] flex flex-col justify-between">
        <EditorialPortraitBackdrop
          id={comp.id}
          initials={comp.avatar_initials}
          hue={comp.portrait_hue}
        />

        <div className="relative z-10 p-4 flex items-center justify-between">
          <button
            type="button"
            onClick={() => navigate('/explore')}
            aria-label="Back to Explore"
            className="w-11 h-11 rounded-full bg-[#09070D]/70 backdrop-blur-xl border border-pink-200/20 flex items-center justify-center text-[#F8FAFC]"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <span className="px-3.5 py-1.5 rounded-full text-xs font-mono font-extrabold bg-[#09070D]/75 backdrop-blur-xl border border-pink-200/20 text-[#FFB3D1]">
            {formatINR(comp.hourly_rate_paise)}/hr
          </span>
        </div>

        <div className="relative z-10 p-5 pt-20 bg-gradient-to-t from-[#09070D] via-[#09070D]/90 to-transparent space-y-3">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-black text-[#F8FAFC]">
              {comp.name}, {comp.age_group}
            </h1>
            <BadgeCheck className="w-5 h-5 text-[#22C55E]" />
          </div>
          <p className="text-xs text-[#B8AEBF] flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-[#FF7EB6]" />
            {comp.locality} • {comp.completed_count} completed sessions
          </p>
          <div className="flex flex-wrap gap-1.5">
            {comp.activities.map((a) => (
              <span
                key={a}
                className="px-3 py-1 rounded-full text-[11px] bg-pink-200/12 border border-pink-200/20 text-pink-100"
              >
                {a}
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="rounded-[28px] verya-glass p-5 space-y-4">
        <div>
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#FFB3D1]">
            About & Hosting Style
          </h2>
          <p className="text-sm text-[#F8FAFC] mt-1.5 leading-relaxed">{comp.bio}</p>
        </div>

        <div className="rounded-2xl bg-[#09070D]/75 border border-pink-200/15 p-3.5">
          <p className="text-[11px] font-bold text-[#FF7EB6] flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4" />
            Public-Venue Boundaries
          </p>
          <p className="text-xs text-[#B8AEBF] mt-1">{comp.boundaries}</p>
        </div>

        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#FFB3D1] mb-2">
            Weekly Public Availability
          </h3>
          <div className="flex flex-wrap gap-2">
            {compSlots.length === 0 ? (
              <span className="text-xs text-[#B8AEBF]">No recurring slots set yet.</span>
            ) : (
              compSlots.map((s) => (
                <span
                  key={s.id}
                  className="px-3 py-1.5 rounded-full text-xs font-mono bg-white/[0.06] border border-pink-200/15 text-[#F8FAFC]"
                >
                  {DAY_NAMES[s.day_of_week]} {s.start_time}–{s.end_time}
                </span>
              ))
            )}
          </div>
        </div>

        {compReviews.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-white/10">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#FFB3D1]">
              Verified Post-Completion Reviews ({compReviews.length})
            </h3>
            {compReviews.map((rev) => (
              <div
                key={rev.id}
                className="rounded-2xl bg-[#09070D]/75 border border-white/10 p-3 text-xs space-y-1"
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#F8FAFC]">{rev.author_name}</span>
                  <span className="text-amber-300 font-bold flex items-center gap-1">
                    <Star className="w-3 h-3 fill-amber-300" />
                    {rev.rating}.0
                  </span>
                </div>
                <p className="text-[#B8AEBF]">{rev.text}</p>
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-wrap gap-2 pt-2">
          <BlossomButton
            type="button"
            className="flex-1"
            onClick={() => {
              if (!customerSession) {
                notify('info', '401 Login Required', 'Sign in first to book.');
                navigate('/login');
                return;
              }
              navigate(`/book/${comp.slug}`);
            }}
          >
            Continue to Public-Venue Booking
          </BlossomButton>

          {customerSession && (
            <BlossomButton
              type="button"
              variant="danger"
              onClick={() => {
                void toggleBlockCompanion(comp.id, 'Reported/blocked from profile');
                navigate('/explore');
              }}
            >
              <span className="inline-flex items-center gap-1.5">
                <Ban className="w-3.5 h-3.5" />
                Block
              </span>
            </BlossomButton>
          )}
        </div>
      </div>
    </div>
  );
};
