import React from "react";
import type { LeitnerBoxNumber, LeitnerIntervals, StudyActionType } from "../../types";
import { useLanguage } from "../../context/LanguageContext";

interface StudyActionButtonsProps {
  currentBox: LeitnerBoxNumber;
  intervals: LeitnerIntervals;
  onAction: (action: StudyActionType) => void;
  disabled?: boolean;
}

export const StudyActionButtons: React.FC<StudyActionButtonsProps> = ({
  currentBox,
  intervals,
  onAction,
  disabled = false,
}) => {
  const { t, formatNumber, direction } = useLanguage();

  const neutralBtnClass =
    "min-h-[52px] flex flex-col items-center justify-center rounded-[14px] bg-white dark:bg-[#1A1F31] border border-slate-200/90 dark:border-[#2E354E] hover:border-indigo-300 dark:hover:border-[#5D4FE0] shadow-[0_4px_12px_rgba(15,23,42,0.04)] dark:shadow-[0_6px_16px_rgba(0,0,0,0.24)] transition-all duration-150 active:scale-[0.97] px-2 cursor-pointer disabled:opacity-50";
  const resetBtnClass =
    "min-h-[52px] flex flex-col items-center justify-center rounded-[14px] bg-rose-50/90 dark:bg-rose-950/30 border border-rose-200/80 dark:border-rose-500/30 hover:bg-rose-100/70 dark:hover:bg-rose-950/45 transition-all duration-150 active:scale-[0.97] px-1.5 cursor-pointer disabled:opacity-50";
  const primaryBtnClass =
    "min-h-[52px] flex flex-col items-center justify-center rounded-[14px] bg-gradient-to-r from-[#6E5EFB] to-[#5E4CF2] hover:from-[#7969FC] hover:to-[#6756F6] text-white border border-white/15 shadow-[0_6px_18px_rgba(94,76,242,0.38)] transition-all duration-150 active:scale-[0.97] px-2 cursor-pointer disabled:opacity-50";

  const renderActionContent = () => {
    // Box 1: 2 buttons (Again, Next to Box 2)
    if (currentBox === 1) {
      const box2Interval = intervals[2];
      return (
        <div className="grid grid-cols-2 gap-2.5" dir={direction}>
          {/* Action 1: Again */}
          <button
            type="button"
            disabled={disabled}
            onClick={() => onAction("again")}
            className={neutralBtnClass}
          >
            <span className="text-[13px] font-extrabold text-[#15192C] dark:text-white leading-tight">
              {t.studySession.actionAgain}
            </span>
            <span className="text-[10px] text-slate-500 dark:text-[#98A2BE] leading-tight mt-0.5 font-medium">
              {t.studySession.actionAgainSub}
            </span>
          </button>

          {/* Action 2: Next to Box 2 */}
          <button
            type="button"
            disabled={disabled}
            onClick={() => onAction("next")}
            className={primaryBtnClass}
          >
            <span className="text-[13px] font-extrabold text-white leading-tight">
              {t.studySession.actionNext}
            </span>
            <span className="text-[10px] text-white/85 leading-tight mt-0.5 font-semibold">
              {t.cardsLibrary.boxOption.replace("{box}", formatNumber(2))} ({formatNumber(box2Interval)} {t.common.days})
            </span>
          </button>
        </div>
      );
    }

    // Box 2-4: 3 buttons (Reset, Again, Next)
    if (currentBox >= 2 && currentBox <= 4) {
      const nextBox = (currentBox + 1) as LeitnerBoxNumber;
      const nextInterval = intervals[nextBox];

      return (
        <div className="grid grid-cols-3 gap-2" dir={direction}>
          {/* Action 1: Reset to Box 1 */}
          <button
            type="button"
            disabled={disabled}
            onClick={() => onAction("reset")}
            className={resetBtnClass}
          >
            <span className="text-[12.5px] font-extrabold text-rose-700 dark:text-rose-300 leading-tight">
              {t.studySession.actionReset}
            </span>
            <span className="text-[9.5px] text-rose-600/80 dark:text-rose-300/75 leading-tight mt-0.5 font-medium">
              {t.studySession.actionResetSub}
            </span>
          </button>

          {/* Action 2: Again */}
          <button
            type="button"
            disabled={disabled}
            onClick={() => onAction("again")}
            className={neutralBtnClass}
          >
            <span className="text-[12.5px] font-extrabold text-[#15192C] dark:text-white leading-tight">
              {t.studySession.actionAgain}
            </span>
            <span className="text-[9.5px] text-slate-500 dark:text-[#98A2BE] leading-tight mt-0.5 font-medium">
              {t.studySession.actionAgainSub}
            </span>
          </button>

          {/* Action 3: Next to next Box */}
          <button
            type="button"
            disabled={disabled}
            onClick={() => onAction("next")}
            className={primaryBtnClass}
          >
            <span className="text-[12.5px] font-extrabold text-white leading-tight">
              {t.studySession.actionNext}
            </span>
            <span className="text-[9.5px] text-white/85 leading-tight mt-0.5 font-semibold truncate max-w-full">
              {t.cardsLibrary.boxOption.replace("{box}", formatNumber(nextBox))} ({formatNumber(nextInterval)} {t.common.days})
            </span>
          </button>
        </div>
      );
    }

    // Box 5: 3 buttons (Reset, Again, Keep)
    const box5Interval = intervals[5];
    return (
      <div className="grid grid-cols-3 gap-2" dir={direction}>
        {/* Action 1: Reset */}
        <button
          type="button"
          disabled={disabled}
          onClick={() => onAction("reset")}
          className={resetBtnClass}
        >
          <span className="text-[12.5px] font-extrabold text-rose-700 dark:text-rose-300 leading-tight">
            {t.studySession.actionReset}
          </span>
          <span className="text-[9.5px] text-rose-600/80 dark:text-rose-300/75 leading-tight mt-0.5 font-medium">
            {t.studySession.actionResetSub}
          </span>
        </button>

        {/* Action 2: Again */}
        <button
          type="button"
          disabled={disabled}
          onClick={() => onAction("again")}
          className={neutralBtnClass}
        >
          <span className="text-[12.5px] font-extrabold text-[#15192C] dark:text-white leading-tight">
            {t.studySession.actionAgain}
          </span>
          <span className="text-[9.5px] text-slate-500 dark:text-[#98A2BE] leading-tight mt-0.5 font-medium">
            {t.studySession.actionAgainSub}
          </span>
        </button>

        {/* Action 3: Keep in Box 5 */}
        <button
          type="button"
          disabled={disabled}
          onClick={() => onAction("keep")}
          className={primaryBtnClass}
        >
          <span className="text-[12.5px] font-extrabold text-white leading-tight">
            {t.studySession.actionKeep}
          </span>
          <span className="text-[9.5px] text-white/85 leading-tight mt-0.5 font-semibold truncate max-w-full">
            {formatNumber(box5Interval)} {t.common.days}
          </span>
        </button>
      </div>
    );
  };

  return (
    <footer className="fixed bottom-0 inset-x-0 z-30 w-full bg-[#F5F6FC]/94 dark:bg-[#0D0F18]/94 backdrop-blur-md border-t border-slate-200/80 dark:border-[#252B40] pt-2.5 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
      <div className="w-full max-w-[400px] mx-auto px-4">
        {renderActionContent()}
      </div>
    </footer>
  );
};
