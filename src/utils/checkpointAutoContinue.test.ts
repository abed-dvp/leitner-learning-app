import { describe, expect, it, vi } from "vitest";
import {
  createCheckpointAutoContinueController,
  shouldEnableCheckpointAutoContinue,
  type CheckpointAutoContinueEnv,
} from "./checkpointAutoContinue";
import {
  PERIODIC_PAUSE_AUTO_CONTINUE_TIMEOUT_MS,
  advanceQuickReviewSession,
  continueFromPeriodicPause,
  createInitialPeriodicPauseState,
  normalizeSessionPeriodicPause,
} from "./quickReviewPeriodicPause";
import { normalizeQuickReviewPreferences } from "../services/SessionPreferencesService";
import { DEFAULT_SETTINGS } from "../repositories";
import { DEFAULT_QUICK_REVIEW_PREFERENCES, type QuickReviewSession } from "../types";
import { fa } from "../locales/fa";

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function flushMicrotasks(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

function createFakeSchedulerHarness() {
  let nowMs = 100_000;
  let nextId = 1;
  const timers = new Map<number, { fn: () => void; dueAt: number }>();
  const visListeners = new Set<() => void>();
  const focusListeners = new Set<() => void>();

  const env: CheckpointAutoContinueEnv = {
    now: () => nowMs,
    setTimer: (fn, ms) => {
      const id = nextId++;
      timers.set(id, { fn, dueAt: nowMs + ms });
      return id as unknown as ReturnType<typeof setTimeout>;
    },
    clearTimer: (id) => {
      timers.delete(id as unknown as number);
    },
    addVisibilityListener: (l) => visListeners.add(l),
    removeVisibilityListener: (l) => visListeners.delete(l),
    addFocusListener: (l) => focusListeners.add(l),
    removeFocusListener: (l) => focusListeners.delete(l),
  };

  const advanceTime = async (ms: number) => {
    nowMs += ms;
    const dueIds: number[] = [];
    for (const [id, t] of timers.entries()) {
      if (t.dueAt <= nowMs) {
        dueIds.push(id);
      }
    }
    for (const id of dueIds) {
      const entry = timers.get(id);
      if (entry) {
        timers.delete(id);
        entry.fn();
      }
    }
    await flushMicrotasks();
  };

  /** Advances clock without firing throttled timers (simulates background OS throttle) */
  const jumpClockWithoutFiringTimers = (ms: number) => {
    nowMs += ms;
  };

  const emitVisibilityOrFocus = async () => {
    for (const l of [...visListeners]) l();
    for (const l of [...focusListeners]) l();
    await flushMicrotasks();
  };

  return {
    env,
    getNow: () => nowMs,
    getPendingTimerCount: () => timers.size,
    getListenerCount: () => visListeners.size + focusListeners.size,
    advanceTime,
    jumpClockWithoutFiringTimers,
    emitVisibilityOrFocus,
  };
}

describe("Quick Review — Automatic Continuation After Periodic Pauses", () => {
  it("defaults periodicPauseAutoContinue to ON with fixed 60s timeout and exact Persian label", () => {
    expect(PERIODIC_PAUSE_AUTO_CONTINUE_TIMEOUT_MS).toBe(60_000);
    expect(DEFAULT_QUICK_REVIEW_PREFERENCES.periodicPauseAutoContinue).toBe(true);
    expect(fa.quickReview.periodicPauseAutoContinue).toBe("ادامه خودکار پس از توقف");

    const normalizedDefault = normalizeQuickReviewPreferences(undefined, undefined);
    expect(normalizedDefault.preferences.periodicPauseAutoContinue).toBe(true);

    const normalizedDisabled = normalizeQuickReviewPreferences(
      {
        ...DEFAULT_SETTINGS,
        quickReview: { ...DEFAULT_QUICK_REVIEW_PREFERENCES, periodicPauseAutoContinue: false },
      },
      undefined
    );
    expect(normalizedDisabled.preferences.periodicPauseAutoContinue).toBe(false);

    const ppDefault = createInitialPeriodicPauseState(true, 10, true);
    expect(ppDefault.autoContinue).toBe(true);
    const ppOff = createInitialPeriodicPauseState(true, 10, true, false);
    expect(ppOff.autoContinue).toBe(false);
    expect(normalizeSessionPeriodicPause(ppOff, 20)?.autoContinue).toBe(false);
  });

  it("enforces strict boundaries: active ONLY on automatic periodic checkpoints, never on manual pause, modals, or disabled Periodic Pause", () => {
    expect(
      shouldEnableCheckpointAutoContinue({
        isCheckpointPaused: true,
        periodicPauseEnabled: true,
        autoContinueEnabled: true,
        isCompleted: false,
        isModalOpen: false,
      })
    ).toBe(true);

    // Manual Pause (not at a periodic checkpoint)
    expect(
      shouldEnableCheckpointAutoContinue({
        isCheckpointPaused: false,
        periodicPauseEnabled: true,
        autoContinueEnabled: true,
        isCompleted: false,
        isModalOpen: false,
      })
    ).toBe(false);

    // Periodic Pause disabled
    expect(
      shouldEnableCheckpointAutoContinue({
        isCheckpointPaused: true,
        periodicPauseEnabled: false,
        autoContinueEnabled: true,
        isCompleted: false,
        isModalOpen: false,
      })
    ).toBe(false);

    // Auto-Continue disabled
    expect(
      shouldEnableCheckpointAutoContinue({
        isCheckpointPaused: true,
        periodicPauseEnabled: true,
        autoContinueEnabled: false,
        isCompleted: false,
        isModalOpen: false,
      })
    ).toBe(false);

    // Modal / editor open
    expect(
      shouldEnableCheckpointAutoContinue({
        isCheckpointPaused: true,
        periodicPauseEnabled: true,
        autoContinueEnabled: true,
        isCompleted: false,
        isModalOpen: true,
      })
    ).toBe(false);

    // Session completed
    expect(
      shouldEnableCheckpointAutoContinue({
        isCheckpointPaused: true,
        periodicPauseEnabled: true,
        autoContinueEnabled: true,
        isCompleted: true,
        isModalOpen: false,
      })
    ).toBe(false);
  });

  it("waits exactly 60s, plays resume warning once, waits until warning finishes, then calls onAutoContinue once", async () => {
    const h = createFakeSchedulerHarness();
    const warningDeferred = createDeferred<boolean>();
    const playWarning = vi.fn(() => warningDeferred.promise);
    const onAutoContinue = vi.fn();

    const controller = createCheckpointAutoContinueController({
      env: h.env,
      playWarningAndWait: playWarning,
      onAutoContinue,
    });

    controller.start();
    expect(controller.isActive()).toBe(true);
    expect(h.getPendingTimerCount()).toBe(1);

    // 59.999s -> must NOT trigger yet
    await h.advanceTime(59_999);
    expect(playWarning).not.toHaveBeenCalled();
    expect(onAutoContinue).not.toHaveBeenCalled();

    // Reach 60.000s -> plays warning sound once, waits until warning finishes!
    await h.advanceTime(1);
    expect(playWarning).toHaveBeenCalledTimes(1);
    expect(onAutoContinue).not.toHaveBeenCalled();

    // Finish warning chime -> now triggers onAutoContinue exactly once
    warningDeferred.resolve(true);
    await flushMicrotasks();

    expect(onAutoContinue).toHaveBeenCalledTimes(1);
    expect(controller.isActive()).toBe(false);
    expect(h.getPendingTimerCount()).toBe(0);
    expect(h.getListenerCount()).toBe(0);

    controller.destroy();
  });

  it("resets the 60s inactivity deadline on user interaction and aborts if user interacts during warning sound", async () => {
    const h = createFakeSchedulerHarness();
    let currentWarning = createDeferred<boolean>();
    const playWarning = vi.fn(() => {
      currentWarning = createDeferred<boolean>();
      return currentWarning.promise;
    });
    const stopWarning = vi.fn();
    const onAutoContinue = vi.fn();

    const controller = createCheckpointAutoContinueController({
      env: h.env,
      playWarningAndWait: playWarning,
      stopWarning,
      onAutoContinue,
    });

    controller.start();

    // User selects a card or stars a card at t = 40s -> deadline shifts to t = 100s
    await h.advanceTime(40_000);
    controller.resetInactivity();

    // At t = 60s (20s after interaction) -> must NOT fire
    await h.advanceTime(20_000);
    expect(playWarning).not.toHaveBeenCalled();
    expect(onAutoContinue).not.toHaveBeenCalled();

    // At t = 99.9s -> still not fired
    await h.advanceTime(39_900);
    expect(playWarning).not.toHaveBeenCalled();

    // At t = 100s -> warning sound starts
    await h.advanceTime(100);
    expect(playWarning).toHaveBeenCalledTimes(1);
    expect(onAutoContinue).not.toHaveBeenCalled();

    // User interacts DURING warning sound -> stops warning, cancels auto-continue, sets fresh 60s deadline
    controller.resetInactivity();
    expect(stopWarning).toHaveBeenCalledTimes(1);
    currentWarning.resolve(false);
    await flushMicrotasks();
    expect(onAutoContinue).not.toHaveBeenCalled();

    // After another 60s of true inactivity -> fires warning and continues cleanly
    await h.advanceTime(60_000);
    expect(playWarning).toHaveBeenCalledTimes(2);
    currentWarning.resolve(true);
    await flushMicrotasks();
    expect(onAutoContinue).toHaveBeenCalledTimes(1);

    controller.destroy();
  });

  it("cancels pending timer and warning cleanly on manual Continue / Repeat / Review Selected / unmount", async () => {
    const h = createFakeSchedulerHarness();
    const warningDeferred = createDeferred<boolean>();
    const playWarning = vi.fn(() => warningDeferred.promise);
    const stopWarning = vi.fn();
    const onAutoContinue = vi.fn();

    const controller = createCheckpointAutoContinueController({
      env: h.env,
      playWarningAndWait: playWarning,
      stopWarning,
      onAutoContinue,
    });

    controller.start();
    await h.advanceTime(30_000);

    // User clicks Continue / Repeat / Review Selected -> cancel
    controller.cancel();
    expect(controller.isActive()).toBe(false);
    expect(h.getPendingTimerCount()).toBe(0);
    expect(h.getListenerCount()).toBe(0);

    // Even after 120s more, nothing fires
    await h.advanceTime(120_000);
    expect(playWarning).not.toHaveBeenCalled();
    expect(onAutoContinue).not.toHaveBeenCalled();

    // Start again, reach 60s warning, then user manually clicks Continue during warning
    controller.start();
    await h.advanceTime(60_000);
    expect(playWarning).toHaveBeenCalledTimes(1);

    controller.cancel();
    expect(stopWarning).toHaveBeenCalledTimes(1);
    warningDeferred.resolve(true);
    await flushMicrotasks();
    expect(onAutoContinue).not.toHaveBeenCalled();

    controller.destroy();
  });

  it("recovers cleanly via deadline check on visibility/focus when browser throttled background timers", async () => {
    const h = createFakeSchedulerHarness();
    const playWarning = vi.fn(async () => true);
    const onAutoContinue = vi.fn();

    const controller = createCheckpointAutoContinueController({
      env: h.env,
      playWarningAndWait: playWarning,
      onAutoContinue,
    });

    controller.start();
    // Simulate OS throttling setTimeout for 75s while backgrounded, then returning to foreground
    h.jumpClockWithoutFiringTimers(75_000);
    await h.emitVisibilityOrFocus();

    expect(playWarning).toHaveBeenCalledTimes(1);
    expect(onAutoContinue).toHaveBeenCalledTimes(1);

    controller.destroy();
  });

  it("handles repeated checkpoints, session completion, and Continuous Loop without skipping or replaying cards", async () => {
    const h = createFakeSchedulerHarness();
    const cardIds = ["c1", "c2", "c3", "c4", "c5", "c6"];

    let session: QuickReviewSession = {
      cardIds,
      currentIndex: 0,
      playbackMode: "auto",
      durationSeconds: 3,
      isPlaying: true,
      frontMode: "cloze",
      continuousLoop: true,
      loopCycle: 1,
      periodicPause: createInitialPeriodicPauseState(true, 2, true, true),
    };

    const visitedInOrder: string[] = [cardIds[0]];
    const checkpointsHit: number[] = [];

    const controller = createCheckpointAutoContinueController({
      env: h.env,
      playWarningAndWait: async () => true,
      onAutoContinue: () => {
        const res = continueFromPeriodicPause(session);
        if (res.kind === "resumed") {
          session = res.session;
          visitedInOrder.push(session.cardIds[res.nextCardIndex]);
        }
      },
    });

    // Advance through full cycle 1 (checkpoints after c2 and c4) and into cycle 2 (checkpoint after c2 again)
    for (let step = 0; step < 9; step++) {
      const outcome = advanceQuickReviewSession(session);
      if (outcome.kind === "checkpoint_paused") {
        session = outcome.session;
        checkpointsHit.push(session.periodicPause!.completedUniqueCount);
        expect(session.periodicPause?.autoContinue).toBe(true);
        controller.start();
        await h.advanceTime(60_000);
      } else if (outcome.kind === "advance_card") {
        session = outcome.session;
        visitedInOrder.push(session.cardIds[outcome.nextCardIndex]);
      }
    }

    // Checkpoints occurred at 2, 4 in cycle 1, then 2 in cycle 2 — zero skipped or duplicated cards
    expect(checkpointsHit).toEqual([2, 4, 2]);
    expect(session.loopCycle).toBe(2);
    expect(session.periodicPause?.autoContinue).toBe(true);
    expect(visitedInOrder).toEqual([
      "c1",
      "c2",
      "c3",
      "c4",
      "c5",
      "c6",
      "c1",
      "c2",
      "c3",
      "c4",
    ]);

    // When Continuous Loop is disabled, final card completes cleanly without checkpoint or auto-continue
    let nonLoopSession: QuickReviewSession = {
      cardIds: ["a1", "a2", "a3"],
      currentIndex: 2,
      playbackMode: "auto",
      durationSeconds: 3,
      isPlaying: true,
      frontMode: "cloze",
      continuousLoop: false,
      loopCycle: 1,
      periodicPause: {
        ...createInitialPeriodicPauseState(true, 2, true, true),
        completedUniqueCount: 2,
      },
    };
    const finalOutcome = advanceQuickReviewSession(nonLoopSession);
    expect(finalOutcome.kind).toBe("completed");

    controller.destroy();
  });

  it("emits synchronized deadline snapshots to subscribers and clears them cleanly on cancel/destroy", async () => {
    const h = createFakeSchedulerHarness();
    const snapshots: Array<{ active: boolean; firing: boolean; deadlineAt: number | null }> = [];
    let resolveWarn!: (v: boolean) => void;

    const controller = createCheckpointAutoContinueController({
      env: h.env,
      playWarningAndWait: () =>
        new Promise<boolean>((res) => {
          resolveWarn = res;
        }),
      onAutoContinue: vi.fn(),
    });

    const unsubscribe = controller.subscribe((snap) => {
      snapshots.push({
        active: snap.active,
        firing: snap.firing,
        deadlineAt: snap.deadlineAt,
      });
    });

    controller.start();
    await h.advanceTime(15_000);
    controller.resetInactivity();
    await h.advanceTime(60_000); // fires warning
    resolveWarn(true);
    await flushMicrotasks();

    expect(snapshots).toEqual([
      { active: true, firing: false, deadlineAt: 160_000 },
      { active: true, firing: false, deadlineAt: 175_000 },
      { active: true, firing: true, deadlineAt: 175_000 },
      { active: false, firing: false, deadlineAt: null },
    ]);

    unsubscribe();
    controller.destroy();
    expect(h.getListenerCount()).toBe(0);
    expect(h.getPendingTimerCount()).toBe(0);
  });

  it("supports configurable auto-continue timeout via start(overrideTimeoutMs) and preserves it on resetInactivity", async () => {
    const h = createFakeSchedulerHarness();
    const playWarning = vi.fn(async () => true);
    const onAutoContinue = vi.fn();

    const controller = createCheckpointAutoContinueController({
      env: h.env,
      playWarningAndWait: playWarning,
      onAutoContinue,
    });

    controller.start(25_000);
    expect(controller.getSnapshot().timeoutMs).toBe(25_000);

    await h.advanceTime(20_000);
    expect(playWarning).not.toHaveBeenCalled();

    // User interacts with checkpoint card -> resets using the configured 25s timeout
    controller.resetInactivity();
    await h.advanceTime(24_999);
    expect(playWarning).not.toHaveBeenCalled();

    await h.advanceTime(1);
    await flushMicrotasks();
    expect(playWarning).toHaveBeenCalledTimes(1);
    expect(onAutoContinue).toHaveBeenCalledTimes(1);

    controller.destroy();
  });
});
