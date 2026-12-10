import React from "react";
import type { Translations } from "../../locales/types";
import type { StarRating } from "../../types";
import type { CheckpointAutoContinueController } from "../../utils/checkpointAutoContinue";
import { CheckpointAutoContinueCountdown } from "./CheckpointAutoContinueCountdown";

export interface CheckpointGroupCardItem {
  id: string;
  label: string;
  stars?: StarRating;
}

/**
 * Computes the next star rating when clicking either the single-star (1) or
 * double-star (2) button for a card in the checkpoint list.
 * Clicking the already-active rating clears it back to 0; clicking the other
 * rating switches directly to it in a single tap.
 */
export function toggleCheckpointCardStarRating(
  currentStars: StarRating | number | undefined,
  targetStars: 1 | 2
): StarRating {
  const normalized: StarRating =
    currentStars === 2 ? 2 : currentStars === 1 ? 1 : 0;
  return normalized === targetStars ? 0 : targetStars;
}

export interface QuickReviewCheckpointPanelProps {
  t: Translations;
  isRTL: boolean;
  formatNumber: (n: number) => string;
  completedUniqueCount: number;
  totalCards: number;
  loopCycle?: number;
  repeatPassCount: number;
  lastRepeatMode?: "group" | "selected";
  lastRepeatCount: number;
  groupCards: CheckpointGroupCardItem[];
  selectedCardIds: string[];
  onToggleCard: (cardId: string) => void;
  onSetCardStars?: (cardId: string, targetStars: 1 | 2) => void;
  onUserActivity?: () => void;
  autoContinueController?: CheckpointAutoContinueController | null;
  autoContinueEnabled?: boolean;
  onContinue: () => void;
  onRepeatCurrentGroup: () => void;
  onReviewSelected: () => void;
}

