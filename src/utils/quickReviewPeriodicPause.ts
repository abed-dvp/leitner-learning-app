import { parsePositiveIntegerInput } from "./cardRangeValidation";
import { normalizeCheckpointMusicTrackId } from "./checkpointMusic";
import type {
  QuickReviewPeriodicPauseState,
  QuickReviewSession,
} from "../types";

export const PERIODIC_PAUSE_PRESETS = [5, 10, 15, 20] as const;
export const DEFAULT_AUTO_CONTINUE_SECONDS = 60;
export const PERIODIC_PAUSE_AUTO_CONTINUE_TIMEOUT_MS =
  DEFAULT_AUTO_CONTINUE_SECONDS * 1000;

export function normalizeAutoContinueSeconds(
  value: unknown,
  fallback = DEFAULT_AUTO_CONTINUE_SECONDS
): number {
  const num = typeof value === "number" ? value : parseInt(String(value), 10);
  if (Number.isFinite(num) && num >= 1) {
    return Math.min(3600, Math.floor(num));
  }
  return fallback;
}

export function validateAutoContinueSeconds(
  rawInput: string
): PeriodicPauseInputValidationResult {
  const trimmed = rawInput.trim();
  if (trimmed === "") {
    return { isValid: false, value: null, errorCode: "empty" };
  }
  const parsed = parsePositiveIntegerInput(rawInput);
  if (parsed === null || parsed > 3600) {
    return { isValid: false, value: null, errorCode: "not_positive_integer" };
  }
  return { isValid: true, value: parsed, errorCode: null };
}

export type PeriodicPauseInputErrorCode = "empty" | "not_positive_integer";

export interface PeriodicPauseInputValidationResult {
  isValid: boolean;
  value: number | null;
  errorCode: PeriodicPauseInputErrorCode | null;
}

/**
 * Validates a raw custom periodic-pause interval string without modifying
 * or auto-correcting the user's input.
 */
export function validatePeriodicPauseInterval(
  rawInput: string
): PeriodicPauseInputValidationResult {
  const trimmed = rawInput.trim();
  if (trimmed === "") {
    return {
      isValid: false,
      value: null,
      errorCode: "empty",
    };
  }
  const parsed = parsePositiveIntegerInput(rawInput);
  if (parsed === null) {
    return {
      isValid: false,
      value: null,
      errorCode: "not_positive_integer",
    };
  }
  return {
    isValid: true,
    value: parsed,
    errorCode: null,
  };
}

export function createInitialPeriodicPauseState(
  enabled: boolean,
  interval: number,
  soundEnabled = true,
  autoContinue = true,
  options?: {
    autoContinueSeconds?: number;
    musicEnabled?: boolean;
    musicTrackId?: string;
  }
): QuickReviewPeriodicPauseState {
  const safeInterval =
    Number.isFinite(interval) && interval >= 1 ? Math.floor(interval) : 5;
  const autoContinueSeconds =
    options?.autoContinueSeconds !== undefined
      ? normalizeAutoContinueSeconds(options.autoContinueSeconds)
      : undefined;
  const musicEnabled =
    options?.musicEnabled !== undefined
      ? Boolean(options.musicEnabled)
      : undefined;
  const musicTrackId =
    options?.musicTrackId !== undefined
      ? normalizeCheckpointMusicTrackId(options.musicTrackId)
      : undefined;
  return {
    enabled: Boolean(enabled),
    interval: safeInterval,
    soundEnabled: Boolean(soundEnabled),
    autoContinue: Boolean(autoContinue),
    ...(autoContinueSeconds !== undefined ? { autoContinueSeconds } : {}),
    ...(musicEnabled !== undefined ? { musicEnabled } : {}),
    ...(musicTrackId !== undefined ? { musicTrackId } : {}),
    phase: "normal",
    groupStartIndex: 0,
    groupEndIndex: -1,
    nextResumeIndex: 0,
    completedUniqueCount: 0,
    repeatOffset: 0,
    repeatPassCount: 0,
  };
}

/**
 * Returns the 0-based indices into session.cardIds belonging to the most recently
 * completed periodic-pause group, strictly in ascending original order.
 */
