import React, { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { flashcardRepo, leitnerRepo, settingsRepo, templateRepo } from "../repositories";
import { FlashcardService } from "../services/FlashcardService";
import { GeminiService } from "../services/GeminiService";
import { FlashcardRenderer } from "../components/flashcard/FlashcardRenderer";
import { ChangeBoxDialog } from "../components/leitner/ChangeBoxDialog";
import { TaskHeader } from "../components/common/TaskHeader";
import { isDue } from "../utils/dateUtils";
import { normalizeClozeString } from "../utils/flashcardValidator";
import { FlashcardEditModal } from "../components/flashcard/FlashcardEditModal";
import { useLanguage } from "../context/LanguageContext";
import { resolveCardOutputLanguage } from "../utils/cardLanguage";
import type { AppSettings, CardTemplate, Flashcard, FlashcardOutput, LeitnerBoxNumber, LeitnerState } from "../types";

export const CardDetailPage: React.FC = () => {
  const { cardId } = useParams<{ cardId: string }>();
  const navigate = useNavigate();
  const { language, t, formatNumber, formatReviewDate, isRTL, direction } = useLanguage();

  const [card, setCard] = useState<Flashcard | null>(null);
  const [leitnerState, setLeitnerState] = useState<LeitnerState | null>(null);
  const [template, setTemplate] = useState<CardTemplate | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [loading, setLoading] = useState(true);

  // Modals & Popovers
  const [isChangeBoxOpen, setIsChangeBoxOpen] = useState(false);
  const [showReviseSheet, setShowReviseSheet] = useState(false);
  const [revisionInstruction, setRevisionInstruction] = useState("");
  const [revising, setRevising] = useState(false);

  // Accept/Reject Candidate Review Modal state for Regenerate & Revise
  const [previewCandidate, setPreviewCandidate] = useState<FlashcardOutput | null>(null);
  const [previewSource, setPreviewSource] = useState<"regenerate" | "revise" | null>(null);

  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  useEffect(() => {
    loadCardData();
  }, [cardId]);

  const loadCardData = async () => {
    if (!cardId) return;
    setLoading(true);
    try {
      const foundCard = await flashcardRepo.getById(cardId);
      const foundState = await leitnerRepo.getByCardId(cardId);
      const tpl = await templateRepo.getDefault();
      const appSettings = await settingsRepo.get();

      setCard(foundCard || null);
      setLeitnerState(foundState || null);
      setTemplate(tpl);
      setSettings(appSettings);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmChangeBox = async (destinationBox: LeitnerBoxNumber) => {
    if (!cardId) return;
    try {
      const updated = await FlashcardService.changeBox(cardId, destinationBox);
      setLeitnerState(updated);
      setIsChangeBoxOpen(false);
    } catch (err) {
      console.error("Failed to change box:", err);
    }
  };

  const handleRevise = async () => {
    if (!card || !revisionInstruction.trim() || revising) return;
    setRevising(true);
    try {
      const revisedOutput = await GeminiService.reviseFlashcard(
        card,
        revisionInstruction.trim(),
        template?.generationInstructions
      );
      setPreviewCandidate(revisedOutput);
      setPreviewSource("revise");
      setRevisionInstruction("");
      setShowReviseSheet(false);
    } catch (err: any) {
      alert(
        err.message ||
          (isRTL
            ? "خطا در اصلاح کارت با هوش مصنوعی"
            : "Failed to revise card with AI")
      );
    } finally {
      setRevising(false);
    }
  };

  const handleRegenerate = async () => {
    if (!card || revising) return;
    setRevising(true);
    try {
      const cardLang = resolveCardOutputLanguage(card);
      const generated = await GeminiService.generateFlashcard(
        card.term,
        template?.generationInstructions,
        cardLang
      );
      setPreviewCandidate({
        ...generated,
        outputLanguage: cardLang,
        etymology: card.etymology ?? null,
      });
      setPreviewSource("regenerate");
    } catch (err: any) {
      alert(
        err.message ||
          (isRTL ? "خطا در تولید مجدد کارت" : "Failed to regenerate card")
      );
    } finally {
      setRevising(false);
    }
  };

  const handleAcceptPreview = async () => {
    if (!card || !previewCandidate) return;
    const preservedLang = resolveCardOutputLanguage(card);
    const resolvedLang = previewCandidate.outputLanguage || preservedLang;
    const updated: Flashcard = {
      ...card,
      ...previewCandidate,
      outputLanguage: resolvedLang,
      explanationLanguage: resolvedLang,
      secondaryMeaning:
        resolvedLang === "en"
          ? null
          : previewCandidate.secondaryMeaning ?? card.secondaryMeaning ?? null,
      etymology: previewCandidate.etymology ?? card.etymology ?? null,
      updatedAt: new Date().toISOString(),
    };
    await FlashcardService.updateFlashcardContent(updated);
    setCard(updated);
    setPreviewCandidate(null);
    setPreviewSource(null);
  };

  const handleRejectPreview = () => {
    setPreviewCandidate(null);
    setPreviewSource(null);
  };

  const handleDelete = async () => {
    if (!cardId) return;
    await FlashcardService.deleteFlashcard(cardId);
    navigate("/cards");
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center p-8">
        <div className="w-8 h-8 rounded-full border-2 border-primary border-t-transparent animate-spin"></div>
        <span className="text-secondary text-sm mt-2">{t.common.loading}</span>
      </div>
    );
  }

  if (!card || !template || !settings) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center p-8 text-center">
        <p className={`font-bold text-on-surface ${isRTL ? "font-card-title-fa" : "font-sans"}`}>{t.cardDetail.cardNotFound}</p>
        <button
          type="button"
          onClick={() => navigate("/cards")}
          className="mt-3 px-4 py-2 bg-primary-container text-white rounded-xl text-sm font-bold cursor-pointer"
        >
          {t.cardDetail.returnToLibrary}
        </button>
      </div>
    );
  }

  const boxNum = leitnerState?.box || 1;
  const nextDate = leitnerState?.nextReviewDate || "";
  const isCardDue = nextDate ? isDue(nextDate) : false;

  return (
    <div className={`min-h-screen bg-background text-on-surface antialiased pb-24 selection:bg-primary-fixed ${isRTL ? "font-body-fa" : "font-sans"}`}>
      <div className="max-w-[390px] mx-auto flex flex-col justify-between relative bg-background min-h-screen">
        <TaskHeader title={t.cardDetail.title} />

        <main className="flex-1 px-4 pt-1 pb-6 flex flex-col gap-3.5">
          {/* Status & Leitner Box Info Bar */}
          <div className="bg-surface-container-lowest rounded-xl p-3 border border-indigo-100/60 dark:border-outline-variant/30 shadow-[0_2px_8px_-2px_rgba(79,70,229,0.04)] flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className={`w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center font-bold text-[14px] ${isRTL ? "font-card-title-fa" : "font-sans"}`}>
                {formatNumber(boxNum)}
              </div>
              <div>
                <p className={`text-[13px] font-bold text-on-surface leading-snug ${isRTL ? "font-card-title-fa" : "font-sans"}`}>
                  {t.common.box} {formatNumber(boxNum)}
                </p>
                <p className="text-[11px] text-secondary mt-0.5">
                  {t.cardDetail.nextReview}:{" "}
                  <span className={isCardDue ? "text-amber-600 dark:text-amber-400 font-bold" : "text-primary font-medium"}>
                    {nextDate ? formatReviewDate(nextDate) : "—"}
                  </span>
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setIsChangeBoxOpen(true)}
              className="px-2.5 py-1 rounded-lg bg-surface-container-low hover:bg-surface-container text-primary text-[11px] font-semibold border border-indigo-100/50 dark:border-outline-variant/30 transition active:scale-95 cursor-pointer"
            >
              {t.cardsLibrary.changeBox}
            </button>
          </div>

          {/* Flashcard Rendered using current Template */}
          <FlashcardRenderer
            card={card}
            template={template}
            displayMode="both"
            onCardUpdate={(updated) => setCard(updated)}
          />

          {/* Primary Action Buttons: Edit, Revise with Gemini, Regenerate */}
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => setIsEditModalOpen(true)}
              className="h-8.5 rounded-xl bg-surface-container-lowest border border-indigo-100/60 dark:border-outline-variant/50 text-on-surface hover:bg-surface-container-low text-[11.5px] font-medium flex items-center justify-center gap-1 shadow-2xs active:scale-95 transition cursor-pointer"
            >
              <span className="material-symbols-outlined text-[15px] text-secondary">edit</span>
              <span>{t.common.edit}</span>
            </button>

            <button
              type="button"
              onClick={handleRegenerate}
              disabled={revising}
              className="h-8.5 rounded-xl bg-surface-container-lowest border border-indigo-100/60 dark:border-outline-variant/50 text-on-surface hover:bg-surface-container-low text-[11.5px] font-medium flex items-center justify-center gap-1 shadow-2xs active:scale-95 transition cursor-pointer disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-[15px] text-secondary">refresh</span>
              <span>{t.addCard.generateButton}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowReviseSheet(!showReviseSheet)}
              className={`h-8.5 rounded-xl border font-semibold text-[11.5px] flex items-center justify-center gap-1 shadow-2xs transition active:scale-95 cursor-pointer ${
                showReviseSheet
                  ? "bg-primary-container text-white border-primary"
                  : "bg-surface-container-low border-primary-container/40 text-primary-container hover:bg-surface-container"
              }`}
            >
              <span className="material-symbols-outlined text-[15px]">auto_awesome</span>
              <span>{t.addCard.reviseWithAI}</span>
            </button>
          </div>

          {/* Revise with Gemini popover */}
          {showReviseSheet && (
            <section className="bg-surface-container-lowest border border-indigo-100/60 dark:border-outline-variant/40 rounded-xl p-3 flex flex-col gap-2.5 shadow-[0_4px_16px_rgba(0,0,0,0.04)] animate-in fade-in duration-150" dir={direction}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-primary-container">
                  <span className="material-symbols-outlined text-[17px]">psychology</span>
                  <span className={`text-[12px] font-bold text-on-surface ${isRTL ? "font-card-title-fa" : "font-sans"}`}>
                    {t.cardDetail.reviseSheetTitle}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowReviseSheet(false)}
                  className="w-6 h-6 rounded-full flex items-center justify-center text-secondary hover:text-on-surface hover:bg-surface-container-low transition"
                  aria-label={t.common.close}
                >
                  <span className="material-symbols-outlined text-[16px]">close</span>
                </button>
              </div>

              {/* Quick suggestion chips */}
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
                <span className={`text-[10px] font-semibold shrink-0 text-secondary ${isRTL ? "font-body-fa" : "font-sans"}`}>
                  {isRTL ? "پیشنهاد:" : language === "de" ? "Vorschlag:" : "Suggestion:"}
                </span>
                {[
                  {
                    key: "useExample",
                    text:
                      t?.addCard?.suggestionUseExample ||
                      (language === "de"
                        ? "Dieses Beispiel verwenden"
                        : language === "en"
                        ? "Use this example"
                        : "از این مثال استفاده کن"),
                    isExample: true,
                  },
                  {
                    key: "simpler",
                    text: t?.addCard?.suggestionSimplerExample || "مثال ساده‌تر بزن",
                    isExample: false,
                  },
                  {
                    key: "shorter",
                    text: t?.addCard?.suggestionShorterExplanation || "توضیح را کمی کوتاه‌تر کن",
                    isExample: false,
                  },
                  {
                    key: "synonym",
                    text: t?.addCard?.suggestionBetterSynonym || "مترادف طبیعی‌تری پیشنهاد بده",
                    isExample: false,
                  },
                  {
                    key: "tip",
                    text: t?.addCard?.suggestionPracticalTip || "نکته کاربردی‌تری اضافه کن",
                    isExample: false,
                  },
                ].map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      if (item.isExample) {
                        setRevisionInstruction(`${item.text}: `);
                      } else {
                        setRevisionInstruction(item.text);
                      }
                    }}
                    className={`shrink-0 px-2.5 h-6 rounded-full bg-surface-container-low border border-indigo-100/40 text-on-surface text-[10.5px] hover:bg-surface-container font-medium transition flex items-center gap-0.5 shadow-2xs cursor-pointer ${
                      isRTL ? "font-body-fa" : "font-sans"
                    }`}
                  >
                    <span className="material-symbols-outlined text-[12px] text-primary-container">
                      add
                    </span>
                    <span>{item.text}</span>
                  </button>
                ))}
              </div>

              {/* Input Composer Row */}
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  dir={direction}
                  value={revisionInstruction}
                  onChange={(e) => setRevisionInstruction(e.target.value)}
                  placeholder={
                    t?.addCard?.reviseInstructionPlaceholder ||
                    (isRTL
                      ? "مثلاً: از این مثال استفاده کن: Der Computer ist ausgefallen."
                      : language === "de"
                      ? "Z. B.: Dieses Beispiel verwenden: Der Computer ist ausgefallen."
                      : "E.g.: Use this example: Der Computer ist ausgefallen.")
                  }
                  className="flex-1 h-8.5 bg-surface-container-low/70 text-on-surface text-[12px] rounded-lg border border-indigo-100/60 dark:border-outline-variant/40 px-3 focus:outline-none focus:border-primary-container placeholder:text-secondary/60"
                />
                <button
                  type="button"
                  disabled={!revisionInstruction.trim() || revising}
                  onClick={handleRevise}
                  aria-label={t.addCard.sendRevision}
                  className="w-8.5 h-8.5 rounded-lg bg-primary-container text-on-primary flex items-center justify-center hover:opacity-90 active:scale-95 shadow-xs transition shrink-0 cursor-pointer disabled:opacity-50"
                >
                  {revising ? (
                    <span className="w-3.5 h-3.5 rounded-full border-2 border-white border-t-transparent animate-spin"></span>
                  ) : (
                    <span className="material-symbols-outlined text-[16px]">send</span>
                  )}
                </button>
              </div>

              {/* Active revision status */}
              {revising && (
                <div className="flex items-center gap-1.5 text-primary text-[11px] font-medium animate-pulse px-1 pt-0.5" dir={direction}>
                  <span className="w-2.5 h-2.5 rounded-full border border-primary border-t-transparent animate-spin"></span>
                  <span>{t?.addCard?.revisingWithExample || "در حال تحلیل مثال و به‌روزرسانی هوشمند معنی..."}</span>
                </div>
              )}
            </section>
          )}

          {/* Secondary Destructive Action: Delete (subtle prominence) */}
          <div className="pt-3 border-t border-outline-variant/20 flex justify-center">
            <button
              type="button"
              onClick={() => setShowDeleteConfirm(true)}
              className="text-error/80 hover:text-error text-[11.5px] flex items-center gap-1 py-1.5 px-3 rounded-lg hover:bg-red-50/50 active:scale-95 transition cursor-pointer"
            >
              <span className="material-symbols-outlined text-[15px]">delete</span>
              <span>{t.cardDetail.deleteCardButton}</span>
            </button>
          </div>
        </main>
      </div>

      {/* Change Box Dialog */}
      <ChangeBoxDialog
        currentBox={boxNum}
        intervals={settings.leitnerIntervals}
        isOpen={isChangeBoxOpen}
        onClose={() => setIsChangeBoxOpen(false)}
        onConfirm={handleConfirmChangeBox}
      />

      {/* Delete Confirmation Modal */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm" dir={direction}>
          <div className="w-full max-w-sm bg-surface-container-lowest rounded-2xl p-5 border border-outline-variant/40 shadow-xl space-y-4 text-center">
            <div className="w-12 h-12 rounded-full bg-red-100 text-error flex items-center justify-center mx-auto">
              <span className="material-symbols-outlined text-[24px]">warning</span>
            </div>
            <div>
              <h3 className={`text-[17px] font-bold text-on-surface ${isRTL ? "font-card-title-fa" : "font-sans"}`}>
                {t.cardDetail.deleteConfirmTitle}
              </h3>
              <p className="text-xs text-secondary mt-1">
                {t.cardDetail.deleteConfirmDesc}
              </p>
            </div>
            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={handleDelete}
                className="flex-1 py-2 rounded-xl bg-error text-white text-sm font-bold active:scale-95 transition cursor-pointer"
              >
                {t.cardDetail.deleteConfirmButton}
              </button>
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(false)}
                className="flex-1 py-2 rounded-xl border border-outline-variant/60 text-secondary text-sm font-medium active:scale-95 transition cursor-pointer"
              >
                {t.common.cancel}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Accept / Reject Preview Modal for Regenerate & Revise */}
      {previewCandidate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm overflow-y-auto">
          <div
            className="w-full max-w-lg bg-surface-container-lowest rounded-3xl p-5 border border-outline-variant/40 shadow-2xl space-y-4 my-8"
            dir={direction}
          >
            <div className="flex items-center justify-between border-b border-outline-variant/30 pb-3">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-primary text-[20px]">
                  {previewSource === "regenerate" ? "refresh" : "auto_awesome"}
                </span>
                <h3 className={`text-[17px] font-bold text-on-surface ${isRTL ? "font-card-title-fa" : "font-sans"}`}>
                  {previewSource === "regenerate"
                    ? t.cardDetail.previewRegenerateTitle
                    : t.cardDetail.previewReviseTitle}
                </h3>
              </div>
              <button
                type="button"
                onClick={handleRejectPreview}
                aria-label={t.common.close}
                className="w-8 h-8 rounded-full flex items-center justify-center text-secondary hover:text-on-surface hover:bg-surface-container-low transition cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            <p className="text-xs text-secondary leading-relaxed">
              {t.cardDetail.previewDesc}
            </p>

            <div className="max-h-[60vh] overflow-y-auto rounded-2xl border border-outline-variant/30 p-1 bg-surface-container-low/40">
              {template && (
                <FlashcardRenderer
                  card={previewCandidate}
                  template={template}
                  displayMode="both"
                  showAudio={false}
                  onDraftCardUpdate={(updated) => setPreviewCandidate(updated)}
                />
              )}
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-outline-variant/30">
              <button
                type="button"
                onClick={handleRejectPreview}
                className="px-4 py-2.5 rounded-xl border border-outline-variant/60 text-secondary text-sm font-medium hover:bg-surface-container transition cursor-pointer"
              >
                {t.cardDetail.previewReject}
              </button>
              <button
                type="button"
                onClick={handleAcceptPreview}
                className="px-5 py-2.5 rounded-xl bg-primary-container text-on-primary text-sm font-bold shadow-sm hover:bg-primary transition active:scale-95 cursor-pointer flex items-center gap-1.5"
              >
                <span className="material-symbols-outlined text-[18px]">check</span>
                <span>{t.cardDetail.previewAccept}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* In-Detail Flashcard Edit Modal (Manual, AI, Simple Example) */}
      {isEditModalOpen && card && (
        <FlashcardEditModal
          card={card}
          template={template}
          isOpen={isEditModalOpen}
          onClose={() => setIsEditModalOpen(false)}
          onSave={(updatedCard) => {
            setCard(updatedCard);
            setIsEditModalOpen(false);
          }}
        />
      )}
    </div>
  );
};
