import React from 'react';
import { Award } from 'lucide-react';
import { usePlatform } from '../../context/PlatformContext';
import { formatRating } from '../../services/pricing';

export const CustomerRankingsPage: React.FC = () => {
  const { rankingConfig, publicCatalogCompanions } = usePlatform();

  if (!rankingConfig.enabled) {
    return (
      <section className="max-w-xl mx-auto rounded-[28px] verya-glass p-6 space-y-3 text-center">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-amber-500/20 text-amber-200">
          <Award className="w-3.5 h-3.5" />
          Production Ranking Disabled ({rankingConfig.approvalStatus})
        </span>
        <h1 className="text-lg font-extrabold text-[#F8FAFC]">
          Verified Companion Performance Leaderboard
        </h1>
        <p className="text-xs text-[#B8AEBF] leading-relaxed">
          Production rankings remain disabled until the platform owner approves the objective service-reliability weighting (Bayesian verified rating, completion rate, response speed, and safety standing).
        </p>
      </section>
    );
  }

  return (
    <section className="max-w-2xl mx-auto space-y-3">
      <h1 className="text-lg font-extrabold text-[#F8FAFC]">Verified Companion Rankings</h1>
      {publicCatalogCompanions.map((c, idx) => (
        <div
          key={c.id}
          className="rounded-3xl verya-glass p-4 flex items-center justify-between text-xs"
        >
          <span className="font-bold text-[#F8FAFC]">
            #{idx + 1} {c.name} ({c.locality})
          </span>
          <span className="font-mono text-[#FFB3D1]">
            {formatRating(c.rating_avg)}★ ({c.reviews_count} reviews)
          </span>
        </div>
      ))}
    </section>
  );
};
