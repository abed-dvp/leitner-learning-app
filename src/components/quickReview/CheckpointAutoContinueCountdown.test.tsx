import React from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import {
  CheckpointAutoContinueCountdown,
  computeCheckpointCountdownState,
  formatCheckpointCountdownTime,
} from "./CheckpointAutoContinueCountdown";
import { QuickReviewCheckpointPanel } from "./QuickReviewCheckpointPanel";
import {
  createCheckpointAutoContinueController,
  shouldEnableCheckpointAutoContinue,
  type CheckpointAutoContinueEnv,
} from "../../utils/checkpointAutoContinue";
import { fa } from "../../locales/fa";
import { formatDigits } from "../../locales";

function createTestEnv() {
  let nowMs = 50_000;
  let nextId = 1;
  const timers = new Map<number, { fn: () => void; dueAt: number }>();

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
    addVisibilityListener: () => {},
    removeVisibilityListener: () => {},
    addFocusListener: () => {},
    removeFocusListener: () => {},
  };

  const advance = async (ms: number) => {
    nowMs += ms;
    for (const [id, entry] of [...timers.entries()]) {
      if (entry.dueAt <= nowMs) {
        timers.delete(id);
        entry.fn();
      }
    }
    await new Promise((resolve) => setImmediate(resolve));
  };

  return {
    env,
    advance,
    getNow: () => nowMs,
    jumpClock: (ms: number) => {
      nowMs += ms;
    },
  };
}

