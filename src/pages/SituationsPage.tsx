import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import type {
  SavedSituation,
  SituationExpression,
  SituationFlashcardPreview,
  SituationGenerationMode,
} from "../types";
import {
  MAX_SAVED_SITUATIONS,
  SituationService,
  appendBatchToSituation,
  createSituationFromInitialGeneration,
  getAllSituationExpressions,
  getSituationStats,
  toggleExpressionSelection,
} from "../services/SituationService";
import { useLanguage } from "../context/LanguageContext";
import { useTheme } from "../context/ThemeContext";
import { AudioButton } from "../components/common/AudioButton";
import { PhraseFlashcardPreviewModal } from "../components/situations/PhraseFlashcardPreviewModal";

const QUICK_SCENARIOS_FA = [
  {
    label: "صندوق رستوران",
    text: "فردا قرار است در صندوق یک رستوران کار کنم. می‌خواهم یاد بگیرم چه چیزهایی به مشتری‌ها بگویم و مشتری‌ها چه چیزهایی ممکن است به من بگویند.",
  },
  {
    label: "مطب پزشک",
    text: "وقت دکتر دارم و می‌خواهم بتوانم علائم بیماری‌ام را توضیح بدهم، جواب سوال‌های پزشک را بدهم و درباره نسخه و دارو بپرسم.",
  },
  {
    label: "بازدید و اجاره خانه",
    text: "برای بازدید یک آپارتمان اجاره‌ای می‌روم و می‌خواهم با صاحب‌خانه درباره اجاره، هزینه‌های جانبی، قرارداد و زمان تحویل صحبت کنم.",
  },
  {
    label: "اداره و ثبت‌نام",
    text: "باید به اداره (Bürgeramt / Ausländerbehörde) بروم، مدارکم را تحویل بدهم، سوال بپرسم و اگر مدرکی کم بود درست جواب بدهم.",
  },
];

const QUICK_SCENARIOS_EN = [
  {
    label: "Restaurant Cashier",
    text: "Tomorrow I am working at a restaurant cashier. I want to learn what to say to customers and what customers might say to me.",
  },
  {
    label: "Doctor's Appointment",
    text: "I have a doctor's appointment and want to describe my symptoms, answer the doctor's questions, and ask about prescriptions and medication.",
  },
  {
    label: "Apartment Viewing & Rent",
    text: "I am going to an apartment viewing and want to talk to the landlord about rent, utilities, the contract, and move-in dates.",
  },
  {
    label: "Government Office",
    text: "I have to visit the Bürgeramt / Ausländerbehörde, hand in my documents, ask questions, and respond politely if something is missing.",
  },
];

const QUICK_SCENARIOS_DE = [
  {
    label: "Restaurantkasse",
    text: "Morgen arbeite ich an der Kasse in einem Restaurant. Ich möchte lernen, was ich zu Gästen sage und was Gäste zu mir sagen könnten.",
  },
  {
    label: "Arzttermin",
    text: "Ich habe einen Arzttermin und möchte meine Symptome beschreiben, Fragen beantworten und nach Rezept und Medikamenten fragen.",
  },
  {
    label: "Wohnungsbesichtigung",
    text: "Ich gehe zu einer Wohnungsbesichtigung und möchte mit dem Vermieter über Miete, Nebenkosten, Vertrag und Einzugstermin sprechen.",
  },
  {
    label: "Amt & Anmeldung",
    text: "Ich muss zum Bürgeramt / zur Ausländerbehörde, Unterlagen abgeben, Fragen stellen und höflich reagieren, falls etwas fehlt.",
  },
];

const GENERIC_FOLLOWUPS_FA = [
  "زاویه دید را عوض کن و نقش طرف مقابل را بگو.",
  "اگر در این موقعیت مشکلی یا سوءتفاهمی پیش بیاید چه بگویم؟",
  "جایگزین‌های محترمانه‌تر و رسمی‌تر بده.",
  "عبارت‌های کوتاه‌تر و محاوره‌ای‌تر برای همین موقعیت بده.",
];

const GENERIC_FOLLOWUPS_EN = [
  "Switch roles and show what the other person might say.",
  "What should I say if a problem or misunderstanding comes up?",
  "Give me more polite and formal alternatives.",
  "Give me shorter, more casual everyday expressions.",
];

const GENERIC_FOLLOWUPS_DE = [
  "Wechsle die Rolle und zeig, was die andere Person sagen könnte.",
  "Was sage ich, wenn ein Problem oder Missverständnis entsteht?",
  "Gib mir höflichere und formellere Alternativen.",
  "Gib mir kürzere, alltagstauglichere Formulierungen.",
];

