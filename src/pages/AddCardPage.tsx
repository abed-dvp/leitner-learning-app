import React, { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  GeminiService,
  getUserFacingErrorMessage,
  type UserFacingError,
} from "../services/GeminiService";
import { FlashcardService } from "../services/FlashcardService";
import { FlashcardRenderer } from "../components/flashcard/FlashcardRenderer";
import { BulkAddView } from "../components/flashcard/BulkAddView";
import { ExtractVocabularyView } from "../components/flashcard/ExtractVocabularyView";
import { flashcardRepo, templateRepo } from "../repositories";
import type { CardTemplate, Flashcard, FlashcardOutput, FrontMode } from "../types";
import { FlashcardEditModal } from "../components/flashcard/FlashcardEditModal";
import { useLanguage } from "../context/LanguageContext";
import { resolveCardOutputLanguage } from "../utils/cardLanguage";

export const AddCardPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { direction, isRTL, language, t } = useLanguage();

  const initialModeParam = searchParams.get("mode");
  const [addMode, setAddMode] = useState<"single" | "bulk" | "extract">(
    initialModeParam === "bulk"
      ? "bulk"
      : initialModeParam === "extract"
      ? "extract"
      : "single"
  );
  const [extractedTermsForBulk, setExtractedTermsForBulk] = useState<string[]>([]);
  const [term, setTerm] = useState("");
  const [loading, setLoading] = useState(false);
  const [revising, setRevising] = useState(false);
  const [generationFailed, setGenerationFailed] = useState(false);
  const [generationUserError, setGenerationUserError] = useState<UserFacingError | null>(null);
  const [revisionError, setRevisionError] = useState<string | null>(null);

  const isGeneratingRef = React.useRef(false);
  const isSavingRef = React.useRef(false);

  const [candidate, setCandidate] = useState<FlashcardOutput | null>(null);
  const [template, setTemplate] = useState<CardTemplate | null>(null);
  const [frontMode, setFrontMode] = useState<FrontMode>("cloze");

  // Revise popover state
  const [showReviseSheet, setShowReviseSheet] = useState(false);
  const [revisionInstruction, setRevisionInstruction] = useState("");

  // Flashcard edit modal state (Manual, AI, Simple Example)
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);

  // Duplicate warning state
  const [duplicateFoundCard, setDuplicateFoundCard] = useState<Flashcard | null>(null);

  React.useEffect(() => {
    templateRepo.getDefault().then((tpl) => {
      setTemplate(tpl);
      setFrontMode(tpl.frontConfig?.defaultMode || "cloze");
    });
  }, []);

  const handleGenerate = async (
    e?: React.FormEvent,
    preserveExistingEtymology: boolean = false
  ) => {
    if (e) e.preventDefault();
    const currentTerm = term.trim();
    if (!currentTerm || isGeneratingRef.current || loading) return;

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setGenerationUserError({
        type: "offline",
        title:
          language === "de"
            ? "Keine Internetverbindung"
            : isRTL
            ? "عدم اتصال به اینترنت"
            : "No Internet Connection",
        message:
          language === "de"
            ? "Die Verbindung zum Internet oder Dienst wurde unterbrochen. Bitte prüfen Sie Ihre Verbindung."
            : isRTL
            ? "ارتباط با اینترنت یا سرویس قطع شده است. لطفاً اتصال اینترنت خود را بررسی کنید."
            : "Connection to the internet or service was lost. Please check your connection.",
      });
      setGenerationFailed(true);
      return;
    }

    isGeneratingRef.current = true;
    setLoading(true);
    setGenerationFailed(false);
    setGenerationUserError(null);
    setShowReviseSheet(false);

    try {
      const preservedEtymology =
        preserveExistingEtymology &&
        candidate &&
        candidate.term.trim().toLowerCase() === currentTerm.toLowerCase()
          ? candidate.etymology ?? null
          : null;
      const generated = await GeminiService.generateFlashcard(
        currentTerm,
        template?.generationInstructions
      );
      setCandidate({
        ...generated,
        etymology: preservedEtymology,
      });
      setGenerationFailed(false);
      setGenerationUserError(null);
    } catch (err: any) {
      console.error("[AddCardPage] Flashcard generation failed:", {
        term: currentTerm,
        error: err?.message || err,
      });
      const userErr = getUserFacingErrorMessage(err);
      setGenerationUserError(userErr);
      setGenerationFailed(true);
    } finally {
      isGeneratingRef.current = false;
      setLoading(false);
    }
  };


  const handleRevise = async () => {
    if (!candidate || !revisionInstruction.trim() || revising) return;

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setRevisionError(
        language === "de"
          ? "Keine Internetverbindung. Zum Erstellen oder Bearbeiten von Karten ist Internet erforderlich."
          : isRTL
          ? "اتصال اینترنت در دسترس نیست. برای ساخت یا اصلاح فلشکارت به اینترنت نیاز دارید."
          : "No internet connection. Internet is required to generate or revise flashcards."
      );
      return;
    }

    setRevising(true);
    setRevisionError(null);

    try {
      const revised = await GeminiService.reviseFlashcard(
        candidate,
        revisionInstruction.trim(),
        template?.generationInstructions
      );
      setCandidate(revised);
      setRevisionInstruction("");
      setShowReviseSheet(false);
    } catch (err: any) {
      console.error("[AddCardPage] Card revision failed:", err);
      const isOfflineErr =
        err?.details?.code === "OFFLINE" ||
        (typeof navigator !== "undefined" && !navigator.onLine);
      setRevisionError(
        isOfflineErr
          ? language === "de"
            ? "Keine Internetverbindung verfügbar."
            : isRTL
            ? "اتصال اینترنت در دسترس نیست. برای ساخت یا اصلاح فلشکارت به اینترنت نیاز دارید."
            : "No internet connection available."
          : language === "de"
          ? "Die Karte kann derzeit nicht überarbeitet werden. Bitte versuchen Sie es erneut."
          : isRTL
          ? "فعلاً امکان اصلاح فلشکارت وجود ندارد. لطفاً دوباره تلاش کنید."
          : "Unable to revise flashcard right now. Please try again."
      );
    } finally {
      setRevising(false);
    }
  };

  const [saveError, setSaveError] = useState<string | null>(null);

  const handleSave = async (skipDuplicateCheck: boolean = false) => {
    if (!candidate || loading || isSavingRef.current) return;

    isSavingRef.current = true;
    setLoading(true);
    setSaveError(null);

    try {
      if (!skipDuplicateCheck) {
        const normalizeTerm = (value: string) =>
          value
            .trim()
            .toLowerCase()
            .replace(/^(der|die|das|ein|eine)\s+/i, "")
            .replace(/[.,!?;:«»"']/g, "")
            .trim();

        const allCards = await flashcardRepo.getAll();
        const candTerm = normalizeTerm(candidate.canonicalForm || candidate.term);
        const dup = allCards.find(
          (c) =>
            normalizeTerm(c.canonicalForm || c.term) === candTerm ||
            normalizeTerm(c.term) === candTerm
        );

        if (dup) {
          setDuplicateFoundCard(dup);
          isSavingRef.current = false;
          setLoading(false);
          return;
        }
      }

      const savedCard = await FlashcardService.createNewFlashcard(candidate);
      navigate(`/cards/${savedCard.id}`);
    } catch (err: any) {
      console.error("[AddCardPage] Failed to save card:", err);
      setSaveError(
        language === "de"
          ? "Fehler beim Speichern der Karte. Bitte versuchen Sie es erneut."
          : isRTL
          ? "خطا در ذخیره‌سازی فلش‌کارت. لطفاً دوباره تلاش کنید."
          : "Failed to save flashcard. Please try again."
      );
      isSavingRef.current = false;
      setLoading(false);
    }
  };

  const previewCardForEdit: Flashcard | null = candidate
    ? {
        id: "temp-preview",
        learningLanguage: "de",
        outputLanguage: resolveCardOutputLanguage(candidate),
        explanationLanguage: resolveCardOutputLanguage(candidate),
        term: candidate.term,
        canonicalForm: candidate.canonicalForm,
        partOfSpeech: candidate.partOfSpeech,
        primaryMeaning: candidate.primaryMeaning,
        secondaryMeaning: candidate.secondaryMeaning,
        synonym: candidate.synonym,
        exampleFull: candidate.exampleFull,
        exampleCloze: candidate.exampleCloze,
        exampleTranslation: candidate.exampleTranslation,
        transformedExample: candidate.transformedExample ?? null,
        transformedExampleTranslation: candidate.transformedExampleTranslation ?? null,
        grammar: candidate.grammar,
        explanation: candidate.explanation,
        etymology: candidate.etymology ?? null,
        noSynonym: candidate.noSynonym,
        nuance: candidate.nuance,
        similarWords: candidate.similarWords || [],
        templateId: template?.id || "default",
        templateVersion: template?.version || 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        starred: false,
      }
    : null;

  const pageTitle =
    addMode === "extract"
      ? language === "de"
        ? "Aus Text oder Bild"
        : isRTL
        ? "استخراج از متن یا تصویر"
        : "Extract from Text or Image"
      : addMode === "bulk"
      ? language === "de"
        ? "Mehrere Wörter hinzufügen"
        : isRTL
        ? "افزودن چند واژه"
        : "Add Multiple Words"
      : language === "de"
      ? "Lernkarte hinzufügen"
      : isRTL
      ? "افزودن فلش‌کارت"
      : "Add Flashcard";

  return (
    <div
      className={`min-h-screen bg-[#F5F6FC] dark:bg-[#0D0F18] text-[#15192C] dark:text-[#F3F4F8] antialiased pb-24 flex flex-col relative overflow-x-hidden ${
        isRTL ? "font-body-fa" : "font-sans"
      }`}
    >
      {/* Subtle Ambient Top Glow — consistent with Home, Setup & Card Library */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-72 -z-10 bg-[radial-gradient(ellipse_at_top,_rgba(109,93,251,0.11),_transparent_70%)] dark:bg-[radial-gradient(ellipse_at_top,_rgba(92,74,228,0.16),_transparent_70%)]"
      />

      <div className="w-full max-w-[400px] mx-auto flex flex-col flex-1 relative">
        {/* Sticky Translucent Header */}
        <header className="sticky top-0 z-30 bg-[#F5F6FC]/92 dark:bg-[#0D0F18]/92 backdrop-blur-md px-4 h-12 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              if (addMode === "bulk" || addMode === "extract") {
                setAddMode("single");
              } else {
                navigate(-1);
              }
            }}
            aria-label={t.common.back}
            className="w-8.5 h-8.5 rounded-[11px] flex items-center justify-center bg-white dark:bg-[#1A1F31] text-[#15192C] dark:text-white border border-slate-200/90 dark:border-[#2E354E] shadow-[0_2px_8px_rgba(15,23,42,0.04)] dark:shadow-[0_4px_12px_rgba(0,0,0,0.24)] hover:border-[#635BFF]/45 dark:hover:border-[#6A5AE0]/60 active:scale-95 transition-all cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#635BFF]/50"
          >
            <span className="material-symbols-outlined text-[19px]">
              {isRTL ? "arrow_forward" : "arrow_back"}
            </span>
          </button>

          <h1
            className={`text-[17px] font-extrabold text-[#15192C] dark:text-white tracking-tight truncate ${
              isRTL ? "font-card-title-fa" : "font-sans"
            }`}
          >
            {pageTitle}
          </h1>

          <div className="w-8.5 h-8.5 shrink-0" aria-hidden="true" />
        </header>

        {/* Segmented 3-Mode Tab Control */}
        <div className="px-4 pt-1 pb-2">
          <div
            role="tablist"
            aria-label={pageTitle}
            className="grid grid-cols-3 p-1 bg-white dark:bg-[#1A1F31] rounded-[15px] border border-slate-200/90 dark:border-[#2E354E] shadow-[0_4px_14px_rgba(15,23,42,0.04)] dark:shadow-[0_6px_18px_rgba(0,0,0,0.26)] gap-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={addMode === "single"}
              id="mode-single-pill"
              onClick={() => setAddMode("single")}
              className={`h-8.5 rounded-[11px] text-[12px] transition-all flex items-center justify-center gap-1 cursor-pointer active:scale-[0.98] whitespace-nowrap px-1.5 ${
                isRTL ? "font-card-title-fa" : "font-sans"
              } ${
                addMode === "single"
                  ? "bg-gradient-to-r from-[#635BFF] to-[#7466FF] dark:from-[#6A5AE0] dark:to-[#7B6CF6] text-white font-extrabold shadow-[0_3px_10px_rgba(99,91,255,0.34)]"
                  : "text-slate-500 dark:text-[#9CA4BC] hover:text-[#15192C] dark:hover:text-white font-semibold"
              }`}
            >
              <span className="material-symbols-outlined text-[15px]">
                edit_square
              </span>
              <span className="truncate">
                {language === "de" ? "Einzeln" : isRTL ? "تکی" : "Single"}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={addMode === "bulk"}
              id="mode-bulk-pill"
              onClick={() => setAddMode("bulk")}
              className={`h-8.5 rounded-[11px] text-[12px] transition-all flex items-center justify-center gap-1 cursor-pointer active:scale-[0.98] whitespace-nowrap px-1.5 ${
                isRTL ? "font-card-title-fa" : "font-sans"
              } ${
                addMode === "bulk"
                  ? "bg-gradient-to-r from-[#635BFF] to-[#7466FF] dark:from-[#6A5AE0] dark:to-[#7B6CF6] text-white font-extrabold shadow-[0_3px_10px_rgba(99,91,255,0.34)]"
                  : "text-slate-500 dark:text-[#9CA4BC] hover:text-[#15192C] dark:hover:text-white font-semibold"
              }`}
            >
              <span className="material-symbols-outlined text-[15px]">
                playlist_add
              </span>
              <span className="truncate">
                {language === "de" ? "Mehrere" : isRTL ? "چندتایی" : "Multiple"}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={addMode === "extract"}
              id="mode-extract-pill"
              onClick={() => setAddMode("extract")}
              className={`h-8.5 rounded-[11px] text-[12px] transition-all flex items-center justify-center gap-1 cursor-pointer active:scale-[0.98] whitespace-nowrap px-1.5 ${
                isRTL ? "font-card-title-fa" : "font-sans"
              } ${
                addMode === "extract"
                  ? "bg-gradient-to-r from-[#635BFF] to-[#7466FF] dark:from-[#6A5AE0] dark:to-[#7B6CF6] text-white font-extrabold shadow-[0_3px_10px_rgba(99,91,255,0.34)]"
                  : "text-slate-500 dark:text-[#9CA4BC] hover:text-[#15192C] dark:hover:text-white font-semibold"
              }`}
            >
              <span className="material-symbols-outlined text-[15px]">
                document_scanner
              </span>
              <span className="truncate">
                {language === "de" ? "Extrahieren" : isRTL ? "استخراج" : "Extract"}
              </span>
            </button>
          </div>
        </div>

        {/* Main Workspace Container */}
        <main className="flex-1 px-4 pt-1 pb-4 flex flex-col gap-3.5">
          {addMode === "extract" ? (
            <ExtractVocabularyView
              onConfirmSelection={(terms) => {
                setExtractedTermsForBulk(terms);
                setAddMode("bulk");
              }}
              onCancel={() => setAddMode("single")}
            />
          ) : addMode === "bulk" ? (
            <BulkAddView
              template={template}
              onSwitchToSingle={() => setAddMode("single")}
              onSwitchToExtract={() => setAddMode("extract")}
              initialTerms={extractedTermsForBulk}
              initialAutoStart={extractedTermsForBulk.length > 0}
            />
          ) : (
            <>
              {/* Single Word Primary Card */}
              <form onSubmit={handleGenerate} className="flex flex-col gap-3.5">
                <section className="rounded-[20px] bg-white dark:bg-[#1A1F31] border border-slate-200/90 dark:border-[#2E354E] p-3.5 shadow-[0_6px_18px_rgba(15,23,42,0.04)] dark:shadow-[0_10px_24px_rgba(0,0,0,0.28)] flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-7.5 h-7.5 rounded-[10px] bg-[#ECE9FF] dark:bg-[#2F2466] text-[#5B4AF4] dark:text-[#A394FF] flex items-center justify-center shrink-0">
                        <span className="material-symbols-outlined text-[17px]">
                          translate
                        </span>
                      </div>
                      <label
                        htmlFor="single-term-input"
                        className={`text-[13px] font-extrabold text-[#15192C] dark:text-white truncate ${
                          isRTL ? "font-card-title-fa" : "font-sans"
                        }`}
                      >
                        {language === "de"
                          ? "Deutsches Wort oder Ausdruck"
                          : isRTL
                          ? "واژه یا عبارت آلمانی"
                          : "German Word or Expression"}
                      </label>
                    </div>
                  </div>

                  {/* German Word / Phrase Input Field */}
                  <div className="h-11 rounded-[13px] bg-[#F5F6FC] dark:bg-[#121625] border border-slate-200/90 dark:border-[#2A314A] px-3 flex items-center gap-2 focus-within:border-[#635BFF] dark:focus-within:border-[#8075FF] focus-within:ring-2 focus-within:ring-[#635BFF]/15 dark:focus-within:ring-[#8075FF]/20 transition-all">
                    <input
                      id="single-term-input"
                      type="text"
                      dir="ltr"
                      value={term}
                      onChange={(e) => setTerm(e.target.value)}
                      disabled={loading}
                      placeholder="z. B. die Entscheidung, ausfallen..."
                      className="flex-1 min-w-0 bg-transparent text-[14.5px] font-semibold text-[#15192C] dark:text-white focus:outline-none font-body-md placeholder:text-slate-400/75 dark:placeholder:text-[#66708A] disabled:opacity-70"
                      autoFocus
                    />
                    {term && !loading && (
                      <button
                        type="button"
                        onClick={() => setTerm("")}
                        className="w-6 h-6 rounded-full flex items-center justify-center text-slate-400 dark:text-[#8E96B0] hover:text-[#15192C] dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0"
                        title={t.common.close}
                        aria-label={t.common.close}
                      >
                        <span className="material-symbols-outlined text-[15px]">
                          close
                        </span>
                      </button>
                    )}
                  </div>

                  {/* Prominent Purple Gradient Generate Button */}
                  <button
                    type="submit"
                    id="generate-card-button"
                    disabled={!term.trim() || loading}
                    className="w-full h-11 rounded-[14px] bg-gradient-to-r from-[#635BFF] via-[#6C5CE7] to-[#7C6BF8] dark:from-[#6A5AE0] dark:via-[#635BFF] dark:to-[#7B6CF6] text-white flex items-center justify-center gap-2 font-extrabold text-[13px] shadow-[0_8px_20px_-4px_rgba(99,91,255,0.44)] dark:shadow-[0_8px_20px_-4px_rgba(99,91,255,0.36)] hover:brightness-105 active:scale-[0.985] transition-all duration-150 cursor-pointer disabled:opacity-45 disabled:shadow-none disabled:cursor-not-allowed"
                  >
                    {loading ? (
                      <div className="flex items-center gap-2">
                        <span className="w-4 h-4 rounded-full border-2 border-white border-t-transparent animate-spin" />
                        <span className="text-[12.5px]">
                          {language === "de"
                            ? "Lernkarte wird erstellt..."
                            : isRTL
                            ? "در حال ساخت فلش‌کارت هوشمند..."
                            : "Generating flashcard..."}
                        </span>
                      </div>
                    ) : (
                      <>
                        <span className="material-symbols-outlined text-[18px] text-amber-200">
                          auto_awesome
                        </span>
                        <span>
                          {language === "de"
                            ? "Lernkarte generieren"
                            : isRTL
                            ? "تولید فلش‌کارت"
                            : "Generate Flashcard"}
                        </span>
                      </>
                    )}
                  </button>
                </section>

                {/* Grouped Navigation Actions Panel (Exact Home-screen scale) */}
                {!candidate && (
                  <section className="rounded-[20px] bg-white dark:bg-[#1A1F31] border border-slate-200/90 dark:border-[#2E354E] shadow-[0_6px_18px_rgba(15,23,42,0.04)] dark:shadow-[0_10px_24px_rgba(0,0,0,0.28)] overflow-hidden">
                    {/* Row 1: Extract from Text or Image */}
                    <button
                      type="button"
                      id="switch-to-extract-from-single-button"
                      onClick={() => setAddMode("extract")}
                      className="w-full px-3.5 h-[54px] flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-white/[0.03] active:bg-slate-100 dark:active:bg-white/[0.05] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#635BFF]/50"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-[38px] h-[38px] rounded-[11px] bg-[#ECE9FF] dark:bg-[#2F2466] text-[#5B4AF4] dark:text-[#9E8FFF] flex items-center justify-center shrink-0">
                          <span className="material-symbols-outlined text-[19px]">
                            document_scanner
                          </span>
                        </div>
                        <span
                          className={`text-[13.5px] font-extrabold text-[#15192C] dark:text-white truncate ${
                            isRTL ? "text-right" : "text-left"
                          }`}
                        >
                          {language === "de"
                            ? "Aus Text oder Bild extrahieren"
                            : isRTL
                            ? "استخراج از متن یا تصویر"
                            : "Extract from Text or Image"}
                        </span>
                      </div>
                      <span
                        className={`material-symbols-outlined text-[18px] text-slate-400 dark:text-[#9CA4BC] shrink-0 ${
                          isRTL ? "rotate-180" : ""
                        }`}
                      >
                        chevron_right
                      </span>
                    </button>

                    <div className="h-px bg-slate-100 dark:bg-[#282F45] mx-3.5" />

                    {/* Row 2: Add Multiple Words */}
                    <button
                      type="button"
                      id="switch-to-bulk-add-button"
                      onClick={() => setAddMode("bulk")}
                      className="w-full px-3.5 h-[54px] flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-white/[0.03] active:bg-slate-100 dark:active:bg-white/[0.05] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#635BFF]/50"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-[38px] h-[38px] rounded-[11px] bg-[#ECE9FF] dark:bg-[#2F2466] text-[#5B4AF4] dark:text-[#9E8FFF] flex items-center justify-center shrink-0">
                          <span className="material-symbols-outlined text-[20px]">
                            playlist_add
                          </span>
                        </div>
                        <span
                          className={`text-[13.5px] font-extrabold text-[#15192C] dark:text-white truncate ${
                            isRTL ? "text-right" : "text-left"
                          }`}
                        >
                          {language === "de"
                            ? "Mehrere Wörter hinzufügen"
                            : isRTL
                            ? "افزودن چند واژه"
                            : "Add Multiple Words"}
                        </span>
                      </div>
                      <span
                        className={`material-symbols-outlined text-[18px] text-slate-400 dark:text-[#9CA4BC] shrink-0 ${
                          isRTL ? "rotate-180" : ""
                        }`}
                      >
                        chevron_right
                      </span>
                    </button>

                    <div className="h-px bg-slate-100 dark:bg-[#282F45] mx-3.5" />

                    {/* Row 3: Real-Life Situations */}
                    <button
                      type="button"
                      id="open-real-life-situations-button"
                      onClick={() => navigate("/situations")}
                      className="w-full px-3.5 h-[54px] flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-white/[0.03] active:bg-slate-100 dark:active:bg-white/[0.05] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#635BFF]/50"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-[38px] h-[38px] rounded-[11px] bg-[#ECE9FF] dark:bg-[#2F2466] text-[#5B4AF4] dark:text-[#9E8FFF] flex items-center justify-center shrink-0">
                          <span className="material-symbols-outlined text-[19px]">
                            forum
                          </span>
                        </div>
                        <span
                          className={`text-[13.5px] font-extrabold text-[#15192C] dark:text-white truncate ${
                            isRTL ? "text-right" : "text-left"
                          }`}
                        >
                          {t.home.realLifeSituationsTitle}
                        </span>
                      </div>
                      <span
                        className={`material-symbols-outlined text-[18px] text-slate-400 dark:text-[#9CA4BC] shrink-0 ${
                          isRTL ? "rotate-180" : ""
                        }`}
                      >
                        chevron_right
                      </span>
                    </button>
                  </section>
                )}
              </form>

              {/* Clean Loading State */}
              {loading && (
                <div
                  id="generation-loading-state"
                  className="rounded-[20px] bg-white dark:bg-[#1A1F31] border border-slate-200/90 dark:border-[#2E354E] p-6 flex flex-col items-center justify-center gap-2.5 shadow-[0_6px_18px_rgba(15,23,42,0.04)] dark:shadow-[0_10px_24px_rgba(0,0,0,0.28)] text-center animate-fade-in"
                >
                  <div className="w-7 h-7 rounded-full border-2 border-[#635BFF] dark:border-[#8075FF] border-t-transparent animate-spin" />
                  <p className="text-[13px] font-bold text-[#15192C] dark:text-white">
                    {language === "de"
                      ? "Lernkarte wird mit KI erstellt..."
                      : isRTL
                      ? "در حال ساخت فلش‌کارت با هوش مصنوعی..."
                      : "Generating flashcard with AI..."}
                  </p>
                </div>
              )}

              {/* Compact User-friendly Error State with Retry Button */}
              {generationFailed && !loading && (
                <div
                  id="generation-error-box"
                  className="rounded-[20px] bg-white dark:bg-[#1A1F31] border border-rose-200 dark:border-rose-500/35 p-3.5 shadow-[0_6px_18px_rgba(15,23,42,0.04)] dark:shadow-[0_10px_24px_rgba(0,0,0,0.28)] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-2.5">
                    <div className="w-9 h-9 rounded-[12px] bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-[19px]">
                        {generationUserError?.type === "offline"
                          ? "wifi_off"
                          : generationUserError?.type === "overload"
                          ? "schedule"
                          : "info"}
                      </span>
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <p className="text-[13px] font-extrabold text-[#15192C] dark:text-white">
                        {generationUserError?.title ||
                          (language === "de"
                            ? "Lernkarte konnte derzeit nicht erstellt werden."
                            : isRTL
                            ? "فعلاً امکان ساخت فلش‌کارت وجود ندارد."
                            : "Unable to generate flashcard right now.")}
                      </p>
                      <p className="text-[11.5px] text-slate-500 dark:text-[#9CA4BC] leading-relaxed">
                        {generationUserError?.message ||
                          (language === "de"
                            ? "Bitte versuchen Sie es in wenigen Augenblicken erneut."
                            : isRTL
                            ? "لطفاً چند لحظه دیگر دوباره تلاش کنید."
                            : "Please try again in a moment.")}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    id="retry-generate-button"
                    onClick={() => handleGenerate()}
                    disabled={loading || !term.trim()}
                    className="px-3.5 h-9 rounded-[12px] bg-[#635BFF] dark:bg-[#6A5AE0] text-white font-bold text-[12px] hover:brightness-105 transition active:scale-95 shadow-[0_3px_10px_rgba(99,91,255,0.28)] cursor-pointer shrink-0 self-end sm:self-center flex items-center gap-1.5"
                  >
                    <span className="material-symbols-outlined text-[16px]">
                      refresh
                    </span>
                    <span>
                      {language === "de"
                        ? "Erneut versuchen"
                        : isRTL
                        ? "تلاش دوباره"
                        : "Retry"}
                    </span>
                  </button>
                </div>
              )}

              {revisionError && (
                <div className="p-3 rounded-[16px] bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30 text-[12px] font-semibold flex items-center gap-2">
                  <span className="material-symbols-outlined text-[18px] shrink-0">
                    error
                  </span>
                  <span>{revisionError}</span>
                </div>
              )}

              {saveError && (
                <div className="p-3 rounded-[16px] bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30 text-[12px] font-semibold flex items-center gap-2">
                  <span className="material-symbols-outlined text-[18px] shrink-0">
                    error
                  </span>
                  <span>{saveError}</span>
                </div>
              )}

              {/* Primary Preview Actions (Above Front Mode & Card Preview) */}
              {candidate && (
                <section
                  data-testid="preview-primary-actions"
                  className="flex flex-col gap-2"
                >
                  {/* Save to Box 1 — Full-width primary purple button */}
                  <button
                    type="button"
                    data-testid="save-to-box-1-button"
                    onClick={() => handleSave()}
                    disabled={loading || isSavingRef.current}
                    className="w-full h-11.5 rounded-[15px] bg-gradient-to-r from-[#635BFF] via-[#6C5CE7] to-[#7C6BF8] dark:from-[#6A5AE0] dark:via-[#635BFF] dark:to-[#7B6CF6] text-white font-extrabold text-[13.5px] shadow-[0_8px_22px_-4px_rgba(99,91,255,0.45)] flex items-center justify-center gap-2 hover:brightness-105 active:scale-[0.985] transition-all cursor-pointer disabled:opacity-45"
                  >
                    <span className="material-symbols-outlined text-[19px]">
                      check_circle
                    </span>
                    <span>{t.addCard.saveToBox1}</span>
                  </button>

                  {/* Smart Fix — Full-width secondary button directly below Save */}
                  <button
                    type="button"
                    data-testid="smart-fix-button"
                    onClick={() => setShowReviseSheet(!showReviseSheet)}
                    className={`w-full h-10 rounded-[13px] border font-bold text-[12.5px] flex items-center justify-center gap-1.5 transition-all active:scale-[0.985] cursor-pointer ${
                      showReviseSheet
                        ? "bg-[#635BFF] dark:bg-[#6A5AE0] text-white border-[#635BFF] dark:border-[#6A5AE0] shadow-[0_4px_12px_rgba(99,91,255,0.3)]"
                        : "bg-[#ECE9FF] dark:bg-[#241E4B] border-[#635BFF]/25 dark:border-[#6A5AE0]/40 text-[#5B4AF4] dark:text-[#B4A8FF] hover:brightness-95"
                    }`}
                  >
                    <span className="material-symbols-outlined text-[17px]">
                      auto_awesome
                    </span>
                    <span>
                      {language === "de"
                        ? "KI-Korrektur"
                        : isRTL
                        ? "اصلاح هوشمند"
                        : "AI Revise"}
                    </span>
                  </button>
                </section>
              )}

              {/* Interactive Sheet: AI Revision (expands directly under Smart Fix) */}
              {candidate && showReviseSheet && (
                <section
                  dir={direction}
                  className="rounded-[20px] bg-white dark:bg-[#1A1F31] border border-slate-200/90 dark:border-[#2E354E] p-3.5 flex flex-col gap-3 shadow-[0_6px_18px_rgba(15,23,42,0.05)] dark:shadow-[0_10px_24px_rgba(0,0,0,0.28)] animate-in fade-in duration-150"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-[#5B4AF4] dark:text-[#A394FF]">
                      <span className="material-symbols-outlined text-[18px]">
                        psychology
                      </span>
                      <span className="text-[12.5px] font-extrabold text-[#15192C] dark:text-white">
                        {language === "de"
                          ? "Anweisung zur Überarbeitung..."
                          : isRTL
                          ? "دستور به جمینای برای اصلاح..."
                          : "Instruction to revise card..."}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowReviseSheet(false)}
                      className="w-7 h-7 rounded-full flex items-center justify-center text-slate-400 dark:text-[#8E96B0] hover:text-[#15192C] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] transition cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[16px]">
                        close
                      </span>
                    </button>
                  </div>

                  {/* Quick suggestion chips */}
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
                    <span className="text-[11px] font-bold shrink-0 text-slate-500 dark:text-[#9CA4BC]">
                      {isRTL
                        ? "پیشنهاد:"
                        : language === "de"
                        ? "Vorschlag:"
                        : "Suggestion:"}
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
                        text:
                          t?.addCard?.suggestionSimplerExample ||
                          "مثال ساده‌تر بزن",
                        isExample: false,
                      },
                      {
                        key: "shorter",
                        text:
                          t?.addCard?.suggestionShorterExplanation ||
                          "توضیح را کمی کوتاه‌تر کن",
                        isExample: false,
                      },
                      {
                        key: "synonym",
                        text:
                          t?.addCard?.suggestionBetterSynonym ||
                          "مترادف طبیعی‌تری پیشنهاد بده",
                        isExample: false,
                      },
                      {
                        key: "tip",
                        text:
                          t?.addCard?.suggestionPracticalTip ||
                          "نکته کاربردی‌تری اضافه کن",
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
                        className="shrink-0 px-2.5 h-7 rounded-[10px] bg-[#F5F6FC] dark:bg-[#23293F] border border-slate-200/80 dark:border-[#343C58] text-[#15192C] dark:text-[#E2E6F3] text-[11px] font-semibold hover:border-[#635BFF]/50 dark:hover:border-[#6A5AE0]/60 transition flex items-center gap-1 cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[13px] text-[#5B4AF4] dark:text-[#A394FF]">
                          add
                        </span>
                        <span>{item.text}</span>
                      </button>
                    ))}
                  </div>

                  {/* Input Composer Row */}
                  <div className="flex items-center gap-2">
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
                      className="flex-1 h-10 bg-[#F5F6FC] dark:bg-[#121625] text-[#15192C] dark:text-white text-[12.5px] font-medium rounded-[12px] border border-slate-200/90 dark:border-[#2A314A] px-3 focus:outline-none focus:border-[#635BFF] dark:focus:border-[#8075FF] placeholder:text-slate-400 dark:placeholder:text-[#66708A]"
                    />
                    <button
                      type="button"
                      disabled={!revisionInstruction.trim() || revising}
                      onClick={handleRevise}
                      aria-label={t?.addCard?.sendRevision || "ارسال به جمینای"}
                      title={t?.addCard?.sendRevision || "ارسال به جمینای"}
                      className="w-10 h-10 rounded-[12px] bg-[#635BFF] dark:bg-[#6A5AE0] text-white flex items-center justify-center hover:brightness-105 active:scale-95 shadow-[0_3px_10px_rgba(99,91,255,0.3)] transition shrink-0 cursor-pointer disabled:opacity-45"
                    >
                      {revising ? (
                        <span className="w-4 h-4 rounded-full border-2 border-white border-t-transparent animate-spin" />
                      ) : (
                        <span className="material-symbols-outlined text-[18px]">
                          send
                        </span>
                      )}
                    </button>
                  </div>

                  {/* Active revision status */}
                  {revising && (
                    <div
                      className="flex items-center gap-2 text-[#5B4AF4] dark:text-[#A394FF] text-[11.5px] font-semibold px-1"
                      dir={direction}
                    >
                      <span className="w-3 h-3 rounded-full border-2 border-[#635BFF] dark:border-[#A394FF] border-t-transparent animate-spin" />
                      <span>
                        {t?.addCard?.revisingWithExample ||
                          "در حال تحلیل مثال و به‌روزرسانی هوشمند معنی..."}
                      </span>
                    </div>
                  )}
                </section>
              )}

              {/* Front Mode Switch: Cloze vs Word vs Word (Fa) */}
              {candidate && (
                <div className="flex items-center justify-center">
                  <div className="bg-white dark:bg-[#1A1F31] p-1 rounded-[14px] flex w-full border border-slate-200/90 dark:border-[#2E354E] shadow-[0_2px_10px_rgba(15,23,42,0.03)] dark:shadow-[0_4px_14px_rgba(0,0,0,0.22)] gap-1">
                    <button
                      type="button"
                      onClick={() => setFrontMode("cloze")}
                      className={`flex-1 h-8 rounded-[10px] font-bold text-[12px] transition-all cursor-pointer ${
                        frontMode === "cloze"
                          ? "bg-[#ECE9FF] dark:bg-[#2F2466] text-[#5B4AF4] dark:text-[#C0B6FF]"
                          : "text-slate-500 dark:text-[#9CA4BC] hover:text-[#15192C] dark:hover:text-white"
                      }`}
                    >
                      {language === "de" ? "Lückentext" : isRTL ? "جای‌خالی" : "Cloze"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setFrontMode("word")}
                      className={`flex-1 h-8 rounded-[10px] font-bold text-[12px] transition-all cursor-pointer ${
                        frontMode === "word"
                          ? "bg-[#ECE9FF] dark:bg-[#2F2466] text-[#5B4AF4] dark:text-[#C0B6FF]"
                          : "text-slate-500 dark:text-[#9CA4BC] hover:text-[#15192C] dark:hover:text-white"
                      }`}
                    >
                      {language === "de" ? "Wort" : isRTL ? "واژه" : "Word"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setFrontMode("word-meaning")}
                      className={`flex-1 h-8 rounded-[10px] font-bold text-[12px] transition-all cursor-pointer ${
                        frontMode === "word-meaning" ||
                        (frontMode as string) === "word-persian"
                          ? "bg-[#ECE9FF] dark:bg-[#2F2466] text-[#5B4AF4] dark:text-[#C0B6FF]"
                          : "text-slate-500 dark:text-[#9CA4BC] hover:text-[#15192C] dark:hover:text-white"
                      }`}
                    >
                      {t.studySetup.wordMeaningMode}
                    </button>
                  </div>
                </div>
              )}

              {/* Structured Flashcard Preview (Edit icon is integrated next to speaker in card toolbar) */}
              {template && candidate && (
                <FlashcardRenderer
                  card={candidate}
                  template={template}
                  displayMode="both"
                  frontMode={frontMode}
                  onEdit={() => setIsEditModalOpen(true)}
                  onDraftCardUpdate={(updated) => setCandidate(updated)}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Duplicate Card Warning Dialog */}
      {duplicateFoundCard && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-sm">
          <div
            className="w-full max-w-sm bg-white dark:bg-[#1A1F31] rounded-[24px] p-5 border border-slate-200/90 dark:border-[#2E354E] shadow-2xl space-y-4 animate-in fade-in zoom-in-95 duration-150"
            dir={direction}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-[14px] bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[22px]">
                  warning
                </span>
              </div>
              <div className="space-y-1">
                <h3 className="text-[15.5px] font-extrabold text-[#15192C] dark:text-white">
                  {language === "de"
                    ? "Doppeltes Wort im Leitner-Kasten"
                    : isRTL
                    ? "واژه تکراری در جعبه لایتنر"
                    : "Duplicate Word in Leitner Box"}
                </h3>
                <p className="text-[12.5px] text-slate-600 dark:text-[#B0B8D0] leading-relaxed">
                  {language === "de"
                    ? `Die Karte „${duplicateFoundCard.term}“ existiert bereits. Möchten Sie sie öffnen oder trotzdem eine neue speichern?`
                    : isRTL
                    ? `کارت «${duplicateFoundCard.term}» از قبل در جعبه لایتنر شما وجود دارد. می‌خواهید کارت موجود را باز کنید یا کارت جدیدی با این واژه بسازید؟`
                    : `The card "${duplicateFoundCard.term}" already exists in your Leitner box. Open the existing card or save a new one?`}
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-2 pt-2 border-t border-slate-100 dark:border-[#282F45]">
              <button
                type="button"
                onClick={() => navigate(`/cards/${duplicateFoundCard.id}`)}
                className="w-full h-10 rounded-[13px] bg-[#ECE9FF] dark:bg-[#2F2466] text-[#5B4AF4] dark:text-[#B4A8FF] text-[12.5px] font-bold hover:brightness-95 transition flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">
                  visibility
                </span>
                <span>
                  {language === "de"
                    ? "Vorhandene Karte öffnen"
                    : isRTL
                    ? "مشاهده کارت موجود"
                    : "View Existing Card"}
                </span>
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setDuplicateFoundCard(null)}
                  className="flex-1 h-10 rounded-[13px] border border-slate-200 dark:border-[#343C58] text-slate-600 dark:text-[#B0B8D0] text-[12.5px] font-semibold hover:bg-slate-50 dark:hover:bg-white/[0.04] transition cursor-pointer"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDuplicateFoundCard(null);
                    handleSave(true);
                  }}
                  className="flex-1 h-10 rounded-[13px] bg-[#635BFF] dark:bg-[#6A5AE0] text-white text-[12.5px] font-bold hover:brightness-105 transition cursor-pointer"
                >
                  {t.addCard.duplicateWarningKeepBoth}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Flashcard Edit Modal (Manual, AI, Simple Example) */}
      {isEditModalOpen && previewCardForEdit && (
        <FlashcardEditModal
          card={previewCardForEdit}
          template={template}
          isOpen={isEditModalOpen}
          onClose={() => setIsEditModalOpen(false)}
          onSave={(updatedCard) => {
            const preservedLang = resolveCardOutputLanguage(updatedCard);
            setCandidate({
              term: updatedCard.term,
              canonicalForm: updatedCard.canonicalForm,
              partOfSpeech: updatedCard.partOfSpeech,
              outputLanguage: preservedLang,
              primaryMeaning: updatedCard.primaryMeaning,
              secondaryMeaning:
                preservedLang === "en" ? null : updatedCard.secondaryMeaning,
              synonym: updatedCard.synonym,
              exampleFull: updatedCard.exampleFull,
              exampleCloze: updatedCard.exampleCloze,
              exampleTranslation: updatedCard.exampleTranslation,
              transformedExample: updatedCard.transformedExample ?? null,
              transformedExampleTranslation:
                updatedCard.transformedExampleTranslation ?? null,
              grammar: updatedCard.grammar,
              explanation: updatedCard.explanation,
              etymology: updatedCard.etymology ?? null,
              noSynonym: updatedCard.noSynonym,
              nuance: updatedCard.nuance,
              similarWords: updatedCard.similarWords,
            });
            setIsEditModalOpen(false);
          }}
        />
      )}
    </div>
  );
};
