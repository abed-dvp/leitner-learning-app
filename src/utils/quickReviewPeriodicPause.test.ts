import { describe, it, expect } from "vitest";
import {
  advanceQuickReviewSession,
  continueFromPeriodicPause,
  createInitialPeriodicPauseState,
  getActiveReplayCardIndices,
  getCheckpointGroupCardIds,
  getEffectiveCardIndex,
  getPeriodicPauseGroupSize,
  normalizeSessionPeriodicPause,
  startRepeatLastGroup,
  startRepeatSelectedCards,
  stepBackwardQuickReviewSession,
  validatePeriodicPauseInterval,
} from "./quickReviewPeriodicPause";
import {
  buildPeriodicPauseChimeWavBuffer,
  getPeriodicPauseCheckpointKey,
} from "./periodicPauseChime";
import type { QuickReviewSession } from "../types";

function makeSession(
  totalCards: number,
  options?: {
    enabled?: boolean;
    interval?: number;
    playbackMode?: "manual" | "auto";
  }
): QuickReviewSession {
  const cardIds = Array.from({ length: totalCards }, (_, i) => `card-${i + 1}`);
  const playbackMode = options?.playbackMode ?? "auto";
  return {
    cardIds,
    currentIndex: 0,
    playbackMode,
    durationSeconds: 3,
    isPlaying: playbackMode === "auto",
    frontMode: "cloze",
    periodicPause: createInitialPeriodicPauseState(
      options?.enabled ?? true,
      options?.interval ?? 5
    ),
  };
}

