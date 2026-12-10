import { getLocalToday } from "../utils/dateUtils";
import type { LeitnerBoxNumber } from "../types";

export interface DailyTrackingRecord {
  date: string; // YYYY-MM-DD
  seenCardIds: string[];
  dueSnapshotsByBox?: Record<string, string[]>; // box "1" -> ["card1", "card2"]
}

const STORAGE_KEY = "leitner_daily_review_tracker_v1";

export class DailyReviewTracker {
  private static memoryCache: DailyTrackingRecord | null = null;

  /**
   * Retrieves the current tracking record for today (local timezone).
   * Automatically performs a clean daily reset if the stored record belongs to a previous day.
   */
  public static getTodayRecord(today: string = getLocalToday()): DailyTrackingRecord {
    let localRecord: DailyTrackingRecord | null = null;
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed: DailyTrackingRecord = JSON.parse(raw);
          if (parsed && parsed.date === today && Array.isArray(parsed.seenCardIds)) {
            localRecord = {
              date: today,
              seenCardIds: Array.from(new Set(parsed.seenCardIds)),
              dueSnapshotsByBox: parsed.dueSnapshotsByBox || {},
            };
          }
        }
      }
    } catch (e) {
      console.warn("[DailyReviewTracker] Error reading localStorage:", e);
    }

    if (localRecord) {
      this.memoryCache = localRecord;
      return localRecord;
    }

    if (this.memoryCache && this.memoryCache.date === today) {
      return this.memoryCache;
    }

    // New day or uninitialized -> clean daily state for today
    this.memoryCache = {
      date: today,
      seenCardIds: [],
      dueSnapshotsByBox: {},
    };
    this.saveRecord(this.memoryCache);
    return this.memoryCache;
  }

  /**
   * Saves the tracking record to localStorage and updates in-memory cache.
   */
  private static saveRecord(record: DailyTrackingRecord): void {
    this.memoryCache = record;
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(record));
      }
    } catch (e) {
      console.warn("[DailyReviewTracker] Error writing localStorage:", e);
    }
  }

  /**
   * Marks a card as Seen Today.
   * Duplicate displays are ignored via Set semantics.
   * Triggered immediately when the card is rendered in the review page.
   */
  public static markCardSeenToday(cardId: string, today: string = getLocalToday()): void {
    if (!cardId || typeof cardId !== "string") return;

    const trimmedId = cardId.trim();
    if (!trimmedId) return;

    const current = this.getTodayRecord(today);
    if (!current.seenCardIds.includes(trimmedId)) {
      const updatedList = [...current.seenCardIds, trimmedId];
      const updatedRecord: DailyTrackingRecord = {
        ...current,
        date: today,
        seenCardIds: updatedList,
      };
      this.saveRecord(updatedRecord);

      // Dispatch event to inform other components (e.g., Home ribbon) of completion updates
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("leitner-data-sync"));
      }
    }
  }

  /**
   * Retrieves the Set of unique card IDs seen today.
   */
  public static getSeenCardIdsToday(today: string = getLocalToday()): Set<string> {
    const record = this.getTodayRecord(today);
    return new Set(record.seenCardIds);
  }

  /**
   * Records a snapshot of due cards for a box at session start or during evaluation.
   */
  public static recordDueCardsSnapshot(
    boxNum: LeitnerBoxNumber,
    cardIds: string[],
    today: string = getLocalToday()
  ): void {
    if (!cardIds || cardIds.length === 0) return;

    const current = this.getTodayRecord(today);
    const boxKey = boxNum.toString();
    const existing = current.dueSnapshotsByBox?.[boxKey] || [];
    const merged = Array.from(new Set([...existing, ...cardIds]));

    const updatedRecord: DailyTrackingRecord = {
      ...current,
      date: today,
      dueSnapshotsByBox: {
        ...(current.dueSnapshotsByBox || {}),
        [boxKey]: merged,
      },
    };
    this.saveRecord(updatedRecord);
  }

  /**
   * Retrieves any recorded due card IDs snapshot for a specific box today.
   */
  public static getSnapshotDueCards(
    boxNum: LeitnerBoxNumber,
    today: string = getLocalToday()
  ): string[] {
    const current = this.getTodayRecord(today);
    return current.dueSnapshotsByBox?.[boxNum.toString()] || [];
  }

  /**
   * Pure evaluator for box completion:
   * A box is completed if it has target review cards today AND all target card IDs have been seen today.
   */
  public static calculateBoxCompletion(params: {
    currentlyDueCardIds: string[];
    reviewedFromBoxTodayCardIds?: string[];
    snapshotDueCardIds?: string[];
    seenTodayCardIds: Set<string>;
  }): { isCompletedToday: boolean; seenTodayCount: number; todayTargetCount: number } {
    const {
      currentlyDueCardIds,
      reviewedFromBoxTodayCardIds = [],
      snapshotDueCardIds = [],
      seenTodayCardIds,
    } = params;

    const allTodayTargetCardIds = Array.from(
      new Set([...currentlyDueCardIds, ...reviewedFromBoxTodayCardIds, ...snapshotDueCardIds])
    );

    const hasTargetCards = allTodayTargetCardIds.length > 0;
    const isCompletedToday =
      hasTargetCards && allTodayTargetCardIds.every((id) => seenTodayCardIds.has(id));

    const seenTodayCount = allTodayTargetCardIds.filter((id) =>
      seenTodayCardIds.has(id)
    ).length;

    return {
      isCompletedToday,
      seenTodayCount,
      todayTargetCount: allTodayTargetCardIds.length,
    };
  }

  /**
   * Clears in-memory cache (primarily useful for unit tests).
   */
  public static _resetForTesting(): void {
    this.memoryCache = null;
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.removeItem(STORAGE_KEY);
    }
  }
}
