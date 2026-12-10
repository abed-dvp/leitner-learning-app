import React, { useState } from "react";
import { FlashcardRenderer } from "../flashcard/FlashcardRenderer";
import type {
  CardTemplate,
  CardTemplateSection,
  FlashcardOutput,
  FrontMode,
} from "../../types";
import { useLanguage } from "../../context/LanguageContext";

interface TemplateEditorProps {
  template: CardTemplate;
  onChange: (updated: CardTemplate) => void;
  showAiInstructions?: boolean;
  collapsiblePreview?: boolean;
  defaultPreviewExpanded?: boolean;
}

const SAMPLE_PREVIEW_CARD_FA: FlashcardOutput = {
  outputLanguage: "fa",
  term: "entgegenkommen",
  canonicalForm: "entgegenkommen",
  partOfSpeech: "Verb",
  primaryMeaning: "به استقبال آمدن، راه آمدن و کنار آمدن در قیمت یا شرایط",
  secondaryMeaning: "to meet halfway / accommodate",
  synonym: "nachgeben",
  memoryImageUrl: null,
  exampleFull: "Der Verkäufer kommt mir beim Preis gerne entgegen.",
  exampleCloze: "Der Verkäufer kommt mir beim Preis gerne … .",
  exampleTranslation: "فروشنده با کمال میل بر سر قیمت با من کنار می‌آید.",
  transformedExample:
    "Der Verkäufer ist mir beim Preis gerne entgegengekommen.",
  transformedExampleTranslation:
    "فروشنده با کمال میل بر سر قیمت با من کنار آمد.",
  grammar: {
    kind: "verb",
    infinitive: "entgegenkommen",
    auxiliary: "sein",
    participleII: "entgegengekommen",
    usesSeinInPerfect: true,
    separable: true,
    details: "حالت Dativ: jemandem entgegenkommen",
  },
  similarWords: [
    {
      word: "nachgeben",
      difference: "کوتاه آمدن یا تسلیم شدن در برابر اصرار طرف مقابل",
    },
    {
      word: "sich einigen",
      difference: "توافق دوجانبه بدون برتری یک طرف بر طرف دیگر",
    },
  ],
  explanation:
    "فعل entgegenkommen در زبان آلمانی هم کاربرد فیزیکی و هم کاربرد بسیار رایج مجازی دارد. در معاملات و خریدهای روزمره به معنی انعطاف نشان دادن، تخفیف دادن و راه آمدن با خریدار به کار می‌رود.",
  etymology:
    "ساختار واژه: این فعل از پیشوند entgegen به معنای «به سوی / روبه‌رو» و فعل kommen به معنای «آمدن» ساخته شده است.\nسیر تحول تاریخی: این واژه در گذشته تنها معنای فیزیکیِ «به سمت کسی گام برداشتن» را داشت و به‌مرور وارد گفت‌وگوهای روزمره به معنای «راه آمدن و مراعات کردن طرف مقابل» شد.",
  nuance: "بسیار مودبانه و مثبت در گفتگوهای اداری و بازار",
};

const SAMPLE_PREVIEW_CARD_EN: FlashcardOutput = {
  outputLanguage: "en",
  term: "entgegenkommen",
  canonicalForm: "entgegenkommen",
  partOfSpeech: "Verb",
  primaryMeaning: "to accommodate, to meet halfway",
  secondaryMeaning: null,
  synonym: "nachgeben",
  memoryImageUrl: null,
  exampleFull: "Der Verkäufer kommt mir beim Preis gerne entgegen.",
  exampleCloze: "Der Verkäufer kommt mir beim Preis gerne … .",
  exampleTranslation: "The seller gladly meets me halfway on the price.",
  transformedExample:
    "Der Verkäufer ist mir beim Preis gerne entgegengekommen.",
  transformedExampleTranslation:
    "The seller gladly met me halfway on the price.",
  grammar: {
    kind: "verb",
    infinitive: "entgegenkommen",
    auxiliary: "sein",
    participleII: "entgegengekommen",
    usesSeinInPerfect: true,
    separable: true,
    details: "Takes Dative: jemandem entgegenkommen",
  },
  similarWords: [
    {
      word: "nachgeben",
      difference: "Means giving in or yielding under pressure.",
    },
    {
      word: "sich einigen",
      difference: "Refers to reaching a mutual agreement between both sides.",
    },
  ],
  explanation:
    "Used both literally (coming toward someone) and figuratively in everyday German to mean showing flexibility, making a concession, or accommodating someone on price or terms.",
  etymology:
    "1. Word Structure:\nPrefix entgegen- (toward/opposite) + kommen (to come).\n2. Historical Evolution:\nOriginally meant physically stepping out to greet a guest, later shifting to meeting someone halfway in agreements.",
  nuance: "Polite and positive in business and everyday negotiations.",
};