export const QuickReviewCheckpointPanel: React.FC<QuickReviewCheckpointPanelProps> = ({
  t,
  isRTL,
  formatNumber,
  completedUniqueCount,
  totalCards,
  loopCycle = 1,
  repeatPassCount,
  lastRepeatMode,
  lastRepeatCount,
  groupCards,
  selectedCardIds,
  onToggleCard,
  onSetCardStars,
  onUserActivity,
  autoContinueController = null,
  autoContinueEnabled = false,
  onContinue,
  onRepeatCurrentGroup,
  onReviewSelected,
}) => {
  const selectedSet = new Set(selectedCardIds);
  const selectedCount = groupCards.filter((c) => selectedSet.has(c.id)).length;
  const repeatFinishedNote =
    repeatPassCount > 0
      ? (lastRepeatMode === "selected"
          ? t.quickReview.periodicPauseRepeatSelectedFinishedNote
          : t.quickReview.periodicPauseRepeatFinishedNote
        ).replace(/\{count\}/g, formatNumber(lastRepeatCount))
      : null;

  return (
    <main className="relative z-10 w-full max-w-[400px] mx-auto px-4 flex-1 min-h-0 flex flex-col justify-center py-3">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t.quickReview.periodicPauseCheckpointTitle}
        data-testid="periodic-pause-checkpoint"
        onPointerDown={onUserActivity}
        onKeyDown={onUserActivity}
        className="w-full max-h-full bg-white dark:bg-[#1A1F31] rounded-[22px] p-4 sm:p-5 border border-slate-200/90 dark:border-[#2E354E] shadow-[0_8px_24px_rgba(15,23,42,0.05)] dark:shadow-[0_14px_30px_rgba(0,0,0,0.34)] flex flex-col gap-3.5 overflow-hidden animate-in fade-in duration-150"
      >
        {/* 1. Periodic Pause Heading & Session Progress */}
        <div
          data-testid="checkpoint-header"
          className="shrink-0 flex flex-col items-center text-center gap-1.5"
        >
          <div className="flex items-center justify-center gap-2">
            <div className="w-9 h-9 rounded-[12px] bg-[#ECE9FF] dark:bg-[#2F2466] border border-indigo-200/70 dark:border-[#4D4199]/50 text-[#5B4AF4] dark:text-[#A394FF] flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[21px]">
                pause_circle
              </span>
            </div>
            <h2
              className={`text-[16px] font-extrabold text-[#15192C] dark:text-white ${
                isRTL ? "font-card-title-fa" : "font-sans"
              }`}
            >
              {t.quickReview.periodicPauseCheckpointTitle}
            </h2>
          </div>

          <div className="flex items-center justify-center flex-wrap gap-1.5">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#F5F6FC] dark:bg-[#141826] border border-slate-200/80 dark:border-[#282F45] text-[11px] font-bold text-slate-600 dark:text-[#B8C0D6] tabular-nums">
              <span>
                {t.quickReview.periodicPauseProgressBadge
                  .replace("{done}", formatNumber(completedUniqueCount))
                  .replace("{total}", formatNumber(totalCards))}
              </span>
            </div>

            {loopCycle > 1 && (
              <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#ECE9FF] dark:bg-[#2F2466] border border-indigo-200/70 dark:border-[#4D4199]/50 text-[10.5px] font-bold text-[#5B4AF4] dark:text-[#A394FF] tabular-nums">
                <span className="material-symbols-outlined text-[13px]">
                  all_inclusive
                </span>
                <span>
                  {t.quickReview.loopCycleBadge.replace(
                    "{cycle}",
                    formatNumber(loopCycle)
                  )}
                </span>
              </div>
            )}
          </div>

          {repeatFinishedNote && (
            <p className="text-[11.5px] font-bold text-[#5B4AF4] dark:text-[#A394FF]">
              {repeatFinishedNote}
            </p>
          )}
        </div>

        {/* Auto-Continue Countdown (isolated leaf component, below heading & above actions) */}
        <CheckpointAutoContinueCountdown
          controller={autoContinueController}
          enabled={autoContinueEnabled}
          label={t.quickReview.periodicPauseAutoContinueCountdownLabel}
          resumingLabel={t.quickReview.periodicPauseAutoContinueResuming}
          formatNumber={formatNumber}
          isRTL={isRTL}
        />

        {/* 2. Three Action Buttons (ALWAYS ABOVE the card list) */}
        <div
          data-testid="checkpoint-actions"
          className="shrink-0 flex flex-col gap-2"
        >
          {/* Continue Review */}
          <button
            type="button"
            data-testid="checkpoint-continue-btn"
            onClick={onContinue}
            className="w-full h-10.5 rounded-[13px] bg-gradient-to-r from-[#6E5EFB] to-[#5E4CF2] hover:from-[#7969FC] hover:to-[#6756F6] text-white font-extrabold text-[13.5px] shadow-[0_6px_18px_rgba(94,76,242,0.34)] border border-white/15 transition active:scale-[0.98] cursor-pointer flex items-center justify-center gap-1.5"
          >
            <span>{t.quickReview.periodicPauseContinue}</span>
            <span
              className={`material-symbols-outlined text-[18px] ${
                isRTL ? "rotate-180" : ""
              }`}
            >
              arrow_forward
            </span>
          </button>

          {/* Repeat Current Cards */}
          <button
            type="button"
            data-testid="checkpoint-repeat-current-btn"
            onClick={onRepeatCurrentGroup}
            className="w-full h-10 rounded-[13px] bg-[#F5F6FC] dark:bg-[#141826] border border-slate-200/90 dark:border-[#2E354E] text-[#15192C] dark:text-white font-bold text-[13px] hover:border-indigo-300 dark:hover:border-[#5D4FE0] transition active:scale-[0.98] cursor-pointer flex items-center justify-center gap-1.5"
          >
            <span className="material-symbols-outlined text-[17px] text-[#5B4AF4] dark:text-[#A394FF]">
              replay
            </span>
            <span>{t.quickReview.periodicPauseRepeatCurrent}</span>
          </button>

          {/* Review Selected Cards (N) */}
          <button
            type="button"
            data-testid="checkpoint-review-selected-btn"
            disabled={selectedCount === 0}
            onClick={onReviewSelected}
            className={`w-full h-10 rounded-[13px] font-bold text-[13px] transition active:scale-[0.98] flex items-center justify-center gap-1.5 border ${
              selectedCount > 0
                ? "bg-[#ECE9FF] dark:bg-[#2F2466] border-indigo-300/80 dark:border-[#5D4FE0]/70 text-[#4F3EE8] dark:text-[#C5BAFF] hover:bg-[#E2DCFF] dark:hover:bg-[#3A2D7C] cursor-pointer"
                : "bg-slate-100/80 dark:bg-[#141826]/70 border-slate-200/70 dark:border-[#262C42] text-slate-400 dark:text-[#66708A] cursor-not-allowed opacity-70"
            }`}
          >
            <span className="material-symbols-outlined text-[17px]">
              checklist
            </span>
            <span>
              {t.quickReview.periodicPauseReviewSelected.replace(
                "{count}",
                formatNumber(selectedCount)
              )}
            </span>
          </button>
        </div>

        {/* 3. Selectable List of Cards from the Current Group with Star / Double-Star Actions */}
        <div
          data-testid="checkpoint-group-list"
          className="flex-1 min-h-0 flex flex-col border-t border-slate-100 dark:border-[#262C42] pt-3"
        >
          <div className="shrink-0 flex items-center justify-between gap-2 mb-2 px-0.5">
            <h3
              className={`text-[12px] font-extrabold text-slate-600 dark:text-[#B8C0D6] ${
                isRTL ? "font-card-title-fa" : "font-sans"
              }`}
            >
              {t.quickReview.periodicPauseCardsInGroup}
            </h3>
            <span className="text-[11px] font-bold text-slate-400 dark:text-[#8E97B2] tabular-nums">
              {selectedCount > 0
                ? `${formatNumber(selectedCount)} / ${formatNumber(groupCards.length)}`
                : formatNumber(groupCards.length)}
            </span>
          </div>

          <div
            onScroll={onUserActivity}
            className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain space-y-1.5 pe-0.5"
          >
            {groupCards.map((item) => {
              const isSelected = selectedSet.has(item.id);
              const stars: StarRating =
                item.stars === 2 ? 2 : item.stars === 1 ? 1 : 0;
              const isSingleStarred = stars === 1;
              const isDoubleStarred = stars === 2;

              return (
                <div
                  key={item.id}
                  data-testid={`checkpoint-card-item-${item.id}`}
                  className={`w-full min-h-[42px] px-2.5 py-1.5 rounded-[12px] border flex items-center justify-between gap-2 transition-colors ${
                    isSelected
                      ? "bg-[#F0EEFF] dark:bg-[#292154] border-[#635BFF]/45 dark:border-[#7B6CF6]/65 text-[#15192C] dark:text-white"
                      : "bg-[#F7F8FC] dark:bg-[#141826] border-slate-200/80 dark:border-[#262D44] text-slate-700 dark:text-[#D5DCF0] hover:border-indigo-300/70 dark:hover:border-[#49537A]"
                  }`}
                >
                  {/* Selection toggle area (word + checkbox) */}
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={isSelected}
                    data-testid={`checkpoint-card-row-${item.id}`}
                    onClick={() => onToggleCard(item.id)}
                    className="flex-1 min-w-0 py-0.5 flex items-center gap-2 text-left cursor-pointer active:scale-[0.99]"
                  >
                    <span
                      aria-hidden="true"
                      className={`w-5 h-5 rounded-[7px] flex items-center justify-center shrink-0 border transition-colors ${
                        isSelected
                          ? "bg-[#635BFF] dark:bg-[#7465FF] border-[#635BFF] dark:border-[#7465FF] text-white"
                          : "bg-white dark:bg-[#1B2135] border-slate-300 dark:border-[#3A4362] text-transparent"
                      }`}
                    >
                      <span className="material-symbols-outlined text-[14px] font-bold">
                        check
                      </span>
                    </span>
                    <span
                      dir="ltr"
                      className="flex-1 min-w-0 text-left text-[13px] font-semibold leading-snug truncate font-sans"
                    >
                      {item.label}
                    </span>
                  </button>

                  {/* Direct Star & Double-Star actions (independent of selection) */}
                  <div
                    className="flex items-center gap-1 shrink-0"
                    data-testid={`checkpoint-card-stars-${item.id}`}
                  >
                    <button
                      type="button"
                      data-testid={`checkpoint-card-star-${item.id}`}
                      aria-pressed={isSingleStarred}
                      aria-label={`${t.quickReview.starRating} (1)`}
                      title={`${t.quickReview.starRating} ★`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSetCardStars?.(item.id, 1);
                      }}
                      className={`h-7 w-7 rounded-[8px] border flex items-center justify-center transition-colors active:scale-95 cursor-pointer ${
                        isSingleStarred
                          ? "bg-amber-400/15 border-amber-400/50 text-amber-400"
                          : "bg-transparent border-transparent text-slate-400/75 dark:text-[#7E87A3] hover:text-amber-400 hover:bg-slate-200/50 dark:hover:bg-white/[0.06]"
                      }`}
                    >
                      <span
                        className="material-symbols-outlined text-[16px]"
                        style={
                          isSingleStarred
                            ? { fontVariationSettings: "'FILL' 1" }
                            : undefined
                        }
                      >
                        star
                      </span>
                    </button>

                    <button
                      type="button"
                      data-testid={`checkpoint-card-double-star-${item.id}`}
                      aria-pressed={isDoubleStarred}
                      aria-label={`${t.quickReview.sourceTwoStars}`}
                      title={`${t.quickReview.sourceTwoStars} ★★`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSetCardStars?.(item.id, 2);
                      }}
                      className={`h-7 px-1.5 rounded-[8px] border flex items-center justify-center transition-colors active:scale-95 cursor-pointer ${
                        isDoubleStarred
                          ? "bg-amber-400/18 border-amber-400/55 text-amber-400"
                          : "bg-transparent border-transparent text-slate-400/75 dark:text-[#7E87A3] hover:text-amber-400 hover:bg-slate-200/50 dark:hover:bg-white/[0.06]"
                      }`}
                    >
                      <span className="flex items-center -space-x-1.5">
                        <span
                          className="material-symbols-outlined text-[14px]"
                          style={
                            isDoubleStarred
                              ? { fontVariationSettings: "'FILL' 1" }
                              : undefined
                          }
                        >
                          star
                        </span>
                        <span
                          className="material-symbols-outlined text-[14px]"
                          style={
                            isDoubleStarred
                              ? { fontVariationSettings: "'FILL' 1" }
                              : undefined
                          }
                        >
                          star
                        </span>
                      </span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </main>
  );
};
