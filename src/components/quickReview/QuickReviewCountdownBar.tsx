import React, { useCallback, useEffect, useRef } from "react";

/**
 * Lightweight imperative store for Quick Review countdown progress [0..1].
 * Directly updates subscribed progress bar DOM elements via `transform: scaleX(...)`
 * so 60fps progress animations never trigger React re-renders in parent pages.
 */
export class QuickReviewProgressStore {
  private ratio = 1;
  private elements = new Set<HTMLDivElement>();

  public getRatio(): number {
    return this.ratio;
  }

  public setRatio(nextRatio: number): void {
    const clamped = Number.isFinite(nextRatio)
      ? Math.max(0, Math.min(1, nextRatio))
      : 0;
    this.ratio = clamped;
    const transform = `scaleX(${clamped})`;
    for (const el of this.elements) {
      el.style.transform = transform;
    }
  }

  public subscribeElement(el: HTMLDivElement): () => void {
    this.elements.add(el);
    el.style.transform = `scaleX(${this.ratio})`;
    return () => {
      this.elements.delete(el);
    };
  }
}

export interface ForegroundCountdownDeps {
  now?: () => number;
  requestFrame?: (cb: () => void) => number;
  cancelFrame?: (id: number) => void;
  setTimer?: (cb: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimer?: (id: ReturnType<typeof setTimeout>) => void;
  getVisibilityState?: () => DocumentVisibilityState | undefined;
  addVisibilityListener?: (cb: () => void) => void;
  removeVisibilityListener?: (cb: () => void) => void;
}

export interface ForegroundCountdownOptions {
  totalDurationMs: number;
  initialRemainingMs: number;
  onProgressRatio: (ratio: number, remainingMs: number) => void;
  onComplete: () => void;
  isStale?: () => boolean;
  deps?: ForegroundCountdownDeps;
}

export interface ForegroundCountdownHandle {
  /**
   * Stops the active countdown and returns exact remaining milliseconds
   * (preserving progress across pause, audio interruption, or modal open).
   */
  stop: () => number;
  hasCompleted: () => boolean;
}

/**
 * Runs an accurate foreground countdown driven by `performance.now()` elapsed time,
 * smooth `requestAnimationFrame` visual updates while visible, and a single-shot
 * timeout fallback so completion fires once even when `rAF` is paused/throttled.
 */
export function startForegroundCountdown(
  options: ForegroundCountdownOptions
): ForegroundCountdownHandle {
  const {
    totalDurationMs,
    initialRemainingMs,
    onProgressRatio,
    onComplete,
    isStale,
    deps = {},
  } = options;

  const nowFn =
    deps.now ||
    (() =>
      typeof performance !== "undefined" && typeof performance.now === "function"
        ? performance.now()
        : Date.now());
  const requestFrameFn =
    deps.requestFrame ||
    (typeof requestAnimationFrame === "function"
      ? (cb: () => void) => requestAnimationFrame(cb)
      : null);
  const cancelFrameFn =
    deps.cancelFrame ||
    (typeof cancelAnimationFrame === "function"
      ? (id: number) => cancelAnimationFrame(id)
      : null);
  const setTimerFn = deps.setTimer || ((cb: () => void, ms: number) => setTimeout(cb, ms));
  const clearTimerFn =
    deps.clearTimer || ((id: ReturnType<typeof setTimeout>) => clearTimeout(id));
  const getVisibility =
    deps.getVisibilityState ||
    (() => (typeof document !== "undefined" ? document.visibilityState : "visible"));
  const addVisListener =
    deps.addVisibilityListener ||
    ((cb: () => void) => {
      if (typeof document !== "undefined") {
        document.addEventListener("visibilitychange", cb);
      }
    });
  const removeVisListener =
    deps.removeVisibilityListener ||
    ((cb: () => void) => {
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", cb);
      }
    });

  const safeTotalMs = Math.max(1, totalDurationMs);
  const startRemainingMs = Math.max(0, Math.min(safeTotalMs, initialRemainingMs));
  const startPerf = nowFn();

  let rafId: number | null = null;
  let fallbackTimerId: ReturnType<typeof setTimeout> | null = null;
  let finished = false;
  let stopped = false;
  let latestRemainingMs = startRemainingMs;

  const clearScheduled = () => {
    if (rafId !== null && cancelFrameFn) {
      cancelFrameFn(rafId);
      rafId = null;
    }
    if (fallbackTimerId !== null) {
      clearTimerFn(fallbackTimerId);
      fallbackTimerId = null;
    }
  };

  const completeOnce = () => {
    if (finished || stopped || isStale?.()) return;
    finished = true;
    latestRemainingMs = 0;
    clearScheduled();
    removeVisListener(handleVisibilityChange);
    onProgressRatio(0, 0);
    onComplete();
  };

  const computeRemaining = (): number => {
    const elapsed = Math.max(0, nowFn() - startPerf);
    return Math.max(0, startRemainingMs - elapsed);
  };

