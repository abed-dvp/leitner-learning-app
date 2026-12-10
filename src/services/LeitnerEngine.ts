import type {
  LeitnerState,
  LeitnerIntervals,
  StudyActionType,
  LeitnerBoxNumber,
  ReviewEvent,
} from "../types";
import { addReviewDays, isDue } from "../utils/dateUtils";

export interface StateTransitionResult {
  updatedState: LeitnerState;
  reviewEvent: Omit<ReviewEvent, "id" | "createdAt">;
}

export class LeitnerEngine {
  /**
   * Initializes state for a new flashcard in Box 1 with nextReviewDate = today
   */
  static createInitialState(cardId: string, today: string): LeitnerState {
    const nowIso = new Date().toISOString();
    return {
      cardId,
      box: 1,
      nextReviewDate: today,
      lastReviewedDate: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  }

  /**
   * Calculates the updated LeitnerState and ReviewEvent for a study action
   */
  static calculateAction(
    currentState: LeitnerState,
    action: StudyActionType,
    intervals: LeitnerIntervals,
    today: string
  ): StateTransitionResult {
    const previousBox = currentState.box;
    let resultingBox: LeitnerBoxNumber = currentState.box;
    let nextReviewDate = currentState.nextReviewDate;
    const wasEarlyReview = !isDue(currentState.nextReviewDate, today);

    switch (action) {
      case "again": {
        // Stays in current box, scheduling does not change yet
        resultingBox = currentState.box;
        nextReviewDate = currentState.nextReviewDate;
        break;
      }
      case "next": {
        // Moves to next box (up to Box 5)
        if (currentState.box < 5) {
          resultingBox = (currentState.box + 1) as LeitnerBoxNumber;
        } else {
          resultingBox = 5;
        }
        const intervalDays = intervals[resultingBox];
        nextReviewDate = addReviewDays(today, intervalDays);
        break;
      }
      case "reset": {
        // Resets to Box 1
        resultingBox = 1;
        const intervalDays = intervals[1];
        nextReviewDate = addReviewDays(today, intervalDays);
        break;
      }
      case "keep": {
        // Stays in Box 5, gets Box 5 interval
        resultingBox = 5;
        const intervalDays = intervals[5];
        nextReviewDate = addReviewDays(today, intervalDays);
        break;
      }
    }

    const updatedState: LeitnerState = {
      ...currentState,
      box: resultingBox,
      nextReviewDate,
      lastReviewedDate: today,
      updatedAt: new Date().toISOString(),
    };

    const reviewEvent: Omit<ReviewEvent, "id" | "createdAt"> = {
      cardId: currentState.cardId,
      action,
      previousBox,
      resultingBox,
      wasEarlyReview,
      reviewedOn: today,
    };

    return { updatedState, reviewEvent };
  }

  /**
   * Manually changes a card's box from settings/card detail, scheduling today + new box interval
   */
  static changeBoxManually(
    currentState: LeitnerState,
    destinationBox: LeitnerBoxNumber,
    intervals: LeitnerIntervals,
    today: string
  ): LeitnerState {
    const intervalDays = intervals[destinationBox];
    return {
      ...currentState,
      box: destinationBox,
      nextReviewDate: addReviewDays(today, intervalDays),
      updatedAt: new Date().toISOString(),
    };
  }

  /**
   * Selects cards for a study session:
   * 1. Filters by selected boxes
   * 2. Sorts Due cards by oldest nextReviewDate first
   * 3. If needed and allowed, fills remaining slots with Early Review cards sorted ascending (nearest upcoming first)
   */
  static selectStudyCards(
    states: LeitnerState[],
    requestedAmount: number,
    selectedBoxes: number[],
    allowEarlyReview: boolean,
    today: string
  ): {
    selectedCardIds: string[];
    dueCount: number;
    earlyCount: number;
  } {
    // Filter by selected box numbers
    const validBoxes = selectedBoxes.length > 0 ? selectedBoxes : [1, 2, 3, 4, 5];
    const filtered = states.filter((s) => validBoxes.includes(s.box));

    const dueCards = filtered.filter((s) => isDue(s.nextReviewDate, today));
    const earlyCards = filtered.filter((s) => !isDue(s.nextReviewDate, today));

    // Sort Due: oldest nextReviewDate first (e.g. 2026-03-01 before 2026-03-05)
    dueCards.sort((a, b) => a.nextReviewDate.localeCompare(b.nextReviewDate));

    // Sort Early: closest to today first (e.g. 2026-03-09 before 2026-03-12)
    earlyCards.sort((a, b) => a.nextReviewDate.localeCompare(b.nextReviewDate));

    if (dueCards.length >= requestedAmount) {
      const selected = dueCards.slice(0, requestedAmount).map((s) => s.cardId);
      return {
        selectedCardIds: selected,
        dueCount: selected.length,
        earlyCount: 0,
      };
    }

    const selectedDue = dueCards.map((s) => s.cardId);
    let selectedEarly: string[] = [];

    if (allowEarlyReview) {
      const remainingSlots = requestedAmount - selectedDue.length;
      selectedEarly = earlyCards.slice(0, remainingSlots).map((s) => s.cardId);
    }

    return {
      selectedCardIds: [...selectedDue, ...selectedEarly],
      dueCount: selectedDue.length,
      earlyCount: selectedEarly.length,
    };
  }
}
