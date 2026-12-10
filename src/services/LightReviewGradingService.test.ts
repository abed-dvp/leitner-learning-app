import { describe, expect, it, vi } from "vitest";
import {
  type LeitnerIntervals,
  type LeitnerState,
  type QuickReviewSession,
  type ReviewEvent,
} from "../types";
import {
  applyLightReviewGrade,
  calculateLightReviewTransition,
  canGradeLightReviewCard,
  getLightReviewCardChoice,
  isLightReviewCardGraded,
  isLightReviewSession,
  recordLightReviewCardGradeInSession,
  type LightReviewGradingDeps,
} from "./LightReviewGradingService";
import { restartSessionForNextLoopCycle } from "../utils/quickReviewPeriodicPause";

const DEFAULT_LEITNER_INTERVALS: LeitnerIntervals = {
  1: 1,
  2: 3,
  3: 7,
  4: 14,
  5: 30,
};

function makeSession(
  overrides: Partial<QuickReviewSession> = {}
): QuickReviewSession {
  return {
    cardIds: ["c1", "c2", "c3"],
    currentIndex: 0,
    playbackMode: "auto",
    durationSeconds: 8,
    isPlaying: true,
    frontMode: "word",
    ...overrides,
  };
}

function createInMemoryDeps(initialStates: LeitnerState[] = []) {
  const states = new Map<string, LeitnerState>(
    initialStates.map((s) => [s.cardId, s])
  );
  const events: ReviewEvent[] = [];
  const seen: Array<{ cardId: string; today: string }> = [];
  const notifyDataSync = vi.fn();

  const deps: LightReviewGradingDeps = {
    getLeitnerState: async (cardId) => states.get(cardId),
    saveLeitnerState: async (state) => {
      states.set(state.cardId, state);
    },
    addReviewEvent: async (event) => {
      events.push(event);
    },
    getLeitnerIntervals: async () => DEFAULT_LEITNER_INTERVALS,
    markCardSeenToday: (cardId, today) => {
      seen.push({ cardId, today });
    },
    notifyDataSync,
  };

  return { deps, states, events, seen, notifyDataSync };
}

