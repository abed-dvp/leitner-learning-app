import React, { useState, useEffect, useRef } from "react";
import type { CardTemplate, Flashcard, FlashcardOutput, FrontMode, ImagePlacement } from "../../types";
import { isCardStarred } from "../../types";
import { AudioButton } from "../common/AudioButton";
import { extractClozeTarget, normalizeClozeString } from "../../utils/flashcardValidator";
import {
  AI_IMAGE_GENERATION_ENABLED,
  MemoryImageService,
} from "../../services/MemoryImageService";
import { FlashcardService } from "../../services/FlashcardService";
import { DailyReviewTracker } from "../../services/DailyReviewTracker";
import { useLanguage } from "../../context/LanguageContext";
import { localizePartOfSpeech } from "../../locales";
import { settingsRepo } from "../../repositories";
import { getSpecialGrammarForm } from "../../utils/specialGrammarForms";
import { ClickablePersianMeanings } from "./ClickablePersianMeanings";
import { HighlightedGermanExample } from "./HighlightedGermanExample";
import { GeminiService } from "../../services/GeminiService";
import {
  MissingSectionCard,
  InlineSectionGenerateButton,
  SectionRegenerateHeader,
  SectionRegeneratePreview,
} from "./MissingSectionCard";
import {
  BACK_SECTION_REGISTRY,
  isVerbCard,
  isNounCard,
  isTransformedExampleApplicable,
  shouldShowSectionGenerateButton,
  type GeneratableBackSectionKey,
} from "../../utils/backSectionRegistry";
import {
  areEquivalentMeanings,
  resolveCardOutputLanguage,
} from "../../utils/cardLanguage";

export type FlashcardDisplayMode = "front" | "back" | "both" | "study";

interface FlashcardRendererProps {
  card: Flashcard | FlashcardOutput;
  template: CardTemplate;
  displayMode?: FlashcardDisplayMode;
  frontMode?: FrontMode;
  isRevealed?: boolean;
  onReveal?: () => void;
  showAudio?: boolean;
  onEdit?: () => void;
  onToggleStar?: () => void;
  onCardUpdate?: (updatedCard: Flashcard) => void;
  onDraftCardUpdate?: (updatedCard: FlashcardOutput) => void;
  allowInlineMeaningDelete?: boolean;
  allowSectionGeneration?: boolean;
  onInlineMeaningActiveChange?: (active: boolean) => void;
  imagePlacement?: ImagePlacement;
}

// Helper to format Perfekt form for verb flashcards
export function getPerfektString(card: Flashcard | FlashcardOutput): {
  auxiliaryWord: "hat" | "ist";
  participle: string;
  fullPerfekt: string;
} | null {
  if (!isVerbCard(card)) return null;

  // Extract auxiliary from grammar
  const aux = card.grammar?.kind === "verb" ? card.grammar.auxiliary : undefined;
  const usesSein = card.grammar?.kind === "verb" ? card.grammar.usesSeinInPerfect : false;

  let auxWord: "hat" | "ist" = "hat";
  const auxStr = (aux || "").toString().toLowerCase();
  if (auxStr === "sein" || auxStr === "ist" || usesSein) {
    auxWord = "ist";
  } else {
    auxWord = "hat";
  }

  // Extract Partizip II
  let p2 = (card.grammar?.kind === "verb" ? card.grammar.participleII : "") || "";
  p2 = p2.trim();

  if (!p2) return null;

  // Test if verb is reflexive: infinitive, canonicalForm, or term starts with "sich "
  const infinitiveText = (
    (card.grammar?.kind === "verb" ? card.grammar.infinitive : "") ||
    card.canonicalForm ||
    card.term ||
    ""
  ).trim();

  const isReflexive = /^sich\s+/i.test(infinitiveText);

  // If p2 already includes "hat " or "ist " at the start
  if (/^(hat|ist)\s+/i.test(p2)) {
    const matchedAux = p2.toLowerCase().startsWith("ist") ? "ist" : "hat";
    const cleanP2 = p2.replace(/^(hat|ist)\s+/i, "");
    return {
      auxiliaryWord: matchedAux,
      participle: cleanP2,
      fullPerfekt: p2,
    };
  }

  // Handle reflexive verbs: e.g. "sich entscheiden" -> "hat sich entschieden"
  if (isReflexive) {
    if (/^sich\s+/i.test(p2)) {
      return {
        auxiliaryWord: auxWord,
        participle: p2,
        fullPerfekt: `${auxWord} ${p2}`,
      };
    } else {
      return {
        auxiliaryWord: auxWord,
        participle: p2,
        fullPerfekt: `${auxWord} sich ${p2}`,
      };
    }
  }

  // Standard verb: e.g. "aufräumen" -> "hat aufgeräumt", "gehen" -> "ist gegangen"
  return {
    auxiliaryWord: auxWord,
    participle: p2,
    fullPerfekt: `${auxWord} ${p2}`,
  };
}