export function getPeriodicPauseGroupIndices(
  state: QuickReviewPeriodicPauseState | undefined,
  totalCards: number
): number[] {
  if (!state || totalCards <= 0) return [];
  if (state.groupEndIndex < state.groupStartIndex) return [];
  const start = Math.max(0, Math.min(totalCards - 1, Math.floor(state.groupStartIndex)));
  const end = Math.max(0, Math.min(totalCards - 1, Math.floor(state.groupEndIndex)));
  if (end < start) return [];
  const indices: number[] = [];
  for (let i = start; i <= end; i++) {
    indices.push(i);
  }
  return indices;
}

/**
 * Returns the exact 0-based indices into session.cardIds for the active replay
 * pass (either the selected subset or the entire current group) in original order.
 */
export function getActiveReplayCardIndices(
  state: QuickReviewPeriodicPauseState | undefined,
  totalCards: number
): number[] {
  if (!state || totalCards <= 0) return [];
  const groupIndices = getPeriodicPauseGroupIndices(state, totalCards);
  if (groupIndices.length === 0) return [];

  if (Array.isArray(state.repeatCardIndices) && state.repeatCardIndices.length > 0) {
    const start = groupIndices[0];
    const end = groupIndices[groupIndices.length - 1];
    const uniqueSorted = Array.from(
      new Set(
        state.repeatCardIndices
          .filter((idx) => Number.isInteger(idx) && idx >= start && idx <= end)
      )
    ).sort((a, b) => a - b);
    if (uniqueSorted.length > 0) {
      return uniqueSorted;
    }
  }

  return groupIndices;
}

/**
 * Returns the card IDs belonging to the current completed checkpoint group in original order.
 */
export function getCheckpointGroupCardIds(session: QuickReviewSession): string[] {
  const indices = getPeriodicPauseGroupIndices(
    session.periodicPause,
    session.cardIds.length
  );
  return indices.map((idx) => session.cardIds[idx]).filter(Boolean);
}

/**
 * Sanitizes a persisted periodic-pause state against a session's card count so
 * reloaded sessions are always structurally valid.
 */
