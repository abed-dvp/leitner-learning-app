import React, { useCallback, useEffect, useRef, useState } from "react";
import type {
  CheckpointAutoContinueController,
  CheckpointAutoContinueSnapshot,
} from "../../utils/checkpointAutoContinue";

export interface CheckpointCountdownVisualState {
  visible: boolean;
  isResuming: boolean;
  remainingMs: number;
  remainingSeconds: number;
  ratio: number;
}

/**
 * Computes the visible countdown state from a single authoritative
 * Auto-Continue deadline snapshot without creating any independent timer.
 */
export function computeCheckpointCountdownState(
  snapshot: CheckpointAutoContinueSnapshot | null | undefined,
  enabled: boolean,
  nowMs: number = Date.now()
): CheckpointCountdownVisualState {
  if (!enabled || !snapshot) {
    return {
      visible: false,
      isResuming: false,
      remainingMs: 0,
      remainingSeconds: 0,
      ratio: 0,
    };
  }

  if (snapshot.firing) {
    return {
      visible: true,
      isResuming: true,
      remainingMs: 0,
      remainingSeconds: 0,
      ratio: 0,
    };
  }

  if (!snapshot.active || snapshot.deadlineAt === null) {
    return {
      visible: false,
      isResuming: false,
      remainingMs: 0,
      remainingSeconds: 0,
      ratio: 0,
    };
  }

  const totalMs = Math.max(1, snapshot.timeoutMs);
  const remainingMs = Math.max(0, Math.min(totalMs, snapshot.deadlineAt - nowMs));
  const remainingSeconds = Math.ceil(remainingMs / 1000);
  const ratio = Math.max(0, Math.min(1, remainingMs / totalMs));

  return {
    visible: true,
    isResuming: false,
    remainingMs,
    remainingSeconds,
    ratio,
  };
}

/**
 * Formats remaining whole seconds as MM:SS using the active locale digit formatter.
 */
export function formatCheckpointCountdownTime(
  totalSeconds: number,
  formatNumber: (n: number) => string = (n) => String(n)
): string {
  const safeSeconds = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safeSeconds / 60);
  const secs = safeSeconds % 60;
  const zeroDigit = formatNumber(0);
  const mm = formatNumber(mins).padStart(2, zeroDigit);
  const ss = formatNumber(secs).padStart(2, zeroDigit);
  return `${mm}:${ss}`;
}

export interface CheckpointAutoContinueCountdownProps {
  controller: CheckpointAutoContinueController | null;
  enabled: boolean;
  label: string;
  resumingLabel: string;
  formatNumber: (n: number) => string;
  isRTL: boolean;
}

/**
 * Lightweight, isolated countdown leaf component for the Periodic Pause checkpoint.
 * Reads directly from the single authoritative `CheckpointAutoContinueController`
 * deadline and updates its progress bar via `transform: scaleX(...)` without
 * re-rendering parent checkpoint panels or card lists.
 */
