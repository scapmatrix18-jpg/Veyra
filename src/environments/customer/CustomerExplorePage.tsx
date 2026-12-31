import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { usePlatform } from '../../context/PlatformContext';
import { DAY_NAMES } from '../../services/pricing';
import { CompanionPortraitCard } from './CompanionPortraitCard';

export const CustomerExplorePage: React.FC = () => {
  const navigate = useNavigate();
  const {
    publicCatalogCompanions,
    activeCityNames,
    activeCategoryNames,
    availability,
    customerSession,
    notify,
  } = usePlatform();

  const [city, setCity] = useState<string>('ALL');
  const [category, setCategory] = useState<string>('ALL');
  const [tier, setTier] = useState<string>('ALL');
  const [day, setDay] = useState<string>('ALL');
  const [query, setQuery] = useState<string>('');
  const [shortlisted, setShortlisted] = useState<string[]>([]);

  const filtered = useMemo(() => {
    return publicCatalogCompanions.filter((c) => {
      if (city !== 'ALL' && c.locality !== city && !c.secondary_areas.includes(city)) return false;
      if (category !== 'ALL' && !c.activities.includes(category)) return false;
      if (tier !== 'ALL' && c.tier !== tier) return false;
      if (day !== 'ALL') {
        const dow = Number(day);
        if (!availability.some((s) => s.companion_id === c.id && s.is_active && s.day_of_week === dow)) {
          return false;
        }
      }
      if (query.trim()) {
        const q = query.toLowerCase();
        const hay = `${c.name} ${c.locality} ${c.bio} ${c.activities.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [publicCatalogCompanions, city, category, tier, day, query, availability]);

  return (
    <div className="space-y-5">
      <div className="rounded-[28px] verya-glass p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h1 className="text-lg font-extrabold text-[#F8FAFC]">Explore Verified Companions</h1>
          <span className="text-xs font-semibold text-[#FFB3D1]">{filtered.length} available</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          <div className="relative lg:col-span-2">
            <Search className="w-4 h-4 text-[#B8AEBF] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name, activity, hub..."
              className="w-full h-11 pl-10 pr-3 rounded-2xl bg-[#09070D]/80 border border-pink-200/15 text-xs text-[#F8FAFC] placeholder-[#B8AEBF]/60 focus:outline-none focus:border-[#FF7EB6]"
            />
          </div>

          <select
            value={city}
            onChange={(e) => setCity(e.target.value)}
            aria-label="Filter by city"
            className="h-11 px-3 rounded-2xl bg-[#09070D]/80 border border-pink-200/15 text-xs text-[#F8FAFC]"
          >
            <option value="ALL">All Active Cities</option>
            {activeCityNames.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>

          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            aria-label="Filter by category"
            className="h-11 px-3 rounded-2xl bg-[#09070D]/80 border border-pink-200/15 text-xs text-[#F8FAFC]"
          >
            <option value="ALL">All Categories</option>
            {activeCategoryNames.map((cat) => (
              <option key={cat} value={cat}>{cat}</option>
            ))}
          </select>

          <div className="grid grid-cols-2 gap-2">
            <select
              value={tier}
              onChange={(e) => setTier(e.target.value)}
              aria-label="Filter by tier"
              className="h-11 px-2.5 rounded-2xl bg-[#09070D]/80 border border-pink-200/15 text-xs text-[#F8FAFC]"
            >
              <option value="ALL">All Tiers</option>
              <option value="Essential">Essential</option>
              <option value="Comfort">Comfort</option>
              <option value="Signature">Signature</option>
            </select>

            <select
              value={day}
              onChange={(e) => setDay(e.target.value)}
              aria-label="Filter by day"
              className="h-11 px-2.5 rounded-2xl bg-[#09070D]/80 border border-pink-200/15 text-xs text-[#F8FAFC]"
            >
              <option value="ALL">Any Day</option>
              {DAY_NAMES.map((d, idx) => (
                <option key={d} value={String(idx)}>{d}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-[28px] verya-glass p-8 text-center space-y-2">
          <p className="text-sm font-bold text-[#F8FAFC]">No companions match your filters</p>
          <p className="text-xs text-[#B8AEBF]">Try clearing city, category, or day filters.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((comp) => (
            <CompanionPortraitCard
              key={comp.id}
              companion={comp}
              shortlisted={shortlisted.includes(comp.id)}
              onToggleShortlist={(id) =>
                setShortlisted((prev) =>
                  prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
                )
              }
              onBook={(c) => {
                if (!customerSession) {
                  notify('info', '401 Login Required', 'Sign in with a verified 18+ Customer account first.');
                  navigate('/login');
                  return;
                }
                navigate(`/book/${c.slug}`);
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
};
