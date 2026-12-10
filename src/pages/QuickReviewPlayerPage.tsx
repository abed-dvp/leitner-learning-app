import React, { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { flashcardRepo, templateRepo, settingsRepo } from "../repositories";
import { AudioService } from "../services/AudioService";
import { QuickReviewBackgroundAudioEngine } from "../services/QuickReviewBackgroundAudioEngine";
import { FlashcardRenderer } from "../components/flashcard/FlashcardRenderer";
import { FlashcardEditModal } from "../components/flashcard/FlashcardEditModal";
import { QuickReviewAudioSettingsModal } from "../components/quickReview/QuickReviewAudioSettingsModal";
import {
  QuickReviewCountdownBar,
  QuickReviewProgressStore,
  startForegroundCountdown,
} from "../components/quickReview/QuickReviewCountdownBar";
import {
  QuickReviewCheckpointPanel,
  toggleCheckpointCardStarRating,
  type CheckpointGroupCardItem,
} from "../components/quickReview/QuickReviewCheckpointPanel";
import {
  QuickReviewEnergySavingView,
  shouldShowEnergySavingView,
} from "../components/quickReview/QuickReviewEnergySavingView";
import { LightReviewGradingBar } from "../components/quickReview/LightReviewGradingBar";
import {
  applyLightReviewGrade,
  canGradeLightReviewCard,
  getLightReviewCardChoice,
  recordLightReviewCardGradeInSession,
} from "../services/LightReviewGradingService";
import { DailyReviewTracker } from "../services/DailyReviewTracker";
import { SessionPreferencesService } from "../services/SessionPreferencesService";
import {
  resolveSessionWakeLockEnabled,
  useWakeLock,
} from "../hooks/useWakeLock";
import { useLanguage } from "../context/LanguageContext";
import { useAuth } from "../context/AuthContext";
import {
  getQuickReviewItemAudio,
  type QuickReviewAudioType,
  type QuickReviewPlaylistItem,
} from "../utils/quickReviewAudio";
import {
  getEffectiveAudioSequence,
  resolveQuickReviewAudioSettings,
} from "../utils/audioSequence";
import {
  advanceQuickReviewSession,
  continueFromPeriodicPause,
  getActiveReplayCardIndices,
  getCheckpointGroupCardIds,
  getEffectiveCardIndex,
  getPeriodicPauseGroupSize,
  normalizeAutoContinueSeconds,
  restartSessionForNextLoopCycle,
  shouldTriggerCheckpointAfterIndex,
  startRepeatLastGroup,
  startRepeatSelectedCards,
  stepBackwardQuickReviewSession,
} from "../utils/quickReviewPeriodicPause";
import {
  getPeriodicPauseCheckpointKey,
  PeriodicPauseChimePlayer,
  shouldTriggerCheckpointChime,
} from "../utils/periodicPauseChime";
import {
  CardTransitionSoundPlayer,
  normalizeCardTransitionSound,
} from "../utils/cardTransitionSound";
import {
  CheckpointMusicPlayer,
  normalizeCheckpointMusicTrackId,
} from "../utils/checkpointMusic";
import {
  createCheckpointAutoContinueController,
  shouldEnableCheckpointAutoContinue,
  type CheckpointAutoContinueController,
} from "../utils/checkpointAutoContinue";
import type {
  AudioSequenceStep,
  CardTemplate,
  Flashcard,
  LightReviewGradeAction,
  QuickReviewSession,
  QuickReviewAudioSettings,
  StarRating,
} from "../types";
import { DEFAULT_QUICK_REVIEW_AUDIO } from "../types";

export type ReviewCardState = "AUDIO_PLAYING" | "CARD_COUNTDOWN";

export const QuickReviewPlayerPage: React.FC = () => {
  const navigate = useNavigate();
  const { t, formatNumber, isRTL, language, direction } = useLanguage();
  const { user } = useAuth();

  const [session, setSession] = useState<QuickReviewSession | null>(null);
  const [template, setTemplate] = useState<CardTemplate | null>(null);
  const [currentCard, setCurrentCard] = useState<Flashcard | null>(null);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [loading, setLoading] = useState(true);
  const [isCompleted, setIsCompleted] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isAudioSettingsOpen, setIsAudioSettingsOpen] = useState(false);
  const [isInlineMeaningOpen, setIsInlineMeaningOpen] = useState(false);
  const [isRevealed, setIsRevealed] = useState(false);
  const [isEnergySavingMode, setIsEnergySavingMode] = useState<boolean>(false);
  const handleToggleEnergySavingMode = useCallback(() => {
    autoContinueControllerRef.current?.resetInactivity();
    setIsEnergySavingMode((prev) => !prev);
  }, []);
  const handleExitEnergySavingMode = useCallback(() => {
    setIsEnergySavingMode(false);
  }, []);
  const handleCheckpointUserActivity = useCallback(() => {
    autoContinueControllerRef.current?.resetInactivity();
  }, []);
  const [checkpointGroupCards, setCheckpointGroupCards] = useState<
    CheckpointGroupCardItem[]
  >([]);
  const [selectedCheckpointCardIds, setSelectedCheckpointCardIds] = useState<
    string[]
  >([]);

  // Explicit state management: AUDIO_PLAYING vs CARD_COUNTDOWN
  const [reviewState, setReviewState] = useState<ReviewCardState>("CARD_COUNTDOWN");
  const reviewStateRef = useRef<ReviewCardState>("CARD_COUNTDOWN");

  const setReviewCardState = (state: ReviewCardState) => {
    reviewStateRef.current = state;
    setReviewState(state);
  };

  // Audio settings for Quick Review (persisted across sessions)
  const [audioSettings, setAudioSettings] =
    useState<QuickReviewAudioSettings>(DEFAULT_QUICK_REVIEW_AUDIO);

  // Screen Wake Lock: Keep screen awake during review (gated until session & saved preference load)
  const [keepScreenAwake, setKeepScreenAwake] = useState<boolean>(false);

  // Background Playback: Continue audio review with screen locked
  const [backgroundPlayback, setBackgroundPlayback] = useState<boolean>(false);

  const audioSettingsRef = useRef<QuickReviewAudioSettings>(audioSettings);
  const backgroundPlaybackRef = useRef<boolean>(false);
  const sessionRef = useRef<QuickReviewSession | null>(null);
  const isPlayingRef = useRef<boolean>(false);
  const isCompletedRef = useRef<boolean>(false);
  isCompletedRef.current = isCompleted;

  const shouldHoldWakeLock = resolveSessionWakeLockEnabled({
    loading,
    isCompleted,
    hasSession: Boolean(session),
    keepScreenAwake,
  });

  const { recover: recoverWakeLock } = useWakeLock(shouldHoldWakeLock, {
    getContext: () => {
      if (isCompletedRef.current) return "completed";
      const pp = sessionRef.current?.periodicPause;
      if (pp?.enabled && pp.phase === "paused_checkpoint") return "checkpoint";
      return isPlayingRef.current ? "playing" : "paused";
    },
  });
  const bgEngineRef = useRef<QuickReviewBackgroundAudioEngine | null>(null);
  const autoContinueControllerRef =
    useRef<CheckpointAutoContinueController | null>(null);
  const handleContinueFromCheckpointRef = useRef<
    (options?: { isAutoContinue?: boolean }) => void
  >(() => {});
  const handleNaturalCardCompleteRef = useRef<() => void>(() => {});
  const handleNextRef = useRef<() => void>(() => {});
  const handlePreviousRef = useRef<() => void>(() => {});
  const inFlightLightGradesRef = useRef<Set<string>>(new Set());
  const activeSequenceTokenRef = useRef<number>(0);
  const currentlyPlayingTypeRef = useRef<QuickReviewAudioType | null>(null);
  const currentlyPlayingStepIdRef = useRef<string | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const speechRateRef = useRef<number>(1.0);
  const lastPlayedCheckpointKeyRef = useRef<string | null>(null);
  const cardLabelCacheRef = useRef<Map<string, string>>(new Map());
  const cardStarsCacheRef = useRef<Map<string, StarRating>>(new Map());

  // Isolated countdown & progress state (never triggers parent page re-renders during playback)
  const progressStoreRef = useRef<QuickReviewProgressStore | null>(null);
  if (!progressStoreRef.current) {
    progressStoreRef.current = new QuickReviewProgressStore();
  }
  const remainingMsRef = useRef<number>(8000);
  const totalDurationMsRef = useRef<number>(8000);
  const foregroundCardTokenRef = useRef<number>(0);
  const bgAnchorRef = useRef<{
    remainingMs: number;
    totalMs: number;
    perfNow: number;
    lastEngineMs: number;
  }>({
    remainingMs: 8000,
    totalMs: 8000,
    perfNow: 0,
    lastEngineMs: 8000,
  });

  const resetCountdownProgress = (durationMs: number) => {
    const safeDurationMs = Math.max(1, durationMs);
    foregroundCardTokenRef.current += 1;
    totalDurationMsRef.current = safeDurationMs;
    remainingMsRef.current = safeDurationMs;
    progressStoreRef.current?.setRatio(1);
  };

  const periodicPauseState = session?.periodicPause;
  const isCheckpointPaused = Boolean(
    periodicPauseState?.enabled &&
      periodicPauseState.phase === "paused_checkpoint"
  );
  const isRepeatingGroup = Boolean(
    periodicPauseState?.enabled &&
      periodicPauseState.phase === "repeating_group"
  );

  const isBackgroundEngineActive = Boolean(
    backgroundPlayback && session?.playbackMode === "auto"
  );

  const recordCardProgressIfNotRepeat = (cardId: string, isRepeat: boolean) => {
    if (isRepeat) return;
    DailyReviewTracker.markCardSeenToday(cardId);
    try {
      localStorage.setItem("quick_review_last_read_card_id", cardId);
      localStorage.setItem("last_read_card_id", cardId);
    } catch {}
  };

  const triggerLightReviewGrade = useCallback(
    (
      cardId: string,
      action: LightReviewGradeAction,
      options?: { isManual?: boolean; isRepeatOverride?: boolean }
    ): boolean => {
      const activeSession = sessionRef.current;
      const repeatFlag =
        options?.isRepeatOverride ??
        Boolean(
          activeSession?.periodicPause?.enabled &&
            activeSession.periodicPause.phase === "repeating_group"
        );
      if (
        !canGradeLightReviewCard({
          session: activeSession,
          cardId,
          isRepeatPass: repeatFlag,
          isManual: Boolean(options?.isManual),
          inFlightCardIds: inFlightLightGradesRef.current,
        }) ||
        !activeSession
      ) {
        return false;
      }

      inFlightLightGradesRef.current.add(cardId);
      const updatedSession = recordLightReviewCardGradeInSession(
        activeSession,
        cardId,
        action
      );
      sessionRef.current = updatedSession;
      setSession(updatedSession);
      SessionPreferencesService.saveActiveQuickReviewSession(updatedSession);

      void applyLightReviewGrade({ cardId, action })
        .catch((err) => {
          console.error("[LightReview] Failed to grade card:", err);
        })
        .finally(() => {
          inFlightLightGradesRef.current.delete(cardId);
        });

      return true;
    },
    []
  );

  // Keep refs in sync with state
  useEffect(() => {
    audioSettingsRef.current = audioSettings;
  }, [audioSettings]);

  useEffect(() => {
    backgroundPlaybackRef.current = backgroundPlayback;
  }, [backgroundPlayback]);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  const checkpointMusicTokenRef = useRef<number>(0);
  const pendingBgCheckpointMusicTokenRef = useRef<number>(0);
  const isModalOpenRef = useRef<boolean>(false);

  useEffect(() => {
    const open = isAudioSettingsOpen || isEditModalOpen;
    isModalOpenRef.current = open;
    if (open) {
      checkpointMusicTokenRef.current += 1;
      CheckpointMusicPlayer.stop();
    }
  }, [isAudioSettingsOpen, isEditModalOpen]);

  const stopCheckpointMusic = useCallback(() => {
    checkpointMusicTokenRef.current += 1;
    CheckpointMusicPlayer.stop();
  }, []);

  const startCheckpointMusicIfEligible = useCallback(
    (expectedToken: number) => {
      if (expectedToken !== checkpointMusicTokenRef.current) return;
      const latest = sessionRef.current;
      const pp = latest?.periodicPause;
      if (
        !pp ||
        !pp.enabled ||
        pp.phase !== "paused_checkpoint" ||
        !pp.musicEnabled ||
        isModalOpenRef.current
      ) {
        return;
      }
      const trackId = normalizeCheckpointMusicTrackId(pp.musicTrackId);
      void CheckpointMusicPlayer.startCheckpointMusic(trackId);
    },
    []
  );

  // Prime checkpoint chime, transition sound, and music players on the first user gesture
  useEffect(() => {
    if (typeof document === "undefined") return;
    const handleUnlockGesture = () => {
      if (!PeriodicPauseChimePlayer.isReady()) {
        PeriodicPauseChimePlayer.unlock();
      }
      if (!CardTransitionSoundPlayer.isReady()) {
        CardTransitionSoundPlayer.unlock();
      }
      if (!CheckpointMusicPlayer.isReady()) {
        CheckpointMusicPlayer.unlock();
      }
    };
    document.addEventListener("pointerdown", handleUnlockGesture, {
      capture: true,
      passive: true,
    });
    document.addEventListener("keydown", handleUnlockGesture, {
      capture: true,
      passive: true,
    });
    return () => {
      document.removeEventListener("pointerdown", handleUnlockGesture, {
        capture: true,
      });
      document.removeEventListener("keydown", handleUnlockGesture, {
        capture: true,
      });
    };
  }, []);

  // Deadline-based Auto-Continue controller for automatic periodic checkpoints
  useEffect(() => {
    const controller = createCheckpointAutoContinueController({
      playWarningAndWait: async () => {
        checkpointMusicTokenRef.current += 1;
        await CheckpointMusicPlayer.fadeOutAndStop(180);
        const latest = sessionRef.current;
        if (latest?.periodicPause?.soundEnabled === false) {
          return true;
        }
        return PeriodicPauseChimePlayer.playAndWaitUntilFinished();
      },
      stopWarning: () => {
        PeriodicPauseChimePlayer.stop();
      },
      onAutoContinue: () => {
        handleContinueFromCheckpointRef.current({ isAutoContinue: true });
      },
    });
    autoContinueControllerRef.current = controller;

    return () => {
      controller.destroy();
      if (autoContinueControllerRef.current === controller) {
        autoContinueControllerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const controller = autoContinueControllerRef.current;
    if (!controller) return;

    const shouldAutoContinue = shouldEnableCheckpointAutoContinue({
      isCheckpointPaused,
      periodicPauseEnabled: Boolean(session?.periodicPause?.enabled),
      autoContinueEnabled: session?.periodicPause?.autoContinue !== false,
      isCompleted,
      isModalOpen: isAudioSettingsOpen || isEditModalOpen,
    });

    if (shouldAutoContinue) {
      const timeoutMs =
        normalizeAutoContinueSeconds(
          session?.periodicPause?.autoContinueSeconds
        ) * 1000;
      controller.start(timeoutMs);
    } else {
      controller.cancel();
    }
  }, [
    isCheckpointPaused,
    session?.periodicPause?.enabled,
    session?.periodicPause?.autoContinue,
    session?.periodicPause?.autoContinueSeconds,
    session?.periodicPause?.completedUniqueCount,
    session?.periodicPause?.repeatPassCount,
    session?.loopCycle,
    isCompleted,
    isAudioSettingsOpen,
    isEditModalOpen,
  ]);

  useEffect(() => {
    if (currentCard) {
      const label = (currentCard.canonicalForm || currentCard.term || "").trim();
      if (label) {
        cardLabelCacheRef.current.set(currentCard.id, label);
      }
      const stars = (currentCard.stars ?? currentCard.star ?? 0) as StarRating;
      cardStarsCacheRef.current.set(currentCard.id, stars);
    }
  }, [currentCard]);

  // Load German labels & persisted star ratings for all cards in the current Periodic Pause group
  useEffect(() => {
    if (!isCheckpointPaused || !session) {
      return;
    }

    let cancelled = false;
    const groupIds = getCheckpointGroupCardIds(session);
    const groupIdSet = new Set(groupIds);
    const persistedSelected = (session.periodicPause?.selectedCardIds || []).filter(
      (id) => groupIdSet.has(id)
    );
    setSelectedCheckpointCardIds(persistedSelected);

    const buildItems = () =>
      groupIds.map((id) => ({
        id,
        label: cardLabelCacheRef.current.get(id) || "...",
        stars: (cardStarsCacheRef.current.get(id) ?? 0) as StarRating,
      }));

    setCheckpointGroupCards(buildItems());

    if (groupIds.length > 0) {
      Promise.all(groupIds.map((id) => flashcardRepo.getById(id)))
        .then((fetched) => {
          if (cancelled) return;
          fetched.forEach((card, idx) => {
            if (card) {
              const label = (card.canonicalForm || card.term || "").trim();
              if (label) {
                cardLabelCacheRef.current.set(groupIds[idx], label);
              }
              const stars = (card.stars ?? card.star ?? 0) as StarRating;
              cardStarsCacheRef.current.set(groupIds[idx], stars);
            }
          });
          setCheckpointGroupCards(buildItems());
        })
        .catch(() => {});
    }

    return () => {
      cancelled = true;
    };
  }, [
    isCheckpointPaused,
    session?.periodicPause?.groupStartIndex,
    session?.periodicPause?.groupEndIndex,
    session?.cardIds.length,
    session?.loopCycle,
  ]);

  const destroyBackgroundEngine = () => {
    if (bgEngineRef.current) {
      bgEngineRef.current.destroy();
      bgEngineRef.current = null;
    }
  };

  const startBackgroundEngine = (
    activeSession: QuickReviewSession,
    activeAudioSettings: QuickReviewAudioSettings,
    initialCard: Flashcard | null,
    shouldPlay: boolean
  ) => {
    destroyBackgroundEngine();
    stopCurrentAudio();

    const pp = activeSession.periodicPause;
    if (pp?.enabled && pp.phase === "paused_checkpoint") {
      isPlayingRef.current = false;
      setIsPlaying(false);
      setReviewCardState("CARD_COUNTDOWN");
      return;
    }

    const isRepeatPass = Boolean(pp?.enabled && pp.phase === "repeating_group");
    const activeReplayIndices = isRepeatPass
      ? getActiveReplayCardIndices(pp, activeSession.cardIds.length)
      : [];
    const engineCardIds = isRepeatPass
      ? activeReplayIndices.map((idx) => activeSession.cardIds[idx])
      : activeSession.cardIds;
    const engineStartIndex =
      isRepeatPass && pp ? pp.repeatOffset : activeSession.currentIndex;

    const engine = new QuickReviewBackgroundAudioEngine({
      cardIds: engineCardIds,
      startIndex: engineStartIndex,
      audioSettings: activeAudioSettings,
      durationSeconds: activeSession.durationSeconds || 8,
      speechRate: speechRateRef.current,
      initialCard,
      continuousLoop: !isRepeatPass && Boolean(activeSession.continuousLoop),
      cardTransitionSoundEnabled: Boolean(
        activeSession.cardTransitionSoundEnabled
      ),
      cardTransitionSound: normalizeCardTransitionSound(
        activeSession.cardTransitionSound
      ),
      shouldPauseAfterCard: (localCardIndex: number) => {
        if (isRepeatPass) {
          return localCardIndex === engineCardIds.length - 1;
        }
        const latestSession = sessionRef.current || activeSession;
        return shouldTriggerCheckpointAfterIndex(
          latestSession.periodicPause,
          localCardIndex,
          latestSession.cardIds.length
        );
      },
      shouldPlayPauseSound: () => {
        const latestSession = sessionRef.current || activeSession;
        return latestSession.periodicPause?.soundEnabled !== false;
      },
      callbacks: {
        onCardChange: (localCardIndex, card) => {
          recordCardProgressIfNotRepeat(card.id, isRepeatPass);

          setIsRevealed(false);
          setCurrentCard(card);
          const cardDurationMs =
            ((sessionRef.current?.durationSeconds || activeSession.durationSeconds) ||
              8) * 1000;
          totalDurationMsRef.current = cardDurationMs;
          remainingMsRef.current = cardDurationMs;
          bgAnchorRef.current = {
            remainingMs: cardDurationMs,
            totalMs: cardDurationMs,
            perfNow: typeof performance !== "undefined" ? performance.now() : Date.now(),
            lastEngineMs: cardDurationMs,
          };
          progressStoreRef.current?.setRatio(1);

          const base = sessionRef.current || activeSession;
          const updated: QuickReviewSession =
            isRepeatPass && base.periodicPause
              ? {
                  ...base,
                  periodicPause: {
                    ...base.periodicPause,
                    repeatOffset: localCardIndex,
                  },
                }
              : {
                  ...base,
                  currentIndex: localCardIndex,
                };
          sessionRef.current = updated;
          setSession(updated);
          SessionPreferencesService.saveActiveQuickReviewSession(updated);
        },
        onPhaseChange: (phase) => {
          setReviewCardState(phase);
        },
        onTimeLeftChange: (ms) => {
          const totalMs = Math.max(
            1,
            totalDurationMsRef.current ||
              ((sessionRef.current?.durationSeconds || activeSession.durationSeconds) || 8) *
                1000
          );
          const clampedMs = Math.max(0, Math.min(totalMs, ms));
          remainingMsRef.current = clampedMs;
          bgAnchorRef.current = {
            remainingMs: clampedMs,
            totalMs,
            perfNow: typeof performance !== "undefined" ? performance.now() : Date.now(),
            lastEngineMs: clampedMs,
          };
          progressStoreRef.current?.setRatio(clampedMs / totalMs);
        },
        onRevealBack: () => {
          setIsRevealed(true);
        },
        onPlaybackStateChange: (playing) => {
          isPlayingRef.current = playing;
          setIsPlaying(playing);
          if (sessionRef.current) {
            const updated: QuickReviewSession = {
              ...sessionRef.current,
              isPlaying: playing,
            };
            sessionRef.current = updated;
            SessionPreferencesService.saveActiveQuickReviewSession(updated);
          }
        },
        onCheckpointReached: () => {
          const latest = sessionRef.current || activeSession;
          const outcome = advanceQuickReviewSession(latest);
          const musicToken = ++checkpointMusicTokenRef.current;
          pendingBgCheckpointMusicTokenRef.current = musicToken;
          CheckpointMusicPlayer.stop();
          if (outcome.kind === "checkpoint_paused") {
            if (outcome.session.periodicPause) {
              lastPlayedCheckpointKeyRef.current =
                getPeriodicPauseCheckpointKey(
                  outcome.session.periodicPause,
                  outcome.session.loopCycle || 1
                );
            }
            sessionRef.current = outcome.session;
            setSession(outcome.session);
            SessionPreferencesService.saveActiveQuickReviewSession(
              outcome.session
            );
          }
          isPlayingRef.current = false;
          setIsPlaying(false);
          setReviewCardState("CARD_COUNTDOWN");
        },
        onCheckpointChimeFinished: () => {
          startCheckpointMusicIfEligible(
            pendingBgCheckpointMusicTokenRef.current
          );
        },
        onCheckpointChimeFailed: () => {
          const latest = sessionRef.current || activeSession;
          const token = pendingBgCheckpointMusicTokenRef.current;
          if (latest.periodicPause?.soundEnabled !== false) {
            void PeriodicPauseChimePlayer.playAndWaitUntilFinished().finally(
              () => {
                startCheckpointMusicIfEligible(token);
              }
            );
          } else {
            startCheckpointMusicIfEligible(token);
          }
        },
        onLoopCycleRestart: () => {
          lastPlayedCheckpointKeyRef.current = null;
          const base = sessionRef.current || activeSession;
          const nextCycleSession = restartSessionForNextLoopCycle(base);
          sessionRef.current = nextCycleSession;
          setSession(nextCycleSession);
          SessionPreferencesService.saveActiveQuickReviewSession(
            nextCycleSession
          );
        },
        onCardCompleted: (_localCardIndex, completedCardId) => {
          const latest = sessionRef.current || activeSession;
          if (latest?.isLightReview && !isRepeatPass) {
            triggerLightReviewGrade(completedCardId, "promote", {
              isManual: false,
              isRepeatOverride: isRepeatPass,
            });
          }
        },
        onComplete: () => {
          bgEngineRef.current = null;
          isPlayingRef.current = false;
          setIsCompleted(true);
          setIsPlaying(false);
          setReviewCardState("CARD_COUNTDOWN");
          SessionPreferencesService.clearActiveQuickReviewSession();
        },
        onMediaNext: () => {
          handleNextRef.current();
        },
        onMediaPrevious: () => {
          handlePreviousRef.current();
        },
        getMediaSubtitle: (cardIndex, totalCards) => {
          if (isRepeatPass) {
            const templateStr =
              pp?.repeatMode === "selected"
                ? t.quickReview.periodicPauseRepeatingSelectedBanner
                : t.quickReview.periodicPauseRepeatingBanner;
            return templateStr
              .replace("{current}", String(cardIndex + 1))
              .replace(/\{count\}/g, String(totalCards));
          }
          return `${cardIndex + 1} / ${totalCards} • ${t.quickReview.setupTitle}`;
        },
        getCheckpointMediaTitle: () =>
          t.quickReview.periodicPauseMediaPausedTitle,
      },
    });

    bgEngineRef.current = engine;
    engine.startAtCard(engineStartIndex, shouldPlay);
  };

  const handleOpenEdit = () => {
    stopCheckpointMusic();
    if (bgEngineRef.current) {
      bgEngineRef.current.pause();
    } else {
      isPlayingRef.current = false;
      setIsPlaying(false);
      stopCurrentAudio();
      setReviewCardState("CARD_COUNTDOWN");
    }
    setIsEditModalOpen(true);
  };

  useEffect(() => {
    loadSession();
    return () => {
      destroyBackgroundEngine();
      stopCurrentAudio();
      PeriodicPauseChimePlayer.stop();
      CardTransitionSoundPlayer.stop();
      CheckpointMusicPlayer.stop();
    };
  }, []);

  // Reset countdown bar whenever active card index, repeat offset, or duration changes (foreground mode)
  useEffect(() => {
    if (session && !isBackgroundEngineActive) {
      resetCountdownProgress((session.durationSeconds || 8) * 1000);
    }
  }, [
    session?.currentIndex,
    session?.loopCycle,
    session?.periodicPause?.phase,
    session?.periodicPause?.repeatOffset,
    session?.periodicPause?.repeatPassCount,
    session?.periodicPause?.repeatMode,
    session?.durationSeconds,
    isBackgroundEngineActive,
  ]);

  const isForegroundTickActive = Boolean(
    !loading &&
      !isBackgroundEngineActive &&
      !isCheckpointPaused &&
      isPlaying &&
      session &&
      !isCompleted &&
      session.playbackMode === "auto" &&
      !isEditModalOpen &&
      !isAudioSettingsOpen &&
      !isInlineMeaningOpen &&
      reviewState !== "AUDIO_PLAYING"
  );

  // Foreground countdown timer using performance.now() + requestAnimationFrame (zero parent re-renders)
  useEffect(() => {
    if (!isForegroundTickActive || !session) {
      return;
    }

    const totalMs = Math.max(1, (session.durationSeconds || 8) * 1000);
    totalDurationMsRef.current = totalMs;
    const myToken = foregroundCardTokenRef.current;

    const handle = startForegroundCountdown({
      totalDurationMs: totalMs,
      initialRemainingMs: remainingMsRef.current,
      isStale: () => foregroundCardTokenRef.current !== myToken,
      onProgressRatio: (ratio, remainingMs) => {
        remainingMsRef.current = remainingMs;
        progressStoreRef.current?.setRatio(ratio);
      },
      onComplete: () => {
        // Executed via requestAnimationFrame / timeout outside any React state updater
        handleNaturalCardCompleteRef.current();
      },
    });

    return () => {
      const leftMs = handle.stop();
      if (!handle.hasCompleted() && foregroundCardTokenRef.current === myToken) {
        remainingMsRef.current = leftMs;
      }
    };
  }, [
    isForegroundTickActive,
    session?.currentIndex,
    session?.loopCycle,
    session?.periodicPause?.phase,
    session?.periodicPause?.repeatOffset,
    session?.periodicPause?.repeatPassCount,
    session?.periodicPause?.repeatMode,
    session?.durationSeconds,
  ]);

  // Background mode visual progress synchronization:
  // Audio engine remains the authoritative timer; rAF only smooths visible UI and stops when hidden/locked.
  useEffect(() => {
    if (
      !isBackgroundEngineActive ||
      !session ||
      session.playbackMode !== "auto" ||
      isCheckpointPaused ||
      isCompleted
    ) {
      return;
    }

    let rafId: number | null = null;
    let disposed = false;

    const syncFromBackgroundEngine = () => {
      const engine = bgEngineRef.current;
      const state = engine?.getCountdownState();
      const now =
        typeof performance !== "undefined" ? performance.now() : Date.now();
      if (state) {
        totalDurationMsRef.current = state.totalMs;
        remainingMsRef.current = state.remainingMs;
        bgAnchorRef.current = {
          remainingMs: state.remainingMs,
          totalMs: state.totalMs,
          perfNow: now,
          lastEngineMs: state.remainingMs,
        };
        progressStoreRef.current?.setRatio(state.remainingMs / state.totalMs);
      } else if (reviewState === "AUDIO_PLAYING") {
        const durMs = Math.max(1, (session.durationSeconds || 8) * 1000);
        totalDurationMsRef.current = durMs;
        remainingMsRef.current = durMs;
        bgAnchorRef.current = {
          remainingMs: durMs,
          totalMs: durMs,
          perfNow: now,
          lastEngineMs: durMs,
        };
        progressStoreRef.current?.setRatio(1);
      }
      return state;
    };

    const step = () => {
      if (disposed) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        rafId = null;
        return;
      }

      const now =
        typeof performance !== "undefined" ? performance.now() : Date.now();
      const state = bgEngineRef.current?.getCountdownState();
      if (state) {
        totalDurationMsRef.current = state.totalMs;
        if (state.remainingMs !== bgAnchorRef.current.lastEngineMs) {
          bgAnchorRef.current = {
            remainingMs: state.remainingMs,
            totalMs: state.totalMs,
            perfNow: now,
            lastEngineMs: state.remainingMs,
          };
        }
        const elapsedSinceAnchor = state.isPlaying
          ? Math.max(0, now - bgAnchorRef.current.perfNow)
          : 0;
        const visualRemainingMs = Math.max(
          0,
          bgAnchorRef.current.remainingMs - Math.min(elapsedSinceAnchor, 300)
        );
        remainingMsRef.current = state.remainingMs;
        progressStoreRef.current?.setRatio(visualRemainingMs / state.totalMs);
      }

      if (reviewState === "CARD_COUNTDOWN" && isPlaying) {
        rafId = requestAnimationFrame(step);
      } else {
        rafId = null;
      }
    };

    const startLoopIfVisible = () => {
      if (disposed) return;
      if (
        reviewState === "CARD_COUNTDOWN" &&
        isPlaying &&
        (typeof document === "undefined" || document.visibilityState !== "hidden")
      ) {
        if (rafId === null && typeof requestAnimationFrame === "function") {
          rafId = requestAnimationFrame(step);
        }
      }
    };

    const handleVisibilityOrFocus = () => {
      if (disposed) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        if (rafId !== null && typeof cancelAnimationFrame === "function") {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
        return;
      }
      syncFromBackgroundEngine();
      startLoopIfVisible();
    };

    syncFromBackgroundEngine();
    startLoopIfVisible();

    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    }
    if (typeof window !== "undefined") {
      window.addEventListener("focus", handleVisibilityOrFocus);
      window.addEventListener("pageshow", handleVisibilityOrFocus);
    }

    return () => {
      disposed = true;
      if (rafId !== null && typeof cancelAnimationFrame === "function") {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      }
      if (typeof window !== "undefined") {
        window.removeEventListener("focus", handleVisibilityOrFocus);
        window.removeEventListener("pageshow", handleVisibilityOrFocus);
      }
    };
  }, [
    isBackgroundEngineActive,
    session?.playbackMode,
    session?.durationSeconds,
    session?.currentIndex,
    session?.loopCycle,
    session?.periodicPause?.repeatOffset,
    session?.periodicPause?.repeatPassCount,
    isCheckpointPaused,
    isCompleted,
    isPlaying,
    reviewState,
  ]);

  // Keyboard navigation support (Arrow keys, Space for play/pause, Esc for modals)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }

      if (e.key === "Escape") {
        if (isAudioSettingsOpen) {
          setIsAudioSettingsOpen(false);
          return;
        }
        if (isEditModalOpen) {
          setIsEditModalOpen(false);
          return;
        }
      }

      // Do not navigate cards if a modal, inline meaning menu, or periodic checkpoint is active
      if (
        isAudioSettingsOpen ||
        isEditModalOpen ||
        isInlineMeaningOpen ||
        isCheckpointPaused
      ) {
        return;
      }

      if (e.key === "ArrowLeft") {
        e.preventDefault();
        handleNext();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        handlePrevious();
      } else if (e.key === " " && session?.playbackMode === "auto") {
        e.preventDefault();
        togglePlayPause();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    session,
    isAudioSettingsOpen,
    isEditModalOpen,
    isInlineMeaningOpen,
    isCheckpointPaused,
    isPlaying,
  ]);

  /**
   * Immediately stops any currently playing audio and cancels any ongoing playlist sequence.
   */
  const stopCurrentAudio = () => {
    activeSequenceTokenRef.current += 1;
    currentlyPlayingTypeRef.current = null;
    currentlyPlayingStepIdRef.current = null;
    CardTransitionSoundPlayer.stop();
    AudioService.stop();
  };

  /**
   * Plays a single playlist item with cancellation check.
   */
  const playAudioItem = async (
    item: QuickReviewPlaylistItem,
    token: number,
    isCancelled: () => boolean
  ): Promise<void> => {
    if (isCancelled()) return;
    currentlyPlayingTypeRef.current = item.type;
    currentlyPlayingStepIdRef.current = item.stepId ?? null;

    try {
      await AudioService.speak({
        text: item.text,
        language: item.language,
        speed: speechRateRef.current,
      });
    } catch (err) {
      console.warn("Quick Review audio playback error:", err);
    }

    if (currentlyPlayingStepIdRef.current === (item.stepId ?? null)) {
      currentlyPlayingStepIdRef.current = null;
    }
    if (currentlyPlayingTypeRef.current === item.type) {
      currentlyPlayingTypeRef.current = null;
    }
  };

  /**
   * Plays enabled audio steps sequentially in user-configured order,
   * skipping disabled steps without TTS calls or unnecessary silence gaps.
   * The countdown MUST remain paused during the entire sequence.
   */
  const playCardAudioSequence = async (
    card: Flashcard,
    settingsToUse: QuickReviewAudioSettings,
    options?: { playTransitionSound?: boolean }
  ) => {
    stopCurrentAudio();
    const token = ++activeSequenceTokenRef.current;
    const isCancelled = () => token !== activeSequenceTokenRef.current;

    const effectiveSequence = getEffectiveAudioSequence(settingsToUse);

    // Determine enabled and available audio items in configured sequential order
    const itemsToPlay: {
      stepId: string;
      type: QuickReviewAudioType;
      text: string;
      language: "de" | "fa" | "en";
    }[] = [];
    for (const step of effectiveSequence) {
      if (!step.enabled) continue;
      const itemAudio = getQuickReviewItemAudio(card, step.type);
      if (itemAudio) {
        itemsToPlay.push({
          stepId: step.id,
          type: step.type,
          text: itemAudio.text,
          language: itemAudio.language,
        });
      }
    }

    const activeSessionForTransition = sessionRef.current;
    const shouldPlayTransition = Boolean(
      options?.playTransitionSound &&
        activeSessionForTransition?.cardTransitionSoundEnabled
    );

    // If no audio or transition sound applies, transition immediately to CARD_COUNTDOWN
    if (!shouldPlayTransition && itemsToPlay.length === 0) {
      setReviewCardState("CARD_COUNTDOWN");
      return;
    }

    const isStepStillEnabled = (
      stepId: string,
      fallbackType: QuickReviewAudioType
    ): boolean => {
      const liveSeq = audioSettingsRef.current.sequence;
      if (Array.isArray(liveSeq)) {
        const found = liveSeq.find((s) => s.id === stepId);
        return found ? found.enabled : false;
      }
      return Boolean(audioSettingsRef.current[fallbackType]);
    };

    // State: AUDIO_PLAYING - countdown timer MUST NOT decrement
    setReviewCardState("AUDIO_PLAYING");

    try {
      if (shouldPlayTransition && activeSessionForTransition) {
        const soundId = normalizeCardTransitionSound(
          activeSessionForTransition.cardTransitionSound
        );
        await CardTransitionSoundPlayer.playAndWaitUntilFinished(soundId);
        if (isCancelled()) return;
      }

      for (let i = 0; i < itemsToPlay.length; i++) {
        if (isCancelled()) break;
        const item = itemsToPlay[i];

        // Check current settings dynamically in case an option was toggled off or removed during sequence
        if (!isStepStillEnabled(item.stepId, item.type)) {
          continue;
        }

        // Reveal the standard card back when Persian meaning, German example, or transformed example begins playing
        if (
          item.type === "persianMeaning" ||
          item.type === "germanExample" ||
          item.type === "transformedExample"
        ) {
          setIsRevealed(true);
        }

        await playAudioItem(
          {
            stepId: item.stepId,
            type: item.type,
            text: item.text,
            language: item.language,
            label: "",
          },
          token,
          isCancelled
        );

        if (isCancelled()) break;

        // Gap between sequential audios if there are more enabled items
        const hasMoreItems = itemsToPlay
          .slice(i + 1)
          .some((nextItem) =>
            isStepStillEnabled(nextItem.stepId, nextItem.type)
          );

        if (hasMoreItems) {
          const gapMs = Math.max(
            0,
            Math.round(((audioSettingsRef.current.intervalSeconds ?? 1) * 1000))
          );
          if (gapMs > 0) {
            await new Promise((resolve) => setTimeout(resolve, gapMs));
          }
        }
      }
    } finally {
      // Transition to CARD_COUNTDOWN once the entire audio sequence finishes
      if (!isCancelled()) {
        setReviewCardState("CARD_COUNTDOWN");
      }
    }
  };

  const loadSession = async () => {
    setLoading(true);
    try {
      const parsed = SessionPreferencesService.loadActiveQuickReviewSession();
      if (!parsed) {
        navigate("/quick-review/setup");
        return;
      }

      // Load initial audio settings from session, settingsRepo, or sessionStorage
      let resolvedAudioSettings = DEFAULT_QUICK_REVIEW_AUDIO;
      if (parsed.audioSettings) {
        resolvedAudioSettings = parsed.audioSettings;
      } else {
        try {
          const storedAudio = sessionStorage.getItem("quick_review_audio_settings");
          if (storedAudio) {
            resolvedAudioSettings = JSON.parse(storedAudio);
          }
        } catch {}
      }

      // Load keepScreenAwake preference
      let resolvedKeepAwake = true;
      if (parsed.keepScreenAwake !== undefined) {
        resolvedKeepAwake = parsed.keepScreenAwake;
      } else {
        try {
          const storedKeepAwake = sessionStorage.getItem("quick_review_keep_screen_awake");
          if (storedKeepAwake) {
            resolvedKeepAwake = JSON.parse(storedKeepAwake);
          }
        } catch {}
      }

      // Load backgroundPlayback & cardTransitionSound preferences
      let resolvedBackgroundPlayback = Boolean(parsed.backgroundPlayback);
      let resolvedCardTransitionSoundEnabled =
        typeof parsed.cardTransitionSoundEnabled === "boolean"
          ? parsed.cardTransitionSoundEnabled
          : false;
      let resolvedCardTransitionSound =
        parsed.cardTransitionSound !== undefined
          ? normalizeCardTransitionSound(parsed.cardTransitionSound)
          : undefined;

      // Check app settings for speechRate or persistent settings
      try {
        const appSettings = await settingsRepo.get();
        if (appSettings?.audio?.speechRate) {
          speechRateRef.current = appSettings.audio.speechRate;
        }
        if (appSettings?.quickReviewAudio && !parsed.audioSettings) {
          resolvedAudioSettings = appSettings.quickReviewAudio;
        }
        const savedQrWake =
          appSettings?.quickReview?.keepScreenAwake ?? appSettings?.keepScreenAwake;
        if (savedQrWake !== undefined && parsed.keepScreenAwake === undefined) {
          resolvedKeepAwake = savedQrWake;
        }
        if (
          parsed.backgroundPlayback === undefined &&
          typeof appSettings?.quickReview?.backgroundPlayback === "boolean"
        ) {
          resolvedBackgroundPlayback = appSettings.quickReview.backgroundPlayback;
        }
        if (
          parsed.cardTransitionSoundEnabled === undefined &&
          typeof appSettings?.quickReview?.cardTransitionSoundEnabled === "boolean"
        ) {
          resolvedCardTransitionSoundEnabled =
            appSettings.quickReview.cardTransitionSoundEnabled;
        }
        if (resolvedCardTransitionSound === undefined) {
          resolvedCardTransitionSound = normalizeCardTransitionSound(
            appSettings?.quickReview?.cardTransitionSound
          );
        }
      } catch {}

      resolvedAudioSettings = resolveQuickReviewAudioSettings(resolvedAudioSettings);
      setAudioSettings(resolvedAudioSettings);
      audioSettingsRef.current = resolvedAudioSettings;
      setKeepScreenAwake(resolvedKeepAwake);
      setBackgroundPlayback(resolvedBackgroundPlayback);
      backgroundPlaybackRef.current = resolvedBackgroundPlayback;

      const tpl = await templateRepo.getDefault();

      const resolvedSession: QuickReviewSession = {
        ...parsed,
        backgroundPlayback: resolvedBackgroundPlayback,
        cardTransitionSoundEnabled: resolvedCardTransitionSoundEnabled,
        cardTransitionSound: normalizeCardTransitionSound(
          resolvedCardTransitionSound
        ),
      };
      const isRestoredPausedCheckpoint = Boolean(
        resolvedSession.periodicPause?.enabled &&
          resolvedSession.periodicPause.phase === "paused_checkpoint"
      );
      const isRestoredRepeat = Boolean(
        resolvedSession.periodicPause?.enabled &&
          resolvedSession.periodicPause.phase === "repeating_group"
      );
      const initialPlaying =
        !isRestoredPausedCheckpoint &&
        resolvedSession.playbackMode === "auto" &&
        resolvedSession.isPlaying;

      const normalizedResolvedSession: QuickReviewSession = isRestoredPausedCheckpoint
        ? { ...resolvedSession, isPlaying: false }
        : resolvedSession;

      sessionRef.current = normalizedResolvedSession;
      isPlayingRef.current = initialPlaying;
      setSession(normalizedResolvedSession);
      setTemplate(tpl);
      setIsPlaying(initialPlaying);

      if (normalizedResolvedSession.cardIds.length > 0) {
        const effectiveIdx = getEffectiveCardIndex(normalizedResolvedSession);
        const activeCardId = normalizedResolvedSession.cardIds[effectiveIdx];

        if (isRestoredPausedCheckpoint) {
          // Restored at a periodic checkpoint: stay paused without playing audio or replaying the pause chime
          if (normalizedResolvedSession.periodicPause) {
            lastPlayedCheckpointKeyRef.current =
              getPeriodicPauseCheckpointKey(
                normalizedResolvedSession.periodicPause,
                normalizedResolvedSession.loopCycle || 1
              );
          }
          const card = await flashcardRepo.getById(activeCardId);
          setCurrentCard(card || null);
          setReviewCardState("CARD_COUNTDOWN");
        } else if (
          resolvedBackgroundPlayback &&
          normalizedResolvedSession.playbackMode === "auto"
        ) {
          const firstCard = await flashcardRepo.getById(activeCardId);
          if (firstCard) {
            setCurrentCard(firstCard);
          }
          startBackgroundEngine(
            normalizedResolvedSession,
            resolvedAudioSettings,
            firstCard || null,
            initialPlaying
          );
        } else {
          await loadCard(activeCardId, resolvedAudioSettings, {
            isRepeat: isRestoredRepeat,
          });
        }
      }
    } catch (err) {
      console.error(err);
      navigate("/quick-review/setup");
    } finally {
      setLoading(false);
    }
  };

  const loadCard = async (
    cardId: string,
    currentAudioSettings: QuickReviewAudioSettings = audioSettingsRef.current,
    options?: { isRepeat?: boolean; playTransitionSound?: boolean }
  ) => {
    const isRepeat = Boolean(options?.isRepeat);
    // Record card as seen today only during normal (non-repeat) progression
    recordCardProgressIfNotRepeat(cardId, isRepeat);

    stopCurrentAudio();
    const loadToken = activeSequenceTokenRef.current;
    setIsRevealed(false);
    // Reset countdown to the full duration for the new card
    const activeDuration = sessionRef.current?.durationSeconds || session?.durationSeconds || 8;
    resetCountdownProgress(activeDuration * 1000);
    if (
      options?.playTransitionSound &&
      sessionRef.current?.cardTransitionSoundEnabled
    ) {
      setReviewCardState("AUDIO_PLAYING");
    }

    const card = await flashcardRepo.getById(cardId);
    if (loadToken !== activeSequenceTokenRef.current) return;
    setCurrentCard(card || null);

    if (card) {
      playCardAudioSequence(card, currentAudioSettings, {
        playTransitionSound: options?.playTransitionSound,
      });
    } else {
      setReviewCardState("CARD_COUNTDOWN");
    }
  };

  const handleCycleStar = async () => {
    if (!currentCard) return;
    const currentStars = (currentCard.stars ?? currentCard.star ?? 0) as StarRating;
    const nextStars = ((currentStars + 1) % 3) as StarRating;
    const nextStarred = nextStars > 0;
    const updated: Flashcard = {
      ...currentCard,
      starred: nextStarred,
      stars: nextStars,
      star: nextStars,
      updatedAt: new Date().toISOString(),
    };
    cardStarsCacheRef.current.set(updated.id, nextStars);
    setCurrentCard(updated);
    await flashcardRepo.save(updated);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("leitner-data-sync"));
    }
  };

  const handleSetCheckpointCardStars = async (
    cardId: string,
    targetStars: 1 | 2
  ) => {
    autoContinueControllerRef.current?.resetInactivity();
    const existingStars = (cardStarsCacheRef.current.get(cardId) ?? 0) as StarRating;
    const nextStars = toggleCheckpointCardStarRating(existingStars, targetStars);
    const nextStarred = nextStars > 0;

    cardStarsCacheRef.current.set(cardId, nextStars);
    setCheckpointGroupCards((prev) =>
      prev.map((item) =>
        item.id === cardId ? { ...item, stars: nextStars } : item
      )
    );

    const cardToUpdate =
      currentCard?.id === cardId
        ? currentCard
        : await flashcardRepo.getById(cardId);
    if (!cardToUpdate) return;

    const updated: Flashcard = {
      ...cardToUpdate,
      starred: nextStarred,
      stars: nextStars,
      star: nextStars,
      updatedAt: new Date().toISOString(),
    };

    if (currentCard?.id === cardId) {
      setCurrentCard(updated);
    }
    await flashcardRepo.save(updated);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("leitner-data-sync"));
    }
  };

  const handleNext = () => {
    const activeSession = sessionRef.current || session;
    if (!activeSession) return;
    const prevCardId =
      activeSession.cardIds[getEffectiveCardIndex(activeSession)];

    const outcome = advanceQuickReviewSession(activeSession);

    if (outcome.kind === "checkpoint_paused") {
      const wasAlreadyPausedAtCheckpoint =
        activeSession.periodicPause?.phase === "paused_checkpoint";
      foregroundCardTokenRef.current += 1;
      destroyBackgroundEngine();
      stopCurrentAudio();
      isPlayingRef.current = false;
      setIsPlaying(false);
      setReviewCardState("CARD_COUNTDOWN");
      sessionRef.current = outcome.session;
      setSession(outcome.session);
      SessionPreferencesService.saveActiveQuickReviewSession(outcome.session);

      const nextPauseState = outcome.session.periodicPause;
      if (nextPauseState) {
        const musicToken = ++checkpointMusicTokenRef.current;
        if (!wasAlreadyPausedAtCheckpoint) {
          CheckpointMusicPlayer.stop();
        }
        const cpKey = getPeriodicPauseCheckpointKey(
          nextPauseState,
          outcome.session.loopCycle || 1
        );
        if (
          shouldTriggerCheckpointChime({
            wasAlreadyPausedAtCheckpoint,
            lastPlayedCheckpointKey: lastPlayedCheckpointKeyRef.current,
            nextCheckpointKey: cpKey,
            soundEnabled: nextPauseState.soundEnabled,
          })
        ) {
          lastPlayedCheckpointKeyRef.current = cpKey;
          void PeriodicPauseChimePlayer.playAndWaitUntilFinished().finally(
            () => {
              startCheckpointMusicIfEligible(musicToken);
            }
          );
        } else if (!wasAlreadyPausedAtCheckpoint) {
          startCheckpointMusicIfEligible(musicToken);
        }
      }
      return;
    }

    if (outcome.kind === "completed") {
      stopCheckpointMusic();
      foregroundCardTokenRef.current += 1;
      destroyBackgroundEngine();
      stopCurrentAudio();
      isPlayingRef.current = false;
      setIsCompleted(true);
      setIsPlaying(false);
      setReviewCardState("CARD_COUNTDOWN");
      SessionPreferencesService.clearActiveQuickReviewSession();
      return;
    }

    // outcome.kind === "advance_card"
    if (outcome.looped) {
      lastPlayedCheckpointKeyRef.current = null;
    }
    sessionRef.current = outcome.session;
    setSession(outcome.session);
    SessionPreferencesService.saveActiveQuickReviewSession(outcome.session);

    if (bgEngineRef.current) {
      const targetEngineIndex =
        outcome.isRepeat && outcome.session.periodicPause
          ? outcome.session.periodicPause.repeatOffset
          : outcome.nextCardIndex;
      bgEngineRef.current.jumpToCard(targetEngineIndex, isPlayingRef.current);
      return;
    }

    const nextCardId = outcome.session.cardIds[outcome.nextCardIndex];
    const isDifferentCard = Boolean(
      prevCardId && nextCardId && prevCardId !== nextCardId
    );
    stopCurrentAudio();
    setReviewCardState("AUDIO_PLAYING");
    loadCard(nextCardId, audioSettingsRef.current, {
      isRepeat: outcome.isRepeat,
      playTransitionSound: isDifferentCard,
    });
  };

  const handlePrevious = () => {
    const activeSession = sessionRef.current || session;
    if (!activeSession) return;
    const prevCardId =
      activeSession.cardIds[getEffectiveCardIndex(activeSession)];

    const outcome = stepBackwardQuickReviewSession(activeSession);
    if (outcome.kind === "noop") return;

    sessionRef.current = outcome.session;
    setSession(outcome.session);
    SessionPreferencesService.saveActiveQuickReviewSession(outcome.session);

    if (bgEngineRef.current) {
      const targetEngineIndex =
        outcome.isRepeat && outcome.session.periodicPause
          ? outcome.session.periodicPause.repeatOffset
          : outcome.prevCardIndex;
      bgEngineRef.current.jumpToCard(targetEngineIndex, isPlayingRef.current);
      return;
    }

    const targetCardId = outcome.session.cardIds[outcome.prevCardIndex];
    const isDifferentCard = Boolean(
      prevCardId && targetCardId && prevCardId !== targetCardId
    );
    stopCurrentAudio();
    setReviewCardState("AUDIO_PLAYING");
    loadCard(targetCardId, audioSettingsRef.current, {
      isRepeat: outcome.isRepeat,
      playTransitionSound: isDifferentCard,
    });
  };

  const handleToggleCheckpointCard = (cardId: string) => {
    const activeSession = sessionRef.current || session;
    if (!activeSession || !activeSession.periodicPause) return;

    autoContinueControllerRef.current?.resetInactivity();

    const groupIds = getCheckpointGroupCardIds(activeSession);
    const prevSet = new Set(selectedCheckpointCardIds);
    if (prevSet.has(cardId)) {
      prevSet.delete(cardId);
    } else {
      prevSet.add(cardId);
    }
    const nextSelected = groupIds.filter((id) => prevSet.has(id));
    setSelectedCheckpointCardIds(nextSelected);

    const updatedSession: QuickReviewSession = {
      ...activeSession,
      periodicPause: {
        ...activeSession.periodicPause,
        selectedCardIds: nextSelected.length > 0 ? nextSelected : undefined,
      },
    };
    sessionRef.current = updatedSession;
    setSession(updatedSession);
    SessionPreferencesService.saveActiveQuickReviewSession(updatedSession);
  };

  const handleContinueFromCheckpoint = (options?: {
    isAutoContinue?: boolean;
  }) => {
    autoContinueControllerRef.current?.cancel();
    stopCheckpointMusic();
    const activeSession = sessionRef.current || session;
    if (!activeSession) return;
    if (activeSession.periodicPause?.phase !== "paused_checkpoint") return;

    const isAuto = Boolean(options?.isAutoContinue);
    PeriodicPauseChimePlayer.stop();
    if (!isAuto) {
      PeriodicPauseChimePlayer.unlock();
      CardTransitionSoundPlayer.unlock();
      CheckpointMusicPlayer.unlock();
    }
    lastPlayedCheckpointKeyRef.current = null;
    setSelectedCheckpointCardIds([]);

    const outcome = continueFromPeriodicPause(activeSession);
    if (outcome.kind === "completed") {
      destroyBackgroundEngine();
      stopCurrentAudio();
      isPlayingRef.current = false;
      setIsCompleted(true);
      setIsPlaying(false);
      setReviewCardState("CARD_COUNTDOWN");
      SessionPreferencesService.clearActiveQuickReviewSession();
      return;
    }

    if (!isAuto) {
      AudioService.unlockAudio();
      void recoverWakeLock("checkpoint_continue");
    }
    const shouldAutoPlay = outcome.session.playbackMode === "auto";
    if (!isAuto && backgroundPlaybackRef.current && shouldAutoPlay) {
      QuickReviewBackgroundAudioEngine.primeOnUserGesture();
    }

    sessionRef.current = outcome.session;
    setSession(outcome.session);
    isPlayingRef.current = shouldAutoPlay;
    setIsPlaying(shouldAutoPlay);
    SessionPreferencesService.saveActiveQuickReviewSession(outcome.session);

    if (backgroundPlaybackRef.current && shouldAutoPlay) {
      startBackgroundEngine(
        outcome.session,
        audioSettingsRef.current,
        null,
        true
      );
      return;
    }

    stopCurrentAudio();
    setReviewCardState("AUDIO_PLAYING");
    loadCard(
      outcome.session.cardIds[outcome.nextCardIndex],
      audioSettingsRef.current,
      { isRepeat: false }
    );
  };

  const launchCheckpointReplay = (
    outcome: { session: QuickReviewSession; startCardIndex: number } | null
  ) => {
    autoContinueControllerRef.current?.cancel();
    stopCheckpointMusic();
    if (!outcome) return;

    PeriodicPauseChimePlayer.stop();
    PeriodicPauseChimePlayer.unlock();
    CardTransitionSoundPlayer.unlock();
    CheckpointMusicPlayer.unlock();
    lastPlayedCheckpointKeyRef.current = null;

    AudioService.unlockAudio();
    void recoverWakeLock("checkpoint_repeat");
    const shouldAutoPlay = outcome.session.playbackMode === "auto";
    if (backgroundPlaybackRef.current && shouldAutoPlay) {
      QuickReviewBackgroundAudioEngine.primeOnUserGesture();
    }

    sessionRef.current = outcome.session;
    setSession(outcome.session);
    isPlayingRef.current = shouldAutoPlay;
    setIsPlaying(shouldAutoPlay);
    SessionPreferencesService.saveActiveQuickReviewSession(outcome.session);

    if (backgroundPlaybackRef.current && shouldAutoPlay) {
      startBackgroundEngine(
        outcome.session,
        audioSettingsRef.current,
        null,
        true
      );
      return;
    }

    stopCurrentAudio();
    setReviewCardState("AUDIO_PLAYING");
    loadCard(
      outcome.session.cardIds[outcome.startCardIndex],
      audioSettingsRef.current,
      { isRepeat: true }
    );
  };

  const handleRepeatLastGroup = () => {
    autoContinueControllerRef.current?.cancel();
    const activeSession = sessionRef.current || session;
    if (!activeSession) return;
    launchCheckpointReplay(startRepeatLastGroup(activeSession));
  };

  const handleRepeatSelectedCards = () => {
    autoContinueControllerRef.current?.cancel();
    const activeSession = sessionRef.current || session;
    if (!activeSession || selectedCheckpointCardIds.length === 0) return;
    launchCheckpointReplay(
      startRepeatSelectedCards(activeSession, selectedCheckpointCardIds)
    );
  };

  const handleNaturalCardComplete = () => {
    const activeSession = sessionRef.current || session;
    if (!activeSession) return;

    const effectiveIdx = getEffectiveCardIndex(activeSession);
    const completedCardId = activeSession.cardIds[effectiveIdx];
    const repeatFlag = Boolean(
      activeSession.periodicPause?.enabled &&
        activeSession.periodicPause.phase === "repeating_group"
    );

    if (activeSession.isLightReview && completedCardId && !repeatFlag) {
      triggerLightReviewGrade(completedCardId, "promote", {
        isManual: false,
        isRepeatOverride: repeatFlag,
      });
    }

    handleNextRef.current();
  };

  const handleLightReviewManualGrade = (
    action: "box1" | "review_again_today"
  ) => {
    if (!currentCard || isCheckpointPaused || isCompleted) return;
    triggerLightReviewGrade(currentCard.id, action, { isManual: true });
  };

  handleContinueFromCheckpointRef.current = handleContinueFromCheckpoint;
  handleNaturalCardCompleteRef.current = handleNaturalCardComplete;
  handleNextRef.current = handleNext;
  handlePreviousRef.current = handlePrevious;

  const togglePlayPause = () => {
    if (isCheckpointPaused) return;
    if (bgEngineRef.current) {
      if (isPlayingRef.current) {
        bgEngineRef.current.pause();
      } else {
        void recoverWakeLock("play");
        bgEngineRef.current.resume();
      }
      return;
    }
    const nextPlaying = !isPlayingRef.current;
    isPlayingRef.current = nextPlaying;
    setIsPlaying(nextPlaying);
    if (nextPlaying) {
      CardTransitionSoundPlayer.unlock();
      void recoverWakeLock("play");
    }
  };

  const handleOpenSetup = () => {
    autoContinueControllerRef.current?.cancel();
    stopCheckpointMusic();
    destroyBackgroundEngine();
    stopCurrentAudio();
    PeriodicPauseChimePlayer.stop();
    CardTransitionSoundPlayer.stop();
    navigate("/quick-review/setup");
  };

  const handleExit = () => {
    autoContinueControllerRef.current?.cancel();
    stopCheckpointMusic();
    destroyBackgroundEngine();
    stopCurrentAudio();
    PeriodicPauseChimePlayer.stop();
    CardTransitionSoundPlayer.stop();
    SessionPreferencesService.clearActiveQuickReviewSession();
    navigate("/");
  };

  const persistUpdatedAudioSettings = (
    updatedSettings: QuickReviewAudioSettings
  ) => {
    setAudioSettings(updatedSettings);
    audioSettingsRef.current = updatedSettings;

    try {
      sessionStorage.setItem(
        "quick_review_audio_settings",
        JSON.stringify(updatedSettings)
      );
      const activeSession = sessionRef.current || session;
      if (activeSession) {
        const updatedSession = {
          ...activeSession,
          audioSettings: updatedSettings,
        };
        sessionRef.current = updatedSession;
        setSession(updatedSession);
        SessionPreferencesService.saveActiveQuickReviewSession(updatedSession);
      }
    } catch {}

    SessionPreferencesService.patchQuickReviewRuntimeSettings(
      { audioSettings: updatedSettings },
      user?.uid
    ).catch(() => {});

    bgEngineRef.current?.updateAudioSettings(updatedSettings);
  };

  /**
   * Handles reordering, adding, toggling, or deleting steps in the Quick Review audio sequence.
   * Preserves all disabled steps, positions, and duplicates without resetting session progress.
   */
  const handleUpdateAudioSequence = (nextSequence: AudioSequenceStep[]) => {
    const updatedSettings = resolveQuickReviewAudioSettings({
      ...audioSettingsRef.current,
      sequence: nextSequence,
    });
    persistUpdatedAudioSettings(updatedSettings);
  };

  const handleSequenceStepToggled = async (
    step: AudioSequenceStep,
    nextEnabled: boolean
  ) => {
    if (isCheckpointPaused) return;

    if (bgEngineRef.current) {
      if (nextEnabled) {
        if (currentCard) {
          bgEngineRef.current.playSingleTogglePreview(currentCard, step.type);
        }
      } else {
        bgEngineRef.current.stopActiveStepIfMatching(step.id);
      }
      return;
    }

    if (nextEnabled) {
      if (currentCard) {
        const itemAudio = getQuickReviewItemAudio(currentCard, step.type);
        if (itemAudio) {
          stopCurrentAudio();
          setReviewCardState("AUDIO_PLAYING");
          const token = ++activeSequenceTokenRef.current;
          const isCancelled = () => token !== activeSequenceTokenRef.current;

          try {
            await playAudioItem(
              {
                stepId: step.id,
                type: step.type,
                text: itemAudio.text,
                language: itemAudio.language,
                label: "",
              },
              token,
              isCancelled
            );
          } finally {
            if (!isCancelled()) {
              setReviewCardState("CARD_COUNTDOWN");
            }
          }
        }
      }
    } else if (currentlyPlayingStepIdRef.current === step.id) {
      stopCurrentAudio();
      setReviewCardState("CARD_COUNTDOWN");
    }
  };

  const handleSequenceStepDeleted = (step: AudioSequenceStep) => {
    if (isCheckpointPaused) return;
    if (bgEngineRef.current) {
      bgEngineRef.current.stopActiveStepIfMatching(step.id);
      return;
    }
    if (currentlyPlayingStepIdRef.current === step.id) {
      stopCurrentAudio();
      setReviewCardState("CARD_COUNTDOWN");
    }
  };

  /**
   * Toggles screen wake lock during active review session.
   */
  const handleToggleKeepScreenAwake = () => {
    const nextVal = !keepScreenAwake;
    setKeepScreenAwake(nextVal);
    sessionStorage.setItem("quick_review_keep_screen_awake", JSON.stringify(nextVal));
    const activeSession = sessionRef.current || session;
    if (activeSession) {
      const updatedSession = { ...activeSession, keepScreenAwake: nextVal };
      sessionRef.current = updatedSession;
      setSession(updatedSession);
      SessionPreferencesService.saveActiveQuickReviewSession(updatedSession);
    }
    SessionPreferencesService.patchQuickReviewRuntimeSettings(
      { keepScreenAwake: nextVal },
      user?.uid
    ).catch(() => {});
  };

  /**
   * Toggles locked-screen background playback during active review session.
   */
  const handleToggleBackgroundPlayback = () => {
    const nextVal = !backgroundPlayback;
    setBackgroundPlayback(nextVal);
    backgroundPlaybackRef.current = nextVal;

    const activeSession = sessionRef.current || session;
    let updatedSession: QuickReviewSession | null = activeSession;
    if (activeSession) {
      updatedSession = { ...activeSession, backgroundPlayback: nextVal };
      sessionRef.current = updatedSession;
      setSession(updatedSession);
      SessionPreferencesService.saveActiveQuickReviewSession(updatedSession);
    }

    SessionPreferencesService.patchQuickReviewRuntimeSettings(
      { backgroundPlayback: nextVal },
      user?.uid
    ).catch(() => {});

    if (updatedSession && updatedSession.playbackMode === "auto") {
      const pausedAtCheckpoint =
        updatedSession.periodicPause?.enabled &&
        updatedSession.periodicPause.phase === "paused_checkpoint";
      if (nextVal && !pausedAtCheckpoint) {
        if (isPlayingRef.current) {
          QuickReviewBackgroundAudioEngine.primeOnUserGesture();
        }
        startBackgroundEngine(
          updatedSession,
          audioSettingsRef.current,
          currentCard,
          isPlayingRef.current
        );
      } else if (!nextVal) {
        const bgCountdown = bgEngineRef.current?.getCountdownState();
        destroyBackgroundEngine();
        if (bgCountdown) {
          foregroundCardTokenRef.current += 1;
          totalDurationMsRef.current = bgCountdown.totalMs;
          remainingMsRef.current = bgCountdown.remainingMs;
          progressStoreRef.current?.setRatio(
            bgCountdown.remainingMs / bgCountdown.totalMs
          );
        } else {
          resetCountdownProgress((updatedSession.durationSeconds || 8) * 1000);
        }
        setReviewCardState("CARD_COUNTDOWN");
      }
    }
  };

  /**
   * Updates audio interval between sequential audio elements during review.
   */
  const handleAudioIntervalChange = async (intervalSeconds: number) => {
    const updated = {
      ...audioSettingsRef.current,
      intervalSeconds,
    };
    setAudioSettings(updated);
    audioSettingsRef.current = updated;

    if (bgEngineRef.current) {
      bgEngineRef.current.updateAudioSettings(updated);
    }

    try {
      sessionStorage.setItem("quick_review_audio_settings", JSON.stringify(updated));
      if (session) {
        const updatedSession = { ...session, audioSettings: updated };
        sessionRef.current = updatedSession;
        setSession(updatedSession);
        SessionPreferencesService.saveActiveQuickReviewSession(updatedSession);
      }
    } catch {}

    await SessionPreferencesService.patchQuickReviewRuntimeSettings(
      { audioSettings: updated },
      user?.uid
    );
  };

  // Swipe navigation touch handlers
  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 1) {
      touchStartRef.current = {
        x: e.touches[0].clientX,
        y: e.touches[0].clientY,
      };
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (isCheckpointPaused) {
      touchStartRef.current = null;
      return;
    }
    if (!touchStartRef.current || e.changedTouches.length === 0) return;
    const start = touchStartRef.current;
    const end = {
      x: e.changedTouches[0].clientX,
      y: e.changedTouches[0].clientY,
    };
    touchStartRef.current = null;

    const deltaX = end.x - start.x;
    const deltaY = end.y - start.y;

    // Primary horizontal movement with minimum threshold (> 50px)
    if (Math.abs(deltaX) > Math.abs(deltaY) && Math.abs(deltaX) > 50) {
      if (deltaX > 0) {
        // Swipe RIGHT -> Next card
        handleNext();
      } else {
        // Swipe LEFT -> Previous card
        handlePrevious();
      }
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F5F6FC] dark:bg-[#0D0F18] flex flex-col items-center justify-center p-8">
        <div className="w-8 h-8 rounded-full border-2 border-[#6D5DFB] border-t-transparent animate-spin"></div>
        <span className="text-slate-500 dark:text-[#98A2BE] text-sm mt-2.5 font-medium">{t.common.loading}</span>
      </div>
    );
  }

  if (isCompleted || !session || session.cardIds.length === 0) {
    return (
      <div className={`min-h-screen bg-[#F5F6FC] dark:bg-[#0D0F18] text-[#15192C] dark:text-[#F3F4F8] antialiased flex flex-col justify-center items-center p-4 relative overflow-hidden selection:bg-primary-fixed ${isRTL ? "font-body-fa" : "font-sans"}`}>
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-x-0 top-0 h-72 -z-10 bg-[radial-gradient(ellipse_at_top,_rgba(109,93,251,0.11),_transparent_70%)] dark:bg-[radial-gradient(ellipse_at_top,_rgba(92,74,228,0.16),_transparent_70%)]"
        />
        <div className="w-full max-w-[360px] bg-white dark:bg-[#1A1F31] rounded-[22px] p-6 border border-slate-200/90 dark:border-[#2E354E] text-center space-y-5 shadow-[0_8px_24px_rgba(15,23,42,0.05)] dark:shadow-[0_14px_30px_rgba(0,0,0,0.34)]">
          <div className="w-13 h-13 rounded-2xl bg-[#ECE9FF] dark:bg-[#2F2466] border border-indigo-200/70 dark:border-[#4D4199]/50 text-[#5B4AF4] dark:text-[#A394FF] flex items-center justify-center mx-auto">
            <span className="material-symbols-outlined text-[28px]">bolt</span>
          </div>

          <div className="space-y-1.5">
            <h2 className={`text-[18px] font-extrabold text-[#15192C] dark:text-white ${isRTL ? "font-card-title-fa" : "font-sans"}`}>
              {t.quickReview.playerCompleted}
            </h2>
            <p className="text-[13.5px] text-slate-600 dark:text-[#B8C0D6] font-medium">
              {t.cardsLibrary.totalCardsCount.replace("{count}", formatNumber(session ? session.cardIds.length : 0))}
            </p>
            <p className="text-[11.5px] text-slate-400 dark:text-[#8E97B2]">
              {t.quickReview.setupSubtitle}
            </p>
          </div>

          <div className="flex flex-col gap-2.5 pt-1">
            <button
              type="button"
              data-testid="completion-back-to-quick-review"
              onClick={() => {
                SessionPreferencesService.clearActiveQuickReviewSession();
                navigate("/quick-review/setup");
              }}
              className="w-full h-11 rounded-[14px] bg-gradient-to-r from-[#6E5EFB] to-[#5E4CF2] hover:from-[#7969FC] hover:to-[#6756F6] text-white font-extrabold text-[13.5px] shadow-[0_6px_18px_rgba(94,76,242,0.4)] border border-white/15 transition active:scale-[0.98] cursor-pointer flex items-center justify-center gap-1.5"
            >
              <span className="material-symbols-outlined text-[17px]">bolt</span>
              <span>{t.quickReview.backToQuickReview}</span>
            </button>

            <button
              type="button"
              data-testid="completion-back-to-home"
              onClick={() => {
                SessionPreferencesService.clearActiveQuickReviewSession();
                navigate("/");
              }}
              className="w-full h-11 rounded-[14px] bg-[#F5F6FC] dark:bg-[#141826] text-[#15192C] dark:text-white border border-slate-200/90 dark:border-[#2E354E] font-bold text-[13.5px] hover:border-indigo-300 dark:hover:border-[#5D4FE0] transition active:scale-[0.98] cursor-pointer flex items-center justify-center gap-1.5"
            >
              <span className="material-symbols-outlined text-[17px]">home</span>
              <span>{t.quickReview.backToHome}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const groupSize = getPeriodicPauseGroupSize(periodicPauseState);
  const activeReplayIndices = getActiveReplayCardIndices(
    periodicPauseState,
    session.cardIds.length
  );
  const activeReplayCount =
    activeReplayIndices.length > 0 ? activeReplayIndices.length : groupSize;
  const effectiveCardIndex = getEffectiveCardIndex(session);
  const currentLoopCycle = session.loopCycle || 1;
  const canGoPrevious = isRepeatingGroup
    ? (periodicPauseState?.repeatOffset ?? 0) > 0
    : session.currentIndex > 0;
  const isFinalMainCard =
    !session.continuousLoop &&
    !isRepeatingGroup &&
    session.currentIndex + 1 === session.cardIds.length;

  const showEnergySavingView = shouldShowEnergySavingView({
    isEnergySavingMode,
    isCheckpointPaused,
    isCompleted,
    hasSession: Boolean(session),
  });

  if (showEnergySavingView) {
    return (
      <QuickReviewEnergySavingView
        card={currentCard}
        exitLabel={t.quickReview.exitEnergySavingMode}
        isRTL={isRTL}
        onExit={handleExitEnergySavingMode}
      />
    );
  }

  return (
    <div className={`bg-[#F5F6FC] dark:bg-[#0D0F18] text-[#15192C] dark:text-[#F3F4F8] antialiased h-screen h-[100dvh] flex flex-col relative selection:bg-surface-container-highest overflow-hidden ${isRTL ? "font-body-fa" : "font-sans"}`}>
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-64 bg-[radial-gradient(ellipse_at_top,_rgba(109,93,251,0.11),_transparent_70%)] dark:bg-[radial-gradient(ellipse_at_top,_rgba(92,74,228,0.16),_transparent_70%)]"
      />

      {/* Top Bar: Close, Icon-only Energy Saving toggle, Numeric progress, Audio & Edit controls */}
      <header className="w-full max-w-[400px] mx-auto px-3 h-12 flex items-center justify-between gap-1 z-20 shrink-0 bg-[#F5F6FC]/92 dark:bg-[#0D0F18]/92 backdrop-blur-md border-b border-slate-200/70 dark:border-[#252B40]">
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handleExit}
            aria-label={t.common.close}
            className="w-8 h-8 flex items-center justify-center rounded-xl text-slate-600 dark:text-[#B0B8CE] hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-white/[0.06] transition duration-150 active:scale-95 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>

          <button
            type="button"
            data-testid="energy-saving-toggle-button"
            onClick={handleToggleEnergySavingMode}
            aria-pressed={isEnergySavingMode}
            aria-label={
              isEnergySavingMode
                ? t.quickReview.exitEnergySavingMode
                : t.quickReview.energySavingMode
            }
            title={
              isEnergySavingMode
                ? t.quickReview.exitEnergySavingMode
                : t.quickReview.energySavingMode
            }
            className={`w-8 h-8 rounded-xl flex items-center justify-center transition-colors duration-150 active:scale-95 cursor-pointer shrink-0 ${
              isEnergySavingMode
                ? "bg-[#15192C] dark:bg-white text-white dark:text-[#15192C]"
                : "text-slate-600 dark:text-[#B0B8CE] hover:text-[#5B4AF4] dark:hover:text-[#A394FF] hover:bg-slate-200/60 dark:hover:bg-white/[0.06]"
            }`}
          >
            <span aria-hidden="true" className="material-symbols-outlined text-[19px]">
              battery_saver
            </span>
          </button>
        </div>

        {/* Center: Numeric session progress */}
        <div className="flex items-center justify-center min-w-0">
          <div className="h-7 px-3 rounded-full bg-white dark:bg-[#1A1F31] border border-slate-200/90 dark:border-[#2E354E] shadow-2xs flex items-center gap-1.5">
            <span
              className="text-[11.5px] font-bold tracking-wider text-slate-600 dark:text-[#B8C0D6] tabular-nums whitespace-nowrap"
              dir="ltr"
            >
              {formatNumber(
                isCheckpointPaused && periodicPauseState
                  ? periodicPauseState.completedUniqueCount
                  : session.currentIndex + 1
              )}{" "}
              / {formatNumber(session.cardIds.length)}
            </span>
            {session.continuousLoop && currentLoopCycle > 1 && (
              <span
                title={t.quickReview.loopCycleBadge.replace(
                  "{cycle}",
                  formatNumber(currentLoopCycle)
                )}
                className="inline-flex items-center gap-0.5 text-[10px] font-extrabold text-[#5B4AF4] dark:text-[#A394FF] tabular-nums"
              >
                <span className="material-symbols-outlined text-[13px]">
                  all_inclusive
                </span>
                <span>{formatNumber(currentLoopCycle)}</span>
              </span>
            )}
          </div>
        </div>

        {/* End: Audio Settings Button + Star Control + Edit + Setup */}
        <div className="flex items-center gap-0.5 shrink-0">
          {/* Audio Settings Button */}
          <button
            type="button"
            onClick={() => setIsAudioSettingsOpen(true)}
            aria-label={t.quickReview.audioPlaylist}
            title={t.quickReview.audioPlaylist}
            className="w-8 h-8 flex items-center justify-center rounded-xl text-slate-600 dark:text-[#B0B8CE] hover:text-[#5B4AF4] dark:hover:text-[#A394FF] hover:bg-slate-200/60 dark:hover:bg-white/[0.06] transition-colors duration-150 active:scale-95 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[19px]">volume_up</span>
          </button>

          {/* Star Control Button */}
          {currentCard && !isCheckpointPaused && (
            <button
              type="button"
              onClick={handleCycleStar}
              aria-label={t.quickReview.starRating}
              title={t.quickReview.starRating}
              className="w-8 h-8 flex items-center justify-center rounded-xl text-amber-500 hover:bg-slate-200/60 dark:hover:bg-white/[0.06] transition-colors duration-150 active:scale-95 cursor-pointer"
            >
              {(currentCard.stars ?? currentCard.star ?? 0) === 1 ? (
                <span className="material-symbols-outlined text-[19px] text-amber-400 font-bold" style={{ fontVariationSettings: "'FILL' 1" }}>
                  star
                </span>
              ) : (currentCard.stars ?? currentCard.star ?? 0) === 2 ? (
                <span className="flex items-center -space-x-1.5 text-amber-400">
                  <span className="material-symbols-outlined text-[15px] font-bold" style={{ fontVariationSettings: "'FILL' 1" }}>
                    star
                  </span>
                  <span className="material-symbols-outlined text-[15px] font-bold" style={{ fontVariationSettings: "'FILL' 1" }}>
                    star
                  </span>
                </span>
              ) : (
                <span className="material-symbols-outlined text-[19px] text-slate-400/70 dark:text-[#7E87A3] hover:text-amber-400">
                  star
                </span>
              )}
            </button>
          )}

          {currentCard && !isCheckpointPaused && (
            <button
              type="button"
              onClick={handleOpenEdit}
              aria-label={t.common.edit}
              title={t.common.edit}
              className="w-8 h-8 flex items-center justify-center rounded-xl text-slate-600 dark:text-[#B0B8CE] hover:text-[#5B4AF4] dark:hover:text-[#A394FF] hover:bg-slate-200/60 dark:hover:bg-white/[0.06] transition-colors duration-150 active:scale-95 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[19px]">edit_note</span>
            </button>
          )}

          {/* Quick Review Setup Button */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleOpenSetup();
            }}
            aria-label={t.quickReview.setupTitle}
            title={t.quickReview.setupTitle}
            className="w-8 h-8 flex items-center justify-center rounded-xl text-[#5B4AF4] dark:text-[#A394FF] hover:bg-[#ECE9FF]/70 dark:hover:bg-[#2F2466]/60 transition-colors duration-150 active:scale-95 cursor-pointer shrink-0"
          >
            <span className="material-symbols-outlined text-[19px]">tune</span>
          </button>
        </div>
      </header>

      {/* Full-width Top Countdown Progress Bar for Auto Mode */}
      {session.playbackMode === "auto" && !isCheckpointPaused && (
        <QuickReviewCountdownBar
          store={progressStoreRef.current}
          variant="banner"
          isAudioPlaying={reviewState === "AUDIO_PLAYING"}
          isRTL={isRTL}
        />
      )}

      {/* Subtle Repeat Group / Selected Cards Indicator Banner */}
      {isRepeatingGroup && periodicPauseState && (
        <div className="relative z-10 w-full max-w-[400px] mx-auto px-4 shrink-0 pt-1.5">
          <div className="px-3 py-1.5 rounded-[12px] bg-[#ECE9FF] dark:bg-[#2F2466] border border-indigo-200/70 dark:border-[#4D4199]/50 flex items-center justify-center gap-1.5 text-[11.5px] font-bold text-[#5B4AF4] dark:text-[#A394FF]">
            <span className="material-symbols-outlined text-[15px]">replay</span>
            <span>
              {(periodicPauseState.repeatMode === "selected"
                ? t.quickReview.periodicPauseRepeatingSelectedBanner
                : t.quickReview.periodicPauseRepeatingBanner
              )
                .replace(
                  "{current}",
                  formatNumber(periodicPauseState.repeatOffset + 1)
                )
                .replace(/\{count\}/g, formatNumber(activeReplayCount))}
            </span>
          </div>
        </div>
      )}

      {/* Main Content: Periodic Pause Checkpoint OR Active Flashcard */}
      {isCheckpointPaused && periodicPauseState ? (
        <QuickReviewCheckpointPanel
          t={t}
          isRTL={isRTL}
          formatNumber={formatNumber}
          completedUniqueCount={periodicPauseState.completedUniqueCount}
          totalCards={session.cardIds.length}
          loopCycle={currentLoopCycle}
          repeatPassCount={periodicPauseState.repeatPassCount}
          lastRepeatMode={periodicPauseState.repeatMode}
          lastRepeatCount={activeReplayCount}
          groupCards={checkpointGroupCards}
          selectedCardIds={selectedCheckpointCardIds}
          onToggleCard={handleToggleCheckpointCard}
          onSetCardStars={handleSetCheckpointCardStars}
          onUserActivity={handleCheckpointUserActivity}
          autoContinueController={autoContinueControllerRef.current}
          autoContinueEnabled={shouldEnableCheckpointAutoContinue({
            isCheckpointPaused,
            periodicPauseEnabled: Boolean(session.periodicPause?.enabled),
            autoContinueEnabled: session.periodicPause?.autoContinue !== false,
            isCompleted,
            isModalOpen: isAudioSettingsOpen || isEditModalOpen,
          })}
          onContinue={() => handleContinueFromCheckpoint()}
          onRepeatCurrentGroup={handleRepeatLastGroup}
          onReviewSelected={handleRepeatSelectedCards}
        />
      ) : (
        <>
          {session.isLightReview && currentCard && (
            <LightReviewGradingBar
              box1Label={t.quickReview.lightReviewBox1}
              againTodayLabel={t.quickReview.lightReviewAgainToday}
              selectedChoice={getLightReviewCardChoice(session, currentCard.id)}
              onSelectBox1={() => handleLightReviewManualGrade("box1")}
              onSelectAgainToday={() =>
                handleLightReviewManualGrade("review_again_today")
              }
            />
          )}

          {/* Main Flashcard Rendered with touch gesture support and independent scroll */}
          <main
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
            className="relative z-10 w-full max-w-[400px] mx-auto px-4 flex-1 overflow-y-auto overscroll-y-contain py-3 pb-[calc(6.75rem+env(safe-area-inset-bottom))] flex flex-col"
          >
            <div className="my-auto w-full py-1">
              {currentCard && template && (
                <FlashcardRenderer
                  key={`${currentCard.id}_${effectiveCardIndex}_${currentLoopCycle}_${periodicPauseState?.phase || "normal"}_${periodicPauseState?.repeatPassCount || 0}`}
                  card={currentCard}
                  template={template}
                  displayMode="study"
                  isRevealed={isRevealed}
                  onReveal={() => setIsRevealed(true)}
                  frontMode={session.frontMode}
                  onEdit={handleOpenEdit}
                  onCardUpdate={(updated) => setCurrentCard(updated)}
                  onInlineMeaningActiveChange={setIsInlineMeaningOpen}
                />
              )}
            </div>
          </main>

          {/* Always-Visible Fixed Bottom Controls */}
          <footer className="fixed bottom-0 inset-x-0 z-30 w-full bg-[#F5F6FC]/94 dark:bg-[#0D0F18]/94 backdrop-blur-md border-t border-slate-200/80 dark:border-[#252B40] pt-2.5 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
            <div className="w-full max-w-[400px] mx-auto px-4">
              <div className="flex items-center justify-between gap-2">
                {/* Previous Button */}
                <button
                  type="button"
                  disabled={!canGoPrevious}
                  onClick={handlePrevious}
                  className="flex-1 min-h-[48px] rounded-[14px] bg-white dark:bg-[#1A1F31] border border-slate-200/90 dark:border-[#2E354E] text-[#15192C] dark:text-white font-bold text-[13px] flex items-center justify-center gap-1.5 shadow-[0_4px_12px_rgba(15,23,42,0.04)] dark:shadow-[0_6px_16px_rgba(0,0,0,0.24)] hover:border-indigo-300 dark:hover:border-[#5D4FE0] transition active:scale-[0.97] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <span className={`material-symbols-outlined text-[18px] ${!isRTL ? "rotate-180" : ""}`}>arrow_forward</span>
                  <span>{t.quickReview.prevCard}</span>
                </button>

                {/* Show Answer button if card is not yet revealed */}
                {!isRevealed && (
                  <button
                    type="button"
                    onClick={() => setIsRevealed(true)}
                    className="min-h-[48px] px-3.5 rounded-[14px] bg-[#ECE9FF] dark:bg-[#2F2466] text-[#5B4AF4] dark:text-[#B4A8FF] font-extrabold text-[12.5px] flex items-center justify-center gap-1.5 border border-indigo-200/70 dark:border-[#4D4199]/50 hover:bg-[#E1DCFF] dark:hover:bg-[#3A2D7C] transition active:scale-[0.97] cursor-pointer shrink-0"
                    title={t.studySession.revealAnswerButton || "نمایش پاسخ"}
                  >
                    <span className="material-symbols-outlined text-[18px]">visibility</span>
                    <span>{t.studySession.revealAnswerButton || "نمایش پاسخ"}</span>
                  </button>
                )}

                {/* If auto mode: Play / Pause toggle */}
                {session.playbackMode === "auto" && (
                  <button
                    type="button"
                    onClick={togglePlayPause}
                    aria-label={isPlaying ? t.quickReview.pause : t.quickReview.play}
                    title={isPlaying ? t.quickReview.pause : t.quickReview.play}
                    className="w-12 h-12 rounded-[14px] bg-white dark:bg-[#1A1F31] text-[#5B4AF4] dark:text-[#A394FF] font-bold flex items-center justify-center border border-slate-200/90 dark:border-[#2E354E] shadow-[0_4px_12px_rgba(15,23,42,0.04)] dark:shadow-[0_6px_16px_rgba(0,0,0,0.24)] hover:border-indigo-300 dark:hover:border-[#5D4FE0] transition active:scale-[0.97] cursor-pointer shrink-0"
                  >
                    <span className="material-symbols-outlined text-[22px]">
                      {isPlaying ? "pause" : "play_arrow"}
                    </span>
                  </button>
                )}

                {/* Next Button */}
                <button
                  type="button"
                  onClick={handleNext}
                  className="flex-1 min-h-[48px] rounded-[14px] bg-gradient-to-r from-[#6E5EFB] to-[#5E4CF2] hover:from-[#7969FC] hover:to-[#6756F6] text-white font-extrabold text-[13px] flex items-center justify-center gap-1.5 shadow-[0_6px_18px_rgba(94,76,242,0.38)] border border-white/15 transition active:scale-[0.97] cursor-pointer"
                >
                  <span>
                    {isFinalMainCard ? t.studySession.sessionCompletedTitle : t.quickReview.nextCard}
                  </span>
                  <span className={`material-symbols-outlined text-[18px] ${isRTL ? "rotate-180" : ""}`}>
                    arrow_forward
                  </span>
                </button>
              </div>
            </div>
          </footer>
        </>
      )}

      {/* In-Review Audio Settings Modal */}
      <QuickReviewAudioSettingsModal
        isOpen={isAudioSettingsOpen}
        onClose={() => setIsAudioSettingsOpen(false)}
        settings={audioSettings}
        onUpdateSequence={handleUpdateAudioSequence}
        onStepToggled={handleSequenceStepToggled}
        onStepDeleted={handleSequenceStepDeleted}
        onChangeInterval={handleAudioIntervalChange}
        keepScreenAwake={keepScreenAwake}
        onToggleKeepScreenAwake={handleToggleKeepScreenAwake}
        backgroundPlayback={backgroundPlayback}
        onToggleBackgroundPlayback={handleToggleBackgroundPlayback}
      />

      {/* In-Review Flashcard Edit Modal */}
      {isEditModalOpen && currentCard && (
        <FlashcardEditModal
          card={currentCard}
          template={template}
          isOpen={isEditModalOpen}
          onClose={() => setIsEditModalOpen(false)}
          onSave={(updatedCard) => {
            setCurrentCard(updatedCard);
            bgEngineRef.current?.updateCardData(updatedCard);
            setIsEditModalOpen(false);
          }}
        />
      )}
    </div>
  );
};
