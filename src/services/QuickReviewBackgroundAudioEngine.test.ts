import { describe, it, expect, vi } from "vitest";
import {
  buildCardAudioTimeline,
  buildQuietWavBuffer,
  QuickReviewBackgroundAudioEngine,
  type BackgroundReviewPhase,
} from "./QuickReviewBackgroundAudioEngine";
import type { Flashcard, QuickReviewAudioSettings } from "../types";

function makeCard(index: number): Flashcard {
  return {
    id: `card-${index}`,
    learningLanguage: "de",
    explanationLanguage: "fa",
    term: `Wort${index}`,
    canonicalForm: `Wort${index}`,
    partOfSpeech: "Verb",
    primaryMeaning: `معنی ${index}`,
    exampleFull: `Das ist Beispielsatz Nummer ${index}.`,
    exampleCloze: `Das ist [...] Nummer ${index}.`,
    exampleTranslation: `این جمله نمونه شماره ${index} است.`,
    grammar: {
      kind: "verb",
      infinitive: `Wort${index}`,
      auxiliary: "haben",
      participleII: `gewortet${index}`,
    },
    similarWords: [],
    explanation: "توضیح",
    templateId: "default",
    templateVersion: 1,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

class MockAudioElement {
  public src = "";
  public loop = false;
  public paused = true;
  public ended = false;
  public currentTime = 0;
  public duration = 3;
  public preload = "auto";
  public playedSrcs: string[] = [];
  public playCalls = 0;
  public pauseCalls = 0;
  private listeners = new Map<string, Set<() => void>>();

  addEventListener(event: string, fn: () => void) {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event)!.add(fn);
  }

  removeEventListener(event: string, fn: () => void) {
    this.listeners.get(event)?.delete(fn);
  }

  emit(event: string) {
    for (const fn of Array.from(this.listeners.get(event) || [])) {
      fn();
    }
  }

  play(): Promise<void> {
    this.playCalls += 1;
    this.paused = false;
    this.ended = false;
    this.playedSrcs.push(this.src);
    this.emit("playing");
    return Promise.resolve();
  }

  pause(): void {
    this.pauseCalls += 1;
    this.paused = true;
  }

  simulateEnded(): void {
    this.ended = true;
    this.paused = true;
    this.emit("ended");
  }

  simulateExternalPause(): void {
    this.ended = false;
    this.paused = true;
    this.emit("pause");
  }

  simulateTimeUpdate(currentTime: number): void {
    this.currentTime = currentTime;
    this.emit("timeupdate");
  }
}

class MockMediaSession {
  public metadata: MediaMetadata | null = null;
  public playbackState: MediaSessionPlaybackState = "none";
  public handlers = new Map<MediaSessionAction, MediaSessionActionHandler | null>();
  public positionStates: MediaPositionState[] = [];

  setActionHandler(
    action: MediaSessionAction,
    handler: MediaSessionActionHandler | null
  ) {
    this.handlers.set(action, handler);
  }

  setPositionState(state?: MediaPositionState) {
    if (state) {
      this.positionStates.push(state);
    }
  }
}

const flushMicrotasks = async (rounds = 8) => {
  for (let i = 0; i < rounds; i++) {
    await Promise.resolve();
  }
};

describe("QuickReviewBackgroundAudioEngine", () => {
  it("generates a valid 16-bit mono PCM WAV buffer with exact duration", () => {
    const buffer = buildQuietWavBuffer(3, 8000);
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
    expect(view.getUint32(24, true)).toBe(8000); // sample rate
    expect(view.getUint16(34, true)).toBe(16); // 16-bit
    // 3 sec * 8000 samples * 2 bytes = 48000 bytes + 44 header
    expect(buffer.byteLength).toBe(44 + 48000);
    expect(view.getInt16(44, true)).toBe(1);
    expect(view.getInt16(46, true)).toBe(-1);
  });

  it("builds strict audio timeline with intervals and full card duration countdown", () => {
    const card = makeCard(1);
    const settings: QuickReviewAudioSettings = {
      word: true,
      partizipII: true,
      persianMeaning: true,
      germanExample: true,
      intervalSeconds: 1.5,
    };

    const timeline = buildCardAudioTimeline(card, 0, settings, 5);
    expect(timeline.map((s) => s.kind)).toEqual([
      "speech",
      "gap",
      "speech",
      "gap",
      "speech",
      "gap",
      "speech",
      "countdown",
    ]);

    const speechSegments = timeline.filter((s) => s.kind === "speech");
    expect(speechSegments.map((s) => s.audioType)).toEqual([
      "word",
      "partizipII",
      "persianMeaning",
      "germanExample",
    ]);
    expect(speechSegments.map((s) => s.language)).toEqual([
      "de",
      "de",
      "fa",
      "de",
    ]);
    expect(speechSegments.map((s) => s.revealBack)).toEqual([
      false,
      false,
      true,
      true,
    ]);

    const countdown = timeline[timeline.length - 1];
    expect(countdown).toEqual({
      kind: "countdown",
      durationSec: 5,
      cardIndex: 0,
    });
  });

  it("drives a full 20-card automatic audio review purely via HTMLAudioElement events without timers, then stops automatically", async () => {
    const cards = Array.from({ length: 20 }, (_, i) => makeCard(i + 1));
    const cardMap = new Map(cards.map((c) => [c.id, c]));
    const audio = new MockAudioElement();
    const mediaSession = new MockMediaSession();

    const resolvedClips: Array<{ text: string; language: string }> = [];
    const seenCardIndices: number[] = [];
    const phases: BackgroundReviewPhase[] = [];
    const timeUpdates: number[] = [];
    let revealedCount = 0;
    let completedCount = 0;
    const playingStates: boolean[] = [];

    const audioSettings: QuickReviewAudioSettings = {
      word: true,
      partizipII: false,
      persianMeaning: true,
      germanExample: false,
      intervalSeconds: 1,
    };

    const engine = new QuickReviewBackgroundAudioEngine(
      {
        cardIds: cards.map((c) => c.id),
        startIndex: 0,
        audioSettings,
        durationSeconds: 3,
        initialCard: cards[0],
        callbacks: {
          onCardChange: (idx) => seenCardIndices.push(idx),
          onPhaseChange: (p) => phases.push(p),
          onTimeLeftChange: (ms) => timeUpdates.push(ms),
          onRevealBack: () => {
            revealedCount += 1;
          },
          onPlaybackStateChange: (p) => playingStates.push(p),
          onComplete: () => {
            completedCount += 1;
          },
          getMediaSubtitle: (i, total) => `${i + 1} / ${total}`,
        },
      },
      {
        getAudioElement: () => audio as unknown as HTMLAudioElement,
        getCardById: async (id) => cardMap.get(id),
        resolveAudioClip: async (req) => {
          resolvedClips.push({ text: req.text, language: req.language });
          return {
            cacheKey: `${req.text}|${req.language}`,
            audioBase64: "UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA",
            mimeType: "audio/mpeg",
            language: req.language,
          };
        },
        createBlobUrlFromBase64: (_b64, _mime) =>
          `blob:speech-${resolvedClips.length}`,
        createBlobUrlFromWav: (buf) => `blob:wav-${buf.byteLength}`,
        revokeBlobUrl: vi.fn(),
        getMediaSession: () => mediaSession as unknown as MediaSession,
        createMediaMetadata: (init) => init as unknown as MediaMetadata,
      }
    );

    engine.startAtCard(0, true);
    await flushMicrotasks(20);

    // Advance through all 20 cards (4 segments per card: word, gap, persianMeaning, countdown)
    for (let cardIdx = 0; cardIdx < 20; cardIdx++) {
      expect(engine.getCurrentCardIndex()).toBe(cardIdx);
      expect((mediaSession.metadata as unknown as MediaMetadataInit)?.title).toBe(
        `Wort${cardIdx + 1}`
      );
      expect(mediaSession.playbackState).toBe("playing");

      // 1. Finish German word
      audio.simulateEnded();
      await flushMicrotasks(6);
      // 2. Finish interval gap
      audio.simulateEnded();
      await flushMicrotasks(6);
      // 3. Finish Persian meaning
      audio.simulateEnded();
      await flushMicrotasks(6);
      // Verify countdown timeupdate synchronization before countdown ends
      audio.simulateTimeUpdate(1.2);
      // 4. Finish card countdown -> synchronously advances to next card or completes!
      audio.simulateEnded();
      await flushMicrotasks(12);
    }

    // All 20 cards visited in exact order
    expect(seenCardIndices).toEqual(Array.from({ length: 20 }, (_, i) => i));
    // Persian meaning revealed back on all 20 cards
    expect(revealedCount).toBe(20);
    // Completed once and stopped automatically at the end
    expect(completedCount).toBe(1);
    expect(mediaSession.playbackState).toBe("none");
    expect(playingStates[playingStates.length - 1]).toBe(false);
    // Countdown progress synced with audio.currentTime (3.0 - 1.2 = 1.8s = 1800ms)
    expect(timeUpdates).toContain(1800);
    // No redundant TTS calls: exactly 2 clips per card * 20 cards = 40 resolves
    expect(resolvedClips).toHaveLength(40);
    expect(phases).toContain("AUDIO_PLAYING");
    expect(phases).toContain("CARD_COUNTDOWN");

    engine.destroy();
  });

  it("handles lock-screen MediaSession Play/Pause and OS audio interruptions without losing card progress", async () => {
    const cards = [makeCard(1), makeCard(2), makeCard(3)];
    const cardMap = new Map(cards.map((c) => [c.id, c]));
    const audio = new MockAudioElement();
    const mediaSession = new MockMediaSession();
    const playingHistory: boolean[] = [];

    const engine = new QuickReviewBackgroundAudioEngine(
      {
        cardIds: cards.map((c) => c.id),
        startIndex: 0,
        audioSettings: {
          word: true,
          partizipII: false,
          persianMeaning: false,
          germanExample: false,
          intervalSeconds: 1,
        },
        durationSeconds: 4,
        initialCard: cards[0],
        callbacks: {
          onCardChange: vi.fn(),
          onPhaseChange: vi.fn(),
          onTimeLeftChange: vi.fn(),
          onRevealBack: vi.fn(),
          onPlaybackStateChange: (p) => playingHistory.push(p),
          onComplete: vi.fn(),
        },
      },
      {
        getAudioElement: () => audio as unknown as HTMLAudioElement,
        getCardById: async (id) => cardMap.get(id),
        resolveAudioClip: async (req) => ({
          cacheKey: `${req.text}|${req.language}`,
          audioBase64: "UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA",
          mimeType: "audio/mpeg",
          language: req.language,
        }),
        createBlobUrlFromBase64: () => "blob:speech",
        createBlobUrlFromWav: (buf) => `blob:wav-${buf.byteLength}`,
        revokeBlobUrl: vi.fn(),
        getMediaSession: () => mediaSession as unknown as MediaSession,
        createMediaMetadata: (init) => init as unknown as MediaMetadata,
      }
    );

    engine.startAtCard(0, true);
    await flushMicrotasks(12);

    // Move into countdown phase on Card 1
    audio.simulateEnded();
    await flushMicrotasks(6);
    const countdownSrc = audio.src;
    audio.simulateTimeUpdate(1.5);

    // 1. Lock-screen Pause via MediaSession handler
    mediaSession.handlers.get("pause")?.({ action: "pause" });
    expect(audio.paused).toBe(true);
    expect(mediaSession.playbackState).toBe("paused");
    expect(playingHistory[playingHistory.length - 1]).toBe(false);

    // 2. Lock-screen Play via MediaSession handler resumes exact same countdown track
    mediaSession.handlers.get("play")?.({ action: "play" });
    expect(audio.paused).toBe(false);
    expect(audio.src).toBe(countdownSrc);
    expect(mediaSession.playbackState).toBe("playing");

    // 3. External OS interruption (e.g. phone call or headphones disconnected)
    audio.simulateExternalPause();
    expect(mediaSession.playbackState).toBe("paused");
    expect(playingHistory[playingHistory.length - 1]).toBe(false);

    // 4. Resume after interruption continues smoothly to Card 2
    engine.resume();
    expect(audio.paused).toBe(false);
    audio.simulateEnded();
    await flushMicrotasks(10);
    expect(engine.getCurrentCardIndex()).toBe(1);

    // 5. Lock-screen Next / Previous track handlers
    mediaSession.handlers.get("nexttrack")?.({ action: "nexttrack" });
    await flushMicrotasks(10);
    expect(engine.getCurrentCardIndex()).toBe(2);

    mediaSession.handlers.get("previoustrack")?.({ action: "previoustrack" });
    await flushMicrotasks(10);
    expect(engine.getCurrentCardIndex()).toBe(1);

    engine.destroy();
  });

  it("skips unavailable clips gracefully when offline without stalling card progression", async () => {
    const cards = [makeCard(1), makeCard(2)];
    const cardMap = new Map(cards.map((c) => [c.id, c]));
    const audio = new MockAudioElement();
    const mediaSession = new MockMediaSession();
    let completed = false;

    const engine = new QuickReviewBackgroundAudioEngine(
      {
        cardIds: cards.map((c) => c.id),
        startIndex: 0,
        audioSettings: {
          word: true,
          partizipII: false,
          persianMeaning: true,
          germanExample: false,
          intervalSeconds: 1,
        },
        durationSeconds: 3,
        initialCard: cards[0],
        callbacks: {
          onCardChange: vi.fn(),
          onPhaseChange: vi.fn(),
          onTimeLeftChange: vi.fn(),
          onRevealBack: vi.fn(),
          onPlaybackStateChange: vi.fn(),
          onComplete: () => {
            completed = true;
          },
        },
      },
      {
        getAudioElement: () => audio as unknown as HTMLAudioElement,
        getCardById: async (id) => cardMap.get(id),
        resolveAudioClip: async () => null, // Simulate offline uncached
        createBlobUrlFromBase64: () => "blob:speech",
        createBlobUrlFromWav: (buf) => `blob:wav-${buf.byteLength}`,
        revokeBlobUrl: vi.fn(),
        getMediaSession: () => mediaSession as unknown as MediaSession,
        createMediaMetadata: (init) => init as unknown as MediaMetadata,
      }
    );

    engine.startAtCard(0, true);
    await flushMicrotasks(16);

    // Even with both speech clips missing, Card 1 countdown plays and finishes cleanly
    audio.simulateEnded();
    await flushMicrotasks(16);
    expect(engine.getCurrentCardIndex()).toBe(1);

    // Card 2 countdown finishes -> session completes cleanly
    audio.simulateEnded();
    await flushMicrotasks(16);
    expect(completed).toBe(true);

    engine.destroy();
  });

  it("pauses at periodic pause checkpoint after completing all enabled audio and countdown, and blocks lock-screen resume until user chooses Continue or Repeat", async () => {
    const cards = Array.from({ length: 10 }, (_, i) => makeCard(i + 1));
    const cardMap = new Map(cards.map((c) => [c.id, c]));
    const audio = new MockAudioElement();
    const mediaSession = new MockMediaSession();
    const visitedCards: number[] = [];
    const checkpoints: number[] = [];
    let completed = false;

    const engine = new QuickReviewBackgroundAudioEngine(
      {
        cardIds: cards.map((c) => c.id),
        startIndex: 0,
        audioSettings: {
          word: true,
          partizipII: false,
          persianMeaning: true,
          germanExample: false,
          intervalSeconds: 1,
        },
        durationSeconds: 3,
        initialCard: cards[0],
        shouldPauseAfterCard: (idx) => idx === 4, // Pause after Card 5
        callbacks: {
          onCardChange: (idx) => visitedCards.push(idx),
          onPhaseChange: vi.fn(),
          onTimeLeftChange: vi.fn(),
          onRevealBack: vi.fn(),
          onPlaybackStateChange: vi.fn(),
          onCheckpointReached: (idx) => checkpoints.push(idx),
          onComplete: () => {
            completed = true;
          },
          getCheckpointMediaTitle: () => "Periodic Pause — Waiting",
        },
      },
      {
        getAudioElement: () => audio as unknown as HTMLAudioElement,
        getCardById: async (id) => cardMap.get(id),
        resolveAudioClip: async (req) => ({
          cacheKey: `${req.text}|${req.language}`,
          audioBase64: "UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA",
          mimeType: "audio/mpeg",
          language: req.language,
        }),
        createBlobUrlFromBase64: () => "blob:speech",
        createBlobUrlFromWav: (buf) => `blob:wav-${buf.byteLength}`,
        revokeBlobUrl: vi.fn(),
        getMediaSession: () => mediaSession as unknown as MediaSession,
        createMediaMetadata: (init) => init as unknown as MediaMetadata,
      }
    );

    engine.startAtCard(0, true);
    await flushMicrotasks(20);

    // Finish Cards 1..5 (4 segments each: word, gap, persianMeaning, countdown)
    for (let cardIdx = 0; cardIdx < 5; cardIdx++) {
      expect(engine.getCurrentCardIndex()).toBe(cardIdx);
      for (let seg = 0; seg < 4; seg++) {
        audio.simulateEnded();
        await flushMicrotasks(8);
      }
    }

    // Card 5 countdown finished -> engine enters checkpoint pause and plays the gentle chime WAV once
    expect(visitedCards).toEqual([0, 1, 2, 3, 4]);
    expect(checkpoints).toEqual([4]);
    expect(engine.isPausedAtCheckpoint()).toBe(true);
    expect(audio.paused).toBe(false); // chime is currently playing

    // Chime finishes -> audio and mediaSession transition to paused
    audio.simulateEnded();
    await flushMicrotasks(4);

    expect(audio.paused).toBe(true);
    expect(mediaSession.playbackState).toBe("paused");
    expect((mediaSession.metadata as unknown as MediaMetadataInit)?.title).toBe(
      "Periodic Pause — Waiting"
    );
    expect(completed).toBe(false);

    // Lock-screen play / nexttrack / previoustrack and engine.resume() must NOT bypass checkpoint
    const playCallsBefore = audio.playCalls;
    mediaSession.handlers.get("play")?.({ action: "play" });
    mediaSession.handlers.get("nexttrack")?.({ action: "nexttrack" });
    mediaSession.handlers.get("previoustrack")?.({ action: "previoustrack" });
    engine.resume();
    await flushMicrotasks(10);

    expect(audio.playCalls).toBe(playCallsBefore);
    expect(audio.paused).toBe(true);
    expect(engine.getCurrentCardIndex()).toBe(4);
    expect(visitedCards).toEqual([0, 1, 2, 3, 4]);

    engine.destroy();
  });

  it("pauses silently at periodic pause checkpoint without playing chime when pause sound is disabled", async () => {
    const cards = Array.from({ length: 5 }, (_, i) => makeCard(i + 1));
    const cardMap = new Map(cards.map((c) => [c.id, c]));
    const audio = new MockAudioElement();
    const mediaSession = new MockMediaSession();
    const checkpoints: number[] = [];

    const engine = new QuickReviewBackgroundAudioEngine(
      {
        cardIds: cards.map((c) => c.id),
        startIndex: 0,
        audioSettings: {
          word: true,
          partizipII: false,
          persianMeaning: false,
          germanExample: false,
          intervalSeconds: 1,
        },
        durationSeconds: 3,
        initialCard: cards[0],
        shouldPauseAfterCard: (idx) => idx === 1, // Pause after Card 2
        shouldPlayPauseSound: () => false,
        callbacks: {
          onCardChange: vi.fn(),
          onPhaseChange: vi.fn(),
          onTimeLeftChange: vi.fn(),
          onRevealBack: vi.fn(),
          onPlaybackStateChange: vi.fn(),
          onCheckpointReached: (idx) => checkpoints.push(idx),
          onComplete: vi.fn(),
        },
      },
      {
        getAudioElement: () => audio as unknown as HTMLAudioElement,
        getCardById: async (id) => cardMap.get(id),
        resolveAudioClip: async (req) => ({
          cacheKey: `${req.text}|${req.language}`,
          audioBase64: "UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA",
          mimeType: "audio/mpeg",
          language: req.language,
        }),
        createBlobUrlFromBase64: () => "blob:speech",
        createBlobUrlFromWav: (buf) => `blob:wav-${buf.byteLength}`,
        revokeBlobUrl: vi.fn(),
        getMediaSession: () => mediaSession as unknown as MediaSession,
        createMediaMetadata: (init) => init as unknown as MediaMetadata,
      }
    );

    engine.startAtCard(0, true);
    await flushMicrotasks(12);

    // Card 1: word + countdown (2 play calls)
    // Card 2: word + countdown (2 play calls)
    for (let cardIdx = 0; cardIdx < 2; cardIdx++) {
      for (let seg = 0; seg < 2; seg++) {
        audio.simulateEnded();
        await flushMicrotasks(6);
      }
    }

    expect(checkpoints).toEqual([1]);
    expect(engine.isPausedAtCheckpoint()).toBe(true);
    // Paused immediately without playing chime WAV buffer (chime is 22050Hz * 0.72s * 2 + 44 = 31796 bytes)
    expect(audio.playedSrcs).not.toContain("blob:wav-31796");
    expect(audio.paused).toBe(true);
    expect(mediaSession.playbackState).toBe("paused");

    engine.destroy();
  });

  it("exposes authoritative countdown state via getCountdownState() for visibility resync without mutating engine state", async () => {
    const card = makeCard(1);
    const audio = new MockAudioElement();
    const mediaSession = new MockMediaSession();

    const engine = new QuickReviewBackgroundAudioEngine(
      {
        cardIds: [card.id],
        startIndex: 0,
        audioSettings: {
          word: true,
          partizipII: false,
          persianMeaning: false,
          germanExample: false,
          intervalSeconds: 1,
        },
        durationSeconds: 5,
        initialCard: card,
        callbacks: {
          onCardChange: vi.fn(),
          onPhaseChange: vi.fn(),
          onTimeLeftChange: vi.fn(),
          onRevealBack: vi.fn(),
          onPlaybackStateChange: vi.fn(),
          onComplete: vi.fn(),
        },
      },
      {
        getAudioElement: () => audio as unknown as HTMLAudioElement,
        getCardById: async () => card,
        resolveAudioClip: async (req) => ({
          cacheKey: `${req.text}|${req.language}`,
          audioBase64: "UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA",
          mimeType: "audio/mpeg",
          language: req.language,
        }),
        createBlobUrlFromBase64: () => "blob:speech",
        createBlobUrlFromWav: (buf) => `blob:wav-${buf.byteLength}`,
        revokeBlobUrl: vi.fn(),
        getMediaSession: () => mediaSession as unknown as MediaSession,
        createMediaMetadata: (init) => init as unknown as MediaMetadata,
      }
    );

    engine.startAtCard(0, true);
    await flushMicrotasks(10);

    // During speech segment, not in countdown yet
    expect(engine.getCountdownState()).toBeNull();

    // Advance speech -> countdown segment (5s)
    audio.simulateEnded();
    await flushMicrotasks(6);

    const initial = engine.getCountdownState();
    expect(initial).toEqual({
      remainingMs: 5000,
      totalMs: 5000,
      isPlaying: true,
    });

    // Simulate background hardware audio advancing while screen was locked
    audio.currentTime = 2.75;
    expect(engine.getCountdownState()).toEqual({
      remainingMs: 2250,
      totalMs: 5000,
      isPlaying: true,
    });

    // Pause preserves frozen position
    engine.pause();
    expect(engine.getCountdownState()).toEqual({
      remainingMs: 2250,
      totalMs: 5000,
      isPlaying: false,
    });

    engine.destroy();
    expect(engine.getCountdownState()).toBeNull();
  });

  it("supports repeated Play -> Pause -> Resume cycles (8x) preserving exact audio src, playback position, and remaining countdown without skipping cards", async () => {
    const cards = [makeCard(1), makeCard(2)];
    const cardMap = new Map(cards.map((c) => [c.id, c]));
    const audio = new MockAudioElement();
    const mediaSession = new MockMediaSession();
    const cardChanges: number[] = [];
    const playingStates: boolean[] = [];

    const engine = new QuickReviewBackgroundAudioEngine(
      {
        cardIds: cards.map((c) => c.id),
        startIndex: 0,
        audioSettings: {
          word: true,
          partizipII: false,
          persianMeaning: false,
          germanExample: false,
          intervalSeconds: 1,
        },
        durationSeconds: 10,
        initialCard: cards[0],
        callbacks: {
          onCardChange: (idx) => cardChanges.push(idx),
          onPhaseChange: vi.fn(),
          onTimeLeftChange: vi.fn(),
          onRevealBack: vi.fn(),
          onPlaybackStateChange: (p) => playingStates.push(p),
          onComplete: vi.fn(),
        },
      },
      {
        getAudioElement: () => audio as unknown as HTMLAudioElement,
        getCardById: async (id) => cardMap.get(id),
        resolveAudioClip: async (req) => ({
          cacheKey: `${req.text}|${req.language}`,
          audioBase64: "UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA",
          mimeType: "audio/mpeg",
          language: req.language,
        }),
        createBlobUrlFromBase64: () => "blob:speech-word",
        createBlobUrlFromWav: (buf) => `blob:wav-${buf.byteLength}`,
        revokeBlobUrl: vi.fn(),
        getMediaSession: () => mediaSession as unknown as MediaSession,
        createMediaMetadata: (init) => init as unknown as MediaMetadata,
      }
    );

    engine.startAtCard(0, true);
    await flushMicrotasks(12);

    // Pause/Resume mid-speech preserves speech src and exact playback position
    const speechSrc = audio.src;
    audio.currentTime = 0.65;
    engine.pause();
    expect(audio.paused).toBe(true);
    expect(audio.src).toBe(speechSrc);
    expect(audio.currentTime).toBe(0.65);

    engine.resume();
    expect(audio.paused).toBe(false);
    expect(audio.src).toBe(speechSrc);
    expect(audio.currentTime).toBe(0.65);

    // Finish speech -> enter 10s countdown
    audio.simulateEnded();
    await flushMicrotasks(8);
    const countdownSrc = audio.src;

    // Repeat Pause/Resume 8 consecutive times during countdown
    for (let cycle = 1; cycle <= 8; cycle++) {
      audio.currentTime = cycle; // 1s, 2s, ..., 8s elapsed
      const expectedRemainingMs = (10 - cycle) * 1000;

      engine.pause();
      expect(audio.paused).toBe(true);
      expect(mediaSession.playbackState).toBe("paused");
      expect(engine.getCountdownState()).toEqual({
        remainingMs: expectedRemainingMs,
        totalMs: 10000,
        isPlaying: false,
      });

      engine.resume();
      expect(audio.paused).toBe(false);
      expect(audio.src).toBe(countdownSrc);
      expect(audio.currentTime).toBe(cycle);
      expect(mediaSession.playbackState).toBe("playing");
      expect(engine.getCountdownState()).toEqual({
        remainingMs: expectedRemainingMs,
        totalMs: 10000,
        isPlaying: true,
      });
    }

    // External OS pause still works cleanly after repeated resume() calls
    audio.simulateExternalPause();
    expect(mediaSession.playbackState).toBe("paused");
    expect(playingStates[playingStates.length - 1]).toBe(false);

    // Resume once more and finish countdown -> advances exactly once to Card 2
    engine.resume();
    expect(audio.paused).toBe(false);
    audio.simulateEnded();
    await flushMicrotasks(10);

    expect(engine.getCurrentCardIndex()).toBe(1);
    expect(cardChanges).toEqual([0, 1]);

    engine.destroy();
  });

  it("recovers safely on resume() for restored paused sessions or stale/primer audio sources without duplicating or skipping cards", async () => {
    const cards = [makeCard(1), makeCard(2)];
    const cardMap = new Map(cards.map((c) => [c.id, c]));
    const audio = new MockAudioElement();
    const mediaSession = new MockMediaSession();
    const cardChanges: number[] = [];

    // Simulate shared audio element still holding a primer/stale URL from before engine start
    audio.src = "blob:stale-primer-clip";
    audio.currentTime = 0.05;
    audio.paused = true;
    audio.ended = false;

    const engine = new QuickReviewBackgroundAudioEngine(
      {
        cardIds: cards.map((c) => c.id),
        startIndex: 0,
        audioSettings: {
          word: true,
          partizipII: false,
          persianMeaning: false,
          germanExample: false,
          intervalSeconds: 1,
        },
        durationSeconds: 4,
        initialCard: cards[0],
        callbacks: {
          onCardChange: (idx) => cardChanges.push(idx),
          onPhaseChange: vi.fn(),
          onTimeLeftChange: vi.fn(),
          onRevealBack: vi.fn(),
          onPlaybackStateChange: vi.fn(),
          onComplete: vi.fn(),
        },
      },
      {
        getAudioElement: () => audio as unknown as HTMLAudioElement,
        getCardById: async (id) => cardMap.get(id),
        resolveAudioClip: async (req) => ({
          cacheKey: `${req.text}|${req.language}`,
          audioBase64: "UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA",
          mimeType: "audio/mpeg",
          language: req.language,
        }),
        createBlobUrlFromBase64: () => "blob:speech-card1",
        createBlobUrlFromWav: (buf) => `blob:wav-${buf.byteLength}`,
        revokeBlobUrl: vi.fn(),
        getMediaSession: () => mediaSession as unknown as MediaSession,
        createMediaMetadata: (init) => init as unknown as MediaMetadata,
      }
    );

    // Start in restored paused state (shouldPlay = false)
    engine.startAtCard(0, false);
    await flushMicrotasks(12);
    expect(cardChanges).toEqual([0]);
    expect(audio.playCalls).toBe(0);

    // User clicks Play -> must ignore stale primer src and play Card 1 segment 0 without re-firing onCardChange
    engine.resume();
    await flushMicrotasks(12);

    expect(audio.src).toBe("blob:speech-card1");
    expect(audio.paused).toBe(false);
    expect(audio.playedSrcs).not.toContain("blob:stale-primer-clip");
    expect(cardChanges).toEqual([0]);

    // Move to countdown segment and simulate external src corruption while paused
    audio.simulateEnded();
    await flushMicrotasks(8);
    const realCountdownSrc = audio.src;
    engine.pause();
    audio.src = "blob:unexpected-primer-overwrite";

    // Resume detects src mismatch and restores current countdown segment cleanly without skipping to Card 2
    engine.resume();
    await flushMicrotasks(8);

    expect(audio.src).toBe(realCountdownSrc);
    expect(audio.paused).toBe(false);
    expect(engine.getCurrentCardIndex()).toBe(0);
    expect(cardChanges).toEqual([0]);

    // Completing restored countdown advances to Card 2 normally
    audio.simulateEnded();
    await flushMicrotasks(10);
    expect(engine.getCurrentCardIndex()).toBe(1);
    expect(cardChanges).toEqual([0, 1]);

    engine.destroy();
  });

  it("restarts smoothly at card 0 on the same engine when continuousLoop is enabled and triggers checkpoints in every cycle", async () => {
    const cards = [makeCard(1), makeCard(2), makeCard(3), makeCard(4)];
    const cardMap = new Map(cards.map((c) => [c.id, c]));
    const audio = new MockAudioElement();
    const mediaSession = new MockMediaSession();

    const visitedCardIds: string[] = [];
    const loopRestarts: number[] = [];
    const checkpoints: Array<{ cycle: number; idx: number }> = [];
    let completed = false;
    let cycle = 1;
    let completedUniqueInCycle = 0;

    const engine = new QuickReviewBackgroundAudioEngine(
      {
        cardIds: cards.map((c) => c.id),
        startIndex: 0,
        audioSettings: {
          word: true,
          partizipII: false,
          persianMeaning: false,
          germanExample: false,
          intervalSeconds: 1,
        },
        durationSeconds: 3,
        initialCard: cards[0],
        continuousLoop: true,
        // Pause after card 2 (index 1) in every cycle, NOT after final card 4 (index 3)
        shouldPauseAfterCard: (idx) => idx === 1 && completedUniqueInCycle < 2,
        shouldPlayPauseSound: () => false,
        callbacks: {
          onCardChange: (_idx, card) => visitedCardIds.push(card.id),
          onPhaseChange: vi.fn(),
          onTimeLeftChange: vi.fn(),
          onRevealBack: vi.fn(),
          onPlaybackStateChange: vi.fn(),
          onCheckpointReached: (idx) => {
            completedUniqueInCycle = idx + 1;
            checkpoints.push({ cycle, idx });
          },
          onLoopCycleRestart: () => {
            cycle += 1;
            completedUniqueInCycle = 0;
            loopRestarts.push(cycle);
          },
          onComplete: () => {
            completed = true;
          },
        },
      },
      {
        getAudioElement: () => audio as unknown as HTMLAudioElement,
        getCardById: async (id) => cardMap.get(id),
        resolveAudioClip: async (req) => ({
          cacheKey: `${req.text}|${req.language}`,
          audioBase64: "UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA",
          mimeType: "audio/mpeg",
          language: req.language,
        }),
        createBlobUrlFromBase64: () => "blob:speech",
        createBlobUrlFromWav: (buf) => `blob:wav-${buf.byteLength}`,
        revokeBlobUrl: vi.fn(),
        getMediaSession: () => mediaSession as unknown as MediaSession,
        createMediaMetadata: (init) => init as unknown as MediaMetadata,
      }
    );

    engine.startAtCard(0, true);
    await flushMicrotasks(12);

    // Finish Card 1 and Card 2 -> hits Cycle 1 checkpoint after index 1
    for (let step = 0; step < 4; step++) {
      audio.simulateEnded();
      await flushMicrotasks(8);
    }
    expect(checkpoints).toEqual([{ cycle: 1, idx: 1 }]);
    expect(engine.isPausedAtCheckpoint()).toBe(true);

    // Locked-screen/OS resume must NOT bypass the checkpoint
    engine.resume();
    expect(engine.isPausedAtCheckpoint()).toBe(true);

    // User clicks Continue -> jump to Card 3 (index 2)
    engine.jumpToCard(2, true);
    await flushMicrotasks(10);

    // Finish Card 3 and Card 4 -> automatically wraps to Card 1 (Cycle 2) with NO checkpoint after Card 4
    for (let step = 0; step < 4; step++) {
      audio.simulateEnded();
      await flushMicrotasks(10);
    }
    expect(completed).toBe(false);
    expect(loopRestarts).toEqual([2]);
    expect(engine.getCurrentCardIndex()).toBe(0);
    expect(engine.isPausedAtCheckpoint()).toBe(false);

    // Pause & Resume in Cycle 2 still works cleanly
    engine.pause();
    expect(audio.paused).toBe(true);
    engine.resume();
    expect(audio.paused).toBe(false);

    // Finish Card 1 and Card 2 of Cycle 2 -> triggers Cycle 2 checkpoint after index 1
    for (let step = 0; step < 4; step++) {
      audio.simulateEnded();
      await flushMicrotasks(8);
    }
    expect(checkpoints).toEqual([
      { cycle: 1, idx: 1 },
      { cycle: 2, idx: 1 },
    ]);
    expect(visitedCardIds).toEqual([
      "card-1",
      "card-2",
      "card-3",
      "card-4",
      "card-1",
      "card-2",
    ]);

    engine.destroy();
  });

  it("7, 8 & 12. Executes custom sequence with duplicates, skips disabled steps with zero TTS/gap calls, reuses cached duplicate clips, and handles step-specific live disable", async () => {
    const card = makeCard(1);
    const audio = new MockAudioElement();
    const mediaSession = new MockMediaSession();
    const resolvedClips: Array<{ text: string; language: string }> = [];
    const phases: BackgroundReviewPhase[] = [];
    let revealCount = 0;
    let completedCount = 0;

    const customAudioSettings: QuickReviewAudioSettings = {
      word: true,
      partizipII: false,
      persianMeaning: true,
      germanExample: false,
      transformedExample: false,
      intervalSeconds: 1.5,
      sequence: [
        { id: "disabled-ex", type: "germanExample", enabled: false },
        { id: "meaning-1", type: "persianMeaning", enabled: true },
        { id: "disabled-p2", type: "partizipII", enabled: false },
        { id: "word-a", type: "word", enabled: true },
        { id: "word-disabled", type: "word", enabled: false },
        { id: "word-b", type: "word", enabled: true },
      ],
    };

    // Timeline skips disabled steps completely and inserts gaps ONLY between the 3 enabled items
    const timeline = buildCardAudioTimeline(card, 0, customAudioSettings, 4);
    expect(timeline.map((s) => (s.kind === "speech" ? `${s.stepId}:${s.audioType}` : s.kind))).toEqual([
      "meaning-1:persianMeaning",
      "gap",
      "word-a:word",
      "gap",
      "word-b:word",
      "countdown",
    ]);

    let speechBlobCounter = 0;
    const engine = new QuickReviewBackgroundAudioEngine(
      {
        cardIds: [card.id],
        startIndex: 0,
        audioSettings: customAudioSettings,
        durationSeconds: 4,
        initialCard: card,
        callbacks: {
          onCardChange: vi.fn(),
          onPhaseChange: (p) => phases.push(p),
          onTimeLeftChange: vi.fn(),
          onRevealBack: () => {
            revealCount += 1;
          },
          onPlaybackStateChange: vi.fn(),
          onComplete: () => {
            completedCount += 1;
          },
        },
      },
      {
        getAudioElement: () => audio as unknown as HTMLAudioElement,
        getCardById: async () => card,
        resolveAudioClip: async (req) => {
          resolvedClips.push({ text: req.text, language: req.language });
          return {
            cacheKey: `${req.text}|${req.language}`,
            audioBase64: "UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA",
            mimeType: "audio/mpeg",
            language: req.language,
          };
        },
        createBlobUrlFromBase64: () => `blob:speech-${++speechBlobCounter}`,
        createBlobUrlFromWav: (buf) => `blob:wav-${buf.byteLength}`,
        revokeBlobUrl: vi.fn(),
        getMediaSession: () => mediaSession as unknown as MediaSession,
        createMediaMetadata: (init) => init as unknown as MediaMetadata,
      }
    );

    engine.startAtCard(0, true);
    await flushMicrotasks(20);

    // Zero TTS calls for disabled germanExample or partizipII, AND duplicate "Wort1" only resolved ONCE (cached!)
    expect(resolvedClips).toEqual([
      { text: card.primaryMeaning, language: "fa" },
      { text: card.canonicalForm, language: "de" },
    ]);
    expect(revealCount).toBe(1);

    // 1. Finish meaning-1 -> gap -> word-a
    audio.simulateEnded(); // meaning-1 ends -> gap starts
    await flushMicrotasks(8);
    audio.simulateEnded(); // gap ends -> word-a starts
    await flushMicrotasks(8);
    expect(engine.getActivePlayingType()).toBe("word");

    // Disabling the OTHER duplicate ("word-b") while "word-a" is playing must NOT interrupt "word-a"
    const srcDuringWordA = audio.src;
    engine.updateAudioSettings({
      ...customAudioSettings,
      sequence: customAudioSettings.sequence!.map((s) =>
        s.id === "word-b" ? { ...s, enabled: false } : s
      ),
    });
    expect(engine.getActivePlayingType()).toBe("word");
    expect(audio.src).toBe(srcDuringWordA);

    // Pause & Resume mid-sequence on word-a preserves position
    audio.currentTime = 0.4;
    engine.pause();
    expect(audio.paused).toBe(true);
    engine.resume();
    expect(audio.paused).toBe(false);
    expect(audio.src).toBe(srcDuringWordA);
    expect(audio.currentTime).toBe(0.4);

    // Finish word-a -> gap after word-a is skipped automatically because word-b was disabled -> straight to countdown!
    audio.simulateEnded();
    await flushMicrotasks(8);
    expect(phases[phases.length - 1]).toBe("CARD_COUNTDOWN");
    expect(engine.getCountdownState()?.totalMs).toBe(4000);

    // Finish countdown -> session completes cleanly
    audio.simulateEnded();
    await flushMicrotasks(8);
    expect(completedCount).toBe(1);

    engine.destroy();
  });

  it("12b. Disabling the currently active duplicate step ID interrupts only that step and advances cleanly", async () => {
    const card = makeCard(1);
    const audio = new MockAudioElement();
    const mediaSession = new MockMediaSession();
    const phases: BackgroundReviewPhase[] = [];

    const seqSettings: QuickReviewAudioSettings = {
      word: true,
      partizipII: false,
      persianMeaning: false,
      germanExample: false,
      transformedExample: false,
      intervalSeconds: 1,
      sequence: [
        { id: "word-first", type: "word", enabled: true },
        { id: "word-second", type: "word", enabled: true },
      ],
    };

    const engine = new QuickReviewBackgroundAudioEngine(
      {
        cardIds: [card.id],
        startIndex: 0,
        audioSettings: seqSettings,
        durationSeconds: 3,
        initialCard: card,
        callbacks: {
          onCardChange: vi.fn(),
          onPhaseChange: (p) => phases.push(p),
          onTimeLeftChange: vi.fn(),
          onRevealBack: vi.fn(),
          onPlaybackStateChange: vi.fn(),
          onComplete: vi.fn(),
        },
      },
      {
        getAudioElement: () => audio as unknown as HTMLAudioElement,
        getCardById: async () => card,
        resolveAudioClip: async (req) => ({
          cacheKey: `${req.text}|${req.language}`,
          audioBase64: "UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA",
          mimeType: "audio/mpeg",
          language: req.language,
        }),
        createBlobUrlFromBase64: () => "blob:speech-word",
        createBlobUrlFromWav: (buf) => `blob:wav-${buf.byteLength}`,
        revokeBlobUrl: vi.fn(),
        getMediaSession: () => mediaSession as unknown as MediaSession,
        createMediaMetadata: (init) => init as unknown as MediaMetadata,
      }
    );

    engine.startAtCard(0, true);
    await flushMicrotasks(12);
    expect(engine.getActivePlayingType()).toBe("word");

    // Disable ONLY "word-first" while "word-first" is active -> advances cleanly to "word-second"
    engine.updateAudioSettings({
      ...seqSettings,
      sequence: [
        { id: "word-first", type: "word", enabled: false },
        { id: "word-second", type: "word", enabled: true },
      ],
    });
    await flushMicrotasks(6);
    expect(engine.getActivePlayingType()).toBe("word");

    // Now finish word-second -> countdown
    audio.simulateEnded();
    await flushMicrotasks(6);
    expect(phases[phases.length - 1]).toBe("CARD_COUNTDOWN");

    engine.destroy();
  });

  it("fires onCardCompleted ONLY on natural completion of full audio + countdown, never on pause, skip, error, or toggle preview", async () => {
    const cards = [makeCard(1), makeCard(2), makeCard(3)];
    const cardMap = new Map(cards.map((c) => [c.id, c]));
    const audio = new MockAudioElement();
    const mediaSession = new MockMediaSession();
    const completedCards: Array<{ index: number; id: string }> = [];

    const engine = new QuickReviewBackgroundAudioEngine(
      {
        cardIds: cards.map((c) => c.id),
        startIndex: 0,
        audioSettings: {
          word: true,
          partizipII: false,
          persianMeaning: false,
          germanExample: false,
          intervalSeconds: 1,
        },
        durationSeconds: 3,
        initialCard: cards[0],
        callbacks: {
          onCardChange: vi.fn(),
          onPhaseChange: vi.fn(),
          onTimeLeftChange: vi.fn(),
          onRevealBack: vi.fn(),
          onPlaybackStateChange: vi.fn(),
          onCardCompleted: (index, id) => {
            completedCards.push({ index, id });
          },
          onComplete: vi.fn(),
        },
      },
      {
        getAudioElement: () => audio as unknown as HTMLAudioElement,
        getCardById: async (id) => cardMap.get(id),
        resolveAudioClip: async (req) => ({
          cacheKey: `${req.text}|${req.language}`,
          audioBase64: "UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA",
          mimeType: "audio/mpeg",
          language: req.language,
        }),
        createBlobUrlFromBase64: () => "blob:speech",
        createBlobUrlFromWav: (buf) => `blob:wav-${buf.byteLength}`,
        revokeBlobUrl: vi.fn(),
        getMediaSession: () => mediaSession as unknown as MediaSession,
        createMediaMetadata: (init) => init as unknown as MediaMetadata,
      }
    );

    engine.startAtCard(0, true);
    await flushMicrotasks(12);

    // 1. Toggle preview during session must NOT trigger onCardCompleted
    engine.playSingleTogglePreview(cards[0], "word");
    await flushMicrotasks(6);
    audio.simulateEnded(); // ends preview word
    await flushMicrotasks(6);
    audio.simulateEnded(); // ends preview countdown
    await flushMicrotasks(6);
    expect(completedCards).toEqual([]);

    // 2. Manual skip before countdown completes must NOT trigger onCardCompleted
    engine.jumpToCard(0, true);
    await flushMicrotasks(10);
    audio.simulateEnded(); // word ends -> countdown starts
    await flushMicrotasks(6);
    engine.jumpToCard(1, true); // skip card 0 mid-countdown
    await flushMicrotasks(10);
    expect(completedCards).toEqual([]);

    // 3. Pause mid-countdown must NOT trigger onCardCompleted; error on countdown must NOT trigger
    audio.simulateEnded(); // card 1 word ends -> countdown starts
    await flushMicrotasks(6);
    engine.pause();
    expect(completedCards).toEqual([]);
    engine.resume();
    audio.emit("error"); // error during countdown advances without onCardCompleted
    await flushMicrotasks(10);
    expect(completedCards).toEqual([]);
    expect(engine.getCurrentCardIndex()).toBe(2);

    // 4. Natural full audio + countdown completion on card 2 DOES fire onCardCompleted once
    audio.simulateEnded(); // card 2 word ends -> countdown starts
    await flushMicrotasks(6);
    audio.simulateEnded(); // card 2 countdown completes naturally
    await flushMicrotasks(10);
    expect(completedCards).toEqual([{ index: 2, id: "card-3" }]);

    engine.destroy();
  });

  it("plays subtle transition sound ONLY between different flashcards (including loop wrap), never between intra-card audio steps or at checkpoints", async () => {
    const cards = [makeCard(1), makeCard(2), makeCard(3)];
    const cardMap = new Map(cards.map((c) => [c.id, c]));
    const audio = new MockAudioElement();
    const mediaSession = new MockMediaSession();
    const revokeSpy = vi.fn();
    const seenCardChanges: number[] = [];

    const transitionWavUrls = new Set<string>();
    let speechCounter = 0;

    const engine = new QuickReviewBackgroundAudioEngine(
      {
        cardIds: cards.map((c) => c.id),
        startIndex: 0,
        audioSettings: {
          word: true,
          partizipII: false,
          persianMeaning: true,
          germanExample: false,
          intervalSeconds: 1,
        },
        durationSeconds: 3,
        initialCard: cards[0],
        continuousLoop: true,
        cardTransitionSoundEnabled: true,
        cardTransitionSound: "soft_wood",
        shouldPauseAfterCard: (idx) => idx === 1, // checkpoint after card 2
        callbacks: {
          onCardChange: (idx) => seenCardChanges.push(idx),
          onPhaseChange: vi.fn(),
          onTimeLeftChange: vi.fn(),
          onRevealBack: vi.fn(),
          onPlaybackStateChange: vi.fn(),
          onCheckpointReached: vi.fn(),
          onComplete: vi.fn(),
        },
      },
      {
        getAudioElement: () => audio as unknown as HTMLAudioElement,
        getCardById: async (id) => cardMap.get(id),
        resolveAudioClip: async (req) => ({
          cacheKey: `${req.text}|${req.language}`,
          audioBase64: "UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA",
          mimeType: "audio/mpeg",
          language: req.language,
        }),
        createBlobUrlFromBase64: () => `blob:speech-${++speechCounter}`,
        createBlobUrlFromWav: (buf) => {
          const url = `blob:wav-${buf.byteLength}`;
          // soft_wood duration = 0.11s @ 22050Hz -> 2426 samples * 2 + 44 = 4896 bytes
          if (buf.byteLength === 4896) {
            transitionWavUrls.add(url);
          }
          return url;
        },
        revokeBlobUrl: revokeSpy,
        getMediaSession: () => mediaSession as unknown as MediaSession,
        createMediaMetadata: (init) => init as unknown as MediaMetadata,
      }
    );

    engine.startAtCard(0, true);
    await flushMicrotasks(12);
    expect(seenCardChanges).toEqual([0]);

    // Intra-card progression on Card 1: word -> gap -> persianMeaning -> countdown
    expect(transitionWavUrls.has(audio.src)).toBe(false);
    audio.simulateEnded(); // finish word -> gap
    await flushMicrotasks(6);
    expect(transitionWavUrls.has(audio.src)).toBe(false);
    audio.simulateEnded(); // finish gap -> persianMeaning
    await flushMicrotasks(6);
    expect(transitionWavUrls.has(audio.src)).toBe(false);
    audio.simulateEnded(); // finish persianMeaning -> countdown
    await flushMicrotasks(6);
    expect(transitionWavUrls.has(audio.src)).toBe(false);

    // Card 1 countdown finishes -> plays soft_wood transition sound BEFORE Card 2 starts!
    audio.simulateEnded();
    await flushMicrotasks(6);
    expect(transitionWavUrls.has(audio.src)).toBe(true);
    expect(seenCardChanges).toEqual([0]); // Card 2 has not begun until transition finishes

    // Transition sound finishes -> Card 2 begins cleanly without speech overlap
    audio.simulateEnded();
    await flushMicrotasks(8);
    expect(seenCardChanges).toEqual([0, 1]);
    expect(audio.src.startsWith("blob:speech-")).toBe(true);

    // Finish Card 2 (word, gap, meaning, countdown) -> hits checkpoint pause!
    for (let s = 0; s < 4; s++) {
      audio.simulateEnded();
      await flushMicrotasks(6);
    }
    // Must pause at checkpoint and play checkpoint chime (0.72s @ 22050Hz -> 31796 bytes), NOT transition sound
    expect(engine.isPausedAtCheckpoint()).toBe(true);
    expect(audio.src).toBe("blob:wav-31796");
    expect(transitionWavUrls.has(audio.src)).toBe(false);

    // Finish checkpoint chime
    audio.simulateEnded();
    await flushMicrotasks(4);

    // Jump to Card 3 (index 2) and finish it -> continuousLoop wraps Card 3 -> Card 1 WITH transition sound!
    engine.jumpToCard(2, true);
    await flushMicrotasks(10);
    expect(seenCardChanges).toEqual([0, 1, 2]);
    for (let s = 0; s < 4; s++) {
      audio.simulateEnded();
      await flushMicrotasks(6);
    }
    expect(transitionWavUrls.has(audio.src)).toBe(true);
    audio.simulateEnded();
    await flushMicrotasks(8);
    expect(seenCardChanges).toEqual([0, 1, 2, 0]);

    engine.destroy();
    expect(revokeSpy).toHaveBeenCalledWith("blob:wav-4896");
  });

  it("14. Fires onCheckpointChimeFinished strictly after checkpoint chime finishes so checkpoint music never overlaps", async () => {
    const cards = [makeCard(1), makeCard(2)];
    const cardMap = new Map(cards.map((c) => [c.id, c]));
    const audio = new MockAudioElement();
    const mediaSession = new MockMediaSession();
    const events: string[] = [];

    const engine = new QuickReviewBackgroundAudioEngine(
      {
        cardIds: cards.map((c) => c.id),
        startIndex: 0,
        durationSeconds: 3,
        audioSettings: {
          word: true,
          partizipII: false,
          persianMeaning: false,
          germanExample: false,
          intervalSeconds: 0.5,
        },
        initialCard: cards[0],
        shouldPauseAfterCard: (idx) => idx === 0,
        shouldPlayPauseSound: () => true,
        callbacks: {
          onCardChange: vi.fn(),
          onPhaseChange: vi.fn(),
          onTimeLeftChange: vi.fn(),
          onRevealBack: vi.fn(),
          onPlaybackStateChange: vi.fn(),
          onComplete: vi.fn(),
          onCheckpointReached: () => events.push("checkpoint_reached"),
          onCheckpointChimeFinished: () => events.push("chime_finished"),
        },
      },
      {
        getAudioElement: () => audio as unknown as HTMLAudioElement,
        getCardById: async (id) => cardMap.get(id),
        resolveAudioClip: async (req) => ({
          cacheKey: `${req.text}|${req.language}`,
          audioBase64: "UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA",
          mimeType: "audio/mpeg",
          language: req.language,
        }),
        createBlobUrlFromBase64: () => "blob:speech",
        createBlobUrlFromWav: (buf) => `blob:wav-${buf.byteLength}`,
        revokeBlobUrl: vi.fn(),
        getMediaSession: () => mediaSession as unknown as MediaSession,
        createMediaMetadata: (init) => init as unknown as MediaMetadata,
      }
    );

    engine.startAtCard(0, true);
    await flushMicrotasks(10);

    // Finish word -> countdown -> hits checkpoint after Card 1
    audio.simulateEnded();
    await flushMicrotasks(6);
    audio.simulateEnded();
    await flushMicrotasks(6);

    // Checkpoint reached and chime is currently playing — chime_finished must NOT have fired yet!
    expect(events).toEqual(["checkpoint_reached"]);
    expect(audio.src).toBe("blob:wav-31796");

    // Chime finishes -> NOW onCheckpointChimeFinished fires and shared audio stays paused
    audio.simulateEnded();
    await flushMicrotasks(4);
    expect(events).toEqual(["checkpoint_reached", "chime_finished"]);
    expect(audio.paused).toBe(true);

    engine.destroy();
  });
});