function getContextualFollowUps(
  situation: SavedSituation | null,
  language: string
): string[] {
  if (!situation) {
    return language === "de"
      ? GENERIC_FOLLOWUPS_DE
      : language === "en"
      ? GENERIC_FOLLOWUPS_EN
      : GENERIC_FOLLOWUPS_FA;
  }

  // 1. Prefer AI-generated follow-up suggestions tailored specifically to this situation
  if (Array.isArray(situation.suggestedFollowUps) && situation.suggestedFollowUps.length > 0) {
    return situation.suggestedFollowUps.slice(0, 4);
  }

  // 2. Fallback for older saved situations created before AI follow-up suggestions existed
  const combined = `${situation.title} ${situation.description} ${situation.currentFocus || ""}`.toLowerCase();

  if (language === "fa") {
    if (/(پزشک|دکتر|بیمار|مطب|دارو|نسخه|علائم|بیمارستان|درمان|arzt|patient|rezept)/i.test(combined)) {
      return [
        "بیشتر روی پرسیدن درباره نحوه مصرف دارو، دوز و عوارض جانبی تمرکز کن.",
        "حالا برای گرفتن گواهی استعلاجی (Krankschreibung) یا وقت ویزیت بعدی چه بگویم؟",
        "سوال‌های احتمالی پزشک و جواب‌های کوتاه و دقیق بیمار را بگو.",
        "برای گرفتن دارو از داروخانه (Apotheke) با همین نسخه چه عباراتی لازم است؟",
      ];
    }
    if (/(رستوران|کافه|صندوق|گارسون|غذا|سفارش|کارت‌خوان|kellner|restaurant|kasse)/i.test(combined)) {
      return [
        "بیشتر روی مشکلات پرداخت و کارت‌خوان تمرکز کن.",
        "زاویه دید را عوض کن و نقش طرف مقابل را در این موقعیت بگو.",
        "جایگزین‌های محترمانه‌تر و رسمی‌تر برای همین موقعیت بده.",
        "اگر مشتری ناراضی یا عجول باشد چه عباراتی ممکن است ردوبدل شود؟",
      ];
    }
    if (/(خانه|آپارتمان|اجاره|صاحب‌خانه|قرارداد|ودیعه|wohnung|miete|vermieter)/i.test(combined)) {
      return [
        "بیشتر روی پرسیدن درباره هزینه‌های جانبی (Nebenkosten) و ودیعه (Kaution) تمرکز کن.",
        "سوال‌های احتمالی صاحب‌خانه از مستأجر و جواب‌های مناسب را بگو.",
        "درباره زمان تحویل کلید، قرارداد و وسایل خانه چه بپرسم؟",
        "اگر بخواهم محترمانه درباره مشکل یا تعمیر در خانه صحبت کنم چه بگویم؟",
      ];
    }
    if (/(اداره|ثبت‌نام|مدارک|پاسپورت|ویزا|اقامت|bürgeramt|ausländerbehörde|behörde)/i.test(combined)) {
      return [
        "اگر مدرکی ناقص بود یا باید دوباره وقت بگیرم چه بگویم؟",
        "سوال‌های رایج کارمند اداره و پاسخ‌های دقیق و محترمانه را بگو.",
        "اگر متوجه صحبت کارمند نشدم و خواستم آهسته‌تر تکرار کند چه بگویم؟",
        "برای پیگیری نتیجه درخواست و زمان آماده شدن مدارک چه بپرسم؟",
      ];
    }
    if (/(مصاحبه|کار|شغل|همکار|مدیر|شرکت|رزومه|bewerbung|arbeit|chef)/i.test(combined)) {
      return [
        "بیشتر روی توضیح سابقه کاری و نقاط قوتم تمرکز کن.",
        "درباره ساعات کاری، حقوق و شرایط قرارداد چطور محترمانه بپرسم؟",
        "سوال‌های رایج مصاحبه‌کننده و پاسخ‌های حرفه‌ای را بگو.",
        "جایگزین‌های رسمی‌تر و حرفه‌ای‌تر بده.",
      ];
    }

    const roles = Array.from(
      new Set(
        getAllSituationExpressions(situation)
          .map((e) => e.role?.trim())
          .filter((r): r is string => Boolean(r))
      )
    );
    if (roles.length >= 2) {
      return [
        `بیشتر روی عبارات و واکنش‌های «${roles[0]}» تمرکز کن.`,
        `بیشتر روی عبارات و سوال‌های «${roles[1]}» تمرکز کن.`,
        "اگر در این موقعیت مشکلی یا سوءتفاهمی پیش بیاید چه بگویم؟",
        "جایگزین‌های محترمانه‌تر و طبیعی‌تر بده.",
      ];
    }

    return GENERIC_FOLLOWUPS_FA;
  }

  return language === "de" ? GENERIC_FOLLOWUPS_DE : GENERIC_FOLLOWUPS_EN;
}

function getRoleBadgeColor(role: string): string {
  const hash = Array.from(role).reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const palette = [
    "bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 border-indigo-500/25",
    "bg-teal-500/12 text-teal-700 dark:text-teal-300 border-teal-500/25",
    "bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/25",
    "bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/25",
  ];
  return palette[hash % palette.length];
}

