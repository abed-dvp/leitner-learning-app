import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderToString } from "react-dom/server";
import {
  QuickReviewCountdownBar,
  QuickReviewProgressStore,
  startForegroundCountdown,
} from "./QuickReviewCountdownBar";

describe("QuickReviewProgressStore & QuickReviewCountdownBar", () => {
  it("updates both header and banner bar transforms directly via scaleX without React re-renders", () => {
    const store = new QuickReviewProgressStore();
    const headerEl = { style: { transform: "" } } as unknown as HTMLDivElement;
    const bannerEl = { style: { transform: "" } } as unknown as HTMLDivElement;

    const unsubHeader = store.subscribeElement(headerEl);
    const unsubBanner = store.subscribeElement(bannerEl);

    expect(headerEl.style.transform).toBe("scaleX(1)");
    expect(bannerEl.style.transform).toBe("scaleX(1)");

    store.setRatio(0.625);
    expect(headerEl.style.transform).toBe("scaleX(0.625)");
    expect(bannerEl.style.transform).toBe("scaleX(0.625)");

    // Clamps out-of-range ratios cleanly
    store.setRatio(-0.2);
    expect(headerEl.style.transform).toBe("scaleX(0)");
    expect(bannerEl.style.transform).toBe("scaleX(0)");

    store.setRatio(1.4);
    expect(headerEl.style.transform).toBe("scaleX(1)");
    expect(bannerEl.style.transform).toBe("scaleX(1)");

    unsubHeader();
    store.setRatio(0.5);
    expect(headerEl.style.transform).toBe("scaleX(1)");
    expect(bannerEl.style.transform).toBe("scaleX(0.5)");

    unsubBanner();
  });

  it("renders GPU-composited scaleX bars without conflicting transition-all duration-100 and respects RTL/LTR origin", () => {
    const store = new QuickReviewProgressStore();

    const rtlHeaderHtml = renderToString(
      <QuickReviewCountdownBar
        store={store}
        variant="header"
        isAudioPlaying={false}
        isRTL={true}
        title="Countdown"
      />
    );
    expect(rtlHeaderHtml).toContain("origin-right");
    expect(rtlHeaderHtml).toContain("will-change-transform");
    expect(rtlHeaderHtml).not.toContain("transition-all");
    expect(rtlHeaderHtml).not.toContain("duration-100");
    expect(rtlHeaderHtml).toContain("bg-[#635BFF]");

    const ltrBannerHtml = renderToString(
      <QuickReviewCountdownBar
        store={store}
        variant="banner"
        isAudioPlaying={false}
        isRTL={false}
      />
    );
    expect(ltrBannerHtml).toContain("origin-left");
    expect(ltrBannerHtml).toContain("will-change-transform");
    expect(ltrBannerHtml).not.toContain("transition-all");
    expect(ltrBannerHtml).not.toContain("duration-100");
    expect(ltrBannerHtml).toContain("from-[#6E5EFB]");

    const audioPlayingHtml = renderToString(
      <QuickReviewCountdownBar
        store={store}
        variant="banner"
        isAudioPlaying={true}
        isRTL={true}
      />
    );
    expect(audioPlayingHtml).toContain("animate-pulse");
    expect(audioPlayingHtml).toContain("bg-[#6D5DFB]");
  });
});

