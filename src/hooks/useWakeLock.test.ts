import { describe, it, expect, beforeEach } from "vitest";
import {
  createWakeLockController,
  getWakeLockDiagnostics,
  clearWakeLockDiagnostics,
  resolveSessionWakeLockEnabled,
  type WakeLockEnv,
  type WakeLockSentinelLike,
} from "./useWakeLock";

class MockWakeLockSentinel implements WakeLockSentinelLike {
  public released = false;
  public releaseCallCount = 0;
  private releaseListeners = new Set<() => void>();

  addEventListener(type: "release", listener: () => void): void {
    if (type === "release") {
      this.releaseListeners.add(listener);
    }
  }

  removeEventListener(type: "release", listener: () => void): void {
    if (type === "release") {
      this.releaseListeners.delete(listener);
    }
  }

  async release(): Promise<void> {
    this.releaseCallCount += 1;
    if (this.released) return;
    this.released = true;
    for (const listener of [...this.releaseListeners]) {
      listener();
    }
  }

  /** Simulates an OS/browser unexpected release event */
  emitUnexpectedRelease(): void {
    if (this.released) return;
    this.released = true;
    for (const listener of [...this.releaseListeners]) {
      listener();
    }
  }
}

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (err: unknown) => void;
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function flushMicrotasks(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

function createFakeWakeLockHarness() {
  let supported = true;
  let visibilityState: "visible" | "hidden" = "visible";
  let hasFocus = true;
  let nowMs = 10_000;

  let nextTimerId = 1;
  const timers = new Map<number, { fn: () => void; dueAt: number }>();

  const docListeners = new Map<string, Set<EventListener>>();
  const winListeners = new Map<string, Set<EventListener>>();

  let requestHandler: () => Promise<WakeLockSentinelLike> = async () =>
    new MockWakeLockSentinel();
  let requestCount = 0;
  const createdSentinels: MockWakeLockSentinel[] = [];

  const env: WakeLockEnv = {
    isSupported: () => supported,
    requestScreenWakeLock: () => {
      requestCount += 1;
      return requestHandler();
    },
    getVisibilityState: () => visibilityState,
    hasDocumentFocus: () => hasFocus,
    addDocumentListener: (type, listener) => {
      if (!docListeners.has(type)) docListeners.set(type, new Set());
      docListeners.get(type)!.add(listener);
    },
    removeDocumentListener: (type, listener) => {
      docListeners.get(type)?.delete(listener);
    },
    addWindowListener: (type, listener) => {
      if (!winListeners.has(type)) winListeners.set(type, new Set());
      winListeners.get(type)!.add(listener);
    },
    removeWindowListener: (type, listener) => {
      winListeners.get(type)?.delete(listener);
    },
    setTimer: (fn, ms) => {
      const id = nextTimerId++;
      timers.set(id, { fn, dueAt: nowMs + ms });
      return id as unknown as ReturnType<typeof setTimeout>;
    },
    clearTimer: (id) => {
      timers.delete(id as unknown as number);
    },
    now: () => nowMs,
  };

  const emitDoc = (type: string) => {
    for (const fn of [...(docListeners.get(type) ?? [])]) {
      fn({ type } as Event);
    }
  };

  const emitWin = (type: string) => {
    for (const fn of [...(winListeners.get(type) ?? [])]) {
      fn({ type } as Event);
    }
  };

  const advanceTime = async (ms: number) => {
    nowMs += ms;
    const dueIds: number[] = [];
    for (const [id, entry] of timers.entries()) {
      if (entry.dueAt <= nowMs) {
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

  const setRequestImpl = (fn: () => Promise<WakeLockSentinelLike>) => {
    requestHandler = fn;
  };

  const useAutoMockSentinels = () => {
    requestHandler = async () => {
      const s = new MockWakeLockSentinel();
      createdSentinels.push(s);
      return s;
    };
  };

  useAutoMockSentinels();

  return {
    env,
    createdSentinels,
    getRequestCount: () => requestCount,
    getPendingTimerCount: () => timers.size,
    getDocListenerCount: (type: string) => docListeners.get(type)?.size ?? 0,
    getWinListenerCount: (type: string) => winListeners.get(type)?.size ?? 0,
    setSupported: (val: boolean) => {
      supported = val;
    },
    setVisibility: (val: "visible" | "hidden") => {
      visibilityState = val;
    },
    setFocus: (val: boolean) => {
      hasFocus = val;
    },
    setRequestImpl,
    useAutoMockSentinels,
    emitDoc,
    emitWin,
    advanceTime,
  };
}

describe("useWakeLock controller & lifecycle regressions", () => {
  beforeEach(() => {
    clearWakeLockDiagnostics();
  });

  it("1. acquires initial Wake Lock when enabled and records diagnostics", async () => {
    const h = createFakeWakeLockHarness();
    const controller = createWakeLockController({
      env: h.env,
      getContext: () => "playing",
    });

    controller.setEnabled(true);
    await flushMicrotasks();

    expect(h.getRequestCount()).toBe(1);
    expect(controller.isActive()).toBe(true);
    expect(h.getDocListenerCount("visibilitychange")).toBe(1);
    expect(h.getDocListenerCount("pointerdown")).toBe(1);
    expect(h.getWinListenerCount("focus")).toBe(1);
    expect(h.getWinListenerCount("pageshow")).toBe(1);

    const events = getWakeLockDiagnostics().map((e) => e.event);
    expect(events).toEqual(["request_attempt", "request_success"]);
    expect(getWakeLockDiagnostics()[1].context).toBe("playing");

    controller.destroy();
  });

  it("2. recovers from failed initial requests via focus, pageshow, and user gestures", async () => {
    const h = createFakeWakeLockHarness();
    let shouldFail = true;
    h.setRequestImpl(async () => {
      if (shouldFail) {
        const err = new Error("Document is not active");
        err.name = "NotAllowedError";
        throw err;
      }
      const s = new MockWakeLockSentinel();
      h.createdSentinels.push(s);
      return s;
    });

    const controller = createWakeLockController({ env: h.env });
    controller.setEnabled(true);
    await flushMicrotasks();

    expect(h.getRequestCount()).toBe(1);
    expect(controller.isActive()).toBe(false);
    expect(
      getWakeLockDiagnostics().some(
        (d) => d.event === "request_error" && d.errorName === "NotAllowedError"
      )
    ).toBe(true);

    // App regains focus -> recovers immediately without requiring settings toggle
    shouldFail = false;
    h.emitWin("focus");
    await flushMicrotasks();

    expect(h.getRequestCount()).toBe(2);
    expect(controller.isActive()).toBe(true);

    // Simulate another failed initial mount, then recovery via Play user gesture
    controller.setEnabled(false);
    await flushMicrotasks();
    shouldFail = true;
    controller.setEnabled(true);
    await flushMicrotasks();
    expect(controller.isActive()).toBe(false);

    shouldFail = false;
    const recovered = await controller.recover("play");
    expect(recovered).toBe(true);
    expect(controller.isActive()).toBe(true);

    controller.destroy();
  });

  it("3. automatically recovers from unexpected sentinel release while visible and ignores hidden releases", async () => {
    const h = createFakeWakeLockHarness();
    const controller = createWakeLockController({
      env: h.env,
      unexpectedReleaseRetryDelayMs: 300,
    });

    controller.setEnabled(true);
    await flushMicrotasks();
    expect(controller.isActive()).toBe(true);
    const firstSentinel = h.createdSentinels[0];

    // OS unexpectedly drops the sentinel while app is still visible
    firstSentinel.emitUnexpectedRelease();
    expect(controller.isActive()).toBe(false);
    expect(h.getPendingTimerCount()).toBe(1);

    // After retry delay, controller reacquires a fresh sentinel
    await h.advanceTime(300);
    expect(h.getRequestCount()).toBe(2);
    expect(controller.isActive()).toBe(true);

    const releaseDiag = getWakeLockDiagnostics().find(
      (d) => d.event === "sentinel_released"
    );
    expect(releaseDiag?.intentional).toBe(false);

    // If document is hidden when sentinel drops, do NOT schedule background retry
    h.setVisibility("hidden");
    const secondSentinel = h.createdSentinels[1];
    secondSentinel.emitUnexpectedRelease();
    expect(h.getPendingTimerCount()).toBe(0);
    await h.advanceTime(1000);
    expect(h.getRequestCount()).toBe(2);

    controller.destroy();
  });

  it("4. prevents duplicate concurrent requests and leaked sentinels", async () => {
    const h = createFakeWakeLockHarness();
    const pending = createDeferred<WakeLockSentinelLike>();
    h.setRequestImpl(() => pending.promise);

    const controller = createWakeLockController({ env: h.env });
    controller.setEnabled(true);

    // Overlapping triggers while first request is still pending
    const p1 = controller.recover("play");
    const p2 = controller.recover("focus");
    h.emitWin("focus");
    h.emitWin("pageshow");
    h.emitDoc("pointerdown");

    expect(h.getRequestCount()).toBe(1);

    const sentinel = new MockWakeLockSentinel();
    pending.resolve(sentinel);
    const [r1, r2] = await Promise.all([p1, p2]);
    await flushMicrotasks();

    expect(r1).toBe(true);
    expect(r2).toBe(true);
    expect(controller.isActive()).toBe(true);
    expect(sentinel.releaseCallCount).toBe(0);

    controller.destroy();
  });

  it("5. restores Wake Lock on visibilitychange, window.focus, and pageshow, and cancels timers when hidden", async () => {
    const h = createFakeWakeLockHarness();
    const controller = createWakeLockController({
      env: h.env,
      unexpectedReleaseRetryDelayMs: 300,
    });

    controller.setEnabled(true);
    await flushMicrotasks();
    expect(h.getRequestCount()).toBe(1);

    // Unexpected release schedules a retry timer, then screen hides before timer fires
    h.createdSentinels[0].emitUnexpectedRelease();
    expect(h.getPendingTimerCount()).toBe(1);

    h.setVisibility("hidden");
    h.emitDoc("visibilitychange");
    expect(h.getPendingTimerCount()).toBe(0);

    // Return to foreground -> visibilitychange immediately reacquires
    h.setVisibility("visible");
    h.emitDoc("visibilitychange");
    await flushMicrotasks();
    expect(h.getRequestCount()).toBe(2);
    expect(controller.isActive()).toBe(true);

    // Drop again while hidden, then restore via pageshow
    h.setVisibility("hidden");
    h.createdSentinels[1].emitUnexpectedRelease();
    h.setVisibility("visible");
    h.emitWin("pageshow");
    await flushMicrotasks();
    expect(h.getRequestCount()).toBe(3);
    expect(controller.isActive()).toBe(true);

    controller.destroy();
  });

  it("6. handles rapid enable/disable toggles without stale requests restoring Wake Lock", async () => {
    const h = createFakeWakeLockHarness();
    const d1 = createDeferred<WakeLockSentinelLike>();
    const d2 = createDeferred<WakeLockSentinelLike>();
    let call = 0;
    h.setRequestImpl(() => {
      call += 1;
      return call === 1 ? d1.promise : d2.promise;
    });

    const controller = createWakeLockController({ env: h.env });
    controller.setEnabled(true); // starts request 1
    controller.setEnabled(false); // disables
    controller.setEnabled(true); // starts request 2
    controller.setEnabled(false); // ends disabled

    const s1 = new MockWakeLockSentinel();
    const s2 = new MockWakeLockSentinel();
    d1.resolve(s1);
    d2.resolve(s2);
    await flushMicrotasks();

    // Both stale sentinels must be immediately released; Wake Lock must stay inactive
    expect(s1.released).toBe(true);
    expect(s1.releaseCallCount).toBe(1);
    expect(s2.released).toBe(true);
    expect(s2.releaseCallCount).toBe(1);
    expect(controller.isActive()).toBe(false);

    controller.destroy();
  });

  it("7. cleans up listeners, timers, and late-resolving sentinels on unmount (destroy)", async () => {
    const h = createFakeWakeLockHarness();
    const pending = createDeferred<WakeLockSentinelLike>();
    h.setRequestImpl(() => pending.promise);

    const controller = createWakeLockController({ env: h.env });
    controller.setEnabled(true);
    expect(h.getDocListenerCount("visibilitychange")).toBe(1);
    expect(h.getWinListenerCount("focus")).toBe(1);

    // Unmount while navigator.wakeLock.request() is still pending
    controller.destroy();
    expect(h.getDocListenerCount("visibilitychange")).toBe(0);
    expect(h.getDocListenerCount("pointerdown")).toBe(0);
    expect(h.getWinListenerCount("focus")).toBe(0);
    expect(h.getWinListenerCount("pageshow")).toBe(0);

    const lateSentinel = new MockWakeLockSentinel();
    pending.resolve(lateSentinel);
    await flushMicrotasks();

    expect(lateSentinel.released).toBe(true);
    expect(lateSentinel.releaseCallCount).toBe(1);
    expect(controller.isActive()).toBe(false);
  });

  it("8. gates Quick Review Wake Lock until preferences load and releases cleanly on completion/disable", async () => {
    // Premature acquisition while loading must be blocked even if keepScreenAwake were true
    expect(
      resolveSessionWakeLockEnabled({
        loading: true,
        isCompleted: false,
        hasSession: false,
        keepScreenAwake: true,
      })
    ).toBe(false);
    expect(
      resolveSessionWakeLockEnabled({
        loading: true,
        isCompleted: false,
        hasSession: true,
        keepScreenAwake: true,
      })
    ).toBe(false);

    // Active session with keepScreenAwake enabled -> hold Wake Lock
    expect(
      resolveSessionWakeLockEnabled({
        loading: false,
        isCompleted: false,
        hasSession: true,
        keepScreenAwake: true,
      })
    ).toBe(true);

    // Completed session -> release Wake Lock
    expect(
      resolveSessionWakeLockEnabled({
        loading: false,
        isCompleted: true,
        hasSession: true,
        keepScreenAwake: true,
      })
    ).toBe(false);

    // Setting disabled -> release Wake Lock
    expect(
      resolveSessionWakeLockEnabled({
        loading: false,
        isCompleted: false,
        hasSession: true,
        keepScreenAwake: false,
      })
    ).toBe(false);

    // Intentional disable must NOT schedule unexpected-release auto-retry
    const h = createFakeWakeLockHarness();
    const controller = createWakeLockController({ env: h.env });
    controller.setEnabled(true);
    await flushMicrotasks();
    expect(controller.isActive()).toBe(true);

    controller.setEnabled(false);
    await flushMicrotasks();
    expect(controller.isActive()).toBe(false);
    expect(h.createdSentinels[0].released).toBe(true);
    expect(h.getPendingTimerCount()).toBe(0);

    const releaseDiag = getWakeLockDiagnostics().find(
      (d) => d.event === "sentinel_released"
    );
    expect(releaseDiag?.intentional).toBe(true);

    await h.advanceTime(5_000);
    expect(h.getRequestCount()).toBe(1);

    controller.destroy();
  });

  it("9. prevents infinite retry loops after NotAllowedError / repeated OS drops and bounds diagnostic buffer", async () => {
    const h = createFakeWakeLockHarness();

    // Part A: Repeated NotAllowedError under OS restriction (e.g. Battery Saver)
    h.setRequestImpl(async () => {
      const err = new Error("Battery Saver restricted wake lock");
      err.name = "NotAllowedError";
      throw err;
    });

    const controller = createWakeLockController({
      env: h.env,
      notAllowedGestureCooldownMs: 5_000,
      maxAutoReacquireAttempts: 2,
      autoReacquireWindowMs: 30_000,
      unexpectedReleaseRetryDelayMs: 300,
    });

    controller.setEnabled(true);
    await flushMicrotasks();
    expect(h.getRequestCount()).toBe(1);

    // First user gesture after mount failure is allowed once
    h.emitDoc("pointerdown");
    await flushMicrotasks();
    expect(h.getRequestCount()).toBe(2);

    // Rapid subsequent taps within 5s cooldown must be skipped
    for (let i = 0; i < 10; i++) {
      h.emitDoc("pointerdown");
      await controller.recover("play");
    }
    await flushMicrotasks();
    expect(h.getRequestCount()).toBe(2);
    expect(
      getWakeLockDiagnostics().some(
        (d) =>
          d.event === "reacquire_skipped" && d.reason === "not_allowed_cooldown"
      )
    ).toBe(true);

    // After 5s cooldown elapses, one more user gesture attempt is permitted
    await h.advanceTime(5_001);
    h.emitDoc("pointerdown");
    await flushMicrotasks();
    expect(h.getRequestCount()).toBe(3);

    controller.destroy();

    // Part B: Cap repeated unexpected OS releases within 30s window
    const h2 = createFakeWakeLockHarness();
    const controller2 = createWakeLockController({
      env: h2.env,
      maxAutoReacquireAttempts: 2,
      autoReacquireWindowMs: 30_000,
      unexpectedReleaseRetryDelayMs: 300,
    });

    controller2.setEnabled(true);
    await flushMicrotasks();
    expect(h2.getRequestCount()).toBe(1);

    // Drop #1 -> auto-reacquires (attempt 1 of 2)
    h2.createdSentinels[0].emitUnexpectedRelease();
    await h2.advanceTime(300);
    expect(h2.getRequestCount()).toBe(2);

    // Drop #2 -> auto-reacquires (attempt 2 of 2)
    h2.createdSentinels[1].emitUnexpectedRelease();
    await h2.advanceTime(300);
    expect(h2.getRequestCount()).toBe(3);

    // Drop #3 within 30s window -> auto-retry skipped (limit reached)
    h2.createdSentinels[2].emitUnexpectedRelease();
    await h2.advanceTime(1_000);
    expect(h2.getRequestCount()).toBe(3);
    expect(
      getWakeLockDiagnostics().some(
        (d) => d.event === "reacquire_skipped" && d.reason === "auto_retry_limit"
      )
    ).toBe(true);

    // Diagnostics ring buffer never exceeds 50 entries even under heavy event volume
    for (let i = 0; i < 80; i++) {
      h2.emitWin("focus");
    }
    expect(getWakeLockDiagnostics().length).toBeLessThanOrEqual(50);

    controller2.destroy();
  });
});
