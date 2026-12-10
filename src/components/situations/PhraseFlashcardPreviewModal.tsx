import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { SituationFlashcardPreview } from "../../types";
import { useLanguage } from "../../context/LanguageContext";
import { AudioButton } from "../common/AudioButton";
import { isCardOutputRTL } from "../../utils/cardLanguage";

interface PhraseFlashcardPreviewModalProps {
  isOpen: boolean;
  loading: boolean;
  error: string | null;
  previews: SituationFlashcardPreview[];
  saving: boolean;
  savedCount: number | null;
  onClose: () => void;
  onRetry: () => void;
  onConfirmSave: (approvedPreviews: SituationFlashcardPreview[]) => Promise<void>;
}

export const PhraseFlashcardPreviewModal: React.FC<PhraseFlashcardPreviewModalProps> = ({
  isOpen,
  loading,
  error,
  previews,
  saving,
  savedCount,
  onClose,
  onRetry,
  onConfirmSave,
}) => {
  const navigate = useNavigate();
  const { t, isRTL, formatNumber } = useLanguage();
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (previews.length > 0) {
      setCheckedIds(new Set(previews.map((p) => p.expressionId)));
    }
  }, [previews]);

  if (!isOpen) return null;

  const toggleItem = (expressionId: string) => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(expressionId)) {
        next.delete(expressionId);
      } else {
        next.add(expressionId);
      }
      return next;
    });
  };

  const approvedPreviews = previews.filter((p) => checkedIds.has(p.expressionId));

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t.situations.previewModalTitle}
    >
      <div className="w-full max-w-[420px] max-h-[88vh] bg-surface rounded-t-3xl sm:rounded-3xl border border-outline-variant/30 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-outline-variant/25 flex items-center justify-between gap-2 bg-surface-container-lowest">
          <div className={`min-w-0 ${isRTL ? "text-right" : "text-left"}`}>
            <h3 className="text-[15px] font-bold text-on-surface leading-snug">
              {savedCount !== null
                ? t.situations.previewSuccessTitle
                : t.situations.previewModalTitle}
            </h3>
            {savedCount === null && (
              <p className="text-[11px] text-secondary mt-0.5 leading-snug">
                {t.situations.previewModalSubtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label={t.common.close}
            className="w-8 h-8 rounded-full flex items-center justify-center text-secondary hover:text-on-surface hover:bg-surface-container transition cursor-pointer shrink-0"
          >
            <span className="material-symbols-outlined text-[19px]">close</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center text-center gap-3">
              <div className="w-9 h-9 rounded-full border-2 border-primary border-t-transparent animate-spin" />
              <p className="text-[13px] font-semibold text-on-surface">
                {t.situations.preparingPreview}
              </p>
            </div>
          ) : error ? (
            <div className="py-6 space-y-3">
              <div className="p-3.5 rounded-2xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/40 text-red-700 dark:text-red-300 text-[12px] leading-relaxed">
                <p className="font-bold mb-1 flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-[16px]">error</span>
                  <span>{t.common.error}</span>
                </p>
                <p>{error}</p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={onRetry}
                  className="flex-1 h-9.5 rounded-xl bg-primary-container text-on-primary text-[12.5px] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[16px]">refresh</span>
                  <span>{t.common.retry}</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 h-9.5 rounded-xl border border-outline-variant/50 text-secondary text-[12.5px] font-semibold cursor-pointer"
                >
                  {t.common.cancel}
                </button>
              </div>
            </div>
          ) : savedCount !== null ? (
            <div className="py-6 flex flex-col items-center text-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center">
                <span className="material-symbols-outlined text-[28px]">check_circle</span>
              </div>
              <div className="space-y-1">
                <p className="text-[14px] font-bold text-on-surface">
                  {t.situations.previewSuccessTitle}
                </p>
                <p className="text-[12px] text-secondary leading-relaxed max-w-xs">
                  {t.situations.previewSuccessDesc.replace(
                    "{count}",
                    formatNumber(savedCount)
                  )}
                </p>
              </div>
              <div className="w-full flex flex-col gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    navigate("/study/setup");
                  }}
                  className="w-full h-10 rounded-xl bg-primary-container text-on-primary text-[13px] font-bold flex items-center justify-center gap-1.5 shadow-xs cursor-pointer active:scale-[0.99] transition"
                >
                  <span className="material-symbols-outlined text-[17px]">school</span>
                  <span>{t.situations.goToStudy}</span>
                </button>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      navigate("/quick-review/setup");
                    }}
                    className="flex-1 h-9.5 rounded-xl bg-surface-container-low border border-outline-variant/40 text-on-surface text-[12px] font-bold flex items-center justify-center gap-1 cursor-pointer active:scale-[0.99] transition"
                  >
                    <span className="material-symbols-outlined text-[16px] text-primary">bolt</span>
                    <span>{t.situations.goToQuickReview}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="flex-1 h-9.5 rounded-xl border border-outline-variant/50 text-secondary text-[12px] font-semibold cursor-pointer hover:text-on-surface transition"
                  >
                    {t.situations.continueSituation}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            previews.map((preview) => {
              const isChecked = checkedIds.has(preview.expressionId);
              const { card } = preview;
              return (
                <div
                  key={preview.expressionId}
                  className={`rounded-2xl border p-3.5 transition-all ${
                    isChecked
                      ? "bg-surface-container-lowest border-primary/45 shadow-2xs"
                      : "bg-surface-container-low/40 border-outline-variant/30 opacity-65"
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <button
                      type="button"
                      onClick={() => toggleItem(preview.expressionId)}
                      aria-label={card.canonicalForm}
                      className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition cursor-pointer ${
                        isChecked
                          ? "bg-primary-container border-primary-container text-on-primary"
                          : "border-outline-variant bg-surface"
                      }`}
                    >
                      {isChecked && (
                        <span className="material-symbols-outlined text-[14px]">check</span>
                      )}
                    </button>

                    <div className="flex-1 min-w-0 space-y-2">
                      {/* Header row: German phrase + audio */}
                      <div className="flex items-start justify-between gap-2" dir="ltr">
                        <p className="font-card-title-de text-[14.5px] font-bold text-on-surface leading-snug break-words flex-1">
                          {card.canonicalForm}
                        </p>
                        <AudioButton
                          text={card.canonicalForm}
                          size="sm"
                          title={t.common.pronunciation}
                          className="shrink-0"
                        />
                      </div>

                      {/* Meaning */}
                      <p
                        className={`text-[13px] font-bold text-primary dark:text-[#A9A3FF] leading-snug ${
                          isCardOutputRTL(card) ? "font-body-fa text-right" : "font-sans text-left"
                        }`}
                        dir={isCardOutputRTL(card) ? "rtl" : "ltr"}
                      >
                        {card.primaryMeaning}
                      </p>

                      {/* Cloze preview */}
                      <div
                        className="rounded-xl bg-surface-container-low/80 px-2.5 py-1.5 border border-outline-variant/25"
                        dir="ltr"
                      >
                        <span className="text-[9.5px] font-semibold uppercase tracking-wide text-secondary block mb-0.5">
                          {t.situations.clozeLabel}
                        </span>
                        <p className="text-[12px] font-body-md text-on-surface/90 leading-snug">
                          {card.exampleCloze}
                        </p>
                      </div>

                      {/* Usage explanation */}
                      {card.explanation && (
                        <p
                          className={`text-[11.5px] text-secondary leading-relaxed ${
                            isCardOutputRTL(card) ? "font-body-fa text-right" : "font-sans text-left"
                          }`}
                          dir={isCardOutputRTL(card) ? "rtl" : "ltr"}
                        >
                          <span className="font-semibold text-on-surface/80">
                            {t.situations.usageLabel}:{" "}
                          </span>
                          {card.explanation}
                        </p>
                      )}

                      {/* Optional English & Alternative */}
                      <div className="flex flex-wrap gap-1.5 pt-0.5" dir="ltr">
                        {card.secondaryMeaning && (
                          <span className="text-[10.5px] px-2 py-0.5 rounded-md bg-surface-container text-secondary border border-outline-variant/25">
                            {card.secondaryMeaning}
                          </span>
                        )}
                        {card.synonym && (
                          <span className="text-[10.5px] px-2 py-0.5 rounded-md bg-teal-500/10 text-teal-700 dark:text-teal-300 border border-teal-500/20">
                            ≈ {card.synonym}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer Actions */}
        {!loading && !error && savedCount === null && (
          <div className="px-4 py-3 border-t border-outline-variant/25 bg-surface-container-lowest flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-4 h-10 rounded-xl border border-outline-variant/50 text-secondary text-[12.5px] font-semibold cursor-pointer hover:text-on-surface transition"
            >
              {t.common.cancel}
            </button>
            <button
              type="button"
              disabled={saving || approvedPreviews.length === 0}
              onClick={() => onConfirmSave(approvedPreviews)}
              className="flex-1 h-10 rounded-xl bg-primary-container text-on-primary text-[13px] font-bold flex items-center justify-center gap-1.5 shadow-sm disabled:opacity-50 cursor-pointer active:scale-[0.99] transition"
            >
              {saving ? (
                <>
                  <div className="w-4 h-4 rounded-full border-2 border-on-primary border-t-transparent animate-spin" />
                  <span>{t.situations.previewSaving}</span>
                </>
              ) : (
                <>
                  <span className="material-symbols-outlined text-[17px]">library_add</span>
                  <span>
                    {t.situations.previewSaveButton.replace(
                      "{count}",
                      formatNumber(approvedPreviews.length)
                    )}
                  </span>
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