describe("startForegroundCountdown", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("tracks actual elapsed time with performance.now() under CPU delay and fires completion exactly once", () => {
    let nowMs = 1000;
    let nextRafId = 1;
    const rafQueue = new Map<number, () => void>();
    const ratios: number[] = [];
    const onComplete = vi.fn();

    const handle = startForegroundCountdown({
      totalDurationMs: 8000,
      initialRemainingMs: 8000,
      onProgressRatio: (ratio) => ratios.push(ratio),
      onComplete,
      deps: {
        now: () => nowMs,
        requestFrame: (cb) => {
          const id = nextRafId++;
          rafQueue.set(id, cb);
          return id;
        },
        cancelFrame: (id) => {
          rafQueue.delete(id);
        },
        getVisibilityState: () => "visible",
      },
    });

    expect(ratios[0]).toBe(1);

    // Simulate a 350ms CPU hiccup: elapsed is 350ms (NOT a fixed 100ms decrement)
    nowMs += 350;
    const firstFrame = Array.from(rafQueue.values())[0];
    rafQueue.clear();
    firstFrame();
    expect(ratios[ratios.length - 1]).toBeCloseTo(7650 / 8000, 6);

    // Jump past end of 8000ms duration
    nowMs = 9000;
    const secondFrame = Array.from(rafQueue.values())[0];
    rafQueue.clear();
    secondFrame();

    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(handle.hasCompleted()).toBe(true);
    expect(ratios[ratios.length - 1]).toBe(0);

    // Fallback timeout must not fire a second completion
    vi.advanceTimersByTime(10000);
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it("preserves exact remaining time across Pause and Resume", () => {
    let nowMs = 5000;
    const rafQueue = new Map<number, () => void>();
    let nextRafId = 1;
    const onComplete = vi.fn();
    let latestRatio = 1;

    const firstRun = startForegroundCountdown({
      totalDurationMs: 8000,
      initialRemainingMs: 8000,
      onProgressRatio: (r) => {
        latestRatio = r;
      },
      onComplete,
      deps: {
        now: () => nowMs,
        requestFrame: (cb) => {
          const id = nextRafId++;
          rafQueue.set(id, cb);
          return id;
        },
        cancelFrame: (id) => {
          rafQueue.delete(id);
        },
        getVisibilityState: () => "visible",
      },
    });

    // Advance 2340ms then pause
    nowMs += 2340;
    const preservedRemainingMs = firstRun.stop();
    expect(preservedRemainingMs).toBe(5660);
    expect(latestRatio).toBeCloseTo(5660 / 8000, 6);
    expect(onComplete).not.toHaveBeenCalled();

    // Stay paused for 15 seconds
    nowMs += 15000;
    vi.advanceTimersByTime(15000);
    expect(onComplete).not.toHaveBeenCalled();

    // Resume with preserved 5660ms
    rafQueue.clear();
    startForegroundCountdown({
      totalDurationMs: 8000,
      initialRemainingMs: preservedRemainingMs,
      onProgressRatio: (r) => {
        latestRatio = r;
      },
      onComplete,
      deps: {
        now: () => nowMs,
        requestFrame: (cb) => {
          const id = nextRafId++;
          rafQueue.set(id, cb);
          return id;
        },
        cancelFrame: (id) => {
          rafQueue.delete(id);
        },
        getVisibilityState: () => "visible",
      },
    });

    expect(latestRatio).toBeCloseTo(5660 / 8000, 6);

    // Advance 5659ms -> not completed yet
    nowMs += 5659;
    vi.advanceTimersByTime(5659);
    expect(onComplete).not.toHaveBeenCalled();

    // Advance final 1ms -> completes once
    nowMs += 1;
    vi.advanceTimersByTime(1);
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it("ignores stale/cancelled timers after manual Next/Previous navigation", () => {
    let nowMs = 0;
    let isStale = false;
    const rafQueue = new Map<number, () => void>();
    let nextRafId = 1;
    const onComplete = vi.fn();

    const handle = startForegroundCountdown({
      totalDurationMs: 4000,
      initialRemainingMs: 4000,
      isStale: () => isStale,
      onProgressRatio: () => {},
      onComplete,
      deps: {
        now: () => nowMs,
        requestFrame: (cb) => {
          const id = nextRafId++;
          rafQueue.set(id, cb);
          return id;
        },
        cancelFrame: (id) => {
          rafQueue.delete(id);
        },
        getVisibilityState: () => "visible",
      },
    });

    // User manually navigates to next card
    isStale = true;
    handle.stop();

    nowMs = 10000;
    vi.advanceTimersByTime(10000);
    expect(onComplete).not.toHaveBeenCalled();
  });

  it("completes via fallback timeout when page is hidden and rAF does not run", () => {
    let nowMs = 0;
    let visibility: DocumentVisibilityState = "hidden";
    const rafMock = vi.fn(() => 1);
    const onComplete = vi.fn();

    startForegroundCountdown({
      totalDurationMs: 3000,
      initialRemainingMs: 3000,
      onProgressRatio: () => {},
      onComplete,
      deps: {
        now: () => nowMs,
        requestFrame: rafMock,
        cancelFrame: () => {},
        getVisibilityState: () => visibility,
      },
    });

    // rAF must not even be scheduled while hidden
    expect(rafMock).not.toHaveBeenCalled();

    nowMs = 3000;
    vi.advanceTimersByTime(3000);
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it("handles 8 consecutive Pause/Resume cycles preserving exact remaining time and smooth scaleX progress without duplicate completion", () => {
    let nowMs = 10000;
    let nextRafId = 1;
    const rafQueue = new Map<number, () => void>();
    const store = new QuickReviewProgressStore();
    const bannerEl = { style: { transform: "" } } as unknown as HTMLDivElement;
    const unsub = store.subscribeElement(bannerEl);
    const onComplete = vi.fn();

    let remainingMs = 8000;
    const totalMs = 8000;

    for (let cycle = 1; cycle <= 8; cycle++) {
      const handle = startForegroundCountdown({
        totalDurationMs: totalMs,
        initialRemainingMs: remainingMs,
        onProgressRatio: (ratio, left) => {
          remainingMs = left;
          store.setRatio(ratio);
        },
        onComplete,
        deps: {
          now: () => nowMs,
          requestFrame: (cb) => {
            const id = nextRafId++;
            rafQueue.set(id, cb);
            return id;
          },
          cancelFrame: (id) => {
            rafQueue.delete(id);
          },
          getVisibilityState: () => "visible",
        },
      });

      // Run 500ms in active playback, paint a frame, then pause
      nowMs += 500;
      const frame = Array.from(rafQueue.values())[0];
      rafQueue.clear();
      frame?.();
      expect(bannerEl.style.transform).toBe(
        `scaleX(${(totalMs - cycle * 500) / totalMs})`
      );

      remainingMs = handle.stop();
      expect(remainingMs).toBe(totalMs - cycle * 500);
      expect(rafQueue.size).toBe(0);
      expect(onComplete).not.toHaveBeenCalled();

      // Stay paused for 5 seconds; neither rAF nor fallback timer may advance or complete
      nowMs += 5000;
      vi.advanceTimersByTime(5000);
      expect(onComplete).not.toHaveBeenCalled();
    }

    // 4000ms elapsed across 8 cycles -> exactly 4000ms remaining
    expect(remainingMs).toBe(4000);

    // Final resume runs remaining 4000ms and fires completion exactly once
    startForegroundCountdown({
      totalDurationMs: totalMs,
      initialRemainingMs: remainingMs,
      onProgressRatio: (ratio, left) => {
        remainingMs = left;
        store.setRatio(ratio);
      },
      onComplete,
      deps: {
        now: () => nowMs,
        requestFrame: (cb) => {
          const id = nextRafId++;
          rafQueue.set(id, cb);
          return id;
        },
        cancelFrame: (id) => {
          rafQueue.delete(id);
        },
        getVisibilityState: () => "visible",
      },
    });

    nowMs += 3999;
    vi.advanceTimersByTime(3999);
    expect(onComplete).not.toHaveBeenCalled();

    nowMs += 1;
    vi.advanceTimersByTime(1);
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(bannerEl.style.transform).toBe("scaleX(0)");

    unsub();
  });

  it("keeps foreground countdown stopped while editor is open and resumes from remaining time after closing", () => {
    let nowMs = 2000;
    const rafQueue = new Map<number, () => void>();
    let nextRafId = 1;
    const onComplete = vi.fn();

    let isPlaying = true;
    let isEditModalOpen = false;
    let reviewState: "AUDIO_PLAYING" | "CARD_COUNTDOWN" = "CARD_COUNTDOWN";
    let remainingMs = 6000;

    const isTickActive = () =>
      isPlaying && !isEditModalOpen && reviewState !== "AUDIO_PLAYING";

    expect(isTickActive()).toBe(true);
    const activeRun = startForegroundCountdown({
      totalDurationMs: 6000,
      initialRemainingMs: remainingMs,
      onProgressRatio: (_r, left) => {
        remainingMs = left;
      },
      onComplete,
      deps: {
        now: () => nowMs,
        requestFrame: (cb) => {
          const id = nextRafId++;
          rafQueue.set(id, cb);
          return id;
        },
        cancelFrame: (id) => {
          rafQueue.delete(id);
        },
        getVisibilityState: () => "visible",
      },
    });

    // Advance 1800ms, then open editor (simulating interruption even if reviewState had been AUDIO_PLAYING)
    nowMs += 1800;
    remainingMs = activeRun.stop();
    isPlaying = false;
    isEditModalOpen = true;
    reviewState = "CARD_COUNTDOWN"; // handleOpenEdit clears AUDIO_PLAYING to CARD_COUNTDOWN
    expect(isTickActive()).toBe(false);
    expect(remainingMs).toBe(4200);

    // Even if user edits for 20 seconds, countdown never runs
    nowMs += 20000;
    vi.advanceTimersByTime(20000);
    expect(onComplete).not.toHaveBeenCalled();

    // Closing editor keeps playback paused until user clicks Play
    isEditModalOpen = false;
    expect(isTickActive()).toBe(false);

    // Clicking Play resumes cleanly from exact 4200ms remaining
    isPlaying = true;
    expect(isTickActive()).toBe(true);

    startForegroundCountdown({
      totalDurationMs: 6000,
      initialRemainingMs: remainingMs,
      onProgressRatio: (_r, left) => {
        remainingMs = left;
      },
      onComplete,
      deps: {
        now: () => nowMs,
        requestFrame: (cb) => {
          const id = nextRafId++;
          rafQueue.set(id, cb);
          return id;
        },
        cancelFrame: (id) => {
          rafQueue.delete(id);
        },
        getVisibilityState: () => "visible",
      },
    });

    nowMs += 4200;
    vi.advanceTimersByTime(4200);
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});

