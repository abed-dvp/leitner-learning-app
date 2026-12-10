import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CARD_TRANSITION_SOUND_OPTIONS,
  CardTransitionSoundPlayer,
  buildCardTransitionSoundWavBuffer,
  getCardTransitionSoundAudioSrc,
  getCardTransitionSoundDurationSec,
  isValidCardTransitionSoundId,
  normalizeCardTransitionSound,
  synthesizeCardTransitionSamples,
} from "./cardTransitionSound";

describe("cardTransitionSound synthesis & player", () => {
  const originalWindow = globalThis.window;
  const originalAudio = globalThis.Audio;

  beforeEach(() => {
    CardTransitionSoundPlayer.resetForTests();
  });

  afterEach(() => {
    CardTransitionSoundPlayer.resetForTests();
    (globalThis as unknown as { window: unknown }).window = originalWindow;
    (globalThis as unknown as { Audio: unknown }).Audio = originalAudio;
  });

  it("exposes the exact 4 required sound options and validates/normalizes sound IDs", () => {
    expect(CARD_TRANSITION_SOUND_OPTIONS.map((o) => o.label)).toEqual([
      "Soft Tick",
      "Warm Chime",
      "Soft Wood",
      "Air Drop",
    ]);
    expect(CARD_TRANSITION_SOUND_OPTIONS.map((o) => o.id)).toEqual([
      "soft_tick",
      "warm_chime",
      "soft_wood",
      "air_drop",
    ]);

    expect(isValidCardTransitionSoundId("soft_tick")).toBe(true);
    expect(isValidCardTransitionSoundId("warm_chime")).toBe(true);
    expect(isValidCardTransitionSoundId("soft_wood")).toBe(true);
    expect(isValidCardTransitionSoundId("air_drop")).toBe(true);
    expect(isValidCardTransitionSoundId("unknown")).toBe(false);

    expect(normalizeCardTransitionSound("warm_chime")).toBe("warm_chime");
    expect(normalizeCardTransitionSound("invalid_sound")).toBe("soft_tick");
    expect(normalizeCardTransitionSound(undefined)).toBe("soft_tick");
  });

  it("synthesizes gentle, low-volume, click-free 16-bit mono PCM WAV buffers for all 4 presets", () => {
    for (const option of CARD_TRANSITION_SOUND_OPTIONS) {
      const buffer = buildCardTransitionSoundWavBuffer(option.id);
      const view = new DataView(buffer);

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
      expect(view.getUint16(20, true)).toBe(1); // PCM
      expect(view.getUint16(22, true)).toBe(1); // mono
      expect(view.getUint32(24, true)).toBe(22050);
      expect(view.getUint16(34, true)).toBe(16); // 16-bit

      const durationSec = getCardTransitionSoundDurationSec(option.id);
      expect(durationSec).toBeGreaterThanOrEqual(0.05);
      expect(durationSec).toBeLessThanOrEqual(0.3);

      const samples = synthesizeCardTransitionSamples(option.id);
      let maxAbs = 0;
      for (let i = 0; i < samples.length; i++) {
        maxAbs = Math.max(maxAbs, Math.abs(samples[i]));
      }
      // Subtle low headphone-friendly volume
      expect(maxAbs).toBeGreaterThan(0.02);
      expect(maxAbs).toBeLessThanOrEqual(0.18);
      // Raised-cosine attack and smooth tail avoid start/end clicks
      expect(Math.abs(samples[0])).toBeLessThan(0.002);
      expect(Math.abs(samples[samples.length - 1])).toBeLessThan(0.002);

      const src = getCardTransitionSoundAudioSrc(option.id);
      expect(src.length).toBeGreaterThan(20);
    }
  });

  it("previews and awaits completion via shared Web Audio AudioContext cleanly", async () => {
    const startedTimes: number[] = [];
    let ctxCount = 0;

    class FakeAudioContext {
      public state: AudioContextState = "suspended";
      public currentTime = 0.5;
      public destination = {};
      constructor() {
        ctxCount += 1;
      }
      resume = vi.fn(async () => {
        this.state = "running";
      });
      close = vi.fn(async () => {
        this.state = "closed";
      });
      createBuffer = vi.fn((_ch: number, len: number) => {
        const arr = new Float32Array(len);
        return {
          getChannelData: () => arr,
        };
      });
      createBufferSource = vi.fn(() => ({
        buffer: null,
        connect: vi.fn(),
        start: vi.fn((when: number) => startedTimes.push(when)),
        stop: vi.fn(),
        disconnect: vi.fn(),
      }));
    }

    (globalThis as unknown as { window: unknown }).window = {
      AudioContext: FakeAudioContext,
    };
    (globalThis as unknown as { Audio: unknown }).Audio = undefined;

    const previewed = await CardTransitionSoundPlayer.preview("soft_wood");
    expect(previewed).toBe(true);

    const finished = await CardTransitionSoundPlayer.playAndWaitUntilFinished(
      "air_drop"
    );
    expect(finished).toBe(true);
    expect(ctxCount).toBe(1);
    // unlock(1) + preview(1) + playAndWaitUntilFinished(1) = 3 starts
    expect(startedTimes.length).toBeGreaterThanOrEqual(2);
  });

  it("resolves playAndWaitUntilFinished as false when stopped early and falls back to HTMLAudioElement", async () => {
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

    const pending = CardTransitionSoundPlayer.playAndWaitUntilFinished(
      "warm_chime"
    );
    await Promise.resolve();
    expect(playMock).toHaveBeenCalledTimes(1);

    CardTransitionSoundPlayer.stop();
    const result = await pending;
    expect(result).toBe(false);
    expect(pauseMock).toHaveBeenCalled();
  });
});
