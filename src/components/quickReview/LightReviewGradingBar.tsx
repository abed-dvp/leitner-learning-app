import React from "react";
import type { LightReviewGradeAction } from "../../types";

export interface LightReviewGradingBarProps {
  box1Label: string;
  againTodayLabel: string;
  selectedChoice: LightReviewGradeAction | null;
  disabled?: boolean;
  onSelectBox1: () => void;
  onSelectAgainToday: () => void;
}

export const LightReviewGradingBar: React.FC<LightReviewGradingBarProps> = ({
  box1Label,
  againTodayLabel,
  selectedChoice,
  disabled = false,
  onSelectBox1,
  onSelectAgainToday,
}) => {
  const isBox1Selected = selectedChoice === "box1";
  const isAgainSelected = selectedChoice === "review_again_today";
  const isLocked = Boolean(disabled || selectedChoice !== null);

  return (
    <div
      data-testid="light-review-grading-bar"
      className="relative z-10 w-full max-w-[400px] mx-auto px-4 pt-2 pb-1 shrink-0"
    >
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          data-testid="light-review-box1-button"
          disabled={isLocked}
          aria-pressed={isBox1Selected}
          onClick={onSelectBox1}
          className={`min-h-[38px] px-2.5 rounded-[12px] border text-[12px] font-extrabold flex items-center justify-center gap-1.5 transition active:scale-[0.98] ${
            isBox1Selected
              ? "bg-rose-500 border-rose-500 text-white shadow-[0_4px_12px_rgba(244,63,94,0.28)]"
              : "bg-white/95 dark:bg-[#1A1F31] border-rose-200/80 dark:border-rose-500/35 text-rose-600 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-500/15"
          } ${isLocked && !isBox1Selected ? "opacity-45 cursor-not-allowed" : "cursor-pointer"}`}
        >
          <span aria-hidden="true" className="material-symbols-outlined text-[16px]">
            {isBox1Selected ? "check_circle" : "restart_alt"}
          </span>
          <span className="truncate">{box1Label}</span>
        </button>

        <button
          type="button"
          data-testid="light-review-again-today-button"
          disabled={isLocked}
          aria-pressed={isAgainSelected}
          onClick={onSelectAgainToday}
          className={`min-h-[38px] px-2.5 rounded-[12px] border text-[12px] font-extrabold flex items-center justify-center gap-1.5 transition active:scale-[0.98] ${
            isAgainSelected
              ? "bg-amber-500 border-amber-500 text-white shadow-[0_4px_12px_rgba(245,158,11,0.28)]"
              : "bg-white/95 dark:bg-[#1A1F31] border-amber-200/90 dark:border-amber-500/35 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-500/15"
          } ${isLocked && !isAgainSelected ? "opacity-45 cursor-not-allowed" : "cursor-pointer"}`}
        >
          <span aria-hidden="true" className="material-symbols-outlined text-[16px]">
            {isAgainSelected ? "check_circle" : "replay"}
          </span>
          <span className="truncate">{againTodayLabel}</span>
        </button>
      </div>
    </div>
  );
};
