import React from "react";
import { useLanguage } from "../../context/LanguageContext";

interface MissingSectionCardProps {
  sectionKey: string;
  title: string;
  isGenerating: boolean;
  error?: string | null;
  onGenerate: () => void;
  onDismissError?: () => void;
  tooltip?: string;
}

const stopEvent = (e: React.SyntheticEvent) => {
  e.stopPropagation();
};

/**
 * Compact, native-styled empty-section placeholder with an explicit on-demand "Generate" action.
 * Never triggers card flips, study reveal, swipe navigation, or timer resets.
 */
export const MissingSectionCard: React.FC<MissingSectionCardProps> = ({
  sectionKey,
  title,
  isGenerating,
  error,
  onGenerate,
  onDismissError,
  tooltip,
}) => {
  const { t, isRTL, direction } = useLanguage();

  return (
    <div
      data-testid={`missing-section-${sectionKey}`}
      onClick={stopEvent}
      onTouchStart={stopEvent}
      onTouchEnd={stopEvent}
      onPointerDown={stopEvent}
      className="flex flex-col gap-1.5 rounded-[14px] bg-[#F5F6FC]/90 dark:bg-[#141826]/90 border border-dashed border-slate-300/80 dark:border-[#323A54] px-3 py-2.5"
      dir={direction}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className={`text-[11px] font-semibold text-slate-500 dark:text-[#98A2BE] ${
            isRTL ? "font-body-fa text-right" : "uppercase tracking-wider text-left"
          }`}
        >
          {title}
        </span>

        <button
          type="button"
          data-testid={`generate-section-btn-${sectionKey}`}
          disabled={isGenerating}
          title={tooltip || `${t.flashcardLabels.generateSection} — ${title}`}
          aria-label={`${t.flashcardLabels.generateSection} ${title}`}
          onClick={(e) => {
            e.stopPropagation();
            onGenerate();
          }}
          onTouchStart={stopEvent}
          onTouchEnd={stopEvent}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[10px] text-[11px] font-bold bg-[#ECE9FF] hover:bg-[#E1DCFF] dark:bg-[#2F2466] dark:hover:bg-[#3A2D7C] text-[#5B4AF4] dark:text-[#A394FF] border border-indigo-200/70 dark:border-[#4D4199]/50 transition-colors active:scale-95 cursor-pointer disabled:opacity-60 disabled:cursor-wait shrink-0"
        >
          {isGenerating ? (
            <>
              <span className="w-3 h-3 rounded-full border-2 border-[#5B4AF4] dark:border-[#A394FF] border-t-transparent animate-spin inline-block" />
              <span className={isRTL ? "font-body-fa" : "font-sans"}>
                {t.flashcardLabels.generatingSection}
              </span>
            </>
          ) : (
            <>
              <span className="material-symbols-outlined text-[13px]">auto_awesome</span>
              <span className={isRTL ? "font-body-fa" : "font-sans"}>
                {t.flashcardLabels.generateSection}
              </span>
            </>
          )}
        </button>
      </div>

      {error && (
        <div
          className="flex items-center justify-between gap-2 pt-1 border-t border-rose-500/20 text-[10.5px] text-rose-600 dark:text-rose-400"
          dir={direction}
        >
          <span className="truncate font-medium">{error}</span>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onGenerate();
              }}
              className="px-1.5 py-0.5 rounded bg-rose-500/15 hover:bg-rose-500/25 text-rose-700 dark:text-rose-300 font-bold text-[10px] transition cursor-pointer"
            >
              {t.common.retry}
            </button>
            {onDismissError && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDismissError();
                }}
                aria-label={t.common.close}
                className="w-4 h-4 flex items-center justify-center rounded hover:bg-rose-500/15 transition cursor-pointer"
              >
                <span className="material-symbols-outlined text-[13px]">close</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

interface InlineSectionGenerateButtonProps {
  sectionKey: string;
  isGenerating: boolean;
  onGenerate: () => void;
  tooltip?: string;
}

/**
 * Compact inline Generate button used inside partially populated sections (e.g. noun grammar missing plural).
 */
export const InlineSectionGenerateButton: React.FC<InlineSectionGenerateButtonProps> = ({
  sectionKey,
  isGenerating,
  onGenerate,
  tooltip,
}) => {
  const { t, isRTL } = useLanguage();

  return (
    <button
      type="button"
      data-testid={`generate-section-btn-${sectionKey}`}
      disabled={isGenerating}
      title={tooltip || t.flashcardLabels.generateSection}
      aria-label={tooltip || t.flashcardLabels.generateSection}
      onClick={(e) => {
        e.stopPropagation();
        onGenerate();
      }}
      onTouchStart={stopEvent}
      onTouchEnd={stopEvent}
      onPointerDown={stopEvent}
      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[8px] text-[10.5px] font-bold bg-[#ECE9FF] hover:bg-[#E1DCFF] dark:bg-[#2F2466] dark:hover:bg-[#3A2D7C] text-[#5B4AF4] dark:text-[#A394FF] border border-indigo-200/70 dark:border-[#4D4199]/50 transition-colors active:scale-95 cursor-pointer disabled:opacity-60 disabled:cursor-wait shrink-0"
    >
      {isGenerating ? (
        <>
          <span className="w-2.5 h-2.5 rounded-full border-2 border-[#5B4AF4] dark:border-[#A394FF] border-t-transparent animate-spin inline-block" />
          <span className={isRTL ? "font-body-fa" : "font-sans"}>
            {t.flashcardLabels.generatingSection}
          </span>
        </>
      ) : (
        <>
          <span className="material-symbols-outlined text-[12px]">auto_awesome</span>
          <span className={isRTL ? "font-body-fa" : "font-sans"}>
            {t.flashcardLabels.generateSection}
          </span>
        </>
      )}
    </button>
  );
};

interface SectionRegenerateHeaderProps {
  sectionKey: "explanation" | "etymology";
  title: string;
  canRegenerate: boolean;
  isRegenerating: boolean;
  onRegenerate: () => void;
}

/**
 * Renders the existing section title with a compact inline Regenerate icon button next to it.
 */
export const SectionRegenerateHeader: React.FC<SectionRegenerateHeaderProps> = ({
  sectionKey,
  title,
  canRegenerate,
  isRegenerating,
  onRegenerate,
}) => {
  const { t, isRTL } = useLanguage();

  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-[10.5px] font-bold text-slate-400 dark:text-[#8E97B2] block">
        {title}
      </span>

      {canRegenerate && (
        <button
          type="button"
          data-testid={`regenerate-section-btn-${sectionKey}`}
          disabled={isRegenerating}
          title={`${t.flashcardLabels.regenerateSection} — ${title}`}
          aria-label={`${t.flashcardLabels.regenerateSection} ${title}`}
          onClick={(e) => {
            e.stopPropagation();
            onRegenerate();
          }}
          onTouchStart={stopEvent}
          onTouchEnd={stopEvent}
          onPointerDown={stopEvent}
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[8px] text-[10.5px] font-semibold text-slate-400 dark:text-[#8E97B2] hover:text-[#5B4AF4] dark:hover:text-[#A394FF] hover:bg-[#ECE9FF]/80 dark:hover:bg-[#2F2466]/60 transition-colors active:scale-95 cursor-pointer disabled:opacity-60 disabled:cursor-wait shrink-0"
        >
          {isRegenerating ? (
            <>
              <span
                data-testid={`regenerating-spinner-${sectionKey}`}
                className="w-2.5 h-2.5 rounded-full border-2 border-[#5B4AF4] dark:border-[#A394FF] border-t-transparent animate-spin inline-block"
              />
              <span className={`text-[9.5px] text-[#5B4AF4] dark:text-[#A394FF] ${isRTL ? "font-body-fa" : "font-sans"}`}>
                {t.flashcardLabels.regeneratingSection}
              </span>
            </>
          ) : (
            <span className="material-symbols-outlined text-[14px]">autorenew</span>
          )}
        </button>
      )}
    </div>
  );
};

interface SectionRegeneratePreviewProps {
  sectionKey: "explanation" | "etymology";
  previewText?: string | null;
  error?: string | null;
  isRegenerating: boolean;
  isSaving?: boolean;
  onAccept: () => void;
  onTryAgain: () => void;
  onCancel: () => void;
}

/**
 * Inline preview box for regenerated section content with Accept / Try Again / Cancel actions.
 * Replaces existing content ONLY when Accept is clicked; Cancel preserves original content.
 */
export const SectionRegeneratePreview: React.FC<SectionRegeneratePreviewProps> = ({
  sectionKey,
  previewText,
  error,
  isRegenerating,
  isSaving = false,
  onAccept,
  onTryAgain,
  onCancel,
}) => {
  const { t, isRTL, direction } = useLanguage();

  if (!previewText && !error) return null;

  return (
    <div
      data-testid={`regenerate-preview-${sectionKey}`}
      onClick={stopEvent}
      onTouchStart={stopEvent}
      onTouchEnd={stopEvent}
      onPointerDown={stopEvent}
      className="mt-2 rounded-[14px] bg-[#ECE9FF]/55 dark:bg-[#241E4B]/65 border border-indigo-200/70 dark:border-[#4D4199]/50 p-3 space-y-2"
      dir={direction}
    >
      {previewText && (
        <>
          <div className="flex items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-1 text-[10px] font-bold text-[#5B4AF4] dark:text-[#A394FF] bg-white/80 dark:bg-[#1A1F31] px-2 py-0.5 rounded-md border border-indigo-200/60 dark:border-[#4D4199]/40 ${
                isRTL ? "font-body-fa" : "font-sans"
              }`}
            >
              <span className="material-symbols-outlined text-[11px]">auto_awesome</span>
              <span>{t.flashcardLabels.regeneratePreviewBadge}</span>
            </span>
          </div>

          <p
            data-testid={`regenerate-preview-text-${sectionKey}`}
            className="text-[12.5px] text-[#15192C] dark:text-[#F3F4F8] leading-relaxed bg-white dark:bg-[#1A1F31] p-2.5 rounded-xl border border-slate-200/80 dark:border-[#2E354E] text-right font-body-fa whitespace-pre-line"
            dir="rtl"
          >
            {previewText}
          </p>
        </>
      )}

      {error && (
        <p className="text-[11px] text-rose-600 dark:text-rose-400 font-medium">
          {error}
        </p>
      )}

      <div className="flex items-center justify-end gap-1.5 flex-wrap pt-0.5">
        {previewText && (
          <button
            type="button"
            data-testid={`accept-regenerate-${sectionKey}`}
            disabled={isRegenerating || isSaving}
            onClick={(e) => {
              e.stopPropagation();
              onAccept();
            }}
            onTouchStart={stopEvent}
            onTouchEnd={stopEvent}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[10px] text-[11px] font-bold bg-gradient-to-r from-[#6E5EFB] to-[#5E4CF2] text-white hover:from-[#7969FC] hover:to-[#6756F6] transition active:scale-95 cursor-pointer disabled:opacity-50 ${
              isRTL ? "font-body-fa" : "font-sans"
            }`}
          >
            <span className="material-symbols-outlined text-[13px]">check</span>
            <span>{t.flashcardLabels.acceptRegeneration}</span>
          </button>
        )}

        <button
          type="button"
          data-testid={`try-again-regenerate-${sectionKey}`}
          disabled={isRegenerating || isSaving}
          onClick={(e) => {
            e.stopPropagation();
            onTryAgain();
          }}
          onTouchStart={stopEvent}
          onTouchEnd={stopEvent}
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[10px] text-[11px] font-bold bg-white dark:bg-[#1A1F31] text-[#5B4AF4] dark:text-[#A394FF] border border-slate-200/90 dark:border-[#2E354E] hover:border-indigo-300 dark:hover:border-[#5D4FE0] transition active:scale-95 cursor-pointer disabled:opacity-50 ${
            isRTL ? "font-body-fa" : "font-sans"
          }`}
        >
          {isRegenerating ? (
            <span className="w-2.5 h-2.5 rounded-full border-2 border-[#5B4AF4] dark:border-[#A394FF] border-t-transparent animate-spin inline-block" />
          ) : (
            <span className="material-symbols-outlined text-[13px]">refresh</span>
          )}
          <span>{t.flashcardLabels.tryAgainRegeneration}</span>
        </button>

        <button
          type="button"
          data-testid={`cancel-regenerate-${sectionKey}`}
          disabled={isSaving}
          onClick={(e) => {
            e.stopPropagation();
            onCancel();
          }}
          onTouchStart={stopEvent}
          onTouchEnd={stopEvent}
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[10px] text-[11px] font-semibold bg-white dark:bg-[#1A1F31] text-slate-500 dark:text-[#98A2BE] border border-slate-200/80 dark:border-[#2E354E] hover:text-[#15192C] dark:hover:text-white transition active:scale-95 cursor-pointer disabled:opacity-50 ${
            isRTL ? "font-body-fa" : "font-sans"
          }`}
        >
          <span>{t.flashcardLabels.cancelRegeneration}</span>
        </button>
      </div>
    </div>
  );
};