  const step = () => {
    if (finished || stopped || isStale?.()) return;
    const remaining = computeRemaining();
    latestRemainingMs = remaining;
    onProgressRatio(remaining / safeTotalMs, remaining);
    if (remaining <= 0) {
      completeOnce();
      return;
    }
    if (requestFrameFn) {
      rafId = requestFrameFn(step);
    }
  };

  const scheduleFallbackTimeout = (delayMs: number) => {
    if (finished || stopped || isStale?.()) return;
    fallbackTimerId = setTimerFn(() => {
      if (finished || stopped || isStale?.()) return;
      const remaining = computeRemaining();
      if (remaining <= 1) {
        completeOnce();
      } else {
        scheduleFallbackTimeout(remaining);
      }
    }, Math.max(0, Math.ceil(delayMs)));
  };

  const handleVisibilityChange = () => {
    if (finished || stopped || isStale?.()) return;
    if (getVisibility() === "visible") {
      const remaining = computeRemaining();
      latestRemainingMs = remaining;
      onProgressRatio(remaining / safeTotalMs, remaining);
      if (remaining <= 0) {
        completeOnce();
      } else if (requestFrameFn && rafId === null) {
        rafId = requestFrameFn(step);
      }
    } else if (rafId !== null && cancelFrameFn) {
      cancelFrameFn(rafId);
      rafId = null;
    }
  };

  // Paint initial ratio synchronously
  onProgressRatio(startRemainingMs / safeTotalMs, startRemainingMs);

  if (startRemainingMs <= 0) {
    fallbackTimerId = setTimerFn(completeOnce, 0);
  } else {
    scheduleFallbackTimeout(startRemainingMs);
    addVisListener(handleVisibilityChange);
    if (requestFrameFn && getVisibility() !== "hidden") {
      rafId = requestFrameFn(step);
    }
  }

  return {
    stop: () => {
      if (stopped) return latestRemainingMs;
      stopped = true;
      clearScheduled();
      removeVisListener(handleVisibilityChange);
      if (!finished && !isStale?.()) {
        latestRemainingMs = computeRemaining();
        onProgressRatio(latestRemainingMs / safeTotalMs, latestRemainingMs);
      }
      return latestRemainingMs;
    },
    hasCompleted: () => finished,
  };
}

export interface QuickReviewCountdownBarProps {
  store: QuickReviewProgressStore;
  variant: "header" | "banner";
  isAudioPlaying: boolean;
  isRTL: boolean;
  title?: string;
}

/**
 * Isolated memoized progress bar leaf component.
 * Subscribes its DOM element directly to `QuickReviewProgressStore` and scales via
 * GPU-composited `transform: scaleX(...)` without parent re-renders.
 */
export const QuickReviewCountdownBar: React.FC<QuickReviewCountdownBarProps> =
  React.memo(({ store, variant, isAudioPlaying, isRTL, title }) => {
    const barRef = useRef<HTMLDivElement | null>(null);
    const originClass = isRTL ? "origin-right" : "origin-left";

    const setBarRef = useCallback(
      (el: HTMLDivElement | null) => {
        barRef.current = el;
        if (el) {
          el.style.transform = isAudioPlaying
            ? "scaleX(1)"
            : `scaleX(${store.getRatio()})`;
        }
      },
      [store, isAudioPlaying]
    );

    useEffect(() => {
      const el = barRef.current;
      if (!el) return;
      if (isAudioPlaying) {
        el.style.transform = "scaleX(1)";
        return;
      }
      return store.subscribeElement(el);
    }, [store, isAudioPlaying]);

    if (variant === "header") {
      return (
        <div
          className="w-10 h-1.5 rounded-full bg-[#ECE9FF] dark:bg-[#282F45] overflow-hidden flex items-center"
          title={title}
        >
          <div
            ref={setBarRef}
            className={`h-full w-full rounded-full ${originClass} will-change-transform ${
              isAudioPlaying ? "bg-[#6D5DFB] animate-pulse" : "bg-[#635BFF]"
            }`}
          />
        </div>
      );
    }

    return (
      <div className="relative z-10 w-full max-w-[400px] mx-auto px-4 shrink-0 pt-1.5 pb-0.5">
        <div className="w-full h-1.5 bg-white dark:bg-[#1A1F31] rounded-full overflow-hidden border border-slate-200/80 dark:border-[#2E354E]">
          <div
            ref={setBarRef}
            className={`h-full w-full rounded-full ${originClass} will-change-transform ${
              isAudioPlaying
                ? "bg-[#6D5DFB] opacity-85 animate-pulse"
                : "bg-gradient-to-r from-[#6E5EFB] to-[#5E4CF2]"
            }`}
          />
        </div>
      </div>
    );
  });

QuickReviewCountdownBar.displayName = "QuickReviewCountdownBar";
