import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { flashcardRepo, leitnerRepo } from "../repositories";
import { LeitnerEngine } from "../services/LeitnerEngine";
import { StudySessionService } from "../services/StudySessionService";
import { DailyReviewTracker } from "../services/DailyReviewTracker";
import {
  SessionPreferencesService,
  type StudySetupPreferences,
} from "../services/SessionPreferencesService";
import { getLocalToday, isDue } from "../utils/dateUtils";
import { useLanguage } from "../context/LanguageContext";
import { useAuth } from "../context/AuthContext";
import {
  SessionSetupTabs,
  buildQuickReviewSetupTargetUrl,
  parseStudyBoxParam,
  validatePositiveWholeNumber,
  type SessionSetupTabMode,
} from "../components/common/SessionSetupTabs";
import { AudioSequenceBuilder } from "../components/audio/AudioSequenceBuilder";
import {
  deriveAudioBooleansFromSequence,
  resolveStudyRevealAudioSequence,
} from "../utils/audioSequence";
import type {
  AppSettings,
  AudioSequenceStep,
  FrontMode,
  LeitnerBoxNumber,
  LeitnerState,
} from "../types";

export const StudySetupPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { t, formatNumber, isRTL } = useLanguage();
  const { user, loading: authLoading } = useAuth();

  const [allStates, setAllStates] = useState<LeitnerState[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [loading, setLoading] = useState(true);

  const initialOverrideBoxes = parseStudyBoxParam(searchParams.get("box"));

  // 1. Boxes
  const [selectedBoxes, setSelectedBoxes] = useState<number[]>(
    initialOverrideBoxes ?? []
  );
  // 2. Number of cards ("due" | "custom")
  const [cardAmountMode, setCardAmountMode] = useState<"due" | "custom">("due");
  const [customAmount, setCustomAmount] = useState<number>(20);
  const [customAmountInput, setCustomAmountInput] = useState<string>("20");
  const [editingCustomAmount, setEditingCustomAmount] = useState<boolean>(false);

  // 3. Front Mode
  const [frontMode, setFrontMode] = useState<FrontMode>("cloze");
  // 4. Audio autoplay
  const [autoPlayAudio, setAutoPlayAudio] = useState<boolean>(true);
  const [autoPlayAudioOnCardAppearance, setAutoPlayAudioOnCardAppearance] =
    useState<boolean>(false);
  const [autoPlayExampleOnReveal, setAutoPlayExampleOnReveal] =
    useState<boolean>(false);
  const [
    autoPlayTransformedExampleOnReveal,
    setAutoPlayTransformedExampleOnReveal,
  ] = useState<boolean>(false);
  const [autoPlayGrammarFormOnReveal, setAutoPlayGrammarFormOnReveal] =
    useState<boolean>(false);
  const [autoPlayPersianMeaningOnReveal, setAutoPlayPersianMeaningOnReveal] =
    useState<boolean>(false);
  const [revealAudioSequence, setRevealAudioSequence] = useState<
    AudioSequenceStep[]
  >(() => resolveStudyRevealAudioSequence(null));
  // 5. Screen Wake Lock
  const [keepScreenAwake, setKeepScreenAwake] = useState<boolean>(true);

  // Tracks whether ?box=N temporarily overrode selectedBoxes without user editing boxes yet
  const boxOverrideActiveRef = useRef<boolean>(initialOverrideBoxes !== null);
  const savedSelectedBoxesRef = useRef<number[]>([]);
  const appSettingsRef = useRef<AppSettings | null>(null);
  const customAmountInputRef = useRef<string>("20");
  const latestPrefsRef = useRef<StudySetupPreferences>({
    selectedBoxes: [],
    cardAmountMode: "due",
    customAmount: 20,
    frontMode: "cloze",
    autoPlayAudio: true,
    autoPlayAudioOnCardAppearance: false,
    autoPlayExampleOnReveal: false,
    autoPlayTransformedExampleOnReveal: false,
    autoPlayGrammarFormOnReveal: false,
    autoPlayPersianMeaningOnReveal: false,
    revealAudioSequence: resolveStudyRevealAudioSequence(null),
    keepScreenAwake: true,
  });

  const routeBoxParam = searchParams.get("box");
  const lastRouteBoxParamRef = useRef<string | null>(routeBoxParam);

  useEffect(() => {
    if (lastRouteBoxParamRef.current !== routeBoxParam) {
      lastRouteBoxParamRef.current = routeBoxParam;
      boxOverrideActiveRef.current = parseStudyBoxParam(routeBoxParam) !== null;
    }
    if (!authLoading) {
      loadSetupData();
    }
  }, [authLoading, user?.uid, routeBoxParam]);

  useEffect(() => {
    const handleSync = (event: Event) => {
      const custom = event as CustomEvent<{ entity?: string }>;
      const entity = custom.detail?.entity;
      if (
        entity &&
        entity !== "settings" &&
        entity !== "all" &&
        entity !== "flashcards" &&
        entity !== "leitnerStates"
      ) {
        return;
      }
      if (
        !authLoading &&
        !SessionPreferencesService.hasPendingSync("study", user?.uid)
      ) {
        loadSetupData({ silent: true });
      }
    };
    window.addEventListener("leitner-data-sync", handleSync);
    return () => window.removeEventListener("leitner-data-sync", handleSync);
  }, [authLoading, user?.uid, routeBoxParam]);

  const applyPrefsToState = (
    prefs: StudySetupPreferences,
    overrideBoxes?: number[] | null,
    options?: { preserveInputs?: boolean }
  ) => {
    // Map legacy "20" or "30" preset modes to "custom" with that count
    const resolvedMode: "due" | "custom" =
      prefs.cardAmountMode === "due" ? "due" : "custom";
    const resolvedCustomAmount =
      prefs.cardAmountMode === "20"
        ? 20
        : prefs.cardAmountMode === "30"
        ? 30
        : prefs.customAmount;

    const normalizedPrefs: StudySetupPreferences = {
      ...prefs,
      cardAmountMode: resolvedMode,
      customAmount: resolvedCustomAmount,
    };

    latestPrefsRef.current = normalizedPrefs;
    savedSelectedBoxesRef.current = normalizedPrefs.selectedBoxes;
    setSelectedBoxes(overrideBoxes ?? normalizedPrefs.selectedBoxes);
    setCardAmountMode(resolvedMode);
    setCustomAmount(resolvedCustomAmount);
    if (!options?.preserveInputs) {
      const nextStr = String(resolvedCustomAmount);
      customAmountInputRef.current = nextStr;
      setCustomAmountInput(nextStr);
    }
    setFrontMode(normalizedPrefs.frontMode);
    setAutoPlayAudio(normalizedPrefs.autoPlayAudio);
    setAutoPlayAudioOnCardAppearance(
      normalizedPrefs.autoPlayAudioOnCardAppearance
    );
    setAutoPlayExampleOnReveal(normalizedPrefs.autoPlayExampleOnReveal);
    setAutoPlayTransformedExampleOnReveal(
      normalizedPrefs.autoPlayTransformedExampleOnReveal
    );
    setAutoPlayGrammarFormOnReveal(normalizedPrefs.autoPlayGrammarFormOnReveal);
    setAutoPlayPersianMeaningOnReveal(
      normalizedPrefs.autoPlayPersianMeaningOnReveal
    );
    setRevealAudioSequence(normalizedPrefs.revealAudioSequence);
    setKeepScreenAwake(normalizedPrefs.keepScreenAwake);
  };

  const loadSetupData = async (options?: { silent?: boolean }) => {
    if (!options?.silent) {
      setLoading(true);
    }
    try {
      const [cards, states, loadedPrefs] = await Promise.all([
        flashcardRepo.getAll(),
        leitnerRepo.getAll(),
        SessionPreferencesService.loadStudyPreferences(user?.uid),
      ]);

      const cardIdSet = new Set(cards.map((c) => c.id));
      const validStates = states.filter((s) => cardIdSet.has(s.cardId));

      setAllStates(validStates);
      setSettings(loadedPrefs.appSettings);
      appSettingsRef.current = loadedPrefs.appSettings;

      const paramBoxes = parseStudyBoxParam(searchParams.get("box"));
      let overrideBoxes: number[] | null = null;
      if (paramBoxes !== null && boxOverrideActiveRef.current) {
        overrideBoxes = options?.silent ? selectedBoxes : paramBoxes;
      } else if (boxOverrideActiveRef.current) {
        overrideBoxes = selectedBoxes;
      }

      applyPrefsToState(loadedPrefs.preferences, overrideBoxes, {
        preserveInputs: Boolean(options?.silent),
      });
    } catch (err) {
      console.error(err);
    } finally {
      if (!options?.silent) {
        setLoading(false);
      }
    }
  };

  const updateStudyPrefs = (
    patch: Partial<StudySetupPreferences>,
    opts?: { boxesExplicitlyChanged?: boolean; skipInputSync?: boolean }
  ) => {
    if (opts?.boxesExplicitlyChanged) {
      boxOverrideActiveRef.current = false;
    }

    const persistedBoxes =
      opts?.boxesExplicitlyChanged && patch.selectedBoxes !== undefined
        ? patch.selectedBoxes
        : boxOverrideActiveRef.current
        ? savedSelectedBoxesRef.current
        : patch.selectedBoxes ?? latestPrefsRef.current.selectedBoxes;

    const derivedBooleans =
      patch.revealAudioSequence !== undefined
        ? deriveAudioBooleansFromSequence(patch.revealAudioSequence)
        : null;

    const nextPrefs: StudySetupPreferences = {
      ...latestPrefsRef.current,
      ...patch,
      ...(derivedBooleans
        ? {
            autoPlayAudio: derivedBooleans.word,
            autoPlayExampleOnReveal: derivedBooleans.germanExample,
            autoPlayTransformedExampleOnReveal:
              derivedBooleans.transformedExample,
            autoPlayGrammarFormOnReveal: derivedBooleans.partizipII,
            autoPlayPersianMeaningOnReveal: derivedBooleans.persianMeaning,
          }
        : {}),
      selectedBoxes: persistedBoxes,
    };

    latestPrefsRef.current = nextPrefs;
    savedSelectedBoxesRef.current = persistedBoxes;

    if (patch.selectedBoxes !== undefined) setSelectedBoxes(patch.selectedBoxes);
    if (patch.cardAmountMode !== undefined) {
      setCardAmountMode(patch.cardAmountMode === "due" ? "due" : "custom");
    }
    if (patch.customAmount !== undefined) {
      setCustomAmount(patch.customAmount);
      if (!opts?.skipInputSync) {
        const nextStr = String(patch.customAmount);
        customAmountInputRef.current = nextStr;
        setCustomAmountInput(nextStr);
      }
    }
    if (patch.frontMode !== undefined) setFrontMode(patch.frontMode);
    if (nextPrefs.autoPlayAudio !== autoPlayAudio) {
      setAutoPlayAudio(nextPrefs.autoPlayAudio);
    }
    if (patch.autoPlayAudioOnCardAppearance !== undefined) {
      setAutoPlayAudioOnCardAppearance(patch.autoPlayAudioOnCardAppearance);
    }
    if (nextPrefs.autoPlayExampleOnReveal !== autoPlayExampleOnReveal) {
      setAutoPlayExampleOnReveal(nextPrefs.autoPlayExampleOnReveal);
    }
    if (
      nextPrefs.autoPlayTransformedExampleOnReveal !==
      autoPlayTransformedExampleOnReveal
    ) {
      setAutoPlayTransformedExampleOnReveal(
        nextPrefs.autoPlayTransformedExampleOnReveal
      );
    }
    if (nextPrefs.autoPlayGrammarFormOnReveal !== autoPlayGrammarFormOnReveal) {
      setAutoPlayGrammarFormOnReveal(nextPrefs.autoPlayGrammarFormOnReveal);
    }
    if (
      nextPrefs.autoPlayPersianMeaningOnReveal !==
      autoPlayPersianMeaningOnReveal
    ) {
      setAutoPlayPersianMeaningOnReveal(
        nextPrefs.autoPlayPersianMeaningOnReveal
      );
    }
    if (patch.revealAudioSequence !== undefined) {
      setRevealAudioSequence(patch.revealAudioSequence);
    }
    if (patch.keepScreenAwake !== undefined) {
      setKeepScreenAwake(patch.keepScreenAwake);
    }

    SessionPreferencesService.persistStudyPreferences(
      nextPrefs,
      appSettingsRef.current,
      user?.uid
    )
      .then((updated) => {
        appSettingsRef.current = updated;
        setSettings(updated);
      })
      .catch(console.error);
  };

  const customAmountValidation = useMemo(() => {
    if (cardAmountMode !== "custom") {
      return { isValid: true, value: customAmount };
    }
    return validatePositiveWholeNumber(customAmountInput);
  }, [cardAmountMode, customAmount, customAmountInput]);

  const effectiveCustomAmount =
    cardAmountMode === "custom" && customAmountValidation.value !== null
      ? customAmountValidation.value
      : customAmount;

  const commitValidCustomAmountIfChanged = (raw: string) => {
    const res = validatePositiveWholeNumber(raw);
    if (!res.isValid || res.value === null) return;
    if (
      res.value !== latestPrefsRef.current.customAmount ||
      latestPrefsRef.current.cardAmountMode !== "custom"
    ) {
      updateStudyPrefs(
        { customAmount: res.value, cardAmountMode: "custom" },
        { skipInputSync: true }
      );
    }
  };

  const today = getLocalToday();

  // Active boxes
  const activeBoxes =
    selectedBoxes.length > 0 ? selectedBoxes : [1, 2, 3, 4, 5];

  // Calculate Due in selected boxes
  const filteredStates = allStates.filter((s) => activeBoxes.includes(s.box));
  const dueStates = filteredStates.filter((s) => isDue(s.nextReviewDate, today));
  const dueCountTotal = dueStates.length;

  const targetAmount =
    cardAmountMode === "due"
      ? Math.max(1, dueCountTotal)
      : effectiveCustomAmount;

  // Study card selection calculation
  const selection = LeitnerEngine.selectStudyCards(
    allStates,
    targetAmount,
    selectedBoxes,
    settings?.study.allowEarlyReview ?? true,
    today
  );

  const toggleBox = (box: number) => {
    const nextBoxes = selectedBoxes.includes(box)
      ? selectedBoxes.filter((b) => b !== box)
      : [...selectedBoxes, box].sort((a, b) => a - b);
    updateStudyPrefs(
      { selectedBoxes: nextBoxes },
      { boxesExplicitlyChanged: true }
    );
  };

  const handleSelectFrontMode = (mode: FrontMode) => {
    updateStudyPrefs({ frontMode: mode });
  };

  const handleSelectSetupTab = (tab: SessionSetupTabMode) => {
    if (tab === "study") return;
    if (cardAmountMode === "custom") {
      commitValidCustomAmountIfChanged(customAmountInputRef.current);
    }
    const targetUrl = buildQuickReviewSetupTargetUrl({
      rawBoxParam: searchParams.get("box"),
      boxOverrideActive: boxOverrideActiveRef.current,
      selectedBoxes,
    });
    navigate(targetUrl, { replace: true });
  };

  const handleStart = () => {
    if (cardAmountMode === "custom") {
      if (!customAmountValidation.isValid || customAmountValidation.value === null) {
        setEditingCustomAmount(false);
        return;
      }
      commitValidCustomAmountIfChanged(customAmountInput);
    }

    if (selection.selectedCardIds.length === 0) {
      alert(t.studySetup.noCardsAlert);
      return;
    }

    const currentToday = getLocalToday();
    activeBoxes.forEach((boxNum) => {
      const dueInBox = allStates
        .filter((s) => s.box === boxNum && isDue(s.nextReviewDate, currentToday))
        .map((s) => s.cardId);
      if (dueInBox.length > 0) {
        DailyReviewTracker.recordDueCardsSnapshot(
          boxNum as LeitnerBoxNumber,
          dueInBox,
          currentToday
        );
      }
    });

    const session = StudySessionService.createSession({
      cardIds: selection.selectedCardIds,
      selectedBoxes: activeBoxes,
      frontMode,
      autoPlayAudio,
      autoPlayAudioOnCardAppearance,
      autoPlayExampleOnReveal,
      autoPlayTransformedExampleOnReveal,
      autoPlayGrammarFormOnReveal,
      autoPlayPersianMeaningOnReveal,
      revealAudioSequence,
      keepScreenAwake,
    });

    SessionPreferencesService.saveActiveStudySession(session);
    navigate("/study/session");
  };

  const renderToggle = (
    id: string,
    checked: boolean,
    onChange: () => void,
    ariaLabel: string
  ) => (
    <button
      type="button"
      id={id}
      role="switch"
      aria-label={ariaLabel}
      aria-checked={checked}
      onClick={onChange}
      className={`w-10 h-5.5 rounded-full p-0.5 flex items-center transition-colors cursor-pointer shrink-0 ${
        checked
          ? "bg-[#635BFF] dark:bg-[#6A5AE0]"
          : "bg-slate-300 dark:bg-[#343C58]"
      }`}
    >
      <div
        className={`w-4.5 h-4.5 rounded-full bg-white shadow-xs transform transition-transform ${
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

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F7F8FC] dark:bg-[#0D101B] flex flex-col items-center justify-center p-8">
        <div className="w-8 h-8 rounded-full border-2 border-[#635BFF] border-t-transparent animate-spin" />
        <span className="text-slate-500 dark:text-[#9CA4BC] text-sm mt-2">
          {t.common.loading}
        </span>
      </div>
    );
  }

  const isStartDisabled =
    selection.selectedCardIds.length === 0 ||
    (cardAmountMode === "custom" && !customAmountValidation.isValid);

  return (
    <div
      className={`min-h-screen bg-[#F7F8FC] dark:bg-[#0D101B] text-[#15192C] dark:text-[#F4F6FF] antialiased flex justify-center transition-colors duration-200 ${
        isRTL ? "font-body-fa" : "font-sans"
      }`}
    >
      <main className="w-full max-w-[430px] min-h-screen flex flex-col justify-between relative">
        {/* Compact Top Header */}
        <header className="h-[52px] px-3.5 flex items-center justify-between bg-[#F7F8FC]/90 dark:bg-[#0D101B]/90 backdrop-blur-md border-b border-slate-200/70 dark:border-[#242B42] sticky top-0 z-20">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-[11px] bg-[#ECE9FF] dark:bg-[#2F2466] text-[#5B4AF4] dark:text-[#A394FF] flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[18px]">
                school
              </span>
            </div>
            <h1
              className={`text-[15px] font-extrabold text-[#15192C] dark:text-white truncate ${
                isRTL ? "font-card-title-fa" : "font-sans"
              }`}
            >
              {t.studySetup.title}
            </h1>
          </div>
          <button
            type="button"
            onClick={() => navigate("/")}
            aria-label={t.common.close}
            className="w-8.5 h-8.5 flex items-center justify-center rounded-[11px] bg-white dark:bg-[#191E30] border border-slate-200/80 dark:border-[#2E3650] text-slate-500 dark:text-[#9CA4BC] hover:text-[#15192C] dark:hover:text-white transition-colors active:scale-95 cursor-pointer shrink-0"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </header>

        {/* Top Study / Quick Review Tabs */}
        <SessionSetupTabs
          activeTab="study"
          onSelectTab={handleSelectSetupTab}
        />

        {/* Main Scrollable Settings Content */}
        <div className="px-3.5 flex-1 flex flex-col gap-3 pt-2 pb-24">
          {/* Card 1: Leitner Boxes */}
          <section className="rounded-[20px] bg-white dark:bg-[#1A1F31] border border-slate-200/90 dark:border-[#2E354E] p-3.5 shadow-[0_4px_14px_rgba(15,23,42,0.03)] dark:shadow-[0_6px_18px_rgba(0,0,0,0.24)] flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <label
                className={`text-[13px] font-extrabold text-[#15192C] dark:text-white flex items-center gap-1.5 ${
                  isRTL ? "font-card-title-fa" : "font-sans"
                }`}
              >
                <span className="material-symbols-outlined text-[#635BFF] dark:text-[#9E8FFF] text-[17px]">
                  inventory_2
                </span>
                <span>{t.studySetup.decisionBoxes}</span>
              </label>
              <span className="text-[11px] text-slate-500 dark:text-[#9CA4BC] font-semibold">
                {selectedBoxes.length === 0
                  ? t.studySetup.allBoxes
                  : t.studySetup.selectedBoxesCount.replace(
                      "{count}",
                      formatNumber(selectedBoxes.length)
                    )}
              </span>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
              {/* All Boxes */}
              <button
                type="button"
                onClick={() =>
                  updateStudyPrefs(
                    { selectedBoxes: [] },
                    { boxesExplicitlyChanged: true }
                  )
                }
                className={`shrink-0 px-3 h-8.5 rounded-[12px] text-[12px] font-bold transition-all flex items-center gap-1 cursor-pointer active:scale-95 ${
                  selectedBoxes.length === 0
                    ? "bg-[#635BFF] dark:bg-[#6A5AE0] text-white shadow-[0_3px_10px_rgba(99,91,255,0.28)]"
                    : "bg-slate-100/90 dark:bg-[#23293F] border border-slate-200/80 dark:border-[#343C58] text-slate-600 dark:text-[#B0B8D0] hover:text-[#15192C] dark:hover:text-white"
                }`}
              >
                <span>{t.studySetup.allBoxes}</span>
              </button>

              {/* Boxes 1 to 5 */}
              {[1, 2, 3, 4, 5].map((boxNum) => {
                const isSelected = selectedBoxes.includes(boxNum);
                return (
                  <button
                    key={boxNum}
                    type="button"
                    onClick={() => toggleBox(boxNum)}
                    className={`shrink-0 px-3 h-8.5 rounded-[12px] text-[12px] font-bold transition-all cursor-pointer active:scale-95 ${
                      isSelected
                        ? "bg-[#635BFF] dark:bg-[#6A5AE0] text-white shadow-[0_3px_10px_rgba(99,91,255,0.28)]"
                        : "bg-slate-100/90 dark:bg-[#23293F] border border-slate-200/80 dark:border-[#343C58] text-slate-600 dark:text-[#B0B8D0] hover:text-[#15192C] dark:hover:text-white"
                    }`}
                  >
                    {t.common.box} {formatNumber(boxNum)}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Card 2: Card Quantity (Review Today vs Custom) */}
          <section className="rounded-[20px] bg-white dark:bg-[#1A1F31] border border-slate-200/90 dark:border-[#2E354E] p-3.5 shadow-[0_4px_14px_rgba(15,23,42,0.03)] dark:shadow-[0_6px_18px_rgba(0,0,0,0.24)] flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <label
                className={`text-[13px] font-extrabold text-[#15192C] dark:text-white flex items-center gap-1.5 ${
                  isRTL ? "font-card-title-fa" : "font-sans"
                }`}
              >
                <span className="material-symbols-outlined text-[#635BFF] dark:text-[#9E8FFF] text-[17px]">
                  style
                </span>
                <span>{t.studySetup.decisionAmount}</span>
              </label>
              <span className="text-[11.5px] text-[#635BFF] dark:text-[#A394FF] font-extrabold tabular-nums">
                {t.studySetup.selectedCardsCount.replace(
                  "{count}",
                  formatNumber(selection.selectedCardIds.length)
                )}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {/* Option 1: Review Today (Due Cards) */}
              <button
                type="button"
                data-testid="study-amount-due"
                onClick={() => updateStudyPrefs({ cardAmountMode: "due" })}
                className={`h-10 px-3 rounded-[13px] border text-[12.5px] font-bold transition-all active:scale-[0.98] cursor-pointer flex items-center justify-between gap-2 ${
                  cardAmountMode === "due"
                    ? "bg-[#635BFF] dark:bg-[#6A5AE0] text-white border-[#635BFF] dark:border-[#6A5AE0] shadow-[0_3px_10px_rgba(99,91,255,0.28)]"
                    : "bg-slate-100/80 dark:bg-[#23293F] border-slate-200/80 dark:border-[#343C58] text-[#15192C] dark:text-[#D5DCF2] hover:border-[#635BFF]/50"
                }`}
              >
                <span className="truncate">{t.studySetup.dueTodayMode}</span>
                <span
                  className={`text-[12px] font-extrabold tabular-nums px-1.5 py-0.5 rounded-md ${
                    cardAmountMode === "due"
                      ? "bg-white/20 text-white"
                      : "bg-white dark:bg-[#1A1F31] text-[#635BFF] dark:text-[#A394FF]"
                  }`}
                >
                  {formatNumber(dueCountTotal)}
                </span>
              </button>

              {/* Option 2: Custom */}
              <button
                type="button"
                data-testid="study-amount-custom"
                onClick={() => {
                  const nextStr = String(customAmount);
                  customAmountInputRef.current = nextStr;
                  setCustomAmountInput(nextStr);
                  updateStudyPrefs(
                    { cardAmountMode: "custom" },
                    { skipInputSync: true }
                  );
                }}
                className={`h-10 px-3 rounded-[13px] border text-[12.5px] font-bold transition-all active:scale-[0.98] cursor-pointer flex items-center justify-center gap-1.5 ${
                  cardAmountMode === "custom"
                    ? "bg-[#635BFF] dark:bg-[#6A5AE0] text-white border-[#635BFF] dark:border-[#6A5AE0] shadow-[0_3px_10px_rgba(99,91,255,0.28)]"
                    : "bg-slate-100/80 dark:bg-[#23293F] border-slate-200/80 dark:border-[#343C58] text-[#15192C] dark:text-[#D5DCF2] hover:border-[#635BFF]/50"
                }`}
              >
                <span className="material-symbols-outlined text-[16px]">
                  edit
                </span>
                <span className="truncate">{t.studySetup.customMode}</span>
              </button>
            </div>

            {/* Inline Custom Quantity Input */}
            {cardAmountMode === "custom" && (
              <div className="pt-1 flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2 bg-slate-50 dark:bg-[#141827] border border-slate-200/80 dark:border-[#2E354E] rounded-[13px] px-3 h-10 focus-within:border-[#635BFF] dark:focus-within:border-[#8075FF] transition-colors">
                  <label
                    htmlFor="study-custom-amount-input"
                    className="text-[12px] font-bold text-slate-600 dark:text-[#B0B8D0]"
                  >
                    {t.studySetup.customAmountLabel}
                  </label>
                  <input
                    id="study-custom-amount-input"
                    data-testid="study-custom-amount-input"
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder={t.studySetup.customAmountPlaceholder}
                    value={customAmountInput}
                    onFocus={() => setEditingCustomAmount(true)}
                    onChange={(e) => {
                      const raw = e.target.value;
                      customAmountInputRef.current = raw;
                      setCustomAmountInput(raw);
                      const check = validatePositiveWholeNumber(raw);
                      if (check.isValid && check.value !== null) {
                        updateStudyPrefs(
                          {
                            customAmount: check.value,
                            cardAmountMode: "custom",
                          },
                          { skipInputSync: true }
                        );
                      }
                    }}
                    onBlur={() => {
                      setEditingCustomAmount(false);
                      commitValidCustomAmountIfChanged(
                        customAmountInputRef.current
                      );
                    }}
                    className="w-24 bg-transparent text-[13.5px] font-extrabold text-[#15192C] dark:text-white text-center focus:outline-none font-sans tabular-nums"
                    dir="ltr"
                  />
                </div>
                {!customAmountValidation.isValid && !editingCustomAmount && (
                  <p
                    role="alert"
                    className="text-[11px] text-rose-500 font-semibold flex items-center gap-1"
                  >
                    <span className="material-symbols-outlined text-[14px]">
                      error
                    </span>
                    <span>{t.studySetup.customAmountError}</span>
                  </p>
                )}
              </div>
            )}

            {/* Compact Due / Early Review Summary */}
            <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-[12px] bg-slate-50 dark:bg-[#141827] border border-slate-200/60 dark:border-[#262C42] text-slate-500 dark:text-[#9CA4BC] text-[11px] font-medium">
              <span className="material-symbols-outlined text-[15px] text-[#635BFF] dark:text-[#9E8FFF]">
                info
              </span>
              <span>
                {selection.earlyCount > 0
                  ? t.studySetup.dueAndEarlyBanner
                      .replace("{due}", formatNumber(selection.dueCount))
                      .replace("{early}", formatNumber(selection.earlyCount))
                  : t.studySetup.onlyDueBanner.replace(
                      "{due}",
                      formatNumber(selection.dueCount)
                    )}
              </span>
            </div>
          </section>

          {/* Card 3: Front Mode */}
          <section className="rounded-[20px] bg-white dark:bg-[#1A1F31] border border-slate-200/90 dark:border-[#2E354E] p-3.5 shadow-[0_4px_14px_rgba(15,23,42,0.03)] dark:shadow-[0_6px_18px_rgba(0,0,0,0.24)] flex flex-col gap-2.5">
            <label
              className={`text-[13px] font-extrabold text-[#15192C] dark:text-white flex items-center gap-1.5 ${
                isRTL ? "font-card-title-fa" : "font-sans"
              }`}
            >
              <span className="material-symbols-outlined text-[#635BFF] dark:text-[#9E8FFF] text-[17px]">
                flip
              </span>
              <span>{t.studySetup.decisionFrontMode}</span>
            </label>
            <div className="grid grid-cols-3 p-1 bg-slate-100/90 dark:bg-[#141827] rounded-[13px] border border-slate-200/80 dark:border-[#282F45] gap-1">
              {(
                [
                  { id: "cloze", label: t.studySetup.clozeMode },
                  { id: "word", label: t.studySetup.wordMode },
                  {
                    id: "word-meaning",
                    label: t.studySetup.wordMeaningMode || "واژه (فارسی)",
                  },
                ] as const
              ).map((item) => {
                const isActive =
                  frontMode === item.id ||
                  (item.id === "word-meaning" &&
                    (frontMode as string) === "word-persian");
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectFrontMode(item.id)}
                    className={`h-8 rounded-[10px] text-[11.5px] transition-all flex items-center justify-center gap-1 cursor-pointer ${
                      isActive
                        ? "bg-white dark:bg-[#252C44] text-[#635BFF] dark:text-white font-extrabold shadow-2xs"
                        : "text-slate-500 dark:text-[#9CA4BC] hover:text-[#15192C] dark:hover:text-white font-semibold"
                    }`}
                  >
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Card 4: Simplified Audio Settings */}
          <section className="rounded-[20px] bg-white dark:bg-[#1A1F31] border border-slate-200/90 dark:border-[#2E354E] p-3.5 shadow-[0_4px_14px_rgba(15,23,42,0.03)] dark:shadow-[0_6px_18px_rgba(0,0,0,0.24)] flex flex-col gap-2">
            <div className="flex items-center gap-1.5 pb-1">
              <span className="material-symbols-outlined text-[#635BFF] dark:text-[#9E8FFF] text-[17px]">
                volume_up
              </span>
              <h2
                className={`text-[13px] font-extrabold text-[#15192C] dark:text-white ${
                  isRTL ? "font-card-title-fa" : "font-sans"
                }`}
              >
                {t.studySetup.decisionAudio}
              </h2>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-[#282F45]">
              {/* Front Display Trigger */}
              <div className="flex items-center justify-between py-2.5 first:pt-1">
                <span className="text-[12.5px] font-bold text-[#15192C] dark:text-[#F4F6FF]">
                  {t.studySetup.audioTriggerFront}
                </span>
                {renderToggle(
                  "toggle-setup-autoplay-card-appearance",
                  autoPlayAudioOnCardAppearance,
                  () =>
                    updateStudyPrefs({
                      autoPlayAudioOnCardAppearance:
                        !autoPlayAudioOnCardAppearance,
                    }),
                  t.studySetup.audioTriggerFront
                )}
              </div>

              {/* After Answer Reveal Ordered Sequence */}
              <div className="pt-2.5 pb-0.5 space-y-2">
                <span className="text-[11px] font-bold text-slate-400 dark:text-[#8E96B0] block">
                  {t.studySetup.audioTriggerRevealGroup}
                </span>

                <AudioSequenceBuilder
                  requireAtLeastOne={false}
                  showHeader
                  steps={revealAudioSequence}
                  onChange={(nextSequence) =>
                    updateStudyPrefs({ revealAudioSequence: nextSequence })
                  }
                />
              </div>
            </div>
          </section>

          {/* Card 5: Additional Settings (Keep Screen Awake) */}
          <section className="rounded-[20px] bg-white dark:bg-[#1A1F31] border border-slate-200/90 dark:border-[#2E354E] p-3.5 shadow-[0_4px_14px_rgba(15,23,42,0.03)] dark:shadow-[0_6px_18px_rgba(0,0,0,0.24)]">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[#635BFF] dark:text-[#9E8FFF] text-[18px]">
                  {keepScreenAwake ? "lightbulb" : "lightbulb_outline"}
                </span>
                <span className="text-[12.5px] font-bold text-[#15192C] dark:text-[#F4F6FF]">
                  {t.studySetup.keepAwake}
                </span>
              </div>
              {renderToggle(
                "toggle-setup-keep-screen-awake",
                keepScreenAwake,
                () => updateStudyPrefs({ keepScreenAwake: !keepScreenAwake }),
                t.studySetup.keepAwake
              )}
            </div>
          </section>
        </div>

        {/* Sticky Bottom Start CTA */}
        <footer className="sticky bottom-0 left-0 right-0 p-3.5 bg-[#F7F8FC]/95 dark:bg-[#0D101B]/95 backdrop-blur-md border-t border-slate-200/70 dark:border-[#242B42] z-20">
          <button
            type="button"
            onClick={handleStart}
            disabled={isStartDisabled}
            className="w-full h-11 rounded-[14px] bg-gradient-to-r from-[#6C5CE7] to-[#7466FF] hover:from-[#5F4EE0] hover:to-[#6959F5] text-white font-extrabold text-[14px] shadow-[0_6px_16px_rgba(99,91,255,0.34)] flex items-center justify-center gap-2 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-45 disabled:pointer-events-none"
          >
            <span>{t.studySetup.startStudyButton}</span>
            <span
              className={`material-symbols-outlined text-[18px] transform ${
                isRTL ? "rotate-180" : ""
              }`}
            >
              arrow_forward
            </span>
          </button>
        </footer>
      </main>
    </div>
  );
};
