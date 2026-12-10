import React, { useState } from "react";
import type { Flashcard, FlashcardOutput, CardTemplate } from "../../types";
import { FlashcardService } from "../../services/FlashcardService";
import { GeminiService } from "../../services/GeminiService";
import { normalizeClozeString, generateClozeFromFullSentence } from "../../utils/flashcardValidator";
import { countWhitespaceGermanWords } from "../../utils/simplerExampleValidator";
import { useLanguage } from "../../context/LanguageContext";
import { HighlightedGermanExample } from "./HighlightedGermanExample";
import {
  isTransformedExampleApplicable,
  isVerbCard,
} from "../../utils/backSectionRegistry";
import { resolveCardOutputLanguage } from "../../utils/cardLanguage";

export type EditModalTab = "manual" | "ai" | "simpleExample";

interface FlashcardEditModalProps {
  card: Flashcard;
  template?: CardTemplate | null;
  isOpen: boolean;
  onClose: () => void;
  onSave: (updatedCard: Flashcard) => void;
  defaultTab?: EditModalTab;
}

export const FlashcardEditModal: React.FC<FlashcardEditModalProps> = ({
  card,
  template,
  isOpen,
  onClose,
  onSave,
  defaultTab = "manual",
}) => {
  if (!isOpen) return null;

  const { t, direction, isRTL, language } = useLanguage();
  const [activeTab, setActiveTab] = useState<EditModalTab>(defaultTab);
  const [formData, setFormData] = useState<Flashcard>({ ...card });
  const [saving, setSaving] = useState(false);
  const cardOutputLanguage = resolveCardOutputLanguage(formData);
  const isCardOutputPersian = cardOutputLanguage === "fa";
  const cardContentDir: "rtl" | "ltr" = isCardOutputPersian ? "rtl" : "ltr";
  const cardContentFont = isCardOutputPersian ? "font-body-fa" : "font-body-md";

  // AI Revision State
  const [revisionPrompt, setRevisionPrompt] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiCandidate, setAiCandidate] = useState<FlashcardOutput | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  // Simple Example State (One-Click)
  const [simpleExampleLoading, setSimpleExampleLoading] = useState(false);
  const [simpleExampleCandidate, setSimpleExampleCandidate] = useState<FlashcardOutput | null>(null);
  const [simpleExampleError, setSimpleExampleError] = useState<string | null>(null);

  const [generatingTransformed, setGeneratingTransformed] = useState(false);

  const handleAutoTransformedExample = async () => {
    if (!formData.exampleFull?.trim() || generatingTransformed || !isTransformedExampleApplicable(formData)) {
      return;
    }
    setGeneratingTransformed(true);
    try {
      const patch = await GeminiService.generateMissingSection(
        "transformedExample",
        {
          ...formData,
          transformedExample: null,
          transformedExampleTranslation: null,
        },
        template?.generationInstructions
      );
      setFormData((prev) => ({
        ...prev,
        transformedExample: patch.transformedExample ?? null,
        transformedExampleTranslation: patch.transformedExampleTranslation ?? null,
      }));
    } catch (err) {
      console.warn("Failed to auto-generate transformed example:", err);
    } finally {
      setGeneratingTransformed(false);
    }
  };

  // Manual save handler
  const handleSaveManual = async () => {
    if (!formData.term.trim() || !formData.primaryMeaning.trim()) {
      alert(language === "de" ? "Bitte Wort und persische Bedeutung eingeben." : isRTL ? "لطفاً واژه و معنی اصلی را وارد کنید." : "Please enter word and meaning.");
      return;
    }

    setSaving(true);
    try {
      const normalizedCloze = normalizeClozeString(formData.exampleCloze);
      const preservedOutputLanguage = resolveCardOutputLanguage(card);
      const updated: Flashcard = {
        ...formData,
        outputLanguage: preservedOutputLanguage,
        explanationLanguage: preservedOutputLanguage,
        secondaryMeaning:
          preservedOutputLanguage === "en" ? null : formData.secondaryMeaning ?? null,
        exampleCloze: normalizedCloze,
        updatedAt: new Date().toISOString(),
      };

      const applicable = isTransformedExampleApplicable(updated);
      const exampleChanged =
        (updated.exampleFull || "").trim() !== (card.exampleFull || "").trim();
      const transformedUnchangedByUser =
        (updated.transformedExample || "").trim() ===
        (card.transformedExample || "").trim();

      if (!applicable || !updated.exampleFull.trim()) {
        updated.transformedExample = null;
        updated.transformedExampleTranslation = null;
      } else if (exampleChanged && transformedUnchangedByUser) {
        try {
          const patch = await GeminiService.generateMissingSection(
            "transformedExample",
            {
              ...updated,
              transformedExample: null,
              transformedExampleTranslation: null,
            },
            template?.generationInstructions
          );
          updated.transformedExample = patch.transformedExample ?? null;
          updated.transformedExampleTranslation =
            patch.transformedExampleTranslation ?? null;
        } catch (genErr) {
          console.warn(
            "Could not auto-update transformedExample after manual exampleFull edit; clearing outdated transformedExample:",
            genErr
          );
          updated.transformedExample = null;
          updated.transformedExampleTranslation = null;
        }
      }

      if (card.id && card.id !== "temp-preview") {
        await FlashcardService.updateFlashcardContent(updated);
      }
      onSave(updated);
      onClose();
    } catch (err: any) {
      console.error("Save card error:", err);
      alert(err.message || (language === "de" ? "Fehler beim Speichern der Karte" : isRTL ? "خطا در ذخیره فلش‌کارت" : "Error saving flashcard"));
    } finally {
      setSaving(false);
    }
  };

  // Helper to auto-generate cloze from exampleFull
  const handleAutoCloze = () => {
    if (!formData.exampleFull) return;
    const generated = generateClozeFromFullSentence(
      formData.exampleFull,
      formData.term,
      formData.canonicalForm
    );
    setFormData((prev) => ({ ...prev, exampleCloze: generated }));
  };

  // Helper to insert ellipsis [...] at cursor or append
  const handleInsertEllipsis = () => {
    setFormData((prev) => ({
      ...prev,
      exampleCloze: prev.exampleCloze ? `${prev.exampleCloze} […]` : "[…]",
    }));
  };

  // AI revision handler
  const handleAiRevise = async () => {
    if (!revisionPrompt.trim() || aiLoading) return;
    setAiLoading(true);
    setAiError(null);

    try {
      const revised = await GeminiService.reviseFlashcard(
        card,
        revisionPrompt.trim(),
        template?.generationInstructions
      );
      setAiCandidate(revised);
    } catch (err: any) {
      console.error("AI revise error:", err);
      setAiError(err.message || (language === "de" ? "Fehler bei der KI-Überarbeitung. Bitte versuchen Sie es erneut." : isRTL ? "خطا در اصلاح هوشمند با هوش مصنوعی. لطفاً دوباره تلاش کنید." : "Error revising card with AI. Please try again."));
    } finally {
      setAiLoading(false);
    }
  };

  // AI complete regeneration handler
  const handleAiRegenerate = async () => {
    if (aiLoading) return;
    setAiLoading(true);
    setAiError(null);

    try {
      const cardLang = resolveCardOutputLanguage(card);
      const generated = await GeminiService.generateFlashcard(
        card.term,
        template?.generationInstructions,
        cardLang
      );
      setAiCandidate({
        ...generated,
        outputLanguage: cardLang,
        etymology: card.etymology ?? null,
      });
    } catch (err: any) {
      console.error("AI regenerate error:", err);
      setAiError(err.message || (language === "de" ? "Fehler beim Neugenerieren der Karte." : isRTL ? "خطا در تولید مجدد کارت." : "Error regenerating card."));
    } finally {
      setAiLoading(false);
    }
  };

  // Accept AI preview
  const handleAcceptAiCandidate = async () => {
    if (!aiCandidate) return;
    setSaving(true);
    try {
      const preservedLang = resolveCardOutputLanguage(card);
      const updated: Flashcard = {
        ...card,
        ...aiCandidate,
        outputLanguage: aiCandidate.outputLanguage || preservedLang,
        explanationLanguage: aiCandidate.outputLanguage || preservedLang,
        secondaryMeaning:
          (aiCandidate.outputLanguage || preservedLang) === "en"
            ? null
            : aiCandidate.secondaryMeaning ?? card.secondaryMeaning ?? null,
        etymology: aiCandidate.etymology ?? card.etymology ?? null,
        updatedAt: new Date().toISOString(),
      };
      if (card.id && card.id !== "temp-preview") {
        await FlashcardService.updateFlashcardContent(updated);
      }
      onSave(updated);
      onClose();
    } catch (err: any) {
      console.error("Accept AI candidate error:", err);
      alert(err.message || (language === "de" ? "Fehler beim Übernehmen der überarbeiteten Karte." : isRTL ? "خطا در اعمال فلش‌کارت اصلاح‌شده" : "Error applying revised card."));
    } finally {
      setSaving(false);
    }
  };

  // Reject AI candidate & stay in modal
  const handleRejectAiCandidate = () => {
    setAiCandidate(null);
    setAiError(null);
  };

  // Simple Example generation handler (One-click)
  const handleGenerateSimpleExample = async () => {
    if (simpleExampleLoading) return;
    setSimpleExampleLoading(true);
    setSimpleExampleError(null);

    try {
      // Use "مثال ساده" instruction to trigger the 5–8 words pipeline in geminiPipeline.ts
      const revised = await GeminiService.reviseFlashcard(
        card,
        "مثال ساده",
        template?.generationInstructions
      );
      setSimpleExampleCandidate(revised);
    } catch (err: any) {
      console.error("Simple example generation error:", err);
      setSimpleExampleError(
        err.message ||
          (language === "de"
            ? "Fehler beim Erstellen eines einfachen Beispiels. Bitte erneut versuchen."
            : isRTL
            ? "خطا در تولید مثال ساده. لطفاً دوباره تلاش کنید."
            : "Error generating simple example. Please try again.")
      );
    } finally {
      setSimpleExampleLoading(false);
    }
  };

  // Switch to Simple Example tab and auto-generate if needed
  const handleSelectSimpleExampleTab = () => {
    setActiveTab("simpleExample");
    if (!simpleExampleCandidate && !simpleExampleLoading) {
      handleGenerateSimpleExample();
    }
  };

  // Accept Simple Example
  const handleAcceptSimpleExample = async () => {
    if (!simpleExampleCandidate) return;
    setSaving(true);
    try {
      const normalizedCloze = normalizeClozeString(simpleExampleCandidate.exampleCloze);
      // Strictly update only example sentence fields and primaryMeaning order (if changed).
      // Never overwrite unrelated grammar, custom image, review stats, or Leitner box.
      const applicable = isTransformedExampleApplicable(card);
      const preservedLang = resolveCardOutputLanguage(card);
      const updated: Flashcard = {
        ...card,
        outputLanguage: preservedLang,
        explanationLanguage: preservedLang,
        exampleFull: simpleExampleCandidate.exampleFull,
        exampleCloze: normalizedCloze,
        exampleTranslation: simpleExampleCandidate.exampleTranslation,
        transformedExample: applicable
          ? simpleExampleCandidate.transformedExample ?? null
          : null,
        transformedExampleTranslation: applicable
          ? simpleExampleCandidate.transformedExampleTranslation ?? null
          : null,
        primaryMeaning: simpleExampleCandidate.primaryMeaning || card.primaryMeaning,
        updatedAt: new Date().toISOString(),
      };

      if (card.id && card.id !== "temp-preview") {
        await FlashcardService.updateFlashcardContent(updated);
      }
      onSave(updated);
      onClose();
    } catch (err: any) {
      console.error("Accept simple example error:", err);
      alert(
        err.message ||
          (language === "de"
            ? "Fehler beim Übernehmen des Beispiels."
            : isRTL
            ? "خطا در اعمال مثال ساده"
            : "Error applying simple example.")
      );
    } finally {
      setSaving(false);
    }
  };

  // Try Again Simple Example
  const handleTryAgainSimpleExample = () => {
    handleGenerateSimpleExample();
  };

  // Cancel Simple Example (discard candidate & close modal)
  const handleCancelSimpleExample = () => {
    setSimpleExampleCandidate(null);
    setSimpleExampleError(null);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-sm overflow-y-auto"
    >
      <div
        className="w-full max-w-lg bg-surface-container-lowest rounded-3xl border border-outline-variant/40 shadow-2xl flex flex-col my-auto max-h-[90vh] overflow-hidden text-on-surface"
        dir={direction}
      >
        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-outline-variant/30 flex items-center justify-between bg-surface-container-low/40 shrink-0">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
              <span className="material-symbols-outlined text-[20px]">edit_note</span>
            </div>
            <div>
              <h3 className={`${isRTL ? "font-card-title-fa" : "font-sans"} text-[16px] font-bold text-on-surface leading-tight`}>
                {t.addCard.editModalTitle}
              </h3>
              <p className="text-[11px] text-secondary font-mono leading-none mt-0.5" dir="ltr">
                {card.canonicalForm || card.term}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.close}
            className="w-8 h-8 rounded-full flex items-center justify-center text-secondary hover:text-on-surface hover:bg-surface-container-high transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        {/* Tab Switcher */}
        <div className="px-4 sm:px-5 pt-3 pb-1 border-b border-outline-variant/20 grid grid-cols-3 gap-1.5 shrink-0 bg-surface-container-lowest">
          <button
            type="button"
            onClick={() => {
              setActiveTab("manual");
              setAiCandidate(null);
            }}
            className={`py-2 px-1.5 sm:px-3 rounded-xl text-[11px] sm:text-[12.5px] font-bold flex items-center justify-center gap-1 sm:gap-1.5 transition-all cursor-pointer truncate ${
              activeTab === "manual"
                ? "bg-primary-container text-on-primary shadow-sm"
                : "bg-surface-container-low text-secondary hover:text-on-surface"
            }`}
          >
            <span className="material-symbols-outlined text-[16px] shrink-0">edit</span>
            <span className="truncate">{t.addCard.manualEdit}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("ai")}
            className={`py-2 px-1.5 sm:px-3 rounded-xl text-[11px] sm:text-[12.5px] font-bold flex items-center justify-center gap-1 sm:gap-1.5 transition-all cursor-pointer truncate ${
              activeTab === "ai"
                ? "bg-primary-container text-on-primary shadow-sm"
                : "bg-surface-container-low text-secondary hover:text-on-surface"
            }`}
          >
            <span className="material-symbols-outlined text-[16px] shrink-0">auto_awesome</span>
            <span className="truncate">{t.addCard.reviseWithAI}</span>
          </button>

          <button
            type="button"
            onClick={handleSelectSimpleExampleTab}
            className={`py-2 px-1.5 sm:px-3 rounded-xl text-[11px] sm:text-[12.5px] font-bold flex items-center justify-center gap-1 sm:gap-1.5 transition-all cursor-pointer truncate ${
              activeTab === "simpleExample"
                ? "bg-primary-container text-on-primary shadow-sm"
                : "bg-surface-container-low text-secondary hover:text-on-surface"
            }`}
          >
            <span className="material-symbols-outlined text-[16px] shrink-0">bolt</span>
            <span className="truncate">{t.addCard.simpleExampleTab}</span>
          </button>
        </div>

        {/* Scrollable Content Body */}
        <div className={`flex-1 overflow-y-auto p-5 space-y-4 ${isRTL ? "text-right" : "text-left"}`}>
          {activeTab === "manual" ? (
            /* ================= MANUAL EDIT FORM ================= */
            <div className="space-y-3.5">
              {/* Term & Part of Speech */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[11px] font-bold text-secondary block mb-1">
                    {language === "de"
                      ? "Deutsches Wort (Term / Form)"
                      : isRTL
                      ? "واژه آلمانی (Term / Form)"
                      : "German Word (Term / Form)"}
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={formData.canonicalForm || formData.term}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        term: e.target.value,
                        canonicalForm: e.target.value,
                      })
                    }
                    className="w-full bg-surface-container-low rounded-xl px-3 py-2 text-[13px] border border-outline-variant/40 focus:border-primary focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-secondary block mb-1">
                    {t.flashcardLabels.partOfSpeech}
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={formData.partOfSpeech || ""}
                    onChange={(e) =>
                      setFormData({ ...formData, partOfSpeech: e.target.value })
                    }
                    placeholder="Verb, Nomen, Adjektiv..."
                    className="w-full bg-surface-container-low rounded-xl px-3 py-2 text-[13px] border border-outline-variant/40 focus:border-primary focus:outline-none"
                  />
                </div>
              </div>

              {/* Primary & Secondary Meaning */}
              <div className={`grid grid-cols-1 ${isCardOutputPersian ? "sm:grid-cols-2" : ""} gap-2.5`}>
                <div>
                  <label className="text-[11px] font-bold text-secondary block mb-1">
                    {isCardOutputPersian
                      ? t.flashcardLabels.primaryMeaning
                      : language === "fa"
                      ? "معنی انگلیسی"
                      : language === "de"
                      ? "Englische Bedeutung"
                      : "English Meaning"}{" "}
                    <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    dir={cardContentDir}
                    value={formData.primaryMeaning}
                    onChange={(e) =>
                      setFormData({ ...formData, primaryMeaning: e.target.value })
                    }
                    className={`w-full bg-surface-container-low rounded-xl px-3 py-2 text-[13px] border border-outline-variant/40 focus:border-primary focus:outline-none font-medium ${cardContentFont}`}
                  />
                </div>
                {isCardOutputPersian && (
                  <div>
                    <label className="text-[11px] font-bold text-secondary block mb-1">
                      {t.flashcardLabels.secondaryMeaning} ({t.common.optional})
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={formData.secondaryMeaning || ""}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          secondaryMeaning: e.target.value || null,
                        })
                      }
                      className="w-full bg-surface-container-low rounded-xl px-3 py-2 text-[13px] border border-outline-variant/40 focus:border-primary focus:outline-none"
                    />
                  </div>
                )}
              </div>

              {/* Grammar Details Accordion / Box */}
              <div className="p-3 bg-surface-container-low/70 rounded-2xl border border-outline-variant/30 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11.5px] font-bold text-on-surface flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-[16px] text-primary">menu_book</span>
                    <span>{t.flashcardLabels.grammar}</span>
                  </span>
                  <span className="text-[10px] text-secondary">
                    {formData.grammar?.kind === "verb"
                      ? language === "de" ? "Verb" : isRTL ? "فعل (Verb)" : "Verb"
                      : formData.grammar?.kind === "noun"
                      ? language === "de" ? "Nomen" : isRTL ? "اسم (Nomen)" : "Noun"
                      : language === "de" ? "Grammatik" : isRTL ? "سایر (Grammar)" : "Other"}
                  </span>
                </div>

                {/* Verb specifics: auxiliary + Partizip II */}
                {formData.grammar?.kind === "verb" && (
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <div>
                      <label className="text-[10.5px] font-semibold text-secondary block mb-1">
                        {t.flashcardLabels.auxiliary} ({t.flashcardLabels.perfekt})
                      </label>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setFormData({
                              ...formData,
                              grammar: {
                                ...formData.grammar,
                                auxiliary: "haben",
                                usesSeinInPerfect: false,
                              },
                            })
                          }
                          className={`flex-1 py-1 px-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                            formData.grammar.auxiliary !== "sein"
                              ? "bg-indigo-600 text-white shadow-xs"
                              : "bg-surface-container border border-outline-variant/40 text-secondary"
                          }`}
                        >
                          haben
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setFormData({
                              ...formData,
                              grammar: {
                                ...formData.grammar,
                                auxiliary: "sein",
                                usesSeinInPerfect: true,
                              },
                            })
                          }
                          className={`flex-1 py-1 px-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                            formData.grammar.auxiliary === "sein"
                              ? "bg-indigo-600 text-white shadow-xs"
                              : "bg-surface-container border border-outline-variant/40 text-secondary"
                          }`}
                        >
                          sein
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="text-[10.5px] font-semibold text-secondary block mb-1">
                        Partizip II
                      </label>
                      <input
                        type="text"
                        dir="ltr"
                        value={formData.grammar.participleII || ""}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            grammar: {
                              ...formData.grammar,
                              participleII: e.target.value,
                            },
                          })
                        }
                        placeholder="z.B. gegangen"
                        className="w-full bg-surface-container rounded-lg px-2.5 py-1.5 text-xs border border-outline-variant/40 focus:border-primary focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                {/* Noun specifics: article + plural */}
                {formData.grammar?.kind === "noun" && (
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <div>
                      <label className="text-[10.5px] font-semibold text-secondary block mb-1">
                        {t.flashcardLabels.article}
                      </label>
                      <div className="flex items-center gap-1">
                        {["der", "die", "das"].map((art) => (
                          <button
                            key={art}
                            type="button"
                            onClick={() =>
                              setFormData({
                                ...formData,
                                grammar: {
                                  ...formData.grammar,
                                  article: art,
                                },
                              })
                            }
                            className={`flex-1 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                              formData.grammar?.article === art
                                ? "bg-indigo-600 text-white shadow-xs"
                                : "bg-surface-container border border-outline-variant/40 text-secondary"
                            }`}
                          >
                            {art}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="text-[10.5px] font-semibold text-secondary block mb-1">
                        {t.flashcardLabels.plural}
                      </label>
                      <input
                        type="text"
                        dir="ltr"
                        value={formData.grammar?.plural || ""}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            grammar: {
                              ...formData.grammar,
                              plural: e.target.value,
                              noPlural: e.target.value.trim() ? false : formData.grammar?.noPlural,
                            },
                          })
                        }
                        placeholder="die Bücher"
                        className="w-full bg-surface-container rounded-lg px-2.5 py-1.5 text-xs border border-outline-variant/40 focus:border-primary focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                {/* General grammar notes */}
                <div>
                  <label className="text-[10.5px] font-semibold text-secondary block mb-1">
                    {language === "de"
                      ? "Grammatiknotizen & Verwendung"
                      : isRTL
                      ? "نکات یا جزئیات صرف و گرامر"
                      : "Grammar details & notes"}
                  </label>
                  <input
                    type="text"
                    dir={cardContentDir}
                    value={formData.grammar?.details || ""}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        grammar: {
                          ...formData.grammar,
                          details: e.target.value,
                        },
                      })
                    }
                    placeholder="z.B. Verb mit Präposition an + Dativ"
                    className="w-full bg-surface-container rounded-lg px-2.5 py-1.5 text-xs border border-outline-variant/40 focus:border-primary focus:outline-none"
                  />
                </div>
              </div>

              {/* German Full Example Sentence */}
              <div>
                <label className="text-[11px] font-bold text-secondary block mb-1">
                  {t.flashcardLabels.example}
                </label>
                <textarea
                  dir="ltr"
                  rows={2}
                  value={formData.exampleFull}
                  onChange={(e) =>
                    setFormData({ ...formData, exampleFull: e.target.value })
                  }
                  className="w-full bg-surface-container-low rounded-xl px-3 py-2 text-[13px] border border-outline-variant/40 focus:border-primary focus:outline-none font-body-md"
                />
              </div>

              {/* Cloze Sentence (Lückentext) */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-bold text-secondary block">
                    {language === "de" ? "Lückentext (Cloze)" : isRTL ? "جمله با جای خالی (Lückentext)" : "Cloze Sentence"}
                  </label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleAutoCloze}
                      title={language === "de" ? "Automatisch Lücke aus Volltext erstellen" : isRTL ? "ایجاد خودکار جای خالی از جمله کامل" : "Auto-create cloze from full sentence"}
                      className="text-[10.5px] text-primary hover:underline font-bold flex items-center gap-0.5 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[13px]">magic_button</span>
                      <span>{language === "de" ? "Auto-Lücke" : isRTL ? "تولید خودکار" : "Auto"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleInsertEllipsis}
                      title={language === "de" ? "Lücke [...] einfügen" : isRTL ? "درج جای خالی [...]" : "Insert [...]"}
                      className="text-[10.5px] bg-surface-container-high text-on-surface px-1.5 py-0.5 rounded border border-outline-variant/40 font-mono cursor-pointer"
                    >
                      +[…]
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  dir="ltr"
                  value={formData.exampleCloze}
                  onChange={(e) =>
                    setFormData({ ...formData, exampleCloze: e.target.value })
                  }
                  className="w-full bg-surface-container-low rounded-xl px-3 py-2 text-[13px] border border-outline-variant/40 focus:border-primary focus:outline-none font-body-md"
                />
                <span className="text-[10px] text-secondary block mt-1">
                  {language === "de"
                    ? "Lücke wird mit […] oder … gekennzeichnet."
                    : isRTL
                    ? "جای خالی با علامت […] یا … نشان داده می‌شود."
                    : "Cloze blank is marked with […] or …"}
                </span>
              </div>

              {/* Example Translation */}
              <div>
                <label className="text-[11px] font-bold text-secondary block mb-1">
                  {t.flashcardLabels.exampleTranslation}
                </label>
                <input
                  type="text"
                  dir={cardContentDir}
                  value={formData.exampleTranslation}
                  onChange={(e) =>
                    setFormData({ ...formData, exampleTranslation: e.target.value })
                  }
                  className={`w-full bg-surface-container-low rounded-xl px-3 py-2 text-[13px] border border-outline-variant/40 focus:border-primary focus:outline-none font-medium ${cardContentFont}`}
                />
              </div>

              {/* Transformed Example (Perfekt for verbs / Plural for countable nouns) */}
              {isTransformedExampleApplicable(formData) && (
                <div className="p-3 bg-surface-container-low/60 rounded-2xl border border-outline-variant/30 space-y-2.5">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] font-bold text-secondary block">
                        {isVerbCard(formData)
                          ? t.flashcardLabels.perfektExample
                          : t.flashcardLabels.pluralExample}
                      </label>
                      <button
                        type="button"
                        disabled={generatingTransformed || !formData.exampleFull?.trim()}
                        onClick={handleAutoTransformedExample}
                        className="text-[10.5px] text-primary hover:underline font-bold flex items-center gap-0.5 cursor-pointer disabled:opacity-50"
                      >
                        <span className="material-symbols-outlined text-[13px]">
                          {generatingTransformed ? "autorenew" : "auto_awesome"}
                        </span>
                        <span>
                          {generatingTransformed
                            ? t.common.loading
                            : language === "de"
                            ? "Aus Beispiel ableiten"
                            : isRTL
                            ? "تبدیل خودکار از مثال"
                            : "Auto-transform"}
                        </span>
                      </button>
                    </div>
                    <input
                      type="text"
                      dir="ltr"
                      value={formData.transformedExample || ""}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          transformedExample: e.target.value || null,
                        })
                      }
                      className="w-full bg-surface-container rounded-xl px-3 py-2 text-[13px] border border-outline-variant/40 focus:border-primary focus:outline-none font-body-md"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-secondary block mb-1">
                      {t.cardDetail.fieldTransformedExampleTranslation}
                    </label>
                    <input
                      type="text"
                      dir={cardContentDir}
                      value={formData.transformedExampleTranslation || ""}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          transformedExampleTranslation: e.target.value || null,
                        })
                      }
                      className={`w-full bg-surface-container rounded-xl px-3 py-2 text-[13px] border border-outline-variant/40 focus:border-primary focus:outline-none font-medium ${cardContentFont}`}
                    />
                  </div>
                </div>
              )}

              {/* German Synonym */}
              <div>
                <label className="text-[11px] font-bold text-secondary block mb-1">
                  {t.flashcardLabels.synonym}
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={formData.synonym || ""}
                  onChange={(e) =>
                    setFormData({ ...formData, synonym: e.target.value || null })
                  }
                  placeholder="z.B. öffnen, starten"
                  className="w-full bg-surface-container-low rounded-xl px-3 py-2 text-[13px] border border-outline-variant/40 focus:border-primary focus:outline-none"
                />
              </div>

              {/* Explanation & Nuance */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[11px] font-bold text-secondary block mb-1">
                    {t.flashcardLabels.explanation}
                  </label>
                  <textarea
                    dir={cardContentDir}
                    rows={2}
                    value={formData.explanation}
                    onChange={(e) =>
                      setFormData({ ...formData, explanation: e.target.value })
                    }
                    className={`w-full bg-surface-container-low rounded-xl px-3 py-2 text-[12px] border border-outline-variant/40 focus:border-primary focus:outline-none ${cardContentFont}`}
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-secondary block mb-1">
                    {t.flashcardLabels.nuance}
                  </label>
                  <textarea
                    dir={cardContentDir}
                    rows={2}
                    value={formData.nuance || ""}
                    onChange={(e) =>
                      setFormData({ ...formData, nuance: e.target.value || null })
                    }
                    placeholder={language === "de" ? "Nuance oder Bedeutungsunterschied..." : isRTL ? "تفاوت کاربرد یا حس واژه..." : "Nuance or usage difference..."}
                    className={`w-full bg-surface-container-low rounded-xl px-3 py-2 text-[12px] border border-outline-variant/40 focus:border-primary focus:outline-none ${cardContentFont}`}
                  />
                </div>
              </div>

              {/* Wortherkunft (Etymology) */}
              <div>
                <label className="text-[11px] font-bold text-secondary block mb-1">
                  {t.flashcardLabels.etymology}
                </label>
                <textarea
                  dir={cardContentDir}
                  rows={2}
                  value={formData.etymology || ""}
                  onChange={(e) =>
                    setFormData({ ...formData, etymology: e.target.value || null })
                  }
                  placeholder={
                    isCardOutputPersian
                      ? "ریشه، ساختار واژه و تحول معنایی آن به فارسی..."
                      : "Word structure and historical evolution in English..."
                  }
                  className={`w-full bg-surface-container-low rounded-xl px-3 py-2 text-[12px] border border-outline-variant/40 focus:border-primary focus:outline-none ${cardContentFont}`}
                />
              </div>
            </div>
          ) : activeTab === "ai" ? (
            /* ================= AI REVISE / REGENERATE ================= */
            <div className="space-y-4">
              {!aiCandidate ? (
                <>
                  <div className="p-3.5 bg-indigo-50/60 dark:bg-indigo-950/20 rounded-2xl border border-indigo-100 dark:border-indigo-900/40 text-[12.5px] leading-relaxed text-on-surface">
                    <p className="font-bold text-primary flex items-center gap-1.5 mb-1">
                      <span className="material-symbols-outlined text-[18px]">psychology</span>
                      <span>{language === "de" ? "Intelligente Überarbeitung mit KI (Gemini)" : isRTL ? "اصلاح هوشمند با هوش مصنوعی (Gemini)" : "Smart AI Revision (Gemini)"}</span>
                    </p>
                    <p className="text-secondary text-[11.5px]">
                      {language === "de"
                        ? "Passen Sie Beispielsatz, Bedeutung oder Formulierung durch natürliche Anweisungen an Ihre Lernbedürfnisse an."
                        : isRTL
                        ? "اگر جمله نمونه، معنی یا شیوه بیان کارت را دوست ندارید، به هوش مصنوعی بگویید چه تغییری در آن ایجاد کند تا کارت را متناسب با سلیقه شما بازنویسی کند."
                        : "Ask AI to adapt example sentence, meaning, or phrasing to suit your study needs."}
                    </p>
                  </div>

                  <div>
                    <label className="text-[12px] font-bold text-on-surface block mb-1.5">
                      {language === "de" ? "Überarbeitungsanweisung:" : isRTL ? "دستور اصلاح یا تغییر دلخواه:" : "Revision instruction:"}
                    </label>
                    <textarea
                      dir={direction}
                      rows={3}
                      value={revisionPrompt}
                      onChange={(e) => setRevisionPrompt(e.target.value)}
                      placeholder={t.addCard.reviseInstructionPlaceholder}
                      className="w-full bg-surface-container-low rounded-2xl p-3 text-[13px] border border-outline-variant/40 focus:border-primary focus:outline-none leading-relaxed"
                    />

                    {/* Quick Suggestions Chips */}
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {(language === "de"
                        ? [
                            "Einfacheres B1-Beispiel",
                            "Beispiel aus Alltag / Beruf",
                            "Bedeutung präzisieren",
                            "Umgangssprachliche Bedeutung",
                          ]
                        : isRTL
                        ? [
                            "مثال ساده‌تر در سطح B1",
                            "مثال در محیط کار یا روزمره",
                            "اصلاح و شفاف‌تر کردن معنی فارسی",
                            "معنی دوم در زبان محاوره‌ای",
                          ]
                        : [
                            "Simpler B1 example",
                            "Workplace / daily life example",
                            "Clarify meaning",
                            "Colloquial usage",
                          ]
                      ).map((chip) => (
                        <button
                          key={chip}
                          type="button"
                          onClick={() => setRevisionPrompt(chip)}
                          className="px-2.5 py-1 rounded-lg bg-surface-container-high text-[11px] text-secondary hover:text-on-surface hover:bg-surface-container-highest transition cursor-pointer"
                        >
                          + {chip}
                        </button>
                      ))}
                    </div>
                  </div>

                  {aiError && (
                    <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/40 text-red-600 dark:text-red-400 text-xs">
                      {aiError}
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row gap-2 pt-2">
                    <button
                      type="button"
                      disabled={aiLoading || !revisionPrompt.trim()}
                      onClick={handleAiRevise}
                      className="flex-1 py-2.5 px-4 rounded-xl bg-primary-container text-on-primary font-bold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50 transition active:scale-98 shadow-sm cursor-pointer"
                    >
                      {aiLoading ? (
                        <>
                          <div className="w-4 h-4 rounded-full border-2 border-white border-t-transparent animate-spin" />
                          <span>{language === "de" ? "Wird überarbeitet..." : isRTL ? "در حال اصلاح کارت..." : "Revising..."}</span>
                        </>
                      ) : (
                        <>
                          <span className="material-symbols-outlined text-[17px]">auto_awesome</span>
                          <span>{language === "de" ? "Nach Anweisung überarbeiten" : isRTL ? "اصلاح بر اساس دستور" : "Apply revision"}</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={aiLoading}
                      onClick={handleAiRegenerate}
                      className="py-2.5 px-3.5 rounded-xl border border-outline-variant/60 text-secondary hover:text-on-surface text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50 transition cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[17px]">refresh</span>
                      <span>{language === "de" ? "Komplett neu generieren" : isRTL ? "تولید مجدد کامل" : "Regenerate full"}</span>
                    </button>
                  </div>
                </>
              ) : (
                /* AI Candidate Preview */
                <div className="space-y-3">
                  <div className="p-3 bg-emerald-50 dark:bg-emerald-950/20 rounded-2xl border border-emerald-200 dark:border-emerald-800/40 text-emerald-800 dark:text-emerald-300 text-xs flex items-center justify-between">
                    <span className="font-bold flex items-center gap-1">
                      <span className="material-symbols-outlined text-[18px]">verified</span>
                      <span>{language === "de" ? "Vorschau der überarbeiteten Karte" : isRTL ? "پیش‌نمایش کارت اصلاح‌شده هوشمند" : "Revised Card Preview"}</span>
                    </span>
                    <span className="text-[10.5px]">
                      {language === "de" ? "Prüfen & bestätigen" : isRTL ? "بررسی کنید و در صورت رضایت تأیید نمایید" : "Review and confirm"}
                    </span>
                  </div>

                  {/* Preview Content */}
                  <div className="bg-surface-container-low rounded-2xl p-3.5 border border-outline-variant/40 space-y-2.5">
                    <div>
                      <span className="text-[10px] text-secondary font-mono uppercase block">Term</span>
                      <h4 className="font-card-title-de text-[17px] font-bold text-on-surface" dir="ltr">
                        {aiCandidate.canonicalForm || aiCandidate.term}
                      </h4>
                    </div>

                    <div>
                      <span className="text-[10px] text-secondary block">{t.flashcardLabels.primaryMeaning}</span>
                      <p className="font-card-title-fa text-[14.5px] font-bold text-on-surface font-body-fa" dir="rtl">
                        {aiCandidate.primaryMeaning}
                      </p>
                    </div>

                    <div>
                      <span className="text-[10px] text-secondary block">{t.flashcardLabels.example}</span>
                      <p className="text-[12.5px] font-body-md text-on-surface leading-snug" dir="ltr">
                        <HighlightedGermanExample
                          sentence={aiCandidate.exampleFull}
                          target={aiCandidate}
                        />
                      </p>
                    </div>

                    <div>
                      <span className="text-[10px] text-secondary block">{t.flashcardLabels.exampleTranslation}</span>
                      <p className="text-[12px] font-medium text-secondary font-body-fa" dir="rtl">
                        {aiCandidate.exampleTranslation}
                      </p>
                    </div>

                    {isTransformedExampleApplicable(aiCandidate) &&
                      aiCandidate.transformedExample && (
                        <div>
                          <span className="text-[10px] text-secondary block">
                            {isVerbCard(aiCandidate)
                              ? t.flashcardLabels.perfektExample
                              : t.flashcardLabels.pluralExample}
                          </span>
                          <p className="text-[12.5px] font-body-md text-on-surface leading-snug" dir="ltr">
                            <HighlightedGermanExample
                              sentence={aiCandidate.transformedExample}
                              target={aiCandidate}
                              highlightPerfektAuxiliary={isVerbCard(aiCandidate)}
                            />
                          </p>
                          {aiCandidate.transformedExampleTranslation && (
                            <p className="text-[11.5px] font-medium text-secondary font-body-fa mt-0.5" dir="rtl">
                              {aiCandidate.transformedExampleTranslation}
                            </p>
                          )}
                        </div>
                      )}

                    {aiCandidate.synonym && (
                      <div>
                        <span className="text-[10px] text-secondary block">{t.flashcardLabels.synonym}</span>
                        <p className="text-[12px] font-medium text-primary" dir="ltr">
                          {aiCandidate.synonym}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Preview Action Buttons */}
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={handleRejectAiCandidate}
                      className="flex-1 py-2 px-3 rounded-xl border border-outline-variant/60 text-secondary hover:text-on-surface text-xs font-semibold transition cursor-pointer"
                    >
                      {language === "de" ? "Zurück & Erneut versuchen" : isRTL ? "بازگشت و تلاش مجدد" : "Back & Retry"}
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleAcceptAiCandidate}
                      className="flex-1 py-2 px-3 rounded-xl bg-primary-container text-on-primary text-xs font-bold shadow-sm flex items-center justify-center gap-1.5 transition active:scale-95 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[17px]">check</span>
                      <span>{language === "de" ? "Karte übernehmen & ersetzen" : isRTL ? "پذیرش و جایگزینی کارت" : "Accept & Replace"}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* ================= SIMPLE EXAMPLE TAB (ONE-CLICK) ================= */
            <div className="space-y-4">
              {simpleExampleLoading ? (
                /* Loading State with clear indicator */
                <div className="py-12 px-4 flex flex-col items-center justify-center text-center space-y-3 bg-surface-container-low/40 rounded-3xl border border-outline-variant/30">
                  <div className="w-10 h-10 rounded-full border-3 border-primary border-t-transparent animate-spin" />
                  <p className="text-[13.5px] font-bold text-on-surface">
                    {t.addCard.simpleExampleGenerating}
                  </p>
                  <p className="text-[11.5px] text-secondary max-w-xs leading-relaxed">
                    {language === "de"
                      ? "Erstellt einen alltagsnahen Beispielsatz mit 5–8 Wörtern im Präsens..."
                      : isRTL
                      ? "در حال تدوین جمله‌ای کاربردی در سطح A1-A2 با ۵ تا ۸ کلمه در زمان حال..."
                      : "Generating an everyday A1-A2 sentence with 5–8 words in present tense..."}
                  </p>
                </div>
              ) : simpleExampleError ? (
                /* Error State with retry & cancel */
                <div className="space-y-3">
                  <div className="p-4 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/40 text-red-600 dark:text-red-400 text-xs leading-relaxed">
                    <p className="font-bold mb-1 flex items-center gap-1.5">
                      <span className="material-symbols-outlined text-[16px]">error</span>
                      <span>{t.common.error}</span>
                    </p>
                    <p>{simpleExampleError}</p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={handleTryAgainSimpleExample}
                      className="flex-1 py-2.5 px-3 rounded-xl bg-primary-container text-on-primary text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer shadow-sm active:scale-95 transition"
                    >
                      <span className="material-symbols-outlined text-[16px]">refresh</span>
                      <span>{t.addCard.simpleExampleTryAgain}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleCancelSimpleExample}
                      className="py-2.5 px-4 rounded-xl border border-outline-variant/60 text-secondary hover:text-on-surface text-xs font-semibold cursor-pointer transition"
                    >
                      {t.addCard.simpleExampleCancel}
                    </button>
                  </div>
                </div>
              ) : simpleExampleCandidate ? (
                /* Candidate Preview with Word Count, Translation, Cloze, Meaning Note, and Action Buttons */
                <div className="space-y-3.5">
                  {/* Top Status Banner */}
                  <div className="p-3 bg-indigo-50/70 dark:bg-indigo-950/30 rounded-2xl border border-indigo-200 dark:border-indigo-800/40 text-indigo-900 dark:text-indigo-200 text-xs flex items-center justify-between">
                    <span className="font-bold flex items-center gap-1.5">
                      <span className="material-symbols-outlined text-[18px] text-primary">verified</span>
                      <span>{t.addCard.simpleExamplePreviewTitle}</span>
                    </span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-primary text-on-primary shadow-2xs">
                      <span className="material-symbols-outlined text-[13px]">format_list_numbered</span>
                      <span>
                        {t.addCard.simpleExampleWordCount.replace(
                          "{count}",
                          String(countWhitespaceGermanWords(simpleExampleCandidate.exampleFull))
                        )}
                      </span>
                    </span>
                  </div>

                  {/* Preview Content Card */}
                  <div className="bg-surface-container-low rounded-2xl p-4 border border-outline-variant/40 space-y-3">
                    {/* Target Term */}
                    <div>
                      <span className="text-[10px] text-secondary font-mono uppercase block mb-0.5">
                        {language === "de" ? "Wort" : isRTL ? "واژه" : "Word"}
                      </span>
                      <h4 className="font-card-title-de text-[16px] font-bold text-on-surface" dir="ltr">
                        {simpleExampleCandidate.canonicalForm || simpleExampleCandidate.term}
                      </h4>
                    </div>

                    {/* German Example Sentence */}
                    <div className="p-3 bg-surface-container-lowest rounded-xl border border-outline-variant/30">
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-[10.5px] font-bold text-secondary">
                          {t.flashcardLabels.example}
                        </span>
                        <span className="text-[10px] font-bold text-primary font-mono bg-primary/10 px-1.5 py-0.5 rounded border border-primary/20">
                          {countWhitespaceGermanWords(simpleExampleCandidate.exampleFull)}{" "}
                          {language === "de" ? "Wörter" : isRTL ? "کلمه" : "words"}
                        </span>
                      </div>
                      <p className="text-[14px] font-bold text-on-surface leading-snug font-body-md" dir="ltr">
                        <HighlightedGermanExample
                          sentence={simpleExampleCandidate.exampleFull}
                          target={simpleExampleCandidate}
                        />
                      </p>
                    </div>

                    {/* Persian Sentence Translation */}
                    <div className="p-3 bg-surface-container-lowest rounded-xl border border-outline-variant/30">
                      <span className="text-[10.5px] font-bold text-secondary block mb-1">
                        {t.flashcardLabels.exampleTranslation}
                      </span>
                      <p className="text-[13px] font-medium text-on-surface font-body-fa leading-relaxed" dir="rtl">
                        {simpleExampleCandidate.exampleTranslation}
                      </p>
                    </div>

                    {/* Updated Cloze Sentence */}
                    <div className="p-3 bg-surface-container-lowest rounded-xl border border-outline-variant/30">
                      <span className="text-[10.5px] font-bold text-secondary block mb-1">
                        {language === "de" ? "Lückentext (Cloze)" : isRTL ? "جای خالی (Lückentext)" : "Cloze"}
                      </span>
                      <p className="text-[12.5px] font-medium text-secondary font-body-md" dir="ltr">
                        {simpleExampleCandidate.exampleCloze}
                      </p>
                    </div>

                    {/* Transformed Example (Perfekt / Plural) */}
                    {isTransformedExampleApplicable(simpleExampleCandidate) &&
                      simpleExampleCandidate.transformedExample && (
                        <div className="p-3 bg-surface-container-lowest rounded-xl border border-outline-variant/30 space-y-1">
                          <span className="text-[10.5px] font-bold text-secondary block">
                            {isVerbCard(simpleExampleCandidate)
                              ? t.flashcardLabels.perfektExample
                              : t.flashcardLabels.pluralExample}
                          </span>
                          <p className="text-[13.5px] font-bold text-on-surface leading-snug font-body-md" dir="ltr">
                            <HighlightedGermanExample
                              sentence={simpleExampleCandidate.transformedExample}
                              target={simpleExampleCandidate}
                              highlightPerfektAuxiliary={isVerbCard(simpleExampleCandidate)}
                            />
                          </p>
                          {simpleExampleCandidate.transformedExampleTranslation && (
                            <p className="text-[12.5px] font-medium text-secondary font-body-fa leading-relaxed" dir="rtl">
                              {simpleExampleCandidate.transformedExampleTranslation}
                            </p>
                          )}
                        </div>
                      )}

                    {/* Note if meaning order was prioritized */}
                    {simpleExampleCandidate.primaryMeaning &&
                      simpleExampleCandidate.primaryMeaning.trim() !== card.primaryMeaning.trim() && (
                        <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/40 text-amber-900 dark:text-amber-200 text-[11.5px] flex items-start gap-1.5 font-body-fa">
                          <span className="material-symbols-outlined text-[16px] text-amber-600 dark:text-amber-400 shrink-0 mt-0.5">
                            info
                          </span>
                          <div>
                            <p className="font-bold leading-tight">
                              {t.addCard.simpleExamplePrioritizedMeaningNote}
                            </p>
                            <p className="mt-0.5 text-[11px] opacity-90">
                              «{simpleExampleCandidate.primaryMeaning}»
                            </p>
                          </div>
                        </div>
                      )}
                  </div>

                  {/* Preview Action Buttons: Accept / Try Again / Cancel */}
                  <div className="flex flex-col sm:flex-row items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleAcceptSimpleExample}
                      className="w-full sm:flex-1 py-2.5 px-3 rounded-xl bg-primary-container text-on-primary text-xs font-bold shadow-sm flex items-center justify-center gap-1.5 transition active:scale-95 cursor-pointer disabled:opacity-50"
                    >
                      {saving ? (
                        <>
                          <div className="w-3.5 h-3.5 rounded-full border-2 border-white border-t-transparent animate-spin" />
                          <span>{t.common.saving}</span>
                        </>
                      ) : (
                        <>
                          <span className="material-symbols-outlined text-[17px]">check</span>
                          <span>{t.addCard.simpleExampleAccept}</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={saving || simpleExampleLoading}
                      onClick={handleTryAgainSimpleExample}
                      className="w-full sm:flex-1 py-2.5 px-3 rounded-xl border border-outline-variant/60 text-secondary hover:text-on-surface text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[16px]">refresh</span>
                      <span>{t.addCard.simpleExampleTryAgain}</span>
                    </button>

                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleCancelSimpleExample}
                      className="w-full sm:w-auto py-2.5 px-4 rounded-xl border border-outline-variant/40 text-secondary hover:text-on-surface text-xs font-medium transition cursor-pointer"
                    >
                      {t.addCard.simpleExampleCancel}
                    </button>
                  </div>
                </div>
              ) : (
                /* Fallback trigger button if opened without candidate */
                <div className="py-8 px-4 text-center space-y-3 bg-surface-container-low/40 rounded-3xl border border-outline-variant/30">
                  <div className="w-10 h-10 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mx-auto">
                    <span className="material-symbols-outlined text-[22px]">bolt</span>
                  </div>
                  <h4 className="text-[14px] font-bold text-on-surface">
                    {t.addCard.simpleExampleTab}
                  </h4>
                  <p className="text-[12px] text-secondary max-w-xs mx-auto leading-relaxed">
                    {language === "de"
                      ? "Erstellt per Klick einen 5–8 Wörter kurzen, alltagsnahen Beispielsatz mit passender Übersetzung und Lückentext."
                      : isRTL
                      ? "تولید تک‌کلیکی یک مثال ساده ۵ تا ۸ کلمه‌ای در محیط روزمره به همراه ترجمه فارسی و جای خالی."
                      : "One-click generation of a simple 5–8 word everyday example with matching translation and cloze."}
                  </p>
                  <button
                    type="button"
                    onClick={handleGenerateSimpleExample}
                    className="py-2.5 px-5 rounded-xl bg-primary-container text-on-primary text-xs font-bold inline-flex items-center gap-1.5 shadow-sm active:scale-95 transition cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[17px]">auto_awesome</span>
                    <span>{t.addCard.generateButton}</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Modal Footer (for Manual Tab) */}
        {activeTab === "manual" && (
          <div className="px-5 py-3 border-t border-outline-variant/30 flex items-center justify-end gap-2.5 bg-surface-container-low/40 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-outline-variant/60 text-secondary hover:text-on-surface text-xs font-medium transition cursor-pointer"
            >
              {t.common.cancel}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveManual}
              className="px-5 py-2 rounded-xl bg-primary-container text-on-primary text-xs font-bold shadow-sm hover:bg-primary transition active:scale-95 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {saving ? (
                <>
                  <div className="w-3.5 h-3.5 rounded-full border-2 border-white border-t-transparent animate-spin" />
                  <span>{t.common.saving}</span>
                </>
              ) : (
                <>
                  <span className="material-symbols-outlined text-[17px]">check</span>
                  <span>{t.common.save}</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