export function normalizeSessionPeriodicPause(
  raw: QuickReviewPeriodicPauseState | undefined,
  totalCards: number,
  cardIds?: string[]
): QuickReviewPeriodicPauseState | undefined {
  if (!raw) return undefined;
  const interval =
    typeof raw.interval === "number" &&
    Number.isFinite(raw.interval) &&
    raw.interval >= 1
      ? Math.floor(raw.interval)
      : 5;
  const enabled = Boolean(raw.enabled);
  const soundEnabled =
    typeof raw.soundEnabled === "boolean" ? raw.soundEnabled : true;
  const autoContinue =
    typeof raw.autoContinue === "boolean" ? raw.autoContinue : true;
  const autoContinueSeconds =
    raw.autoContinueSeconds !== undefined
      ? normalizeAutoContinueSeconds(raw.autoContinueSeconds)
      : undefined;
  const musicEnabled =
    typeof raw.musicEnabled === "boolean" ? raw.musicEnabled : undefined;
  const musicTrackId =
    raw.musicTrackId !== undefined
      ? normalizeCheckpointMusicTrackId(raw.musicTrackId)
      : undefined;
  const maxIndex = Math.max(0, totalCards - 1);

  if (!enabled || totalCards === 0) {
    return createInitialPeriodicPauseState(
      enabled,
      interval,
      soundEnabled,
      autoContinue,
      { autoContinueSeconds, musicEnabled, musicTrackId }
    );
  }

  let phase: QuickReviewPeriodicPauseState["phase"] =
    raw.phase === "paused_checkpoint" || raw.phase === "repeating_group"
      ? raw.phase
      : "normal";

  const groupStartIndex = Math.max(
    0,
    Math.min(maxIndex, Math.floor(raw.groupStartIndex || 0))
  );
  const groupEndIndex =
    typeof raw.groupEndIndex === "number" && raw.groupEndIndex >= groupStartIndex
      ? Math.min(maxIndex, Math.floor(raw.groupEndIndex))
      : -1;
  const groupLength =
    groupEndIndex >= groupStartIndex ? groupEndIndex - groupStartIndex + 1 : 0;

  const completedUniqueCount = Math.max(
    0,
    Math.min(totalCards, Math.floor(raw.completedUniqueCount || 0))
  );
  const nextResumeIndex = Math.max(
    0,
    Math.min(totalCards, Math.floor(raw.nextResumeIndex || completedUniqueCount))
  );
  const repeatPassCount = Math.max(0, Math.floor(raw.repeatPassCount || 0));

  // If paused or repeating without a valid completed group or valid next card, reset safely to normal
  if (
    (phase === "paused_checkpoint" || phase === "repeating_group") &&
    (groupLength === 0 || nextResumeIndex >= totalCards)
  ) {
    return {
      enabled,
      interval,
      soundEnabled,
      autoContinue,
      ...(autoContinueSeconds !== undefined ? { autoContinueSeconds } : {}),
      ...(musicEnabled !== undefined ? { musicEnabled } : {}),
      ...(musicTrackId !== undefined ? { musicTrackId } : {}),
      phase: "normal",
      groupStartIndex: 0,
      groupEndIndex: -1,
      nextResumeIndex: 0,
      completedUniqueCount,
      repeatOffset: 0,
      repeatPassCount: 0,
    };
  }

  const repeatMode: "group" | "selected" | undefined =
    raw.repeatMode === "selected" || raw.repeatMode === "group"
      ? raw.repeatMode
      : undefined;

  let repeatCardIndices: number[] | undefined;
  if (Array.isArray(raw.repeatCardIndices) && groupLength > 0) {
    const valid = Array.from(
      new Set(
        raw.repeatCardIndices.filter(
          (idx) =>
            Number.isInteger(idx) &&
            idx >= groupStartIndex &&
            idx <= groupEndIndex
        )
      )
    ).sort((a, b) => a - b);
    if (valid.length > 0) {
      repeatCardIndices = valid;
    }
  }

  // If persisted in selected-repeat mode with no valid selected indices, safely pause at checkpoint
  if (
    phase === "repeating_group" &&
    repeatMode === "selected" &&
    (!repeatCardIndices || repeatCardIndices.length === 0)
  ) {
    phase = "paused_checkpoint";
  }

  let selectedCardIds: string[] | undefined;
  if (Array.isArray(raw.selectedCardIds) && groupLength > 0) {
    if (Array.isArray(cardIds) && cardIds.length > 0) {
      const groupIdSet = new Set(
        cardIds.slice(groupStartIndex, groupEndIndex + 1)
      );
      const validIds = Array.from(
        new Set(
          raw.selectedCardIds.filter(
            (id) => typeof id === "string" && groupIdSet.has(id)
          )
        )
      );
      if (validIds.length > 0) {
        selectedCardIds = validIds;
      }
    } else {
      const validIds = Array.from(
        new Set(
          raw.selectedCardIds.filter(
            (id) => typeof id === "string" && id.length > 0
          )
        )
      );
      if (validIds.length > 0) {
        selectedCardIds = validIds;
      }
    }
  }

  const effectiveReplayLen =
    repeatCardIndices && repeatCardIndices.length > 0
      ? repeatCardIndices.length
      : groupLength;
  const repeatOffset =
    effectiveReplayLen > 0
      ? Math.max(
          0,
          Math.min(effectiveReplayLen - 1, Math.floor(raw.repeatOffset || 0))
        )
      : 0;

  return {
    enabled,
    interval,
    soundEnabled,
    autoContinue,
    ...(autoContinueSeconds !== undefined ? { autoContinueSeconds } : {}),
    ...(musicEnabled !== undefined ? { musicEnabled } : {}),
    ...(musicTrackId !== undefined ? { musicTrackId } : {}),
    phase,
    groupStartIndex,
    groupEndIndex,
    nextResumeIndex,
    completedUniqueCount,
    repeatOffset,
    repeatPassCount,
    ...(repeatMode !== undefined ? { repeatMode } : {}),
    ...(repeatCardIndices !== undefined ? { repeatCardIndices } : {}),
    ...(selectedCardIds !== undefined ? { selectedCardIds } : {}),
  };
}

