import { useEffect, useRef } from "react";

export type WakeLockDiagnosticEventType =
  | "request_attempt"
  | "request_success"
  | "request_error"
  | "sentinel_released"
  | "visibility_change"
  | "focus"
  | "pageshow"
  | "reacquire_attempt"
  | "reacquire_skipped";

export interface WakeLockDiagnosticEntry {
  ts: number;
  event: WakeLockDiagnosticEventType;
  reason?: string;
  visibilityState?: string;
  hasFocus?: boolean;
  errorName?: string;
  errorMessage?: string;
  intentional?: boolean;
  context?: string;
}

const MAX_DIAGNOSTIC_ENTRIES = 50;
const UNEXPECTED_RELEASE_RETRY_DELAY_MS = 300;
const AUTO_REACQUIRE_WINDOW_MS = 30_000;
const MAX_AUTO_REACQUIRE_ATTEMPTS = 2;
const NOT_ALLOWED_GESTURE_COOLDOWN_MS = 5_000;
const TRANSIENT_ERROR_GESTURE_COOLDOWN_MS = 1_500;

const diagnosticBuffer: WakeLockDiagnosticEntry[] = [];

function recordDiagnostic(entry: Omit<WakeLockDiagnosticEntry, "ts">): void {
  const fullEntry: WakeLockDiagnosticEntry = {
    ts: Date.now(),
    ...entry,
  };
  diagnosticBuffer.push(fullEntry);
  if (diagnosticBuffer.length > MAX_DIAGNOSTIC_ENTRIES) {
    diagnosticBuffer.splice(0, diagnosticBuffer.length - MAX_DIAGNOSTIC_ENTRIES);
  }
}

export function getWakeLockDiagnostics(): WakeLockDiagnosticEntry[] {
  return [...diagnosticBuffer];
}

export function clearWakeLockDiagnostics(): void {
  diagnosticBuffer.length = 0;
}

if (typeof window !== "undefined") {
  (window as unknown as Record<string, unknown>).__getWakeLockDiagnostics =
    getWakeLockDiagnostics;
}

export interface WakeLockSentinelLike {
  readonly released: boolean;
  release(): Promise<void>;
  addEventListener(type: "release", listener: () => void): void;
  removeEventListener?(type: "release", listener: () => void): void;
}

export interface WakeLockEnv {
  requestScreenWakeLock: () => Promise<WakeLockSentinelLike>;
  isSupported: () => boolean;
  getVisibilityState: () => string;
  hasDocumentFocus: () => boolean;
  addDocumentListener: (
    type: string,
    listener: EventListener,
    options?: AddEventListenerOptions
  ) => void;
  removeDocumentListener: (
    type: string,
    listener: EventListener,
    options?: EventListenerOptions
  ) => void;
  addWindowListener: (type: string, listener: EventListener) => void;
  removeWindowListener: (type: string, listener: EventListener) => void;
  setTimer: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimer: (id: ReturnType<typeof setTimeout>) => void;
  now: () => number;
}

function createDefaultWakeLockEnv(): WakeLockEnv {
  return {
    isSupported: () =>
      typeof navigator !== "undefined" &&
      "wakeLock" in navigator &&
      Boolean(navigator.wakeLock) &&
      typeof navigator.wakeLock.request === "function",
    requestScreenWakeLock: () => navigator.wakeLock.request("screen"),
    getVisibilityState: () =>
      typeof document !== "undefined" ? document.visibilityState : "visible",
    hasDocumentFocus: () =>
      typeof document !== "undefined" && typeof document.hasFocus === "function"
        ? document.hasFocus()
        : true,
    addDocumentListener: (type, listener, options) => {
      if (typeof document !== "undefined") {
        document.addEventListener(type, listener, options);
      }
    },
    removeDocumentListener: (type, listener, options) => {
      if (typeof document !== "undefined") {
        document.removeEventListener(type, listener, options);
      }
    },
    addWindowListener: (type, listener) => {
      if (typeof window !== "undefined") {
        window.addEventListener(type, listener);
      }
    },
    removeWindowListener: (type, listener) => {
      if (typeof window !== "undefined") {
        window.removeEventListener(type, listener);
      }
    },
    setTimer: (fn, ms) => setTimeout(fn, ms),
    clearTimer: (id) => clearTimeout(id),
    now: () => Date.now(),
  };
}

