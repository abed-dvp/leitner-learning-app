import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  BUILT_IN_CHECKPOINT_MUSIC_OPTIONS,
  buildBuiltInCheckpointMusicWavBuffer,
  CHECKPOINT_MUSIC_SHUFFLE_ID,
  CheckpointMusicPlayer,
  CheckpointMusicShuffleBag,
  DEFAULT_CHECKPOINT_MUSIC_ID,
  normalizeCheckpointMusicTrackId,
} from "./checkpointMusic";

class FakeAudioElement {
  src = "";
  loop = false;
  volume = 1;
  currentTime = 0;
  paused = true;
  preload = "auto";
  onerror: (() => void) | null = null;
  playCalls = 0;
  pauseCalls = 0;
  shouldRejectPlay = false;

  setAttribute() {}

  play(): Promise<void> {
    this.playCalls += 1;
    if (this.shouldRejectPlay) {
      return Promise.reject(new Error("Autoplay blocked"));
    }
    this.paused = false;
    return Promise.resolve();
  }

  pause(): void {
    this.pauseCalls += 1;
    this.paused = true;
  }
}

describe("checkpointMusic built-in synthesizer and CheckpointMusicPlayer", () => {
  beforeEach(() => {
    CheckpointMusicPlayer.resetForTests();
  });

  it("generates valid, gentle, non-silent 16-bit mono PCM WAV buffers for all 3 built-in tracks", () => {
    expect(BUILT_IN_CHECKPOINT_MUSIC_OPTIONS.map((o) => o.label)).toEqual([
      "Soft Piano",
      "Calm Ambient",
      "Warm Melody",
    ]);

    for (const option of BUILT_IN_CHECKPOINT_MUSIC_OPTIONS) {
      const wav = buildBuiltInCheckpointMusicWavBuffer(option.id);
      const view = new DataView(wav);
      const riff = String.fromCharCode(
        view.getUint8(0),
        view.getUint8(1),
        view.getUint8(2),
        view.getUint8(3)
      );
      const wave = String.fromCharCode(
        view.getUint8(8),
        view.getUint8(9),
        view.getUint8(10),
        view.getUint8(11)
      );
      expect(riff).toBe("RIFF");
      expect(wave).toBe("WAVE");
      expect(view.getUint16(20, true)).toBe(1); // PCM
      expect(view.getUint16(22, true)).toBe(1); // Mono
      expect(view.getUint16(34, true)).toBe(16); // 16-bit

      let maxAbs = 0;
      for (let offset = 44; offset < wav.byteLength; offset += 2) {
        maxAbs = Math.max(maxAbs, Math.abs(view.getInt16(offset, true)) / 32767);
      }
      // Audible yet comfortably soft
      expect(maxAbs).toBeGreaterThan(0.03);
      expect(maxAbs).toBeLessThan(0.25);
    }
  });

  it("normalizes shuffle, built-in, and custom track IDs and falls back safely for invalid values", () => {
    expect(normalizeCheckpointMusicTrackId("shuffle")).toBe(
      CHECKPOINT_MUSIC_SHUFFLE_ID
    );
    expect(normalizeCheckpointMusicTrackId("soft_piano")).toBe("soft_piano");
    expect(normalizeCheckpointMusicTrackId("calm_ambient")).toBe("calm_ambient");
    expect(normalizeCheckpointMusicTrackId("warm_melody")).toBe("warm_melody");
    expect(normalizeCheckpointMusicTrackId("custom:abc123")).toBe(
      "custom:abc123"
    );
    expect(normalizeCheckpointMusicTrackId("custom:")).toBe(
      DEFAULT_CHECKPOINT_MUSIC_ID
    );
    expect(normalizeCheckpointMusicTrackId("unknown_id")).toBe(
      DEFAULT_CHECKPOINT_MUSIC_ID
    );
    expect(normalizeCheckpointMusicTrackId(undefined)).toBe(
      DEFAULT_CHECKPOINT_MUSIC_ID
    );
  });

  it("reuses a single dedicated HTMLAudioElement across checkpoints and previews and loops seamlessly", async () => {
    const createdElements: FakeAudioElement[] = [];
    CheckpointMusicPlayer.configureForTests({
      createAudio: () => {
        const el = new FakeAudioElement();
        createdElements.push(el);
        return el as unknown as HTMLAudioElement;
      },
    });

    const started1 = await CheckpointMusicPlayer.startCheckpointMusic(
      "soft_piano"
    );
    expect(started1).toBe(true);
    expect(createdElements).toHaveLength(1);
    expect(createdElements[0].loop).toBe(true);
    expect(CheckpointMusicPlayer.isPlayingCheckpointMusic()).toBe(true);

    CheckpointMusicPlayer.stop();
    expect(createdElements[0].paused).toBe(true);

    const started2 = await CheckpointMusicPlayer.startCheckpointMusic(
      "calm_ambient"
    );
    expect(started2).toBe(true);
    // Still the exact same single reusable Audio element!
    expect(createdElements).toHaveLength(1);
    expect(createdElements[0].loop).toBe(true);
  });

  it("creates and revokes object URLs cleanly for personal Blob tracks on switch and stop", async () => {
    const fakeAudio = new FakeAudioElement();
    let urlCounter = 0;
    const revokedUrls: string[] = [];

    CheckpointMusicPlayer.configureForTests({
      createAudio: () => fakeAudio as unknown as HTMLAudioElement,
      createObjectURL: () => `blob:custom-${++urlCounter}`,
      revokeObjectURL: (url) => revokedUrls.push(url),
      resolveCustomBlob: async (id) =>
        new Blob([`audio-${id}`], { type: "audio/mpeg" }),
    });

    const ok1 = await CheckpointMusicPlayer.startCheckpointMusic(
      "custom:track_1"
    );
    expect(ok1).toBe(true);
    expect(fakeAudio.src).toBe("blob:custom-1");
    expect(fakeAudio.loop).toBe(true);
    expect(revokedUrls).toEqual([]);

    // Switching to another custom track revokes the previous Blob URL
    const ok2 = await CheckpointMusicPlayer.startCheckpointMusic(
      "custom:track_2"
    );
    expect(ok2).toBe(true);
    expect(fakeAudio.src).toBe("blob:custom-2");
    expect(revokedUrls).toEqual(["blob:custom-1"]);

    // Stopping revokes the active Blob URL
    CheckpointMusicPlayer.stop();
    expect(revokedUrls).toEqual(["blob:custom-1", "blob:custom-2"]);
  });

  it("fails gracefully without throwing when a personal track is missing or autoplay is blocked", async () => {
    const fakeAudio = new FakeAudioElement();
    CheckpointMusicPlayer.configureForTests({
      createAudio: () => fakeAudio as unknown as HTMLAudioElement,
      resolveCustomBlob: async () => null,
    });

    const missingResult = await CheckpointMusicPlayer.startCheckpointMusic(
      "custom:missing_on_this_device"
    );
    expect(missingResult).toBe(false);
    expect(CheckpointMusicPlayer.isPlayingCheckpointMusic()).toBe(false);

    // Blocked autoplay on built-in track also resolves false cleanly
    fakeAudio.shouldRejectPlay = true;
    const blockedResult = await CheckpointMusicPlayer.startCheckpointMusic(
      "warm_melody"
    );
    expect(blockedResult).toBe(false);
    expect(CheckpointMusicPlayer.isPlayingCheckpointMusic()).toBe(false);
  });

  it("toggles preview on/off and fades out smoothly before stopping", async () => {
    vi.useFakeTimers();
    try {
      const fakeAudio = new FakeAudioElement();
      CheckpointMusicPlayer.configureForTests({
        createAudio: () => fakeAudio as unknown as HTMLAudioElement,
      });

      const states: string[] = [];
      const unsubscribe = CheckpointMusicPlayer.subscribe((s) =>
        states.push(`${s.mode}:${s.trackId ?? "none"}`)
      );

      const started = await CheckpointMusicPlayer.togglePreview("warm_melody");
      expect(started).toBe(true);
      expect(CheckpointMusicPlayer.isPreviewing("warm_melody")).toBe(true);

      // Toggling same track stops preview
      const stopped = await CheckpointMusicPlayer.togglePreview("warm_melody");
      expect(stopped).toBe(false);
      expect(CheckpointMusicPlayer.isPreviewing()).toBe(false);

      // Fade out active checkpoint music
      await CheckpointMusicPlayer.startCheckpointMusic("soft_piano");
      vi.advanceTimersByTime(400);
      expect(fakeAudio.volume).toBeGreaterThan(0.5);

      const fadePromise = CheckpointMusicPlayer.fadeOutAndStop(180);
      vi.advanceTimersByTime(250);
      await fadePromise;

      expect(fakeAudio.paused).toBe(true);
      expect(CheckpointMusicPlayer.isPlayingCheckpointMusic()).toBe(false);
      expect(states.length).toBeGreaterThan(0);

      unsubscribe();
    } finally {
      vi.useRealTimers();
    }
  });

  it("CheckpointMusicShuffleBag avoids consecutive repeats when >= 2 tracks exist, excludes deleted tracks, and plays single-track pools normally", () => {
    const bag = new CheckpointMusicShuffleBag();
    const pool = ["soft_piano", "calm_ambient", "warm_melody", "custom:mine"];

    // Deterministic cycling RNG across multiple bag refills
    let step = 0;
    const rng = () => {
      step = (step + 1) % 7;
      return step / 7;
    };

    const picks: string[] = [];
    for (let i = 0; i < 20; i++) {
      const picked = bag.pickNext(pool, rng);
      expect(picked).not.toBeNull();
      picks.push(picked!);
    }

    // Must never repeat the exact same track back-to-back across 20 checkpoints
    for (let i = 1; i < picks.length; i++) {
      expect(picks[i]).not.toBe(picks[i - 1]);
    }
    // Includes both built-in and personal tracks
    expect(new Set(picks)).toEqual(new Set(pool));

    // If custom track is deleted, it is excluded automatically on subsequent picks
    const reducedPool = ["soft_piano", "calm_ambient"];
    for (let i = 0; i < 8; i++) {
      const picked = bag.pickNext(reducedPool, rng);
      expect(reducedPool).toContain(picked);
      expect(picked).not.toBe("custom:mine");
    }

    // If only one valid track remains, play it normally every time
    expect(bag.pickNext(["soft_piano"], rng)).toBe("soft_piano");
    expect(bag.pickNext(["soft_piano"], rng)).toBe("soft_piano");
  });

  it("shuffles across built-in and uploaded tracks per checkpoint, skips unavailable custom blobs, loops during checkpoint, and previews random tracks", async () => {
    const fakeAudio = new FakeAudioElement();
    let urlCounter = 0;
    const revokedUrls: string[] = [];
    let rngStep = 0;

    CheckpointMusicPlayer.configureForTests({
      createAudio: () => fakeAudio as unknown as HTMLAudioElement,
      createObjectURL: () => `blob:shuffle-custom-${++urlCounter}`,
      revokeObjectURL: (url) => revokedUrls.push(url),
      resolveAvailableTrackIds: async () => [
        "soft_piano",
        "calm_ambient",
        "custom:valid_1",
        "custom:deleted_missing",
      ],
      resolveCustomBlob: async (id) =>
        id === "custom:valid_1"
          ? new Blob(["valid-audio"], { type: "audio/mpeg" })
          : null,
      rng: () => {
        rngStep = (rngStep + 1) % 5;
        return rngStep / 5;
      },
    });

    const chosenPerCheckpoint: string[] = [];
    for (let cp = 0; cp < 6; cp++) {
      const started = await CheckpointMusicPlayer.startCheckpointMusic(
        CHECKPOINT_MUSIC_SHUFFLE_ID
      );
      expect(started).toBe(true);
      expect(fakeAudio.loop).toBe(true);

      const state = CheckpointMusicPlayer.getState();
      // Keeps requested trackId as "shuffle" without mutating it to a fixed track
      expect(state.trackId).toBe("shuffle");
      expect(state.resolvedTrackId).not.toBeNull();
      expect(state.resolvedTrackId).not.toBe("custom:deleted_missing");
      chosenPerCheckpoint.push(state.resolvedTrackId!);

      CheckpointMusicPlayer.stop();
    }

    // No consecutive checkpoint plays the same track
    for (let i = 1; i < chosenPerCheckpoint.length; i++) {
      expect(chosenPerCheckpoint[i]).not.toBe(chosenPerCheckpoint[i - 1]);
    }
    // Includes both built-in and valid uploaded tracks
    expect(chosenPerCheckpoint).toContain("custom:valid_1");
    expect(
      chosenPerCheckpoint.some(
        (id) => id === "soft_piano" || id === "calm_ambient"
      )
    ).toBe(true);
    // All created custom object URLs were cleanly revoked
    expect(revokedUrls.length).toBe(urlCounter);

    // Preview while Shuffle is selected stops any previous preview and picks a new random track
    const prev1Ok = await CheckpointMusicPlayer.preview("shuffle");
    expect(prev1Ok).toBe(true);
    const previewTrack1 = CheckpointMusicPlayer.getState().resolvedTrackId;
    expect(CheckpointMusicPlayer.isPreviewing("shuffle")).toBe(true);

    const prev2Ok = await CheckpointMusicPlayer.preview("shuffle");
    expect(prev2Ok).toBe(true);
    const previewTrack2 = CheckpointMusicPlayer.getState().resolvedTrackId;
    expect(previewTrack2).not.toBe(previewTrack1);

    // Toggle preview off stops cleanly
    const toggledOff = await CheckpointMusicPlayer.togglePreview("shuffle");
    expect(toggledOff).toBe(false);
    expect(CheckpointMusicPlayer.isPreviewing()).toBe(false);
  });
});
