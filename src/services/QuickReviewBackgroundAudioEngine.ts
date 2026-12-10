import { AudioService, type ResolvedAudioClip } from "./AudioService";
import { AudioCache } from "./tts/AudioCache";
import { flashcardRepo } from "../repositories";
import {
  getQuickReviewItemAudio,
  type QuickReviewAudioType,
} from "../utils/quickReviewAudio";
import {
  getEffectiveAudioSequence,
  resolveQuickReviewAudioSettings,
} from "../utils/audioSequence";
import { buildPeriodicPauseChimeWavBuffer } from "../utils/periodicPauseChime";
import {
  buildCardTransitionSoundWavBuffer,
  DEFAULT_CARD_TRANSITION_SOUND,
  normalizeCardTransitionSound,
} from "../utils/cardTransitionSound";
import type {
  CardTransitionSoundId,
  Flashcard,
  QuickReviewAudioSettings,
  SupportedTTSLanguage,
} from "../types";

export type BackgroundReviewPhase = "AUDIO_PLAYING" | "CARD_COUNTDOWN";

export type BackgroundTimelineSegment =
  | {
      kind: "speech";
      stepId: string;
      audioType: QuickReviewAudioType;
      text: string;
      language: SupportedTTSLanguage;
      cardIndex: number;
      revealBack: boolean;
    }
  | {
      kind: "gap";
      durationSec: number;
      cardIndex: number;
    }
  | {
      kind: "countdown";
      durationSec: number;
      cardIndex: number;
    };

export interface BackgroundEngineCallbacks {
  onCardChange: (cardIndex: number, card: Flashcard) => void;
  onPhaseChange: (phase: BackgroundReviewPhase) => void;
  onTimeLeftChange: (timeLeftMs: number) => void;
  onRevealBack: () => void;
  onPlaybackStateChange: (isPlaying: boolean) => void;
  onComplete: () => void;
  onCardCompleted?: (cardIndex: number, cardId: string) => void;
  onLoopCycleRestart?: () => void;
  onCheckpointReached?: (cardIndex: number) => void;
  onCheckpointChimeFinished?: () => void;
  onCheckpointChimeFailed?: () => void;
  onMediaNext?: () => void;
  onMediaPrevious?: () => void;
  getMediaSubtitle?: (cardIndex: number, totalCards: number) => string;
  getCheckpointMediaTitle?: (cardIndex: number, totalCards: number) => string;
}

export interface BackgroundEngineDeps {
  getAudioElement?: () => HTMLAudioElement;
  resolveAudioClip?: (options: {
    text: string;
    language: SupportedTTSLanguage;
    speed?: number;
  }) => Promise<ResolvedAudioClip | null>;
  getCardById?: (cardId: string) => Promise<Flashcard | undefined>;
  createBlobUrlFromBase64?: (base64: string, mimeType: string) => string;
  createBlobUrlFromWav?: (buffer: ArrayBuffer) => string;
  revokeBlobUrl?: (url: string) => void;
  getMediaSession?: () => MediaSession | null;
  createMediaMetadata?: (init: MediaMetadataInit) => MediaMetadata;
}

const PRELOAD_LOOKAHEAD_CARDS = 3;
const MAX_SPEECH_BLOB_CACHE = 36;
const KEEPALIVE_DURATION_SEC = 2;

/**
 * Generates a valid 16-bit mono PCM WAV buffer of the requested duration.
 * Uses an imperceptible ±1 LSB dither (-90 dBFS) so mobile OS/browser hardware
 * audio pipelines keep the foreground media session active during pauses and
 * card countdowns without relying on throttled JS timers.
 */
export function buildQuietWavBuffer(
  durationSec: number,
  sampleRate = 8000
): ArrayBuffer {
  const safeDuration = Math.max(0.05, Math.min(120, durationSec));
  const numSamples = Math.max(1, Math.round(safeDuration * sampleRate));
  const bytesPerSample = 2;
  const dataSize = numSamples * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * bytesPerSample, true);
  view.setUint16(32, bytesPerSample, true);
  view.setUint16(34, 16, true); // Bits per sample
  writeString(36, "data");
  view.setUint32(40, dataSize, true);

  // Subtle -90 dBFS alternating LSB sample (completely inaudible)
  for (let i = 0; i < numSamples; i++) {
    view.setInt16(44 + i * 2, i % 2 === 0 ? 1 : -1, true);
  }

  return buffer;
}

/**
 * Builds the strictly sequential audio-driven timeline for a single card:
 * enabled speech segments separated by intervalSeconds quiet WAV gaps,
 * followed by a full durationSeconds quiet WAV countdown segment.
 */
export function buildCardAudioTimeline(
  card: Flashcard,
  cardIndex: number,
  audioSettings: QuickReviewAudioSettings,
  durationSeconds: number
): BackgroundTimelineSegment[] {
  const segments: BackgroundTimelineSegment[] = [];
  const effectiveSequence = getEffectiveAudioSequence(audioSettings);
  const speechItems: Array<{
    stepId: string;
    audioType: QuickReviewAudioType;
    text: string;
    language: SupportedTTSLanguage;
  }> = [];

  for (const step of effectiveSequence) {
    if (!step.enabled) continue;
    const itemAudio = getQuickReviewItemAudio(card, step.type);
    if (itemAudio) {
      speechItems.push({
        stepId: step.id,
        audioType: step.type,
        text: itemAudio.text,
        language: itemAudio.language,
      });
    }
  }

  const gapSec = Math.max(0, audioSettings.intervalSeconds ?? 1);
  for (let i = 0; i < speechItems.length; i++) {
    const item = speechItems[i];
    segments.push({
      kind: "speech",
      stepId: item.stepId,
      audioType: item.audioType,
      text: item.text,
      language: item.language,
      cardIndex,
      revealBack:
        item.audioType === "persianMeaning" ||
        item.audioType === "germanExample" ||
        item.audioType === "transformedExample",
    });
    if (i < speechItems.length - 1 && gapSec > 0) {
      segments.push({
        kind: "gap",
        durationSec: gapSec,
        cardIndex,
      });
    }
  }

  const safeCardDuration = Math.max(0.25, durationSeconds || 3);
  segments.push({
    kind: "countdown",
    durationSec: safeCardDuration,
    cardIndex,
  });

  return segments;
}

let sharedBackgroundAudio: HTMLAudioElement | null = null;
let sharedPrimerBlobUrl: string | null = null;

function getOrCreateSharedAudioElement(): HTMLAudioElement {
  if (!sharedBackgroundAudio) {
    const audio = new Audio();
    audio.preload = "auto";
    audio.setAttribute("playsinline", "true");
    sharedBackgroundAudio = audio;
  }
  return sharedBackgroundAudio;
}