export function getPeriodicPauseGroupSize(
  state: QuickReviewPeriodicPauseState | undefined
): number {
  if (!state || state.groupEndIndex < state.groupStartIndex) {
    return state?.interval || 0;
  }
  return state.groupEndIndex - state.groupStartIndex + 1;
}

/**
 * Returns the card index in session.cardIds currently displayed to the user.
 */
export function getEffectiveCardIndex(session: QuickReviewSession): number {
  const total = session.cardIds.length;
  if (total === 0) return 0;

  const pp = session.periodicPause;
  if (pp?.enabled && pp.phase === "repeating_group") {
    const replayIndices = getActiveReplayCardIndices(pp, total);
    if (replayIndices.length > 0) {
      const clampedOffset = Math.max(
        0,
        Math.min(replayIndices.length - 1, pp.repeatOffset)
      );
      return replayIndices[clampedOffset];
    }
    const idx = pp.groupStartIndex + pp.repeatOffset;
    return Math.max(
      pp.groupStartIndex,
      Math.min(pp.groupEndIndex, Math.min(total - 1, idx))
    );
  }
  if (pp?.enabled && pp.phase === "paused_checkpoint" && pp.groupEndIndex >= 0) {
    return Math.max(0, Math.min(total - 1, pp.groupEndIndex));
  }
  return Math.max(0, Math.min(total - 1, session.currentIndex));
}

/**
 * Determines whether completing `completedCardIndex` (0-based in session.cardIds)
 * during normal progression should trigger a periodic pause checkpoint.
 */
export function shouldTriggerCheckpointAfterIndex(
  pp: QuickReviewPeriodicPauseState | undefined,
  completedCardIndex: number,
  totalCards: number
): boolean {
  if (!pp || !pp.enabled || pp.phase !== "normal") return false;
  const interval = Math.max(1, Math.floor(pp.interval));
  const candidateCompleted = completedCardIndex + 1;

  // Never pause after the final card — let the session complete or loop cleanly
  if (candidateCompleted <= 0 || candidateCompleted >= totalCards) {
    return false;
  }

  // Only pause once per unique milestone (e.g. 5, 10, 15, 20)
  if (candidateCompleted <= pp.completedUniqueCount) {
    return false;
  }

  return candidateCompleted % interval === 0;
}

/**
 * Builds the session state for restarting at card 0 in the next Continuous Loop cycle.
 * Preserves the exact original cardIds order and resets periodic pause progress so
 * checkpoints trigger again at configured intervals in the new cycle.
 */
export function restartSessionForNextLoopCycle(
  session: QuickReviewSession
): QuickReviewSession {
  const currentCycle =
    typeof session.loopCycle === "number" &&
    Number.isInteger(session.loopCycle) &&
    session.loopCycle >= 1
      ? session.loopCycle
      : 1;
  const pp = session.periodicPause;

  return {
    ...session,
    currentIndex: 0,
    loopCycle: currentCycle + 1,
    ...(pp
      ? {
          periodicPause: createInitialPeriodicPauseState(
            pp.enabled,
            pp.interval,
            pp.soundEnabled !== false,
            pp.autoContinue !== false,
            {
              autoContinueSeconds: pp.autoContinueSeconds,
              musicEnabled: pp.musicEnabled,
              musicTrackId: pp.musicTrackId,
            }
          ),
        }
      : {}),
  };
}

export type QuickReviewAdvanceOutcome =
  | {
      kind: "advance_card";
      session: QuickReviewSession;
      nextCardIndex: number;
      isRepeat: boolean;
      looped?: boolean;
    }
  | { kind: "checkpoint_paused"; session: QuickReviewSession }
  | { kind: "completed" };

/**
 * Pure transition when the current card finishes (via auto countdown, background audio onended,
 * or manual Next).
 */
