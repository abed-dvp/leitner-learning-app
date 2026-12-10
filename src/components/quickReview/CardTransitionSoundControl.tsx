import React from "react";
import type { CardTransitionSoundId } from "../../types";
import {
  CARD_TRANSITION_SOUND_OPTIONS,
  normalizeCardTransitionSound,
} from "../../utils/cardTransitionSound";

export interface CardTransitionSoundControlProps {
  label: string;
  previewAriaLabel: string;
  enabled: boolean;
  selectedSound: CardTransitionSoundId;
  isRTL?: boolean;
  onToggleEnabled: () => void;
  onSelectSound: (sound: CardTransitionSoundId) => void;
  onPreview: () => void;
}

export const CardTransitionSoundControl: React.FC<
  CardTransitionSoundControlProps
> = ({
  label,
  previewAriaLabel,
  enabled,
  selectedSound,
  isRTL = true,
  onToggleEnabled,
  onSelectSound,
  onPreview,
}) => {
  const safeSelected = normalizeCardTransitionSound(selectedSound);

  return (
    <div
      data-testid="card-transition-sound-control"
      className="pt-2.5 border-t border-slate-100 dark:border-[#262C42] space-y-2"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12px] font-bold text-[#15192C] dark:text-[#F4F6FF]">
          {label}
        </span>

        <button
          type="button"
          role="switch"
          data-testid="card-transition-sound-toggle"
          aria-label={label}
          aria-checked={enabled}
          onClick={onToggleEnabled}
          className={`w-10 h-5.5 rounded-full p-0.5 flex items-center transition-colors cursor-pointer shrink-0 ${
            enabled
              ? "bg-[#635BFF] dark:bg-[#6A5AE0]"
              : "bg-slate-300 dark:bg-[#343C58]"
          }`}
        >
          <div
            className={`w-4.5 h-4.5 rounded-full bg-white shadow-xs transform transition-transform ${
              enabled
                ? isRTL
                  ? "mr-auto"
                  : "ml-auto"
                : isRTL
                ? "ml-auto"
                : "mr-auto"
            }`}
          />
        </button>
      </div>

      {enabled && (
        <div className="flex items-center gap-1.5">
          <select
            data-testid="card-transition-sound-select"
            aria-label={label}
            dir="ltr"
            value={safeSelected}
            onChange={(e) =>
              onSelectSound(normalizeCardTransitionSound(e.target.value))
            }
            className="flex-1 h-8.5 px-2.5 rounded-[10px] bg-slate-50 dark:bg-[#141827] border border-slate-200/80 dark:border-[#2E354E] text-[12px] font-bold text-[#15192C] dark:text-white focus:border-[#635BFF] focus:outline-none cursor-pointer"
          >
            {CARD_TRANSITION_SOUND_OPTIONS.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            data-testid="card-transition-sound-preview"
            onClick={onPreview}
            aria-label={previewAriaLabel}
            title={previewAriaLabel}
            className="w-8.5 h-8.5 rounded-[10px] bg-[#ECE9FF] dark:bg-[#2F2466] text-[#5B4AF4] dark:text-[#A394FF] border border-indigo-200/70 dark:border-[#4D4199]/50 hover:bg-[#E1DCFF] dark:hover:bg-[#3A2D7C] flex items-center justify-center transition active:scale-95 cursor-pointer shrink-0"
          >
            <span
              aria-hidden="true"
              className="material-symbols-outlined text-[18px]"
            >
              play_arrow
            </span>
          </button>
        </div>
      )}
    </div>
  );
};
