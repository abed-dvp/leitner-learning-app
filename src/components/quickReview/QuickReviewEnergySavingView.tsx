import React from "react";
import type { Flashcard } from "../../types";
import { isCardOutputRTL } from "../../utils/cardLanguage";

export interface EnergySavingCardContent {
  word: string;
  primaryMeaning: string;
  example: string;
}

export interface EnergySavingDisplayState {
  isEnergySavingMode: boolean;
  isCheckpointPaused: boolean;
  isCompleted: boolean;
  hasSession: boolean;
}

/**
 * Resolves whether the full-viewport AMOLED Energy-Saving view should currently
 * replace the normal Quick Review interface.
 * Temporarily yields to the normal UI on periodic checkpoints and completion.
 */
export function shouldShowEnergySavingView(
  state: EnergySavingDisplayState
): boolean {
  return (
    state.isEnergySavingMode &&
    state.hasSession &&
    !state.isCompleted &&
    !state.isCheckpointPaused
  );
}

/**
 * Extracts only the three allowed pieces of existing flashcard data for کم مصرف mode:
 * 1. German vocabulary word or expression
 * 2. Persian primary meaning
 * 3. German present-tense example sentence
 */
export function extractEnergySavingCardContent(
  card: Pick<Flashcard, "canonicalForm" | "term" | "primaryMeaning" | "exampleFull"> | null | undefined
): EnergySavingCardContent {
  if (!card) {
    return { word: "", primaryMeaning: "", example: "" };
  }
  return {
    word: card.canonicalForm?.trim() || card.term?.trim() || "",
    primaryMeaning: (card.primaryMeaning || "").trim(),
    example: (card.exampleFull || "").trim(),
  };
}

export interface QuickReviewEnergySavingViewProps {
  card: Flashcard | null;
  exitLabel: string;
  isRTL: boolean;
  onExit: () => void;
}

/**
 * Lightweight AMOLED-friendly ("کم مصرف") Quick Review view.
 * Uses pure #000000 background and #FFFFFF text with zero gradients, shadows,
 * blurs, progress bars, or animations. Only the top exit button exits the mode.
 */
export const QuickReviewEnergySavingView: React.FC<QuickReviewEnergySavingViewProps> =
  React.memo(({ card, exitLabel, isRTL, onExit }) => {
    const { word, primaryMeaning, example } = extractEnergySavingCardContent(card);

    return (
      <div
        data-testid="quick-review-energy-saving-view"
        className={`bg-[#000000] text-[#FFFFFF] antialiased h-screen h-[100dvh] w-full flex flex-col overflow-hidden select-none ${
          isRTL ? "font-body-fa" : "font-sans"
        }`}
      >
        <header className="w-full max-w-[440px] mx-auto px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2 flex items-center justify-end shrink-0 bg-[#000000]">
          <button
            type="button"
            data-testid="energy-saving-exit-button"
            onClick={onExit}
            aria-label={exitLabel}
            className="min-h-[36px] px-3 rounded-lg bg-[#000000] text-[#FFFFFF] border border-white/25 text-[12px] font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <span
              aria-hidden="true"
              className="material-symbols-outlined text-[16px] text-[#FFFFFF]"
            >
              logout
            </span>
            <span>{exitLabel}</span>
          </button>
        </header>

        <main className="flex-1 min-h-0 w-full max-w-[520px] mx-auto px-6 pb-[max(2rem,env(safe-area-inset-bottom))] overflow-y-auto flex flex-col items-center justify-center">
          <div className="my-auto w-full flex flex-col items-center text-center gap-6 py-4">
            {word && (
              <h1
                dir="ltr"
                data-testid="energy-saving-word"
                className="w-full text-[30px] sm:text-[36px] font-bold leading-snug tracking-tight text-[#FFFFFF] break-words"
              >
                {word}
              </h1>
            )}

            {primaryMeaning && (
              <p
                dir={isCardOutputRTL(card) ? "rtl" : "ltr"}
                data-testid="energy-saving-meaning"
                className={`w-full text-[22px] sm:text-[26px] font-semibold leading-relaxed text-[#FFFFFF] ${
                  isCardOutputRTL(card) ? "font-body-fa" : "font-sans"
                } break-words`}
              >
                {primaryMeaning}
              </p>
            )}

            {example && (
              <p
                dir="ltr"
                data-testid="energy-saving-example"
                className="w-full text-[17px] sm:text-[19px] font-normal leading-relaxed text-[#FFFFFF] break-words"
              >
                {example}
              </p>
            )}
          </div>
        </main>
      </div>
    );
  });

QuickReviewEnergySavingView.displayName = "QuickReviewEnergySavingView";