export interface WakeLockControllerOptions {
  getContext?: () => string;
  env?: Partial<WakeLockEnv>;
  unexpectedReleaseRetryDelayMs?: number;
  maxAutoReacquireAttempts?: number;
  autoReacquireWindowMs?: number;
  notAllowedGestureCooldownMs?: number;
  transientErrorGestureCooldownMs?: number;
}

export interface WakeLockController {
  setEnabled(enabled: boolean): void;
  recover(reason: string): Promise<boolean>;
  isActive(): boolean;
  destroy(): void;
}

/**
 * Event-driven Screen Wake Lock controller with:
 * - in-flight request deduplication (prevents concurrent requests & leaked sentinels)
 * - generation tracking (prevents stale requests from restoring lock after disable/unmount)
 * - intentional vs unexpected release distinction
 * - bounded recovery on unexpected release, visibilitychange, window.focus, pageshow, and user gestures
 * - strict protection against infinite retry loops after NotAllowedError / OS restrictions
 */
export function createWakeLockController(
  options: WakeLockControllerOptions = {}
): WakeLockController {
  const env: WakeLockEnv = {
    ...createDefaultWakeLockEnv(),
    ...(options.env || {}),
  };

  const retryDelayMs =
    options.unexpectedReleaseRetryDelayMs ?? UNEXPECTED_RELEASE_RETRY_DELAY_MS;
  const maxAutoAttempts =
    options.maxAutoReacquireAttempts ?? MAX_AUTO_REACQUIRE_ATTEMPTS;
  const autoWindowMs =
    options.autoReacquireWindowMs ?? AUTO_REACQUIRE_WINDOW_MS;
  const notAllowedCooldownMs =
    options.notAllowedGestureCooldownMs ?? NOT_ALLOWED_GESTURE_COOLDOWN_MS;
  const transientCooldownMs =
    options.transientErrorGestureCooldownMs ??
    TRANSIENT_ERROR_GESTURE_COOLDOWN_MS;

  let enabled = false;
  let destroyed = false;
  let listenersAttached = false;
  let generation = 0;

  let sentinel: WakeLockSentinelLike | null = null;
  let inFlight: Promise<boolean> | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let lastErrorName: string | null = null;
  let lastErrorReason: string | null = null;
  let lastErrorAt = 0;
  let autoReacquireTimestamps: number[] = [];

  const intentionalReleaseSentinels = new WeakSet<WakeLockSentinelLike>();

  const readContext = (): string | undefined => {
    try {
      return options.getContext?.();
    } catch {
      return undefined;
    }
  };

  const clearRetryTimer = () => {
    if (retryTimer !== null) {
      env.clearTimer(retryTimer);
      retryTimer = null;
    }
  };

  const pruneAutoReacquireHistory = (now: number) => {
    autoReacquireTimestamps = autoReacquireTimestamps.filter(
      (t) => now - t < autoWindowMs
    );
  };

  const releaseSentinelIntentionally = (
    target: WakeLockSentinelLike | null
  ) => {
    if (!target) return;
    intentionalReleaseSentinels.add(target);
    if (sentinel === target) {
      sentinel = null;
    }
    if (!target.released) {
      try {
        const res = target.release();
        if (res && typeof res.catch === "function") {
          res.catch(() => {});
        }
      } catch {}
    }
  };

  const scheduleUnexpectedReleaseReacquire = () => {
    clearRetryTimer();
    if (destroyed || !enabled) return;

    const vis = env.getVisibilityState();
    if (vis !== "visible") {
      recordDiagnostic({
        event: "reacquire_skipped",
        reason: "document_hidden",
        visibilityState: vis,
        hasFocus: env.hasDocumentFocus(),
        context: readContext(),
      });
      return;
    }

    const now = env.now();
    // Never auto-retry in the background after an OS/policy NotAllowedError
    if (lastErrorName === "NotAllowedError") {
      recordDiagnostic({
        event: "reacquire_skipped",
        reason: "not_allowed_restriction",
        visibilityState: vis,
        hasFocus: env.hasDocumentFocus(),
        context: readContext(),
      });
      return;
    }

    pruneAutoReacquireHistory(now);
    if (autoReacquireTimestamps.length >= maxAutoAttempts) {
      recordDiagnostic({
        event: "reacquire_skipped",
        reason: "auto_retry_limit",
        visibilityState: vis,
        hasFocus: env.hasDocumentFocus(),
        context: readContext(),
      });
      return;
    }

    autoReacquireTimestamps.push(now);
    const scheduledGen = generation;
    retryTimer = env.setTimer(() => {
      retryTimer = null;
      if (destroyed || !enabled || scheduledGen !== generation) return;
      if (env.getVisibilityState() !== "visible") return;
      if (sentinel && !sentinel.released) return;
      if (inFlight) return;
      recordDiagnostic({
        event: "reacquire_attempt",
        reason: "unexpected_release",
        visibilityState: env.getVisibilityState(),
        hasFocus: env.hasDocumentFocus(),
        context: readContext(),
      });
      void requestLock("unexpected_release");
    }, retryDelayMs);
  };

  const requestLock = async (reason: string): Promise<boolean> => {
    if (destroyed || !enabled) return false;
    if (!env.isSupported()) return false;

    const vis = env.getVisibilityState();
    if (vis !== "visible") {
      return false;
    }

    // Active lock already held
    if (sentinel && !sentinel.released) {
      return true;
    }

    // Deduplicate concurrent requests
    if (inFlight) {
      return inFlight;
    }

    clearRetryTimer();
    const reqGen = generation;
    recordDiagnostic({
      event: "request_attempt",
      reason,
      visibilityState: vis,
      hasFocus: env.hasDocumentFocus(),
      context: readContext(),
    });

    const work = (async (): Promise<boolean> => {
      try {
        const lock = await env.requestScreenWakeLock();

        // Guard against stale async resolution after disable, unmount, or rapid toggle
        if (destroyed || !enabled || reqGen !== generation) {
          releaseSentinelIntentionally(lock);
          return false;
        }

        // Defensively release any already-held sentinel before storing the new one
        if (sentinel && sentinel !== lock) {
          releaseSentinelIntentionally(sentinel);
        }

        sentinel = lock;
        lastErrorName = null;
        lastErrorReason = null;
        lastErrorAt = 0;

        recordDiagnostic({
          event: "request_success",
          reason,
          visibilityState: env.getVisibilityState(),
          hasFocus: env.hasDocumentFocus(),
          context: readContext(),
        });

        lock.addEventListener("release", () => {
          const wasIntentional = intentionalReleaseSentinels.has(lock);
          if (sentinel === lock) {
            sentinel = null;
          }

          recordDiagnostic({
            event: "sentinel_released",
            reason: wasIntentional ? "manual" : "unexpected",
            intentional: wasIntentional,
            visibilityState: env.getVisibilityState(),
            hasFocus: env.hasDocumentFocus(),
            context: readContext(),
          });

          if (!wasIntentional && !destroyed && enabled && reqGen === generation) {
            scheduleUnexpectedReleaseReacquire();
          }
        });

        return true;
      } catch (err: unknown) {
        if (destroyed || reqGen !== generation) {
          return false;
        }
        const errorName =
          err instanceof Error
            ? err.name
            : typeof err === "object" && err !== null && "name" in err
            ? String((err as { name: unknown }).name)
            : "Error";
        const errorMessage =
          err instanceof Error
            ? err.message
            : typeof err === "object" && err !== null && "message" in err
            ? String((err as { message: unknown }).message)
            : String(err);

        lastErrorName = errorName;
        lastErrorReason = reason;
        lastErrorAt = env.now();

        recordDiagnostic({
          event: "request_error",
          reason,
          errorName,
          errorMessage,
          visibilityState: env.getVisibilityState(),
          hasFocus: env.hasDocumentFocus(),
          context: readContext(),
        });
        return false;
      } finally {
        if (inFlight === work) {
          inFlight = null;
        }
      }
    })();

    inFlight = work;
    return work;
  };

  const recover = (reason: string): Promise<boolean> => {
    if (destroyed || !enabled) return Promise.resolve(false);
    if (sentinel && !sentinel.released) return Promise.resolve(true);
    if (inFlight) return inFlight;

    const vis = env.getVisibilityState();
    if (vis !== "visible") {
      return Promise.resolve(false);
    }

    const now = env.now();
    // Allow immediate recovery on a genuine foreground/focus state change or on the
    // first interactive gesture after a non-gesture initial mount failure, while still
    // throttling repeated failures and gestures under OS restrictions.
    const isLifecycleTransition =
      reason === "focus" ||
      reason === "visibilitychange" ||
      reason === "pageshow";
    const isInteractiveRecovery =
      reason === "user_gesture" ||
      reason === "play" ||
      reason === "checkpoint_continue" ||
      reason === "checkpoint_repeat";
    const isFreshRecoveryOpportunity =
      (isLifecycleTransition && lastErrorReason !== reason) ||
      (isInteractiveRecovery && lastErrorReason === "enable");

    if (lastErrorAt > 0 && !isFreshRecoveryOpportunity) {
      const cooldown =
        lastErrorName === "NotAllowedError"
          ? notAllowedCooldownMs
          : transientCooldownMs;
      if (now - lastErrorAt < cooldown) {
        recordDiagnostic({
          event: "reacquire_skipped",
          reason:
            lastErrorName === "NotAllowedError"
              ? "not_allowed_cooldown"
              : "error_cooldown",
          visibilityState: vis,
          hasFocus: env.hasDocumentFocus(),
          context: readContext(),
        });
        return Promise.resolve(false);
      }
    }

    recordDiagnostic({
      event: "reacquire_attempt",
      reason,
      visibilityState: vis,
      hasFocus: env.hasDocumentFocus(),
      context: readContext(),
    });
    return requestLock(reason);
  };

  const handleVisibilityChange: EventListener = () => {
    const vis = env.getVisibilityState();
    recordDiagnostic({
      event: "visibility_change",
      visibilityState: vis,
      hasFocus: env.hasDocumentFocus(),
      context: readContext(),
    });

    if (vis !== "visible") {
      clearRetryTimer();
      return;
    }

    if (enabled && !destroyed) {
      // Returning to foreground resets unexpected-release auto-retry budget
      autoReacquireTimestamps = [];
      if (!sentinel || sentinel.released) {
        void recover("visibilitychange");
      }
    }
  };

  const handleFocus: EventListener = () => {
    recordDiagnostic({
      event: "focus",
      visibilityState: env.getVisibilityState(),
      hasFocus: env.hasDocumentFocus(),
      context: readContext(),
    });

    if (enabled && !destroyed && env.getVisibilityState() === "visible") {
      autoReacquireTimestamps = [];
      if (!sentinel || sentinel.released) {
        void recover("focus");
      }
    }
  };

  const handlePageShow: EventListener = () => {
    recordDiagnostic({
      event: "pageshow",
      visibilityState: env.getVisibilityState(),
      hasFocus: env.hasDocumentFocus(),
      context: readContext(),
    });

    if (enabled && !destroyed && env.getVisibilityState() === "visible") {
      autoReacquireTimestamps = [];
      if (!sentinel || sentinel.released) {
        void recover("pageshow");
      }
    }
  };

  const handleUserGesture: EventListener = () => {
    if (destroyed || !enabled) return;
    if (sentinel && !sentinel.released) return;
    if (inFlight) return;
    if (env.getVisibilityState() !== "visible") return;
    void recover("user_gesture");
  };

  const attachListeners = () => {
    if (listenersAttached) return;
    listenersAttached = true;
    env.addDocumentListener("visibilitychange", handleVisibilityChange);
    env.addWindowListener("focus", handleFocus);
    env.addWindowListener("pageshow", handlePageShow);
    env.addDocumentListener("pointerdown", handleUserGesture, {
      capture: true,
      passive: true,
    });
  };

  const detachListeners = () => {
    if (!listenersAttached) return;
    listenersAttached = false;
    env.removeDocumentListener("visibilitychange", handleVisibilityChange);
    env.removeWindowListener("focus", handleFocus);
    env.removeWindowListener("pageshow", handlePageShow);
    env.removeDocumentListener("pointerdown", handleUserGesture, {
      capture: true,
    });
  };

  const setEnabled = (nextEnabled: boolean) => {
    if (destroyed) return;
    if (nextEnabled === enabled) {
      // If still enabled but sentinel was dropped, allow a safe non-spam recovery
      if (enabled && (!sentinel || sentinel.released) && !inFlight) {
        void recover("sync");
      }
      return;
    }

    enabled = nextEnabled;
    generation += 1;
    clearRetryTimer();

    if (!enabled) {
      inFlight = null;
      lastErrorName = null;
      lastErrorReason = null;
      lastErrorAt = 0;
      autoReacquireTimestamps = [];
      detachListeners();
      releaseSentinelIntentionally(sentinel);
      return;
    }

    lastErrorName = null;
    lastErrorReason = null;
    lastErrorAt = 0;
    autoReacquireTimestamps = [];
    attachListeners();
    void requestLock("enable");
  };

  const destroy = () => {
    if (destroyed) return;
    destroyed = true;
    enabled = false;
    generation += 1;
    inFlight = null;
    clearRetryTimer();
    detachListeners();
    releaseSentinelIntentionally(sentinel);
  };

  return {
    setEnabled,
    recover,
    isActive: () => Boolean(sentinel && !sentinel.released),
    destroy,
  };
}