export class QuickReviewBackgroundAudioEngine {
  private audio: HTMLAudioElement | null = null;
  private cardIds: string[] = [];
  private currentCardIndex = 0;
  private durationSeconds = 3;
  private speechRate = 1.0;
  private audioSettings: QuickReviewAudioSettings;
  private callbacks: BackgroundEngineCallbacks;
  private deps: Required<BackgroundEngineDeps>;

  private cardCache = new Map<string, Flashcard>();
  private speechBlobCache = new Map<string, string>();
  private inFlightSpeechPreloads = new Map<string, Promise<string | null>>();
  private quietWavUrlCache = new Map<number, string>();
  private chimeWavUrl: string | null = null;
  private transitionWavUrlCache = new Map<CardTransitionSoundId, string>();

  private currentTimeline: BackgroundTimelineSegment[] = [];
  private currentSegmentIndex = -1;
  private lastSegmentPlayedSpeech = false;
  private isPaused = true;
  private isCheckpointPaused = false;
  private isPlayingCheckpointChime = false;
  private isPlayingTransitionSound = false;
  private pendingTransition: {
    nextIdx: number;
    didLoop: boolean;
    token: number;
  } | null = null;
  private isDestroyed = false;
  private isBufferingKeepalive = false;
  private internalAction = false;
  private pendingPlaySrc: string | null = null;
  private activeSegmentSrc: string | null = null;
  private runToken = 0;
  private activePlayingType: QuickReviewAudioType | null = null;
  private activePlayingStepId: string | null = null;
  private isTogglePreview = false;
  private continuousLoop = false;
  private cardTransitionSoundEnabled = false;
  private cardTransitionSound: CardTransitionSoundId =
    DEFAULT_CARD_TRANSITION_SOUND;
  private shouldPauseAfterCard?: (cardIndex: number) => boolean;
  private shouldPlayPauseSound?: () => boolean;

  private boundOnEnded: () => void;
  private boundOnError: () => void;
  private boundOnTimeUpdate: () => void;
  private boundOnPause: () => void;
  private boundOnPlay: () => void;
  private boundOnPlaying: () => void;

  /**
   * Synchronously blesses the shared persistent HTMLAudioElement inside a direct
   * user click/tap gesture (e.g. Start Quick Review or Play button) so Android Chrome
   * and installed PWAs allow uninterrupted background audio transitions after screen lock.
   */
  static primeOnUserGesture(): void {
    if (typeof window === "undefined") return;
    try {
      const audio = getOrCreateSharedAudioElement();
      if (!audio.paused && audio.src) {
        return;
      }
      if (!sharedPrimerBlobUrl) {
        const wav = buildQuietWavBuffer(0.08);
        sharedPrimerBlobUrl = URL.createObjectURL(
          new Blob([wav], { type: "audio/wav" })
        );
      }
      audio.loop = false;
      audio.src = sharedPrimerBlobUrl;
      const playPromise = audio.play();
      if (playPromise && typeof playPromise.then === "function") {
        playPromise
          .then(() => {
            if (audio.src === sharedPrimerBlobUrl) {
              try {
                audio.pause();
                audio.currentTime = 0;
              } catch {}
            }
          })
          .catch(() => {});
      }
    } catch {
      // Ignore environments without HTMLAudio support
    }
  }

  constructor(
    options: {
      cardIds: string[];
      startIndex: number;
      audioSettings: QuickReviewAudioSettings;
      durationSeconds: number;
      speechRate?: number;
      initialCard?: Flashcard | null;
      continuousLoop?: boolean;
      cardTransitionSoundEnabled?: boolean;
      cardTransitionSound?: CardTransitionSoundId;
      shouldPauseAfterCard?: (cardIndex: number) => boolean;
      shouldPlayPauseSound?: () => boolean;
      callbacks: BackgroundEngineCallbacks;
    },
    deps: BackgroundEngineDeps = {}
  ) {
    this.cardIds = [...options.cardIds];
    this.currentCardIndex = Math.max(
      0,
      Math.min(options.startIndex, Math.max(0, options.cardIds.length - 1))
    );
    this.audioSettings = resolveQuickReviewAudioSettings(options.audioSettings);
    this.durationSeconds = options.durationSeconds || 3;
    this.speechRate = options.speechRate || 1.0;
    this.continuousLoop = Boolean(options.continuousLoop);
    this.cardTransitionSoundEnabled = Boolean(
      options.cardTransitionSoundEnabled
    );
    this.cardTransitionSound = normalizeCardTransitionSound(
      options.cardTransitionSound
    );
    this.shouldPauseAfterCard = options.shouldPauseAfterCard;
    this.shouldPlayPauseSound = options.shouldPlayPauseSound;
    this.callbacks = options.callbacks;

    if (options.initialCard) {
      this.cardCache.set(options.initialCard.id, options.initialCard);
    }

    this.deps = {
      getAudioElement: deps.getAudioElement || getOrCreateSharedAudioElement,
      resolveAudioClip:
        deps.resolveAudioClip ||
        ((req) =>
          AudioService.resolveAudioClip({
            text: req.text,
            language: req.language,
            speed: req.speed,
          })),
      getCardById: deps.getCardById || ((id) => flashcardRepo.getById(id)),
      createBlobUrlFromBase64:
        deps.createBlobUrlFromBase64 ||
        ((base64, mimeType) => AudioCache.base64ToBlobUrl(base64, mimeType)),
      createBlobUrlFromWav:
        deps.createBlobUrlFromWav ||
        ((buffer) =>
          URL.createObjectURL(new Blob([buffer], { type: "audio/wav" }))),
      revokeBlobUrl:
        deps.revokeBlobUrl ||
        ((url) => {
          try {
            URL.revokeObjectURL(url);
          } catch {}
        }),
      getMediaSession:
        deps.getMediaSession ||
        (() =>
          typeof navigator !== "undefined" && "mediaSession" in navigator
            ? navigator.mediaSession
            : null),
      createMediaMetadata:
        deps.createMediaMetadata ||
        ((init) => new MediaMetadata(init)),
    };

    this.boundOnEnded = this.handleAudioEnded.bind(this);
    this.boundOnError = this.handleAudioError.bind(this);
    this.boundOnTimeUpdate = this.handleTimeUpdate.bind(this);
    this.boundOnPause = this.handleExternalPause.bind(this);
    this.boundOnPlay = this.handleExternalPlay.bind(this);
    this.boundOnPlaying = this.handleAudioPlaying.bind(this);

    this.attachAudioElement();
    this.registerMediaSessionHandlers();
  }