export function advanceQuickReviewSession(
  session: QuickReviewSession
): QuickReviewAdvanceOutcome {
  const total = session.cardIds.length;
  if (total === 0) {
    return { kind: "completed" };
  }

  const pp = session.periodicPause;

  // Never advance automatically or manually while waiting at a checkpoint
  if (pp?.enabled && pp.phase === "paused_checkpoint") {
    return { kind: "checkpoint_paused", session };
  }

  // Repeating the current group or selected subset: step through active replay indices
  // in original order, then return to the exact same checkpoint without altering main progress.
  if (pp?.enabled && pp.phase === "repeating_group") {
    const replayIndices = getActiveReplayCardIndices(pp, total);
    const replayLength = Math.max(1, replayIndices.length);
    const nextOffset = pp.repeatOffset + 1;
    if (nextOffset < replayLength) {
      const nextSession: QuickReviewSession = {
        ...session,
        periodicPause: {
          ...pp,
          repeatOffset: nextOffset,
        },
      };
      return {
        kind: "advance_card",
        session: nextSession,
        nextCardIndex: replayIndices[nextOffset],
        isRepeat: true,
      };
    }

    // Finished repeating -> return to the same checkpoint
    const pausedSession: QuickReviewSession = {
      ...session,
      isPlaying: false,
      periodicPause: {
        ...pp,
        phase: "paused_checkpoint",
        repeatOffset: 0,
      },
    };
    return {
      kind: "checkpoint_paused",
      session: pausedSession,
    };
  }

  // Normal progression
  const currentIdx = session.currentIndex;

  if (shouldTriggerCheckpointAfterIndex(pp, currentIdx, total) && pp) {
    const completedCount = currentIdx + 1;
    const interval = Math.max(1, Math.floor(pp.interval));
    const groupStartIndex = Math.max(0, completedCount - interval);
    const groupEndIndex = currentIdx;
    const {
      repeatMode: _rm,
      repeatCardIndices: _rci,
      selectedCardIds: _sci,
      ...basePp
    } = pp;
    const pausedSession: QuickReviewSession = {
      ...session,
      currentIndex: currentIdx,
      isPlaying: false,
      periodicPause: {
        ...basePp,
        phase: "paused_checkpoint",
        groupStartIndex,
        groupEndIndex,
        nextResumeIndex: completedCount,
        completedUniqueCount: completedCount,
        repeatOffset: 0,
        repeatPassCount: 0,
      },
    };
    return {
      kind: "checkpoint_paused",
      session: pausedSession,
    };
  }

  const nextIdx = currentIdx + 1;
  if (nextIdx >= total) {
    if (session.continuousLoop) {
      const loopedSession = restartSessionForNextLoopCycle(session);
      return {
        kind: "advance_card",
        session: loopedSession,
        nextCardIndex: 0,
        isRepeat: false,
        looped: true,
      };
    }
    return { kind: "completed" };
  }

  const nextSession: QuickReviewSession = {
    ...session,
    currentIndex: nextIdx,
  };
  return {
    kind: "advance_card",
    session: nextSession,
    nextCardIndex: nextIdx,
    isRepeat: false,
  };
}

export type QuickReviewStepBackOutcome =
  | { kind: "moved"; session: QuickReviewSession; prevCardIndex: number; isRepeat: boolean }
  | { kind: "noop" };

/**
 * Pure transition for stepping backward (Previous button / swipe / ArrowRight).
 * In repeating_group mode, stays strictly inside the active replay subset/group.
 */
export function stepBackwardQuickReviewSession(
  session: QuickReviewSession
): QuickReviewStepBackOutcome {
  const pp = session.periodicPause;

  if (pp?.enabled && pp.phase === "paused_checkpoint") {
    return { kind: "noop" };
  }

  if (pp?.enabled && pp.phase === "repeating_group") {
    if (pp.repeatOffset <= 0) {
      return { kind: "noop" };
    }
    const replayIndices = getActiveReplayCardIndices(pp, session.cardIds.length);
    const prevOffset = pp.repeatOffset - 1;
    const prevCardIndex =
      replayIndices[prevOffset] ?? pp.groupStartIndex + prevOffset;
    return {
      kind: "moved",
      session: {
        ...session,
        periodicPause: {
          ...pp,
          repeatOffset: prevOffset,
        },
      },
      prevCardIndex,
      isRepeat: true,
    };
  }

  if (session.currentIndex <= 0) {
    return { kind: "noop" };
  }

  const prevIdx = session.currentIndex - 1;
  return {
    kind: "moved",
    session: {
      ...session,
      currentIndex: prevIdx,
    },
    prevCardIndex: prevIdx,
    isRepeat: false,
  };
}

