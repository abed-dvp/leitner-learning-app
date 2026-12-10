import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  FlashcardService,
  type HomeStats,
} from "../services/FlashcardService";
import { LeitnerRibbon } from "../components/leitner/LeitnerRibbon";
import { useTheme } from "../context/ThemeContext";
import { useLanguage } from "../context/LanguageContext";
import { HeaderLanguageSelector } from "../components/common/HeaderLanguageSelector";

const EMPTY_HOME_STATS: HomeStats = {
  totalDue: 0,
  totalCards: 0,
  starredCount: 0,
  boxStats: [1, 2, 3, 4, 5].map((box) => ({
    box: box as 1 | 2 | 3 | 4 | 5,
    dueCount: 0,
    totalCount: 0,
    isCompletedToday: false,
    seenTodayCount: 0,
    todayTargetCount: 0,
  })),
};

/**
 * Crisp 3D stacked vocabulary-card illustration with graduation cap icon.
 * Positioned on the right side of the Today card without stretching card height.
 */
const HeroDeckIllustration: React.FC = () => {
  return (
    <div
      className="pointer-events-none select-none absolute right-2.5 sm:right-3.5 top-2.5 w-[118px] h-[118px] sm:w-[124px] sm:h-[124px] flex items-center justify-center"
      aria-hidden="true"
    >
      {/* Ambient purple glow behind cards */}
      <div className="absolute inset-2 rounded-full bg-[#8D7BFF]/30 blur-xl" />

      <svg
        viewBox="0 0 160 160"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-full overflow-visible drop-shadow-[0_12px_20px_rgba(12,8,38,0.45)]"
      >
        <defs>
          <linearGradient
            id="deckCardBack"
            x1="20"
            y1="40"
            x2="95"
            y2="135"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#4F3FB8" stopOpacity="0.65" />
            <stop offset="100%" stopColor="#2A206A" stopOpacity="0.45" />
          </linearGradient>

          <linearGradient
            id="deckCardMiddle"
            x1="35"
            y1="30"
            x2="110"
            y2="135"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#6A5AE0" stopOpacity="0.85" />
            <stop offset="100%" stopColor="#3B2D96" stopOpacity="0.75" />
          </linearGradient>

          <linearGradient
            id="deckCardFront"
            x1="55"
            y1="18"
            x2="135"
            y2="132"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#ABA2FF" />
            <stop offset="48%" stopColor="#7C6BF8" />
            <stop offset="100%" stopColor="#523FD9" />
          </linearGradient>

          <linearGradient
            id="deckCardFrontBorder"
            x1="60"
            y1="18"
            x2="132"
            y2="130"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#E0DCFF" stopOpacity="0.95" />
            <stop offset="55%" stopColor="#9C8FFF" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#5A47E0" stopOpacity="0.2" />
          </linearGradient>
        </defs>

        {/* Card 1 (Back-left fanned card) */}
        <g transform="rotate(-19 64 94)">
          <rect
            x="24"
            y="44"
            width="70"
            height="92"
            rx="14"
            fill="url(#deckCardBack)"
            stroke="#7B6CEB"
            strokeOpacity="0.35"
            strokeWidth="1.2"
          />
        </g>

        {/* Card 2 (Middle fanned card) */}
        <g transform="rotate(-6 78 86)">
          <rect
            x="40"
            y="34"
            width="74"
            height="96"
            rx="15"
            fill="url(#deckCardMiddle)"
            stroke="#9688FF"
            strokeOpacity="0.5"
            strokeWidth="1.3"
          />
        </g>

        {/* Card 3 (Front tilted main vocabulary card) */}
        <g transform="rotate(15 98 78)">
          <rect
            x="56"
            y="22"
            width="78"
            height="102"
            rx="16"
            fill="url(#deckCardFront)"
            stroke="url(#deckCardFrontBorder)"
            strokeWidth="1.8"
          />

          <rect
            x="61"
            y="27"
            width="68"
            height="34"
            rx="11"
            fill="#FFFFFF"
            fillOpacity="0.08"
          />

          {/* Graduation Cap (Mortarboard) Icon centered on Front Card */}
          <g transform="translate(95 73)">
            <path
              d="M0 -13L-19 -4L0 5L19 -4L0 -13Z"
              stroke="#ECE9FF"
              strokeWidth="2.3"
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="#FFFFFF"
              fillOpacity="0.08"
            />
            <path
              d="M-11 0.5V9.5C-11 12.8 -5.8 15.5 0 15.5C5.8 15.5 11 12.8 11 9.5V0.5"
              stroke="#ECE9FF"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M17.5 -3.2V10.5"
              stroke="#ECE9FF"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <circle cx="17.5" cy="11.5" r="1.6" fill="#ECE9FF" />
          </g>
        </g>
      </svg>
    </div>
  );
};

