import { describe, it, expect, beforeEach } from "vitest";
import { DailyReviewTracker } from "./DailyReviewTracker";

describe("DailyReviewTracker", () => {
  beforeEach(() => {
    DailyReviewTracker._resetForTesting();
  });

  it("marks a card as seen today using unique card ID set semantics", () => {
    const today = "2026-10-04";
    DailyReviewTracker.markCardSeenToday("card_A", today);
    DailyReviewTracker.markCardSeenToday("card_B", today);
    // Duplicate views of card_A
    DailyReviewTracker.markCardSeenToday("card_A", today);

    const seen = DailyReviewTracker.getSeenCardIdsToday(today);
    expect(seen.size).toBe(2);
    expect(seen.has("card_A")).toBe(true);
    expect(seen.has("card_B")).toBe(true);
    expect(seen.has("card_C")).toBe(false);
  });

  it("handles navigation repetition without resetting seen set (e.g. A -> B -> C -> Back to 1 -> A)", () => {
    const today = "2026-10-04";
    // First pass
    DailyReviewTracker.markCardSeenToday("card_A", today);
    DailyReviewTracker.markCardSeenToday("card_B", today);
    DailyReviewTracker.markCardSeenToday("card_C", today);
    // User goes backward or Back to 1
    DailyReviewTracker.markCardSeenToday("card_B", today);
    DailyReviewTracker.markCardSeenToday("card_A", today);

    const seen = DailyReviewTracker.getSeenCardIdsToday(today);
    expect(seen.size).toBe(3);
    expect(Array.from(seen).sort()).toEqual(["card_A", "card_B", "card_C"]);
  });

  it("performs clean daily reset on a new date", () => {
    DailyReviewTracker.markCardSeenToday("card_A", "2026-10-04");
    DailyReviewTracker.markCardSeenToday("card_B", "2026-10-04");

    const seenOldDay = DailyReviewTracker.getSeenCardIdsToday("2026-10-04");
    expect(seenOldDay.size).toBe(2);

    // Next day
    const seenNewDay = DailyReviewTracker.getSeenCardIdsToday("2026-10-05");
    expect(seenNewDay.size).toBe(0);
  });

  it("records and retrieves due cards snapshot per box", () => {
    const today = "2026-10-04";
    DailyReviewTracker.recordDueCardsSnapshot(1, ["card_1", "card_2"], today);
    const snap = DailyReviewTracker.getSnapshotDueCards(1, today);
    expect(snap).toEqual(["card_1", "card_2"]);

    const snapBox2 = DailyReviewTracker.getSnapshotDueCards(2, today);
    expect(snapBox2).toEqual([]);
  });
});

describe("calculateBoxCompletion pure logic", () => {
  it("returns isCompletedToday=false when box had 0 target cards today", () => {
    const res = DailyReviewTracker.calculateBoxCompletion({
      currentlyDueCardIds: [],
      reviewedFromBoxTodayCardIds: [],
      seenTodayCardIds: new Set(["card_1", "card_2"]),
    });
    expect(res.isCompletedToday).toBe(false);
    expect(res.todayTargetCount).toBe(0);
  });

  it("returns isCompletedToday=false when only partial target cards are seen (e.g. 4 of 5 seen)", () => {
    const targetCards = ["c1", "c2", "c3", "c4", "c5"];
    const seen = new Set(["c1", "c2", "c3", "c4"]); // c5 missing

    const res = DailyReviewTracker.calculateBoxCompletion({
      currentlyDueCardIds: targetCards,
      seenTodayCardIds: seen,
    });
    expect(res.isCompletedToday).toBe(false);
    expect(res.seenTodayCount).toBe(4);
    expect(res.todayTargetCount).toBe(5);
  });

  it("returns isCompletedToday=true when all target cards are seen (5 of 5 seen)", () => {
    const targetCards = ["c1", "c2", "c3", "c4", "c5"];
    const seen = new Set(["c1", "c2", "c3", "c4", "c5"]);

    const res = DailyReviewTracker.calculateBoxCompletion({
      currentlyDueCardIds: targetCards,
      seenTodayCardIds: seen,
    });
    expect(res.isCompletedToday).toBe(true);
    expect(res.seenTodayCount).toBe(5);
    expect(res.todayTargetCount).toBe(5);
  });

  it("maintains completion when a card was reviewed and moved to another box", () => {
    // Card c1 was in Box 1, reviewed today and moved to Box 2
    // Box 1 now has currentlyDueCardIds: [] but reviewedFromBoxTodayCardIds: ["c1"]
    const seen = new Set(["c1"]);

    const res = DailyReviewTracker.calculateBoxCompletion({
      currentlyDueCardIds: [],
      reviewedFromBoxTodayCardIds: ["c1"],
      seenTodayCardIds: seen,
    });
    expect(res.isCompletedToday).toBe(true);
    expect(res.todayTargetCount).toBe(1);
    expect(res.seenTodayCount).toBe(1);
  });

  it("evaluates all 5 boxes completely independently (e.g. Box 1, 3, 4 green; Box 2, 5 normal)", () => {
    // Box 1: 10 due, 10 seen -> GREEN
    const box1Target = Array.from({ length: 10 }, (_, i) => `b1_c${i + 1}`);
    // Box 2: 7 due, 6 seen -> NORMAL
    const box2Target = Array.from({ length: 7 }, (_, i) => `b2_c${i + 1}`);
    // Box 3: 4 due, 4 seen -> GREEN
    const box3Target = Array.from({ length: 4 }, (_, i) => `b3_c${i + 1}`);
    // Box 4: 12 due, 12 seen -> GREEN
    const box4Target = Array.from({ length: 12 }, (_, i) => `b4_c${i + 1}`);
    // Box 5: 3 due, 0 seen -> NORMAL
    const box5Target = Array.from({ length: 3 }, (_, i) => `b5_c${i + 1}`);

    // Combined seen set
    const seenSet = new Set<string>([
      ...box1Target, // 10/10 seen
      ...box2Target.slice(0, 6), // 6/7 seen (b2_c7 missing)
      ...box3Target, // 4/4 seen
      ...box4Target, // 12/12 seen
      // 0 seen from box 5
    ]);

    const res1 = DailyReviewTracker.calculateBoxCompletion({
      currentlyDueCardIds: box1Target,
      seenTodayCardIds: seenSet,
    });
    const res2 = DailyReviewTracker.calculateBoxCompletion({
      currentlyDueCardIds: box2Target,
      seenTodayCardIds: seenSet,
    });
    const res3 = DailyReviewTracker.calculateBoxCompletion({
      currentlyDueCardIds: box3Target,
      seenTodayCardIds: seenSet,
    });
    const res4 = DailyReviewTracker.calculateBoxCompletion({
      currentlyDueCardIds: box4Target,
      seenTodayCardIds: seenSet,
    });
    const res5 = DailyReviewTracker.calculateBoxCompletion({
      currentlyDueCardIds: box5Target,
      seenTodayCardIds: seenSet,
    });

    expect(res1.isCompletedToday).toBe(true); // Box 1 = GREEN
    expect(res2.isCompletedToday).toBe(false); // Box 2 = NORMAL
    expect(res3.isCompletedToday).toBe(true); // Box 3 = GREEN
    expect(res4.isCompletedToday).toBe(true); // Box 4 = GREEN
    expect(res5.isCompletedToday).toBe(false); // Box 5 = NORMAL
  });
});
