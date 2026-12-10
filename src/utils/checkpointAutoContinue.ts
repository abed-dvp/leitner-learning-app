import { PERIODIC_PAUSE_AUTO_CONTINUE_TIMEOUT_MS } from "./quickReviewPeriodicPause";

export interface CheckpointAutoContinueEligibility {
  isCheckpointPaused: boolean;
  periodicPauseEnabled: boolean;
  autoContinueEnabled: boolean;
  isCompleted: boolean;
  isModalOpen: boolean;
}

/**
 * Pure boundary guard ensuring Auto-Continue ONLY activates on automatic
 * periodic checkpoints when Periodic Pause and Auto-Continue are both enabled,
 * and NEVER on manual pauses, completed sessions, or while a modal/editor is open.
 */
export function shouldEnableCheckpointAutoContinue(
  state: CheckpointAutoContinueEligibility
): boolean {
  return (
    state.isCheckpointPaused &&
    state.periodicPauseEnabled &&
    state.autoContinueEnabled &&
    !state.isCompleted &&
    !state.isModalOpen
  );
}

export interface CheckpointAutoContinueEnv {
  now: () => number;
  setTimer: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimer: (id: ReturnType<typeof setTimeout>) => void;
  addVisibilityListener: (listener: () => void) => void;
  removeVisibilityListener: (listener: () => void) => void;
  addFocusListener: (listener: () => void) => void;
  removeFocusListener: (listener: () => void) => void;
}

function createDefaultEnv(): CheckpointAutoContinueEnv {
  return {
    now: () => Date.now(),
    setTimer: (fn, ms) => setTimeout(fn, ms),
    clearTimer: (id) => clearTimeout(id),
    addVisibilityListener: (listener) => {
      if (typeof document !== "undefined") {
        document.addEventListener("visibilitychange", listener);
      }
    },
    removeVisibilityListener: (listener) => {
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", listener);
      }
    },
    addFocusListener: (listener) => {
      if (typeof window !== "undefined") {
        window.addEventListener("focus", listener);
        window.addEventListener("pageshow", listener);
      }
    },
    removeFocusListener: (listener) => {
      if (typeof window !== "undefined") {
        window.removeEventListener("focus", listener);
        window.removeEventListener("pageshow", listener);
      }
    },
  };
}

export interface CheckpointAutoContinueOptions {
  timeoutMs?: number;
  playWarningAndWait: () => Promise<boolean>;
  stopWarning?: () => void;
  onAutoContinue: () => void;
  env?: Partial<CheckpointAutoContinueEnv>;
}

export interface CheckpointAutoContinueSnapshot {
  active: boolean;
  firing: boolean;
  deadlineAt: number | null;
  timeoutMs: number;
}

export interface CheckpointAutoContinueController {
  /** Starts (or restarts) a fresh inactivity deadline for the active checkpoint. */
  start: (overrideTimeoutMs?: number) => void;
  /** Updates the configured inactivity timeout in milliseconds. */
  setTimeoutMs: (ms: number) => void;
  /** Resets the inactivity deadline upon any meaningful checkpoint interaction. */
  resetInactivity: () => void;
  /** Cancels any pending deadline or in-progress warning chime cleanly. */
  cancel: () => void;
  /** Destroys controller and detaches all listeners/timers. */
  destroy: () => void;
  isActive: () => boolean;
  getDeadlineAt: () => number | null;
  getNow: () => number;
  getSnapshot: () => CheckpointAutoContinueSnapshot;
  subscribe: (
    listener: (snapshot: CheckpointAutoContinueSnapshot) => void
  ) => () => void;
}

/**
 * Deadline-based, zero-polling inactivity scheduler for Periodic Pause Auto-Continue.
 *
 * Uses a single-shot timeout aligned to an absolute wall-clock deadline (`now + 60_000ms`)
 * and re-checks the deadline on `visibilitychange` / `focus` / `pageshow` so throttled
 * background timers recover cleanly without polling.
 *
 * When the deadline expires:
 * 1. Plays the warning notification sound once and waits until it finishes.
 * 2. Re-verifies no user interaction or manual cancellation occurred during playback.
 * 3. Invokes `onAutoContinue` exactly once.
 */