export const CheckpointAutoContinueCountdown: React.FC<CheckpointAutoContinueCountdownProps> =
  React.memo(
    ({ controller, enabled, label, resumingLabel, formatNumber, isRTL }) => {
      const getNow = useCallback(
        () => (controller ? controller.getNow() : Date.now()),
        [controller]
      );

      const [snapshot, setSnapshot] =
        useState<CheckpointAutoContinueSnapshot | null>(() =>
          controller ? controller.getSnapshot() : null
        );
      const [tickState, setTickState] = useState<{
        deadlineAt: number | null;
        seconds: number;
      }>(() => {
        const initSnap = controller ? controller.getSnapshot() : null;
        return {
          deadlineAt: initSnap?.deadlineAt ?? null,
          seconds: computeCheckpointCountdownState(
            initSnap,
            enabled,
            controller ? controller.getNow() : Date.now()
          ).remainingSeconds,
        };
      });

      const barRef = useRef<HTMLDivElement | null>(null);
      const lastSecondsRef = useRef<number>(tickState.seconds);
      const originClass = isRTL ? "origin-right" : "origin-left";

      const setBarRef = useCallback((el: HTMLDivElement | null) => {
        barRef.current = el;
      }, []);

      useEffect(() => {
        if (!enabled || !controller) {
          setSnapshot(null);
          return;
        }
        setSnapshot(controller.getSnapshot());
        return controller.subscribe((next) => {
          setSnapshot(next);
        });
      }, [controller, enabled]);

      useEffect(() => {
        const currentVisual = computeCheckpointCountdownState(
          snapshot,
          enabled,
          getNow()
        );

        lastSecondsRef.current = currentVisual.remainingSeconds;
        setTickState({
          deadlineAt: snapshot?.deadlineAt ?? null,
          seconds: currentVisual.remainingSeconds,
        });

        if (barRef.current) {
          barRef.current.style.transform = `scaleX(${currentVisual.ratio})`;
        }

        if (
          !currentVisual.visible ||
          currentVisual.isResuming ||
          !snapshot?.active ||
          snapshot.deadlineAt === null
        ) {
          return;
        }

        let rafId: number | null = null;
        let disposed = false;

        const syncNow = () => {
          if (disposed) return;
          const nextVisual = computeCheckpointCountdownState(
            snapshot,
            enabled,
            getNow()
          );
          if (barRef.current) {
            barRef.current.style.transform = `scaleX(${nextVisual.ratio})`;
          }
          if (nextVisual.remainingSeconds !== lastSecondsRef.current) {
            lastSecondsRef.current = nextVisual.remainingSeconds;
            setTickState({
              deadlineAt: snapshot.deadlineAt,
              seconds: nextVisual.remainingSeconds,
            });
          }
          return nextVisual;
        };

        const tick = () => {
          if (disposed) return;
          if (
            typeof document !== "undefined" &&
            document.visibilityState === "hidden"
          ) {
            rafId = null;
            return;
          }
          const state = syncNow();
          if (
            state &&
            state.visible &&
            !state.isResuming &&
            state.remainingMs > 0 &&
            typeof requestAnimationFrame === "function"
          ) {
            rafId = requestAnimationFrame(tick);
          } else {
            rafId = null;
          }
        };

        const startLoopIfVisible = () => {
          if (disposed) return;
          if (
            rafId === null &&
            typeof requestAnimationFrame === "function" &&
            (typeof document === "undefined" ||
              document.visibilityState !== "hidden")
          ) {
            rafId = requestAnimationFrame(tick);
          }
        };

        const handleLifecycleSync = () => {
          if (disposed) return;
          if (
            typeof document !== "undefined" &&
            document.visibilityState === "hidden"
          ) {
            if (rafId !== null && typeof cancelAnimationFrame === "function") {
              cancelAnimationFrame(rafId);
              rafId = null;
            }
            return;
          }
          syncNow();
          startLoopIfVisible();
        };

        startLoopIfVisible();

        if (typeof document !== "undefined") {
          document.addEventListener("visibilitychange", handleLifecycleSync);
        }
        if (typeof window !== "undefined") {
          window.addEventListener("focus", handleLifecycleSync);
          window.addEventListener("pageshow", handleLifecycleSync);
        }

        return () => {
          disposed = true;
          if (rafId !== null && typeof cancelAnimationFrame === "function") {
            cancelAnimationFrame(rafId);
            rafId = null;
          }
          if (typeof document !== "undefined") {
            document.removeEventListener(
              "visibilitychange",
              handleLifecycleSync
            );
          }
          if (typeof window !== "undefined") {
            window.removeEventListener("focus", handleLifecycleSync);
            window.removeEventListener("pageshow", handleLifecycleSync);
          }
        };
      }, [snapshot, enabled, getNow]);

      const visual = computeCheckpointCountdownState(
        snapshot,
        enabled,
        getNow()
      );
      if (!visual.visible) {
        return null;
      }

      const displayedSeconds =
        tickState.deadlineAt === (snapshot?.deadlineAt ?? null)
          ? tickState.seconds
          : visual.remainingSeconds;

      const formattedTime = formatCheckpointCountdownTime(
        displayedSeconds,
        formatNumber
      );

      return (
        <div
          data-testid="checkpoint-auto-continue-countdown"
          className="shrink-0 rounded-[13px] bg-[#F5F6FC] dark:bg-[#141826] border border-slate-200/80 dark:border-[#282F45] px-3 py-2 flex flex-col gap-1.5"
        >
          {visual.isResuming ? (
            <div
              data-testid="checkpoint-auto-continue-resuming"
              className="flex items-center justify-center gap-1.5 text-[11.5px] font-bold text-[#5B4AF4] dark:text-[#A394FF]"
            >
              <span
                aria-hidden="true"
                className="material-symbols-outlined text-[15px] animate-pulse"
              >
                play_circle
              </span>
              <span>{resumingLabel}</span>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11.5px] font-bold text-slate-600 dark:text-[#B8C0D6] flex items-center gap-1.5 min-w-0 truncate">
                <span
                  aria-hidden="true"
                  className="material-symbols-outlined text-[15px] text-[#5B4AF4] dark:text-[#A394FF] shrink-0"
                >
                  timer
                </span>
                <span className="truncate">{label}</span>
              </span>
              <span
                data-testid="checkpoint-auto-continue-time"
                dir="ltr"
                className="text-[12px] font-extrabold text-[#5B4AF4] dark:text-[#A394FF] tabular-nums shrink-0"
              >
                {formattedTime}
              </span>
            </div>
          )}

          <div className="w-full h-1 bg-slate-200/80 dark:bg-[#23293F] rounded-full overflow-hidden">
            <div
              ref={setBarRef}
              data-testid="checkpoint-auto-continue-bar"
              style={{ transform: `scaleX(${visual.ratio})` }}
              className={`h-full w-full rounded-full ${originClass} will-change-transform ${
                visual.isResuming
                  ? "bg-[#6D5DFB] opacity-75 animate-pulse"
                  : "bg-gradient-to-r from-[#6E5EFB] to-[#5E4CF2]"
              }`}
            />
          </div>
        </div>
      );
    }
  );

CheckpointAutoContinueCountdown.displayName =
  "CheckpointAutoContinueCountdown";