describe("LightReviewGradingService", () => {
  it("keeps standard Quick Review sessions read-only and blocks grading", () => {
    const standardSession = makeSession();
    expect(isLightReviewSession(standardSession)).toBe(false);
    expect(
      canGradeLightReviewCard({
        session: standardSession,
        cardId: "c1",
        isManual: true,
      })
    ).toBe(false);
    expect(
      canGradeLightReviewCard({
        session: standardSession,
        cardId: "c1",
        isManual: false,
      })
    ).toBe(false);
  });

  it("promotes Boxes 1-4 to next box and keeps Box 5 with Box 5 interval on natural completion", async () => {
    const today = "2026-05-10";
    const { deps, states, events, seen, notifyDataSync } = createInMemoryDeps([
      {
        cardId: "c1",
        box: 2,
        nextReviewDate: "2026-05-10",
        lastReviewedDate: "2026-05-07",
        createdAt: "2026-05-01T00:00:00.000Z",
        updatedAt: "2026-05-07T00:00:00.000Z",
      },
      {
        cardId: "c2",
        box: 5,
        nextReviewDate: "2026-05-10",
        lastReviewedDate: "2026-04-10",
        createdAt: "2026-04-01T00:00:00.000Z",
        updatedAt: "2026-04-10T00:00:00.000Z",
      },
    ]);

    const res1 = await applyLightReviewGrade({
      cardId: "c1",
      action: "promote",
      today,
      deps,
    });
    expect(res1.updatedState.box).toBe(3);
    expect(res1.updatedState.nextReviewDate).toBe("2026-05-17"); // +7 days
    expect(events[0].action).toBe("next");
    expect(events[0].previousBox).toBe(2);
    expect(events[0].resultingBox).toBe(3);

    const res2 = await applyLightReviewGrade({
      cardId: "c2",
      action: "promote",
      today,
      deps,
    });
    expect(res2.updatedState.box).toBe(5);
    expect(res2.updatedState.nextReviewDate).toBe("2026-06-09"); // +30 days
    expect(events[1].action).toBe("keep");
    expect(events[1].previousBox).toBe(5);
    expect(events[1].resultingBox).toBe(5);

    expect(states.get("c1")?.box).toBe(3);
    expect(states.get("c2")?.box).toBe(5);
    expect(seen).toEqual([
      { cardId: "c1", today },
      { cardId: "c2", today },
    ]);
    expect(notifyDataSync).toHaveBeenCalledTimes(2);
  });

  it("handles 'جعبه ۱' (reset to Box 1) and 'مرور مجدد امروز' (same box scheduled today)", async () => {
    const today = "2026-05-10";
    const { deps, events } = createInMemoryDeps([
      {
        cardId: "c1",
        box: 4,
        nextReviewDate: "2026-05-20",
        lastReviewedDate: "2026-05-06",
        createdAt: "2026-04-01T00:00:00.000Z",
        updatedAt: "2026-05-06T00:00:00.000Z",
      },
      {
        cardId: "c2",
        box: 3,
        nextReviewDate: "2026-05-25",
        lastReviewedDate: "2026-05-03",
        createdAt: "2026-04-01T00:00:00.000Z",
        updatedAt: "2026-05-03T00:00:00.000Z",
      },
    ]);

    const box1Res = await applyLightReviewGrade({
      cardId: "c1",
      action: "box1",
      today,
      deps,
    });
    expect(box1Res.updatedState.box).toBe(1);
    expect(box1Res.updatedState.nextReviewDate).toBe("2026-05-11"); // Box 1 interval = 1 day
    expect(events[0].action).toBe("reset");
    expect(events[0].previousBox).toBe(4);
    expect(events[0].resultingBox).toBe(1);

    const againTodayRes = await applyLightReviewGrade({
      cardId: "c2",
      action: "review_again_today",
      today,
      deps,
    });
    expect(againTodayRes.updatedState.box).toBe(3);
    expect(againTodayRes.updatedState.nextReviewDate).toBe(today);
    expect(againTodayRes.updatedState.lastReviewedDate).toBe(today);
    expect(events[1].action).toBe("again");
    expect(events[1].previousBox).toBe(3);
    expect(events[1].resultingBox).toBe(3);
  });

  it("initializes missing LeitnerState safely when grading a card without existing state", async () => {
    const today = "2026-05-10";
    const { deps, states } = createInMemoryDeps([]);

    const res = await applyLightReviewGrade({
      cardId: "missing-card",
      action: "promote",
      today,
      deps,
    });

    expect(res.updatedState.box).toBe(2);
    expect(states.get("missing-card")?.box).toBe(2);
  });

  it("prevents duplicate grading across rapid taps, auto-promotion after manual choice, checkpoint replay, and continuous loop cycles", () => {
    let session = makeSession({
      isLightReview: true,
      continuousLoop: true,
      loopCycle: 1,
    });
    const inFlight = new Set<string>(["c3"]);

    // In-flight guard prevents duplicate concurrent grading
    expect(
      canGradeLightReviewCard({
        session,
        cardId: "c3",
        isManual: true,
        inFlightCardIds: inFlight,
      })
    ).toBe(false);

    // Checkpoint replay blocks automatic promotion
    expect(
      canGradeLightReviewCard({
        session,
        cardId: "c1",
        isRepeatPass: true,
        isManual: false,
      })
    ).toBe(false);

    // Explicit manual choice records card as graded and blocks automatic promotion & second tap
    expect(
      canGradeLightReviewCard({
        session,
        cardId: "c1",
        isManual: true,
      })
    ).toBe(true);
    session = recordLightReviewCardGradeInSession(session, "c1", "box1");
    expect(getLightReviewCardChoice(session, "c1")).toBe("box1");
    expect(isLightReviewCardGraded(session, "c1")).toBe(true);
    expect(
      canGradeLightReviewCard({
        session,
        cardId: "c1",
        isManual: false,
      })
    ).toBe(false);
    expect(
      canGradeLightReviewCard({
        session,
        cardId: "c1",
        isManual: true,
      })
    ).toBe(false);

    // Continuous loop preserves gradedCardIds & cardGradeChoices into Cycle 2+
    const cycle2 = restartSessionForNextLoopCycle(session);
    expect(cycle2.loopCycle).toBe(2);
    expect(cycle2.isLightReview).toBe(true);
    expect(cycle2.gradedCardIds).toEqual(["c1"]);
    expect(cycle2.cardGradeChoices).toEqual({ c1: "box1" });
    expect(
      canGradeLightReviewCard({
        session: cycle2,
        cardId: "c1",
        isManual: false,
      })
    ).toBe(false);
    // Card c2 that wasn't graded yet in Cycle 1 can still be graded in Cycle 2
    expect(
      canGradeLightReviewCard({
        session: cycle2,
        cardId: "c2",
        isManual: false,
      })
    ).toBe(true);
  });

  it("keeps pure transition helper consistent with LeitnerEngine for early reviews", () => {
    const today = "2026-05-10";
    const futureState: LeitnerState = {
      cardId: "c1",
      box: 2,
      nextReviewDate: "2026-05-18",
      lastReviewedDate: "2026-05-09",
      createdAt: "2026-05-01T00:00:00.000Z",
      updatedAt: "2026-05-09T00:00:00.000Z",
    };

    const res = calculateLightReviewTransition(
      futureState,
      "review_again_today",
      DEFAULT_LEITNER_INTERVALS,
      today
    );
    expect(res.updatedState.box).toBe(2);
    expect(res.updatedState.nextReviewDate).toBe(today);
    expect(res.reviewEvent.wasEarlyReview).toBe(true);
  });
});
