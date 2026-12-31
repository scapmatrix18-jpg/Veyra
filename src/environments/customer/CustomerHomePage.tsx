import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Award, Filter, Radar, Sparkles } from 'lucide-react';
import { usePlatform } from '../../context/PlatformContext';
import { CompanionPortraitCard } from './CompanionPortraitCard';
import { IsometricNcrRadar } from '../../design-system/IsometricNcrRadar';
import { LivingMoodStrip } from '../../components/engagement/LivingMoodStrip';
import type { MoodId } from '../../context/AmbientVibeContext';

const MOOD_ACTIVITY_KEYWORDS: Record<MoodId, string[]> = {
  quiet_coffee: ['Coffee', 'Conversation'],
  evening_walk: ['Walk', 'City Walk'],
  books_talk: ['Books', 'Talk'],
  surprise_me: [],
};

const MOOD_LABELS: Record<MoodId, string> = {
  quiet_coffee: 'Quiet Coffee',
  evening_walk: 'Evening Walk',
  books_talk: 'Books & Talk',
  surprise_me: 'Surprise Me',
};

export const CustomerHomePage: React.FC = () => {
  const navigate = useNavigate();
  const {
    lang,
    publicCatalogCompanions,
    activeVenues,
    rankingConfig,
    customerSession,
    notify,
  } = usePlatform();

  const [viewMode, setViewMode] = useState<'cards' | 'radar'>('cards');
  const [radarSelectedId, setRadarSelectedId] = useState<string>('');
  const [shortlisted, setShortlisted] = useState<string[]>([]);
  const [activeMoodFilter, setActiveMoodFilter] = useState<MoodId | null>(null);

  const filteredCompanions = useMemo(() => {
    if (!activeMoodFilter || activeMoodFilter === 'surprise_me') {
      return publicCatalogCompanions;
    }
    const keywords = MOOD_ACTIVITY_KEYWORDS[activeMoodFilter];
    if (!keywords || keywords.length === 0) return publicCatalogCompanions;
    return publicCatalogCompanions.filter((c) =>
      c.activities.some((activity) =>
        keywords.some((kw) => activity.toLowerCase().includes(kw.toLowerCase())),
      ),
    );
  }, [publicCatalogCompanions, activeMoodFilter]);

  // Derive the radar selection from the live filtered list (no hardcoded seed id).
  useEffect(() => {
    if (!radarSelectedId || !filteredCompanions.some((c) => c.id === radarSelectedId)) {
      setRadarSelectedId(filteredCompanions[0]?.id || '');
    }
  }, [filteredCompanions, radarSelectedId]);

  const handleBook = (slug: string): void => {
    if (!customerSession) {
      notify('info', '401 Login Required', 'Sign in with a verified 18+ Customer account first.');
      navigate('/login');
      return;
    }
    navigate(`/book/${slug}`);
  };

  return (
    <div className="space-y-6">
      <LivingMoodStrip onMoodSelect={setActiveMoodFilter} />
      <section className="rounded-[28px] verya-glass p-5 sm:p-7 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-pink-300/15 border border-pink-200/25 text-[#FFB3D1]">
            <Sparkles className="w-3.5 h-3.5 text-[#FF7EB6]" />
            {lang === 'HI'
              ? '18+ सत्यापित • केवल सार्वजनिक वाणिज्यिक स्थल'
              : '18+ Verified • Public Commercial Venues Only'}
          </span>
          {rankingConfig.enabled && (
            <Link
              to="/rankings"
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-white/[0.07] border border-pink-200/20 text-[#FFB3D1]"
            >
              <Award className="w-3.5 h-3.5 text-[#FF7EB6]" />
              Verified Rankings
            </Link>
          )}
        </div>

        <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#F8FAFC] leading-tight">
          {lang === 'HI'
            ? 'कॉफ़ी, कला और सिटी वॉक के लिए दिल्ली NCR के सत्यापित साथी'
            : 'Curated Delhi NCR Companionship for Coffee, Culture & City Walks'}
        </h1>
        <p className="text-xs sm:text-sm text-[#B8AEBF] max-w-2xl leading-relaxed">
          {lang === 'HI'
            ? 'सत्यापित सार्वजनिक मॉल, कैफ़े और कला दीर्घाओं में पारदर्शी मूल्य और सुरक्षा नियमों के साथ सत्र बुक करें।'
            : 'Book background-verified activity companions at vetted commercial plazas and cafes with transparent integer-paise pricing and moderated safety guardrails.'}
        </p>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="inline-flex p-1 rounded-full bg-[#09070D]/80 border border-pink-200/15">
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              className={`h-9 px-4 rounded-full text-xs font-bold transition-all ${
                viewMode === 'cards'
                  ? 'bg-gradient-to-r from-[#FF7EB6] to-[#FFB3D1] text-[#09070D]'
                  : 'text-[#B8AEBF]'
              }`}
            >
              Portrait Cards
            </button>
            <button
              type="button"
              onClick={() => setViewMode('radar')}
              className={`h-9 px-4 rounded-full text-xs font-bold flex items-center gap-1.5 transition-all ${
                viewMode === 'radar'
                  ? 'bg-gradient-to-r from-[#FF7EB6] to-[#FFB3D1] text-[#09070D]'
                  : 'text-[#B8AEBF]'
              }`}
            >
              <Radar className="w-3.5 h-3.5" />
              3D NCR Radar
            </button>
          </div>

          <Link
            to="/explore"
            className="h-10 px-4 rounded-full bg-white/[0.06] border border-pink-200/20 text-xs font-bold text-[#F8FAFC] flex items-center gap-1.5 hover:bg-white/10"
          >
            <Filter className="w-3.5 h-3.5 text-[#FF7EB6]" />
            Filter Directory ({filteredCompanions.length})
          </Link>
        </div>
      </section>

      {viewMode === 'radar' ? (
        <IsometricNcrRadar
          activeVenues={activeVenues}
          companions={filteredCompanions}
          selectedCompId={radarSelectedId}
          onSelectCompanion={setRadarSelectedId}
          onOpenProfile={(slug) => navigate(`/companions/${slug}`)}
          onStartBooking={(comp) => handleBook(comp.slug)}
        />
      ) : (
        <>
          {activeMoodFilter &&
          activeMoodFilter !== 'surprise_me' &&
          filteredCompanions.length === 0 ? (
            <section className="rounded-[28px] verya-glass p-5 sm:p-7 text-center space-y-3">
              <p className="text-xs text-[#B8AEBF]">
                No companions match the {MOOD_LABELS[activeMoodFilter]} mood right now.
              </p>
              <button
                type="button"
                onClick={() => setActiveMoodFilter(null)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-white/10 text-[11px] font-bold text-[#F8FAFC] hover:bg-white/10 transition-colors"
              >
                Show all
              </button>
            </section>
          ) : (
            <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredCompanions.map((comp) => (
                <CompanionPortraitCard
                  key={comp.id}
                  companion={comp}
                  shortlisted={shortlisted.includes(comp.id)}
                  onToggleShortlist={(id) =>
                    setShortlisted((prev) =>
                      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
                    )
                  }
                  onBook={(c) => handleBook(c.slug)}
                />
              ))}
            </section>
          )}
        </>
      )}
    </div>
  );
};