export const FlashcardRenderer: React.FC<FlashcardRendererProps> = ({
  card,
  template,
  displayMode = "both",
  frontMode: customFrontMode,
  isRevealed: controlledRevealed,
  onReveal,
  showAudio = true,
  onEdit,
  onToggleStar,
  onCardUpdate,
  onDraftCardUpdate,
  allowInlineMeaningDelete = true,
  allowSectionGeneration = true,
  onInlineMeaningActiveChange,
  imagePlacement: propImagePlacement,
}) => {
  const [internalCard, setInternalCard] = useState<Flashcard | FlashcardOutput>(card);
  const internalCardRef = useRef<Flashcard | FlashcardOutput>(card);
  const [isGeneratingImage, setIsGeneratingImage] = useState(false);
  const [imageGenError, setImageGenError] = useState<string | null>(null);
  const [frontMeaningActive, setFrontMeaningActive] = useState(false);
  const [backMeaningActive, setBackMeaningActive] = useState(false);
  const [generatingSections, setGeneratingSections] = useState<
    Partial<Record<GeneratableBackSectionKey, boolean>>
  >({});
  const [sectionGenErrors, setSectionGenErrors] = useState<
    Partial<Record<GeneratableBackSectionKey, string | null>>
  >({});
  const [regeneratingSections, setRegeneratingSections] = useState<
    Partial<Record<"explanation" | "etymology", boolean>>
  >({});
  const [regeneratedPreviews, setRegeneratedPreviews] = useState<
    Partial<Record<"explanation" | "etymology", string | null>>
  >({});
  const [regenerateErrors, setRegenerateErrors] = useState<
    Partial<Record<"explanation" | "etymology", string | null>>
  >({});
  const { t, isRTL, direction, language } = useLanguage();
  const cardOutputLanguage = resolveCardOutputLanguage(internalCard);
  const isCardOutputPersian = cardOutputLanguage === "fa";
  const cardContentDir: "rtl" | "ltr" = isCardOutputPersian ? "rtl" : "ltr";
  const cardContentAlign = isCardOutputPersian ? "text-right" : "text-left";
  const cardContentFont = isCardOutputPersian ? "font-body-fa" : "font-body-md";
  const cardTitleFont = isCardOutputPersian ? "font-card-title-fa" : "font-card-title-de";
  const primaryMeaningSectionLabel = isCardOutputPersian
    ? t.flashcardLabels.primaryMeaning
    : language === "fa"
    ? "معنی انگلیسی"
    : language === "de"
    ? "Englische Bedeutung"
    : "English Meaning";
  const meaningAudioTitle = isCardOutputPersian
    ? isRTL
      ? "پخش معنی فارسی"
      : "Play Persian meaning"
    : "Play English meaning";
  const translationAudioTitle = isCardOutputPersian
    ? isRTL
      ? "پخش ترجمه فارسی"
      : "Play Persian translation"
    : "Play English translation";
  const [effectivePlacement, setEffectivePlacement] = useState<ImagePlacement>(
    propImagePlacement || "afterPrimaryMeaning"
  );

  const isAnySectionGenerating =
    Object.values(generatingSections).some(Boolean) ||
    Object.values(regeneratingSections).some(Boolean) ||
    Object.values(regeneratedPreviews).some(Boolean);

  useEffect(() => {
    if (onInlineMeaningActiveChange) {
      onInlineMeaningActiveChange(frontMeaningActive || backMeaningActive || isAnySectionGenerating);
    }
  }, [frontMeaningActive, backMeaningActive, isAnySectionGenerating, onInlineMeaningActiveChange]);

  useEffect(() => {
    internalCardRef.current = card;
    setInternalCard(card);
  }, [card]);

  useEffect(() => {
    if (propImagePlacement) {
      setEffectivePlacement(propImagePlacement);
      return;
    }
    const loadPlacement = async () => {
      try {
        const appSettings = await settingsRepo.get();
        if (appSettings?.imagePlacement) {
          setEffectivePlacement(appSettings.imagePlacement);
        }
      } catch {
        // default fallback
      }
    };
    loadPlacement();

    const handleSettingsUpdated = (e: any) => {
      if (e.detail?.imagePlacement) {
        setEffectivePlacement(e.detail.imagePlacement);
      } else {
        loadPlacement();
      }
    };

    window.addEventListener("leitner-settings-updated", handleSettingsUpdated);
    window.addEventListener("leitner-data-sync", loadPlacement);
    return () => {
      window.removeEventListener("leitner-settings-updated", handleSettingsUpdated);
      window.removeEventListener("leitner-data-sync", loadPlacement);
    };
  }, [propImagePlacement]);

  const handlePrimaryMeaningUpdate = async (nextMeaning: string) => {
    const trimmed = nextMeaning.trim();
    if (!trimmed || trimmed === internalCard.primaryMeaning) return;

    if ("id" in internalCard && internalCard.id) {
      const updatedCard: Flashcard = {
        ...internalCard,
        primaryMeaning: trimmed,
        updatedAt: new Date().toISOString(),
      };
      // Update displayed card immediately
      setInternalCard(updatedCard);
      if (onCardUpdate) {
        onCardUpdate(updatedCard);
      }
      // Persist via existing repository & Firebase synchronization
      try {
        await FlashcardService.updateFlashcardContent(updatedCard);
        if (typeof window !== "undefined") {
          window.dispatchEvent(
            new CustomEvent("leitner-card-updated", {
              detail: { cardId: updatedCard.id, card: updatedCard },
            })
          );
        }
      } catch (err) {
        console.error("[FlashcardRenderer] Failed to persist updated primaryMeaning:", err);
      }
    } else {
      const updatedDraft: FlashcardOutput = {
        ...internalCard,
        primaryMeaning: trimmed,
      };
      setInternalCard(updatedDraft);
      internalCardRef.current = updatedDraft;
      if (onDraftCardUpdate) {
        onDraftCardUpdate(updatedDraft);
      }
    }
  };

  /**
   * On-demand generation of a single missing Back Section (explicit user click only).
   * Strictly applies ONLY the targeted section patch without overwriting unrelated fields.
   */
  const handleGenerateSection = async (sectionKey: GeneratableBackSectionKey) => {
    if (!allowSectionGeneration || generatingSections[sectionKey]) return;
    const descriptor = BACK_SECTION_REGISTRY[sectionKey];
    const currentSnapshot = internalCardRef.current;
    if (!descriptor.isApplicable(currentSnapshot)) return;

    setGeneratingSections((prev) => ({ ...prev, [sectionKey]: true }));
    setSectionGenErrors((prev) => ({ ...prev, [sectionKey]: null }));

    try {
      const patch = await GeminiService.generateMissingSection(
        sectionKey,
        currentSnapshot,
        template.generationInstructions
      );

      // Merge onto the freshest card state so parallel section generations never clobber each other
      const latestCard = internalCardRef.current;
      const patchedCard = descriptor.applyGeneratedPatch(latestCard, patch);

      if ("id" in patchedCard && patchedCard.id && patchedCard.id !== "temp-preview") {
        const updatedPersistedCard: Flashcard = {
          ...patchedCard,
          updatedAt: new Date().toISOString(),
        };
        internalCardRef.current = updatedPersistedCard;
        setInternalCard(updatedPersistedCard);
        if (onCardUpdate) {
          onCardUpdate(updatedPersistedCard);
        }
        await FlashcardService.updateFlashcardContent(updatedPersistedCard);
        if (typeof window !== "undefined") {
          window.dispatchEvent(
            new CustomEvent("leitner-card-updated", {
              detail: { cardId: updatedPersistedCard.id, card: updatedPersistedCard },
            })
          );
        }
      } else {
        internalCardRef.current = patchedCard;
        setInternalCard(patchedCard);
        if (onDraftCardUpdate) {
          onDraftCardUpdate(patchedCard as FlashcardOutput);
        }
      }
    } catch (err: any) {
      console.error(`[FlashcardRenderer] Failed to generate section "${sectionKey}":`, err);
      const isOffline = err?.details?.code === "OFFLINE" || err?.code === "OFFLINE";
      const errMsg = isOffline
        ? err?.details?.message || t.flashcardLabels.generateSectionError
        : t.flashcardLabels.generateSectionError;
      setSectionGenErrors((prev) => ({ ...prev, [sectionKey]: errMsg }));
    } finally {
      setGeneratingSections((prev) => ({ ...prev, [sectionKey]: false }));
    }
  };

  /**
   * On-demand regeneration of an already-populated Back Section ("explanation" or "etymology").
   * Displays the new version as an inline preview without overwriting existing content until Accepted.
   */
  const handleRegenerateSection = async (sectionKey: "explanation" | "etymology") => {
    if (!allowSectionGeneration || regeneratingSections[sectionKey]) return;
    const currentSnapshot = internalCardRef.current;

    setRegeneratingSections((prev) => ({ ...prev, [sectionKey]: true }));
    setRegenerateErrors((prev) => ({ ...prev, [sectionKey]: null }));

    try {
      const patch = await GeminiService.generateMissingSection(
        sectionKey,
        currentSnapshot,
        template.generationInstructions
      );
      const nextText =
        sectionKey === "etymology"
          ? patch.etymology?.trim() || ""
          : patch.explanation?.trim() || "";

      if (!nextText) {
        throw new Error(t.flashcardLabels.generateSectionError);
      }

      setRegeneratedPreviews((prev) => ({ ...prev, [sectionKey]: nextText }));
    } catch (err: any) {
      console.error(`[FlashcardRenderer] Failed to regenerate section "${sectionKey}":`, err);
      const isOffline = err?.details?.code === "OFFLINE" || err?.code === "OFFLINE";
      const errMsg = isOffline
        ? err?.details?.message || t.flashcardLabels.generateSectionError
        : t.flashcardLabels.generateSectionError;
      setRegenerateErrors((prev) => ({ ...prev, [sectionKey]: errMsg }));
    } finally {
      setRegeneratingSections((prev) => ({ ...prev, [sectionKey]: false }));
    }
  };

  const handleAcceptRegeneration = async (sectionKey: "explanation" | "etymology") => {
    const previewText = regeneratedPreviews[sectionKey]?.trim();
    if (!previewText) return;

    const descriptor = BACK_SECTION_REGISTRY[sectionKey];
    const latestCard = internalCardRef.current;
    const patch =
      sectionKey === "etymology"
        ? { etymology: previewText }
        : { explanation: previewText };
    const patchedCard = descriptor.applyGeneratedPatch(latestCard, patch);

    // Clear preview immediately and update displayed card
    setRegeneratedPreviews((prev) => ({ ...prev, [sectionKey]: null }));
    setRegenerateErrors((prev) => ({ ...prev, [sectionKey]: null }));

    if ("id" in patchedCard && patchedCard.id && patchedCard.id !== "temp-preview") {
      const updatedPersistedCard: Flashcard = {
        ...patchedCard,
        updatedAt: new Date().toISOString(),
      };
      internalCardRef.current = updatedPersistedCard;
      setInternalCard(updatedPersistedCard);
      if (onCardUpdate) {
        onCardUpdate(updatedPersistedCard);
      }
      try {
        await FlashcardService.updateFlashcardContent(updatedPersistedCard);
        if (typeof window !== "undefined") {
          window.dispatchEvent(
            new CustomEvent("leitner-card-updated", {
              detail: { cardId: updatedPersistedCard.id, card: updatedPersistedCard },
            })
          );
        }
      } catch (err) {
        console.error(
          `[FlashcardRenderer] Failed to persist regenerated section "${sectionKey}":`,
          err
        );
      }
    } else {
      internalCardRef.current = patchedCard;
      setInternalCard(patchedCard);
      if (onDraftCardUpdate) {
        onDraftCardUpdate(patchedCard as FlashcardOutput);
      }
    }
  };

  const handleCancelRegeneration = (sectionKey: "explanation" | "etymology") => {
    setRegeneratedPreviews((prev) => ({ ...prev, [sectionKey]: null }));
    setRegenerateErrors((prev) => ({ ...prev, [sectionKey]: null }));
  };

  const renderMissingSection = (sectionKey: GeneratableBackSectionKey) => {
    if (!allowSectionGeneration) return null;
    const descriptor = BACK_SECTION_REGISTRY[sectionKey];
    if (!descriptor.isApplicable(internalCard)) return null;
    const label = t.flashcardLabels[descriptor.labelKey] || sectionKey;
    return (
      <MissingSectionCard
        key={sectionKey}
        sectionKey={sectionKey}
        title={label}
        isGenerating={Boolean(generatingSections[sectionKey])}
        error={sectionGenErrors[sectionKey] || null}
        onGenerate={() => handleGenerateSection(sectionKey)}
        onDismissError={() =>
          setSectionGenErrors((prev) => ({ ...prev, [sectionKey]: null }))
        }
      />
    );
  };

  const handleGenerateImage = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!AI_IMAGE_GENERATION_ENABLED || isGeneratingImage) return;

    setIsGeneratingImage(true);
    setImageGenError(null);

    try {
      const result = await MemoryImageService.generateImageForCard(internalCard);
      if (result.success && result.imageUrl) {
        const updated: Flashcard | FlashcardOutput = result.updatedCard || {
          ...internalCard,
          memoryImageUrl: result.imageUrl,
        };
        setInternalCard(updated);
        if (onCardUpdate && result.updatedCard) {
          onCardUpdate(result.updatedCard);
        }
      } else {
        setImageGenError(result.error || t.addCard.imageGenError);
      }
    } catch (err: any) {
      console.error("[FlashcardRenderer] Memory image generation error:", err);
      setImageGenError(err?.message || t.addCard.imageGenNetworkError);
    } finally {
      setIsGeneratingImage(false);
    }
  };

  const renderStarButton = () => {
    if (!onToggleStar) return null;
    const starred = isCardStarred(internalCard);
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggleStar();
        }}
        title={starred ? t.common.unstarCard : t.common.starCard}
        aria-label={starred ? t.common.unstarCard : t.common.starCard}
        className="w-8 h-8 flex items-center justify-center rounded-[10px] text-amber-500 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors active:scale-95 cursor-pointer"
      >
        <span
          className={`material-symbols-outlined text-[18px] ${
            starred ? "text-amber-400 font-bold" : "text-slate-400/70 dark:text-[#7E87A3] hover:text-amber-400"
          }`}
          style={starred ? { fontVariationSettings: "'FILL' 1" } : undefined}
        >
          star
        </span>
      </button>
    );
  };

  const renderImageGenButton = () => {
    if (!AI_IMAGE_GENERATION_ENABLED) return null;
    return (
    <button
      type="button"
      disabled={isGeneratingImage}
      onClick={handleGenerateImage}
      title={
        isGeneratingImage
          ? t.addCard.generatingImage
          : internalCard.memoryImageUrl
          ? t.addCard.regenerateImage
          : t.addCard.generateImage
      }
      aria-label={t.addCard.generateImage}
      className={`w-8 h-8 flex items-center justify-center rounded-[10px] transition-colors active:scale-95 cursor-pointer disabled:opacity-50 ${
        internalCard.memoryImageUrl
          ? "text-[#5B4AF4] dark:text-[#A394FF] bg-[#ECE9FF]/70 dark:bg-[#2F2466]/60 hover:bg-[#E1DCFF] dark:hover:bg-[#3A2D7C]"
          : "text-slate-500 dark:text-[#98A2BE] hover:text-[#5B4AF4] dark:hover:text-[#A394FF] hover:bg-slate-100 dark:hover:bg-white/[0.06]"
      }`}
    >
      {isGeneratingImage ? (
        <div className="w-3.5 h-3.5 rounded-full border-2 border-[#5B4AF4] dark:border-[#A394FF] border-t-transparent animate-spin" />
      ) : (
        <span className="material-symbols-outlined text-[18px]">
          {internalCard.memoryImageUrl ? "image" : "add_photo_alternate"}
        </span>
      )}
    </button>
    );
  };

  const specialGrammar = getSpecialGrammarForm(internalCard);

  const renderSpecialGrammarIndicator = () => {
    if (!specialGrammar.hasSpecialForm) return null;

    let tooltip = t.flashcardLabels.specialGrammarIndicator;
    if (specialGrammar.kind === "special_plural") {
      tooltip = t.flashcardLabels.specialPluralTooltip;
    } else if (specialGrammar.kind === "irregular_participle") {
      tooltip = t.flashcardLabels.irregularParticipleTooltip;
    } else if (specialGrammar.kind === "sein_perfekt") {
      tooltip = t.flashcardLabels.seinPerfektTooltip;
    }

    return (
      <span
        tabIndex={0}
        role="note"
        onClick={(e) => {
          e.stopPropagation();
        }}
        title={tooltip}
        aria-label={tooltip}
        className="inline-flex items-center justify-center cursor-help shrink-0 self-center"
      >
        <span className="relative flex h-2 w-2">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75" />
          <span className="relative inline-flex rounded-full h-2 w-2 bg-rose-500 ring-2 ring-rose-500/20 shadow-xs" />
        </span>
      </span>
    );
  };

  const renderMemoryImage = (locationKey: string) => {
    const hasImage = Boolean(internalCard.memoryImageUrl);
    const isActivelyGenerating = AI_IMAGE_GENERATION_ENABLED && isGeneratingImage;
    if (!hasImage && !isActivelyGenerating) return null;

    if (!hasImage && isActivelyGenerating) {
      return (
        <div
          key={`memory-img-loading-${locationKey}`}
          className="w-full aspect-video rounded-[16px] border border-dashed border-[#6D5DFB]/45 bg-[#ECE9FF]/45 dark:bg-[#241E4B]/45 flex flex-col items-center justify-center gap-2 text-[#5B4AF4] dark:text-[#A394FF] p-4 animate-pulse select-none"
          dir={direction}
        >
          <div className="w-6 h-6 rounded-full border-2 border-[#5B4AF4] dark:border-[#A394FF] border-t-transparent animate-spin" />
          <span className="text-[12px] font-bold">{t.addCard.generatingImage}</span>
        </div>
      );
    }

    return (
      <div
        key={`memory-img-${locationKey}`}
        className="w-full overflow-hidden rounded-[16px] border border-slate-200/90 dark:border-[#2E354E] bg-[#F5F6FC] dark:bg-[#141826] group relative transition-all"
        dir="ltr"
      >
        <img
          src={internalCard.memoryImageUrl!}
          alt={`${t.addCard.generateImage} - ${internalCard.canonicalForm || internalCard.term}`}
          referrerPolicy="no-referrer"
          loading="lazy"
          className="w-full aspect-video object-cover transition-transform duration-300 group-hover:scale-[1.01]"
        />
        {isActivelyGenerating && (
          <div
            className="absolute inset-0 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center gap-2 text-white text-[12px] font-bold"
            dir={direction}
          >
            <div className="w-4 h-4 rounded-full border-2 border-white border-t-transparent animate-spin" />
            <span>{t.addCard.generatingImage}</span>
          </div>
        )}
      </div>
    );
  };

  const [internalRevealed, setInternalRevealed] = useState(false);
  const [revealedLetterCount, setRevealedLetterCount] = useState<number>(0);

  // Progressive Cloze Hint logic
  const clozeTarget = extractClozeTarget(internalCard);
  const targetChars = Array.from(clozeTarget);
  const isFullyRevealed = targetChars.length > 0 && revealedLetterCount >= targetChars.length;

  // Reset hint when card identity changes
  const cardIdentifier = "id" in internalCard && internalCard.id ? internalCard.id : internalCard.term;
  useEffect(() => {
    setRevealedLetterCount(0);
    setGeneratingSections({});
    setSectionGenErrors({});
    setRegeneratingSections({});
    setRegeneratedPreviews({});
    setRegenerateErrors({});
    if ("id" in internalCard && internalCard.id) {
      DailyReviewTracker.markCardSeenToday(internalCard.id);
    }
  }, [cardIdentifier]);

  // Reset hint when card transitions from revealed back to unrevealed (e.g. user selected "Again" in Leitner study)
  const wasRevealedRef = useRef(controlledRevealed !== undefined ? controlledRevealed : false);
  useEffect(() => {
    const currentlyRevealed = controlledRevealed !== undefined ? controlledRevealed : internalRevealed;
    if (wasRevealedRef.current && !currentlyRevealed) {
      setRevealedLetterCount(0);
    }
    wasRevealedRef.current = currentlyRevealed;
  }, [controlledRevealed, internalRevealed]);

  const cardContainerRef = useRef<HTMLElement>(null);

  const revealNextHintChar = () => {
    if (isFullyRevealed || targetChars.length === 0) return;
    setRevealedLetterCount((prev) => {
      const next = prev + 1;
      return Math.min(next, targetChars.length);
    });
  };

  const handleProgressiveHintClick = (e: React.MouseEvent) => {
    // Clicking the hint must NOT reveal the back of the card
    e.stopPropagation();
    revealNextHintChar();
  };

  const activeFrontMode =
    customFrontMode || template.frontConfig?.defaultMode || "cloze";

  const isRevealed =
    displayMode === "both" ||
    displayMode === "back" ||
    (displayMode === "study"
      ? controlledRevealed !== undefined
        ? controlledRevealed
        : internalRevealed
      : false);

  // Keyboard shortcut: In Cloze mode, Space key reveals progressive hint
  useEffect(() => {
    // Space should only trigger this behavior while a Cloze card is active
    if (activeFrontMode !== "cloze") return;
    if (displayMode === "back") return;
    // In study mode, hints are only active while on the front of the card before reveal
    if (displayMode === "study" && isRevealed) return;
    if (targetChars.length === 0) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      // Must be Space key
      if (e.key !== " " && e.code !== "Space") return;

      // Do not trigger when the user is typing inside an input field
      const activeEl = document.activeElement as HTMLElement | null;
      const targetEl = e.target as HTMLElement | null;

      const isEditableElement = (el: HTMLElement | null): boolean => {
        if (!el) return false;
        const tag = el.tagName.toUpperCase();
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
          return true;
        }
        if (el.isContentEditable) {
          return true;
        }
        if (el.closest("input, textarea, select, [contenteditable='true']")) {
          return true;
        }
        return false;
      };

      if (isEditableElement(activeEl) || isEditableElement(targetEl)) {
        return;
      }

      // If a dialog or modal is open elsewhere and this card is NOT inside that dialog, do not trigger
      const activeDialog = document.querySelector('[role="dialog"]');
      if (
        activeDialog &&
        cardContainerRef.current &&
        !cardContainerRef.current.closest('[role="dialog"]')
      ) {
        return;
      }

      // Prevent browser scrolling and prevent triggering click on any focused element (like Show Answer button)
      e.preventDefault();
      e.stopPropagation();

      // If not yet fully revealed, reveal the next character
      if (!isFullyRevealed) {
        revealNextHintChar();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [activeFrontMode, displayMode, isRevealed, targetChars.length, isFullyRevealed]);

  const handleCardClick = () => {
    if (displayMode === "study" && !isRevealed) {
      if (onReveal) {
        onReveal();
      } else {
        setInternalRevealed(true);
      }
    }
  };

  // Grammar formatting helper
  const renderGrammarSummary = () => {
    if (!internalCard.grammar) return localizePartOfSpeech(internalCard.partOfSpeech, language);
    if (internalCard.grammar.kind === "noun") {
      const parts = [];
      if (internalCard.grammar.article) parts.push(internalCard.grammar.article);
      parts.push(localizePartOfSpeech("Nomen", language));
      if (internalCard.grammar.plural) {
        parts.push(
          `pl. ${internalCard.grammar.pluralArticle || "die"} ${internalCard.grammar.plural}`
        );
      } else if (internalCard.grammar.noPlural) {
        parts.push(t.flashcardLabels.noPluralForm);
      }
      return parts.join(" • ");
    }
    if (internalCard.grammar.kind === "verb") {
      const parts = [localizePartOfSpeech("Verb", language)];
      if (internalCard.grammar.auxiliary) {
        parts.push(`mit ${internalCard.grammar.auxiliary}`);
      }
      if (internalCard.grammar.participleII) {
        parts.push(`Partizip II: ${internalCard.grammar.participleII}`);
      }
      return parts.join(" • ");
    }
    if (internalCard.grammar.kind === "adjective") {
      const parts = [localizePartOfSpeech("Adjektiv", language)];
      if (internalCard.grammar.comparative) parts.push(internalCard.grammar.comparative);
      if (internalCard.grammar.superlative) parts.push(internalCard.grammar.superlative);
      if (parts.length === 1 && internalCard.grammar.details) {
        parts.push(internalCard.grammar.details);
      }
      return parts.join(" • ");
    }
    const raw = internalCard.grammar.details || internalCard.partOfSpeech;
    const localized = localizePartOfSpeech(raw, language);
    return localized || raw || "";
  };

  // Sorted and visible sections from template
  const sortedSections = [...template.backSections]
    .filter((s) => s.visible)
    .sort((a, b) => a.order - b.order);

  const renderBackSection = (key: string) => {
    switch (key) {
      case "target":
        // Included on back if not already shown in front or in back-only mode
        return (
          <div
            key="target"
            className="pb-3 border-b border-slate-100 dark:border-[#282F45]"
            dir="ltr"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="inline-flex items-center h-6 px-2.5 rounded-[8px] text-[10.5px] font-bold bg-[#ECE9FF] dark:bg-[#2F2466] text-[#5B4AF4] dark:text-[#A394FF]">
                  {renderGrammarSummary()}
                </span>
                {renderSpecialGrammarIndicator()}
              </div>
              <div className="flex items-center gap-1">
                {renderStarButton()}
                {renderImageGenButton()}
                {onEdit && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onEdit();
                    }}
                    title={t.cardDetail.editCard}
                    aria-label={t.cardDetail.editCard}
                    className="w-8 h-8 flex items-center justify-center rounded-[10px] text-slate-500 dark:text-[#98A2BE] hover:text-[#5B4AF4] dark:hover:text-[#A394FF] hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors active:scale-95 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[18px]">edit_note</span>
                  </button>
                )}
                {showAudio && (
                  <AudioButton
                    text={internalCard.canonicalForm || internalCard.term}
                    size="sm"
                    title={t.common.pronunciation}
                  />
                )}
              </div>
            </div>
            <h2 className="font-card-title-de text-[21px] sm:text-[23px] font-extrabold text-[#15192C] dark:text-white mt-2 tracking-tight leading-snug">
              {internalCard.canonicalForm || internalCard.term}
            </h2>
          </div>
        );

      case "primaryMeaning":
        return (
          <div
            key="primaryMeaning"
            className={`${isRTL ? "text-right" : "text-left"} rounded-[16px] bg-[#F5F6FC] dark:bg-[#141826] border border-slate-200/70 dark:border-[#282F45] px-3.5 py-3 space-y-1`}
            dir={direction}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10.5px] font-bold text-[#5B4AF4] dark:text-[#A394FF] block">
                {primaryMeaningSectionLabel}
              </span>
              {showAudio && internalCard.primaryMeaning && (
                <AudioButton
                  text={internalCard.primaryMeaning}
                  language={cardOutputLanguage}
                  size="sm"
                  title={meaningAudioTitle}
                />
              )}
            </div>
            <div
              className={`text-[18px] sm:text-[19px] font-extrabold text-[#15192C] dark:text-white leading-snug tracking-tight ${cardTitleFont} ${cardContentAlign} whitespace-pre-line`}
              dir={cardContentDir}
            >
              <ClickablePersianMeanings
                value={internalCard.primaryMeaning}
                disabled={!allowInlineMeaningDelete}
                onUpdate={handlePrimaryMeaningUpdate}
                onActiveChange={setBackMeaningActive}
              />
            </div>
          </div>
        );

      case "perfekt": {
        const perfekt = getPerfektString(internalCard);
        if (!perfekt) return renderMissingSection("perfekt");
        return (
          <div
            key="perfekt"
            className="flex flex-col gap-1.5 pt-2.5 border-t border-slate-100 dark:border-[#282F45]"
            dir="ltr"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400 dark:text-[#8E97B2]">
                {t.flashcardLabels.perfekt}
              </span>
              {showAudio && (
                <AudioButton
                  text={perfekt.fullPerfekt}
                  size="sm"
                  title={t.flashcardLabels.perfekt}
                />
              )}
            </div>
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="font-body-md text-[15px] text-[#5B4AF4] dark:text-[#A394FF] font-extrabold tracking-tight">
                {perfekt.fullPerfekt}
              </span>
              <span className="text-[10.5px] font-mono font-semibold text-slate-500 dark:text-[#98A2BE] bg-[#F5F6FC] dark:bg-[#141826] px-2 py-0.5 rounded-[8px] border border-slate-200/80 dark:border-[#282F45] shrink-0">
                {perfekt.auxiliaryWord} + Partizip II
              </span>
            </div>
          </div>
        );
      }

      case "synonym":
        if (internalCard.synonym && internalCard.synonym.trim()) {
          return (
            <div
              key="synonym"
              className="flex flex-col gap-1 text-left pt-2.5 border-t border-slate-100 dark:border-[#282F45]"
              dir="ltr"
            >
              <span className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400 dark:text-[#8E97B2]">
                {t.flashcardLabels.synonym}
              </span>
              <p className="font-body-md text-[13.5px] text-[#15192C] dark:text-[#F3F4F8] font-semibold">
                {internalCard.synonym}
              </p>
            </div>
          );
        }
        if (internalCard.noSynonym) {
          return (
            <div
              key="synonym"
              className="flex items-center justify-between pt-2.5 border-t border-slate-100 dark:border-[#282F45]"
              dir={direction}
            >
              <span className="text-[10.5px] font-bold text-slate-400 dark:text-[#8E97B2]">
                {t.flashcardLabels.synonym}
              </span>
              <span className="text-[11.5px] text-slate-500 dark:text-[#98A2BE] font-medium">
                {t.flashcardLabels.noDirectSynonym}
              </span>
            </div>
          );
        }
        return renderMissingSection("synonym");

      case "example": {
        if (!internalCard.exampleFull || !internalCard.exampleFull.trim()) {
          return renderMissingSection("example");
        }
        const hasSeparateTranslationSection = template.backSections.some(
          (s) => s.key === "exampleTranslation"
        );
        return (
          <div
            key="example"
            className="flex flex-col gap-2 pt-2.5 border-t border-slate-100 dark:border-[#282F45]"
          >
            {/* German sentence LTR */}
            <div className="flex flex-col gap-1 text-left" dir="ltr">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400 dark:text-[#8E97B2]">
                  {t.flashcardLabels.example}
                </span>
                {showAudio && (
                  <AudioButton
                    text={internalCard.exampleFull}
                    size="sm"
                    title={t.flashcardLabels.example}
                  />
                )}
              </div>
              <p className="font-body-md text-[14.5px] text-[#15192C] dark:text-[#F3F4F8] leading-[1.6] font-medium">
                <HighlightedGermanExample
                  sentence={internalCard.exampleFull}
                  target={internalCard}
                />
              </p>
            </div>
            {/* Backward-compatible inline fallback only if no separate exampleTranslation section exists in template */}
            {!hasSeparateTranslationSection && internalCard.exampleTranslation && (
              <div
                className="pt-2 border-t border-slate-100 dark:border-[#282F45] flex items-center justify-between gap-2"
                dir={cardContentDir}
              >
                <p className={`text-[12.5px] text-slate-600 dark:text-[#B8C0D6] font-medium leading-relaxed ${cardContentFont} ${cardContentAlign}`}>
                  {isCardOutputPersian
                    ? `«${internalCard.exampleTranslation}»`
                    : `"${internalCard.exampleTranslation}"`}
                </p>
                {showAudio && (
                  <AudioButton
                    text={internalCard.exampleTranslation}
                    language={cardOutputLanguage}
                    size="sm"
                    title={translationAudioTitle}
                  />
                )}
              </div>
            )}
          </div>
        );
      }

      case "exampleTranslation":
        if (!internalCard.exampleTranslation || !internalCard.exampleTranslation.trim()) {
          return renderMissingSection("exampleTranslation");
        }
        return (
          <div
            key="exampleTranslation"
            className={`flex flex-col gap-1 ${isRTL ? "text-right" : "text-left"} pt-2.5 border-t border-slate-100 dark:border-[#282F45]`}
            dir={direction}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10.5px] font-bold text-slate-400 dark:text-[#8E97B2] block">
                {t.flashcardLabels.exampleTranslation}
              </span>
              {showAudio && (
                <AudioButton
                  text={internalCard.exampleTranslation}
                  language={cardOutputLanguage}
                  size="sm"
                  title={translationAudioTitle}
                />
              )}
            </div>
            <p
              className={`text-[13px] text-[#28304A] dark:text-[#D5DBEC] font-medium leading-relaxed ${cardContentFont} ${cardContentAlign}`}
              dir={cardContentDir}
            >
              {isCardOutputPersian
                ? `«${internalCard.exampleTranslation}»`
                : `"${internalCard.exampleTranslation}"`}
            </p>
          </div>
        );

      case "transformedExample": {
        if (
          !isTransformedExampleApplicable(internalCard) ||
          !internalCard.exampleFull ||
          !internalCard.exampleFull.trim()
        ) {
          return null;
        }
        if (
          !internalCard.transformedExample ||
          !internalCard.transformedExample.trim()
        ) {
          return renderMissingSection("transformedExample");
        }
        const sectionHeading = isVerbCard(internalCard)
          ? t.flashcardLabels.perfektExample
          : t.flashcardLabels.pluralExample;
        return (
          <div
            key="transformedExample"
            data-testid="back-section-transformedExample"
            className="flex flex-col gap-2 pt-2.5 border-t border-slate-100 dark:border-[#282F45]"
          >
            <div className="flex flex-col gap-1 text-left" dir="ltr">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400 dark:text-[#8E97B2]">
                  {sectionHeading}
                </span>
                {showAudio && (
                  <AudioButton
                    text={internalCard.transformedExample}
                    size="sm"
                    title={sectionHeading}
                  />
                )}
              </div>
              <p className="font-body-md text-[14px] text-[#15192C] dark:text-[#F3F4F8] leading-[1.6] font-medium">
                <HighlightedGermanExample
                  sentence={internalCard.transformedExample}
                  target={internalCard}
                  highlightPerfektAuxiliary={isVerbCard(internalCard)}
                />
              </p>
            </div>
            {internalCard.transformedExampleTranslation &&
              internalCard.transformedExampleTranslation.trim() && (
                <div
                  className="pt-1.5 border-t border-slate-100/80 dark:border-[#252B40] flex items-center justify-between gap-2"
                  dir={cardContentDir}
                >
                  <p
                    className={`text-[12px] text-slate-500 dark:text-[#A4ACC2] font-medium leading-relaxed ${cardContentFont} ${cardContentAlign}`}
                  >
                    {isCardOutputPersian
                      ? `«${internalCard.transformedExampleTranslation}»`
                      : `"${internalCard.transformedExampleTranslation}"`}
                  </p>
                  {showAudio && (
                    <AudioButton
                      text={internalCard.transformedExampleTranslation}
                      language={cardOutputLanguage}
                      size="sm"
                      title={translationAudioTitle}
                    />
                  )}
                </div>
              )}
          </div>
        );
      }

      case "grammar": {
        const hasSeparatePerfektSection = template.backSections.some(
          (s) => s.key === "perfekt"
        );
        const hasVisiblePerfektSection = sortedSections.some((s) => s.key === "perfekt");
        const perfektFallback = !hasSeparatePerfektSection ? getPerfektString(internalCard) : null;
        const showGrammarGenerate =
          allowSectionGeneration &&
          shouldShowSectionGenerateButton("grammar", internalCard, true) &&
          !(isVerbCard(internalCard) && hasVisiblePerfektSection);
        const grammarErr = sectionGenErrors.grammar || null;

        return (
          <div key="grammar" className="flex flex-col gap-2 pt-2.5 border-t border-slate-100 dark:border-[#282F45]">
            {perfektFallback && (
              <div
                className="flex flex-col gap-1 rounded-[12px] bg-[#F5F6FC] dark:bg-[#141826] border border-slate-200/70 dark:border-[#282F45] p-2.5"
                dir="ltr"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-[#8E97B2]">
                    {t.flashcardLabels.perfekt}
                  </span>
                  {showAudio && (
                    <AudioButton
                      text={perfektFallback.fullPerfekt}
                      size="sm"
                      title={t.flashcardLabels.perfekt}
                    />
                  )}
                </div>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="font-body-md text-[14px] text-[#5B4AF4] dark:text-[#A394FF] font-extrabold tracking-tight">
                    {perfektFallback.fullPerfekt}
                  </span>
                  <span className="text-[10px] font-mono text-slate-500 dark:text-[#98A2BE] bg-white dark:bg-[#1A1F31] px-2 py-0.5 rounded-md border border-slate-200/80 dark:border-[#2E354E] shrink-0">
                    {perfektFallback.auxiliaryWord} + Partizip II
                  </span>
                </div>
              </div>
            )}
            <div
              className="flex items-center justify-between gap-2 text-[11.5px] flex-wrap"
              dir="ltr"
            >
              <span className="font-bold uppercase tracking-wider text-slate-400 dark:text-[#8E97B2] text-[10.5px]">
                {t.flashcardLabels.grammar}
              </span>
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[#15192C] dark:text-[#F3F4F8] font-semibold bg-[#F5F6FC] dark:bg-[#141826] px-2.5 py-1 rounded-[8px] border border-slate-200/80 dark:border-[#282F45] text-[11px]">
                  {renderGrammarSummary()}
                </span>
                {showGrammarGenerate && (
                  <InlineSectionGenerateButton
                    sectionKey="grammar"
                    isGenerating={Boolean(generatingSections.grammar)}
                    onGenerate={() => handleGenerateSection("grammar")}
                    tooltip={
                      isNounCard(internalCard)
                        ? t.flashcardLabels.generatePluralTooltip
                        : t.flashcardLabels.generateSection
                    }
                  />
                )}
              </div>
            </div>
            {grammarErr && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[10px] bg-rose-500/10 border border-rose-500/20 text-[11px] text-rose-600 dark:text-rose-400"
                dir={direction}
              >
                <span className="truncate font-medium">{grammarErr}</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleGenerateSection("grammar");
                  }}
                  className="px-2 py-0.5 rounded bg-rose-500/15 hover:bg-rose-500/25 text-rose-700 dark:text-rose-300 font-bold text-[10px] transition cursor-pointer shrink-0"
                >
                  {t.common.retry}
                </button>
              </div>
            )}
          </div>
        );
      }

      case "similarWords":
        if (!internalCard.similarWords || internalCard.similarWords.length === 0) {
          return renderMissingSection("similarWords");
        }
        return (
          <div key="similarWords" className="space-y-1.5 pt-2.5 border-t border-slate-100 dark:border-[#282F45]" dir={direction}>
            <span className={`text-[10.5px] font-bold text-slate-400 dark:text-[#8E97B2] block ${isRTL ? "text-right" : "text-left"}`}>
              {t.flashcardLabels.similarWords}
            </span>
            <div className="divide-y divide-slate-100 dark:divide-[#282F45] rounded-[14px] bg-[#F5F6FC]/85 dark:bg-[#141826]/85 border border-slate-200/70 dark:border-[#282F45] px-3">
              {internalCard.similarWords.map((sim, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between gap-3 py-2 text-[12px]"
                >
                  <span className="font-body-md font-bold text-[#5B4AF4] dark:text-[#A394FF] shrink-0" dir="ltr">
                    {sim.word}
                  </span>
                  <span
                    className={`text-slate-600 dark:text-[#B8C0D6] ${cardContentAlign} ${cardContentFont} leading-snug`}
                    dir={cardContentDir}
                  >
                    {sim.difference}
                  </span>
                </div>
              ))}
            </div>
          </div>
        );

      case "explanation":
        if (!internalCard.explanation || !internalCard.explanation.trim()) {
          return renderMissingSection("explanation");
        }
        return (
          <div key="explanation" className={`${isRTL ? "text-right" : "text-left"} space-y-1.5 pt-2.5 border-t border-slate-100 dark:border-[#282F45]`} dir={direction}>
            <SectionRegenerateHeader
              sectionKey="explanation"
              title={t.flashcardLabels.explanation}
              canRegenerate={allowSectionGeneration}
              isRegenerating={Boolean(regeneratingSections.explanation)}
              onRegenerate={() => handleRegenerateSection("explanation")}
            />
            <p
              className={`text-[12.5px] text-[#28304A] dark:text-[#D5DBEC] leading-[1.7] ${cardContentAlign} ${cardContentFont}`}
              dir={cardContentDir}
            >
              {internalCard.explanation}
            </p>
            {internalCard.nuance && (
              <p
                className={`text-[11px] text-[#5B4AF4] dark:text-[#B4A8FF] bg-[#ECE9FF]/80 dark:bg-[#2F2466]/70 px-2.5 py-1 rounded-[10px] ${cardContentAlign} ${cardContentFont}`}
                dir={cardContentDir}
              >
                <span className="font-bold" dir={direction}>{t.flashcardLabels.nuance}: </span>{internalCard.nuance}
              </p>
            )}
            <SectionRegeneratePreview
              sectionKey="explanation"
              previewText={regeneratedPreviews.explanation || null}
              error={regenerateErrors.explanation || null}
              isRegenerating={Boolean(regeneratingSections.explanation)}
              onAccept={() => handleAcceptRegeneration("explanation")}
              onTryAgain={() => handleRegenerateSection("explanation")}
              onCancel={() => handleCancelRegeneration("explanation")}
            />
          </div>
        );

      case "etymology":
        if (!internalCard.etymology || !internalCard.etymology.trim()) {
          return renderMissingSection("etymology");
        }
        return (
          <div key="etymology" className={`${isRTL ? "text-right" : "text-left"} space-y-1.5 pt-2.5 border-t border-slate-100 dark:border-[#282F45]`} dir={direction}>
            <SectionRegenerateHeader
              sectionKey="etymology"
              title={t.flashcardLabels.etymology}
              canRegenerate={allowSectionGeneration}
              isRegenerating={Boolean(regeneratingSections.etymology)}
              onRegenerate={() => handleRegenerateSection("etymology")}
            />
            <p
              className={`text-[12.5px] text-[#28304A] dark:text-[#D5DBEC] leading-[1.7] ${cardContentAlign} ${cardContentFont} whitespace-pre-line`}
              dir={cardContentDir}
            >
              {internalCard.etymology}
            </p>
            <SectionRegeneratePreview
              sectionKey="etymology"
              previewText={regeneratedPreviews.etymology || null}
              error={regenerateErrors.etymology || null}
              isRegenerating={Boolean(regeneratingSections.etymology)}
              onAccept={() => handleAcceptRegeneration("etymology")}
              onTryAgain={() => handleRegenerateSection("etymology")}
              onCancel={() => handleCancelRegeneration("etymology")}
            />
          </div>
        );

      case "secondaryMeaning":
        if (!isCardOutputPersian) {
          return null;
        }
        if (
          !internalCard.secondaryMeaning ||
          !internalCard.secondaryMeaning.trim()
        ) {
          return renderMissingSection("secondaryMeaning");
        }
        if (
          areEquivalentMeanings(
            internalCard.primaryMeaning,
            internalCard.secondaryMeaning
          )
        ) {
          return null;
        }
        return (
          <div key="secondaryMeaning" className="text-left text-[12px] pt-2.5 border-t border-slate-100 dark:border-[#282F45] space-y-0.5" dir="ltr">
            <span className="text-[10.5px] uppercase font-bold text-slate-400 dark:text-[#8E97B2] block">
              {t.flashcardLabels.secondaryMeaning}
            </span>
            <span className="text-[#15192C] dark:text-[#F3F4F8] font-semibold">{internalCard.secondaryMeaning}</span>
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <article
      ref={cardContainerRef}
      onClick={handleCardClick}
      className={`bg-white dark:bg-[#1A1F31] rounded-[22px] border border-slate-200/90 dark:border-[#2E354E] p-4 sm:p-[18px] flex flex-col gap-3.5 relative shadow-[0_8px_24px_rgba(15,23,42,0.05)] dark:shadow-[0_14px_30px_rgba(0,0,0,0.34)] transition-all select-none ${
        displayMode === "study" && !isRevealed
          ? "cursor-pointer hover:border-[#6D5DFB]/45 dark:hover:border-[#6D5DFB]/55 active:scale-[0.99]"
          : ""
      }`}
    >
      {/* FRONT SECTION */}
      {(displayMode === "front" || displayMode === "both" || displayMode === "study") && (
        <section className="space-y-3">
          {activeFrontMode === "word-meaning" || (activeFrontMode as string) === "word-persian" ? (
            /* Word (Persian) Mode Front: German word + prompt 'معنی‌اش می‌شود: ...؟' */
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2" dir="ltr">
                <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                  <span className="text-[10.5px] font-bold tracking-wide text-[#5B4AF4] dark:text-[#A394FF] bg-[#ECE9FF] dark:bg-[#2F2466] px-2.5 py-0.5 rounded-[8px]">
                    {t.studySetup.wordMeaningMode || "واژه (فارسی)"}
                  </span>
                  <span className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-600 dark:text-[#B0B8CE] bg-[#F5F6FC] dark:bg-[#141826] px-2 py-0.5 rounded-[8px] border border-slate-200/80 dark:border-[#282F45]">
                    {localizePartOfSpeech(internalCard.partOfSpeech, language)}
                  </span>
                  {internalCard.grammar?.kind === "noun" && internalCard.grammar.article && (
                    <span className="text-[10.5px] font-bold text-[#5B4AF4] dark:text-[#A394FF] bg-[#ECE9FF]/75 dark:bg-[#2F2466]/70 px-2 py-0.5 rounded-[8px]">
                      {internalCard.grammar.article}
                    </span>
                  )}
                  {renderSpecialGrammarIndicator()}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {renderStarButton()}
                  {renderImageGenButton()}
                  {onEdit && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onEdit();
                      }}
                      title={t.cardDetail.editCard}
                      aria-label={t.cardDetail.editCard}
                      className="w-8 h-8 flex items-center justify-center rounded-[10px] text-slate-500 dark:text-[#98A2BE] hover:text-[#5B4AF4] dark:hover:text-[#A394FF] hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors active:scale-95 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[18px]">edit_note</span>
                    </button>
                  )}
                  {showAudio && (
                    <AudioButton
                      text={internalCard.canonicalForm || internalCard.term}
                      size="sm"
                      title={t.common.pronunciation}
                    />
                  )}
                </div>
              </div>

              {/* Bidirectional Word + Prompt Layout: RTL container with LTR German word */}
              <div
                className="bg-[#F5F6FC] dark:bg-[#141826] rounded-[16px] px-3.5 py-3.5 border border-slate-200/75 dark:border-[#282F45]"
                dir="rtl"
              >
                <div className="flex items-baseline flex-wrap gap-2 text-right">
                  <bdi
                    dir="ltr"
                    className="font-card-title-de text-[22px] sm:text-[24px] font-extrabold text-[#15192C] dark:text-white tracking-tight leading-snug"
                  >
                    {internalCard.canonicalForm || internalCard.term}
                  </bdi>
                  <span
                    dir="rtl"
                    className="font-body-fa text-[15px] sm:text-[16px] font-bold text-[#5B4AF4] dark:text-[#A394FF] leading-relaxed"
                  >
                    {t.studySetup.wordMeaningPrompt || "معنی‌اش می‌شود: ...؟"}
                  </span>
                </div>
              </div>

              {/* Complete German Example Sentence with Speaker Audio Button on Front (skip if identical to full-phrase heading) */}
              {internalCard.exampleFull &&
                internalCard.exampleFull.trim().toLowerCase() !==
                  (internalCard.canonicalForm || internalCard.term).trim().toLowerCase() && (
                <div
                  className="flex items-center justify-between gap-2.5 bg-[#F5F6FC]/75 dark:bg-[#141826]/80 rounded-[15px] px-3.5 py-2.5 border border-slate-200/70 dark:border-[#282F45]"
                  dir="ltr"
                >
                  <p className="font-body-md text-[17px] font-medium text-on-surface/90 dark:text-on-surface/95 leading-[1.5] break-words whitespace-normal flex-1 min-w-0">
                    <HighlightedGermanExample
                      sentence={internalCard.exampleFull}
                      target={internalCard}
                    />
                  </p>
                  {showAudio && (
                    <AudioButton
                      text={internalCard.exampleFull}
                      size="sm"
                      title={t.flashcardLabels.example}
                      className="shrink-0"
                    />
                  )}
                </div>
              )}
            </div>
          ) : activeFrontMode === "word" ? (
            /* Word Mode Front */
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2" dir="ltr">
                <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                  <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#5B4AF4] dark:text-[#A394FF] bg-[#ECE9FF] dark:bg-[#2F2466] px-2.5 py-0.5 rounded-[8px]">
                    {localizePartOfSpeech(internalCard.partOfSpeech, language)}
                  </span>
                  {internalCard.grammar?.kind === "noun" && internalCard.grammar.article && (
                    <span className="text-[10.5px] font-bold text-slate-600 dark:text-[#B0B8CE] bg-[#F5F6FC] dark:bg-[#141826] px-2 py-0.5 rounded-[8px] border border-slate-200/80 dark:border-[#282F45]">
                      {internalCard.grammar.article}
                    </span>
                  )}
                  {renderSpecialGrammarIndicator()}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {renderStarButton()}
                  {renderImageGenButton()}
                  {onEdit && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onEdit();
                      }}
                      title={t.cardDetail.editCard}
                      aria-label={t.cardDetail.editCard}
                      className="w-8 h-8 flex items-center justify-center rounded-[10px] text-slate-500 dark:text-[#98A2BE] hover:text-[#5B4AF4] dark:hover:text-[#A394FF] hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors active:scale-95 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[18px]">edit_note</span>
                    </button>
                  )}
                  {showAudio && (
                    <AudioButton
                      text={internalCard.canonicalForm || internalCard.term}
                      size="sm"
                      title={t.common.pronunciation}
                    />
                  )}
                </div>
              </div>

              <div className="pt-0.5 pb-1" dir="ltr">
                <h1 className="font-card-title-de text-[24px] sm:text-[26px] font-extrabold text-[#15192C] dark:text-white tracking-tight leading-snug break-words">
                  {internalCard.canonicalForm || internalCard.term}
                </h1>
              </div>

              {/* Complete German Example Sentence with Speaker Audio Button on Front (skip if identical to full-phrase heading) */}
              {internalCard.exampleFull &&
                internalCard.exampleFull.trim().toLowerCase() !==
                  (internalCard.canonicalForm || internalCard.term).trim().toLowerCase() && (
                <div
                  className="flex items-center justify-between gap-2.5 bg-[#F5F6FC] dark:bg-[#141826] rounded-[15px] px-3.5 py-2.5 border border-slate-200/75 dark:border-[#282F45]"
                  dir="ltr"
                >
                  <p className="font-body-md text-[17px] font-medium text-on-surface/90 dark:text-on-surface/95 leading-[1.5] break-words whitespace-normal flex-1 min-w-0">
                    <HighlightedGermanExample
                      sentence={internalCard.exampleFull}
                      target={internalCard}
                    />
                  </p>
                  {showAudio && (
                    <AudioButton
                      text={internalCard.exampleFull}
                      size="sm"
                      title={t.flashcardLabels.example}
                      className="shrink-0"
                    />
                  )}
                </div>
              )}
            </div>
          ) : (
            /* Cloze Mode Front */
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2" dir="ltr">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[10.5px] font-bold tracking-wider uppercase text-[#5B4AF4] dark:text-[#A394FF] bg-[#ECE9FF] dark:bg-[#2F2466] px-2.5 py-0.5 rounded-[8px]">
                    {t.studySetup.clozeMode}
                  </span>
                  {renderSpecialGrammarIndicator()}
                  {!isFullyRevealed && (
                    <span
                      className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-500 dark:text-[#98A2BE] bg-[#F5F6FC] dark:bg-[#141826] px-2 py-0.5 rounded-[8px] border border-slate-200/80 dark:border-[#282F45] select-none"
                      title={t.studySession.hintSpaceKey}
                    >
                      <kbd className="font-mono text-[9px] font-bold bg-white dark:bg-[#1A1F31] text-slate-600 dark:text-[#B0B8CE] px-1 rounded border border-slate-200 dark:border-[#2E354E]">
                        Space
                      </kbd>
                      <span className={`${isRTL ? "font-body-fa" : "font-sans"} text-[9.5px]`}>{t.common.hint}</span>
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {renderStarButton()}
                  {renderImageGenButton()}
                  {onEdit && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onEdit();
                      }}
                      title={t.cardDetail.editCard}
                      aria-label={t.cardDetail.editCard}
                      className="w-8 h-8 flex items-center justify-center rounded-[10px] text-slate-500 dark:text-[#98A2BE] hover:text-[#5B4AF4] dark:hover:text-[#A394FF] hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors active:scale-95 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[18px]">edit_note</span>
                    </button>
                  )}
                  {showAudio && internalCard.exampleFull && (
                    <AudioButton
                      text={internalCard.exampleFull}
                      size="sm"
                      title={t.common.playSentence}
                    />
                  )}
                </div>
              </div>
              <div className="bg-[#F5F6FC] dark:bg-[#141826] rounded-[16px] p-3.5 border border-slate-200/75 dark:border-[#282F45]" dir="ltr">
                <p className="font-body-md text-[15.5px] text-[#15192C] dark:text-[#F3F4F8] leading-[1.65] font-medium">
                  {(() => {
                    const normalizedCloze = normalizeClozeString(internalCard.exampleCloze || "");
                    const clozeParts = normalizedCloze ? normalizedCloze.split("…") : [""];

                    let hintDisplayContent = "…";
                    if (isFullyRevealed) {
                      hintDisplayContent = clozeTarget;
                    } else if (revealedLetterCount > 0) {
                      hintDisplayContent = targetChars.slice(0, revealedLetterCount).join("") + "…";
                    }

                    return clozeParts.map((part, i, arr) => (
                      <React.Fragment key={i}>
                        {part}
                        {i < arr.length - 1 && (
                          <button
                            type="button"
                            onClick={handleProgressiveHintClick}
                            disabled={isFullyRevealed}
                            aria-label={
                              isFullyRevealed
                                ? t.studySession.hintFullAnswer.replace("{target}", clozeTarget)
                                : revealedLetterCount === 0
                                ? t.studySession.hintFirstLetter
                                : t.studySession.hintNextLetter
                            }
                            title={
                              isFullyRevealed
                                ? undefined
                                : t.studySession.hintButtonTitle
                            }
                            className={`inline-flex items-center justify-center font-mono font-bold text-[13px] px-2.5 py-0.5 mx-1 min-w-[30px] h-7 rounded-[9px] transition-all duration-150 align-baseline whitespace-pre ${
                              isFullyRevealed
                                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/40 cursor-default select-text"
                                : revealedLetterCount > 0
                                ? "bg-[#E1DCFF] dark:bg-[#3A2D7C] text-[#5B4AF4] dark:text-[#B9ADFF] border border-[#6D5DFB]/45 cursor-pointer select-none active:scale-95"
                                : "bg-[#ECE9FF] hover:bg-[#E1DCFF] dark:bg-[#2F2466] dark:hover:bg-[#3A2D7C] text-[#5B4AF4] dark:text-[#A394FF] border border-indigo-200/80 dark:border-[#4D4199]/60 cursor-pointer select-none active:scale-95"
                            }`}
                          >
                            {hintDisplayContent}
                          </button>
                        )}
                      </React.Fragment>
                    ));
                  })()}
                </p>
              </div>
              {/* Primary Meaning directly below cloze sentence */}
              {internalCard.primaryMeaning && (
                <div className={`${isRTL ? "text-right" : "text-left"} pt-0.5 relative`} dir={direction}>
                  <p className={`${isRTL ? "font-body-fa" : "font-body-md"} text-[13px] font-medium text-slate-600 dark:text-[#B8C0D6] leading-snug`}>
                    <span className="font-bold text-[#15192C] dark:text-white">{t.common.meaningPrefix}</span>{" "}
                    <span dir={cardContentDir} className={cardContentFont}>
                      <ClickablePersianMeanings
                        value={internalCard.primaryMeaning}
                        disabled={!allowInlineMeaningDelete}
                        onUpdate={handlePrimaryMeaningUpdate}
                        onActiveChange={setFrontMeaningActive}
                        inline
                      />
                    </span>
                  </p>
                </div>
              )}
              {/* Optional context prompt in Cloze mode if enabled in template */}
              {template.frontConfig?.showTranslationInCloze && internalCard.exampleTranslation && (
                <div className={cardContentAlign} dir={cardContentDir}>
                  <p className={`${cardContentFont} text-[11.5px] text-slate-500 dark:text-[#98A2BE] font-medium`}>
                    {isCardOutputPersian
                      ? `«${internalCard.exampleTranslation}»`
                      : `"${internalCard.exampleTranslation}"`}
                  </p>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Image Generation Error Banner */}
      {AI_IMAGE_GENERATION_ENABLED && imageGenError && (
        <div
          className="p-2.5 bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-500/25 rounded-[12px] text-[11px] flex items-center justify-between gap-2 transition-all select-none"
          dir={direction}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="material-symbols-outlined text-[16px] shrink-0 text-rose-600 dark:text-rose-400">
              error
            </span>
            <span className="truncate font-medium">{imageGenError}</span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handleGenerateImage}
              className="px-2 py-0.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-700 dark:text-rose-300 font-bold text-[10.5px] transition cursor-pointer"
            >
              {t.common.retry}
            </button>
            <button
              type="button"
              onClick={() => setImageGenError(null)}
              className="w-5 h-5 flex items-center justify-center rounded text-rose-700 dark:text-rose-300 hover:bg-rose-500/15 transition cursor-pointer"
              aria-label={t.common.close}
            >
              <span className="material-symbols-outlined text-[14px]">close</span>
            </button>
          </div>
        </div>
      )}

      {/* TAP TO REVEAL HINT IN STUDY MODE */}
      {displayMode === "study" && !isRevealed && (
        <div className="pt-3 mt-0.5 border-t border-dashed border-slate-200 dark:border-[#282F45] flex items-center justify-center gap-1.5 text-slate-400 dark:text-[#8E97B2]">
          <span className="material-symbols-outlined text-[17px] text-[#5B4AF4] dark:text-[#A394FF]">
            touch_app
          </span>
          <span className={`${isRTL ? "font-body-fa" : "font-sans"} text-[12px] font-medium`}>
            {t.studySession.clickToReveal}
          </span>
        </div>
      )}

      {/* REVEALED BACK SECTIONS WITH DYNAMIC IMAGE PLACEMENT */}
      {isRevealed && (
        <section className="pt-3 flex flex-col gap-3 border-t border-slate-200/80 dark:border-[#2E354E]">
          {(() => {
            const elements: React.ReactNode[] = [];
            let imageRendered = false;
            const shouldShowImage = Boolean(
              internalCard.memoryImageUrl || (AI_IMAGE_GENERATION_ENABLED && isGeneratingImage)
            );

            sortedSections.forEach((sec) => {
              // 2. قبل از مثال (beforeExample)
              if (
                shouldShowImage &&
                !imageRendered &&
                effectivePlacement === "beforeExample" &&
                sec.key === "example"
              ) {
                elements.push(renderMemoryImage("before-example"));
                imageRendered = true;
              }

              // Render section content
              const secElement = renderBackSection(sec.key);
              if (secElement) {
                elements.push(secElement);
              }

              // 1. بعد از معنی فارسی (afterPrimaryMeaning)
              if (
                shouldShowImage &&
                !imageRendered &&
                effectivePlacement === "afterPrimaryMeaning" &&
                sec.key === "primaryMeaning"
              ) {
                elements.push(renderMemoryImage("after-primary-meaning"));
                imageRendered = true;
              }

              // 3. بعد از مثال (afterExample)
              const hasSeparateTranslation = sortedSections.some(
                (s) => s.key === "exampleTranslation" && s.visible
              );
              const isAfterExampleAnchor = hasSeparateTranslation
                ? sec.key === "exampleTranslation"
                : sec.key === "example";

              if (
                shouldShowImage &&
                !imageRendered &&
                effectivePlacement === "afterExample" &&
                isAfterExampleAnchor
              ) {
                elements.push(renderMemoryImage("after-example"));
                imageRendered = true;
              }
            });

            // 4. انتهای کارت (endOfCard) OR fallback if target anchor wasn't present
            if (shouldShowImage && (!imageRendered || effectivePlacement === "endOfCard")) {
              elements.push(renderMemoryImage("end-of-card"));
            }

            return elements;
          })()}
        </section>
      )}
    </article>
  );
};