export const SituationsPage: React.FC = () => {
  const navigate = useNavigate();
  const { situationId } = useParams<{ situationId?: string }>();
  const { t, language, isRTL, formatNumber } = useLanguage();
  const { isDark, toggleTheme } = useTheme();

  // Saved situations list + active situation
  const [savedList, setSavedList] = useState<SavedSituation[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [activeSituation, setActiveSituation] = useState<SavedSituation | null>(null);
  const [showCreator, setShowCreator] = useState(true);

  // Initial creation form state
  const [description, setDescription] = useState("");
  const [mode, setMode] = useState<SituationGenerationMode>("expressions");
  const [initialCount, setInitialCount] = useState<5 | 10 | 20>(10);
  const [generatingInitial, setGeneratingInitial] = useState(false);

  // Follow-up state
  const [followUpInstruction, setFollowUpInstruction] = useState("");
  const [followUpCount, setFollowUpCount] = useState<5 | 10 | 20>(10);
  const [followUpMode, setFollowUpMode] = useState<SituationGenerationMode>("expressions");
  const [generatingFollowUp, setGeneratingFollowUp] = useState<"more" | "custom" | null>(null);

  // Error / UI feedback state
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [descExpanded, setDescExpanded] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Preview modal state
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previews, setPreviews] = useState<SituationFlashcardPreview[]>([]);
  const [savingCards, setSavingCards] = useState(false);
  const [savedCardCount, setSavedCardCount] = useState<number | null>(null);

  const latestBatchRef = useRef<HTMLDivElement | null>(null);

  // Load saved situations (and reopen by URL param if present)
  useEffect(() => {
    let mounted = true;
    const load = async () => {
      setLoadingList(true);
      try {
        const list = await SituationService.listSaved();
        if (!mounted) return;
        setSavedList(list);

        if (situationId) {
          const found = list.find((s) => s.id === situationId);
          if (found) {
            setActiveSituation(found);
            setFollowUpMode(found.mode);
            setShowCreator(false);
          }
        }
      } catch (err) {
        console.error("[SituationsPage] Failed to load saved situations:", err);
      } finally {
        if (mounted) setLoadingList(false);
      }
    };
    load();

    const onSync = () => {
      load();
    };
    window.addEventListener("leitner-data-sync", onSync);
    return () => {
      mounted = false;
      window.removeEventListener("leitner-data-sync", onSync);
    };
  }, [situationId]);

  const refreshSavedList = async () => {
    const list = await SituationService.listSaved();
    setSavedList(list);
  };

  const persistAndUpdateActive = async (updated: SavedSituation) => {
    setActiveSituation(updated);
    const prunedList = await SituationService.save(updated);
    setSavedList(prunedList);
  };

  const handleOpenSavedSituation = (sit: SavedSituation) => {
    setActiveSituation(sit);
    setFollowUpMode(sit.mode);
    setShowCreator(false);
    setErrorMessage(null);
    setDescExpanded(false);
    navigate(`/situations/${sit.id}`, { replace: true });
  };

  const handleStartNewSituation = () => {
    setActiveSituation(null);
    setShowCreator(true);
    setErrorMessage(null);
    setFollowUpInstruction("");
    navigate("/situations", { replace: true });
  };

  const handleDeleteSituation = async (id: string) => {
    await SituationService.remove(id);
    setConfirmDeleteId(null);
    if (activeSituation?.id === id) {
      setActiveSituation(null);
      setShowCreator(true);
      navigate("/situations", { replace: true });
    }
    await refreshSavedList();
  };

  // Initial generation
  const handleGenerateInitial = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = description.trim();
    if (!trimmed || generatingInitial) return;

    setGeneratingInitial(true);
    setErrorMessage(null);

    try {
      const apiResult = await SituationService.generateExpressions({
        description: trimmed,
        mode,
        count: initialCount,
      });

      const created = createSituationFromInitialGeneration(trimmed, apiResult, {
        mode,
        requestedCount: initialCount,
      });

      await persistAndUpdateActive(created);
      setFollowUpMode(mode);
      setShowCreator(false);
      setDescription("");
      navigate(`/situations/${created.id}`, { replace: true });
    } catch (err: any) {
      setErrorMessage(err?.message || t.common.error);
    } finally {
      setGeneratingInitial(false);
    }
  };

  // Follow-up: "10 More"
  const handleGenerateMoreTen = async () => {
    if (!activeSituation || generatingFollowUp) return;
    setGeneratingFollowUp("more");
    setErrorMessage(null);

    try {
      const existingGerman = getAllSituationExpressions(activeSituation).map(
        (e) => e.german
      );
      const apiResult = await SituationService.generateExpressions({
        description: activeSituation.description,
        mode: followUpMode,
        count: 10,
        currentFocus: activeSituation.currentFocus || null,
        followUpHistory: activeSituation.followUpHistory,
        existingGermanExpressions: existingGerman,
        isMoreRequest: true,
      });

      const updated = appendBatchToSituation(activeSituation, apiResult, {
        mode: followUpMode,
        requestedCount: 10,
        instruction: null,
      });

      await persistAndUpdateActive(updated);
      setTimeout(() => {
        latestBatchRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 120);
    } catch (err: any) {
      setErrorMessage(err?.message || t.common.error);
    } finally {
      setGeneratingFollowUp(null);
    }
  };

  // Follow-up: Custom Instruction
  const handleGenerateCustomFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSituation || generatingFollowUp) return;
    const trimmed = followUpInstruction.trim();
    if (!trimmed) return;

    setGeneratingFollowUp("custom");
    setErrorMessage(null);

    try {
      const existingGerman = getAllSituationExpressions(activeSituation).map(
        (item) => item.german
      );
      const apiResult = await SituationService.generateExpressions({
        description: activeSituation.description,
        mode: followUpMode,
        count: followUpCount,
        instruction: trimmed,
        currentFocus: activeSituation.currentFocus || null,
        followUpHistory: activeSituation.followUpHistory,
        existingGermanExpressions: existingGerman,
        isMoreRequest: false,
      });

      const updated = appendBatchToSituation(activeSituation, apiResult, {
        mode: followUpMode,
        requestedCount: followUpCount,
        instruction: trimmed,
      });

      await persistAndUpdateActive(updated);
      setFollowUpInstruction("");
      setTimeout(() => {
        latestBatchRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 120);
    } catch (err: any) {
      setErrorMessage(err?.message || t.common.error);
    } finally {
      setGeneratingFollowUp(null);
    }
  };

  // Toggle single expression selection
  const handleToggleExpression = async (expressionId: string) => {
    if (!activeSituation) return;
    const updated = toggleExpressionSelection(activeSituation, expressionId);
    if (updated === activeSituation) return;
    await persistAndUpdateActive(updated);
  };

  // Toggle all unconverted expressions in a single batch
  const handleToggleBatchSelection = async (batchExpressions: SituationExpression[]) => {
    if (!activeSituation) return;
    const selectableIds = batchExpressions
      .filter((e) => !e.convertedCardId)
      .map((e) => e.id);
    if (selectableIds.length === 0) return;

    const selectedSet = new Set(activeSituation.selectedExpressionIds);
    const allSelected = selectableIds.every((id) => selectedSet.has(id));

    if (allSelected) {
      for (const id of selectableIds) selectedSet.delete(id);
    } else {
      for (const id of selectableIds) selectedSet.add(id);
    }

    const updated: SavedSituation = {
      ...activeSituation,
      selectedExpressionIds: Array.from(selectedSet),
      updatedAt: new Date().toISOString(),
    };
    await persistAndUpdateActive(updated);
  };

  const handleClearSelection = async () => {
    if (!activeSituation || activeSituation.selectedExpressionIds.length === 0) return;
    const updated: SavedSituation = {
      ...activeSituation,
      selectedExpressionIds: [],
      updatedAt: new Date().toISOString(),
    };
    await persistAndUpdateActive(updated);
  };

  // Selected unconverted expressions across ALL batches
  const selectedUnconvertedExpressions = useMemo(() => {
    if (!activeSituation) return [];
    const selectedSet = new Set(activeSituation.selectedExpressionIds);
    return getAllSituationExpressions(activeSituation).filter(
      (exp) => selectedSet.has(exp.id) && !exp.convertedCardId
    );
  }, [activeSituation]);

  // Open flashcard preview modal & generate ONLY for selected unconverted expressions
  const handleOpenCreateFlashcards = async () => {
    if (!activeSituation || selectedUnconvertedExpressions.length === 0) return;
    setPreviewOpen(true);
    setPreviewLoading(true);
    setPreviewError(null);
    setPreviews([]);
    setSavedCardCount(null);

    try {
      const generatedPreviews = await SituationService.prepareFlashcardPreviews(
        activeSituation,
        selectedUnconvertedExpressions
      );
      setPreviews(generatedPreviews);
    } catch (err: any) {
      setPreviewError(err?.message || t.common.error);
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleConfirmSaveFlashcards = async (
    approvedPreviews: SituationFlashcardPreview[]
  ) => {
    if (!activeSituation || approvedPreviews.length === 0) return;
    setSavingCards(true);
    try {
      const { createdCards, updatedSituation } = await SituationService.commitFlashcards(
        activeSituation,
        approvedPreviews
      );
      setActiveSituation(updatedSituation);
      setSavedList((prev) =>
        prev.map((s) => (s.id === updatedSituation.id ? updatedSituation : s))
      );
      setSavedCardCount(createdCards.length);
    } catch (err: any) {
      setPreviewError(err?.message || t.common.error);
    } finally {
      setSavingCards(false);
    }
  };

  const quickFollowUps = useMemo(
    () => getContextualFollowUps(activeSituation, language),
    [activeSituation, language]
  );

  const dynamicFollowUpPlaceholder = useMemo(() => {
    const first = quickFollowUps[0];
    if (!first) return t.situations.customInstructionPlaceholder;
    if (language === "fa") return `مثلاً: ${first}`;
    if (language === "de") return `z. B. ${first}`;
    return `e.g., ${first}`;
  }, [quickFollowUps, language, t.situations.customInstructionPlaceholder]);

  const activeStats = activeSituation ? getSituationStats(activeSituation) : null;

  return (
    <div
      className={`min-h-screen bg-background text-on-surface antialiased flex flex-col ${
        selectedUnconvertedExpressions.length > 0 && !showCreator ? "pb-36" : "pb-24"
      } ${isRTL ? "font-body-fa" : "font-sans"}`}
    >
      {/* Subtle Top Ambient Glow */}
      <div className="fixed inset-0 pointer-events-none -z-10 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-surface-container/50 via-background to-background opacity-60" />

      {/* Sticky Compact Header */}
      <header className="sticky top-0 z-40 bg-surface/90 backdrop-blur-md border-b border-outline-variant/20">
        <div className="flex items-center justify-between gap-2 w-full px-4 h-12 max-w-[390px] mx-auto">
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={() => {
                if (!showCreator && activeSituation) {
                  setShowCreator(true);
                  navigate("/situations", { replace: true });
                } else {
                  navigate("/add");
                }
              }}
              aria-label={t.common.back}
              className="w-8 h-8 rounded-full flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container active:scale-95 transition cursor-pointer shrink-0"
            >
              <span
                className={`material-symbols-outlined text-[19px] ${
                  isRTL ? "rotate-180" : ""
                }`}
              >
                arrow_back
              </span>
            </button>
            <h1 className="text-[15.5px] font-bold text-on-surface truncate">
              {!showCreator && activeSituation
                ? activeSituation.title
                : t.situations.pageTitle}
            </h1>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {!showCreator && activeSituation && (
              <button
                type="button"
                onClick={handleStartNewSituation}
                className="h-7 px-2.5 rounded-lg bg-surface-container-low border border-outline-variant/30 text-[11px] font-bold text-primary hover:bg-surface-container transition cursor-pointer flex items-center gap-1"
              >
                <span className="material-symbols-outlined text-[14px]">add</span>
                <span>{t.situations.newSituation}</span>
              </button>
            )}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={t.common.toggleTheme}
              className="w-8 h-8 rounded-full flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container active:scale-95 transition cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]">
                {isDark ? "light_mode" : "dark_mode"}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="w-full max-w-[390px] mx-auto px-4 pt-3 flex flex-col gap-3">
        {/* Global Error Banner */}
        {errorMessage && (
          <div className="p-3 rounded-2xl bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-900/40 text-red-700 dark:text-red-300 text-[12px] flex items-start justify-between gap-2">
            <div className="flex items-start gap-2 min-w-0">
              <span className="material-symbols-outlined text-[17px] shrink-0 mt-0.5">
                error
              </span>
              <p className="leading-relaxed">{errorMessage}</p>
            </div>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              className="text-red-500 hover:text-red-700 shrink-0 cursor-pointer"
              aria-label={t.common.close}
            >
              <span className="material-symbols-outlined text-[16px]">close</span>
            </button>
          </div>
        )}

        {showCreator || !activeSituation ? (
          /* ================= CREATOR + SAVED SITUATIONS LANDING ================= */
          <>
            {/* New Situation Form Card */}
            <form
              onSubmit={handleGenerateInitial}
              className="bg-surface-container-lowest rounded-2xl border border-indigo-100/60 dark:border-outline-variant/30 p-3.5 shadow-[0_6px_20px_-4px_rgba(67,56,202,0.06),0_1px_4px_rgba(0,0,0,0.02)] space-y-3"
            >
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[18px]">forum</span>
                </div>
                <div className={`min-w-0 ${isRTL ? "text-right" : "text-left"}`}>
                  <h2 className="text-[14px] font-bold text-on-surface leading-snug">
                    {t.situations.describeLabel}
                  </h2>
                  <p className="text-[10.5px] text-secondary leading-snug">
                    {t.situations.pageSubtitle}
                  </p>
                </div>
              </div>

              <textarea
                rows={4}
                dir="auto"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t.situations.describePlaceholder}
                disabled={generatingInitial}
                className="w-full rounded-xl bg-surface-container-low/80 border border-outline-variant/40 focus:border-primary focus:ring-2 focus:ring-primary/20 outline-none px-3 py-2.5 text-[13px] text-on-surface placeholder:text-secondary/70 leading-relaxed resize-none transition"
              />

              {/* Quick Scenario Examples */}
              <div className="space-y-1.5">
                <span className="text-[10.5px] font-semibold text-secondary block">
                  {t.situations.quickScenariosLabel}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {(language === "de"
                    ? QUICK_SCENARIOS_DE
                    : language === "en"
                    ? QUICK_SCENARIOS_EN
                    : QUICK_SCENARIOS_FA
                  ).map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      disabled={generatingInitial}
                      onClick={() => setDescription(preset.text)}
                      className="px-2.5 py-1 rounded-lg bg-surface-container-low hover:bg-surface-container border border-outline-variant/30 text-[11px] font-medium text-on-surface-variant hover:text-primary transition cursor-pointer"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Generation Mode Selector */}
              <div className="space-y-1.5">
                <span className="text-[11px] font-bold text-secondary block">
                  {t.situations.modeLabel}
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={generatingInitial}
                    onClick={() => setMode("expressions")}
                    className={`p-2.5 rounded-xl border text-start transition cursor-pointer ${
                      mode === "expressions"
                        ? "bg-primary/10 border-primary text-on-surface shadow-2xs"
                        : "bg-surface-container-low/60 border-outline-variant/30 text-secondary hover:border-outline-variant"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 mb-0.5">
                      <span
                        className={`material-symbols-outlined text-[16px] ${
                          mode === "expressions" ? "text-primary" : "text-secondary"
                        }`}
                      >
                        format_list_bulleted
                      </span>
                      <span className="text-[12px] font-bold text-on-surface">
                        {t.situations.modeExpressions}
                      </span>
                    </div>
                    <p className="text-[10px] text-secondary leading-snug">
                      {t.situations.modeExpressionsDesc}
                    </p>
                  </button>

                  <button
                    type="button"
                    disabled={generatingInitial}
                    onClick={() => setMode("dialogue")}
                    className={`p-2.5 rounded-xl border text-start transition cursor-pointer ${
                      mode === "dialogue"
                        ? "bg-primary/10 border-primary text-on-surface shadow-2xs"
                        : "bg-surface-container-low/60 border-outline-variant/30 text-secondary hover:border-outline-variant"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 mb-0.5">
                      <span
                        className={`material-symbols-outlined text-[16px] ${
                          mode === "dialogue" ? "text-primary" : "text-secondary"
                        }`}
                      >
                        question_answer
                      </span>
                      <span className="text-[12px] font-bold text-on-surface">
                        {t.situations.modeDialogue}
                      </span>
                    </div>
                    <p className="text-[10px] text-secondary leading-snug">
                      {t.situations.modeDialogueDesc}
                    </p>
                  </button>
                </div>
              </div>

              {/* Count Selector (5 / 10 / 20, default 10) */}
              <div className="flex items-center justify-between gap-2 pt-0.5">
                <span className="text-[11px] font-bold text-secondary">
                  {t.situations.countLabel}
                </span>
                <div className="inline-flex rounded-xl bg-surface-container-low p-0.5 border border-outline-variant/30">
                  {([5, 10, 20] as const).map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      disabled={generatingInitial}
                      onClick={() => setInitialCount(cnt)}
                      className={`px-3 h-7 rounded-lg text-[11.5px] font-bold transition cursor-pointer ${
                        initialCount === cnt
                          ? "bg-primary-container text-on-primary shadow-2xs"
                          : "text-secondary hover:text-on-surface"
                      }`}
                    >
                      {formatNumber(cnt)}
                    </button>
                  ))}
                </div>
              </div>

              {/* Generate Primary CTA */}
              <button
                type="submit"
                disabled={generatingInitial || !description.trim()}
                className="w-full h-10.5 rounded-xl bg-primary-container text-on-primary font-bold text-[13px] shadow-[0_4px_14px_-2px_rgba(67,56,202,0.32)] hover:opacity-95 active:scale-[0.99] disabled:opacity-50 transition flex items-center justify-center gap-2 cursor-pointer"
              >
                {generatingInitial ? (
                  <>
                    <div className="w-4 h-4 rounded-full border-2 border-on-primary border-t-transparent animate-spin" />
                    <span>{t.situations.generating}</span>
                  </>
                ) : (
                  <>
                    <span className="material-symbols-outlined text-[18px] text-amber-300">
                      auto_awesome
                    </span>
                    <span>
                      {t.situations.generateButton.replace(
                        "{count}",
                        formatNumber(initialCount)
                      )}
                    </span>
                  </>
                )}
              </button>
            </form>

            {/* Saved Situations Section */}
            <section className="space-y-2 pt-1">
              <div className="flex items-center justify-between px-0.5">
                <h2 className="text-[13px] font-bold text-on-surface flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-[17px] text-teal-600 dark:text-teal-400">
                    bookmarks
                  </span>
                  <span>{t.situations.savedSituations}</span>
                </h2>
                {savedList.length > 0 && (
                  <span className="text-[10.5px] font-semibold text-secondary tabular-nums">
                    {t.situations.savedCountChip.replace(
                      "{count}",
                      `${formatNumber(savedList.length)}/${formatNumber(MAX_SAVED_SITUATIONS)}`
                    )}
                  </span>
                )}
              </div>

              {loadingList ? (
                <div className="py-6 flex items-center justify-center">
                  <div className="w-5 h-5 rounded-full border-2 border-primary border-t-transparent animate-spin" />
                </div>
              ) : savedList.length === 0 ? (
                <div className="rounded-2xl bg-surface-container-lowest/70 border border-dashed border-outline-variant/40 p-4 text-center text-[11.5px] text-secondary">
                  {t.situations.noSavedSituations}
                </div>
              ) : (
                <div className="space-y-2">
                  {savedList.map((sit) => {
                    const stats = getSituationStats(sit);
                    const isDeleting = confirmDeleteId === sit.id;

                    return (
                      <div
                        key={sit.id}
                        className="rounded-2xl bg-surface-container-lowest border border-outline-variant/30 p-3 shadow-2xs transition hover:border-primary/40"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => handleOpenSavedSituation(sit)}
                            className={`flex-1 min-w-0 cursor-pointer ${
                              isRTL ? "text-right" : "text-left"
                            }`}
                          >
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <h3 className="text-[13.5px] font-bold text-on-surface leading-snug">
                                {sit.title}
                              </h3>
                              {sit.currentFocus && (
                                <span className="text-[9.5px] font-semibold px-1.5 py-0.5 rounded-md bg-teal-500/10 text-teal-700 dark:text-teal-300 border border-teal-500/20">
                                  {sit.currentFocus}
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-secondary mt-1 line-clamp-2 leading-relaxed">
                              {sit.description}
                            </p>
                            <div className="flex items-center gap-2 mt-2 flex-wrap">
                              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-surface-container-low text-on-surface-variant border border-outline-variant/25">
                                {t.situations.expressionsCountChip.replace(
                                  "{count}",
                                  formatNumber(stats.totalExpressions)
                                )}
                              </span>
                              {stats.convertedCount > 0 && (
                                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-teal-500/12 text-teal-700 dark:text-teal-300 border border-teal-500/25">
                                  {t.situations.convertedCountChip.replace(
                                    "{count}",
                                    formatNumber(stats.convertedCount)
                                  )}
                                </span>
                              )}
                              {stats.selectedCount > 0 && (
                                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-primary/10 text-primary border border-primary/20">
                                  {t.situations.selectedCount.replace(
                                    "{count}",
                                    formatNumber(stats.selectedCount)
                                  )}
                                </span>
                              )}
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDeleteId(isDeleting ? null : sit.id)
                            }
                            aria-label={t.common.delete}
                            className="w-7 h-7 rounded-lg flex items-center justify-center text-secondary hover:text-rose-500 hover:bg-rose-500/10 transition cursor-pointer shrink-0"
                          >
                            <span className="material-symbols-outlined text-[17px]">
                              delete_outline
                            </span>
                          </button>
                        </div>

                        {isDeleting && (
                          <div className="mt-2.5 pt-2.5 border-t border-outline-variant/25 flex items-center justify-between gap-2">
                            <p className="text-[10.5px] text-secondary leading-snug flex-1">
                              {t.situations.deleteConfirmDesc}
                            </p>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2.5 h-7 rounded-lg border border-outline-variant/40 text-[11px] font-semibold text-secondary cursor-pointer"
                              >
                                {t.common.cancel}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteSituation(sit.id)}
                                className="px-2.5 h-7 rounded-lg bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
                              >
                                {t.common.delete}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        ) : (
          /* ================= ACTIVE SITUATION WORKSPACE ================= */
          <>
            {/* Active Situation Context Card */}
            <section className="rounded-2xl bg-surface-container-lowest border border-indigo-100/60 dark:border-outline-variant/30 p-3 shadow-2xs space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-teal-700 dark:text-teal-300 bg-teal-500/12 px-2 py-0.5 rounded-md border border-teal-500/25">
                    <span className="material-symbols-outlined text-[12px]">
                      cloud_done
                    </span>
                    <span>{t.situations.savedIndicator}</span>
                  </span>
                  {activeStats && (
                    <span className="text-[10px] font-semibold text-secondary bg-surface-container-low px-2 py-0.5 rounded-md border border-outline-variant/25">
                      {t.situations.expressionsCountChip.replace(
                        "{count}",
                        formatNumber(activeStats.totalExpressions)
                      )}
                      {activeStats.convertedCount > 0
                        ? ` • ${t.situations.convertedCountChip.replace(
                            "{count}",
                            formatNumber(activeStats.convertedCount)
                          )}`
                        : ""}
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setShowCreator(true);
                    navigate("/situations", { replace: true });
                  }}
                  className="text-[10.5px] font-bold text-primary hover:underline cursor-pointer shrink-0"
                >
                  {t.situations.backToList}
                </button>
              </div>

              {/* Original Description (collapsible) */}
              <button
                type="button"
                onClick={() => setDescExpanded((v) => !v)}
                className={`w-full cursor-pointer ${isRTL ? "text-right" : "text-left"}`}
              >
                <p
                  className={`text-[11.5px] text-secondary leading-relaxed ${
                    descExpanded ? "" : "line-clamp-2"
                  }`}
                >
                  {activeSituation.description}
                </p>
              </button>

              {/* Active Focus / Role indicator */}
              {activeSituation.currentFocus && (
                <div className="flex items-center gap-1.5 pt-1 border-t border-outline-variant/20 text-[11px]">
                  <span className="text-secondary font-semibold shrink-0">
                    {t.situations.currentFocusLabel}
                  </span>
                  <span className="font-bold text-teal-700 dark:text-teal-300 truncate">
                    {activeSituation.currentFocus}
                  </span>
                </div>
              )}
            </section>

            {/* Generated Batches Stream (Appended Chronologically) */}
            <div className="space-y-3">
              {activeSituation.batches.map((batch, batchIndex) => {
                const isLatestBatch = batchIndex === activeSituation.batches.length - 1;
                const selectableInBatch = batch.expressions.filter(
                  (e) => !e.convertedCardId
                );
                const selectedSet = new Set(activeSituation.selectedExpressionIds);
                const allBatchSelected =
                  selectableInBatch.length > 0 &&
                  selectableInBatch.every((e) => selectedSet.has(e.id));

                return (
                  <section
                    key={batch.id}
                    ref={isLatestBatch ? latestBatchRef : undefined}
                    className="space-y-2"
                  >
                    {/* Batch Header */}
                    <div className="flex items-center justify-between gap-2 px-0.5">
                      <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                        <span className="text-[11px] font-bold text-on-surface">
                          {t.situations.batchNumber.replace(
                            "{num}",
                            formatNumber(batchIndex + 1)
                          )}
                        </span>
                        <span className="text-[9.5px] font-semibold px-1.5 py-0.5 rounded-md bg-surface-container text-secondary border border-outline-variant/25">
                          {batch.mode === "dialogue"
                            ? t.situations.modeDialogue
                            : t.situations.modeExpressions}
                        </span>
                        {batch.instruction ? (
                          <span className="text-[10px] text-primary font-medium truncate max-w-[175px]">
                            «{batch.instruction}»
                          </span>
                        ) : batchIndex > 0 ? (
                          <span className="text-[10px] text-secondary">
                            {t.situations.moreBatchLabel}
                          </span>
                        ) : (
                          <span className="text-[10px] text-secondary">
                            {t.situations.initialBatchLabel}
                          </span>
                        )}
                      </div>

                      {selectableInBatch.length > 0 && (
                        <button
                          type="button"
                          onClick={() => handleToggleBatchSelection(batch.expressions)}
                          className="text-[10.5px] font-bold text-primary hover:underline shrink-0 cursor-pointer"
                        >
                          {allBatchSelected
                            ? t.situations.deselectBatchAll
                            : t.situations.selectBatchAll}
                        </button>
                      )}
                    </div>

                    {/* Expressions / Dialogue Lines */}
                    <div className="space-y-2">
                      {batch.expressions.map((exp, idx) => {
                        const isConverted = Boolean(exp.convertedCardId);
                        const isSelected = !isConverted && selectedSet.has(exp.id);
                        const isDialogue = batch.mode === "dialogue";

                        return (
                          <div
                            key={exp.id}
                            onClick={() => {
                              if (!isConverted) {
                                handleToggleExpression(exp.id);
                              }
                            }}
                            role={isConverted ? undefined : "button"}
                            tabIndex={isConverted ? undefined : 0}
                            onKeyDown={(e) => {
                              if (!isConverted && (e.key === "Enter" || e.key === " ")) {
                                e.preventDefault();
                                handleToggleExpression(exp.id);
                              }
                            }}
                            className={`rounded-2xl border p-3 transition-all ${
                              isConverted
                                ? "bg-teal-500/[0.06] border-teal-500/30"
                                : isSelected
                                ? "bg-primary/[0.06] dark:bg-primary/[0.12] border-primary/55 shadow-2xs cursor-pointer"
                                : "bg-surface-container-lowest border-outline-variant/30 hover:border-primary/40 cursor-pointer"
                            }`}
                          >
                            <div className="flex items-start gap-2.5">
                              {/* Selection Checkbox or Converted Check */}
                              <div className="pt-0.5 shrink-0">
                                {isConverted ? (
                                  <div
                                    title={t.situations.convertedBadge}
                                    className="w-5 h-5 rounded-md bg-teal-600 text-white flex items-center justify-center"
                                  >
                                    <span className="material-symbols-outlined text-[14px]">
                                      check
                                    </span>
                                  </div>
                                ) : (
                                  <div
                                    className={`w-5 h-5 rounded-md border flex items-center justify-center transition ${
                                      isSelected
                                        ? "bg-primary-container border-primary-container text-on-primary"
                                        : "border-outline-variant bg-surface"
                                    }`}
                                  >
                                    {isSelected && (
                                      <span className="material-symbols-outlined text-[14px]">
                                        check
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>

                              {/* Content */}
                              <div className="flex-1 min-w-0 space-y-1.5">
                                {/* Top Meta Row: Role + Dialogue Line Number + Converted Link */}
                                {(exp.role || isDialogue || isConverted) && (
                                  <div className="flex items-center justify-between gap-1.5 flex-wrap">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      {isDialogue && (
                                        <span className="text-[9.5px] font-mono text-secondary">
                                          #{formatNumber(idx + 1)}
                                        </span>
                                      )}
                                      {exp.role && (
                                        <span
                                          className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${getRoleBadgeColor(
                                            exp.role
                                          )}`}
                                        >
                                          {exp.role}
                                        </span>
                                      )}
                                    </div>
                                    {isConverted && exp.convertedCardId && (
                                      <Link
                                        to={`/cards/${exp.convertedCardId}`}
                                        onClick={(e) => e.stopPropagation()}
                                        className="inline-flex items-center gap-1 text-[10px] font-bold text-teal-700 dark:text-teal-300 hover:underline"
                                      >
                                        <span>{t.situations.convertedBadge}</span>
                                        <span className="material-symbols-outlined text-[12px]">
                                          open_in_new
                                        </span>
                                      </Link>
                                    )}
                                  </div>
                                )}

                                {/* German Expression (LTR) + Audio Button */}
                                <div
                                  className="flex items-start justify-between gap-2"
                                  dir="ltr"
                                >
                                  <p className="font-body-md text-[14.5px] font-semibold text-on-surface leading-snug break-words flex-1">
                                    {exp.german}
                                  </p>
                                  <div
                                    onClick={(e) => e.stopPropagation()}
                                    className="shrink-0"
                                  >
                                    <AudioButton
                                      text={exp.german}
                                      size="sm"
                                      title={t.common.pronunciation}
                                    />
                                  </div>
                                </div>

                                {/* Persian Meaning (RTL) */}
                                <p
                                  className="text-[12.5px] font-medium text-on-surface/85 font-body-fa leading-relaxed"
                                  dir="rtl"
                                >
                                  {exp.persian}
                                </p>

                                {/* Short Practical Usage Note */}
                                {exp.contextNote && (
                                  <p
                                    className="text-[11px] text-secondary font-body-fa leading-snug"
                                    dir="rtl"
                                  >
                                    {exp.contextNote}
                                  </p>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </div>

            {/* ================= INTERACTIVE FOLLOW-UP GENERATION ================= */}
            <section className="rounded-2xl bg-surface-container-lowest border border-indigo-100/60 dark:border-outline-variant/30 p-3.5 shadow-2xs space-y-3 mt-1">
              {/* A. "10 More" Quick Button */}
              <button
                type="button"
                disabled={Boolean(generatingFollowUp)}
                onClick={handleGenerateMoreTen}
                className="w-full h-10 rounded-xl bg-surface-container-low hover:bg-surface-container border border-primary/35 text-primary font-bold text-[12.5px] transition active:scale-[0.99] disabled:opacity-50 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {generatingFollowUp === "more" ? (
                  <>
                    <div className="w-4 h-4 rounded-full border-2 border-primary border-t-transparent animate-spin" />
                    <span>{t.situations.generatingMore}</span>
                  </>
                ) : (
                  <>
                    <span className="material-symbols-outlined text-[17px]">
                      add_circle
                    </span>
                    <span>{t.situations.moreTenButton}</span>
                  </>
                )}
              </button>

              <div className="border-t border-outline-variant/20 pt-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-bold text-on-surface flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-[16px] text-primary">
                      tune
                    </span>
                    <span>{t.situations.customInstructionTitle}</span>
                  </span>
                </div>

                {/* B. Custom Follow-Up Form */}
                <form onSubmit={handleGenerateCustomFollowUp} className="space-y-2.5">
                  <textarea
                    rows={2}
                    dir="auto"
                    value={followUpInstruction}
                    onChange={(e) => setFollowUpInstruction(e.target.value)}
                    placeholder={dynamicFollowUpPlaceholder}
                    disabled={Boolean(generatingFollowUp)}
                    className="w-full rounded-xl bg-surface-container-low/80 border border-outline-variant/40 focus:border-primary focus:ring-2 focus:ring-primary/20 outline-none px-3 py-2 text-[12.5px] text-on-surface placeholder:text-secondary/70 leading-relaxed resize-none transition"
                  />

                  {/* Quick Follow-Up Suggestion Chips */}
                  <div className="flex flex-wrap gap-1.5">
                    {quickFollowUps.map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        disabled={Boolean(generatingFollowUp)}
                        onClick={() => setFollowUpInstruction(chip)}
                        className="px-2 py-1 rounded-lg bg-surface-container-low hover:bg-surface-container border border-outline-variant/30 text-[10.5px] text-on-surface-variant hover:text-primary transition cursor-pointer text-start"
                      >
                        {chip}
                      </button>
                    ))}
                  </div>

                  {/* Mode + Count Row */}
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="inline-flex rounded-xl bg-surface-container-low p-0.5 border border-outline-variant/30">
                      <button
                        type="button"
                        disabled={Boolean(generatingFollowUp)}
                        onClick={() => setFollowUpMode("expressions")}
                        className={`px-2.5 h-7 rounded-lg text-[10.5px] font-bold transition cursor-pointer ${
                          followUpMode === "expressions"
                            ? "bg-surface-container-lowest text-primary shadow-2xs"
                            : "text-secondary"
                        }`}
                      >
                        {t.situations.modeExpressions}
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(generatingFollowUp)}
                        onClick={() => setFollowUpMode("dialogue")}
                        className={`px-2.5 h-7 rounded-lg text-[10.5px] font-bold transition cursor-pointer ${
                          followUpMode === "dialogue"
                            ? "bg-surface-container-lowest text-primary shadow-2xs"
                            : "text-secondary"
                        }`}
                      >
                        {t.situations.modeDialogue}
                      </button>
                    </div>

                    <div className="inline-flex rounded-xl bg-surface-container-low p-0.5 border border-outline-variant/30">
                      {([5, 10, 20] as const).map((cnt) => (
                        <button
                          key={cnt}
                          type="button"
                          disabled={Boolean(generatingFollowUp)}
                          onClick={() => setFollowUpCount(cnt)}
                          className={`px-2.5 h-7 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                            followUpCount === cnt
                              ? "bg-primary-container text-on-primary shadow-2xs"
                              : "text-secondary hover:text-on-surface"
                          }`}
                        >
                          {formatNumber(cnt)}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={Boolean(generatingFollowUp) || !followUpInstruction.trim()}
                    className="w-full h-9.5 rounded-xl bg-primary-container text-on-primary font-bold text-[12.5px] shadow-xs hover:opacity-95 active:scale-[0.99] disabled:opacity-50 transition flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {generatingFollowUp === "custom" ? (
                      <>
                        <div className="w-4 h-4 rounded-full border-2 border-on-primary border-t-transparent animate-spin" />
                        <span>{t.situations.generatingMore}</span>
                      </>
                    ) : (
                      <>
                        <span className="material-symbols-outlined text-[16px] text-amber-300">
                          auto_awesome
                        </span>
                        <span>
                          {t.situations.customInstructionSubmit.replace(
                            "{count}",
                            formatNumber(followUpCount)
                          )}
                        </span>
                      </>
                    )}
                  </button>
                </form>
              </div>
            </section>
          </>
        )}
      </main>

      {/* Sticky Bottom Create Flashcards Bar (when >=1 unconverted expression selected across batches) */}
      {!showCreator && activeSituation && selectedUnconvertedExpressions.length > 0 && (
        <div
          className="fixed left-0 right-0 z-40 px-4 pointer-events-none"
          style={{ bottom: "calc(3.75rem + env(safe-area-inset-bottom, 0px))" }}
        >
          <div className="max-w-[390px] mx-auto pointer-events-auto rounded-2xl bg-surface-container-lowest/95 backdrop-blur-md border border-primary/40 shadow-[0_8px_28px_-4px_rgba(67,56,202,0.22)] p-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[12px] font-bold text-on-surface truncate">
                {t.situations.selectedCount.replace(
                  "{count}",
                  formatNumber(selectedUnconvertedExpressions.length)
                )}
              </span>
              <button
                type="button"
                onClick={handleClearSelection}
                className="text-[11px] font-semibold text-secondary hover:text-rose-500 transition cursor-pointer shrink-0"
              >
                {t.situations.clearSelection}
              </button>
            </div>
            <button
              type="button"
              onClick={handleOpenCreateFlashcards}
              className="h-9 px-3.5 rounded-xl bg-primary-container text-on-primary text-[12px] font-bold shadow-xs hover:opacity-95 active:scale-[0.98] transition flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <span className="material-symbols-outlined text-[16px]">style</span>
              <span>
                {t.situations.createFlashcards.replace(
                  "{count}",
                  formatNumber(selectedUnconvertedExpressions.length)
                )}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Practical Phrase Flashcards Preview Modal */}
      <PhraseFlashcardPreviewModal
        isOpen={previewOpen}
        loading={previewLoading}
        error={previewError}
        previews={previews}
        saving={savingCards}
        savedCount={savedCardCount}
        onClose={() => {
          if (!savingCards) {
            setPreviewOpen(false);
            setSavedCardCount(null);
          }
        }}
        onRetry={handleOpenCreateFlashcards}
        onConfirmSave={handleConfirmSaveFlashcards}
      />
    </div>
  );
};