  private attachAudioElement(): void {
    const audio = this.deps.getAudioElement();
    this.audio = audio;
    audio.addEventListener("ended", this.boundOnEnded);
    audio.addEventListener("error", this.boundOnError);
    audio.addEventListener("timeupdate", this.boundOnTimeUpdate);
    audio.addEventListener("pause", this.boundOnPause);
    audio.addEventListener("play", this.boundOnPlay);
    audio.addEventListener("playing", this.boundOnPlaying);
  }

  private detachAudioElement(): void {
    if (!this.audio) return;
    this.audio.removeEventListener("ended", this.boundOnEnded);
    this.audio.removeEventListener("error", this.boundOnError);
    this.audio.removeEventListener("timeupdate", this.boundOnTimeUpdate);
    this.audio.removeEventListener("pause", this.boundOnPause);
    this.audio.removeEventListener("play", this.boundOnPlay);
    this.audio.removeEventListener("playing", this.boundOnPlaying);
  }

  private registerMediaSessionHandlers(): void {
    const ms = this.deps.getMediaSession();
    if (!ms) return;
    const safeSet = (
      action: MediaSessionAction,
      handler: MediaSessionActionHandler | null
    ) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        // Ignore unsupported actions on older browsers
      }
    };

    safeSet("play", () => {
      if (this.isCheckpointPaused) return;
      this.resume();
    });
    safeSet("pause", () => {
      this.pause();
    });
    safeSet("stop", () => {
      this.pause();
    });
    safeSet("nexttrack", () => {
      if (this.isCheckpointPaused) return;
      if (this.callbacks.onMediaNext) {
        this.callbacks.onMediaNext();
      } else {
        this.jumpToCard(this.currentCardIndex + 1, !this.isPaused);
      }
    });
    safeSet("previoustrack", () => {
      if (this.isCheckpointPaused) return;
      if (this.callbacks.onMediaPrevious) {
        this.callbacks.onMediaPrevious();
      } else if (this.currentCardIndex > 0) {
        this.jumpToCard(this.currentCardIndex - 1, !this.isPaused);
      }
    });
  }

  private clearMediaSession(): void {
    const ms = this.deps.getMediaSession();
    if (!ms) return;
    try {
      ms.playbackState = "none";
      ms.metadata = null;
    } catch {}
    const actions: MediaSessionAction[] = [
      "play",
      "pause",
      "stop",
      "nexttrack",
      "previoustrack",
    ];
    for (const action of actions) {
      try {
        ms.setActionHandler(action, null);
      } catch {}
    }
  }

  private updateMediaSessionMetadata(card: Flashcard, cardIndex: number): void {
    const ms = this.deps.getMediaSession();
    if (!ms) return;
    try {
      const title = (card.canonicalForm || card.term || "Quick Review").trim();
      const subtitle = this.callbacks.getMediaSubtitle
        ? this.callbacks.getMediaSubtitle(cardIndex, this.cardIds.length)
        : `${cardIndex + 1} / ${this.cardIds.length}`;
      const artwork: MediaImage[] = [
        { src: "/pwa-192x192.png", sizes: "192x192", type: "image/png" },
        { src: "/pwa-512x512.png", sizes: "512x512", type: "image/png" },
      ];
      ms.metadata = this.deps.createMediaMetadata({
        title,
        artist: subtitle,
        album: card.primaryMeaning || "Quick Review",
        artwork,
      });
    } catch {
      // Ignore if MediaMetadata is unavailable in test/browser env
    }
  }

  private setMediaPlaybackState(state: MediaSessionPlaybackState): void {
    const ms = this.deps.getMediaSession();
    if (!ms) return;
    try {
      ms.playbackState = state;
    } catch {}
  }

  private getSpeechCacheKey(text: string, language: SupportedTTSLanguage): string {
    const isSlow = this.speechRate < 0.95;
    return AudioCache.getCacheKey(text, language, isSlow);
  }

  private getQuietWavUrl(durationSec: number): string {
    const keyMs = Math.max(50, Math.round(durationSec * 1000));
    const existing = this.quietWavUrlCache.get(keyMs);
    if (existing) return existing;
    const buffer = buildQuietWavBuffer(keyMs / 1000);
    const url = this.deps.createBlobUrlFromWav(buffer);
    this.quietWavUrlCache.set(keyMs, url);
    return url;
  }

  private getChimeWavUrl(): string {
    if (this.chimeWavUrl) return this.chimeWavUrl;
    const buffer = buildPeriodicPauseChimeWavBuffer();
    this.chimeWavUrl = this.deps.createBlobUrlFromWav(buffer);
    return this.chimeWavUrl;
  }

  private getTransitionWavUrl(soundId: CardTransitionSoundId): string {
    const safeId = normalizeCardTransitionSound(soundId);
    const existing = this.transitionWavUrlCache.get(safeId);
    if (existing) return existing;
    const buffer = buildCardTransitionSoundWavBuffer(safeId);
    const url = this.deps.createBlobUrlFromWav(buffer);
    this.transitionWavUrlCache.set(safeId, url);
    return url;
  }

  private clearTransitionState(): void {
    this.isPlayingTransitionSound = false;
    this.pendingTransition = null;
  }

  private storeSpeechBlobUrl(key: string, url: string): void {
    if (this.speechBlobCache.has(key)) {
      const prev = this.speechBlobCache.get(key)!;
      if (prev === url) return;
      this.speechBlobCache.delete(key);
    }
    this.speechBlobCache.set(key, url);
    while (this.speechBlobCache.size > MAX_SPEECH_BLOB_CACHE) {
      const oldestKey = this.speechBlobCache.keys().next().value;
      if (!oldestKey) break;
      const oldestUrl = this.speechBlobCache.get(oldestKey);
      this.speechBlobCache.delete(oldestKey);
      if (oldestUrl && oldestUrl !== this.audio?.src) {
        this.deps.revokeBlobUrl(oldestUrl);
      }
    }
  }

  private async ensureCardLoaded(cardId: string): Promise<Flashcard | null> {
    const cached = this.cardCache.get(cardId);
    if (cached) return cached;
    try {
      const loaded = await this.deps.getCardById(cardId);
      if (loaded) {
        this.cardCache.set(cardId, loaded);
        return loaded;
      }
    } catch (err) {
      console.warn("[BackgroundAudioEngine] Failed to load card:", cardId, err);
    }
    return null;
  }

  private preloadSpeechSegment(
    text: string,
    language: SupportedTTSLanguage
  ): Promise<string | null> {
    const key = this.getSpeechCacheKey(text, language);
    const cachedUrl = this.speechBlobCache.get(key);
    if (cachedUrl) return Promise.resolve(cachedUrl);

    const existingInFlight = this.inFlightSpeechPreloads.get(key);
    if (existingInFlight) return existingInFlight;

    const work = (async (): Promise<string | null> => {
      const resolved = await this.deps.resolveAudioClip({
        text,
        language,
        speed: this.speechRate,
      });
      if (!resolved || this.isDestroyed) return null;

      const afterWait = this.speechBlobCache.get(key);
      if (afterWait) return afterWait;

      try {
        const blobUrl = this.deps.createBlobUrlFromBase64(
          resolved.audioBase64,
          resolved.mimeType
        );
        this.storeSpeechBlobUrl(key, blobUrl);
        return blobUrl;
      } catch (err) {
        console.warn("[BackgroundAudioEngine] Failed to decode clip blob:", err);
        return null;
      }
    })();

    this.inFlightSpeechPreloads.set(key, work);
    return work.finally(() => {
      if (this.inFlightSpeechPreloads.get(key) === work) {
        this.inFlightSpeechPreloads.delete(key);
      }
    });
  }

  /**
   * Proactively preloads card objects and their enabled TTS clips for the current
   * card plus the next PRELOAD_LOOKAHEAD_CARDS cards so transitions happen synchronously
   * inside audio.onended without network gaps while the screen is locked.
   */
  private preloadLookahead(fromIndex: number, token: number): void {
    const total = this.cardIds.length;
    if (total === 0) return;

    const indicesToPreload: number[] = [];
    const maxCount = Math.min(total, PRELOAD_LOOKAHEAD_CARDS + 1);
    for (let offset = 0; offset < maxCount; offset++) {
      const rawIdx = fromIndex + offset;
      if (rawIdx < total) {
        indicesToPreload.push(rawIdx);
      } else if (this.continuousLoop) {
        indicesToPreload.push(rawIdx % total);
      } else {
        break;
      }
    }

    // Warm quiet WAV URLs for gap, countdown & checkpoint chime upfront
    const gapSec = this.audioSettings.intervalSeconds ?? 1;
    if (gapSec > 0) this.getQuietWavUrl(gapSec);
    if (this.durationSeconds > 0) this.getQuietWavUrl(this.durationSeconds);
    this.getQuietWavUrl(KEEPALIVE_DURATION_SEC);
    if (this.shouldPauseAfterCard) {
      this.getChimeWavUrl();
    }
    if (this.cardTransitionSoundEnabled && this.cardIds.length > 1) {
      this.getTransitionWavUrl(this.cardTransitionSound);
    }

    const effectiveSequence = getEffectiveAudioSequence(this.audioSettings);

    (async () => {
      for (const idx of indicesToPreload) {
        if (this.isDestroyed || token !== this.runToken) return;
        const cardId = this.cardIds[idx];
        const card = await this.ensureCardLoaded(cardId);
        if (!card || this.isDestroyed || token !== this.runToken) continue;

        const seenClips = new Set<string>();
        for (const step of effectiveSequence) {
          if (this.isDestroyed || token !== this.runToken) return;
          if (!step.enabled) continue;
          const item = getQuickReviewItemAudio(card, step.type);
          if (!item) continue;
          const clipKey = `${item.language}|${item.text}`;
          if (seenClips.has(clipKey)) continue;
          seenClips.add(clipKey);
          await this.preloadSpeechSegment(item.text, item.language);
        }

        if (this.shouldPauseAfterCard?.(idx)) {
          break;
        }
      }
    })().catch(() => {});
  }

  /**
   * Starts or jumps playback to a specific card index.
   */
  public startAtCard(cardIndex: number, shouldPlay: boolean): void {
    if (this.isDestroyed) return;
    if (cardIndex < 0 || cardIndex >= this.cardIds.length) {
      this.completeSession();
      return;
    }

    const token = ++this.runToken;
    this.currentCardIndex = cardIndex;
    this.isPaused = !shouldPlay;
    this.isCheckpointPaused = false;
    this.isPlayingCheckpointChime = false;
    this.clearTransitionState();
    this.isBufferingKeepalive = false;
    this.activePlayingType = null;
    this.activePlayingStepId = null;
    this.activeSegmentSrc = null;

    const cardId = this.cardIds[cardIndex];
    const cachedCard = this.cardCache.get(cardId);

    if (cachedCard) {
      this.beginCardSynchronously(cachedCard, cardIndex, shouldPlay, token);
      return;
    }

    // Card not yet in memory cache: keep audio alive while loading from IndexedDB
    if (shouldPlay) {
      this.startKeepaliveAudio();
    }
    this.ensureCardLoaded(cardId).then((loaded) => {
      if (this.isDestroyed || token !== this.runToken) return;
      if (!loaded) {
        // Missing card: advance to next
        this.advanceToNextCard(token);
        return;
      }
      this.beginCardSynchronously(loaded, cardIndex, !this.isPaused, token);
    });
  }

  public jumpToCard(cardIndex: number, shouldPlay = !this.isPaused): void {
    this.startAtCard(cardIndex, shouldPlay);
  }

  public getCurrentCardIndex(): number {
    return this.currentCardIndex;
  }

  public isPausedAtCheckpoint(): boolean {
    return this.isCheckpointPaused;
  }

  public getActivePlayingType(): QuickReviewAudioType | null {
    return this.activePlayingType;
  }

  /**
   * Returns the authoritative remaining countdown state from the active audio
   * timeline without mutating engine state, or null when not in a countdown segment.
   */
  public getCountdownState(): {
    remainingMs: number;
    totalMs: number;
    isPlaying: boolean;
  } | null {
    if (this.isDestroyed || this.isPlayingTransitionSound) return null;
    const segment = this.currentTimeline[this.currentSegmentIndex];
    if (!segment || segment.kind !== "countdown") {
      return null;
    }
    const totalMs = Math.max(1, Math.round(segment.durationSec * 1000));
    const hasLoadedSegment =
      this.activeSegmentSrc !== null &&
      this.audio?.src === this.activeSegmentSrc;
    const currentTimeSec = hasLoadedSegment ? this.audio?.currentTime || 0 : 0;
    const remainingMs = Math.max(
      0,
      Math.min(
        totalMs,
        Math.round((segment.durationSec - currentTimeSec) * 1000)
      )
    );
    return {
      remainingMs,
      totalMs,
      isPlaying:
        hasLoadedSegment &&
        !this.isPaused &&
        !this.isBufferingKeepalive &&
        Boolean(this.audio && !this.audio.paused),
    };
  }

  public updateCardData(updatedCard: Flashcard): void {
    this.cardCache.set(updatedCard.id, updatedCard);
  }

  private isStepStillEnabled(
    stepId: string,
    fallbackType: QuickReviewAudioType
  ): boolean {
    const seq = this.audioSettings.sequence;
    if (Array.isArray(seq)) {
      const matched = seq.find((s) => s.id === stepId);
      if (matched) return matched.enabled;
      if (stepId.startsWith("preview_")) {
        return Boolean(this.audioSettings[fallbackType]);
      }
      return false;
    }
    return Boolean(this.audioSettings[fallbackType]);
  }

  public updateAudioSettings(next: QuickReviewAudioSettings): void {
    this.audioSettings = resolveQuickReviewAudioSettings(next);
    if (
      this.activePlayingStepId &&
      this.activePlayingType &&
      !this.isStepStillEnabled(this.activePlayingStepId, this.activePlayingType)
    ) {
      const token = this.runToken;
      this.activePlayingStepId = null;
      this.activePlayingType = null;
      this.lastSegmentPlayedSpeech = false;
      this.advanceSegment(token);
    }
    // Preload newly enabled items for upcoming cards
    this.preloadLookahead(this.currentCardIndex, this.runToken);
  }

  public stopActiveTypeIfMatching(type: QuickReviewAudioType): void {
    if (this.activePlayingType !== type) return;
    const token = this.runToken;
    this.activePlayingType = null;
    this.activePlayingStepId = null;
    this.lastSegmentPlayedSpeech = false;
    this.advanceSegment(token);
  }

  public stopActiveStepIfMatching(stepId: string): void {
    if (this.activePlayingStepId !== stepId) return;
    const token = this.runToken;
    this.activePlayingStepId = null;
    this.activePlayingType = null;
    this.lastSegmentPlayedSpeech = false;
    this.advanceSegment(token);
  }

  /**
   * Plays a single newly toggled audio item on the current card (foreground user action),
   * then continues cleanly into the remaining timeline (countdown).
   */
  public playSingleTogglePreview(card: Flashcard, type: QuickReviewAudioType): void {
    if (this.isDestroyed) return;
    const item = getQuickReviewItemAudio(card, type);
    if (!item) return;

    const token = ++this.runToken;
    this.clearTransitionState();
    this.isPaused = false;
    this.isTogglePreview = true;
    this.callbacks.onPlaybackStateChange(true);
    this.setMediaPlaybackState("playing");

    const previewTimeline: BackgroundTimelineSegment[] = [
      {
        kind: "speech",
        stepId: `preview_${type}`,
        audioType: type,
        text: item.text,
        language: item.language,
        cardIndex: this.currentCardIndex,
        revealBack:
          type === "persianMeaning" ||
          type === "germanExample" ||
          type === "transformedExample",
      },
      {
        kind: "countdown",
        durationSec: Math.max(0.25, this.durationSeconds || 3),
        cardIndex: this.currentCardIndex,
      },
    ];
    this.currentTimeline = previewTimeline;
    this.currentSegmentIndex = 0;
    this.playSegment(0, token);
  }

  private beginCardSynchronously(
    card: Flashcard,
    cardIndex: number,
    shouldPlay: boolean,
    token: number
  ): void {
    this.currentTimeline = buildCardAudioTimeline(
      card,
      cardIndex,
      this.audioSettings,
      this.durationSeconds
    );
    this.currentSegmentIndex = 0;
    this.lastSegmentPlayedSpeech = false;
    this.activeSegmentSrc = null;
    this.isTogglePreview = false;

    this.callbacks.onCardChange(cardIndex, card);
    this.callbacks.onTimeLeftChange(Math.round(this.durationSeconds * 1000));
    this.updateMediaSessionMetadata(card, cardIndex);

    // Kick off lookahead preloading for this card + next 3 cards
    this.preloadLookahead(cardIndex, token);

    if (!shouldPlay) {
      this.isPaused = true;
      this.internalPauseAudio();
      this.callbacks.onPhaseChange("CARD_COUNTDOWN");
      this.callbacks.onPlaybackStateChange(false);
      this.setMediaPlaybackState("paused");
      return;
    }

    this.isPaused = false;
    this.callbacks.onPlaybackStateChange(true);
    this.setMediaPlaybackState("playing");
    this.playSegment(0, token);
  }

  private playSegment(segmentIndex: number, token: number): void {
    if (this.isDestroyed || token !== this.runToken) return;

    if (segmentIndex >= this.currentTimeline.length) {
      this.advanceToNextCard(token);
      return;
    }

    const segment = this.currentTimeline[segmentIndex];
    this.currentSegmentIndex = segmentIndex;

    if (segment.kind === "speech") {
      // Respect dynamic toggle-off or step deletion during playback
      if (!this.isStepStillEnabled(segment.stepId, segment.audioType)) {
        this.playSegment(segmentIndex + 1, token);
        return;
      }

      this.activePlayingType = segment.audioType;
      this.activePlayingStepId = segment.stepId;
      this.callbacks.onPhaseChange("AUDIO_PLAYING");
      this.callbacks.onTimeLeftChange(Math.round(this.durationSeconds * 1000));
      if (segment.revealBack) {
        this.callbacks.onRevealBack();
      }

      const key = this.getSpeechCacheKey(segment.text, segment.language);
      const preloadedUrl = this.speechBlobCache.get(key);
      if (preloadedUrl) {
        this.lastSegmentPlayedSpeech = true;
        this.playBlobOnAudioElement(preloadedUrl, false, token);
        return;
      }

      // Clip not yet preloaded: keep audio element active with quiet keepalive while resolving
      this.startKeepaliveAudio();
      this.preloadSpeechSegment(segment.text, segment.language).then((url) => {
        if (this.isDestroyed || token !== this.runToken) return;
        if (!url) {
          // Graceful skip if offline & uncached or transient synthesis failure
          this.activePlayingType = null;
          this.activePlayingStepId = null;
          this.isBufferingKeepalive = false;
          this.lastSegmentPlayedSpeech = false;
          if (!this.isPaused) {
            this.playSegment(segmentIndex + 1, token);
          }
          return;
        }
        this.isBufferingKeepalive = false;
        this.lastSegmentPlayedSpeech = true;
        if (this.isPaused) {
          // Stage the resolved clip so resume() plays it immediately
          this.stageBlobWhilePaused(url);
          return;
        }
        this.playBlobOnAudioElement(url, false, token);
      });
      return;
    }

    if (segment.kind === "gap") {
      this.activePlayingType = null;
      this.activePlayingStepId = null;
      // Skip gap if no preceding speech actually played or no subsequent enabled speech remains
      const hasRemainingSpeech = this.currentTimeline
        .slice(segmentIndex + 1)
        .some(
          (s) =>
            s.kind === "speech" &&
            this.isStepStillEnabled(s.stepId, s.audioType)
        );
      if (!this.lastSegmentPlayedSpeech || !hasRemainingSpeech) {
        this.playSegment(segmentIndex + 1, token);
        return;
      }

      this.lastSegmentPlayedSpeech = false;
      this.callbacks.onPhaseChange("AUDIO_PLAYING");
      const effectiveGap = Math.max(0, this.audioSettings.intervalSeconds ?? segment.durationSec);
      if (effectiveGap <= 0) {
        this.playSegment(segmentIndex + 1, token);
        return;
      }
      const gapUrl = this.getQuietWavUrl(effectiveGap);
      this.playBlobOnAudioElement(gapUrl, false, token);
      return;
    }

    // segment.kind === "countdown"
    this.activePlayingType = null;
    this.activePlayingStepId = null;
    this.lastSegmentPlayedSpeech = false;
    this.callbacks.onPhaseChange("CARD_COUNTDOWN");
    this.callbacks.onTimeLeftChange(Math.round(segment.durationSec * 1000));
    const countdownUrl = this.getQuietWavUrl(segment.durationSec);
    this.playBlobOnAudioElement(countdownUrl, false, token);
  }

  private startKeepaliveAudio(): void {
    if (!this.audio || this.isPaused || this.isDestroyed) return;
    if (this.isBufferingKeepalive && !this.audio.paused) return;
    this.isBufferingKeepalive = true;
    this.activeSegmentSrc = null;
    const keepaliveUrl = this.getQuietWavUrl(KEEPALIVE_DURATION_SEC);
    this.internalAction = true;
    this.pendingPlaySrc = keepaliveUrl;
    try {
      this.audio.loop = true;
      this.audio.src = keepaliveUrl;
      const p = this.audio.play();
      if (p && typeof p.catch === "function") {
        p.catch(() => {});
      }
    } catch {} finally {
      this.internalAction = false;
    }
  }

  private stageBlobWhilePaused(url: string): void {
    if (!this.audio) return;
    this.internalAction = true;
    this.pendingPlaySrc = null;
    this.activeSegmentSrc = url;
    try {
      this.audio.pause();
      this.audio.loop = false;
      this.audio.src = url;
      this.audio.currentTime = 0;
    } catch {} finally {
      this.internalAction = false;
    }
  }

  private playBlobOnAudioElement(
    url: string,
    loop: boolean,
    token: number
  ): void {
    if (!this.audio || this.isDestroyed || token !== this.runToken) return;
    this.isBufferingKeepalive = false;
    this.internalAction = true;
    this.pendingPlaySrc = url;
    this.activeSegmentSrc = url;
    try {
      this.audio.loop = loop;
      this.audio.src = url;
      const playPromise = this.audio.play();
      this.setMediaPlaybackState("playing");
      if (playPromise && typeof playPromise.catch === "function") {
        playPromise.catch((err) => {
          if (this.isDestroyed || token !== this.runToken) return;
          if (this.pendingPlaySrc === url) {
            this.pendingPlaySrc = null;
          }
          if (err?.name === "AbortError") return;
          // Autoplay blocked (e.g. page reloaded without gesture): pause cleanly so user can tap Play
          if (err?.name === "NotAllowedError") {
            this.isPaused = true;
            this.callbacks.onPlaybackStateChange(false);
            this.setMediaPlaybackState("paused");
            return;
          }
          // Decoding / playback error: skip gracefully to next segment
          console.warn("[BackgroundAudioEngine] Audio play error:", err);
          this.advanceSegment(token);
        });
      }
    } catch (err) {
      this.pendingPlaySrc = null;
      console.warn("[BackgroundAudioEngine] Audio element exception:", err);
      this.advanceSegment(token);
    } finally {
      this.internalAction = false;
    }
  }

  private advanceSegment(token: number): void {
    if (this.isDestroyed || token !== this.runToken || this.isPaused) return;
    this.playSegment(this.currentSegmentIndex + 1, token);
  }

  private advanceToNextCard(token: number): void {
    if (this.isDestroyed || token !== this.runToken) return;
    this.isTogglePreview = false;

    if (this.shouldPauseAfterCard?.(this.currentCardIndex)) {
      this.pauseAtCheckpoint(this.currentCardIndex);
      return;
    }

    let nextIdx = this.currentCardIndex + 1;
    let didLoop = false;
    if (nextIdx >= this.cardIds.length) {
      if (this.continuousLoop && this.cardIds.length > 0) {
        nextIdx = 0;
        didLoop = true;
      } else {
        this.completeSession();
        return;
      }
    }

    const prevCardId = this.cardIds[this.currentCardIndex];
    const nextCardId = this.cardIds[nextIdx];
    const isDifferentCard = Boolean(
      prevCardId && nextCardId && prevCardId !== nextCardId
    );

    if (
      this.cardTransitionSoundEnabled &&
      isDifferentCard &&
      !this.isPaused &&
      this.audio
    ) {
      this.isPlayingTransitionSound = true;
      this.pendingTransition = { nextIdx, didLoop, token };
      this.activePlayingType = null;
      this.activePlayingStepId = null;
      this.activeSegmentSrc = null;
      const transitionUrl = this.getTransitionWavUrl(this.cardTransitionSound);
      this.playTransitionSoundOnAudioElement(transitionUrl, token);
      return;
    }

    if (didLoop) {
      this.callbacks.onLoopCycleRestart?.();
    }
    this.enterCardAfterAdvance(nextIdx, token);
  }

  private enterCardAfterAdvance(nextIdx: number, token: number): void {
    if (this.isDestroyed || token !== this.runToken) return;
    this.currentCardIndex = nextIdx;
    this.activePlayingType = null;
    this.activePlayingStepId = null;
    const nextCardId = this.cardIds[nextIdx];
    const cachedNext = this.cardCache.get(nextCardId);

    if (cachedNext) {
      // Synchronous handoff inside audio.onended — zero gap on locked screen!
      this.beginCardSynchronously(cachedNext, nextIdx, !this.isPaused, token);
      return;
    }

    // Fallback if card wasn't preloaded yet
    if (!this.isPaused) {
      this.startKeepaliveAudio();
    }
    this.ensureCardLoaded(nextCardId).then((loaded) => {
      if (this.isDestroyed || token !== this.runToken) return;
      if (!loaded) {
        this.advanceToNextCard(token);
        return;
      }
      this.beginCardSynchronously(loaded, nextIdx, !this.isPaused, token);
    });
  }

  private playTransitionSoundOnAudioElement(url: string, token: number): void {
    if (!this.audio || this.isDestroyed || token !== this.runToken) {
      this.clearTransitionState();
      return;
    }
    this.isBufferingKeepalive = false;
    this.internalAction = true;
    this.pendingPlaySrc = url;
    try {
      this.audio.loop = false;
      this.audio.src = url;
      const playPromise = this.audio.play();
      this.setMediaPlaybackState("playing");
      if (playPromise && typeof playPromise.catch === "function") {
        playPromise.catch((err) => {
          if (this.isDestroyed || token !== this.runToken) return;
          if (this.pendingPlaySrc === url) {
            this.pendingPlaySrc = null;
          }
          if (err?.name === "AbortError") return;
          if (err?.name === "NotAllowedError") {
            const pending = this.pendingTransition;
            this.clearTransitionState();
            if (pending && pending.token === token) {
              if (pending.didLoop) {
                this.callbacks.onLoopCycleRestart?.();
              }
              this.currentCardIndex = pending.nextIdx;
              this.currentTimeline = [];
              this.currentSegmentIndex = -1;
            }
            this.isPaused = true;
            this.callbacks.onPlaybackStateChange(false);
            this.setMediaPlaybackState("paused");
            return;
          }
          this.finishTransitionAndStartNextCard(token);
        });
      }
    } catch {
      this.pendingPlaySrc = null;
      this.finishTransitionAndStartNextCard(token);
    } finally {
      this.internalAction = false;
    }
  }

  private finishTransitionAndStartNextCard(token: number): void {
    const pending = this.pendingTransition;
    this.clearTransitionState();
    if (
      this.isDestroyed ||
      this.isPaused ||
      !pending ||
      pending.token !== token ||
      token !== this.runToken
    ) {
      return;
    }
    if (pending.didLoop) {
      this.callbacks.onLoopCycleRestart?.();
    }
    this.enterCardAfterAdvance(pending.nextIdx, token);
  }

  private pauseAtCheckpoint(cardIndex: number): void {
    const token = ++this.runToken;
    this.isPaused = true;
    this.isCheckpointPaused = true;
    this.clearTransitionState();
    this.activePlayingType = null;
    this.activePlayingStepId = null;
    this.isBufferingKeepalive = false;
    this.activeSegmentSrc = null;

    const playChime = this.shouldPlayPauseSound
      ? this.shouldPlayPauseSound()
      : true;

    const ms = this.deps.getMediaSession();
    if (ms && this.callbacks.getCheckpointMediaTitle) {
      try {
        const title = this.callbacks.getCheckpointMediaTitle(
          cardIndex,
          this.cardIds.length
        );
        const subtitle = this.callbacks.getMediaSubtitle
          ? this.callbacks.getMediaSubtitle(cardIndex, this.cardIds.length)
          : `${cardIndex + 1} / ${this.cardIds.length}`;
        ms.metadata = this.deps.createMediaMetadata({
          title,
          artist: subtitle,
          album: "Quick Review",
          artwork: [
            { src: "/pwa-192x192.png", sizes: "192x192", type: "image/png" },
            { src: "/pwa-512x512.png", sizes: "512x512", type: "image/png" },
          ],
        });
      } catch {}
    }

    this.callbacks.onPhaseChange("CARD_COUNTDOWN");
    this.callbacks.onPlaybackStateChange(false);
    this.callbacks.onCheckpointReached?.(cardIndex);

    if (playChime && this.audio && !this.isDestroyed) {
      const chimeUrl = this.getChimeWavUrl();
      this.isPlayingCheckpointChime = true;
      this.internalAction = true;
      this.pendingPlaySrc = chimeUrl;
      try {
        this.audio.loop = false;
        this.audio.src = chimeUrl;
        const playPromise = this.audio.play();
        if (playPromise && typeof playPromise.catch === "function") {
          playPromise.catch(() => {
            if (this.isDestroyed || token !== this.runToken) return;
            this.isPlayingCheckpointChime = false;
            this.pendingPlaySrc = null;
            this.internalPauseAudio();
            this.setMediaPlaybackState("paused");
            this.callbacks.onCheckpointChimeFailed?.();
          });
        }
        return;
      } catch {
        this.isPlayingCheckpointChime = false;
        this.pendingPlaySrc = null;
        this.callbacks.onCheckpointChimeFailed?.();
      } finally {
        this.internalAction = false;
      }
    }

    this.internalPauseAudio();
    this.setMediaPlaybackState("paused");
    this.callbacks.onCheckpointChimeFinished?.();
  }

  private completeSession(): void {
    this.runToken += 1;
    this.isPaused = true;
    this.isCheckpointPaused = false;
    this.isPlayingCheckpointChime = false;
    this.clearTransitionState();
    this.activePlayingType = null;
    this.activePlayingStepId = null;
    this.isBufferingKeepalive = false;
    this.activeSegmentSrc = null;
    this.internalPauseAudio();
    this.clearMediaSession();
    this.callbacks.onPhaseChange("CARD_COUNTDOWN");
    this.callbacks.onPlaybackStateChange(false);
    this.callbacks.onComplete();
  }

  private handleAudioEnded(): void {
    if (this.isDestroyed) return;
    if (this.isPlayingCheckpointChime) {
      this.isPlayingCheckpointChime = false;
      this.internalPauseAudio();
      this.setMediaPlaybackState("paused");
      this.callbacks.onCheckpointChimeFinished?.();
      return;
    }
    if (this.isPlayingTransitionSound) {
      this.finishTransitionAndStartNextCard(this.runToken);
      return;
    }
    if (this.isPaused || this.isBufferingKeepalive) return;
    const finishedSegment = this.currentTimeline[this.currentSegmentIndex];
    const isEndOfTimeline =
      this.currentSegmentIndex >= this.currentTimeline.length - 1;
    const isNaturalCardCompletion =
      !this.isTogglePreview &&
      finishedSegment?.kind === "countdown" &&
      isEndOfTimeline;
    if (isNaturalCardCompletion) {
      const completedCardId = this.cardIds[this.currentCardIndex];
      if (completedCardId) {
        this.callbacks.onCardCompleted?.(this.currentCardIndex, completedCardId);
      }
    }
    if (isEndOfTimeline) {
      this.isTogglePreview = false;
    }
    this.activePlayingType = null;
    this.activePlayingStepId = null;
    this.advanceSegment(this.runToken);
  }

  private handleAudioError(): void {
    if (this.isDestroyed) return;
    if (this.isPlayingCheckpointChime) {
      this.isPlayingCheckpointChime = false;
      this.internalPauseAudio();
      this.setMediaPlaybackState("paused");
      this.callbacks.onCheckpointChimeFinished?.();
      return;
    }
    if (this.isPlayingTransitionSound) {
      this.finishTransitionAndStartNextCard(this.runToken);
      return;
    }
    if (this.isPaused || this.isBufferingKeepalive) return;
    this.activePlayingType = null;
    this.activePlayingStepId = null;
    this.advanceSegment(this.runToken);
  }

  private handleAudioPlaying(): void {
    if (this.isDestroyed || !this.audio) return;
    this.pendingPlaySrc = null;
    if (!this.isPaused) {
      this.setMediaPlaybackState("playing");
    }
    this.updateMediaPositionState();
  }

  private updateMediaPositionState(): void {
    if (!this.audio || this.isBufferingKeepalive) return;
    const ms = this.deps.getMediaSession();
    if (!ms || typeof ms.setPositionState !== "function") return;
    const duration = this.audio.duration;
    const position = this.audio.currentTime || 0;
    if (Number.isFinite(duration) && duration > 0 && position >= 0 && position <= duration) {
      try {
        ms.setPositionState({
          duration,
          playbackRate: 1,
          position,
        });
      } catch {}
    }
  }

  private handleTimeUpdate(): void {
    if (
      this.isDestroyed ||
      !this.audio ||
      this.isBufferingKeepalive ||
      this.isPlayingTransitionSound
    ) {
      return;
    }
    const segment = this.currentTimeline[this.currentSegmentIndex];
    if (!segment) return;

    if (segment.kind === "countdown") {
      const remainingSec = Math.max(
        0,
        segment.durationSec - (this.audio.currentTime || 0)
      );
      this.callbacks.onTimeLeftChange(Math.round(remainingSec * 1000));
    }
  }

  private handleExternalPause(): void {
    if (
      this.isDestroyed ||
      this.internalAction ||
      this.isPaused ||
      !this.audio ||
      this.audio.ended ||
      (this.pendingPlaySrc !== null && this.audio.src === this.pendingPlaySrc)
    ) {
      return;
    }
    // OS interruption (phone call, Bluetooth disconnect, another media app, or lock-screen pause)
    this.isPaused = true;
    this.setMediaPlaybackState("paused");
    this.callbacks.onPlaybackStateChange(false);
  }

  private handleExternalPlay(): void {
    if (this.isDestroyed || this.internalAction) {
      return;
    }
    if (this.isCheckpointPaused) {
      // Do not allow lock-screen/OS resume to bypass a periodic pause checkpoint
      this.internalPauseAudio();
      this.setMediaPlaybackState("paused");
      return;
    }
    if (!this.isPaused) {
      return;
    }
    this.isPaused = false;
    this.setMediaPlaybackState("playing");
    this.callbacks.onPlaybackStateChange(true);
  }

  private internalPauseAudio(): void {
    if (!this.audio) return;
    this.isPlayingCheckpointChime = false;
    this.internalAction = true;
    this.pendingPlaySrc = null;
    try {
      this.audio.loop = false;
      this.audio.pause();
    } catch {} finally {
      this.internalAction = false;
    }
  }

  public pause(): void {
    if (this.isDestroyed || this.isPaused) return;
    if (this.isPlayingTransitionSound && this.pendingTransition) {
      const pending = this.pendingTransition;
      this.clearTransitionState();
      if (pending.didLoop) {
        this.callbacks.onLoopCycleRestart?.();
      }
      this.currentCardIndex = pending.nextIdx;
      this.currentTimeline = [];
      this.currentSegmentIndex = -1;
    }
    this.isPaused = true;
    this.internalPauseAudio();
    this.setMediaPlaybackState("paused");
    this.callbacks.onPlaybackStateChange(false);
  }

  public resume(): void {
    if (this.isDestroyed || this.isCheckpointPaused) return;
    if (!this.isPaused) return;
    this.isPaused = false;
    this.callbacks.onPlaybackStateChange(true);
    this.setMediaPlaybackState("playing");

    if (this.isBufferingKeepalive) {
      // Re-run current segment cleanly
      this.isBufferingKeepalive = false;
      this.playSegment(Math.max(0, this.currentSegmentIndex), this.runToken);
      return;
    }

    const hasValidActiveSegment =
      Boolean(this.audio) &&
      this.activeSegmentSrc !== null &&
      this.audio!.src === this.activeSegmentSrc &&
      !this.audio!.ended &&
      this.currentSegmentIndex >= 0 &&
      this.currentSegmentIndex < this.currentTimeline.length;

    if (hasValidActiveSegment && this.audio) {
      const targetSrc = this.audio.src;
      this.internalAction = true;
      this.pendingPlaySrc = targetSrc;
      try {
        const playPromise = this.audio.play();
        if (playPromise && typeof playPromise.catch === "function") {
          playPromise.catch((err) => {
            if (this.isDestroyed) return;
            if (this.pendingPlaySrc === targetSrc) {
              this.pendingPlaySrc = null;
            }
            if (err?.name === "NotAllowedError") {
              this.isPaused = true;
              this.setMediaPlaybackState("paused");
              this.callbacks.onPlaybackStateChange(false);
            }
          });
        }
      } catch {
        if (this.pendingPlaySrc === targetSrc) {
          this.pendingPlaySrc = null;
        }
      } finally {
        this.internalAction = false;
      }
      return;
    }

    // Active segment is not yet loaded on the audio element (e.g. restored paused session or stale/primer src):
    // restore the current segment cleanly without skipping or duplicating the card.
    if (
      this.currentTimeline.length > 0 &&
      this.currentSegmentIndex >= 0 &&
      this.currentSegmentIndex < this.currentTimeline.length
    ) {
      this.playSegment(this.currentSegmentIndex, this.runToken);
      return;
    }

    // No timeline built yet: start current card from segment 0
    this.startAtCard(this.currentCardIndex, true);
  }

  public destroy(): void {
    if (this.isDestroyed) return;
    this.isDestroyed = true;
    this.runToken += 1;
    this.isPaused = true;
    this.clearTransitionState();
    this.activePlayingType = null;
    this.activePlayingStepId = null;
    this.isBufferingKeepalive = false;
    this.activeSegmentSrc = null;
    this.internalPauseAudio();
    this.detachAudioElement();
    this.clearMediaSession();

    for (const url of this.speechBlobCache.values()) {
      this.deps.revokeBlobUrl(url);
    }
    this.speechBlobCache.clear();
    this.inFlightSpeechPreloads.clear();

    for (const url of this.quietWavUrlCache.values()) {
      this.deps.revokeBlobUrl(url);
    }
    this.quietWavUrlCache.clear();
    if (this.chimeWavUrl) {
      this.deps.revokeBlobUrl(this.chimeWavUrl);
      this.chimeWavUrl = null;
    }
    for (const url of this.transitionWavUrlCache.values()) {
      this.deps.revokeBlobUrl(url);
    }
    this.transitionWavUrlCache.clear();
    this.cardCache.clear();
  }
}
