import React, { useState } from "react";
import type { LeitnerBoxNumber, LeitnerIntervals } from "../../types";
import { useLanguage } from "../../context/LanguageContext";

interface ChangeBoxDialogProps {
  currentBox: LeitnerBoxNumber;
  intervals: LeitnerIntervals;
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (destinationBox: LeitnerBoxNumber) => void;
}

export const ChangeBoxDialog: React.FC<ChangeBoxDialogProps> = ({
  currentBox,
  intervals,
  isOpen,
  onClose,
  onConfirm,
}) => {
  const { t, formatNumber, direction, isRTL } = useLanguage();
  const [selectedBox, setSelectedBox] = useState<LeitnerBoxNumber>(currentBox);

  if (!isOpen) return null;

  const boxes: LeitnerBoxNumber[] = [1, 2, 3, 4, 5];
  const destinationInterval = intervals[selectedBox];

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-150">
      <div
        className="w-full max-w-card bg-surface-container-lowest rounded-3xl p-5 border border-outline-variant/40 shadow-2xl space-y-4 animate-in slide-in-from-bottom-4 duration-200"
        dir={direction}
      >
        <div className="flex items-center justify-between border-b border-outline-variant/30 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
              <span className="material-symbols-outlined text-[20px]">swap_horiz</span>
            </div>
            <div>
              <h3 className={`text-[17px] font-bold text-on-surface ${isRTL ? "font-card-title-fa" : "font-sans"}`}>
                {t.cardsLibrary.changeBoxTitle}
              </h3>
              <p className="text-xs text-secondary">
                {t.cardsLibrary.currentBoxNotice.replace("{box}", formatNumber(currentBox))}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.close}
            className="w-8 h-8 rounded-full flex items-center justify-center text-secondary hover:text-on-surface hover:bg-surface-container-low transition"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        {/* Box Selection Buttons */}
        <div className="grid grid-cols-5 gap-2 pt-1">
          {boxes.map((boxNum) => {
            const isSelected = selectedBox === boxNum;
            const isCurrent = currentBox === boxNum;

            return (
              <button
                key={boxNum}
                type="button"
                onClick={() => setSelectedBox(boxNum)}
                className={`h-14 rounded-2xl flex flex-col items-center justify-center gap-0.5 border transition-all active:scale-95 cursor-pointer ${
                  isSelected
                    ? "bg-primary-container text-on-primary border-primary shadow-md font-bold"
                    : "bg-surface-container-low/70 text-on-surface border-outline-variant/40 hover:bg-surface-container font-medium"
                }`}
              >
                <span className="text-[10px] text-opacity-80 leading-none">
                  {isCurrent ? t.cardDetail.currentBox : t.common.box}
                </span>
                <span className={`text-[18px] leading-tight ${isRTL ? "font-card-title-fa" : "font-sans font-bold"}`}>
                  {formatNumber(boxNum)}
                </span>
              </button>
            );
          })}
        </div>

        {/* Dynamic Consequence Indicator */}
        <div className="p-3 bg-surface-container-low rounded-xl border border-outline-variant/30 text-center">
          <p className="text-[13px] text-primary-container font-bold">
            {t.common.daysRemaining.replace("{count}", formatNumber(destinationInterval))}
          </p>
          <p className="text-[11px] text-secondary mt-0.5">
            {t.cardsLibrary.boxOption.replace("{box}", formatNumber(selectedBox))}
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => onConfirm(selectedBox)}
            className="flex-1 h-11 rounded-xl bg-primary-container text-on-primary text-[14px] font-bold shadow-md hover:bg-primary transition active:scale-95 cursor-pointer"
          >
            {t.cardsLibrary.moveToBox.replace("{box}", formatNumber(selectedBox))}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 h-11 rounded-xl bg-surface-container-low text-on-surface border border-outline-variant/40 font-medium text-[13px] hover:bg-surface-container transition cursor-pointer"
          >
            {t.common.cancel}
          </button>
        </div>
      </div>
    </div>
  );
};