describe("Quick Review Periodic Pause & Repeat Last Cards", () => {
  it("pauses after 5, 10, 15, and 20 unique cards in a 25-card session and finishes normally after card 25", () => {
    let session = makeSession(25, { enabled: true, interval: 5 });
    const checkpointCounts: number[] = [];
    const reviewedNormalCards: number[] = [0]; // card index 0 starts visible

    for (let step = 0; step < 100; step++) {
      const outcome = advanceQuickReviewSession(session);
      if (outcome.kind === "completed") {
        break;
      }
      if (outcome.kind === "checkpoint_paused") {
        session = outcome.session;
        expect(session.isPlaying).toBe(false);
        expect(session.periodicPause?.phase).toBe("paused_checkpoint");
        expect(getPeriodicPauseGroupSize(session.periodicPause)).toBe(5);
        checkpointCounts.push(session.periodicPause!.completedUniqueCount);

        // Repeated advance attempts while paused must NOT advance automatically
        const blocked = advanceQuickReviewSession(session);
        expect(blocked.kind).toBe("checkpoint_paused");

        // User clicks Continue -> must advance directly to next unreviewed card
        const resumed = continueFromPeriodicPause(session);
        expect(resumed.kind).toBe("resumed");
        if (resumed.kind === "resumed") {
          session = resumed.session;
          expect(session.currentIndex).toBe(
            checkpointCounts[checkpointCounts.length - 1]
          );
          expect(session.isPlaying).toBe(true);
          reviewedNormalCards.push(resumed.nextCardIndex);
        }
        continue;
      }

      session = outcome.session;
      reviewedNormalCards.push(outcome.nextCardIndex);
    }

    expect(checkpointCounts).toEqual([5, 10, 15, 20]);
    expect(reviewedNormalCards).toEqual(
      Array.from({ length: 25 }, (_, idx) => idx)
    );
  });

  it("replays only the most recently completed group in original order, allows repeating multiple times, and never alters main progress", () => {
    let session = makeSession(25, { enabled: true, interval: 5 });

    // Advance through cards 1..5 -> checkpoint after card 5
    for (let i = 0; i < 4; i++) {
      const res = advanceQuickReviewSession(session);
      expect(res.kind).toBe("advance_card");
      if (res.kind === "advance_card") session = res.session;
    }
    const cp1 = advanceQuickReviewSession(session);
    expect(cp1.kind).toBe("checkpoint_paused");
    if (cp1.kind !== "checkpoint_paused") return;
    session = cp1.session;

    expect(session.periodicPause?.groupStartIndex).toBe(0);
    expect(session.periodicPause?.groupEndIndex).toBe(4);
    expect(session.periodicPause?.nextResumeIndex).toBe(5);
    expect(session.periodicPause?.completedUniqueCount).toBe(5);

    // Repeat group Pass #1
    for (let pass = 1; pass <= 2; pass++) {
      const repStart = startRepeatLastGroup(session);
      expect(repStart).not.toBeNull();
      if (!repStart) return;
      session = repStart.session;

      expect(session.periodicPause?.phase).toBe("repeating_group");
      expect(session.periodicPause?.repeatPassCount).toBe(pass);
      expect(session.currentIndex).toBe(4); // main progress unchanged
      expect(session.periodicPause?.completedUniqueCount).toBe(5);

      const replayedIndices: number[] = [getEffectiveCardIndex(session)];
      for (let i = 0; i < 4; i++) {
        const next = advanceQuickReviewSession(session);
        expect(next.kind).toBe("advance_card");
        if (next.kind === "advance_card") {
          expect(next.isRepeat).toBe(true);
          session = next.session;
          // Main progress never shifts during repeat
          expect(session.currentIndex).toBe(4);
          expect(session.periodicPause?.completedUniqueCount).toBe(5);
          replayedIndices.push(next.nextCardIndex);
        }
      }

      expect(replayedIndices).toEqual([0, 1, 2, 3, 4]);

      // Finishing the 5th card of the repeat must return to the EXACT same checkpoint
      const endRepeat = advanceQuickReviewSession(session);
      expect(endRepeat.kind).toBe("checkpoint_paused");
      if (endRepeat.kind === "checkpoint_paused") {
        session = endRepeat.session;
        expect(session.isPlaying).toBe(false);
        expect(session.periodicPause?.phase).toBe("paused_checkpoint");
        expect(session.periodicPause?.groupStartIndex).toBe(0);
        expect(session.periodicPause?.groupEndIndex).toBe(4);
        expect(session.periodicPause?.nextResumeIndex).toBe(5);
        expect(session.periodicPause?.completedUniqueCount).toBe(5);
      }
    }

    // Now click Continue -> must resume at card 6 (index 5), never card 1!
    const continued = continueFromPeriodicPause(session);
    expect(continued.kind).toBe("resumed");
    if (continued.kind === "resumed") {
      expect(continued.nextCardIndex).toBe(5);
      expect(continued.session.currentIndex).toBe(5);
      expect(continued.session.periodicPause?.phase).toBe("normal");
      session = continued.session;
    }

    // Advance cards 6..10 -> checkpoint after card 10; Repeat must replay ONLY cards 6..10 (indices 5..9)
    for (let i = 0; i < 4; i++) {
      const res = advanceQuickReviewSession(session);
      if (res.kind === "advance_card") session = res.session;
    }
    const cp2 = advanceQuickReviewSession(session);
    expect(cp2.kind).toBe("checkpoint_paused");
    if (cp2.kind !== "checkpoint_paused") return;
    session = cp2.session;

    expect(session.periodicPause?.completedUniqueCount).toBe(10);
    expect(session.periodicPause?.groupStartIndex).toBe(5);
    expect(session.periodicPause?.groupEndIndex).toBe(9);
    expect(session.periodicPause?.nextResumeIndex).toBe(10);

    const rep2 = startRepeatLastGroup(session)!;
    session = rep2.session;
    const secondGroupReplayed: number[] = [getEffectiveCardIndex(session)];
    for (let i = 0; i < 4; i++) {
      const res = advanceQuickReviewSession(session);
      if (res.kind === "advance_card") {
        session = res.session;
        secondGroupReplayed.push(res.nextCardIndex);
      }
    }
    expect(secondGroupReplayed).toEqual([5, 6, 7, 8, 9]);
  });

  it("does not pause after the final card when totalCards equals or is smaller than the interval, or when periodic pause is disabled", () => {
    // 5 cards, interval 5 -> finishes directly without checkpoint
    let exact = makeSession(5, { enabled: true, interval: 5 });
    for (let i = 0; i < 4; i++) {
      const r = advanceQuickReviewSession(exact);
      expect(r.kind).toBe("advance_card");
      if (r.kind === "advance_card") exact = r.session;
    }
    expect(advanceQuickReviewSession(exact).kind).toBe("completed");

    // Disabled -> finishes 25 cards with 0 checkpoints
    let disabled = makeSession(25, { enabled: false, interval: 5 });
    for (let i = 0; i < 24; i++) {
      const r = advanceQuickReviewSession(disabled);
      expect(r.kind).toBe("advance_card");
      if (r.kind === "advance_card") disabled = r.session;
    }
    expect(advanceQuickReviewSession(disabled).kind).toBe("completed");
  });

  it("handles stepping backward inside repeat mode without escaping the repeated group and avoids re-triggering an already passed checkpoint", () => {
    let session = makeSession(15, { enabled: true, interval: 5, playbackMode: "manual" });

    // Reach checkpoint 5
    for (let i = 0; i < 5; i++) {
      const r = advanceQuickReviewSession(session);
      if (r.kind === "advance_card" || r.kind === "checkpoint_paused") {
        session = r.session;
      }
    }
    expect(session.periodicPause?.phase).toBe("paused_checkpoint");

    // Step back is ignored at checkpoint
    expect(stepBackwardQuickReviewSession(session).kind).toBe("noop");

    // Start repeat -> at offset 0, stepping back is noop
    session = startRepeatLastGroup(session)!.session;
    expect(stepBackwardQuickReviewSession(session).kind).toBe("noop");

    // Advance to offset 1 (card 2), then step back to offset 0 (card 1)
    const stepFwd = advanceQuickReviewSession(session);
    if (stepFwd.kind === "advance_card") session = stepFwd.session;
    expect(getEffectiveCardIndex(session)).toBe(1);

    const stepBack = stepBackwardQuickReviewSession(session);
    expect(stepBack.kind).toBe("moved");
    if (stepBack.kind === "moved") {
      expect(stepBack.isRepeat).toBe(true);
      expect(stepBack.prevCardIndex).toBe(0);
    }

    // Continue from checkpoint 5 to card 6 (index 5)
    session = continueFromPeriodicPause({
      ...session,
      periodicPause: { ...session.periodicPause!, phase: "paused_checkpoint" },
    }).kind === "resumed"
      ? (
          continueFromPeriodicPause({
            ...session,
            periodicPause: {
              ...session.periodicPause!,
              phase: "paused_checkpoint",
            },
          }) as { kind: "resumed"; session: QuickReviewSession; nextCardIndex: number }
        ).session
      : session;

    // In manual mode, Continue keeps isPlaying = false
    expect(session.isPlaying).toBe(false);
    expect(session.currentIndex).toBe(5);

    // Go back from card 6 (idx 5) to card 5 (idx 4), then forward again -> should NOT re-pause at card 5
    const backTo5 = stepBackwardQuickReviewSession(session);
    expect(backTo5.kind).toBe("moved");
    if (backTo5.kind === "moved") {
      session = backTo5.session;
      expect(session.currentIndex).toBe(4);
    }
    const forwardAgain = advanceQuickReviewSession(session);
    expect(forwardAgain.kind).toBe("advance_card");
    if (forwardAgain.kind === "advance_card") {
      expect(forwardAgain.nextCardIndex).toBe(5);
    }
  });

  it("validates custom numeric interval input strictly without mutating raw values and supports Persian/Arabic numerals", () => {
    expect(validatePeriodicPauseInterval("")).toEqual({
      isValid: false,
      value: null,
      errorCode: "empty",
    });
    expect(validatePeriodicPauseInterval("   ")).toEqual({
      isValid: false,
      value: null,
      errorCode: "empty",
    });
    expect(validatePeriodicPauseInterval("0")).toEqual({
      isValid: false,
      value: null,
      errorCode: "not_positive_integer",
    });
    expect(validatePeriodicPauseInterval("-3")).toEqual({
      isValid: false,
      value: null,
      errorCode: "not_positive_integer",
    });
    expect(validatePeriodicPauseInterval("2.5")).toEqual({
      isValid: false,
      value: null,
      errorCode: "not_positive_integer",
    });
    expect(validatePeriodicPauseInterval("abc")).toEqual({
      isValid: false,
      value: null,
      errorCode: "not_positive_integer",
    });
    expect(validatePeriodicPauseInterval("7")).toEqual({
      isValid: true,
      value: 7,
      errorCode: null,
    });
    expect(validatePeriodicPauseInterval("۱۲")).toEqual({
      isValid: true,
      value: 12,
      errorCode: null,
    });
  });

  it("normalizes persisted periodic pause checkpoint state safely on reload", () => {
    const normalized = normalizeSessionPeriodicPause(
      {
        enabled: true,
        interval: 5,
        phase: "paused_checkpoint",
        groupStartIndex: 5,
        groupEndIndex: 9,
        nextResumeIndex: 10,
        completedUniqueCount: 10,
        repeatOffset: 0,
        repeatPassCount: 1,
      },
      25
    );
    expect(normalized).toEqual({
      enabled: true,
      interval: 5,
      soundEnabled: true,
      autoContinue: true,
      phase: "paused_checkpoint",
      groupStartIndex: 5,
      groupEndIndex: 9,
      nextResumeIndex: 10,
      completedUniqueCount: 10,
      repeatOffset: 0,
      repeatPassCount: 1,
    });

    const disabledSound = normalizeSessionPeriodicPause(
      {
        ...normalized!,
        soundEnabled: false,
      },
      25
    );
    expect(disabledSound?.soundEnabled).toBe(false);
  });

  it("synthesizes a gentle ~0.72s PCM WAV chime and generates distinct checkpoint keys for 5, 10, 15 in a 20-card session without pausing after card 20", () => {
    const wav = buildPeriodicPauseChimeWavBuffer();
    const view = new DataView(wav);
    const header =
      String.fromCharCode(
        view.getUint8(0),
        view.getUint8(1),
        view.getUint8(2),
        view.getUint8(3)
      ) +
      String.fromCharCode(
        view.getUint8(8),
        view.getUint8(9),
        view.getUint8(10),
        view.getUint8(11)
      );
    expect(header).toBe("RIFFWAVE");
    const sampleRate = view.getUint32(24, true);
    const dataBytes = view.getUint32(40, true);
    const durationSec = dataBytes / 2 / sampleRate;
    expect(durationSec).toBeGreaterThanOrEqual(0.5);
    expect(durationSec).toBeLessThanOrEqual(1.0);

    // 20 cards, interval 5 -> checkpoints at 5, 10, 15; NO checkpoint after card 20
    let session = makeSession(20, { enabled: true, interval: 5 });
    const keys: string[] = [];
    for (let step = 0; step < 50; step++) {
      const outcome = advanceQuickReviewSession(session);
      if (outcome.kind === "completed") break;
      if (outcome.kind === "checkpoint_paused") {
        session = outcome.session;
        keys.push(getPeriodicPauseCheckpointKey(session.periodicPause!));
        const cont = continueFromPeriodicPause(session);
        if (cont.kind === "resumed") session = cont.session;
      } else {
        session = outcome.session;
      }
    }
    expect(keys).toEqual(["cp_5_rep_0", "cp_10_rep_0", "cp_15_rep_0"]);
  });

  it("handles 50 cards with interval 10, selective replay of 3 cards in original order, full group replay, and continue to card 11 clearing selection", () => {
    let session = makeSession(50, { enabled: true, interval: 10 });
    const checkpointsReached: number[] = [];

    // Advance cards 1..10 -> checkpoint after card 10
    for (let i = 0; i < 10; i++) {
      const outcome = advanceQuickReviewSession(session);
      if (outcome.kind === "checkpoint_paused") {
        session = outcome.session;
        checkpointsReached.push(session.periodicPause!.completedUniqueCount);
      } else if (outcome.kind === "advance_card") {
        session = outcome.session;
      }
    }

    expect(checkpointsReached).toEqual([10]);
    expect(session.periodicPause?.phase).toBe("paused_checkpoint");
    expect(session.periodicPause?.groupStartIndex).toBe(0);
    expect(session.periodicPause?.groupEndIndex).toBe(9);
    expect(session.periodicPause?.nextResumeIndex).toBe(10);
    expect(getCheckpointGroupCardIds(session)).toEqual(
      Array.from({ length: 10 }, (_, i) => `card-${i + 1}`)
    );

    // Selecting 0 cards returns null
    expect(startRepeatSelectedCards(session, [])).toBeNull();

    // Select 3 cards out of order -> must replay strictly in original order (card-2, card-6, card-9)
    const selectedStart = startRepeatSelectedCards(session, [
      "card-9",
      "card-2",
      "card-6",
      "card-99", // outside current group -> ignored
    ]);
    expect(selectedStart).not.toBeNull();
    expect(selectedStart!.startCardIndex).toBe(1); // card-2
    session = selectedStart!.session;
    expect(session.periodicPause?.repeatMode).toBe("selected");
    expect(session.periodicPause?.repeatCardIndices).toEqual([1, 5, 8]);
    expect(getActiveReplayCardIndices(session.periodicPause, 50)).toEqual([1, 5, 8]);

    const replayedSelectedIds: string[] = [
      session.cardIds[getEffectiveCardIndex(session)],
    ];

    // Step forward to card-6
    const step1 = advanceQuickReviewSession(session);
    expect(step1.kind).toBe("advance_card");
    if (step1.kind !== "advance_card") throw new Error("Expected advance_card");
    expect(step1.isRepeat).toBe(true);
    session = step1.session;
    replayedSelectedIds.push(session.cardIds[getEffectiveCardIndex(session)]);

    // Step backward returns to card-2, then forward again to card-6 and card-9
    const back = stepBackwardQuickReviewSession(session);
    expect(back.kind).toBe("moved");
    if (back.kind !== "moved") throw new Error("Expected moved");
    expect(back.prevCardIndex).toBe(1);
    session = back.session;

    const fwdAgain = advanceQuickReviewSession(session);
    if (fwdAgain.kind !== "advance_card") throw new Error("Expected advance_card");
    session = fwdAgain.session;

    const step2 = advanceQuickReviewSession(session);
    expect(step2.kind).toBe("advance_card");
    if (step2.kind !== "advance_card") throw new Error("Expected advance_card");
    session = step2.session;
    replayedSelectedIds.push(session.cardIds[getEffectiveCardIndex(session)]);

    expect(replayedSelectedIds).toEqual(["card-2", "card-6", "card-9"]);

    // Finishing the 3rd selected card returns to the exact same checkpoint without altering main progress
    const finishSelected = advanceQuickReviewSession(session);
    expect(finishSelected.kind).toBe("checkpoint_paused");
    if (finishSelected.kind !== "checkpoint_paused") {
      throw new Error("Expected checkpoint_paused");
    }
    session = finishSelected.session;
    expect(session.currentIndex).toBe(9);
    expect(session.periodicPause?.completedUniqueCount).toBe(10);
    expect(session.periodicPause?.nextResumeIndex).toBe(10);
    expect(session.periodicPause?.repeatPassCount).toBe(1);

    // Repeat entire group (all 10 cards in original order) from the same checkpoint
    const fullGroupStart = startRepeatLastGroup(session);
    expect(fullGroupStart).not.toBeNull();
    session = fullGroupStart!.session;
    expect(session.periodicPause?.repeatMode).toBe("group");
    const replayedGroupIds: string[] = [
      session.cardIds[getEffectiveCardIndex(session)],
    ];
    for (let i = 0; i < 10; i++) {
      const outcome = advanceQuickReviewSession(session);
      if (outcome.kind === "advance_card") {
        expect(outcome.isRepeat).toBe(true);
        session = outcome.session;
        replayedGroupIds.push(session.cardIds[getEffectiveCardIndex(session)]);
      } else if (outcome.kind === "checkpoint_paused") {
        session = outcome.session;
        break;
      }
    }
    expect(replayedGroupIds).toEqual(
      Array.from({ length: 10 }, (_, i) => `card-${i + 1}`)
    );
    expect(session.periodicPause?.completedUniqueCount).toBe(10);
    expect(session.periodicPause?.nextResumeIndex).toBe(10);
    expect(session.periodicPause?.repeatPassCount).toBe(2);

    // Continue -> moves to card 11 (index 10) and clears temporary selection
    const resumed = continueFromPeriodicPause(session);
    expect(resumed.kind).toBe("resumed");
    if (resumed.kind !== "resumed") throw new Error("Expected resumed");
    expect(resumed.nextCardIndex).toBe(10);
    session = resumed.session;
    expect(session.periodicPause?.selectedCardIds).toBeUndefined();
    expect(session.periodicPause?.repeatCardIndices).toBeUndefined();
    expect(session.periodicPause?.repeatMode).toBeUndefined();

    // Finish remaining cards 11..50 -> checkpoints at 20, 30, 40, then completes after 50
    let completed = false;
    for (let safety = 0; safety < 100; safety++) {
      const outcome = advanceQuickReviewSession(session);
      if (outcome.kind === "completed") {
        completed = true;
        break;
      }
      if (outcome.kind === "checkpoint_paused") {
        session = outcome.session;
        checkpointsReached.push(session.periodicPause!.completedUniqueCount);
        const cont = continueFromPeriodicPause(session);
        if (cont.kind === "resumed") session = cont.session;
      } else {
        session = outcome.session;
      }
    }

    expect(completed).toBe(true);
    expect(checkpointsReached).toEqual([10, 20, 30, 40]);
  });

  it("loops continuously from card 1 with same order when continuousLoop is enabled and completes normally when disabled", () => {
    // Loop disabled (20 cards) -> completes after card 20
    let nonLoopSession: QuickReviewSession = {
      ...makeSession(20, { enabled: false, interval: 10 }),
      continuousLoop: false,
      loopCycle: 1,
    };
    let nonLoopCompleted = false;
    for (let i = 0; i < 25; i++) {
      const outcome = advanceQuickReviewSession(nonLoopSession);
      if (outcome.kind === "completed") {
        nonLoopCompleted = true;
        break;
      }
      if (outcome.kind === "advance_card") {
        nonLoopSession = outcome.session;
      }
    }
    expect(nonLoopCompleted).toBe(true);
    expect(nonLoopSession.currentIndex).toBe(19);

    // Loop enabled (20 cards) -> restarts at card 1 after card 20 without completing
    const originalCardIds = Array.from({ length: 20 }, (_, i) => `card-${i + 1}`);
    let loopSession: QuickReviewSession = {
      ...makeSession(20, { enabled: false, interval: 10 }),
      continuousLoop: true,
      loopCycle: 1,
    };

    const visitedCycle1: string[] = [loopSession.cardIds[0]];
    let loopedCount = 0;
    for (let i = 0; i < 20; i++) {
      const outcome = advanceQuickReviewSession(loopSession);
      expect(outcome.kind).toBe("advance_card");
      if (outcome.kind !== "advance_card") throw new Error("Expected advance_card");
      loopSession = outcome.session;
      if (outcome.looped) {
        loopedCount += 1;
      } else {
        visitedCycle1.push(loopSession.cardIds[loopSession.currentIndex]);
      }
    }

    expect(loopedCount).toBe(1);
    expect(visitedCycle1).toEqual(originalCardIds);
    expect(loopSession.currentIndex).toBe(0);
    expect(loopSession.loopCycle).toBe(2);
    expect(loopSession.cardIds).toEqual(originalCardIds);
  });

  it("triggers periodic pause checkpoints in every cycle when both Continuous Loop and Periodic Pause are enabled, without pausing after the final card", () => {
    let session: QuickReviewSession = {
      ...makeSession(50, { enabled: true, interval: 10 }),
      continuousLoop: true,
      loopCycle: 1,
    };

    const checkpointsByCycle: Array<{ cycle: number; done: number; key: string }> = [];
    let loopRestarts = 0;

    // Run through 2 full cycles (100 card advancements)
    for (let step = 0; step < 120; step++) {
      const outcome = advanceQuickReviewSession(session);
      expect(outcome.kind).not.toBe("completed");
      if (outcome.kind === "checkpoint_paused") {
        session = outcome.session;
        const cycle = session.loopCycle || 1;
        checkpointsByCycle.push({
          cycle,
          done: session.periodicPause!.completedUniqueCount,
          key: getPeriodicPauseCheckpointKey(session.periodicPause!, cycle),
        });
        const cont = continueFromPeriodicPause(session);
        if (cont.kind !== "resumed") throw new Error("Expected resumed");
        session = cont.session;
      } else if (outcome.kind === "advance_card") {
        session = outcome.session;
        if (outcome.looped) {
          loopRestarts += 1;
          if (loopRestarts === 2) break;
        }
      }
    }

    expect(loopRestarts).toBe(2);
    expect(session.loopCycle).toBe(3);
    expect(session.currentIndex).toBe(0);
    expect(checkpointsByCycle).toEqual([
      { cycle: 1, done: 10, key: "cp_10_rep_0" },
      { cycle: 1, done: 20, key: "cp_20_rep_0" },
      { cycle: 1, done: 30, key: "cp_30_rep_0" },
      { cycle: 1, done: 40, key: "cp_40_rep_0" },
      { cycle: 2, done: 10, key: "cp_10_rep_0_cycle_2" },
      { cycle: 2, done: 20, key: "cp_20_rep_0_cycle_2" },
      { cycle: 2, done: 30, key: "cp_30_rep_0_cycle_2" },
      { cycle: 2, done: 40, key: "cp_40_rep_0_cycle_2" },
    ]);
  });
});