export function createCheckpointAutoContinueController(
  options: CheckpointAutoContinueOptions
): CheckpointAutoContinueController {
  let timeoutMs =
    typeof options.timeoutMs === "number" &&
    Number.isFinite(options.timeoutMs) &&
    options.timeoutMs >= 1000
      ? Math.floor(options.timeoutMs)
      : PERIODIC_PAUSE_AUTO_CONTINUE_TIMEOUT_MS;
  const env: CheckpointAutoContinueEnv = {
    ...createDefaultEnv(),
    ...(options.env || {}),
  };

  let active = false;
  let destroyed = false;
  let firing = false;
  let listenersAttached = false;
  let runToken = 0;
  let deadlineAt: number | null = null;
  let timerId: ReturnType<typeof setTimeout> | null = null;
  const listeners = new Set<(snapshot: CheckpointAutoContinueSnapshot) => void>();

  const getSnapshot = (): CheckpointAutoContinueSnapshot => ({
    active,
    firing,
    deadlineAt,
    timeoutMs,
  });

  const notifyListeners = () => {
    if (listeners.size === 0) return;
    const snapshot = getSnapshot();
    for (const listener of Array.from(listeners)) {
      listener(snapshot);
    }
  };

  const clearScheduledTimer = () => {
    if (timerId !== null) {
      env.clearTimer(timerId);
      timerId = null;
    }
  };

  const handleLifecycleRecheck = () => {
    if (!active || destroyed || firing || deadlineAt === null) return;
    scheduleForCurrentDeadline();
  };

  const attachListeners = () => {
    if (listenersAttached) return;
    listenersAttached = true;
    env.addVisibilityListener(handleLifecycleRecheck);
    env.addFocusListener(handleLifecycleRecheck);
  };

  const detachListeners = () => {
    if (!listenersAttached) return;
    listenersAttached = false;
    env.removeVisibilityListener(handleLifecycleRecheck);
    env.removeFocusListener(handleLifecycleRecheck);
  };

  const triggerAutoContinue = async (expectedToken: number) => {
    if (!active || destroyed || firing || expectedToken !== runToken) return;
    firing = true;
    clearScheduledTimer();
    notifyListeners();

    try {
      await options.playWarningAndWait();
    } catch {
      // Proceed even if audio playback is blocked by browser policy
    }

    // Abort if user interacted, manually continued/replayed, exited, or unmounted
    // while the warning sound was playing.
    if (!active || destroyed || expectedToken !== runToken) {
      firing = false;
      notifyListeners();
      return;
    }

    active = false;
    firing = false;
    deadlineAt = null;
    detachListeners();
    notifyListeners();
    options.onAutoContinue();
  };

  const scheduleForCurrentDeadline = () => {
    clearScheduledTimer();
    if (!active || destroyed || firing || deadlineAt === null) return;

    const remainingMs = deadlineAt - env.now();
    const expectedToken = runToken;

    if (remainingMs <= 0) {
      void triggerAutoContinue(expectedToken);
      return;
    }

    timerId = env.setTimer(() => {
      timerId = null;
      if (!active || destroyed || firing || expectedToken !== runToken) return;
      if (deadlineAt === null) return;
      const left = deadlineAt - env.now();
      if (left <= 0) {
        void triggerAutoContinue(expectedToken);
      } else {
        scheduleForCurrentDeadline();
      }
    }, Math.ceil(remainingMs));
  };

  const setTimeoutMs = (ms: number) => {
    if (typeof ms === "number" && Number.isFinite(ms) && ms >= 1000) {
      timeoutMs = Math.floor(ms);
    }
  };

  const start = (overrideTimeoutMs?: number) => {
    if (destroyed) return;
    if (overrideTimeoutMs !== undefined) {
      setTimeoutMs(overrideTimeoutMs);
    }
    runToken += 1;
    if (firing) {
      firing = false;
      options.stopWarning?.();
    }
    active = true;
    deadlineAt = env.now() + timeoutMs;
    attachListeners();
    notifyListeners();
    scheduleForCurrentDeadline();
  };

  const resetInactivity = () => {
    if (destroyed || !active) return;
    runToken += 1;
    if (firing) {
      firing = false;
      options.stopWarning?.();
    }
    deadlineAt = env.now() + timeoutMs;
    notifyListeners();
    scheduleForCurrentDeadline();
  };

  const cancel = () => {
    const wasFiring = firing;
    runToken += 1;
    active = false;
    firing = false;
    deadlineAt = null;
    clearScheduledTimer();
    detachListeners();
    notifyListeners();
    if (wasFiring) {
      options.stopWarning?.();
    }
  };

  const destroy = () => {
    if (destroyed) return;
    cancel();
    listeners.clear();
    destroyed = true;
  };

  const subscribe = (
    listener: (snapshot: CheckpointAutoContinueSnapshot) => void
  ): (() => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };

  return {
    start,
    setTimeoutMs,
    resetInactivity,
    cancel,
    destroy,
    isActive: () => active,
    getDeadlineAt: () => deadlineAt,
    getNow: () => env.now(),
    getSnapshot,
    subscribe,
  };
}
