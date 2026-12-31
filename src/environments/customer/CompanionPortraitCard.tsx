import React from 'react';
import { Link } from 'react-router-dom';
import { BadgeCheck, Bookmark, Eye, MapPin, Star } from 'lucide-react';
import type { Companion } from '../../types/domain';
import { formatINR, formatRating } from '../../services/pricing';
import { EditorialPortraitBackdrop } from '../../design-system/EditorialPortraitBackdrop';

export const CompanionPortraitCard: React.FC<{
  companion: Companion;
  shortlisted: boolean;
  onToggleShortlist: (id: string) => void;
  onBook: (companion: Companion) => void;
}> = ({ companion, shortlisted, onToggleShortlist, onBook }) => {
  return (
    <article className="group relative rounded-[28px] overflow-hidden min-h-[430px] aspect-[3/4] bg-[#14101B] border border-pink-200/20 shadow-[0_24px_60px_rgba(0,0,0,0.75)] flex flex-col justify-between transition-transform duration-300 hover:-translate-y-1">
      <EditorialPortraitBackdrop
        id={companion.id}
        initials={companion.avatar_initials}
        hue={companion.portrait_hue}
      />

      <div className="relative z-10 p-4 flex items-center justify-between gap-2">
        <span className="px-3 py-1 rounded-full text-[11px] font-bold bg-[#09070D]/65 backdrop-blur-xl border border-pink-200/20 text-[#FFB3D1] flex items-center gap-1.5">
          <BadgeCheck className="w-3.5 h-3.5 text-[#22C55E]" />
          {companion.tier}
        </span>
        <span className="px-3 py-1 rounded-full text-xs font-mono font-extrabold bg-[#09070D]/75 backdrop-blur-xl border border-pink-200/20 text-[#F8FAFC]">
          {formatINR(companion.hourly_rate_paise)}/hr
        </span>
      </div>

      <div className="relative z-10 p-4 pt-16 bg-gradient-to-t from-[#09070D] via-[#09070D]/88 to-transparent space-y-3">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-xl font-extrabold text-[#F8FAFC] tracking-tight">
              {companion.name}, {companion.age_group}
            </h3>
            <BadgeCheck className="w-5 h-5 text-[#22C55E] shrink-0" />
          </div>
          <p className="text-xs text-[#B8AEBF] flex items-center gap-1.5 mt-0.5">
            <MapPin className="w-3.5 h-3.5 text-[#FF7EB6]" />
            {companion.locality}, Delhi NCR
            {companion.reviews_count > 0 && (
              <span className="ml-1.5 inline-flex items-center gap-1 text-amber-300 font-semibold">
                <Star className="w-3 h-3 fill-amber-300" />
                {formatRating(companion.rating_avg)} ({companion.reviews_count})
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {companion.activities.slice(0, 3).map((act) => (
            <span
              key={act}
              className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-pink-200/10 backdrop-blur-md border border-pink-200/20 text-pink-100"
            >
              {act}
            </span>
          ))}
          {companion.languages.map((lang) => (
            <span
              key={lang}
              className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-white/[0.07] backdrop-blur-md border border-white/15 text-[#B8AEBF]"
            >
              {lang}
            </span>
          ))}
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-2">
            <Link
              to={`/companions/${companion.slug}`}
              title="Inspect Profile"
              aria-label={`Inspect ${companion.name}`}
              className="w-11 h-11 rounded-full bg-white/[0.08] backdrop-blur-md border border-pink-200/20 flex items-center justify-center text-[#F8FAFC] hover:bg-white/15"
            >
              <Eye className="w-4 h-4" />
            </Link>
            <button
              type="button"
              onClick={() => onToggleShortlist(companion.id)}
              title="Bookmark Companion"
              aria-label={`Bookmark ${companion.name}`}
              className={`w-11 h-11 rounded-full backdrop-blur-md border flex items-center justify-center transition-colors ${
                shortlisted
                  ? 'bg-pink-400/25 border-[#FF7EB6] text-[#FF7EB6]'
                  : 'bg-white/[0.08] border-pink-200/20 text-[#F8FAFC]'
              }`}
            >
              <Bookmark className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => onBook(companion)}
            className="flex-1 h-11 px-5 rounded-full bg-gradient-to-r from-[#FF7EB6] to-[#FFB3D1] text-[#09070D] text-xs font-extrabold tracking-wide shadow-[0_0_24px_rgba(255,126,182,0.45)] hover:brightness-105 transition-all"
          >
            Book Public Session
          </button>
        </div>
      </div>
    </article>
  );
};