export interface SessionWakeLockGateState {
  loading: boolean;
  isCompleted: boolean;
  hasSession: boolean;
  keepScreenAwake: boolean;
}

/**
 * Determines whether a review/study session should currently hold a Screen Wake Lock.
 * Prevents premature acquisition while saved preferences are still loading and ensures
 * immediate release on session completion or when the setting is disabled.
 */
export function resolveSessionWakeLockEnabled(
  state: SessionWakeLockGateState
): boolean {
  return (
    !state.loading &&
    !state.isCompleted &&
    state.hasSession &&
    state.keepScreenAwake
  );
}

export interface UseWakeLockOptions {
  getContext?: () => string;
}

/**
 * Custom React hook to request and maintain a Screen Wake Lock.
 * Keeps the screen awake during active review and study sessions, safely
 * recovering from unexpected releases or transient acquisition failures without
 * polling or infinite retry loops.
 */
export function useWakeLock(
  enabled: boolean = true,
  options?: UseWakeLockOptions
): { recover: (reason?: string) => Promise<boolean> } {
  const getContextRef = useRef<(() => string) | undefined>(options?.getContext);
  getContextRef.current = options?.getContext;

  const controllerRef = useRef<WakeLockController | null>(null);

  useEffect(() => {
    const controller = createWakeLockController({
      getContext: () => getContextRef.current?.() ?? "active",
    });
    controllerRef.current = controller;

    return () => {
      controller.destroy();
      if (controllerRef.current === controller) {
        controllerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    controllerRef.current?.setEnabled(Boolean(enabled));
  }, [enabled]);

  const recoverRef = useRef<(reason?: string) => Promise<boolean>>(
    (reason = "manual_recover") =>
      controllerRef.current?.recover(reason) ?? Promise.resolve(false)
  );

  return { recover: recoverRef.current };
}