export const HomePage: React.FC = () => {
  const navigate = useNavigate();
  const { isDark, toggleTheme } = useTheme();
  const { t, formatNumber, isRTL } = useLanguage();
  const [stats, setStats] = useState<HomeStats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadData();

    const onActive = () => {
      loadData();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        loadData();
      }
    };

    window.addEventListener("focus", onActive);
    window.addEventListener("pageshow", onActive);
    window.addEventListener("leitner-data-sync", onActive);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("focus", onActive);
      window.removeEventListener("pageshow", onActive);
      window.removeEventListener("leitner-data-sync", onActive);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const homeStats = await FlashcardService.getHomeStats();
      setStats(homeStats);
    } catch (err) {
      console.error("Failed to load home stats:", err);
    } finally {
      setLoading(false);
    }
  };

  const handleBoxClick = (boxNumber: number) => {
    navigate(`/study/setup?box=${boxNumber}`);
  };

  const activeStats = stats ?? EMPTY_HOME_STATS;

  return (
    <div
      className={`min-h-screen bg-[#F5F6FC] dark:bg-[#0D0F18] text-[#15192C] dark:text-[#F3F4F8] antialiased pb-20 flex flex-col relative overflow-x-hidden ${
        isRTL ? "font-body-fa" : "font-sans"
      }`}
    >
      {/* Subtle Ambient Top Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-72 -z-10 bg-[radial-gradient(ellipse_at_top,_rgba(109,93,251,0.11),_transparent_70%)] dark:bg-[radial-gradient(ellipse_at_top,_rgba(92,74,228,0.16),_transparent_70%)]"
      />

      {/* Compact Top Header: Centered Brand Title & Output-Language/Theme Controls */}
      <header className="w-full max-w-[400px] mx-auto px-4 h-12 flex items-center justify-between relative shrink-0 z-30">
        <div className="w-[86px] h-9 shrink-0" aria-hidden="true" />

        <h1 className="text-[18.5px] font-extrabold text-[#15192C] dark:text-white tracking-tight leading-none select-none whitespace-nowrap">
          {t.common.appName}
        </h1>

        <div className="w-[86px] flex items-center justify-end gap-1 shrink-0">
          <HeaderLanguageSelector />

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={t.common.toggleTheme}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-600 dark:text-[#B0B8CE] hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-white/[0.06] active:scale-95 transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
          >
            {isDark ? (
              <svg
                width="21"
                height="21"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="4.2" />
                <path d="M12 2.5v2.2M12 19.3v2.2M4.93 4.93l1.56 1.56M17.51 17.51l1.56 1.56M2.5 12h2.2M19.3 12h2.2M4.93 19.07l1.56-1.56M17.51 6.49l1.56-1.56" />
              </svg>
            ) : (
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
              </svg>
            )}
          </button>
        </div>
      </header>

      {/* Main Content Stack — Balanced, Compact Rhythm */}
      <main className="w-full max-w-[400px] mx-auto px-4 pt-1 pb-4 flex flex-col gap-3.5">
        {loading && !stats ? (
          <div className="py-16 flex flex-col items-center justify-center gap-2.5">
            <div className="w-7 h-7 rounded-full border-2 border-[#6D5DFB] border-t-transparent animate-spin" />
            <span className="text-[12.5px] text-slate-500 dark:text-[#A4ACC2] font-medium">
              {t.home.loadingStats}
            </span>
          </div>
        ) : (
          <>
            {/* 1. Compact Rectangular Today Hero Card */}
            <section
              dir="ltr"
              className="relative overflow-hidden rounded-[22px] bg-gradient-to-br from-[#6251F6] via-[#4837CB] to-[#312396] dark:from-[#4B39A6] dark:via-[#291F64] dark:to-[#19153A] border border-[#8273FF]/45 dark:border-[#6857DE]/45 px-4.5 py-3.5 shadow-[0_12px_28px_-8px_rgba(79,70,229,0.32)] dark:shadow-[0_14px_30px_-8px_rgba(8,6,26,0.75)]"
            >
              {/* Soft inner curved glow on the right behind the illustration */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-10 -right-10 w-48 h-48 rounded-full bg-[radial-gradient(circle,_rgba(155,140,255,0.3)_0%,_transparent_70%)]"
              />

              {/* Right-side 3D Stacked Vocabulary-Card Illustration (Overlaid so it never stretches card height) */}
              <HeroDeckIllustration />

              {/* Left Column Stack: Title, Big Number, Subtitle, and Start Study Button */}
              <div className="relative z-10 flex flex-col items-start">
                <div
                  dir={isRTL ? "rtl" : "ltr"}
                  className="flex flex-col items-start pr-[118px]"
                >
                  <h2 className="text-[14.5px] font-bold text-white/95 tracking-tight leading-snug">
                    {t.home.today}
                  </h2>

                  <div
                    className={`text-[40px] sm:text-[42px] font-black text-white leading-none tabular-nums tracking-tight my-1 ${
                      isRTL ? "font-card-title-fa" : "font-sans"
                    }`}
                  >
                    {formatNumber(activeStats.totalDue)}
                  </div>

                  <p className="text-[12.5px] font-semibold text-white/85 leading-snug">
                    {t.home.cardsForReview}
                  </p>
                </div>

                {/* Prominent Start Study Button */}
                <button
                  type="button"
                  dir={isRTL ? "rtl" : "ltr"}
                  onClick={() => navigate("/study/setup")}
                  className="mt-2.5 w-[58%] min-w-[188px] h-[40px] px-5 rounded-[13px] bg-gradient-to-r from-[#6E5EFB] to-[#5E4CF2] hover:from-[#7969FC] hover:to-[#6756F6] text-white font-bold text-[14px] shadow-[0_6px_18px_rgba(94,76,242,0.45)] border border-white/15 flex items-center justify-center gap-2 active:scale-[0.98] transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
                >
                  <span>{t.home.startStudy}</span>
                  <svg
                    width="17"
                    height="17"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                    className={isRTL ? "" : "rotate-180"}
                  >
                    <path d="M19 12H5M12 19l-7-7 7-7" />
                  </svg>
                </button>
              </div>
            </section>

            {/* 2. Leitner Boxes Overview (5 Compact Cards) */}
            <LeitnerRibbon
              boxStats={activeStats.boxStats}
              onBoxClick={handleBoxClick}
            />

            {/* 3. Quick Review & Starred (Two Prominent Side-by-Side Horizontal Cards) */}
            <div className="grid grid-cols-2 gap-2.5">
              {/* Quick Review Card */}
              <button
                type="button"
                onClick={() => navigate("/quick-review/setup")}
                className="group w-full rounded-[18px] bg-white dark:bg-[#1C2134] border border-indigo-200/80 dark:border-[#343C58] px-3 py-2.5 h-[68px] shadow-[0_4px_14px_rgba(67,56,202,0.06)] dark:shadow-[0_6px_18px_rgba(0,0,0,0.32)] flex items-center justify-start gap-2.5 cursor-pointer hover:border-indigo-400 dark:hover:border-[#6C5CE7] active:scale-[0.98] transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
              >
                <div className="w-[42px] h-[42px] rounded-[13px] bg-[#ECE9FF] dark:bg-[#312966] border border-indigo-200/60 dark:border-[#4D4199]/50 text-[#5B4AF4] dark:text-[#A394FF] flex items-center justify-center shrink-0 shadow-2xs">
                  <svg
                    width="21"
                    height="21"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    <path d="M13.5 2L4.5 13.5H11.5L10.5 22L19.5 10.5H12.5L13.5 2Z" />
                  </svg>
                </div>

                <div
                  className={`flex items-center min-w-0 flex-1 ${
                    isRTL ? "text-right" : "text-left"
                  }`}
                >
                  <span className="text-[14.5px] font-extrabold text-[#15192C] dark:text-white leading-tight whitespace-nowrap truncate">
                    {t.home.quickReview}
                  </span>
                </div>
              </button>

              {/* Starred Cards Card */}
              <button
                type="button"
                onClick={() => navigate("/quick-review/setup?source=starred")}
                className="group w-full rounded-[18px] bg-white dark:bg-[#1C2134] border border-indigo-200/80 dark:border-[#343C58] px-3 py-2.5 h-[68px] shadow-[0_4px_14px_rgba(67,56,202,0.06)] dark:shadow-[0_6px_18px_rgba(0,0,0,0.32)] flex items-center justify-start gap-2.5 cursor-pointer hover:border-amber-400/80 dark:hover:border-amber-500/60 active:scale-[0.98] transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/50"
              >
                <div className="w-[42px] h-[42px] rounded-[13px] bg-amber-50 dark:bg-[#3D3022] border border-amber-200/70 dark:border-amber-500/25 text-[#F59E0B] dark:text-[#FBBF24] flex items-center justify-center shrink-0 shadow-2xs">
                  <svg
                    width="22"
                    height="22"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    <path d="M12 2.6l2.83 5.73 6.33.92-4.58 4.46 1.08 6.3L12 17.03 6.34 20.01l1.08-6.3-4.58-4.46 6.33-.92L12 2.6z" />
                  </svg>
                </div>

                <div
                  className={`flex flex-col justify-center gap-0.5 min-w-0 flex-1 ${
                    isRTL ? "text-right" : "text-left"
                  }`}
                >
                  <span className="text-[14.5px] font-extrabold text-[#15192C] dark:text-white leading-tight whitespace-nowrap">
                    {t.home.starredCardsTitle}
                  </span>
                  <span className="text-[11.5px] text-slate-500 dark:text-[#B0B8D0] font-medium leading-tight tabular-nums truncate">
                    {formatNumber(activeStats.starredCount)}{" "}
                    {isRTL || activeStats.starredCount === 1
                      ? t.common.card
                      : t.common.cards.toLowerCase()}
                  </span>
                </div>
              </button>
            </div>

            {/* 4. Grouped Add Actions Panel (2 Balanced Rows) */}
            <section className="rounded-[20px] bg-white dark:bg-[#1A1F31] border border-slate-200/90 dark:border-[#2E354E] shadow-[0_6px_18px_rgba(15,23,42,0.04)] dark:shadow-[0_10px_24px_rgba(0,0,0,0.28)] overflow-hidden">
              {/* Row 1: Add New Word */}
              <button
                type="button"
                onClick={() => navigate("/add")}
                className="w-full px-3.5 h-[54px] flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-white/[0.03] active:bg-slate-100 dark:active:bg-white/[0.05] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-[38px] h-[38px] rounded-[11px] bg-[#ECE9FF] dark:bg-[#2F2466] text-[#5B4AF4] dark:text-[#9E8FFF] flex items-center justify-center shrink-0">
                    <svg
                      width="19"
                      height="19"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M12 5v14M5 12h14" />
                    </svg>
                  </div>
                  <span
                    className={`text-[14px] font-extrabold text-[#15192C] dark:text-white truncate ${
                      isRTL ? "text-right" : "text-left"
                    }`}
                  >
                    {t.home.addNewWord}
                  </span>
                </div>

                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                  className={`text-slate-400 dark:text-[#9CA4BC] shrink-0 ${
                    isRTL ? "" : "rotate-180"
                  }`}
                >
                  <path d="M15 18l-6-6 6-6" />
                </svg>
              </button>

              <div className="h-px bg-slate-100 dark:bg-[#282F45] mx-3.5" />

              {/* Row 2: Real-Life Situations */}
              <button
                type="button"
                onClick={() => navigate("/situations")}
                className="w-full px-3.5 h-[54px] flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-white/[0.03] active:bg-slate-100 dark:active:bg-white/[0.05] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-[38px] h-[38px] rounded-[11px] bg-[#ECE9FF] dark:bg-[#2F2466] text-[#5B4AF4] dark:text-[#9E8FFF] flex items-center justify-center shrink-0">
                    <svg
                      width="19"
                      height="19"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.1"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5c-1.3 0-2.53-.33-3.6-.92L4 19.5l1.45-4.35A7.46 7.46 0 0 1 4.5 11.5 7.5 7.5 0 0 1 12 4h.5A7.5 7.5 0 0 1 20 11.5Z" />
                    </svg>
                  </div>
                  <span
                    className={`text-[14px] font-extrabold text-[#15192C] dark:text-white truncate ${
                      isRTL ? "text-right" : "text-left"
                    }`}
                  >
                    {t.home.realLifeSituationsTitle}
                  </span>
                </div>

                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                  className={`text-slate-400 dark:text-[#9CA4BC] shrink-0 ${
                    isRTL ? "" : "rotate-180"
                  }`}
                >
                  <path d="M15 18l-6-6 6-6" />
                </svg>
              </button>
            </section>
          </>
        )}
      </main>
    </div>
  );
};
