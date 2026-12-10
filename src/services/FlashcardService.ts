import type {
  Flashcard,
  FlashcardOutput,
  LeitnerBoxNumber,
  LeitnerState,
} from "../types";
import { isCardStarred } from "../types";
import {
  flashcardRepo,
  leitnerRepo,
  reviewEventRepo,
  settingsRepo,
  templateRepo,
} from "../repositories";
import { LeitnerEngine } from "./LeitnerEngine";
import { getLocalToday, isDue } from "../utils/dateUtils";
import { DailyReviewTracker } from "./DailyReviewTracker";
import {
  areEquivalentMeanings,
  isFlashcardOutputLanguage,
  resolveGlobalOutputLanguage,
} from "../utils/cardLanguage";

export interface BoxStat {
  box: LeitnerBoxNumber;
  dueCount: number;
  totalCount: number;
  isCompletedToday: boolean;
  seenTodayCount: number;
  todayTargetCount: number;
}

export interface HomeStats {
  totalDue: number;
  totalCards: number;
  starredCount: number;
  boxStats: BoxStat[];
}

export class FlashcardService {
  /**
   * Saves a new flashcard and initializes its LeitnerState in Box 1, due today
   */
  static async createNewFlashcard(data: FlashcardOutput): Promise<Flashcard> {
    const today = getLocalToday();
    const template = await templateRepo.getDefault();
    const settings = await settingsRepo.get();

    const id = `card_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const nowIso = new Date().toISOString();

    const resolvedOutputLanguage = isFlashcardOutputLanguage(data.outputLanguage)
      ? data.outputLanguage
      : resolveGlobalOutputLanguage(settings);

    const trimmedPrimaryMeaning = data.primaryMeaning.trim();
    const rawSecondaryMeaning = data.secondaryMeaning
      ? data.secondaryMeaning.trim()
      : null;
    const resolvedSecondaryMeaning =
      resolvedOutputLanguage === "en" ||
      areEquivalentMeanings(trimmedPrimaryMeaning, rawSecondaryMeaning)
        ? null
        : rawSecondaryMeaning;

    const newCard: Flashcard = {
      id,
      learningLanguage: settings.languages.learningLanguage,
      outputLanguage: resolvedOutputLanguage,
      explanationLanguage: resolvedOutputLanguage,
      secondaryTranslationLanguage:
        resolvedOutputLanguage === "en"
          ? null
          : settings.languages.secondaryTranslationLanguage,
      term: data.term.trim(),
      canonicalForm: data.canonicalForm.trim(),
      partOfSpeech: data.partOfSpeech.trim(),
      primaryMeaning: trimmedPrimaryMeaning,
      secondaryMeaning: resolvedSecondaryMeaning,
      synonym: data.synonym ? data.synonym.trim() : null,
      ...(data.noSynonym ? { noSynonym: true } : {}),
      exampleFull: data.exampleFull.trim(),
      exampleCloze: data.exampleCloze.trim(),
      exampleTranslation: data.exampleTranslation.trim(),
      transformedExample: data.transformedExample ? data.transformedExample.trim() : null,
      transformedExampleTranslation: data.transformedExampleTranslation
        ? data.transformedExampleTranslation.trim()
        : null,
      grammar: data.grammar,
      similarWords: data.similarWords || [],
      explanation: data.explanation.trim(),
      etymology: data.etymology ? data.etymology.trim() : null,
      nuance: data.nuance ? data.nuance.trim() : null,
      templateId: template.id,
      templateVersion: template.version,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    // 1. Save Flashcard
    await flashcardRepo.save(newCard);

    // 2. Initialize Leitner state in Box 1 with nextReviewDate = today
    const initState = LeitnerEngine.createInitialState(id, today);
    await leitnerRepo.save(initState);

    return newCard;
  }

  /**
   * Updates an existing flashcard's content without resetting its Leitner state
   */
  static async updateFlashcardContent(updated: Flashcard): Promise<void> {
    const cardToSave: Flashcard = {
      ...updated,
      updatedAt: new Date().toISOString(),
    };
    await flashcardRepo.save(cardToSave);
  }

  /**
   * Deletes a flashcard, its corresponding Leitner state, and associated review events
   */
  static async deleteFlashcard(cardId: string): Promise<void> {
    await flashcardRepo.delete(cardId);
    await leitnerRepo.delete(cardId);
    await reviewEventRepo.deleteByCardId(cardId);
  }

  /**
   * Changes the box of a card manually
   */
  static async changeBox(
    cardId: string,
    destinationBox: LeitnerBoxNumber
  ): Promise<LeitnerState> {
    const currentState = await leitnerRepo.getByCardId(cardId);
    if (!currentState) {
      throw new Error(`Leitner state not found for card: ${cardId}`);
    }

    const settings = await settingsRepo.get();
    const today = getLocalToday();

    const updatedState = LeitnerEngine.changeBoxManually(
      currentState,
      destinationBox,
      settings.leitnerIntervals,
      today
    );

    await leitnerRepo.save(updatedState);
    return updatedState;
  }

  /**
   * Calculates live stats for Home dashboard
   */
  static async getHomeStats(): Promise<HomeStats> {
    try {
      const today = getLocalToday();
      const allStates = await leitnerRepo.getAll();
      const allCards = await flashcardRepo.getAll();
      const allReviewEvents = await reviewEventRepo.getAll();

      const todayReviewEvents = allReviewEvents.filter((e) => e.reviewedOn === today);
      const seenCardIds = new Set([
        ...Array.from(DailyReviewTracker.getSeenCardIdsToday(today)),
        ...todayReviewEvents.map((e) => e.cardId),
      ]);

      const cardIdSet = new Set(allCards.map((c) => c.id));
      const stateMap = new Map<string, LeitnerState>();
      for (const state of allStates) {
        if (cardIdSet.has(state.cardId)) {
          stateMap.set(state.cardId, state);
        }
      }

      const validStates = Array.from(stateMap.values());

      let totalDue = 0;
      const boxStats: BoxStat[] = ([1, 2, 3, 4, 5] as LeitnerBoxNumber[]).map((boxNum) => {
        const statesInBox = validStates.filter((s) => s.box === boxNum);
        const currentlyDueCards = statesInBox
          .filter((s) => isDue(s.nextReviewDate, today))
          .map((s) => s.cardId);

        const dueInBox = currentlyDueCards.length;
        totalDue += dueInBox;

        if (currentlyDueCards.length > 0) {
          DailyReviewTracker.recordDueCardsSnapshot(boxNum, currentlyDueCards, today);
        }

        // Cards that were scheduled or reviewed from this box today:
        const reviewedFromThisBoxToday = todayReviewEvents
          .filter((e) => e.previousBox === boxNum && cardIdSet.has(e.cardId))
          .map((e) => e.cardId);

        const snapshotDueCards = DailyReviewTracker.getSnapshotDueCards(boxNum, today)
          .filter((id) => cardIdSet.has(id));

        // Union of all unique cards that were due/scheduled for this box today
        const allTodayTargetCardIds = Array.from(
          new Set([...currentlyDueCards, ...reviewedFromThisBoxToday, ...snapshotDueCards])
        );

        // A box is completed if it had target review cards today AND every target card was seen today
        const hasTargetCards = allTodayTargetCardIds.length > 0;
        const isCompletedToday =
          hasTargetCards && allTodayTargetCardIds.every((id) => seenCardIds.has(id));

        const seenTodayCount = allTodayTargetCardIds.filter((id) => seenCardIds.has(id)).length;

        return {
          box: boxNum,
          dueCount: dueInBox,
          totalCount: statesInBox.length,
          isCompletedToday,
          seenTodayCount,
          todayTargetCount: allTodayTargetCardIds.length,
        };
      });

      const starredCount = allCards.filter((c) => isCardStarred(c)).length;

      return {
        totalDue,
        totalCards: validCardsCount(validStates.length, allCards.length),
        starredCount,
        boxStats,
      };
    } catch (err) {
      console.error("[FlashcardService] getHomeStats error:", err);
      return {
        totalDue: 0,
        totalCards: 0,
        starredCount: 0,
        boxStats: [1, 2, 3, 4, 5].map((box) => ({
          box: box as any,
          dueCount: 0,
          totalCount: 0,
          isCompletedToday: false,
          seenTodayCount: 0,
          todayTargetCount: 0,
        })),
      };
    }
  }

}

function validCardsCount(statesCount: number, cardsCount: number): number {
  return Math.min(statesCount, cardsCount);
}
