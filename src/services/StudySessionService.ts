import type {
  StudySession,
  StudyActionType,
  LeitnerIntervals,
  FrontMode,
} from "../types";
import { LeitnerEngine } from "./LeitnerEngine";
import {
  leitnerRepo,
  reviewEventRepo,
} from "../repositories";
import { getLocalToday } from "../utils/dateUtils";

export class StudySessionService {
  /**
   * Initializes a new study session
   */
  static createSession(params: {
    cardIds: string[];
    selectedBoxes: number[];
    frontMode: FrontMode;
    autoPlayAudio: boolean;
    autoPlayAudioOnCardAppearance?: boolean;
    autoPlayExampleOnReveal?: boolean;
    autoPlayTransformedExampleOnReveal?: boolean;
    autoPlayGrammarFormOnReveal?: boolean;
    autoPlayPersianMeaningOnReveal?: boolean;
    revealAudioSequence?: StudySession["revealAudioSequence"];
    keepScreenAwake?: boolean;
  }): StudySession {
    const id = `session_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    return {
      id,
      originalCardIds: [...params.cardIds],
      queue: [...params.cardIds],
      resolvedCardIds: [],
      totalUniqueCards: params.cardIds.length,
      repetitionCount: 0,
      selectedBoxes: params.selectedBoxes,
      frontMode: params.frontMode,
      autoPlayAudio: params.autoPlayAudio,
      autoPlayAudioOnCardAppearance: params.autoPlayAudioOnCardAppearance ?? false,
      autoPlayExampleOnReveal: params.autoPlayExampleOnReveal ?? false,
      autoPlayTransformedExampleOnReveal: params.autoPlayTransformedExampleOnReveal ?? false,
      autoPlayGrammarFormOnReveal: params.autoPlayGrammarFormOnReveal ?? false,
      autoPlayPersianMeaningOnReveal: params.autoPlayPersianMeaningOnReveal ?? false,
      ...(params.revealAudioSequence
        ? { revealAudioSequence: params.revealAudioSequence }
        : {}),
      keepScreenAwake: params.keepScreenAwake ?? true,
      startedAt: new Date().toISOString(),
    };
  }

  /**
   * Processes a user action (again | next | reset | keep) for the current card at the head of queue.
   * Returns the updated session.
   */
  static async processCardAction(
    session: StudySession,
    action: StudyActionType,
    intervals: LeitnerIntervals,
    today: string = getLocalToday()
  ): Promise<StudySession> {
    if (session.queue.length === 0) {
      return session;
    }

    const currentCardId = session.queue[0];
    const remainingQueue = session.queue.slice(1);

    const currentState = await leitnerRepo.getByCardId(currentCardId);
    if (!currentState) {
      // If no state found, remove from queue to avoid deadlocks
      return {
        ...session,
        queue: remainingQueue,
      };
    }

    const { updatedState, reviewEvent } = LeitnerEngine.calculateAction(
      currentState,
      action,
      intervals,
      today
    );

    // Save review event
    const eventId = `rev_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    await reviewEventRepo.add({
      ...reviewEvent,
      id: eventId,
      createdAt: new Date().toISOString(),
    });

    // Persist updated LeitnerState immediately
    await leitnerRepo.save(updatedState);

    if (action === "again") {
      // Re-append card to the back of the queue; not marked as completed
      return {
        ...session,
        queue: [...remainingQueue, currentCardId],
        repetitionCount: session.repetitionCount + 1,
      };
    } else {
      // next, reset, keep: card is resolved and removed from queue
      const resolved = session.resolvedCardIds.includes(currentCardId)
        ? session.resolvedCardIds
        : [...session.resolvedCardIds, currentCardId];

      return {
        ...session,
        queue: remainingQueue,
        resolvedCardIds: resolved,
      };
    }
  }
}