describe("CheckpointAutoContinueCountdown & QuickReviewCheckpointPanel placement", () => {
  it("formats MM:SS cleanly in both Persian and Latin numerals", () => {
    const faFmt = (n: number) => formatDigits(n, "fa");
    const enFmt = (n: number) => formatDigits(n, "en");

    expect(formatCheckpointCountdownTime(60, faFmt)).toBe("۰۱:۰۰");
    expect(formatCheckpointCountdownTime(9, faFmt)).toBe("۰۰:۰۹");
    expect(formatCheckpointCountdownTime(0, faFmt)).toBe("۰۰:۰۰");

    expect(formatCheckpointCountdownTime(60, enFmt)).toBe("01:00");
    expect(formatCheckpointCountdownTime(45, enFmt)).toBe("00:45");
    expect(formatCheckpointCountdownTime(0, enFmt)).toBe("00:00");
  });

  it("places countdown directly below heading/progress and ABOVE the three checkpoint actions and card list", () => {
    const h = createTestEnv();
    const controller = createCheckpointAutoContinueController({
      env: h.env,
      playWarningAndWait: async () => true,
      onAutoContinue: vi.fn(),
    });
    controller.start();

    const html = renderToStaticMarkup(
      <QuickReviewCheckpointPanel
        t={fa}
        isRTL={true}
        formatNumber={(n) => formatDigits(n, "fa")}
        completedUniqueCount={10}
        totalCards={50}
        repeatPassCount={0}
        lastRepeatCount={10}
        groupCards={[
          { id: "c1", label: "gehen", stars: 0 },
          { id: "c2", label: "kommen", stars: 1 },
        ]}
        selectedCardIds={[]}
        onToggleCard={vi.fn()}
        onSetCardStars={vi.fn()}
        onUserActivity={() => controller.resetInactivity()}
        autoContinueController={controller}
        autoContinueEnabled={true}
        onContinue={vi.fn()}
        onRepeatCurrentGroup={vi.fn()}
        onReviewSelected={vi.fn()}
      />
    );

    const headerIdx = html.indexOf('data-testid="checkpoint-header"');
    const countdownIdx = html.indexOf(
      'data-testid="checkpoint-auto-continue-countdown"'
    );
    const actionsIdx = html.indexOf('data-testid="checkpoint-actions"');
    const listIdx = html.indexOf('data-testid="checkpoint-group-list"');

    expect(headerIdx).toBeGreaterThan(-1);
    expect(countdownIdx).toBeGreaterThan(headerIdx);
    expect(actionsIdx).toBeGreaterThan(countdownIdx);
    expect(listIdx).toBeGreaterThan(actionsIdx);

    expect(html).toContain("ادامه خودکار");
    expect(html).toContain("۰۱:۰۰");
    expect(html).toContain("scaleX(1)");

    controller.destroy();
  });

  it("hides countdown when Auto-Continue is disabled or during manual Pause", () => {
    const h = createTestEnv();
    const controller = createCheckpointAutoContinueController({
      env: h.env,
      playWarningAndWait: async () => true,
      onAutoContinue: vi.fn(),
    });
    controller.start();

    // Disabled Auto-Continue
    const disabledHtml = renderToStaticMarkup(
      <CheckpointAutoContinueCountdown
        controller={controller}
        enabled={false}
        label={fa.quickReview.periodicPauseAutoContinueCountdownLabel}
        resumingLabel={fa.quickReview.periodicPauseAutoContinueResuming}
        formatNumber={(n) => formatDigits(n, "fa")}
        isRTL={true}
      />
    );
    expect(disabledHtml).toBe("");

    // Manual Pause (not at checkpoint -> eligibility is false and controller cancelled)
    const manualPauseEnabled = shouldEnableCheckpointAutoContinue({
      isCheckpointPaused: false,
      periodicPauseEnabled: true,
      autoContinueEnabled: true,
      isCompleted: false,
      isModalOpen: false,
    });
    expect(manualPauseEnabled).toBe(false);

    controller.cancel();
    const cancelledHtml = renderToStaticMarkup(
      <CheckpointAutoContinueCountdown
        controller={controller}
        enabled={true}
        label={fa.quickReview.periodicPauseAutoContinueCountdownLabel}
        resumingLabel={fa.quickReview.periodicPauseAutoContinueResuming}
        formatNumber={(n) => formatDigits(n, "fa")}
        isRTL={true}
      />
    );
    expect(cancelledHtml).toBe("");

    controller.destroy();
  });

  it("tracks remaining time from single controller deadline, resets to 01:00 on interaction, and shows resuming status at 00:00", async () => {
    const h = createTestEnv();
    let resolveWarning!: (ok: boolean) => void;
    const onAutoContinue = vi.fn();

    const controller = createCheckpointAutoContinueController({
      env: h.env,
      playWarningAndWait: () =>
        new Promise<boolean>((resolve) => {
          resolveWarning = resolve;
        }),
      onAutoContinue,
    });

    controller.start();
    const initialDeadline = controller.getDeadlineAt();

    // At t = 0: 01:00, ratio 1
    expect(
      computeCheckpointCountdownState(controller.getSnapshot(), true, h.getNow())
    ).toMatchObject({
      visible: true,
      isResuming: false,
      remainingSeconds: 60,
      ratio: 1,
    });

    // Simulate delayed timer / 25 seconds passing -> 00:35, ratio 35/60
    h.jumpClock(25_000);
    const midState = computeCheckpointCountdownState(
      controller.getSnapshot(),
      true,
      h.getNow()
    );
    expect(midState.remainingSeconds).toBe(35);
    expect(midState.ratio).toBeCloseTo(35 / 60, 5);

    const midHtml = renderToStaticMarkup(
      <CheckpointAutoContinueCountdown
        controller={controller}
        enabled={true}
        label={fa.quickReview.periodicPauseAutoContinueCountdownLabel}
        resumingLabel={fa.quickReview.periodicPauseAutoContinueResuming}
        formatNumber={(n) => formatDigits(n, "fa")}
        isRTL={true}
      />
    );
    expect(midHtml).toContain("۰۰:۳۵");

    // Meaningful checkpoint interaction (select card / star card) resets deadline to 01:00
    controller.resetInactivity();
    expect(controller.getDeadlineAt()).toBe(h.getNow() + 60_000);
    expect(controller.getDeadlineAt()).not.toBe(initialDeadline);

    const resetHtml = renderToStaticMarkup(
      <CheckpointAutoContinueCountdown
        controller={controller}
        enabled={true}
        label={fa.quickReview.periodicPauseAutoContinueCountdownLabel}
        resumingLabel={fa.quickReview.periodicPauseAutoContinueResuming}
        formatNumber={(n) => formatDigits(n, "fa")}
        isRTL={true}
      />
    );
    expect(resetHtml).toContain("۰۱:۰۰");
    expect(resetHtml).toContain("scaleX(1)");

    // Reach 00:00 -> warning sound begins -> displays brief "در حال ادامه مرور…" status
    await h.advance(60_000);
    const firingState = computeCheckpointCountdownState(
      controller.getSnapshot(),
      true,
      h.getNow()
    );
    expect(firingState.visible).toBe(true);
    expect(firingState.isResuming).toBe(true);
    expect(onAutoContinue).not.toHaveBeenCalled();

    const resumingHtml = renderToStaticMarkup(
      <CheckpointAutoContinueCountdown
        controller={controller}
        enabled={true}
        label={fa.quickReview.periodicPauseAutoContinueCountdownLabel}
        resumingLabel={fa.quickReview.periodicPauseAutoContinueResuming}
        formatNumber={(n) => formatDigits(n, "fa")}
        isRTL={true}
      />
    );
    expect(resumingHtml).toContain("در حال ادامه مرور…");

    // Warning finishes -> calls onAutoContinue and hides countdown
    resolveWarning(true);
    await new Promise((resolve) => setImmediate(resolve));
    expect(onAutoContinue).toHaveBeenCalledTimes(1);
    expect(
      computeCheckpointCountdownState(controller.getSnapshot(), true, h.getNow())
        .visible
    ).toBe(false);

    controller.destroy();
  });
});
