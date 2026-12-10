import type {
  LeitnerIntervals,
  LeitnerState,
  LightReviewGradeAction,
  QuickReviewSession,
  ReviewEvent,
  StudyActionType,
} from "../types";
import { LeitnerEngine, type StateTransitionResult } from "./LeitnerEngine";
import { DailyReviewTracker } from "./DailyReviewTracker";
import {
  leitnerRepo,
  reviewEventRepo,
  settingsRepo,
} from "../repositories";
import { getLocalToday } from "../utils/dateUtils";

export interface LightReviewGradingDeps {
  getLeitnerState: (cardId: string) => Promise<LeitnerState | undefined>;
  saveLeitnerState: (state: LeitnerState) => Promise<void>;
  addReviewEvent: (event: ReviewEvent) => Promise<void>;
  getLeitnerIntervals: () => Promise<LeitnerIntervals>;
  markCardSeenToday: (cardId: string, today: string) => void;
  notifyDataSync: () => void;
}

const defaultDeps: LightReviewGradingDeps = {
  getLeitnerState: (cardId) => leitnerRepo.getByCardId(cardId),
  saveLeitnerState: (state) => leitnerRepo.save(state),
  addReviewEvent: (event) => reviewEventRepo.add(event),
  getLeitnerIntervals: async () => {
    const settings = await settingsRepo.get();
    return settings.leitnerIntervals;
  },
  markCardSeenToday: (cardId, today) => {
    DailyReviewTracker.markCardSeenToday(cardId, today);
  },
  notifyDataSync: () => {
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("leitner-data-sync"));
    }
  },
};

export function isLightReviewSession(
  session: QuickReviewSession | null | undefined
): boolean {
  return Boolean(session?.isLightReview);
}

export function getLightReviewCardChoice(
  session: QuickReviewSession | null | undefined,
  cardId: string | null | undefined
): LightReviewGradeAction | null {
  if (!session || !cardId) return null;
  const choice = session.cardGradeChoices?.[cardId];
  if (
    choice === "box1" ||
    choice === "review_again_today" ||
    choice === "promote"
  ) {
    return choice;
  }
  return null;
}

export function isLightReviewCardGraded(
  session: QuickReviewSession | null | undefined,
  cardId: string | null | undefined
): boolean {
  if (!session || !cardId) return false;
  if (getLightReviewCardChoice(session, cardId) !== null) {
    return true;
  }
  return Boolean(session.gradedCardIds?.includes(cardId));
}

export function canGradeLightReviewCard(params: {
  session: QuickReviewSession | null | undefined;
  cardId: string | null | undefined;
  isRepeatPass?: boolean;
  isManual?: boolean;
  inFlightCardIds?: Set<string> | null;
}): boolean {
  const {
    session,
    cardId,
    isRepeatPass = false,
    isManual = false,
    inFlightCardIds,
  } = params;

  if (!isLightReviewSession(session) || !cardId) {
    return false;
  }
  if (!isManual && isRepeatPass) {
    return false;
  }
  if (inFlightCardIds?.has(cardId)) {
    return false;
  }
  if (isLightReviewCardGraded(session, cardId)) {
    return false;
  }
  return true;
}

export function recordLightReviewCardGradeInSession(
  session: QuickReviewSession,
  cardId: string,
  action: LightReviewGradeAction
): QuickReviewSession {
  const existingIds = Array.isArray(session.gradedCardIds)
    ? session.gradedCardIds
    : [];
  const nextGradedIds = existingIds.includes(cardId)
    ? existingIds
    : [...existingIds, cardId];

  return {
    ...session,
    gradedCardIds: nextGradedIds,
    cardGradeChoices: {
      ...(session.cardGradeChoices || {}),
      [cardId]: action,
    },
  };
}

/**
 * Pure Leitner transition for Light Review:
 * - "box1": resets card to Box 1 via LeitnerEngine "reset"
 * - "review_again_today": keeps current box, logs "again", and schedules nextReviewDate = today
 * - "promote": advances Box 1..4 -> next box ("next") and keeps Box 5 with Box 5 interval ("keep")
 */
export function calculateLightReviewTransition(
  currentState: LeitnerState,
  action: LightReviewGradeAction,
  intervals: LeitnerIntervals,
  today: string = getLocalToday()
): StateTransitionResult {
  if (action === "box1") {
    return LeitnerEngine.calculateAction(currentState, "reset", intervals, today);
  }

  if (action === "review_again_today") {
    const result = LeitnerEngine.calculateAction(
      currentState,
      "again",
      intervals,
      today
    );
    return {
      ...result,
      updatedState: {
        ...result.updatedState,
        box: currentState.box,
        nextReviewDate: today,
      },
    };
  }

  const studyAction: StudyActionType =
    currentState.box >= 5 ? "keep" : "next";
  return LeitnerEngine.calculateAction(
    currentState,
    studyAction,
    intervals,
    today
  );
}

export async function applyLightReviewGrade(params: {
  cardId: string;
  action: LightReviewGradeAction;
  today?: string;
  deps?: LightReviewGradingDeps;
}): Promise<{ updatedState: LeitnerState; action: LightReviewGradeAction }> {
  const { cardId, action, today = getLocalToday(), deps = defaultDeps } = params;
  const intervals = await deps.getLeitnerIntervals();
  const existingState = await deps.getLeitnerState(cardId);
  const baseState =
    existingState ?? LeitnerEngine.createInitialState(cardId, today);

  const { updatedState, reviewEvent } = calculateLightReviewTransition(
    baseState,
    action,
    intervals,
    today
  );

  const eventId = `rev_lr_${Date.now()}_${Math.random()
    .toString(36)
    .substring(2, 7)}`;

  await deps.addReviewEvent({
    ...reviewEvent,
    id: eventId,
    createdAt: new Date().toISOString(),
  });
  await deps.saveLeitnerState(updatedState);
  deps.markCardSeenToday(cardId, today);
  deps.notifyDataSync();

  return {
    updatedState,
    action,
  };
}
