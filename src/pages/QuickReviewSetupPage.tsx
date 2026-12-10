import React, { useEffect, useState, useMemo, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { flashcardRepo, leitnerRepo } from "../repositories";
import { isDue, getLocalToday } from "../utils/dateUtils";
import {
  SessionSetupTabs,
  buildStudySetupTargetUrl,
  validatePositiveWholeNumber,
  type SessionSetupTabMode,
} from "../components/common/SessionSetupTabs";
import { PersianAudioDiagnosticModal } from "../components/settings/PersianAudioDiagnosticModal";
import { AudioSequenceBuilder } from "../components/audio/AudioSequenceBuilder";
import { CardTransitionSoundControl } from "../components/quickReview/CardTransitionSoundControl";
import { CheckpointMusicControl } from "../components/quickReview/CheckpointMusicControl";
import { useLanguage } from "../context/LanguageContext";
import { useAuth } from "../context/AuthContext";
import { AudioService } from "../services/AudioService";
import { QuickReviewBackgroundAudioEngine } from "../services/QuickReviewBackgroundAudioEngine";
import {
  CheckpointMusicStorage,
  type CheckpointMusicTrackMeta,
  type CheckpointMusicUploadError,
} from "../services/CheckpointMusicStorage";
import { SessionPreferencesService, mergeQuickReviewPreferenceUpdate, resolveQuickReviewSetupContext, type ContextualBoxEntryField } from "../services/SessionPreferencesService";
import { validateCardRange } from "../utils/cardRangeValidation";
import {
  getEffectiveAudioSequence,
  resolveQuickReviewAudioSettings,
  validateAudioSequence,
} from "../utils/audioSequence";
import {
  CardTransitionSoundPlayer,
  normalizeCardTransitionSound,
} from "../utils/cardTransitionSound";
import {
  CHECKPOINT_MUSIC_SHUFFLE_ID,
  CheckpointMusicPlayer,
  DEFAULT_CHECKPOINT_MUSIC_ID,
  normalizeCheckpointMusicTrackId,
} from "../utils/checkpointMusic";
import {
  createInitialPeriodicPauseState,
  normalizeAutoContinueSeconds,
  PERIODIC_PAUSE_PRESETS,
  validateAutoContinueSeconds,
  validatePeriodicPauseInterval,
} from "../utils/quickReviewPeriodicPause";
import { PeriodicPauseChimePlayer } from "../utils/periodicPauseChime";
import type {
  AppSettings,
  AudioSequenceStep,
  CardTransitionSoundId,
  Flashcard,
  FrontMode,
  LeitnerBoxNumber,
  LeitnerState,
  QuickReviewSession,
  QuickReviewAudioSettings,
  QuickReviewPreferences,
  QuickReviewSource,
  StarredCardsFilter,
  DueDateFilter,
} from "../types";
import {
  DEFAULT_QUICK_REVIEW_AUDIO,
  DEFAULT_QUICK_REVIEW_PREFERENCES,
  isCardStarred,
} from "../types";

export type { QuickReviewSource, StarredCardsFilter };

export const QuickReviewSetupPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { t, formatNumber, isRTL, language } = useLanguage();
  const { user, loading: authLoading } = useAuth();

  const [cards, setCards] = useState<Flashcard[]>([]);
  const [states, setStates] = useState<Map<string, LeitnerState>>(new Map());
  const [loading, setLoading] = useState(true);

  // Last-read card ID from localStorage
  const [lastReadCardId, setLastReadCardId] = useState<string | null>(null);
  // Active unfinished Quick Review session (if any)
  const [activeQuickReviewSession, setActiveQuickReviewSession] =
    useState<QuickReviewSession | null>(null);

  // 1. Source: "all" | 1 | 2 | 3 | 4 | 5 | "starred" | "two_stars"
  const routeBoxParam = searchParams.get("box");
  const routeSourceParam = searchParams.get("source");
  const initialContextResolution = resolveQuickReviewSetupContext(
    DEFAULT_QUICK_REVIEW_PREFERENCES,
    routeBoxParam,
    routeSourceParam
  );
  const [source, setSource] = useState<QuickReviewSource>(
    initialContextResolution.effectivePreferences.source
  );

  // Due Date Filter: "all" | "due_through_today" | "due_exactly_today"
  const [dueDateFilter, setDueDateFilter] = useState<DueDateFilter>(
    initialContextResolution.effectivePreferences.dueDateFilter
  );

  // Filter for starred cards: "all" | "due_today" | "due_and_seen_today"
  const [starredFilter, setStarredFilter] = useState<StarredCardsFilter>(
    DEFAULT_QUICK_REVIEW_PREFERENCES.starredFilter
  );

  // 2. Selection Mode: "count" | "range"
  const [selectionMode, setSelectionMode] = useState<"count" | "range">(
    initialContextResolution.effectivePreferences.selectionMode
  );

  // Count mode options: "all" | "custom"
  const [amountMode, setAmountMode] = useState<"all" | "custom">(
    initialContextResolution.effectivePreferences.amountMode === "all"
      ? "all"
      : "custom"
  );
  const [customAmount, setCustomAmount] = useState<number>(
    DEFAULT_QUICK_REVIEW_PREFERENCES.customAmount
  );
  const [customAmountInput, setCustomAmountInput] = useState<string>(
    String(DEFAULT_QUICK_REVIEW_PREFERENCES.customAmount)
  );
  const [editingCustomAmount, setEditingCustomAmount] =
    useState<boolean>(false);

  // Range mode options: raw editable string inputs (never auto-corrected while typing)
  const [fromCard, setFromCard] = useState<string>("1");
  const [toCard, setToCard] = useState<string>("1");
  const [editingRangeField, setEditingRangeField] = useState<
    "from" | "to" | null
  >(null);

  // 3. Direction: "asc" | "desc"
  const [direction, setDirection] = useState<"asc" | "desc">(
    DEFAULT_QUICK_REVIEW_PREFERENCES.direction
  );

  // 4. Front Mode: "word" | "cloze" | "word-meaning"
  const [frontMode, setFrontMode] = useState<FrontMode>(
    DEFAULT_QUICK_REVIEW_PREFERENCES.frontMode
  );

  // 5. Duration (Quick Review always starts in automatic slideshow mode)
  const [durationSeconds, setDurationSeconds] = useState<number>(
    DEFAULT_QUICK_REVIEW_PREFERENCES.durationSeconds
  );
  const [isCustomDuration, setIsCustomDuration] = useState<boolean>(
    DEFAULT_QUICK_REVIEW_PREFERENCES.isCustomDuration
  );
  const [customDurationInput, setCustomDurationInput] = useState<string>(
    String(DEFAULT_QUICK_REVIEW_PREFERENCES.durationSeconds)
  );
  const [editingCustomDuration, setEditingCustomDuration] =
    useState<boolean>(false);

  // 6. Audio Settings
  const [audioSettings, setAudioSettings] =
    useState<QuickReviewAudioSettings>(() =>
      resolveQuickReviewAudioSettings(DEFAULT_QUICK_REVIEW_AUDIO)
    );
  const [audioIntervalSeconds, setAudioIntervalSeconds] = useState<number>(
    DEFAULT_QUICK_REVIEW_AUDIO.intervalSeconds ?? 1
  );
  const [isCustomAudioInterval, setIsCustomAudioInterval] = useState<boolean>(
    DEFAULT_QUICK_REVIEW_PREFERENCES.isCustomAudioInterval
  );
  const [cardTransitionSoundEnabled, setCardTransitionSoundEnabled] =
    useState<boolean>(
      DEFAULT_QUICK_REVIEW_PREFERENCES.cardTransitionSoundEnabled
    );
  const [cardTransitionSound, setCardTransitionSound] =
    useState<CardTransitionSoundId>(
      DEFAULT_QUICK_REVIEW_PREFERENCES.cardTransitionSound
    );
  const [isAudioDiagnosticOpen, setIsAudioDiagnosticOpen] =
    useState<boolean>(false);

  // 7. Additional Settings: Screen Wake Lock, Background Playback, Periodic Pause
  const [keepScreenAwake, setKeepScreenAwake] = useState<boolean>(
    DEFAULT_QUICK_REVIEW_PREFERENCES.keepScreenAwake
  );
  const [backgroundPlayback, setBackgroundPlayback] = useState<boolean>(
    DEFAULT_QUICK_REVIEW_PREFERENCES.backgroundPlayback
  );
  const [periodicPauseEnabled, setPeriodicPauseEnabled] = useState<boolean>(
    DEFAULT_QUICK_REVIEW_PREFERENCES.periodicPauseEnabled
  );
  const [periodicPauseInterval, setPeriodicPauseInterval] = useState<number>(
    DEFAULT_QUICK_REVIEW_PREFERENCES.periodicPauseInterval
  );
  const [isCustomPeriodicPause, setIsCustomPeriodicPause] = useState<boolean>(
    DEFAULT_QUICK_REVIEW_PREFERENCES.isCustomPeriodicPause
  );
  const [periodicPauseInput, setPeriodicPauseInput] = useState<string>(
    String(DEFAULT_QUICK_REVIEW_PREFERENCES.periodicPauseInterval)
  );
  const [editingPeriodicPause, setEditingPeriodicPause] =
    useState<boolean>(false);
  const [periodicPauseSoundEnabled, setPeriodicPauseSoundEnabled] =
    useState<boolean>(
      DEFAULT_QUICK_REVIEW_PREFERENCES.periodicPauseSoundEnabled
    );
  const [periodicPauseAutoContinue, setPeriodicPauseAutoContinue] =
    useState<boolean>(
      DEFAULT_QUICK_REVIEW_PREFERENCES.periodicPauseAutoContinue
    );
  const [
    periodicPauseAutoContinueSeconds,
    setPeriodicPauseAutoContinueSeconds,
  ] = useState<number>(
    DEFAULT_QUICK_REVIEW_PREFERENCES.periodicPauseAutoContinueSeconds
  );
  const [autoContinueSecondsInput, setAutoContinueSecondsInput] =
    useState<string>(
      String(DEFAULT_QUICK_REVIEW_PREFERENCES.periodicPauseAutoContinueSeconds)
    );
  const [editingAutoContinueSeconds, setEditingAutoContinueSeconds] =
    useState<boolean>(false);
  const [checkpointMusicEnabled, setCheckpointMusicEnabled] =
    useState<boolean>(DEFAULT_QUICK_REVIEW_PREFERENCES.checkpointMusicEnabled);
  const [checkpointMusicTrackId, setCheckpointMusicTrackId] = useState<string>(
    DEFAULT_QUICK_REVIEW_PREFERENCES.checkpointMusicTrackId
  );
  const [uploadedMusicTracks, setUploadedMusicTracks] = useState<
    CheckpointMusicTrackMeta[]
  >([]);
  const [isUploadingMusic, setIsUploadingMusic] = useState<boolean>(false);
  const [musicUploadErrors, setMusicUploadErrors] = useState<string[]>([]);
  const [previewingMusicTrackId, setPreviewingMusicTrackId] = useState<
    string | null
  >(() =>
    CheckpointMusicPlayer.isPreviewing()
      ? CheckpointMusicPlayer.getState().trackId
      : null
  );
  const [continuousLoop, setContinuousLoop] = useState<boolean>(
    DEFAULT_QUICK_REVIEW_PREFERENCES.continuousLoop
  );

  const sourceOverrideActiveRef = useRef<boolean>(
    initialContextResolution.sourceOverrideActive
  );
  const boxContextOverrideActiveRef = useRef<boolean>(
    initialContextResolution.boxContextOverrideActive
  );
  const savedBaselinePrefsRef = useRef<QuickReviewPreferences>({
    ...DEFAULT_QUICK_REVIEW_PREFERENCES,
  });
  const manualContextOverridesRef = useRef<
    Partial<Pick<QuickReviewPreferences, ContextualBoxEntryField>>
  >({});
  const lastResolvedRouteKeyRef = useRef<string>(
    `${routeBoxParam ?? ""}|${routeSourceParam ?? ""}`
  );
  const appSettingsRef = useRef<AppSettings | null>(null);
  const latestPrefsRef = useRef<QuickReviewPreferences>({
    ...initialContextResolution.effectivePreferences,
  });
  const latestAudioRef = useRef<QuickReviewAudioSettings>(
    resolveQuickReviewAudioSettings(DEFAULT_QUICK_REVIEW_AUDIO)
  );
  const fromCardInputRef = useRef<string>("1");
  const toCardInputRef = useRef<string>("1");
  const customAmountInputRef = useRef<string>(
    String(DEFAULT_QUICK_REVIEW_PREFERENCES.customAmount)
  );
  const customDurationInputRef = useRef<string>(
    String(DEFAULT_QUICK_REVIEW_PREFERENCES.durationSeconds)
  );
  const maxCardNumberRef = useRef<number>(0);
  const selectionModeRef = useRef<"count" | "range">(
    DEFAULT_QUICK_REVIEW_PREFERENCES.selectionMode
  );
  const amountModeRef = useRef<"all" | "custom">("all");
  const periodicPauseInputRef = useRef<string>(
    String(DEFAULT_QUICK_REVIEW_PREFERENCES.periodicPauseInterval)
  );
  const autoContinueSecondsInputRef = useRef<string>(
    String(DEFAULT_QUICK_REVIEW_PREFERENCES.periodicPauseAutoContinueSeconds)
  );
  const periodicPauseEnabledRef = useRef<boolean>(
    DEFAULT_QUICK_REVIEW_PREFERENCES.periodicPauseEnabled
  );
  const isCustomPeriodicPauseRef = useRef<boolean>(
    DEFAULT_QUICK_REVIEW_PREFERENCES.isCustomPeriodicPause
  );
  const userUidRef = useRef<string | undefined>(user?.uid);

  useEffect(() => {
    userUidRef.current = user?.uid;
  }, [user?.uid]);

  useEffect(() => {
    selectionModeRef.current = selectionMode;
  }, [selectionMode]);

  useEffect(() => {
    amountModeRef.current = amountMode;
  }, [amountMode]);

  useEffect(() => {
    periodicPauseEnabledRef.current = periodicPauseEnabled;
  }, [periodicPauseEnabled]);

  useEffect(() => {
    isCustomPeriodicPauseRef.current = isCustomPeriodicPause;
  }, [isCustomPeriodicPause]);

  useEffect(() => {
    try {
      const storedLastRead =
        localStorage.getItem("quick_review_last_read_card_id") ||
        localStorage.getItem("last_read_card_id");
      if (storedLastRead) {
        setLastReadCardId(storedLastRead);
      }
      const existingSession =
        SessionPreferencesService.loadActiveQuickReviewSession();
      setActiveQuickReviewSession(existingSession);
    } catch (e) {
      console.warn("Storage access warning:", e);
    }
  }, []);

  // Load personal uploaded checkpoint music tracks from local IndexedDB & subscribe to preview state
  useEffect(() => {
    let active = true;
    CheckpointMusicStorage.listTracks()
      .then((tracks) => {
        if (active) setUploadedMusicTracks(tracks);
      })
      .catch(() => {});

    const unsubscribe = CheckpointMusicPlayer.subscribe((snap) => {
      setPreviewingMusicTrackId(snap.mode === "preview" ? snap.trackId : null);
    });

    return () => {
      active = false;
      unsubscribe();
      if (CheckpointMusicPlayer.isPreviewing()) {
        CheckpointMusicPlayer.stop();
      }
    };
  }, []);

  useEffect(() => {
    const nextRouteKey = `${routeBoxParam ?? ""}|${routeSourceParam ?? ""}`;
    if (lastResolvedRouteKeyRef.current !== nextRouteKey) {
      lastResolvedRouteKeyRef.current = nextRouteKey;
      manualContextOverridesRef.current = {};
      const nextContext = resolveQuickReviewSetupContext(
        savedBaselinePrefsRef.current,
        routeBoxParam,
        routeSourceParam
      );
      sourceOverrideActiveRef.current = nextContext.sourceOverrideActive;
      boxContextOverrideActiveRef.current = nextContext.boxContextOverrideActive;
    }
    if (!authLoading) {
      loadData();
    }
  }, [authLoading, user?.uid, routeBoxParam, routeSourceParam]);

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
        !SessionPreferencesService.hasPendingSync("quickReview", user?.uid)
      ) {
        loadData({ silent: true });
      }
    };
    window.addEventListener("leitner-data-sync", handleSync);
    return () => {
      window.removeEventListener("leitner-data-sync", handleSync);
    };
  }, [authLoading, user?.uid, routeBoxParam, routeSourceParam]);

  useEffect(() => {
    return () => {
      const commitOnUnmount = (patch: Partial<QuickReviewPreferences>) => {
        const merged = mergeQuickReviewPreferenceUpdate({
          currentEffective: latestPrefsRef.current,
          savedBaseline: savedBaselinePrefsRef.current,
          patch,
          boxContextOverrideActive: boxContextOverrideActiveRef.current,
          sourceOverrideActive: sourceOverrideActiveRef.current,
        });
        latestPrefsRef.current = merged.nextEffective;
        savedBaselinePrefsRef.current = merged.nextSavedBaseline;
        if (merged.shouldPersistGlobal) {
          SessionPreferencesService.persistQuickReviewPreferences(
            merged.nextSavedBaseline,
            latestAudioRef.current,
            appSettingsRef.current,
            userUidRef.current
          ).catch(() => {});
        }
      };

      if (!boxContextOverrideActiveRef.current) {
        if (selectionModeRef.current === "range") {
          const check = validateCardRange(
            fromCardInputRef.current,
            toCardInputRef.current,
            maxCardNumberRef.current
          );
          if (
            check.isValid &&
            check.from !== null &&
            check.to !== null &&
            (check.from !== latestPrefsRef.current.fromCard ||
              check.to !== latestPrefsRef.current.toCard)
          ) {
            commitOnUnmount({
              fromCard: check.from,
              toCard: check.to,
              rangeCustomized: true,
            });
          }
        } else if (
          selectionModeRef.current === "count" &&
          amountModeRef.current === "custom"
        ) {
          const countCheck = validatePositiveWholeNumber(
            customAmountInputRef.current
          );
          if (
            countCheck.isValid &&
            countCheck.value !== null &&
            countCheck.value !== latestPrefsRef.current.customAmount
          ) {
            commitOnUnmount({
              amountMode: "custom",
              customAmount: countCheck.value,
            });
          }
        }
      }

      if (periodicPauseEnabledRef.current && isCustomPeriodicPauseRef.current) {
        const ppCheck = validatePeriodicPauseInterval(
          periodicPauseInputRef.current
        );
        if (
          ppCheck.isValid &&
          ppCheck.value !== null &&
          ppCheck.value !== latestPrefsRef.current.periodicPauseInterval
        ) {
          commitOnUnmount({
            periodicPauseInterval: ppCheck.value,
            isCustomPeriodicPause: true,
          });
        }
      }
      SessionPreferencesService.flushQuickReviewPreferences().catch(() => {});
    };
  }, []);

  const normalizeLegacyAmountPreferences = (
    prefs: QuickReviewPreferences
  ): QuickReviewPreferences => {
    const resolvedAmountMode: "all" | "custom" =
      prefs.amountMode === "all" ? "all" : "custom";
    const resolvedCustomAmount =
      prefs.amountMode === "10"
        ? 10
        : prefs.amountMode === "20"
        ? 20
        : prefs.amountMode === "30"
        ? 30
        : prefs.customAmount;

    return {
      ...prefs,
      amountMode: resolvedAmountMode,
      customAmount: resolvedCustomAmount,
      playbackMode: "auto",
    };
  };

  const applyResolvedPreferences = (
    effectivePrefs: QuickReviewPreferences,
    savedBaselinePrefs: QuickReviewPreferences,
    audio: QuickReviewAudioSettings,
    options?: { preserveRangeInputs?: boolean }
  ) => {
    const normalizedEffective = normalizeLegacyAmountPreferences(effectivePrefs);
    const normalizedBaseline =
      normalizeLegacyAmountPreferences(savedBaselinePrefs);

    latestPrefsRef.current = normalizedEffective;
    savedBaselinePrefsRef.current = normalizedBaseline;
    latestAudioRef.current = audio;

    setSource(normalizedEffective.source);
    setDueDateFilter(normalizedEffective.dueDateFilter);
    setStarredFilter(normalizedEffective.starredFilter);
    setSelectionMode(normalizedEffective.selectionMode);
    setAmountMode(
      normalizedEffective.amountMode === "all" ? "all" : "custom"
    );
    setCustomAmount(normalizedEffective.customAmount);
    if (!options?.preserveRangeInputs) {
      const nextCustomStr = String(normalizedEffective.customAmount);
      customAmountInputRef.current = nextCustomStr;
      setCustomAmountInput(nextCustomStr);

      const nextFromStr = String(normalizedEffective.fromCard);
      const nextToStr = String(normalizedEffective.toCard);
      fromCardInputRef.current = nextFromStr;
      toCardInputRef.current = nextToStr;
      setFromCard(nextFromStr);
      setToCard(nextToStr);

      const nextDurStr = String(normalizedEffective.durationSeconds);
      customDurationInputRef.current = nextDurStr;
      setCustomDurationInput(nextDurStr);

      const nextIntervalStr = String(
        normalizedEffective.periodicPauseInterval
      );
      periodicPauseInputRef.current = nextIntervalStr;
      setPeriodicPauseInput(nextIntervalStr);

      const nextAutoContSecStr = String(
        normalizeAutoContinueSeconds(
          normalizedEffective.periodicPauseAutoContinueSeconds
        )
      );
      autoContinueSecondsInputRef.current = nextAutoContSecStr;
      setAutoContinueSecondsInput(nextAutoContSecStr);
    }
    setDirection(normalizedEffective.direction);
    setFrontMode(normalizedEffective.frontMode);
    setDurationSeconds(normalizedEffective.durationSeconds);
    setIsCustomDuration(normalizedEffective.isCustomDuration);
    const resolvedAudio = resolveQuickReviewAudioSettings(audio);
    latestAudioRef.current = resolvedAudio;
    setAudioSettings(resolvedAudio);
    setAudioIntervalSeconds(resolvedAudio.intervalSeconds ?? 1);
    setIsCustomAudioInterval(normalizedEffective.isCustomAudioInterval);
    setCardTransitionSoundEnabled(
      Boolean(normalizedEffective.cardTransitionSoundEnabled)
    );
    setCardTransitionSound(
      normalizeCardTransitionSound(normalizedEffective.cardTransitionSound)
    );
    setKeepScreenAwake(normalizedEffective.keepScreenAwake);
    setBackgroundPlayback(normalizedEffective.backgroundPlayback);
    setPeriodicPauseEnabled(normalizedEffective.periodicPauseEnabled);
    setPeriodicPauseInterval(normalizedEffective.periodicPauseInterval);
    setIsCustomPeriodicPause(normalizedEffective.isCustomPeriodicPause);
    setPeriodicPauseSoundEnabled(
      normalizedEffective.periodicPauseSoundEnabled ?? true
    );
    setPeriodicPauseAutoContinue(
      normalizedEffective.periodicPauseAutoContinue ?? true
    );
    setPeriodicPauseAutoContinueSeconds(
      normalizeAutoContinueSeconds(
        normalizedEffective.periodicPauseAutoContinueSeconds
      )
    );
    setCheckpointMusicEnabled(
      Boolean(normalizedEffective.checkpointMusicEnabled)
    );
    setCheckpointMusicTrackId(
      normalizeCheckpointMusicTrackId(
        normalizedEffective.checkpointMusicTrackId
      )
    );
    setContinuousLoop(Boolean(normalizedEffective.continuousLoop));
  };

  const loadData = async (options?: { silent?: boolean }) => {
    if (!options?.silent) {
      setLoading(true);
    }
    try {
      const [allCards, allStates] = await Promise.all([
        flashcardRepo.getAll(),
        leitnerRepo.getAll(),
      ]);
      const map = new Map<string, LeitnerState>();
      allStates.forEach((s) => map.set(s.cardId, s));

      setCards(allCards);
      setStates(map);

      const loadedMaxCardNum = allCards.reduce(
        (max, c, idx) => Math.max(max, c.cardNumber || idx + 1),
        allCards.length
      );
      maxCardNumberRef.current = loadedMaxCardNum;

      const loaded = await SessionPreferencesService.loadQuickReviewPreferences(
        loadedMaxCardNum,
        user?.uid
      );
      appSettingsRef.current = loaded.appSettings;

      const resolved = resolveQuickReviewSetupContext(
        loaded.preferences,
        routeBoxParam,
        routeSourceParam
      );

      let effectiveToApply = resolved.effectivePreferences;
      if (options?.silent) {
        if (boxContextOverrideActiveRef.current) {
          effectiveToApply = {
            ...resolved.effectivePreferences,
            ...manualContextOverridesRef.current,
          };
        } else if (sourceOverrideActiveRef.current) {
          effectiveToApply = {
            ...resolved.savedBaselinePreferences,
            source: latestPrefsRef.current.source,
          };
        } else {
          effectiveToApply = resolved.savedBaselinePreferences;
        }
      } else {
        manualContextOverridesRef.current = {};
        sourceOverrideActiveRef.current = resolved.sourceOverrideActive;
        boxContextOverrideActiveRef.current = resolved.boxContextOverrideActive;
      }

      applyResolvedPreferences(
        effectiveToApply,
        resolved.savedBaselinePreferences,
        loaded.audioSettings,
        { preserveRangeInputs: Boolean(options?.silent) }
      );
    } catch (err) {
      console.error(err);
    } finally {
      if (!options?.silent) {
        setLoading(false);
      }
    }
  };

  const updateQuickReviewPrefs = (
    patch: Partial<QuickReviewPreferences>,
    options?: {
      audioPatch?: Partial<QuickReviewAudioSettings>;
      sourceExplicitlyChanged?: boolean;
      debounceMs?: number;
      skipFromInputSync?: boolean;
      skipToInputSync?: boolean;
      skipCustomAmountInputSync?: boolean;
      skipCustomDurationInputSync?: boolean;
      skipPeriodicPauseInputSync?: boolean;
      skipAutoContinueSecondsInputSync?: boolean;
    }
  ) => {
    const merged = mergeQuickReviewPreferenceUpdate({
      currentEffective: latestPrefsRef.current,
      savedBaseline: savedBaselinePrefsRef.current,
      patch,
      boxContextOverrideActive: boxContextOverrideActiveRef.current,
      sourceOverrideActive: sourceOverrideActiveRef.current,
      sourceExplicitlyChanged: options?.sourceExplicitlyChanged,
    });

    sourceOverrideActiveRef.current = merged.nextSourceOverrideActive;
    if (
      boxContextOverrideActiveRef.current &&
      Object.keys(merged.contextualPatch).length > 0
    ) {
      manualContextOverridesRef.current = {
        ...manualContextOverridesRef.current,
        ...merged.contextualPatch,
      };
    }

    const nextAudio: QuickReviewAudioSettings = options?.audioPatch
      ? resolveQuickReviewAudioSettings({
          ...latestAudioRef.current,
          ...options.audioPatch,
        })
      : latestAudioRef.current;

    latestPrefsRef.current = merged.nextEffective;
    savedBaselinePrefsRef.current = merged.nextSavedBaseline;
    latestAudioRef.current = nextAudio;

    if (patch.source !== undefined) setSource(patch.source);
    if (patch.dueDateFilter !== undefined)
      setDueDateFilter(patch.dueDateFilter);
    if (patch.starredFilter !== undefined)
      setStarredFilter(patch.starredFilter);
    if (patch.selectionMode !== undefined)
      setSelectionMode(patch.selectionMode);
    if (patch.amountMode !== undefined) {
      setAmountMode(patch.amountMode === "all" ? "all" : "custom");
    }
    if (patch.customAmount !== undefined) {
      setCustomAmount(patch.customAmount);
      if (!options?.skipCustomAmountInputSync) {
        const nextStr = String(patch.customAmount);
        customAmountInputRef.current = nextStr;
        setCustomAmountInput(nextStr);
      }
    }
    if (patch.fromCard !== undefined && !options?.skipFromInputSync) {
      const nextFromStr = String(patch.fromCard);
      fromCardInputRef.current = nextFromStr;
      setFromCard(nextFromStr);
    }
    if (patch.toCard !== undefined && !options?.skipToInputSync) {
      const nextToStr = String(patch.toCard);
      toCardInputRef.current = nextToStr;
      setToCard(nextToStr);
    }
    if (patch.direction !== undefined) setDirection(patch.direction);
    if (patch.frontMode !== undefined) setFrontMode(patch.frontMode);
    if (patch.durationSeconds !== undefined) {
      setDurationSeconds(patch.durationSeconds);
      if (!options?.skipCustomDurationInputSync) {
        const nextDurStr = String(patch.durationSeconds);
        customDurationInputRef.current = nextDurStr;
        setCustomDurationInput(nextDurStr);
      }
    }
    if (patch.isCustomDuration !== undefined) {
      setIsCustomDuration(patch.isCustomDuration);
    }
    if (patch.isCustomAudioInterval !== undefined) {
      setIsCustomAudioInterval(patch.isCustomAudioInterval);
    }
    if (patch.cardTransitionSoundEnabled !== undefined) {
      setCardTransitionSoundEnabled(patch.cardTransitionSoundEnabled);
    }
    if (patch.cardTransitionSound !== undefined) {
      setCardTransitionSound(
        normalizeCardTransitionSound(patch.cardTransitionSound)
      );
    }
    if (patch.keepScreenAwake !== undefined) {
      setKeepScreenAwake(patch.keepScreenAwake);
    }
    if (patch.backgroundPlayback !== undefined) {
      setBackgroundPlayback(patch.backgroundPlayback);
    }
    if (patch.periodicPauseEnabled !== undefined) {
      setPeriodicPauseEnabled(patch.periodicPauseEnabled);
    }
    if (patch.periodicPauseInterval !== undefined) {
      setPeriodicPauseInterval(patch.periodicPauseInterval);
      if (!options?.skipPeriodicPauseInputSync) {
        const nextIntervalStr = String(patch.periodicPauseInterval);
        periodicPauseInputRef.current = nextIntervalStr;
        setPeriodicPauseInput(nextIntervalStr);
      }
    }
    if (patch.isCustomPeriodicPause !== undefined) {
      setIsCustomPeriodicPause(patch.isCustomPeriodicPause);
    }
    if (patch.periodicPauseSoundEnabled !== undefined) {
      setPeriodicPauseSoundEnabled(patch.periodicPauseSoundEnabled);
    }
    if (patch.periodicPauseAutoContinue !== undefined) {
      setPeriodicPauseAutoContinue(patch.periodicPauseAutoContinue);
    }
    if (patch.periodicPauseAutoContinueSeconds !== undefined) {
      const normalizedSec = normalizeAutoContinueSeconds(
        patch.periodicPauseAutoContinueSeconds
      );
      setPeriodicPauseAutoContinueSeconds(normalizedSec);
      if (!options?.skipAutoContinueSecondsInputSync) {
        const nextSecStr = String(normalizedSec);
        autoContinueSecondsInputRef.current = nextSecStr;
        setAutoContinueSecondsInput(nextSecStr);
      }
    }
    if (patch.checkpointMusicEnabled !== undefined) {
      setCheckpointMusicEnabled(patch.checkpointMusicEnabled);
    }
    if (patch.checkpointMusicTrackId !== undefined) {
      setCheckpointMusicTrackId(
        normalizeCheckpointMusicTrackId(patch.checkpointMusicTrackId)
      );
    }
    if (patch.continuousLoop !== undefined) {
      setContinuousLoop(patch.continuousLoop);
    }
    if (options?.audioPatch) {
      setAudioSettings(nextAudio);
      if (options.audioPatch.intervalSeconds !== undefined) {
        setAudioIntervalSeconds(options.audioPatch.intervalSeconds);
      }
    }

    if (merged.shouldPersistGlobal || Boolean(options?.audioPatch)) {
      if (appSettingsRef.current) {
        appSettingsRef.current = {
          ...appSettingsRef.current,
          quickReview: merged.nextSavedBaseline,
          quickReviewAudio: nextAudio,
        };
      }

      SessionPreferencesService.persistQuickReviewPreferences(
        merged.nextSavedBaseline,
        nextAudio,
        appSettingsRef.current,
        user?.uid,
        undefined,
        { debounceMs: options?.debounceMs ?? 0 }
      ).catch(console.error);
    }
  };

  const updateKeepScreenAwake = (val: boolean) => {
    updateQuickReviewPrefs({ keepScreenAwake: val });
  };

  const updateBackgroundPlayback = (val: boolean) => {
    updateQuickReviewPrefs({ backgroundPlayback: val });
  };

  const updatePeriodicPauseEnabled = (val: boolean) => {
    if (!val && CheckpointMusicPlayer.isPreviewing()) {
      CheckpointMusicPlayer.stop();
    }
    updateQuickReviewPrefs({ periodicPauseEnabled: val });
  };

  const updatePeriodicPauseSoundEnabled = (val: boolean) => {
    updateQuickReviewPrefs({ periodicPauseSoundEnabled: val });
  };

  const updatePeriodicPauseAutoContinue = (val: boolean) => {
    updateQuickReviewPrefs({ periodicPauseAutoContinue: val });
  };

  const updateCheckpointMusicEnabled = (val: boolean) => {
    if (!val && CheckpointMusicPlayer.isPreviewing()) {
      CheckpointMusicPlayer.stop();
    }
    updateQuickReviewPrefs({ checkpointMusicEnabled: val });
  };

  const updateCheckpointMusicTrackId = (trackId: string) => {
    const normalized = normalizeCheckpointMusicTrackId(trackId);
    if (
      CheckpointMusicPlayer.isPreviewing() &&
      CheckpointMusicPlayer.getState().trackId !== normalized
    ) {
      CheckpointMusicPlayer.stop();
    }
    updateQuickReviewPrefs({ checkpointMusicTrackId: normalized });
  };

  const formatMusicUploadError = (err: CheckpointMusicUploadError): string => {
    switch (err.code) {
      case "file_too_large":
        return t.quickReview.checkpointMusicErrorTooLarge.replace(
          "{name}",
          err.fileName
        );
      case "quota_exceeded":
        return t.quickReview.checkpointMusicErrorQuotaExceeded;
      case "storage_error":
        return t.quickReview.checkpointMusicErrorStorage.replace(
          "{name}",
          err.fileName
        );
      case "unsupported_format":
      default:
        return t.quickReview.checkpointMusicErrorUnsupported.replace(
          "{name}",
          err.fileName
        );
    }
  };

  const handleUploadCheckpointMusicFiles = async (files: File[]) => {
    if (files.length === 0) return;
    setIsUploadingMusic(true);
    setMusicUploadErrors([]);
    try {
      const result = await CheckpointMusicStorage.saveFiles(files);
      if (result.added.length > 0) {
        const refreshed = await CheckpointMusicStorage.listTracks();
        setUploadedMusicTracks(refreshed);
        // Preserve Shuffle if currently active; otherwise select the newly uploaded track
        if (
          latestPrefsRef.current.checkpointMusicTrackId !==
          CHECKPOINT_MUSIC_SHUFFLE_ID
        ) {
          updateCheckpointMusicTrackId(result.added[result.added.length - 1].id);
        }
      }
      if (result.errors.length > 0) {
        setMusicUploadErrors(result.errors.map(formatMusicUploadError));
      }
    } finally {
      setIsUploadingMusic(false);
    }
  };

  const handleTogglePreviewCheckpointMusic = (trackId: string) => {
    void CheckpointMusicPlayer.togglePreview(trackId);
  };

  const handleDeleteUploadedMusicTrack = async (trackId: string) => {
    if (CheckpointMusicPlayer.isPreviewing(trackId)) {
      CheckpointMusicPlayer.stop();
    }
    await CheckpointMusicStorage.deleteTrack(trackId);
    const refreshed = await CheckpointMusicStorage.listTracks();
    setUploadedMusicTracks(refreshed);
    if (checkpointMusicTrackId === trackId) {
      updateCheckpointMusicTrackId(DEFAULT_CHECKPOINT_MUSIC_ID);
    }
  };

  const updateContinuousLoop = (val: boolean) => {
    updateQuickReviewPrefs({ continuousLoop: val });
  };

  const updateCardTransitionSoundEnabled = (val: boolean) => {
    updateQuickReviewPrefs({ cardTransitionSoundEnabled: val });
  };

  const updateCardTransitionSound = (val: CardTransitionSoundId) => {
    updateQuickReviewPrefs({
      cardTransitionSound: normalizeCardTransitionSound(val),
    });
  };

  const handlePreviewCardTransitionSound = () => {
    void CardTransitionSoundPlayer.preview(cardTransitionSound);
  };

  const commitValidCustomAmountIfChanged = (raw: string) => {
    const res = validatePositiveWholeNumber(raw);
    if (!res.isValid || res.value === null) return;
    if (
      res.value !== latestPrefsRef.current.customAmount ||
      latestPrefsRef.current.amountMode !== "custom"
    ) {
      updateQuickReviewPrefs(
        { customAmount: res.value, amountMode: "custom" },
        { skipCustomAmountInputSync: true }
      );
    }
  };

  const commitValidCustomDurationIfChanged = (raw: string) => {
    const res = validatePositiveWholeNumber(raw);
    if (!res.isValid || res.value === null) return;
    if (
      res.value !== latestPrefsRef.current.durationSeconds ||
      !latestPrefsRef.current.isCustomDuration
    ) {
      updateQuickReviewPrefs(
        { durationSeconds: res.value, isCustomDuration: true },
        { skipCustomDurationInputSync: true }
      );
    }
  };

  const commitValidPeriodicPauseIfChanged = (raw: string) => {
    const res = validatePeriodicPauseInterval(raw);
    if (!res.isValid || res.value === null) {
      return;
    }
    if (
      res.value !== latestPrefsRef.current.periodicPauseInterval ||
      !latestPrefsRef.current.isCustomPeriodicPause
    ) {
      updateQuickReviewPrefs(
        {
          periodicPauseInterval: res.value,
          isCustomPeriodicPause: true,
        },
        { skipPeriodicPauseInputSync: true }
      );
    }
  };

  const commitValidAutoContinueSecondsIfChanged = (raw: string) => {
    const res = validateAutoContinueSeconds(raw);
    if (!res.isValid || res.value === null) {
      return;
    }
    if (res.value !== latestPrefsRef.current.periodicPauseAutoContinueSeconds) {
      updateQuickReviewPrefs(
        { periodicPauseAutoContinueSeconds: res.value },
        { skipAutoContinueSecondsInputSync: true }
      );
    }
  };

  const updateAudioSequence = (sequence: AudioSequenceStep[]) => {
    updateQuickReviewPrefs(
      {},
      {
        audioPatch: { sequence },
      }
    );
  };

  const updateAudioInterval = (
    val: number,
    options?: { debounceMs?: number; isCustom?: boolean }
  ) => {
    const clamped = Math.max(0, Math.min(10, val));
    updateQuickReviewPrefs(
      options?.isCustom !== undefined
        ? { isCustomAudioInterval: options.isCustom }
        : {},
      {
        audioPatch: { intervalSeconds: clamped },
        debounceMs: options?.debounceMs ?? 0,
      }
    );
  };

  // Assign stable, sequential card numbers (#1..#N) sorted chronologically by createdAt
  const numberedCards = useMemo(() => {
    const sorted = [...cards].sort((a, b) => {
      const timeA = new Date(a.createdAt).getTime() || 0;
      const timeB = new Date(b.createdAt).getTime() || 0;
      if (timeA !== timeB) return timeA - timeB;
      return a.id.localeCompare(b.id);
    });
    return sorted.map((card, idx) => ({
      ...card,
      cardNumber: card.cardNumber || idx + 1,
    }));
  }, [cards]);

  const totalCardCount = numberedCards.length;

  const maxCardNumber = useMemo(
    () =>
      numberedCards.reduce(
        (max, card) => Math.max(max, card.cardNumber),
        numberedCards.length
      ),
    [numberedCards]
  );

  useEffect(() => {
    maxCardNumberRef.current = maxCardNumber;
  }, [maxCardNumber]);

  const commitValidRangeIfChanged = (fromRaw: string, toRaw: string) => {
    const res = validateCardRange(fromRaw, toRaw, maxCardNumberRef.current);
    if (!res.isValid || res.from === null || res.to === null) {
      return;
    }
    if (
      res.from !== latestPrefsRef.current.fromCard ||
      res.to !== latestPrefsRef.current.toCard ||
      !latestPrefsRef.current.rangeCustomized
    ) {
      updateQuickReviewPrefs(
        {
          fromCard: res.from,
          toCard: res.to,
          rangeCustomized: true,
        },
        { skipFromInputSync: true, skipToInputSync: true }
      );
    }
  };

  // Identify last-read card if present in the library
  const lastReadCard = useMemo(() => {
    if (!lastReadCardId) return null;
    return numberedCards.find((c) => c.id === lastReadCardId) || null;
  }, [lastReadCardId, numberedCards]);

  // Starred counts for the 3 filter options
  const starredCounts = useMemo(() => {
    const today = getLocalToday();
    let all = 0;
    let dueToday = 0;
    let dueAndSeenToday = 0;

    for (const card of numberedCards) {
      if (isCardStarred(card)) {
        all++;
        const state = states.get(card.id);
        const cardDue = state ? isDue(state.nextReviewDate, today) : false;
        if (cardDue) {
          dueToday++;
          if (card.lastSeenDate === today) {
            dueAndSeenToday++;
          }
        }
      }
    }

    return { all, dueToday, dueAndSeenToday };
  }, [numberedCards, states]);

  // Filter numbered cards by Source AND DueDateFilter
  const sourceCards = useMemo(() => {
    const today = getLocalToday();
    return numberedCards.filter((card) => {
      const state = states.get(card.id);
      const starLevel = card.stars ?? card.star ?? 0;
      const cardStarred = isCardStarred(card);

      let matchesSource = false;
      if (source === "all") {
        matchesSource = true;
      } else if (source === "two_stars") {
        matchesSource = starLevel === 2;
      } else if (source === "starred") {
        if (!cardStarred) {
          matchesSource = false;
        } else if (starredFilter === "all") {
          matchesSource = true;
        } else if (starredFilter === "due_today") {
          matchesSource = state ? isDue(state.nextReviewDate, today) : false;
        } else if (starredFilter === "due_and_seen_today") {
          const isDueToday = state ? isDue(state.nextReviewDate, today) : false;
          const isSeenToday = card.lastSeenDate === today;
          matchesSource = isDueToday && isSeenToday;
        } else {
          matchesSource = true;
        }
      } else {
        matchesSource = state ? state.box === source : false;
      }

      if (!matchesSource) return false;

      if (dueDateFilter === "all") return true;
      if (!state || !state.nextReviewDate) return false;

      const cardNextReview = String(state.nextReviewDate).slice(0, 10);
      if (dueDateFilter === "due_through_today") {
        return cardNextReview <= today;
      }
      if (dueDateFilter === "due_exactly_today") {
        return cardNextReview === today;
      }

      return true;
    });
  }, [numberedCards, states, source, starredFilter, dueDateFilter]);

  const availableCount = sourceCards.length;

  const customAmountValidation = useMemo(() => {
    if (selectionMode !== "count" || amountMode !== "custom") {
      return { isValid: true, value: customAmount };
    }
    return validatePositiveWholeNumber(customAmountInput);
  }, [selectionMode, amountMode, customAmount, customAmountInput]);

  const effectiveCustomAmount =
    selectionMode === "count" &&
    amountMode === "custom" &&
    customAmountValidation.value !== null
      ? customAmountValidation.value
      : customAmount;

  const customDurationValidation = useMemo(() => {
    if (!isCustomDuration) {
      return { isValid: true, value: durationSeconds };
    }
    return validatePositiveWholeNumber(customDurationInput);
  }, [isCustomDuration, durationSeconds, customDurationInput]);

  const effectiveDurationSeconds =
    isCustomDuration && customDurationValidation.value !== null
      ? customDurationValidation.value
      : durationSeconds;

  // Resolved count for count mode
  const resolvedAmount = useMemo(() => {
    if (amountMode === "all") return availableCount;
    return Math.min(effectiveCustomAmount, availableCount);
  }, [amountMode, availableCount, effectiveCustomAmount]);

  // Range validation (pure — never mutates raw fromCard / toCard strings)
  const rangeValidation = useMemo(() => {
    if (selectionMode !== "range") {
      return {
        isValid: true,
        from: null as number | null,
        to: null as number | null,
        error: null as string | null,
      };
    }

    const result = validateCardRange(fromCard, toCard, maxCardNumber);
    if (result.isValid) {
      return {
        isValid: true,
        from: result.from,
        to: result.to,
        error: null as string | null,
      };
    }

    let error: string;
    switch (result.errorCode) {
      case "from_greater_than_to":
        error = t.quickReview.rangeErrorInvalid;
        break;
      case "out_of_bounds":
        error = t.quickReview.rangeErrorBounds.replace(
          "{max}",
          formatNumber(maxCardNumber)
        );
        break;
      case "no_cards_available":
        error = t.quickReview.rangeErrorNoCards;
        break;
      case "empty":
      case "not_positive_integer":
      default:
        error = t.quickReview.rangeErrorPositiveInteger;
        break;
    }

    return {
      isValid: false,
      from: result.from,
      to: result.to,
      error,
    };
  }, [selectionMode, fromCard, toCard, maxCardNumber, t, formatNumber]);

  const showRangeError =
    selectionMode === "range" &&
    editingRangeField === null &&
    !rangeValidation.isValid;

  const periodicPauseValidation = useMemo(() => {
    if (!periodicPauseEnabled || !isCustomPeriodicPause) {
      return {
        isValid: true,
        value: periodicPauseInterval,
        error: null as string | null,
      };
    }
    const res = validatePeriodicPauseInterval(periodicPauseInput);
    if (res.isValid && res.value !== null) {
      return {
        isValid: true,
        value: res.value,
        error: null as string | null,
      };
    }
    return {
      isValid: false,
      value: null as number | null,
      error: t.quickReview.periodicPauseErrorInvalid,
    };
  }, [
    periodicPauseEnabled,
    isCustomPeriodicPause,
    periodicPauseInterval,
    periodicPauseInput,
    t,
  ]);

  const showPeriodicPauseError =
    periodicPauseEnabled &&
    isCustomPeriodicPause &&
    !editingPeriodicPause &&
    !periodicPauseValidation.isValid;

  const effectivePeriodicPauseInterval =
    periodicPauseEnabled &&
    isCustomPeriodicPause &&
    periodicPauseValidation.value !== null
      ? periodicPauseValidation.value
      : periodicPauseInterval;

  const autoContinueSecondsValidation = useMemo(() => {
    if (!periodicPauseEnabled || !periodicPauseAutoContinue) {
      return {
        isValid: true,
        value: periodicPauseAutoContinueSeconds,
        error: null as string | null,
      };
    }
    const res = validateAutoContinueSeconds(autoContinueSecondsInput);
    if (res.isValid && res.value !== null) {
      return {
        isValid: true,
        value: res.value,
        error: null as string | null,
      };
    }
    return {
      isValid: false,
      value: null as number | null,
      error: t.quickReview.periodicPauseAutoContinueSecondsError,
    };
  }, [
    periodicPauseEnabled,
    periodicPauseAutoContinue,
    periodicPauseAutoContinueSeconds,
    autoContinueSecondsInput,
    t,
  ]);

  const showAutoContinueSecondsError =
    periodicPauseEnabled &&
    periodicPauseAutoContinue &&
    !editingAutoContinueSeconds &&
    !autoContinueSecondsValidation.isValid;

  const effectiveAutoContinueSeconds =
    periodicPauseEnabled &&
    periodicPauseAutoContinue &&
    autoContinueSecondsValidation.value !== null
      ? autoContinueSecondsValidation.value
      : periodicPauseAutoContinueSeconds;

  const effectiveAudioSequence = useMemo(
    () => getEffectiveAudioSequence(audioSettings),
    [audioSettings]
  );

  const audioSequenceValidation = useMemo(
    () => validateAudioSequence(effectiveAudioSequence),
    [effectiveAudioSequence]
  );

  // Calculate the final selected cards (Source + Range/Count + Direction)
  const selectedCards = useMemo(() => {
    let list: Array<Flashcard & { cardNumber: number }> = [];

    if (selectionMode === "range") {
      if (
        !rangeValidation.isValid ||
        rangeValidation.from === null ||
        rangeValidation.to === null
      ) {
        return [];
      }
      const rangeFrom = rangeValidation.from;
      const rangeTo = rangeValidation.to;
      list = sourceCards.filter(
        (c) => c.cardNumber >= rangeFrom && c.cardNumber <= rangeTo
      );
    } else {
      if (amountMode === "custom" && !customAmountValidation.isValid) {
        return [];
      }
      list = [...sourceCards];
    }

    if (direction === "desc") {
      list.sort((a, b) => b.cardNumber - a.cardNumber);
    } else {
      list.sort((a, b) => a.cardNumber - b.cardNumber);
    }

    if (selectionMode === "count") {
      return list.slice(0, resolvedAmount);
    }

    return list;
  }, [
    selectionMode,
    amountMode,
    customAmountValidation.isValid,
    rangeValidation.isValid,
    rangeValidation.from,
    rangeValidation.to,
    sourceCards,
    direction,
    resolvedAmount,
  ]);

  // Cycle a card's star state (☆ -> ★ -> ★★ -> ☆) and persist
  const handleCycleStar = async (
    card: Flashcard & { cardNumber: number },
    e: React.MouseEvent
  ) => {
    e.stopPropagation();
    const currentStars = (card.stars ?? card.star ?? 0) as 0 | 1 | 2;
    const nextStars = ((currentStars + 1) % 3) as 0 | 1 | 2;
    const nextStarred = nextStars > 0;
    const updated: Flashcard = {
      ...card,
      starred: nextStarred,
      stars: nextStars,
      star: nextStars,
      updatedAt: new Date().toISOString(),
    };

    setCards((prev) =>
      prev.map((c) =>
        c.id === card.id
          ? { ...c, starred: nextStarred, stars: nextStars, star: nextStars }
          : c
      )
    );
    await flashcardRepo.save(updated);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("leitner-data-sync"));
    }
  };

  const handlePlayCardAudio = async (card: Flashcard, e: React.MouseEvent) => {
    e.stopPropagation();
    const textToSpeak = (card.canonicalForm || card.term || "").trim();
    if (!textToSpeak) return;
    try {
      await AudioService.speak({
        text: textToSpeak,
        language: "de",
      });
    } catch (err) {
      console.warn("Card preview audio error:", err);
    }
  };

  const handleResumeActiveSession = () => {
    if (!activeQuickReviewSession) return;
    CheckpointMusicPlayer.stop();
    AudioService.unlockAudio();
    PeriodicPauseChimePlayer.unlock();
    CardTransitionSoundPlayer.unlock();
    CheckpointMusicPlayer.unlock();
    const isPausedAtCheckpoint =
      activeQuickReviewSession.periodicPause?.enabled &&
      activeQuickReviewSession.periodicPause.phase === "paused_checkpoint";
    if (
      !isPausedAtCheckpoint &&
      activeQuickReviewSession.backgroundPlayback &&
      activeQuickReviewSession.playbackMode === "auto"
    ) {
      QuickReviewBackgroundAudioEngine.primeOnUserGesture();
    }
    navigate("/quick-review/session");
  };

  const handleDiscardActiveSession = () => {
    SessionPreferencesService.clearActiveQuickReviewSession();
    setActiveQuickReviewSession(null);
  };

  // Continue from last read card without mutating saved Quick Review preferences
  const handleContinueFromLastRead = () => {
    if (!lastReadCard || !audioSequenceValidation.isValid) return;

    if (isCustomDuration) {
      if (!customDurationValidation.isValid) {
        setEditingCustomDuration(false);
        return;
      }
      commitValidCustomDurationIfChanged(customDurationInput);
    }

    if (periodicPauseEnabled && isCustomPeriodicPause) {
      if (!periodicPauseValidation.isValid) {
        setEditingPeriodicPause(false);
        return;
      }
      commitValidPeriodicPauseIfChanged(periodicPauseInput);
    }

    if (periodicPauseEnabled && periodicPauseAutoContinue) {
      if (!autoContinueSecondsValidation.isValid) {
        setEditingAutoContinueSeconds(false);
        return;
      }
      commitValidAutoContinueSecondsIfChanged(autoContinueSecondsInput);
    }

    const matching = sourceCards.filter(
      (c) => c.cardNumber >= lastReadCard.cardNumber
    );
    if (matching.length === 0) {
      alert(t.quickReview.rangeErrorNoCards);
      return;
    }

    SessionPreferencesService.flushQuickReviewPreferences().catch(() => {});

    const selectedIds = matching.map((c) => c.id);

    CheckpointMusicPlayer.stop();
    AudioService.unlockAudio();
    PeriodicPauseChimePlayer.unlock();
    CardTransitionSoundPlayer.unlock();
    CheckpointMusicPlayer.unlock();
    if (backgroundPlayback) {
      QuickReviewBackgroundAudioEngine.primeOnUserGesture();
    }

    const session: QuickReviewSession = {
      cardIds: selectedIds,
      currentIndex: 0,
      playbackMode: "auto",
      durationSeconds: effectiveDurationSeconds,
      isPlaying: true,
      frontMode,
      audioSettings,
      keepScreenAwake,
      backgroundPlayback,
      direction: "asc",
      continuousLoop,
      loopCycle: 1,
      cardTransitionSoundEnabled,
      cardTransitionSound,
      periodicPause: createInitialPeriodicPauseState(
        periodicPauseEnabled,
        effectivePeriodicPauseInterval,
        periodicPauseSoundEnabled,
        periodicPauseAutoContinue,
        {
          autoContinueSeconds: effectiveAutoContinueSeconds,
          musicEnabled: checkpointMusicEnabled,
          musicTrackId: checkpointMusicTrackId,
        }
      ),
    };

    SessionPreferencesService.saveActiveQuickReviewSession(session);
    sessionStorage.setItem(
      "quick_review_audio_settings",
      JSON.stringify(audioSettings)
    );
    sessionStorage.setItem(
      "quick_review_keep_screen_awake",
      JSON.stringify(keepScreenAwake)
    );
    navigate("/quick-review/session");
  };

  const getStarredEmptyMessage = () => {
    if (starredCounts.all === 0 || starredFilter === "all") {
      return t.quickReview.emptyStarredAll;
    }
    if (starredFilter === "due_today" || starredCounts.dueToday === 0) {
      return t.quickReview.emptyStarredDueToday;
    }
    return t.quickReview.emptyStarredDueAndSeenToday;
  };

  const startReviewSession = (mode: "standard" | "light") => {
    if (!audioSequenceValidation.isValid) {
      return;
    }
    if (selectionMode === "range") {
      if (!rangeValidation.isValid) {
        setEditingRangeField(null);
        return;
      }
      commitValidRangeIfChanged(fromCard, toCard);
    } else if (amountMode === "custom") {
      if (!customAmountValidation.isValid) {
        setEditingCustomAmount(false);
        return;
      }
      commitValidCustomAmountIfChanged(customAmountInput);
    }

    if (isCustomDuration) {
      if (!customDurationValidation.isValid) {
        setEditingCustomDuration(false);
        return;
      }
      commitValidCustomDurationIfChanged(customDurationInput);
    }

    if (periodicPauseEnabled && isCustomPeriodicPause) {
      if (!periodicPauseValidation.isValid) {
        setEditingPeriodicPause(false);
        return;
      }
      commitValidPeriodicPauseIfChanged(periodicPauseInput);
    }

    if (periodicPauseEnabled && periodicPauseAutoContinue) {
      if (!autoContinueSecondsValidation.isValid) {
        setEditingAutoContinueSeconds(false);
        return;
      }
      commitValidAutoContinueSecondsIfChanged(autoContinueSecondsInput);
    }

    if (selectedCards.length === 0) {
      if (source === "starred") {
        alert(getStarredEmptyMessage());
      } else if (selectionMode === "range") {
        alert(rangeValidation.error || t.quickReview.rangeErrorNoCards);
      } else {
        alert(t.studySetup.noCardsAlert);
      }
      return;
    }

    SessionPreferencesService.flushQuickReviewPreferences().catch(() => {});

    const selectedIds = selectedCards.map((c) => c.id);

    CheckpointMusicPlayer.stop();
    AudioService.unlockAudio();
    PeriodicPauseChimePlayer.unlock();
    CardTransitionSoundPlayer.unlock();
    CheckpointMusicPlayer.unlock();
    if (backgroundPlayback) {
      QuickReviewBackgroundAudioEngine.primeOnUserGesture();
    }

    const session: QuickReviewSession = {
      cardIds: selectedIds,
      currentIndex: 0,
      playbackMode: "auto",
      durationSeconds: effectiveDurationSeconds,
      isPlaying: true,
      frontMode,
      audioSettings,
      keepScreenAwake,
      backgroundPlayback,
      direction,
      continuousLoop,
      loopCycle: 1,
      cardTransitionSoundEnabled,
      cardTransitionSound,
      periodicPause: createInitialPeriodicPauseState(
        periodicPauseEnabled,
        effectivePeriodicPauseInterval,
        periodicPauseSoundEnabled,
        periodicPauseAutoContinue,
        {
          autoContinueSeconds: effectiveAutoContinueSeconds,
          musicEnabled: checkpointMusicEnabled,
          musicTrackId: checkpointMusicTrackId,
        }
      ),
      ...(mode === "light" ? { isLightReview: true } : {}),
    };

    SessionPreferencesService.saveActiveQuickReviewSession(session);
    sessionStorage.setItem(
      "quick_review_audio_settings",
      JSON.stringify(audioSettings)
    );
    sessionStorage.setItem(
      "quick_review_keep_screen_awake",
      JSON.stringify(keepScreenAwake)
    );
    navigate("/quick-review/session");
  };

  const handleStart = () => startReviewSession("standard");
  const handleStartLightReview = () => startReviewSession("light");

  const renderStarIcon = (stars: number = 0) => {
    if (stars === 1) {
      return (
        <span
          className="material-symbols-outlined text-[17px] text-amber-400 font-bold"
          style={{ fontVariationSettings: "'FILL' 1" }}
        >
          star
        </span>
      );
    }
    if (stars === 2) {
      return (
        <span className="flex items-center -space-x-1.5 text-amber-400">
          <span
            className="material-symbols-outlined text-[14px] font-bold"
            style={{ fontVariationSettings: "'FILL' 1" }}
          >
            star
          </span>
          <span
            className="material-symbols-outlined text-[14px] font-bold"
            style={{ fontVariationSettings: "'FILL' 1" }}
          >
            star
          </span>
        </span>
      );
    }
    return (
      <span className="material-symbols-outlined text-[17px] text-slate-400 dark:text-[#68728F] hover:text-amber-400 transition-colors">
        star
      </span>
    );
  };

  const renderToggle = (
    checked: boolean,
    onChange: () => void,
    ariaLabel: string
  ) => (
    <button
      type="button"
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

  const handleSelectSetupTab = (tab: SessionSetupTabMode) => {
    if (tab === "quick-review") return;
    if (selectionMode === "count" && amountMode === "custom") {
      commitValidCustomAmountIfChanged(customAmountInputRef.current);
    }
    if (isCustomDuration) {
      commitValidCustomDurationIfChanged(customDurationInputRef.current);
    }
    SessionPreferencesService.flushQuickReviewPreferences().catch(() => {});
    const targetUrl = buildStudySetupTargetUrl({
      rawBoxParam: searchParams.get("box"),
      rawSourceParam: searchParams.get("source"),
      sourceOverrideActive: sourceOverrideActiveRef.current,
      source,
    });
    navigate(targetUrl, { replace: true });
  };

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
    selectedCards.length === 0 ||
    !audioSequenceValidation.isValid ||
    (selectionMode === "range" && !rangeValidation.isValid) ||
    (selectionMode === "count" &&
      amountMode === "custom" &&
      !customAmountValidation.isValid) ||
    (isCustomDuration && !customDurationValidation.isValid) ||
    (periodicPauseEnabled &&
      isCustomPeriodicPause &&
      !periodicPauseValidation.isValid) ||
    (periodicPauseEnabled &&
      periodicPauseAutoContinue &&
      !autoContinueSecondsValidation.isValid);

  return (
    <div
      className={`min-h-screen bg-[#F7F8FC] dark:bg-[#0D101B] text-[#15192C] dark:text-[#F4F6FF] antialiased flex justify-center transition-colors duration-200 ${
        isRTL ? "font-body-fa" : "font-sans"
      }`}
    >
      <div className="w-full max-w-[430px] min-h-screen flex flex-col justify-between relative">
        {/* Compact Top Header */}
        <header className="h-[52px] px-3.5 flex items-center justify-between bg-[#F7F8FC]/90 dark:bg-[#0D101B]/90 backdrop-blur-md border-b border-slate-200/70 dark:border-[#242B42] sticky top-0 z-20">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-[11px] bg-[#ECE9FF] dark:bg-[#2F2466] text-[#5B4AF4] dark:text-[#A394FF] flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[18px]">
                bolt
              </span>
            </div>
            <h1
              className={`text-[15px] font-extrabold text-[#15192C] dark:text-white truncate ${
                isRTL ? "font-card-title-fa" : "font-sans"
              }`}
            >
              {t.quickReview.setupTitle}
            </h1>
          </div>
          <button
            type="button"
            onClick={() => {
              if (SessionPreferencesService.loadActiveQuickReviewSession()) {
                navigate("/quick-review/session");
              } else {
                navigate("/");
              }
            }}
            aria-label={t.common.close}
            className="w-8.5 h-8.5 flex items-center justify-center rounded-[11px] bg-white dark:bg-[#191E30] border border-slate-200/80 dark:border-[#2E3650] text-slate-500 dark:text-[#9CA4BC] hover:text-[#15192C] dark:hover:text-white transition-colors active:scale-95 cursor-pointer shrink-0"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </header>

        {/* Top Study / Quick Review Tabs */}
        <SessionSetupTabs
          activeTab="quick-review"
          onSelectTab={handleSelectSetupTab}
        />

        <main className="flex-1 px-3.5 pt-2 pb-28 flex flex-col gap-3">
          {/* Unfinished Quick Review Session Resume Banner */}
          {activeQuickReviewSession &&
            activeQuickReviewSession.cardIds.length > 0 && (
              <section className="rounded-[18px] bg-white dark:bg-[#1A1F31] p-3 border border-[#635BFF]/30 dark:border-[#6A5AE0]/45 shadow-[0_4px_14px_rgba(99,91,255,0.08)] flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8.5 h-8.5 rounded-[11px] bg-[#ECE9FF] dark:bg-[#2F2466] text-[#5B4AF4] dark:text-[#A394FF] flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined text-[18px]">
                      {activeQuickReviewSession.periodicPause?.phase ===
                      "paused_checkpoint"
                        ? "pause_circle"
                        : "play_circle"}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11.5px] font-extrabold text-[#15192C] dark:text-white block truncate">
                      {t.quickReview.unfinishedSessionTitle}
                    </span>
                    <p className="text-[10.5px] text-slate-500 dark:text-[#9CA4BC] font-medium truncate">
                      {activeQuickReviewSession.periodicPause?.phase ===
                      "paused_checkpoint"
                        ? t.quickReview.unfinishedSessionPausedAt
                            .replace(
                              "{done}",
                              formatNumber(
                                activeQuickReviewSession.periodicPause
                                  .completedUniqueCount
                              )
                            )
                            .replace(
                              "{total}",
                              formatNumber(
                                activeQuickReviewSession.cardIds.length
                              )
                            )
                        : t.quickReview.unfinishedSessionProgress
                            .replace(
                              "{current}",
                              formatNumber(
                                activeQuickReviewSession.currentIndex + 1
                              )
                            )
                            .replace(
                              "{total}",
                              formatNumber(
                                activeQuickReviewSession.cardIds.length
                              )
                            )}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={handleResumeActiveSession}
                    className="px-3 h-8 rounded-[10px] bg-[#635BFF] dark:bg-[#6A5AE0] text-white text-[11px] font-bold shadow-xs hover:bg-[#5249F5] active:scale-95 transition cursor-pointer flex items-center gap-1"
                  >
                    <span>{t.quickReview.resumeSessionButton}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDiscardActiveSession}
                    aria-label={t.quickReview.discardSessionTitle}
                    title={t.quickReview.discardSessionTitle}
                    className="w-7.5 h-7.5 rounded-[10px] flex items-center justify-center text-slate-400 dark:text-[#8E96B0] hover:text-rose-500 hover:bg-slate-100 dark:hover:bg-[#252B40] transition cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[16px]">
                      close
                    </span>
                  </button>
                </div>
              </section>
            )}

          {/* Last Read Card Section */}
          {lastReadCard && (
            <section className="rounded-[18px] bg-white dark:bg-[#1A1F31] p-3 border border-slate-200/90 dark:border-[#2E354E] shadow-[0_4px_14px_rgba(15,23,42,0.03)] flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8.5 h-8.5 rounded-[11px] bg-amber-50 dark:bg-[#3D3022] text-amber-500 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[18px]">
                    history
                  </span>
                </div>
                <div className="min-w-0">
                  <span className="text-[10.5px] text-slate-500 dark:text-[#9CA4BC] font-medium block">
                    {t.quickReview.lastReadCard}
                  </span>
                  <p className="text-[12px] font-extrabold text-[#15192C] dark:text-white truncate">
                    <span className="font-sans text-[#635BFF] dark:text-[#A394FF] ml-1 tabular-nums">
                      #{formatNumber(lastReadCard.cardNumber)}
                    </span>
                    <span className="font-sans ml-1">
                      ({lastReadCard.canonicalForm || lastReadCard.term})
                    </span>
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleContinueFromLastRead}
                className="px-3 h-8 rounded-[10px] bg-[#635BFF] dark:bg-[#6A5AE0] text-white text-[11px] font-bold shadow-xs hover:bg-[#5249F5] active:scale-95 transition cursor-pointer shrink-0 flex items-center gap-1"
              >
                <span>{t.quickReview.continueFromLastRead}</span>
                <span
                  className={`material-symbols-outlined text-[14px] transform ${
                    isRTL ? "rotate-180" : ""
                  }`}
                >
                  arrow_forward
                </span>
              </button>
            </section>
          )}

          {/* Card 1: Card Source & Due Date Filter */}
          <section className="rounded-[20px] bg-white dark:bg-[#1A1F31] border border-slate-200/90 dark:border-[#2E354E] p-3.5 shadow-[0_4px_14px_rgba(15,23,42,0.03)] dark:shadow-[0_6px_18px_rgba(0,0,0,0.24)] flex flex-col gap-3">
            {/* Source Header */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <label
                  className={`text-[13px] font-extrabold text-[#15192C] dark:text-white flex items-center gap-1.5 ${
                    isRTL ? "font-card-title-fa" : "font-sans"
                  }`}
                >
                  <span className="material-symbols-outlined text-[#635BFF] dark:text-[#9E8FFF] text-[17px]">
                    source
                  </span>
                  <span>{t.quickReview.cardSource}</span>
                </label>
                <span className="text-[11px] text-slate-500 dark:text-[#9CA4BC] font-bold tabular-nums">
                  {t.cardsLibrary.totalCardsCount.replace(
                    "{count}",
                    formatNumber(availableCount)
                  )}
                </span>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
                {/* All Boxes */}
                <button
                  type="button"
                  onClick={() =>
                    updateQuickReviewPrefs(
                      { source: "all" },
                      { sourceExplicitlyChanged: true }
                    )
                  }
                  className={`shrink-0 px-3 h-8.5 rounded-[12px] text-[12px] font-bold transition active:scale-95 cursor-pointer ${
                    source === "all"
                      ? "bg-[#635BFF] dark:bg-[#6A5AE0] text-white shadow-[0_3px_10px_rgba(99,91,255,0.28)]"
                      : "bg-slate-100/90 dark:bg-[#23293F] text-slate-600 dark:text-[#B0B8D0] border border-slate-200/80 dark:border-[#343C58] hover:text-[#15192C] dark:hover:text-white"
                  }`}
                >
                  {t.quickReview.sourceAll}
                </button>

                {/* Boxes 1 to 5 */}
                {[1, 2, 3, 4, 5].map((boxNum) => (
                  <button
                    key={boxNum}
                    type="button"
                    onClick={() =>
                      updateQuickReviewPrefs(
                        { source: boxNum as LeitnerBoxNumber },
                        { sourceExplicitlyChanged: true }
                      )
                    }
                    className={`shrink-0 px-3 h-8.5 rounded-[12px] text-[12px] font-bold transition active:scale-95 cursor-pointer ${
                      source === boxNum
                        ? "bg-[#635BFF] dark:bg-[#6A5AE0] text-white shadow-[0_3px_10px_rgba(99,91,255,0.28)]"
                        : "bg-slate-100/90 dark:bg-[#23293F] text-slate-600 dark:text-[#B0B8D0] border border-slate-200/80 dark:border-[#343C58] hover:text-[#15192C] dark:hover:text-white"
                    }`}
                  >
                    {t.common.box} {formatNumber(boxNum)}
                  </button>
                ))}

                {/* Starred Cards */}
                <button
                  type="button"
                  onClick={() =>
                    updateQuickReviewPrefs(
                      { source: "starred" },
                      { sourceExplicitlyChanged: true }
                    )
                  }
                  className={`shrink-0 px-3 h-8.5 rounded-[12px] text-[12px] font-bold transition active:scale-95 cursor-pointer flex items-center gap-1 ${
                    source === "starred"
                      ? "bg-[#635BFF] dark:bg-[#6A5AE0] text-white shadow-[0_3px_10px_rgba(99,91,255,0.28)]"
                      : "bg-slate-100/90 dark:bg-[#23293F] text-slate-600 dark:text-[#B0B8D0] border border-slate-200/80 dark:border-[#343C58] hover:text-[#15192C] dark:hover:text-white"
                  }`}
                >
                  <span
                    className="material-symbols-outlined text-[15px] text-amber-400 font-bold"
                    style={{ fontVariationSettings: "'FILL' 1" }}
                  >
                    star
                  </span>
                  <span>{t.quickReview.sourceStarred}</span>
                </button>

                {/* Two Stars Only */}
                <button
                  type="button"
                  onClick={() =>
                    updateQuickReviewPrefs(
                      { source: "two_stars" },
                      { sourceExplicitlyChanged: true }
                    )
                  }
                  className={`shrink-0 px-3 h-8.5 rounded-[12px] text-[12px] font-bold transition active:scale-95 cursor-pointer flex items-center gap-1 ${
                    source === "two_stars"
                      ? "bg-[#635BFF] dark:bg-[#6A5AE0] text-white shadow-[0_3px_10px_rgba(99,91,255,0.28)]"
                      : "bg-slate-100/90 dark:bg-[#23293F] text-slate-600 dark:text-[#B0B8D0] border border-slate-200/80 dark:border-[#343C58] hover:text-[#15192C] dark:hover:text-white"
                  }`}
                >
                  <span className="flex items-center -space-x-1 text-amber-400">
                    <span
                      className="material-symbols-outlined text-[13px] font-bold"
                      style={{ fontVariationSettings: "'FILL' 1" }}
                    >
                      star
                    </span>
                    <span
                      className="material-symbols-outlined text-[13px] font-bold"
                      style={{ fontVariationSettings: "'FILL' 1" }}
                    >
                      star
                    </span>
                  </span>
                  <span>{t.quickReview.sourceTwoStars}</span>
                </button>
              </div>

              {/* Starred Cards Additional 3-Option Filter */}
              {source === "starred" && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 pt-1">
                  {(
                    [
                      {
                        id: "all",
                        label: t.quickReview.filterAllStarred,
                        count: starredCounts.all,
                      },
                      {
                        id: "due_today",
                        label: t.quickReview.filterStarredToday,
                        count: starredCounts.dueToday,
                      },
                      {
                        id: "due_and_seen_today",
                        label: t.quickReview.filterStarredTodayAndSeen,
                        count: starredCounts.dueAndSeenToday,
                      },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        updateQuickReviewPrefs({ starredFilter: opt.id })
                      }
                      className={`px-2.5 py-1.5 rounded-[11px] text-[11px] font-bold transition active:scale-95 cursor-pointer flex items-center justify-between gap-1.5 ${
                        starredFilter === opt.id
                          ? "bg-[#635BFF] dark:bg-[#6A5AE0] text-white shadow-2xs"
                          : "bg-slate-50 dark:bg-[#141827] text-slate-600 dark:text-[#B0B8D0] border border-slate-200/80 dark:border-[#282F45]"
                      }`}
                    >
                      <span className="truncate">{opt.label}</span>
                      <span
                        className={`text-[10px] tabular-nums font-extrabold px-1.5 py-0.2 rounded ${
                          starredFilter === opt.id
                            ? "bg-white/20 text-white"
                            : "bg-slate-200/70 dark:bg-[#23293F] text-slate-600 dark:text-[#B0B8D0]"
                        }`}
                      >
                        {formatNumber(opt.count)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Due Date Filter */}
            <div className="flex flex-col gap-2 pt-2.5 border-t border-slate-100 dark:border-[#262C42]">
              <label
                className={`text-[12.5px] font-extrabold text-[#15192C] dark:text-white flex items-center gap-1.5 ${
                  isRTL ? "font-card-title-fa" : "font-sans"
                }`}
              >
                <span className="material-symbols-outlined text-[#635BFF] dark:text-[#9E8FFF] text-[16px]">
                  calendar_today
                </span>
                <span>{t.quickReview.dueDateFilterTitle}</span>
              </label>

              <div className="grid grid-cols-3 p-1 bg-slate-100/90 dark:bg-[#141827] rounded-[13px] border border-slate-200/80 dark:border-[#282F45] gap-1">
                {(
                  [
                    { id: "all", label: t.quickReview.dueFilterAll },
                    {
                      id: "due_through_today",
                      label: t.quickReview.dueFilterThroughToday,
                    },
                    {
                      id: "due_exactly_today",
                      label: t.quickReview.dueFilterExactlyToday,
                    },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() =>
                      updateQuickReviewPrefs({ dueDateFilter: item.id })
                    }
                    className={`h-8 rounded-[10px] text-[11px] transition-all cursor-pointer flex items-center justify-center px-1 text-center ${
                      dueDateFilter === item.id
                        ? "bg-white dark:bg-[#252C44] text-[#635BFF] dark:text-white font-extrabold shadow-2xs"
                        : "text-slate-500 dark:text-[#9CA4BC] hover:text-[#15192C] dark:hover:text-white font-semibold"
                    }`}
                  >
                    <span className="truncate">{item.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* Card 2: Selection Mode, Card Quantity / Range, and Review Direction */}
          <section className="rounded-[20px] bg-white dark:bg-[#1A1F31] border border-slate-200/90 dark:border-[#2E354E] p-3.5 shadow-[0_4px_14px_rgba(15,23,42,0.03)] dark:shadow-[0_6px_18px_rgba(0,0,0,0.24)] flex flex-col gap-3">
            {/* Selection Mode Header */}
            <div className="flex items-center justify-between">
              <label
                className={`text-[13px] font-extrabold text-[#15192C] dark:text-white flex items-center gap-1.5 ${
                  isRTL ? "font-card-title-fa" : "font-sans"
                }`}
              >
                <span className="material-symbols-outlined text-[#635BFF] dark:text-[#9E8FFF] text-[17px]">
                  tune
                </span>
                <span>{t.quickReview.selectionMode}</span>
              </label>
              <span className="text-[11.5px] font-extrabold text-[#635BFF] dark:text-[#A394FF] tabular-nums">
                {t.quickReview.selectedCardsCount.replace(
                  "{count}",
                  formatNumber(selectedCards.length)
                )}
              </span>
            </div>

            <div className="grid grid-cols-2 p-1 bg-slate-100/90 dark:bg-[#141827] rounded-[13px] border border-slate-200/80 dark:border-[#282F45] gap-1">
              <button
                type="button"
                onClick={() =>
                  updateQuickReviewPrefs({ selectionMode: "count" })
                }
                className={`h-8 rounded-[10px] text-[11.5px] transition-all cursor-pointer flex items-center justify-center ${
                  selectionMode === "count"
                    ? "bg-white dark:bg-[#252C44] text-[#635BFF] dark:text-white font-extrabold shadow-2xs"
                    : "text-slate-500 dark:text-[#9CA4BC] hover:text-[#15192C] dark:hover:text-white font-semibold"
                }`}
              >
                {t.quickReview.selectionByCount}
              </button>
              <button
                type="button"
                onClick={() =>
                  updateQuickReviewPrefs({ selectionMode: "range" })
                }
                className={`h-8 rounded-[10px] text-[11.5px] transition-all cursor-pointer flex items-center justify-center ${
                  selectionMode === "range"
                    ? "bg-white dark:bg-[#252C44] text-[#635BFF] dark:text-white font-extrabold shadow-2xs"
                    : "text-slate-500 dark:text-[#9CA4BC] hover:text-[#15192C] dark:hover:text-white font-semibold"
                }`}
              >
                {t.quickReview.selectionByRange}
              </button>
            </div>

            {/* Count Mode (All Cards vs Custom) */}
            {selectionMode === "count" ? (
              <div className="flex flex-col gap-2">
                <div className="grid grid-cols-2 gap-2">
                  {/* Option 1: All Cards */}
                  <button
                    type="button"
                    data-testid="qr-amount-all"
                    onClick={() =>
                      updateQuickReviewPrefs({ amountMode: "all" })
                    }
                    className={`h-10 px-3 rounded-[13px] border text-[12.5px] font-bold transition-all active:scale-[0.98] cursor-pointer flex items-center justify-between gap-2 ${
                      amountMode === "all"
                        ? "bg-[#635BFF] dark:bg-[#6A5AE0] text-white border-[#635BFF] dark:border-[#6A5AE0] shadow-[0_3px_10px_rgba(99,91,255,0.28)]"
                        : "bg-slate-100/80 dark:bg-[#23293F] border-slate-200/80 dark:border-[#343C58] text-[#15192C] dark:text-[#D5DCF2] hover:border-[#635BFF]/50"
                    }`}
                  >
                    <span className="truncate">{t.cardsLibrary.allCards}</span>
                    <span
                      className={`text-[12px] font-extrabold tabular-nums px-1.5 py-0.5 rounded-md ${
                        amountMode === "all"
                          ? "bg-white/20 text-white"
                          : "bg-white dark:bg-[#1A1F31] text-[#635BFF] dark:text-[#A394FF]"
                      }`}
                    >
                      {formatNumber(availableCount)}
                    </span>
                  </button>

                  {/* Option 2: Custom */}
                  <button
                    type="button"
                    data-testid="qr-amount-custom"
                    onClick={() => {
                      const nextStr = String(customAmount);
                      customAmountInputRef.current = nextStr;
                      setCustomAmountInput(nextStr);
                      updateQuickReviewPrefs(
                        { amountMode: "custom" },
                        { skipCustomAmountInputSync: true }
                      );
                    }}
                    className={`h-10 px-3 rounded-[13px] border text-[12.5px] font-bold transition-all active:scale-[0.98] cursor-pointer flex items-center justify-center gap-1.5 ${
                      amountMode === "custom"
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
                {amountMode === "custom" && (
                  <div className="flex flex-col gap-1.5 pt-0.5">
                    <div className="flex items-center justify-between gap-2 bg-slate-50 dark:bg-[#141827] border border-slate-200/80 dark:border-[#2E354E] rounded-[13px] px-3 h-10 focus-within:border-[#635BFF] dark:focus-within:border-[#8075FF] transition-colors">
                      <label
                        htmlFor="qr-custom-amount-input"
                        className="text-[12px] font-bold text-slate-600 dark:text-[#B0B8D0]"
                      >
                        {t.studySetup.customAmountLabel}
                      </label>
                      <input
                        id="qr-custom-amount-input"
                        data-testid="qr-custom-amount-input"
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
                            updateQuickReviewPrefs(
                              {
                                customAmount: check.value,
                                amountMode: "custom",
                              },
                              {
                                skipCustomAmountInputSync: true,
                                debounceMs: 250,
                              }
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
                    {!customAmountValidation.isValid &&
                      !editingCustomAmount && (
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
              </div>
            ) : (
              /* Range Mode (از کارت X تا کارت Y) */
              <div className="flex flex-col gap-2">
                <div className="grid grid-cols-2 gap-2">
                  {/* From Card */}
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="quick-review-range-from"
                      className="text-[11px] font-bold text-slate-500 dark:text-[#9CA4BC] flex items-center gap-1"
                    >
                      <span>{t.quickReview.fromCard}</span>
                      <span className="text-[10px] opacity-60 font-sans">
                        #
                      </span>
                    </label>
                    <div className="flex items-center bg-slate-50 dark:bg-[#141827] border border-slate-200/80 dark:border-[#2E354E] rounded-[12px] px-2.5 h-9 focus-within:border-[#635BFF] transition">
                      <input
                        id="quick-review-range-from"
                        type="text"
                        inputMode="numeric"
                        autoComplete="off"
                        aria-label={t.quickReview.fromCard}
                        value={fromCard}
                        onFocus={() => setEditingRangeField("from")}
                        onChange={(e) => {
                          const raw = e.target.value;
                          fromCardInputRef.current = raw;
                          setFromCard(raw);
                        }}
                        onBlur={() => {
                          setEditingRangeField((current) =>
                            current === "from" ? null : current
                          );
                          commitValidRangeIfChanged(
                            fromCardInputRef.current,
                            toCardInputRef.current
                          );
                        }}
                        className="w-full bg-transparent text-[13px] font-extrabold text-[#15192C] dark:text-white focus:outline-none font-sans tabular-nums"
                        dir="ltr"
                      />
                    </div>
                  </div>

                  {/* To Card */}
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="quick-review-range-to"
                      className="text-[11px] font-bold text-slate-500 dark:text-[#9CA4BC] flex items-center gap-1"
                    >
                      <span>{t.quickReview.toCard}</span>
                      <span className="text-[10px] opacity-60 font-sans">
                        #
                      </span>
                    </label>
                    <div className="flex items-center bg-slate-50 dark:bg-[#141827] border border-slate-200/80 dark:border-[#2E354E] rounded-[12px] px-2.5 h-9 focus-within:border-[#635BFF] transition">
                      <input
                        id="quick-review-range-to"
                        type="text"
                        inputMode="numeric"
                        autoComplete="off"
                        aria-label={t.quickReview.toCard}
                        value={toCard}
                        onFocus={() => setEditingRangeField("to")}
                        onChange={(e) => {
                          const raw = e.target.value;
                          toCardInputRef.current = raw;
                          setToCard(raw);
                        }}
                        onBlur={() => {
                          setEditingRangeField((current) =>
                            current === "to" ? null : current
                          );
                          commitValidRangeIfChanged(
                            fromCardInputRef.current,
                            toCardInputRef.current
                          );
                        }}
                        className="w-full bg-transparent text-[13px] font-extrabold text-[#15192C] dark:text-white focus:outline-none font-sans tabular-nums"
                        dir="ltr"
                      />
                    </div>
                  </div>
                </div>

                {/* Range Calculation Info / Error */}
                <div className="flex items-center justify-between pt-1 text-[11px]">
                  {rangeValidation.isValid &&
                  rangeValidation.from !== null &&
                  rangeValidation.to !== null ? (
                    <span className="text-slate-500 dark:text-[#9CA4BC] font-medium">
                      {formatNumber(rangeValidation.from)} →{" "}
                      {formatNumber(rangeValidation.to)} ={" "}
                      <strong className="text-[#635BFF] dark:text-[#A394FF] font-extrabold">
                        {formatNumber(
                          Math.max(
                            0,
                            rangeValidation.to - rangeValidation.from + 1
                          )
                        )}
                      </strong>{" "}
                      {t.quickReview.cardsInRange}
                    </span>
                  ) : showRangeError ? (
                    <span
                      role="alert"
                      className="text-rose-500 font-semibold flex items-center gap-1"
                    >
                      <span className="material-symbols-outlined text-[14px]">
                        error
                      </span>
                      <span>{rangeValidation.error}</span>
                    </span>
                  ) : (
                    <span className="text-slate-500 dark:text-[#9CA4BC]">
                      {t.quickReview.totalCardsCountInfo.replace(
                        "{count}",
                        formatNumber(maxCardNumber)
                      )}
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setEditingRangeField(null);
                      const fullTo = Math.max(1, maxCardNumber);
                      updateQuickReviewPrefs({
                        fromCard: 1,
                        toCard: fullTo,
                        rangeCustomized: false,
                      });
                    }}
                    className="text-[#635BFF] dark:text-[#A394FF] text-[11px] font-bold hover:underline cursor-pointer"
                  >
                    {t.quickReview.fullRange}
                  </button>
                </div>
              </div>
            )}

            {/* Review Direction (صعودی / نزولی) */}
            <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-slate-100 dark:border-[#262C42]">
              <span className="text-[12px] font-extrabold text-[#15192C] dark:text-white flex items-center gap-1.5">
                <span className="material-symbols-outlined text-[#635BFF] dark:text-[#9E8FFF] text-[16px]">
                  swap_vert
                </span>
                <span>{t.quickReview.direction}</span>
              </span>

              <div className="grid grid-cols-2 p-0.5 bg-slate-100/90 dark:bg-[#141827] rounded-[11px] border border-slate-200/80 dark:border-[#282F45] gap-1 w-44">
                <button
                  type="button"
                  onClick={() => updateQuickReviewPrefs({ direction: "asc" })}
                  className={`h-7 rounded-[8px] text-[11px] transition-all cursor-pointer flex items-center justify-center gap-1 ${
                    direction === "asc"
                      ? "bg-white dark:bg-[#252C44] text-[#635BFF] dark:text-white font-extrabold shadow-2xs"
                      : "text-slate-500 dark:text-[#9CA4BC] hover:text-[#15192C] dark:hover:text-white font-semibold"
                  }`}
                >
                  <span className="material-symbols-outlined text-[14px]">
                    arrow_upward
                  </span>
                  <span>{t.quickReview.ascending}</span>
                </button>
                <button
                  type="button"
                  onClick={() => updateQuickReviewPrefs({ direction: "desc" })}
                  className={`h-7 rounded-[8px] text-[11px] transition-all cursor-pointer flex items-center justify-center gap-1 ${
                    direction === "desc"
                      ? "bg-white dark:bg-[#252C44] text-[#635BFF] dark:text-white font-extrabold shadow-2xs"
                      : "text-slate-500 dark:text-[#9CA4BC] hover:text-[#15192C] dark:hover:text-white font-semibold"
                  }`}
                >
                  <span className="material-symbols-outlined text-[14px]">
                    arrow_downward
                  </span>
                  <span>{t.quickReview.descending}</span>
                </button>
              </div>
            </div>
          </section>

          {/* Card 3: Selected Cards Preview List */}
          <section className="rounded-[20px] bg-white dark:bg-[#1A1F31] border border-slate-200/90 dark:border-[#2E354E] p-3.5 shadow-[0_4px_14px_rgba(15,23,42,0.03)] dark:shadow-[0_6px_18px_rgba(0,0,0,0.24)] flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <label
                className={`text-[13px] font-extrabold text-[#15192C] dark:text-white flex items-center gap-1.5 ${
                  isRTL ? "font-card-title-fa" : "font-sans"
                }`}
              >
                <span className="material-symbols-outlined text-[#635BFF] dark:text-[#9E8FFF] text-[17px]">
                  visibility
                </span>
                <span>{t.quickReview.cardPreview}</span>
              </label>
              <span className="text-[11px] font-extrabold text-[#635BFF] dark:text-[#A394FF] tabular-nums">
                {formatNumber(selectedCards.length)} {t.common.cards}
              </span>
            </div>

            {selectedCards.length === 0 ? (
              <div className="p-3.5 rounded-[14px] bg-slate-50 dark:bg-[#141827] border border-dashed border-slate-200 dark:border-[#2E354E] text-center text-[11.5px] text-slate-500 dark:text-[#9CA4BC]">
                {source === "starred"
                  ? getStarredEmptyMessage()
                  : showRangeError && rangeValidation.error
                  ? rangeValidation.error
                  : t.quickReview.rangeErrorNoCards}
              </div>
            ) : (
              <div className="max-h-[220px] overflow-y-auto space-y-1.5 pr-0.5">
                {selectedCards.slice(0, 100).map((card) => {
                  const stars = card.stars ?? card.star ?? 0;
                  return (
                    <div
                      key={card.id}
                      className="flex items-center justify-between px-2.5 py-2 rounded-[13px] bg-slate-50/90 dark:bg-[#141827] border border-slate-200/60 dark:border-[#262C42] gap-2"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-[10px] font-extrabold text-[#635BFF] dark:text-[#A394FF] px-1.5 py-0.5 rounded-md bg-[#ECE9FF] dark:bg-[#2F2466] tabular-nums shrink-0 font-sans">
                          #{formatNumber(card.cardNumber)}
                        </span>
                        <div className="min-w-0">
                          <p
                            className="text-[12.5px] font-extrabold text-[#15192C] dark:text-white truncate font-sans"
                            dir="ltr"
                          >
                            {card.canonicalForm || card.term}
                          </p>
                          <p
                            className="text-[10.5px] text-slate-500 dark:text-[#9CA4BC] truncate font-body-fa text-right"
                            dir="rtl"
                          >
                            {card.primaryMeaning}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => handlePlayCardAudio(card, e)}
                          className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 dark:text-[#9CA4BC] hover:text-[#635BFF] dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-[#252B40] active:scale-95 transition cursor-pointer"
                          title={t.quickReview.pronunciationTitle}
                        >
                          <span className="material-symbols-outlined text-[16px]">
                            volume_up
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={(e) => handleCycleStar(card, e)}
                          className="h-7 px-1.5 rounded-lg flex items-center justify-center gap-0.5 text-amber-500 hover:bg-slate-200/60 dark:hover:bg-[#252B40] active:scale-95 transition cursor-pointer"
                          title={t.quickReview.toggleStarTitle}
                        >
                          {renderStarIcon(stars)}
                        </button>
                      </div>
                    </div>
                  );
                })}

                {selectedCards.length > 100 && (
                  <div className="pt-1.5 text-center text-[10.5px] text-slate-500 dark:text-[#9CA4BC]">
                    {t.quickReview.andMoreCards.replace(
                      "{count}",
                      formatNumber(selectedCards.length - 100)
                    )}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Card 4: Front Mode & Per-Card Duration (Automatic Slideshow) */}
          <section className="rounded-[20px] bg-white dark:bg-[#1A1F31] border border-slate-200/90 dark:border-[#2E354E] p-3.5 shadow-[0_4px_14px_rgba(15,23,42,0.03)] dark:shadow-[0_6px_18px_rgba(0,0,0,0.24)] flex flex-col gap-3">
            {/* Front Mode */}
            <div className="flex flex-col gap-2">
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
                      onClick={() =>
                        updateQuickReviewPrefs({ frontMode: item.id })
                      }
                      className={`h-8 rounded-[10px] text-[11.5px] transition-all cursor-pointer flex items-center justify-center ${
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
            </div>

            {/* Card Duration (Always Automatic Playback) */}
            <div className="flex flex-col gap-2 pt-2.5 border-t border-slate-100 dark:border-[#262C42]">
              <div className="flex items-center justify-between">
                <span className="text-[12.5px] font-extrabold text-[#15192C] dark:text-white flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-[#635BFF] dark:text-[#9E8FFF] text-[17px]">
                    timer
                  </span>
                  <span>{t.quickReview.cardDuration}</span>
                </span>
                <span className="text-[11px] font-extrabold text-[#635BFF] dark:text-[#A394FF] tabular-nums">
                  {formatNumber(effectiveDurationSeconds)}{" "}
                  {t.quickReview.seconds}
                </span>
              </div>

              <div className="grid grid-cols-4 gap-1.5">
                {[3, 5, 8].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => {
                      setEditingCustomDuration(false);
                      updateQuickReviewPrefs({
                        durationSeconds: sec,
                        isCustomDuration: false,
                      });
                    }}
                    className={`h-8 rounded-[10px] text-[11.5px] font-bold border transition cursor-pointer flex items-center justify-center tabular-nums ${
                      !isCustomDuration && durationSeconds === sec
                        ? "bg-[#635BFF] dark:bg-[#6A5AE0] text-white border-[#635BFF] dark:border-[#6A5AE0] shadow-2xs"
                        : "bg-slate-100/80 dark:bg-[#23293F] text-slate-600 dark:text-[#B0B8D0] border-slate-200/80 dark:border-[#343C58]"
                    }`}
                  >
                    {formatNumber(sec)} {t.quickReview.seconds}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    const nextDur = String(durationSeconds);
                    customDurationInputRef.current = nextDur;
                    setCustomDurationInput(nextDur);
                    updateQuickReviewPrefs(
                      { isCustomDuration: true },
                      { skipCustomDurationInputSync: true }
                    );
                  }}
                  className={`h-8 rounded-[10px] text-[11.5px] font-bold border transition cursor-pointer flex items-center justify-center ${
                    isCustomDuration
                      ? "bg-[#635BFF] dark:bg-[#6A5AE0] text-white border-[#635BFF] dark:border-[#6A5AE0] shadow-2xs"
                      : "bg-slate-100/80 dark:bg-[#23293F] text-slate-600 dark:text-[#B0B8D0] border-slate-200/80 dark:border-[#343C58]"
                  }`}
                >
                  {t.studySetup.customMode}
                </button>
              </div>

              {isCustomDuration && (
                <div className="flex flex-col gap-1 pt-1">
                  <div className="flex items-center justify-between gap-2 bg-slate-50 dark:bg-[#141827] border border-slate-200/80 dark:border-[#2E354E] rounded-[12px] px-3 h-9 focus-within:border-[#635BFF]">
                    <label
                      htmlFor="qr-custom-duration-input"
                      className="text-[11.5px] font-bold text-slate-600 dark:text-[#B0B8D0]"
                    >
                      {t.quickReview.cardDuration} ({t.quickReview.seconds})
                    </label>
                    <input
                      id="qr-custom-duration-input"
                      type="text"
                      inputMode="numeric"
                      autoComplete="off"
                      value={customDurationInput}
                      onFocus={() => setEditingCustomDuration(true)}
                      onChange={(e) => {
                        const raw = e.target.value;
                        customDurationInputRef.current = raw;
                        setCustomDurationInput(raw);
                        const check = validatePositiveWholeNumber(raw);
                        if (check.isValid && check.value !== null) {
                          updateQuickReviewPrefs(
                            {
                              durationSeconds: check.value,
                              isCustomDuration: true,
                            },
                            {
                              skipCustomDurationInputSync: true,
                              debounceMs: 250,
                            }
                          );
                        }
                      }}
                      onBlur={() => {
                        setEditingCustomDuration(false);
                        commitValidCustomDurationIfChanged(
                          customDurationInputRef.current
                        );
                      }}
                      className="w-20 bg-transparent text-[13px] font-extrabold text-center text-[#15192C] dark:text-white focus:outline-none font-sans tabular-nums"
                      dir="ltr"
                    />
                  </div>
                  {!customDurationValidation.isValid &&
                    !editingCustomDuration && (
                      <p
                        role="alert"
                        className="text-[10.5px] text-rose-500 font-semibold flex items-center gap-1"
                      >
                        <span className="material-symbols-outlined text-[13px]">
                          error
                        </span>
                        <span>{t.studySetup.customAmountError}</span>
                      </p>
                    )}
                </div>
              )}
            </div>
          </section>

          {/* Card 5: Audio Sequence & Timing Settings */}
          <section className="rounded-[20px] bg-white dark:bg-[#1A1F31] border border-slate-200/90 dark:border-[#2E354E] p-3.5 shadow-[0_4px_14px_rgba(15,23,42,0.03)] dark:shadow-[0_6px_18px_rgba(0,0,0,0.24)] flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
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

              <button
                type="button"
                onClick={() => setIsAudioDiagnosticOpen(true)}
                className="text-[10.5px] font-bold text-[#635BFF] dark:text-[#A394FF] bg-[#ECE9FF] dark:bg-[#2F2466] hover:opacity-85 px-2 py-1 rounded-lg cursor-pointer transition flex items-center gap-1"
                title={t.settings.audioDiagnosticsTitle}
              >
                <span className="material-symbols-outlined text-[13px]">
                  troubleshoot
                </span>
                <span>{isRTL ? "عیب‌یابی" : language === "de" ? "Diagnose" : "Diagnostics"}</span>
              </button>
            </div>

            <AudioSequenceBuilder
              requireAtLeastOne
              steps={effectiveAudioSequence}
              onChange={updateAudioSequence}
            />

            {/* Interval Between Audio Segments — فاصله بین صوت‌ها */}
            <div className="pt-2.5 border-t border-slate-100 dark:border-[#262C42] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-bold text-[#15192C] dark:text-[#F4F6FF]">
                  {t.quickReview.shortAudioInterval}
                </span>
                  <span className="text-[11px] font-extrabold text-[#635BFF] dark:text-[#A394FF] tabular-nums">
                    {formatNumber(audioIntervalSeconds)} {t.quickReview.seconds}
                  </span>
                </div>

                <div className="grid grid-cols-5 gap-1">
                  {[0.5, 1, 1.5, 2].map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() =>
                        updateAudioInterval(sec, { isCustom: false })
                      }
                      className={`h-7.5 rounded-[9px] text-[10.5px] font-bold border transition cursor-pointer flex items-center justify-center tabular-nums ${
                        !isCustomAudioInterval && audioIntervalSeconds === sec
                          ? "bg-[#635BFF] dark:bg-[#6A5AE0] text-white border-[#635BFF] dark:border-[#6A5AE0] shadow-2xs"
                          : "bg-slate-100/80 dark:bg-[#23293F] text-slate-600 dark:text-[#B0B8D0] border-slate-200/80 dark:border-[#343C58]"
                      }`}
                    >
                      {formatNumber(sec)} {t.quickReview.seconds}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      const nextInterval = [0.5, 1, 1.5, 2].includes(
                        audioIntervalSeconds
                      )
                        ? 2.5
                        : audioIntervalSeconds;
                      updateAudioInterval(nextInterval, { isCustom: true });
                    }}
                    className={`h-7.5 rounded-[9px] text-[10.5px] font-bold border transition cursor-pointer flex items-center justify-center ${
                      isCustomAudioInterval
                        ? "bg-[#635BFF] dark:bg-[#6A5AE0] text-white border-[#635BFF] dark:border-[#6A5AE0] shadow-2xs"
                        : "bg-slate-100/80 dark:bg-[#23293F] text-slate-600 dark:text-[#B0B8D0] border-slate-200/80 dark:border-[#343C58]"
                    }`}
                  >
                    {t.studySetup.customMode}
                  </button>
                </div>

                {isCustomAudioInterval && (
                  <div className="flex items-center justify-between pt-1 gap-2">
                    <label className="text-[11px] font-bold text-slate-600 dark:text-[#B0B8D0]">
                      {t.quickReview.shortAudioInterval} ({t.quickReview.seconds}
                      )
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={10}
                      step={0.25}
                      value={audioIntervalSeconds}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        if (!isNaN(val) && val >= 0) {
                          updateAudioInterval(Math.min(10, Math.max(0, val)), {
                            isCustom: true,
                            debounceMs: 300,
                          });
                        } else if (e.target.value === "") {
                          updateAudioInterval(0, {
                            isCustom: true,
                            debounceMs: 300,
                          });
                        }
                      }}
                      onBlur={() => {
                        SessionPreferencesService.flushQuickReviewPreferences().catch(
                          () => {}
                        );
                      }}
                      className="w-20 h-8 px-2 rounded-[10px] bg-slate-50 dark:bg-[#141827] border border-slate-200/80 dark:border-[#2E354E] text-[12px] font-extrabold text-center text-[#15192C] dark:text-white focus:border-[#635BFF] focus:outline-none tabular-nums"
                    />
                  </div>
                )}
              </div>

            <CardTransitionSoundControl
              label={t.quickReview.cardTransitionSound}
              previewAriaLabel={t.quickReview.cardTransitionSoundPreview}
              enabled={cardTransitionSoundEnabled}
              selectedSound={cardTransitionSound}
              isRTL={isRTL}
              onToggleEnabled={() =>
                updateCardTransitionSoundEnabled(!cardTransitionSoundEnabled)
              }
              onSelectSound={updateCardTransitionSound}
              onPreview={handlePreviewCardTransitionSound}
            />
          </section>

          {/* Card 6: Additional Settings (Periodic Pause, Keep Screen Awake, Background Playback) */}
          <section className="rounded-[20px] bg-white dark:bg-[#1A1F31] border border-slate-200/90 dark:border-[#2E354E] p-3.5 shadow-[0_4px_14px_rgba(15,23,42,0.03)] dark:shadow-[0_6px_18px_rgba(0,0,0,0.24)] flex flex-col gap-2">
            <div className="flex items-center gap-1.5 pb-1">
              <span className="material-symbols-outlined text-[#635BFF] dark:text-[#9E8FFF] text-[17px]">
                settings_suggest
              </span>
              <h2
                className={`text-[13px] font-extrabold text-[#15192C] dark:text-white ${
                  isRTL ? "font-card-title-fa" : "font-sans"
                }`}
              >
                {t.quickReview.additionalSettings}
              </h2>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-[#262C42]">
              {/* 1. Periodic Pause — توقف دوره‌ای */}
              <div className="py-2 first:pt-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-[12.5px] font-bold text-[#15192C] dark:text-[#F4F6FF] block">
                      {t.quickReview.periodicPause}
                    </span>
                    <p className="text-[10.5px] text-slate-500 dark:text-[#9CA4BC] font-medium">
                      {t.quickReview.periodicPauseShortSub}
                    </p>
                  </div>
                  {renderToggle(
                    periodicPauseEnabled,
                    () => updatePeriodicPauseEnabled(!periodicPauseEnabled),
                    t.quickReview.periodicPause
                  )}
                </div>

                {periodicPauseEnabled && (
                  <div className="pt-2.5 mt-2 border-t border-slate-100 dark:border-[#252B40] space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-slate-600 dark:text-[#B0B8D0]">
                        {t.quickReview.periodicPauseEvery}
                      </span>
                      <span className="text-[11px] font-extrabold text-[#635BFF] dark:text-[#A394FF] tabular-nums">
                        {formatNumber(effectivePeriodicPauseInterval)}{" "}
                        {t.common.card}
                      </span>
                    </div>

                    <div className="grid grid-cols-5 gap-1">
                      {PERIODIC_PAUSE_PRESETS.map((count) => (
                        <button
                          key={count}
                          type="button"
                          onClick={() => {
                            setEditingPeriodicPause(false);
                            updateQuickReviewPrefs({
                              periodicPauseInterval: count,
                              isCustomPeriodicPause: false,
                            });
                          }}
                          className={`h-7.5 rounded-[9px] text-[10.5px] font-bold border transition cursor-pointer flex items-center justify-center tabular-nums ${
                            !isCustomPeriodicPause &&
                            periodicPauseInterval === count
                              ? "bg-[#635BFF] dark:bg-[#6A5AE0] text-white border-[#635BFF] dark:border-[#6A5AE0] shadow-2xs"
                              : "bg-slate-100/80 dark:bg-[#23293F] text-slate-600 dark:text-[#B0B8D0] border-slate-200/80 dark:border-[#343C58]"
                          }`}
                        >
                          {formatNumber(count)}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => {
                          const nextStr = String(periodicPauseInterval);
                          periodicPauseInputRef.current = nextStr;
                          setPeriodicPauseInput(nextStr);
                          updateQuickReviewPrefs(
                            { isCustomPeriodicPause: true },
                            { skipPeriodicPauseInputSync: true }
                          );
                        }}
                        className={`h-7.5 rounded-[9px] text-[10.5px] font-bold border transition cursor-pointer flex items-center justify-center ${
                          isCustomPeriodicPause
                            ? "bg-[#635BFF] dark:bg-[#6A5AE0] text-white border-[#635BFF] dark:border-[#6A5AE0] shadow-2xs"
                            : "bg-slate-100/80 dark:bg-[#23293F] text-slate-600 dark:text-[#B0B8D0] border-slate-200/80 dark:border-[#343C58]"
                        }`}
                      >
                        {t.studySetup.customMode}
                      </button>
                    </div>

                    {isCustomPeriodicPause && (
                      <div className="space-y-1 pt-1">
                        <div className="flex items-center justify-between gap-2 bg-slate-50 dark:bg-[#141827] border border-slate-200/80 dark:border-[#2E354E] rounded-[11px] px-3 h-8.5">
                          <label
                            htmlFor="quick-review-periodic-pause-custom"
                            className="text-[11px] font-bold text-slate-600 dark:text-[#B0B8D0]"
                          >
                            {t.quickReview.periodicPauseIntervalLabel}
                          </label>
                          <input
                            id="quick-review-periodic-pause-custom"
                            type="text"
                            inputMode="numeric"
                            autoComplete="off"
                            aria-label={t.quickReview.periodicPauseIntervalLabel}
                            value={periodicPauseInput}
                            onFocus={() => setEditingPeriodicPause(true)}
                            onChange={(e) => {
                              const raw = e.target.value;
                              periodicPauseInputRef.current = raw;
                              setPeriodicPauseInput(raw);
                            }}
                            onBlur={() => {
                              setEditingPeriodicPause(false);
                              commitValidPeriodicPauseIfChanged(
                                periodicPauseInputRef.current
                              );
                            }}
                            className="w-20 bg-transparent text-[12.5px] font-extrabold text-center text-[#15192C] dark:text-white focus:outline-none font-sans tabular-nums"
                            dir="ltr"
                          />
                        </div>
                        {showPeriodicPauseError &&
                          periodicPauseValidation.error && (
                            <p
                              role="alert"
                              className="text-[10.5px] text-rose-500 font-semibold flex items-center gap-1"
                            >
                              <span className="material-symbols-outlined text-[13px]">
                                error
                              </span>
                              <span>{periodicPauseValidation.error}</span>
                            </p>
                          )}
                      </div>
                    )}

                    {/* Pause Sound toggle inside Periodic Pause settings */}
                    <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-[#252B40]">
                      <span className="text-[11.5px] font-bold text-[#15192C] dark:text-[#F4F6FF]">
                        {t.quickReview.periodicPauseSound}
                      </span>
                      {renderToggle(
                        periodicPauseSoundEnabled,
                        () =>
                          updatePeriodicPauseSoundEnabled(
                            !periodicPauseSoundEnabled
                          ),
                        t.quickReview.periodicPauseSound
                      )}
                    </div>

                    {/* Auto-Continue After Pause toggle + configurable seconds (default 60) */}
                    <div className="pt-2 border-t border-slate-100 dark:border-[#252B40] space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11.5px] font-bold text-[#15192C] dark:text-[#F4F6FF]">
                          {t.quickReview.periodicPauseAutoContinue}
                        </span>
                        {renderToggle(
                          periodicPauseAutoContinue,
                          () =>
                            updatePeriodicPauseAutoContinue(
                              !periodicPauseAutoContinue
                            ),
                          t.quickReview.periodicPauseAutoContinue
                        )}
                      </div>

                      {periodicPauseAutoContinue && (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2 bg-slate-50 dark:bg-[#141827] border border-slate-200/80 dark:border-[#2E354E] rounded-[10px] px-2.5 h-8">
                            <label
                              htmlFor="quick-review-auto-continue-seconds"
                              className="text-[11px] font-bold text-slate-600 dark:text-[#B0B8D0]"
                            >
                              {t.quickReview.periodicPauseAutoContinueSecondsLabel}
                            </label>
                            <div className="flex items-center gap-1">
                              <input
                                id="quick-review-auto-continue-seconds"
                                data-testid="auto-continue-seconds-input"
                                type="text"
                                inputMode="numeric"
                                autoComplete="off"
                                aria-label={
                                  t.quickReview
                                    .periodicPauseAutoContinueSecondsLabel
                                }
                                value={autoContinueSecondsInput}
                                onFocus={() =>
                                  setEditingAutoContinueSeconds(true)
                                }
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  autoContinueSecondsInputRef.current = raw;
                                  setAutoContinueSecondsInput(raw);
                                }}
                                onBlur={() => {
                                  setEditingAutoContinueSeconds(false);
                                  commitValidAutoContinueSecondsIfChanged(
                                    autoContinueSecondsInputRef.current
                                  );
                                }}
                                className="w-16 bg-transparent text-[12px] font-extrabold text-center text-[#15192C] dark:text-white focus:outline-none font-sans tabular-nums"
                                dir="ltr"
                              />
                              <span className="text-[10.5px] font-semibold text-slate-400 dark:text-[#8A93AE]">
                                {t.quickReview.seconds}
                              </span>
                            </div>
                          </div>
                          {showAutoContinueSecondsError &&
                            autoContinueSecondsValidation.error && (
                              <p
                                role="alert"
                                className="text-[10.5px] text-rose-500 font-semibold flex items-center gap-1"
                              >
                                <span className="material-symbols-outlined text-[13px]">
                                  error
                                </span>
                                <span>
                                  {autoContinueSecondsValidation.error}
                                </span>
                              </p>
                            )}
                        </div>
                      )}
                    </div>

                    {/* Checkpoint Music (Built-in + Personal Uploads) */}
                    <CheckpointMusicControl
                      label={t.quickReview.checkpointMusic}
                      shuffleOptionLabel={
                        t.quickReview.checkpointMusicShuffleOption
                      }
                      builtInGroupLabel={
                        t.quickReview.checkpointMusicBuiltInGroup
                      }
                      personalGroupLabel={
                        t.quickReview.checkpointMusicPersonalGroup
                      }
                      managePersonalMusicLabel={
                        t.quickReview.checkpointMusicManageTitle
                      }
                      uploadButtonLabel={
                        t.quickReview.checkpointMusicUploadButton
                      }
                      previewAriaLabel={t.quickReview.checkpointMusicPreview}
                      stopPreviewAriaLabel={
                        t.quickReview.checkpointMusicStopPreview
                      }
                      deleteAriaLabel={t.quickReview.checkpointMusicDeleteTrack}
                      localOnlyNote={t.quickReview.checkpointMusicLocalOnlyNote}
                      missingTrackNotice={
                        t.quickReview.checkpointMusicMissingTrackNotice
                      }
                      enabled={checkpointMusicEnabled}
                      selectedTrackId={checkpointMusicTrackId}
                      uploadedTracks={uploadedMusicTracks}
                      previewingTrackId={previewingMusicTrackId}
                      isUploading={isUploadingMusic}
                      errorMessages={musicUploadErrors}
                      isRTL={isRTL}
                      onToggleEnabled={() =>
                        updateCheckpointMusicEnabled(!checkpointMusicEnabled)
                      }
                      onSelectTrack={updateCheckpointMusicTrackId}
                      onTogglePreview={handleTogglePreviewCheckpointMusic}
                      onUploadFiles={(files) =>
                        void handleUploadCheckpointMusicFiles(files)
                      }
                      onDeleteTrack={(id) =>
                        void handleDeleteUploadedMusicTrack(id)
                      }
                    />
                  </div>
                )}
              </div>

              {/* 2. Continuous Loop — تکرار پیوسته */}
              <div className="flex items-center justify-between gap-2 py-2.5">
                <div className="min-w-0">
                  <span className="text-[12.5px] font-bold text-[#15192C] dark:text-[#F4F6FF] block">
                    {t.quickReview.continuousLoop}
                  </span>
                  <p className="text-[10.5px] text-slate-500 dark:text-[#9CA4BC] font-medium">
                    {t.quickReview.continuousLoopSub}
                  </p>
                </div>
                {renderToggle(
                  continuousLoop,
                  () => updateContinuousLoop(!continuousLoop),
                  t.quickReview.continuousLoop
                )}
              </div>

              {/* 3. Keep Screen Awake — روشن ماندن صفحه حین مطالعه */}
              <div className="flex items-center justify-between py-2.5">
                <span className="text-[12.5px] font-bold text-[#15192C] dark:text-[#F4F6FF]">
                  {t.studySetup.keepAwake}
                </span>
                {renderToggle(
                  keepScreenAwake,
                  () => updateKeepScreenAwake(!keepScreenAwake),
                  t.studySetup.keepAwake
                )}
              </div>

              {/* 4. Background Playback — ادامه مرور با صفحه قفل */}
              <div className="flex items-center justify-between py-2.5 last:pb-0.5">
                <span className="text-[12.5px] font-bold text-[#15192C] dark:text-[#F4F6FF]">
                  {t.quickReview.backgroundPlayback}
                </span>
                {renderToggle(
                  backgroundPlayback,
                  () => updateBackgroundPlayback(!backgroundPlayback),
                  t.quickReview.backgroundPlayback
                )}
              </div>
            </div>
          </section>

          {/* Secondary Light Review Start Section (scrolls at the very end of settings) */}
          <section
            data-testid="light-review-setup-section"
            className="rounded-[20px] bg-white/90 dark:bg-[#1A1F31]/90 border border-slate-200/90 dark:border-[#2E354E] p-3.5 shadow-[0_4px_14px_rgba(15,23,42,0.03)] flex flex-col gap-2"
          >
            <button
              type="button"
              data-testid="start-light-review-button"
              onClick={handleStartLightReview}
              disabled={isStartDisabled}
              className="w-full h-11 rounded-[14px] bg-slate-100/95 dark:bg-[#23293F] hover:bg-[#ECE9FF] dark:hover:bg-[#2F2466] text-[#4C3FE0] dark:text-[#B4A8FF] border border-[#635BFF]/30 dark:border-[#6A5AE0]/45 font-extrabold text-[13.5px] flex items-center justify-center gap-2 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-45 disabled:pointer-events-none"
            >
              <span className="material-symbols-outlined text-[18px]">
                auto_awesome
              </span>
              <span>{t.quickReview.startLightReviewButton}</span>
            </button>
            <p className="text-[11px] text-center text-slate-500 dark:text-[#9CA4BC] font-medium">
              {t.quickReview.startLightReviewHint}
            </p>
          </section>
        </main>

        {/* Sticky Bottom Start Button */}
        <footer className="sticky bottom-0 left-0 right-0 p-3.5 bg-[#F7F8FC]/95 dark:bg-[#0D101B]/95 backdrop-blur-md border-t border-slate-200/70 dark:border-[#242B42] z-20">
          <button
            type="button"
            data-testid="start-quick-review-button"
            onClick={handleStart}
            disabled={isStartDisabled}
            className="w-full h-11 rounded-[14px] bg-gradient-to-r from-[#6C5CE7] to-[#7466FF] hover:from-[#5F4EE0] hover:to-[#6959F5] text-white font-extrabold text-[14px] shadow-[0_6px_16px_rgba(99,91,255,0.34)] flex items-center justify-center gap-2 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-45 disabled:pointer-events-none"
          >
            <span>{t.quickReview.startReviewButton}</span>
            <span
              className={`material-symbols-outlined text-[18px] transform ${
                isRTL ? "rotate-180" : ""
              }`}
            >
              arrow_forward
            </span>
          </button>
        </footer>

        <PersianAudioDiagnosticModal
          isOpen={isAudioDiagnosticOpen}
          onClose={() => setIsAudioDiagnosticOpen(false)}
        />
      </div>
    </div>
  );
};
