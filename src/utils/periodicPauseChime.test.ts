import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  PeriodicPauseChimePlayer,
  getPeriodicPauseCheckpointKey,
  shouldTriggerCheckpointChime,
} from "./periodicPauseChime";

describe("periodicPauseChime reliability & single-fire guard", () => {
  const originalWindow = globalThis.window;
  const originalAudio = globalThis.Audio;

  beforeEach(() => {
    PeriodicPauseChimePlayer.resetForTests();
  });

  afterEach(() => {
    PeriodicPauseChimePlayer.resetForTests();
    (globalThis as unknown as { window: unknown }).window = originalWindow;
    (globalThis as unknown as { Audio: unknown }).Audio = originalAudio;
  });

  it("enforces deterministic single-fire per checkpoint key without duplicate playback", () => {
    const key1 = getPeriodicPauseCheckpointKey(
      { completedUniqueCount: 10, repeatPassCount: 0 },
      1
    );
    const key1Repeat = getPeriodicPauseCheckpointKey(
      { completedUniqueCount: 10, repeatPassCount: 1 },
      1
    );
    const key2 = getPeriodicPauseCheckpointKey(
      { completedUniqueCount: 20, repeatPassCount: 0 },
      1
    );
    const key1Cycle2 = getPeriodicPauseCheckpointKey(
      { completedUniqueCount: 10, repeatPassCount: 0 },
      2
    );

    // First arrival -> plays once
    expect(
      shouldTriggerCheckpointChime({
        wasAlreadyPausedAtCheckpoint: false,
        lastPlayedCheckpointKey: null,
        nextCheckpointKey: key1,
        soundEnabled: true,
      })
    ).toBe(true);

    // Duplicate trigger for same checkpoint -> blocked
    expect(
      shouldTriggerCheckpointChime({
        wasAlreadyPausedAtCheckpoint: false,
        lastPlayedCheckpointKey: key1,
        nextCheckpointKey: key1,
        soundEnabled: true,
      })
    ).toBe(false);

    // Already paused at checkpoint -> blocked
    expect(
      shouldTriggerCheckpointChime({
        wasAlreadyPausedAtCheckpoint: true,
        lastPlayedCheckpointKey: null,
        nextCheckpointKey: key1,
        soundEnabled: true,
      })
    ).toBe(false);

    // Sound explicitly disabled -> blocked
    expect(
      shouldTriggerCheckpointChime({
        wasAlreadyPausedAtCheckpoint: false,
        lastPlayedCheckpointKey: null,
        nextCheckpointKey: key1,
        soundEnabled: false,
      })
    ).toBe(false);

    // After finishing a repeat pass on the same group -> plays once for new key
    expect(
      shouldTriggerCheckpointChime({
        wasAlreadyPausedAtCheckpoint: false,
        lastPlayedCheckpointKey: key1,
        nextCheckpointKey: key1Repeat,
        soundEnabled: true,
      })
    ).toBe(true);

    // Next group checkpoint -> plays once
    expect(
      shouldTriggerCheckpointChime({
        wasAlreadyPausedAtCheckpoint: false,
        lastPlayedCheckpointKey: key1Repeat,
        nextCheckpointKey: key2,
        soundEnabled: true,
      })
    ).toBe(true);

    // Next continuous loop cycle -> plays once
    expect(
      shouldTriggerCheckpointChime({
        wasAlreadyPausedAtCheckpoint: false,
        lastPlayedCheckpointKey: key1,
        nextCheckpointKey: key1Cycle2,
        soundEnabled: true,
      })
    ).toBe(true);
  });

  it("plays deterministically via persistent unlocked Web Audio AudioContext across multiple checkpoints", async () => {
    const oscStarts: number[] = [];
    let ctxCreateCount = 0;

    class FakeAudioContext {
      public state: AudioContextState = "suspended";
      public currentTime = 1.0;
      public destination = {};
      constructor() {
        ctxCreateCount += 1;
      }
      resume = vi.fn(async () => {
        this.state = "running";
      });
      close = vi.fn(async () => {
        this.state = "closed";
      });
      createBuffer = vi.fn(() => ({}));
      createBufferSource = vi.fn(() => ({
        buffer: null,
        connect: vi.fn(),
        start: vi.fn(),
      }));
      createOscillator = vi.fn(() => ({
        type: "sine",
        frequency: { setValueAtTime: vi.fn() },
        connect: vi.fn(),
        start: vi.fn((t: number) => oscStarts.push(t)),
        stop: vi.fn(),
        disconnect: vi.fn(),
      }));
      createGain = vi.fn(() => ({
        gain: {
          setValueAtTime: vi.fn(),
          linearRampToValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: vi.fn(),
        },
        connect: vi.fn(),
      }));
    }

    (globalThis as unknown as { window: unknown }).window = {
      AudioContext: FakeAudioContext,
    };
    (globalThis as unknown as { Audio: unknown }).Audio = undefined;

    PeriodicPauseChimePlayer.unlock();
    const played1 = await PeriodicPauseChimePlayer.play();
    const played2 = await PeriodicPauseChimePlayer.play();

    expect(played1).toBe(true);
    expect(played2).toBe(true);
    // Reuses a single persistent AudioContext instead of recreating suspended contexts
    expect(ctxCreateCount).toBe(1);
    // 3 harmonic notes per chime x 2 checkpoints = 6 oscillator starts
    expect(oscStarts.length).toBe(6);
  });

  it("falls back reliably to HTMLAudioElement when Web Audio is unavailable or stays suspended", async () => {
    const playMock = vi.fn(async () => {});
    const pauseMock = vi.fn();

    class FakeAudio {
      public preload = "";
      public loop = false;
      public src = "";
      public currentTime = 0;
      public onended: (() => void) | null = null;
      public onerror: (() => void) | null = null;
      setAttribute = vi.fn();
      play = playMock;
      pause = pauseMock;
    }

    (globalThis as unknown as { window: unknown }).window = {};
    (globalThis as unknown as { Audio: unknown }).Audio = FakeAudio;

    const played = await PeriodicPauseChimePlayer.play();
    expect(played).toBe(true);
    expect(playMock).toHaveBeenCalledTimes(1);
  });
});