export const TemplateEditor: React.FC<TemplateEditorProps> = ({
  template,
  onChange,
  showAiInstructions = true,
  collapsiblePreview = false,
  defaultPreviewExpanded = true,
}) => {
  const { t, isRTL, direction: appDirection, formatNumber, language } =
    useLanguage();
  const [previewDisplayMode, setPreviewDisplayMode] = useState<
    "front" | "back" | "both"
  >("both");
  const [previewFrontMode, setPreviewFrontMode] = useState<FrontMode>("word");
  const [isPreviewExpanded, setIsPreviewExpanded] = useState<boolean>(
    defaultPreviewExpanded
  );

  const sortedSections = [...template.backSections].sort(
    (a, b) => a.order - b.order
  );

  const handleMoveSection = (index: number, direction: "up" | "down") => {
    const targetIndex = direction === "up" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= sortedSections.length) return;

    const newSections = [...sortedSections];
    const temp = newSections[index];
    newSections[index] = newSections[targetIndex];
    newSections[targetIndex] = temp;

    const reordered: CardTemplateSection[] = newSections.map((sec, idx) => ({
      ...sec,
      order: idx + 1,
    }));

    onChange({
      ...template,
      backSections: reordered,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleToggleVisibility = (key: string) => {
    const updatedSections = template.backSections.map((sec) => {
      if (sec.key === key) {
        if (sec.locked) return sec;
        return { ...sec, visible: !sec.visible };
      }
      return sec;
    });

    onChange({
      ...template,
      backSections: updatedSections,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleFrontConfigChange = (
    patch: Partial<NonNullable<CardTemplate["frontConfig"]>>
  ) => {
    const currentFront = template.frontConfig || {
      defaultMode: "cloze",
      wordEnabled: true,
      clozeEnabled: true,
      showTranslationInCloze: false,
    };

    const newConfig = { ...currentFront, ...patch };

    if (!newConfig.wordEnabled && !newConfig.clozeEnabled) {
      newConfig.wordEnabled = true;
    }

    if (newConfig.defaultMode === "word" && !newConfig.wordEnabled) {
      newConfig.defaultMode = "cloze";
    } else if (newConfig.defaultMode === "cloze" && !newConfig.clozeEnabled) {
      newConfig.defaultMode = "word";
    }

    onChange({
      ...template,
      frontConfig: newConfig,
      updatedAt: new Date().toISOString(),
    });
  };

  const renderSwitch = (
    checked: boolean,
    onToggle: () => void,
    label: string
  ) => (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onToggle}
      className={`w-10 h-[22px] rounded-full p-0.5 flex items-center transition-colors cursor-pointer shrink-0 ${
        checked
          ? "bg-[#635BFF] dark:bg-[#6D5DFB]"
          : "bg-slate-300 dark:bg-[#323A52]"
      }`}
    >
      <div
        className={`w-[18px] h-[18px] rounded-full bg-white shadow-xs transition-all ${
          checked
            ? isRTL
              ? "mr-auto"
              : "ml-auto"
            : isRTL
            ? "ml-auto"
            : "mr-auto"
        }`}
      />
    </button>
  );

  return (
    <div className="flex flex-col gap-3.5" dir={appDirection}>
      {/* Front Configuration Card */}
      <section className="rounded-[20px] bg-white dark:bg-[#1A1F31] border border-slate-200/90 dark:border-[#2E354E] p-3.5 shadow-[0_6px_18px_rgba(15,23,42,0.04)] dark:shadow-[0_10px_24px_rgba(0,0,0,0.28)] space-y-2.5">
        <div className="flex items-center justify-between gap-2 pb-1">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-[10px] bg-[#ECE9FF] dark:bg-[#2F2466] text-[#5B4AF4] dark:text-[#9E8FFF] flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[18px]">
                flip_to_front
              </span>
            </div>
            <h2
              className={`text-[13.5px] font-extrabold text-[#15192C] dark:text-white ${
                isRTL ? "font-card-title-fa" : "font-sans"
              }`}
            >
              {t.settings.defaultFrontMode}
            </h2>
          </div>
          <span className="text-[11px] font-bold text-[#5B4AF4] dark:text-[#A394FF] tabular-nums">
            v{formatNumber(template.version || 1)}
          </span>
        </div>

        {/* Default Front Mode Segmented Toggle */}
        <div className="flex items-center justify-between gap-2 py-1">
          <span className="text-[12px] font-bold text-slate-600 dark:text-[#A4ACC2]">
            {t.settings.defaultFrontMode}
          </span>
          <div className="flex bg-[#F5F6FC] dark:bg-[#141826] p-1 rounded-[11px] border border-slate-200/80 dark:border-[#2A314A]">
            <button
              type="button"
              onClick={() => handleFrontConfigChange({ defaultMode: "word" })}
              className={`px-3 py-1 rounded-[8px] text-[11.5px] font-bold transition-all cursor-pointer ${
                template.frontConfig?.defaultMode === "word"
                  ? "bg-[#635BFF] dark:bg-[#6D5DFB] text-white shadow-xs"
                  : "text-slate-600 dark:text-[#A4ACC2] hover:text-[#15192C] dark:hover:text-white"
              }`}
            >
              {t.studySetup.wordMode}
            </button>
            <button
              type="button"
              onClick={() => handleFrontConfigChange({ defaultMode: "cloze" })}
              className={`px-3 py-1 rounded-[8px] text-[11.5px] font-bold transition-all cursor-pointer ${
                template.frontConfig?.defaultMode === "cloze"
                  ? "bg-[#635BFF] dark:bg-[#6D5DFB] text-white shadow-xs"
                  : "text-slate-600 dark:text-[#A4ACC2] hover:text-[#15192C] dark:hover:text-white"
              }`}
            >
              {t.studySetup.clozeMode}
            </button>
          </div>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-[#282F45]">
          {/* Word Mode Toggle */}
          <div className="flex items-center justify-between gap-3 py-2.5">
            <span className="text-[12.5px] font-bold text-[#15192C] dark:text-white">
              {t.studySetup.wordMode}
            </span>
            {renderSwitch(
              template.frontConfig?.wordEnabled ?? true,
              () =>
                handleFrontConfigChange({
                  wordEnabled: !(template.frontConfig?.wordEnabled ?? true),
                }),
              t.studySetup.wordMode
            )}
          </div>

          {/* Cloze Mode Toggle */}
          <div className="flex items-center justify-between gap-3 py-2.5">
            <div className="min-w-0">
              <p className="text-[12.5px] font-bold text-[#15192C] dark:text-white">
                {t.studySetup.clozeMode}
              </p>
              <p className="text-[10.5px] text-slate-500 dark:text-[#9CA4BC] mt-0.5">
                {t.settings.showClozeFront}
              </p>
            </div>
            {renderSwitch(
              template.frontConfig?.clozeEnabled ?? true,
              () =>
                handleFrontConfigChange({
                  clozeEnabled: !(template.frontConfig?.clozeEnabled ?? true),
                }),
              t.studySetup.clozeMode
            )}
          </div>

          {/* Cloze Persian Translation Toggle */}
          <div className="flex items-center justify-between gap-3 py-2.5 pb-0.5">
            <span className="text-[12.5px] font-bold text-[#15192C] dark:text-white">
              {t.settings.showTranslationUnderCloze}
            </span>
            {renderSwitch(
              template.frontConfig?.showTranslationInCloze ?? false,
              () =>
                handleFrontConfigChange({
                  showTranslationInCloze: !(
                    template.frontConfig?.showTranslationInCloze ?? false
                  ),
                }),
              t.settings.showTranslationUnderCloze
            )}
          </div>
        </div>
      </section>

      {/* Back Sections Ordering & Visibility Card */}
      <section className="rounded-[20px] bg-white dark:bg-[#1A1F31] border border-slate-200/90 dark:border-[#2E354E] p-3.5 shadow-[0_6px_18px_rgba(15,23,42,0.04)] dark:shadow-[0_10px_24px_rgba(0,0,0,0.28)] space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-[10px] bg-[#ECE9FF] dark:bg-[#2F2466] text-[#5B4AF4] dark:text-[#9E8FFF] flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[18px]">
                reorder
              </span>
            </div>
            <h2
              className={`text-[13px] font-extrabold text-[#15192C] dark:text-white truncate ${
                isRTL ? "font-card-title-fa" : "font-sans"
              }`}
            >
              {t.settings.templateEditorSectionsTitle}
            </h2>
          </div>
        </div>

        <div className="space-y-1.5">
          {sortedSections.map((sec, idx) => (
            <div
              key={sec.key}
              className={`flex items-center justify-between p-2 rounded-[13px] border transition ${
                sec.visible
                  ? "bg-[#F5F6FC] dark:bg-[#141826] border-slate-200/80 dark:border-[#2A314A]"
                  : "bg-slate-50/50 dark:bg-[#111521] border-slate-200/40 dark:border-[#22283C] opacity-60"
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-5.5 h-5.5 rounded-[7px] bg-white dark:bg-[#1E2438] text-slate-500 dark:text-[#9CA4BC] border border-slate-200/70 dark:border-[#2E354E] text-[10.5px] font-bold flex items-center justify-center shrink-0 tabular-nums">
                  {formatNumber(idx + 1)}
                </span>
                <span className="text-[12px] font-bold text-[#15192C] dark:text-white truncate">
                  {(t.flashcardLabels as Record<string, string>)[sec.key] ||
                    sec.labelFa}
                </span>
                {sec.locked && (
                  <span className="text-[10px] text-[#5B4AF4] dark:text-[#A394FF] font-semibold shrink-0">
                    ({t.settings.lockedBadge})
                  </span>
                )}
              </div>

              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => handleMoveSection(idx, "up")}
                  title={t.settings.moveUp}
                  aria-label={`${t.settings.moveUp} ${
                    (t.flashcardLabels as Record<string, string>)[sec.key] ||
                    sec.labelFa
                  }`}
                  className="w-7 h-7 rounded-[8px] flex items-center justify-center text-slate-500 dark:text-[#9CA4BC] hover:text-[#15192C] dark:hover:text-white hover:bg-white dark:hover:bg-[#1E2438] disabled:opacity-30 disabled:cursor-not-allowed transition cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[17px]">
                    keyboard_arrow_up
                  </span>
                </button>

                <button
                  type="button"
                  disabled={idx === sortedSections.length - 1}
                  onClick={() => handleMoveSection(idx, "down")}
                  title={t.settings.moveDown}
                  aria-label={`${t.settings.moveDown} ${
                    (t.flashcardLabels as Record<string, string>)[sec.key] ||
                    sec.labelFa
                  }`}
                  className="w-7 h-7 rounded-[8px] flex items-center justify-center text-slate-500 dark:text-[#9CA4BC] hover:text-[#15192C] dark:hover:text-white hover:bg-white dark:hover:bg-[#1E2438] disabled:opacity-30 disabled:cursor-not-allowed transition cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[17px]">
                    keyboard_arrow_down
                  </span>
                </button>

                <button
                  type="button"
                  disabled={sec.locked}
                  onClick={() => handleToggleVisibility(sec.key)}
                  title={
                    sec.visible ? t.settings.hideSection : t.settings.showSection
                  }
                  aria-label={
                    sec.visible ? t.settings.hideSection : t.settings.showSection
                  }
                  className={`w-7 h-7 rounded-[8px] flex items-center justify-center transition cursor-pointer ${
                    sec.locked
                      ? "opacity-30 cursor-not-allowed text-slate-400"
                      : sec.visible
                      ? "text-[#5B4AF4] dark:text-[#A394FF] hover:bg-[#ECE9FF] dark:hover:bg-[#2F2466]"
                      : "text-slate-400 dark:text-[#6E7791] hover:bg-white dark:hover:bg-[#1E2438]"
                  }`}
                >
                  <span className="material-symbols-outlined text-[17px]">
                    {sec.visible ? "visibility" : "visibility_off"}
                  </span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Optional AI Instructions (kept for backwards compatibility if rendered standalone) */}
      {showAiInstructions && (
        <section className="rounded-[20px] bg-white dark:bg-[#1A1F31] border border-slate-200/90 dark:border-[#2E354E] p-3.5 shadow-[0_6px_18px_rgba(15,23,42,0.04)] dark:shadow-[0_10px_24px_rgba(0,0,0,0.28)] space-y-2">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[#5B4AF4] dark:text-[#9E8FFF] text-[18px]">
              psychology
            </span>
            <h3
              className={`text-[13px] font-extrabold text-[#15192C] dark:text-white ${
                isRTL ? "font-card-title-fa" : "font-sans"
              }`}
            >
              {t.settings.aiInstructionsTitle}
            </h3>
          </div>
          <p className="text-[10.5px] text-slate-500 dark:text-[#9CA4BC] leading-relaxed">
            {t.settings.aiInstructionsDesc}
          </p>
          <textarea
            dir={appDirection}
            rows={3}
            value={template.generationInstructions || ""}
            onChange={(e) =>
              onChange({
                ...template,
                generationInstructions: e.target.value,
                updatedAt: new Date().toISOString(),
              })
            }
            placeholder={t.settings.aiInstructionsPlaceholder}
            className="w-full bg-[#F5F6FC] dark:bg-[#141826] rounded-[13px] p-2.5 text-[12px] border border-slate-200/90 dark:border-[#2E354E] focus:outline-none focus:border-[#635BFF]"
          />
        </section>
      )}

      {/* Collapsible Live Card Preview Card */}
      <section className="rounded-[20px] bg-white dark:bg-[#1A1F31] border border-slate-200/90 dark:border-[#2E354E] p-3.5 shadow-[0_6px_18px_rgba(15,23,42,0.04)] dark:shadow-[0_10px_24px_rgba(0,0,0,0.28)] space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-[10px] bg-[#ECE9FF] dark:bg-[#2F2466] text-[#5B4AF4] dark:text-[#9E8FFF] flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[18px]">
                visibility
              </span>
            </div>
            <div className="min-w-0">
              <h3
                className={`text-[13px] font-extrabold text-[#15192C] dark:text-white truncate ${
                  isRTL ? "font-card-title-fa" : "font-sans"
                }`}
              >
                {t.quickReview.cardPreview}
              </h3>
              <span className="text-[10.5px] text-slate-500 dark:text-[#9CA4BC] block">
                {t.settings.livePreviewBadge}
              </span>
            </div>
          </div>

          {collapsiblePreview && (
            <button
              type="button"
              aria-expanded={isPreviewExpanded}
              onClick={() => setIsPreviewExpanded((prev) => !prev)}
              className="px-2.5 h-8 rounded-[10px] bg-[#ECE9FF] dark:bg-[#2F2466] text-[#5B4AF4] dark:text-[#B4A8FF] text-[11.5px] font-bold flex items-center gap-1 active:scale-95 transition cursor-pointer shrink-0"
            >
              <span>
                {isPreviewExpanded
                  ? t.settings.livePreviewHide
                  : t.settings.livePreviewShow}
              </span>
              <span className="material-symbols-outlined text-[16px]">
                {isPreviewExpanded ? "expand_less" : "expand_more"}
              </span>
            </button>
          )}
        </div>

        {(!collapsiblePreview || isPreviewExpanded) && (
          <div className="space-y-2.5 pt-1 border-t border-slate-100 dark:border-[#282F45]">
            {/* Preview Interactive Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2 bg-[#F5F6FC] dark:bg-[#141826] p-1.5 rounded-[12px] border border-slate-200/80 dark:border-[#2A314A]">
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => setPreviewDisplayMode("front")}
                  className={`px-2 py-1 rounded-[8px] text-[10.5px] font-bold transition cursor-pointer ${
                    previewDisplayMode === "front"
                      ? "bg-[#635BFF] dark:bg-[#6D5DFB] text-white"
                      : "text-slate-600 dark:text-[#A4ACC2] hover:text-[#15192C] dark:hover:text-white"
                  }`}
                >
                  {language === "de"
                    ? "Nur Vorderseite"
                    : isRTL
                    ? "فقط روی کارت"
                    : "Front"}
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewDisplayMode("back")}
                  className={`px-2 py-1 rounded-[8px] text-[10.5px] font-bold transition cursor-pointer ${
                    previewDisplayMode === "back"
                      ? "bg-[#635BFF] dark:bg-[#6D5DFB] text-white"
                      : "text-slate-600 dark:text-[#A4ACC2] hover:text-[#15192C] dark:hover:text-white"
                  }`}
                >
                  {language === "de"
                    ? "Nur Rückseite"
                    : isRTL
                    ? "فقط پشت کارت"
                    : "Back"}
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewDisplayMode("both")}
                  className={`px-2 py-1 rounded-[8px] text-[10.5px] font-bold transition cursor-pointer ${
                    previewDisplayMode === "both"
                      ? "bg-[#635BFF] dark:bg-[#6D5DFB] text-white"
                      : "text-slate-600 dark:text-[#A4ACC2] hover:text-[#15192C] dark:hover:text-white"
                  }`}
                >
                  {language === "de" ? "Beide" : isRTL ? "هر دو" : "Both"}
                </button>
              </div>

              <div className="flex gap-1 flex-wrap">
                <button
                  type="button"
                  onClick={() => setPreviewFrontMode("word")}
                  className={`px-2 py-1 rounded-[8px] text-[10.5px] font-bold transition cursor-pointer ${
                    previewFrontMode === "word"
                      ? "bg-white dark:bg-[#1E2438] text-[#5B4AF4] dark:text-[#A394FF] shadow-xs"
                      : "text-slate-600 dark:text-[#A4ACC2] hover:text-[#15192C] dark:hover:text-white"
                  }`}
                >
                  Word
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewFrontMode("cloze")}
                  className={`px-2 py-1 rounded-[8px] text-[10.5px] font-bold transition cursor-pointer ${
                    previewFrontMode === "cloze"
                      ? "bg-white dark:bg-[#1E2438] text-[#5B4AF4] dark:text-[#A394FF] shadow-xs"
                      : "text-slate-600 dark:text-[#A4ACC2] hover:text-[#15192C] dark:hover:text-white"
                  }`}
                >
                  Cloze
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewFrontMode("word-meaning")}
                  className={`px-2 py-1 rounded-[8px] text-[10.5px] font-bold transition cursor-pointer ${
                    previewFrontMode === "word-meaning" ||
                    (previewFrontMode as string) === "word-persian"
                      ? "bg-white dark:bg-[#1E2438] text-[#5B4AF4] dark:text-[#A394FF] shadow-xs"
                      : "text-slate-600 dark:text-[#A4ACC2] hover:text-[#15192C] dark:hover:text-white"
                  }`}
                >
                  {t.studySetup.wordMeaningMode}
                </button>
              </div>
            </div>

            {/* Live Preview Card */}
            <div className="rounded-[16px] border border-slate-200/80 dark:border-[#2A314A] p-1 bg-[#F5F6FC]/60 dark:bg-[#141826]/60">
              <FlashcardRenderer
                card={isRTL ? SAMPLE_PREVIEW_CARD_FA : SAMPLE_PREVIEW_CARD_EN}
                template={template}
                displayMode={previewDisplayMode}
                frontMode={previewFrontMode}
                showAudio={false}
                allowInlineMeaningDelete={false}
                allowSectionGeneration={false}
              />
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
