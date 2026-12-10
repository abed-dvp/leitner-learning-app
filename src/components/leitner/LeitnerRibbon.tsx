import React from "react";
import type { BoxStat } from "../../services/FlashcardService";
import { useLanguage } from "../../context/LanguageContext";

interface LeitnerRibbonProps {
  boxStats: BoxStat[];
  onBoxClick?: (boxNumber: number) => void;
}

export const LeitnerRibbon: React.FC<LeitnerRibbonProps> = ({
  boxStats,
  onBoxClick,
}) => {
  const { t, formatNumber, isRTL } = useLanguage();

  return (
    <section className="flex flex-col gap-2" aria-label={t.home.leitnerBoxes}>
      {/* Section Header */}
      <div className="flex items-center gap-1.5 px-0.5">
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className="text-[#6352F5] dark:text-[#8E7DFF] shrink-0"
        >
          <path
            d="M12 3L3 8.2L12 13.4L21 8.2L12 3Z"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M3 13.8L12 19L21 13.8"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <h3 className="text-[14.5px] font-extrabold text-[#15192C] dark:text-white tracking-tight leading-none">
          {t.home.leitnerBoxes}
        </h3>
      </div>

      {/* 5 Compact Leitner Box Cards */}
      <div className="grid grid-cols-5 gap-2">
        {boxStats.map((stat) => {
          const isBoxOne = stat.box === 1;
          const displayCount = stat.dueCount;

          const computedPct = stat.isCompletedToday
            ? 100
            : stat.totalCount > 0 && stat.dueCount > 0
            ? Math.min(
                100,
                Math.max(20, Math.round((stat.dueCount / stat.totalCount) * 100))
              )
            : stat.dueCount > 0
            ? 100
            : 0;

          const numberColorClass = stat.isCompletedToday
            ? "text-[#16A34A] dark:text-[#55F268]"
            : isBoxOne
            ? "text-[#4B3AD1] dark:text-[#D5CEFF]"
            : "text-[#5B4AF4] dark:text-[#9E8DFF]";

          return (
            <button
              key={stat.box}
              type="button"
              data-testid={`leitner-box-${stat.box}`}
              data-due-count={stat.dueCount}
              data-total-count={stat.totalCount}
              onClick={() => onBoxClick?.(stat.box)}
              className={`group relative rounded-[16px] py-2 px-1 text-center h-[86px] flex flex-col items-center justify-between transition-all duration-150 cursor-pointer active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 ${
                isBoxOne
                  ? "bg-gradient-to-b from-[#F1EFFF] to-[#E5E1FF] dark:from-[#2C245C] dark:to-[#1D183D] border-[1.75px] border-[#6352F5] dark:border-[#7F6DFF] shadow-[0_4px_14px_rgba(99,82,245,0.16)] dark:shadow-[0_0_16px_rgba(127,109,255,0.28)]"
                  : "bg-white dark:bg-[#1A1F31] border border-slate-200/90 dark:border-[#2C334A] shadow-[0_2px_8px_rgba(15,23,42,0.03)] dark:shadow-none hover:border-indigo-300 dark:hover:border-[#5D50D6]/60"
              }`}
            >
              {/* Top: Box Label */}
              <span
                className={`text-[11px] font-semibold leading-none whitespace-nowrap ${
                  isBoxOne
                    ? "text-[#3F2FC2] dark:text-[#E2DDFF]"
                    : "text-slate-500 dark:text-[#B8C0D8]"
                }`}
              >
                {t.common.box} {formatNumber(stat.box)}
              </span>

              {/* Middle: Due Count & "کارت" Subtitle */}
              <div className="flex flex-col items-center gap-0.5">
                <span
                  data-testid={`leitner-box-${stat.box}-due`}
                  className={`block text-[20px] font-extrabold leading-none tabular-nums tracking-tight ${
                    isRTL ? "font-card-title-fa" : "font-sans"
                  } ${numberColorClass}`}
                >
                  {formatNumber(displayCount)}
                </span>
                <span className="block text-[10px] text-slate-500 dark:text-[#9DA6BE] font-medium leading-none whitespace-nowrap">
                  {t.common.card}
                </span>
              </div>

              {/* Bottom: Subtle Progress Bar */}
              <div className="w-[80%] h-[3.5px] bg-slate-200/90 dark:bg-[#31384E] rounded-full overflow-hidden flex justify-start">
                <div
                  className="h-full rounded-full bg-gradient-to-l from-[#A396FF] to-[#7B68FF] transition-all duration-200"
                  style={{ width: `${computedPct}%` }}
                />
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
};