/**
 * Pure transition when the user clicks "Continue Review" at a periodic pause checkpoint.
 * Always resumes from the next unreviewed card (`nextResumeIndex`) and clears temporary
 * checkpoint selections.
 */
export function continueFromPeriodicPause(
  session: QuickReviewSession
): { kind: "resumed"; session: QuickReviewSession; nextCardIndex: number } | { kind: "completed" } {
  const pp = session.periodicPause;
  if (!pp || !pp.enabled) {
    return {
      kind: "resumed",
      session,
      nextCardIndex: session.currentIndex,
    };
  }

  const nextIdx = pp.nextResumeIndex;
  if (nextIdx >= session.cardIds.length) {
    return { kind: "completed" };
  }

  const {
    repeatMode: _rm,
    repeatCardIndices: _rci,
    selectedCardIds: _sci,
    ...basePp
  } = pp;

  const resumedSession: QuickReviewSession = {
    ...session,
    currentIndex: nextIdx,
    isPlaying: session.playbackMode === "auto",
    periodicPause: {
      ...basePp,
      phase: "normal",
      repeatOffset: 0,
      repeatPassCount: 0,
    },
  };

  return {
    kind: "resumed",
    session: resumedSession,
    nextCardIndex: nextIdx,
  };
}

/**
 * Pure transition when the user clicks "Repeat Current Cards" at a periodic pause checkpoint.
 * Replays every card in the most recently completed group in its original order without
 * altering main session progress (`currentIndex`, `completedUniqueCount`, `nextResumeIndex`).
 */
export function startRepeatLastGroup(
  session: QuickReviewSession
): { session: QuickReviewSession; startCardIndex: number } | null {
  const pp = session.periodicPause;
  if (
    !pp ||
    !pp.enabled ||
    pp.groupEndIndex < pp.groupStartIndex ||
    pp.groupStartIndex >= session.cardIds.length
  ) {
    return null;
  }

  const groupIndices = getPeriodicPauseGroupIndices(pp, session.cardIds.length);
  if (groupIndices.length === 0) {
    return null;
  }

  const repeatSession: QuickReviewSession = {
    ...session,
    isPlaying: session.playbackMode === "auto",
    periodicPause: {
      ...pp,
      phase: "repeating_group",
      repeatOffset: 0,
      repeatPassCount: pp.repeatPassCount + 1,
      repeatMode: "group",
      repeatCardIndices: groupIndices,
    },
  };

  return {
    session: repeatSession,
    startCardIndex: groupIndices[0],
  };
}

/**
 * Pure transition when the user clicks "Review Selected Cards (N)" at a periodic pause
 * checkpoint. Replays only the selected cards from the current group in their original
 * order without altering main session progress.
 */
export function startRepeatSelectedCards(
  session: QuickReviewSession,
  selectedCardIds: string[]
): { session: QuickReviewSession; startCardIndex: number } | null {
  const pp = session.periodicPause;
  if (
    !pp ||
    !pp.enabled ||
    pp.groupEndIndex < pp.groupStartIndex ||
    pp.groupStartIndex >= session.cardIds.length ||
    !Array.isArray(selectedCardIds) ||
    selectedCardIds.length === 0
  ) {
    return null;
  }

  const selectedSet = new Set(selectedCardIds);
  const groupIndices = getPeriodicPauseGroupIndices(pp, session.cardIds.length);
  const selectedIndices = groupIndices.filter((idx) =>
    selectedSet.has(session.cardIds[idx])
  );

  if (selectedIndices.length === 0) {
    return null;
  }

  const orderedSelectedIds = selectedIndices.map((idx) => session.cardIds[idx]);

  const repeatSession: QuickReviewSession = {
    ...session,
    isPlaying: session.playbackMode === "auto",
    periodicPause: {
      ...pp,
      phase: "repeating_group",
      repeatOffset: 0,
      repeatPassCount: pp.repeatPassCount + 1,
      repeatMode: "selected",
      repeatCardIndices: selectedIndices,
      selectedCardIds: orderedSelectedIds,
    },
  };

  return {
    session: repeatSession,
    startCardIndex: selectedIndices[0],
  };
}
