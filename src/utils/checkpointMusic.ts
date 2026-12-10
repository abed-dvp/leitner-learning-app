import type { BuiltInCheckpointMusicId } from "../types";
import {
  CheckpointMusicStorage,
  isCustomCheckpointMusicId,
} from "../services/CheckpointMusicStorage";

export interface BuiltInCheckpointMusicOption {
  id: BuiltInCheckpointMusicId;
  label: string;
}

export const CHECKPOINT_MUSIC_SHUFFLE_ID = "shuffle" as const;

export const BUILT_IN_CHECKPOINT_MUSIC_OPTIONS: readonly BuiltInCheckpointMusicOption[] =
  [
    { id: "soft_piano", label: "Soft Piano" },
    { id: "calm_ambient", label: "Calm Ambient" },
    { id: "warm_melody", label: "Warm Melody" },
  ] as const;

export const DEFAULT_CHECKPOINT_MUSIC_ID: BuiltInCheckpointMusicId = "soft_piano";

const VALID_BUILT_IN_IDS = new Set<string>(
  BUILT_IN_CHECKPOINT_MUSIC_OPTIONS.map((o) => o.id)
);

export function isShuffleCheckpointMusicId(
  value: unknown
): value is typeof CHECKPOINT_MUSIC_SHUFFLE_ID {
  return value === CHECKPOINT_MUSIC_SHUFFLE_ID;
}

export function isBuiltInCheckpointMusicId(
  value: unknown
): value is BuiltInCheckpointMusicId {
  return typeof value === "string" && VALID_BUILT_IN_IDS.has(value);
}

/**
 * Normalizes a persisted checkpoint music track identifier.
 * Keeps `"shuffle"`, valid built-in IDs, and valid `custom:...` identifiers intact,
 * falling back to `soft_piano` for missing/corrupted values.
 */
export function normalizeCheckpointMusicTrackId(value: unknown): string {
  if (isShuffleCheckpointMusicId(value)) {
    return CHECKPOINT_MUSIC_SHUFFLE_ID;
  }
  if (isBuiltInCheckpointMusicId(value)) {
    return value;
  }
  if (typeof value === "string" && isCustomCheckpointMusicId(value)) {
    return value;
  }
  return DEFAULT_CHECKPOINT_MUSIC_ID;
}

/**
 * Lightweight shuffle-bag picker that cycles through all available checkpoint music
 * tracks fairly, automatically excludes deleted/unavailable tracks, and avoids
 * playing the same track on two consecutive checkpoints whenever >= 2 tracks exist.
 */
export class CheckpointMusicShuffleBag {
  private bag: string[] = [];
  private knownPool = new Set<string>();
  private lastPickedId: string | null = null;

  pickNext(
    availableTrackIds: readonly string[],
    rng: () => number = Math.random
  ): string | null {
    const pool = Array.from(
      new Set(
        availableTrackIds.filter(
          (id): id is string =>
            typeof id === "string" &&
            id.length > 0 &&
            !isShuffleCheckpointMusicId(id)
        )
      )
    );

    if (pool.length === 0) {
      this.bag = [];
      this.knownPool.clear();
      this.lastPickedId = null;
      return null;
    }

    if (pool.length === 1) {
      this.bag = [];
      this.knownPool = new Set(pool);
      this.lastPickedId = pool[0];
      return pool[0];
    }

    const poolSet = new Set(pool);
    // Prune any tracks that were deleted or became unavailable
    this.bag = this.bag.filter((id) => poolSet.has(id));

    // Insert newly uploaded tracks into the current bag so they can play immediately
    for (const id of pool) {
      if (
        !this.knownPool.has(id) &&
        !this.bag.includes(id) &&
        id !== this.lastPickedId
      ) {
        const insertAt = Math.floor(rng() * (this.bag.length + 1));
        this.bag.splice(insertAt, 0, id);
      }
    }
    this.knownPool = poolSet;

    if (this.bag.length === 0) {
      const shuffled = [...pool];
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        const tmp = shuffled[i];
        shuffled[i] = shuffled[j];
        shuffled[j] = tmp;
      }
      // Guarantee no immediate back-to-back repeat across bag boundaries
      if (
        this.lastPickedId !== null &&
        shuffled.length >= 2 &&
        shuffled[0] === this.lastPickedId
      ) {
        const swapIdx = 1 + Math.floor(rng() * (shuffled.length - 1));
        const tmp = shuffled[0];
        shuffled[0] = shuffled[swapIdx];
        shuffled[swapIdx] = tmp;
      }
      this.bag = shuffled;
    } else if (
      this.lastPickedId !== null &&
      this.bag.length >= 2 &&
      this.bag[0] === this.lastPickedId
    ) {
      const swapIdx = 1 + Math.floor(rng() * (this.bag.length - 1));
      const tmp = this.bag[0];
      this.bag[0] = this.bag[swapIdx];
      this.bag[swapIdx] = tmp;
    }

    const next = this.bag.shift() ?? pool[0];
    this.lastPickedId = next;
    return next;
  }

  reset(): void {
    this.bag = [];
    this.knownPool.clear();
    this.lastPickedId = null;
  }
}

const MUSIC_SAMPLE_RATE = 22050;
const LOOP_DURATION_SEC = 6.0;
const OVERLAP_TAIL_SEC = 0.6;
// Gentle peak level so built-in music is relaxing and quieter than flashcard speech
const BUILT_IN_MASTER_GAIN = 0.14;

// Volume targets on the dedicated HTMLAudioElement:
// Built-in WAVs are already mastered gently (~0.14 peak), whereas personal uploads
// are typically mastered at full loudness (~0.95 peak), so personal tracks play softly.
const BUILT_IN_PLAYBACK_VOLUME = 0.85;
const CUSTOM_PLAYBACK_VOLUME = 0.25;

// 48-byte minimal silent WAV primer used to bless HTMLAudioElement on user gesture
const SILENT_PRIMER_URI =
  "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";

const cachedWavBuffers = new Map<BuiltInCheckpointMusicId, ArrayBuffer>();
const cachedBuiltInUrls = new Map<BuiltInCheckpointMusicId, string>();

function encodeMono16BitWav(
  samples: Float32Array,
  sampleRate: number,
  masterGain: number
): ArrayBuffer {
  const numSamples = samples.length;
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
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * bytesPerSample, true);
  view.setUint16(32, bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeString(36, "data");
  view.setUint32(40, dataSize, true);

  for (let i = 0; i < numSamples; i++) {
    const scaled = Math.max(-1, Math.min(1, samples[i] * masterGain));
    view.setInt16(44 + i * 2, Math.round(scaled * 32767), true);
  }

  return buffer;
}

/**
 * Folds an extended float buffer `[0, loopSamples + tailSamples)` back onto
 * `[0, loopSamples)` so decaying notes at the end wrap seamlessly into the
 * beginning of the loop with zero click.
 */
function foldSeamlessLoop(
  extended: Float32Array,
  loopSamples: number
): Float32Array {
  const out = new Float32Array(loopSamples);
  for (let i = 0; i < loopSamples; i++) {
    out[i] = extended[i];
  }
  const tailSamples = extended.length - loopSamples;
  for (let i = 0; i < tailSamples && i < loopSamples; i++) {
    const tailFade = 0.5 * (1 + Math.cos((Math.PI * i) / tailSamples));
    out[i] += extended[loopSamples + i] * tailFade;
  }
  return out;
}

interface SynthNote {
  startSec: number;
  freq: number;
  weight: number;
  decay: number;
  attackSec: number;
  warmth: number;
}

function renderSoftPianoLoop(
  loopSamples: number,
  totalSamples: number
): Float32Array {
  // Gentle felt-piano Cmaj7 -> Am7 arpeggio spaced smoothly across 6 seconds
  const notes: SynthNote[] = [
    { startSec: 0.0, freq: 261.63, weight: 0.42, decay: 1.65, attackSec: 0.025, warmth: 0.22 }, // C4
    { startSec: 0.75, freq: 329.63, weight: 0.36, decay: 1.8, attackSec: 0.025, warmth: 0.18 }, // E4
    { startSec: 1.5, freq: 392.0, weight: 0.36, decay: 1.8, attackSec: 0.025, warmth: 0.16 }, // G4
    { startSec: 2.25, freq: 493.88, weight: 0.32, decay: 1.9, attackSec: 0.025, warmth: 0.14 }, // B4
    { startSec: 3.0, freq: 220.0, weight: 0.42, decay: 1.65, attackSec: 0.025, warmth: 0.22 }, // A3
    { startSec: 3.75, freq: 329.63, weight: 0.35, decay: 1.8, attackSec: 0.025, warmth: 0.18 }, // E4
    { startSec: 4.5, freq: 392.0, weight: 0.34, decay: 1.8, attackSec: 0.025, warmth: 0.16 }, // G4
    { startSec: 5.25, freq: 440.0, weight: 0.32, decay: 1.9, attackSec: 0.025, warmth: 0.15 }, // A4
  ];

  const extended = new Float32Array(totalSamples);
  for (let i = 0; i < totalSamples; i++) {
    const t = i / MUSIC_SAMPLE_RATE;
    let sum = 0;
    for (const n of notes) {
      const lt = t - n.startSec;
      if (lt < 0 || lt > 2.6) continue;
      const attack =
        lt < n.attackSec
          ? 0.5 * (1 - Math.cos((Math.PI * lt) / n.attackSec))
          : 1;
      const fundamental = Math.sin(2 * Math.PI * n.freq * lt) * Math.exp(-n.decay * lt);
      const second =
        n.warmth *
        Math.sin(2 * Math.PI * n.freq * 2 * lt) *
        Math.exp(-n.decay * 1.85 * lt);
      const third =
        n.warmth *
        0.25 *
        Math.sin(2 * Math.PI * n.freq * 3 * lt) *
        Math.exp(-n.decay * 2.6 * lt);
      sum += n.weight * attack * (fundamental + second + third);
    }
    extended[i] = sum;
  }

  return foldSeamlessLoop(extended, loopSamples);
}

function renderCalmAmbientLoop(loopSamples: number): Float32Array {
  // Exact periodic frequencies (multiples of 1 / LOOP_DURATION_SEC = 1/6 Hz)
  // guarantee perfect sample-to-sample phase continuity across loop boundaries!
  const snapToPeriod = (hz: number) =>
    Math.round(hz * LOOP_DURATION_SEC) / LOOP_DURATION_SEC;

  const voices = [
    { freq: snapToPeriod(174.61), weight: 0.34, lfoCycles: 1, phase: 0 }, // F3
    { freq: snapToPeriod(220.0), weight: 0.28, lfoCycles: 2, phase: 0.8 }, // A3
    { freq: snapToPeriod(261.63), weight: 0.24, lfoCycles: 1, phase: 1.9 }, // C4
    { freq: snapToPeriod(329.63), weight: 0.18, lfoCycles: 2, phase: 3.1 }, // E4
    { freq: snapToPeriod(392.0), weight: 0.12, lfoCycles: 3, phase: 4.2 }, // G4
  ];

  const out = new Float32Array(loopSamples);
  for (let i = 0; i < loopSamples; i++) {
    const t = i / MUSIC_SAMPLE_RATE;
    let sum = 0;
    for (const v of voices) {
      const breathe =
        0.72 +
        0.28 *
          Math.sin(
            (2 * Math.PI * v.lfoCycles * t) / LOOP_DURATION_SEC + v.phase
          );
      const wave =
        Math.sin(2 * Math.PI * v.freq * t) +
        0.12 * Math.sin(2 * Math.PI * v.freq * 2 * t + 0.3);
      sum += v.weight * breathe * wave;
    }
    out[i] = sum;
  }
  return out;
}

function renderWarmMelodyLoop(
  loopSamples: number,
  totalSamples: number
): Float32Array {
  // Soft lullaby-like warm marimba/celesta pentatonic melody (G major pentatonic)
  const notes: SynthNote[] = [
    { startSec: 0.0, freq: 392.0, weight: 0.36, decay: 2.2, attackSec: 0.018, warmth: 0.2 }, // G4
    { startSec: 0.6, freq: 440.0, weight: 0.32, decay: 2.4, attackSec: 0.018, warmth: 0.18 }, // A4
    { startSec: 1.2, freq: 493.88, weight: 0.34, decay: 2.0, attackSec: 0.018, warmth: 0.18 }, // B4
    { startSec: 2.0, freq: 587.33, weight: 0.32, decay: 2.1, attackSec: 0.018, warmth: 0.15 }, // D5
    { startSec: 2.8, freq: 493.88, weight: 0.3, decay: 2.2, attackSec: 0.018, warmth: 0.16 }, // B4
    { startSec: 3.4, freq: 440.0, weight: 0.32, decay: 2.1, attackSec: 0.018, warmth: 0.18 }, // A4
    { startSec: 4.2, freq: 392.0, weight: 0.34, decay: 2.0, attackSec: 0.018, warmth: 0.2 }, // G4
    { startSec: 5.0, freq: 329.63, weight: 0.32, decay: 2.2, attackSec: 0.018, warmth: 0.22 }, // E4
  ];

  // Add subtle warm bass pedal (G3 = 196 Hz snapped to loop period)
  const pedalFreq = Math.round(196.0 * LOOP_DURATION_SEC) / LOOP_DURATION_SEC;

  const extended = new Float32Array(totalSamples);
  for (let i = 0; i < totalSamples; i++) {
    const t = i / MUSIC_SAMPLE_RATE;
    let sum = 0;
    for (const n of notes) {
      const lt = t - n.startSec;
      if (lt < 0 || lt > 2.2) continue;
      const attack =
        lt < n.attackSec
          ? 0.5 * (1 - Math.cos((Math.PI * lt) / n.attackSec))
          : 1;
      const tone =
        Math.sin(2 * Math.PI * n.freq * lt) * Math.exp(-n.decay * lt) +
        n.warmth *
          Math.sin(2 * Math.PI * n.freq * 2 * lt) *
          Math.exp(-n.decay * 2.2 * lt);
      sum += n.weight * attack * tone;
    }
    if (i < loopSamples) {
      const pedalBreathe =
        0.75 + 0.25 * Math.sin((2 * Math.PI * t) / LOOP_DURATION_SEC);
      sum += 0.16 * pedalBreathe * Math.sin(2 * Math.PI * pedalFreq * t);
    }
    extended[i] = sum;
  }

  return foldSeamlessLoop(extended, loopSamples);
}

/**
 * Generates and caches a gentle, seamless-looping 16-bit mono PCM WAV buffer
 * for one of the three built-in checkpoint music tracks.
 */
export function buildBuiltInCheckpointMusicWavBuffer(
  trackId: BuiltInCheckpointMusicId
): ArrayBuffer {
  const safeId: BuiltInCheckpointMusicId = isBuiltInCheckpointMusicId(trackId)
    ? trackId
    : DEFAULT_CHECKPOINT_MUSIC_ID;
  const cached = cachedWavBuffers.get(safeId);
  if (cached) return cached;

  const loopSamples = Math.round(LOOP_DURATION_SEC * MUSIC_SAMPLE_RATE);
  const totalSamples = Math.round(
    (LOOP_DURATION_SEC + OVERLAP_TAIL_SEC) * MUSIC_SAMPLE_RATE
  );

  let samples: Float32Array;
  switch (safeId) {
    case "calm_ambient":
      samples = renderCalmAmbientLoop(loopSamples);
      break;
    case "warm_melody":
      samples = renderWarmMelodyLoop(loopSamples, totalSamples);
      break;
    case "soft_piano":
    default:
      samples = renderSoftPianoLoop(loopSamples, totalSamples);
      break;
  }

  const wav = encodeMono16BitWav(samples, MUSIC_SAMPLE_RATE, BUILT_IN_MASTER_GAIN);
  cachedWavBuffers.set(safeId, wav);
  return wav;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x2000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  if (typeof btoa === "function") {
    return btoa(binary);
  }
  return Buffer.from(buffer).toString("base64");
}

export function getBuiltInCheckpointMusicSrc(
  trackId: BuiltInCheckpointMusicId
): string {
  const safeId: BuiltInCheckpointMusicId = isBuiltInCheckpointMusicId(trackId)
    ? trackId
    : DEFAULT_CHECKPOINT_MUSIC_ID;
  const cached = cachedBuiltInUrls.get(safeId);
  if (cached) return cached;

  const wav = buildBuiltInCheckpointMusicWavBuffer(safeId);
  if (
    typeof Blob !== "undefined" &&
    typeof URL !== "undefined" &&
    typeof URL.createObjectURL === "function"
  ) {
    try {
      const url = URL.createObjectURL(new Blob([wav], { type: "audio/wav" }));
      cachedBuiltInUrls.set(safeId, url);
      return url;
    } catch {}
  }

  const dataUri = `data:audio/wav;base64,${arrayBufferToBase64(wav)}`;
  cachedBuiltInUrls.set(safeId, dataUri);
  return dataUri;
}

export interface CheckpointMusicStateSnapshot {
  mode: "idle" | "checkpoint" | "preview";
  trackId: string | null;
  resolvedTrackId: string | null;
}

export interface CheckpointMusicPlayerDeps {
  createAudio?: () => HTMLAudioElement;
  createObjectURL?: (blob: Blob) => string;
  revokeObjectURL?: (url: string) => void;
  resolveCustomBlob?: (id: string) => Promise<Blob | null>;
  resolveAvailableTrackIds?: () => Promise<string[]>;
  rng?: () => number;
}

/**
 * Dedicated, reusable single-channel checkpoint music player.
 *
 * Design invariants:
 * - Maintains ONE reusable HTMLAudioElement completely independent from
 *   QuickReviewBackgroundAudioEngine's shared playback element.
 * - Never creates a new Audio element per checkpoint.
 * - Creates and revokes Blob object URLs cleanly on switch, stop, or deletion.
 * - Failures (blocked autoplay, missing local track, corrupted audio) NEVER throw
 *   and NEVER block Quick Review progression or Auto-Continue.
 */
export class CheckpointMusicPlayer {
  private static audioElement: HTMLAudioElement | null = null;
  private static isBlessed = false;
  private static activeCustomBlobUrl: string | null = null;
  private static runId = 0;
  private static mode: "idle" | "checkpoint" | "preview" = "idle";
  private static activeTrackId: string | null = null;
  private static resolvedTrackId: string | null = null;
  private static fadeTimer: ReturnType<typeof setInterval> | null = null;
  private static shuffleBag = new CheckpointMusicShuffleBag();
  private static listeners = new Set<
    (snapshot: CheckpointMusicStateSnapshot) => void
  >();
  private static deps: CheckpointMusicPlayerDeps = {};

  static configureForTests(deps: CheckpointMusicPlayerDeps): void {
    this.deps = deps;
  }

  static getState(): CheckpointMusicStateSnapshot {
    return {
      mode: this.mode,
      trackId: this.activeTrackId,
      resolvedTrackId: this.resolvedTrackId,
    };
  }

  static isPreviewing(trackId?: string): boolean {
    if (this.mode !== "preview") return false;
    if (trackId === undefined) return true;
    return this.activeTrackId === trackId;
  }

  static isPlayingCheckpointMusic(): boolean {
    return this.mode === "checkpoint";
  }

  static isReady(): boolean {
    return this.isBlessed;
  }

  static subscribe(
    listener: (snapshot: CheckpointMusicStateSnapshot) => void
  ): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private static notify(): void {
    if (this.listeners.size === 0) return;
    const snapshot = this.getState();
    for (const listener of Array.from(this.listeners)) {
      listener(snapshot);
    }
  }

  private static getOrCreateAudioElement(): HTMLAudioElement | null {
    if (this.audioElement) return this.audioElement;
    if (this.deps.createAudio) {
      try {
        this.audioElement = this.deps.createAudio();
        return this.audioElement;
      } catch {
        return null;
      }
    }
    if (typeof window === "undefined" || typeof Audio === "undefined") {
      return null;
    }
    try {
      const audio = new Audio();
      audio.preload = "auto";
      audio.setAttribute?.("playsinline", "true");
      this.audioElement = audio;
      return audio;
    } catch {
      return null;
    }
  }

  private static clearFadeTimer(): void {
    if (this.fadeTimer !== null) {
      clearInterval(this.fadeTimer);
      this.fadeTimer = null;
    }
  }

  private static revokeActiveCustomUrl(): void {
    const url = this.activeCustomBlobUrl;
    this.activeCustomBlobUrl = null;
    if (!url) return;
    try {
      if (this.deps.revokeObjectURL) {
        this.deps.revokeObjectURL(url);
      } else if (
        typeof URL !== "undefined" &&
        typeof URL.revokeObjectURL === "function"
      ) {
        URL.revokeObjectURL(url);
      }
    } catch {}
  }

  /**
   * Primes the dedicated reusable HTMLAudioElement on a user gesture without
   * interrupting active checkpoint or preview playback.
   */
  static unlock(): void {
    if (this.isBlessed || this.mode !== "idle") return;
    const audio = this.getOrCreateAudioElement();
    if (!audio) return;
    try {
      audio.loop = false;
      audio.volume = 0;
      audio.src = SILENT_PRIMER_URI;
      const playPromise = audio.play();
      if (playPromise && typeof playPromise.then === "function") {
        playPromise
          .then(() => {
            this.isBlessed = true;
            if (this.mode === "idle" && audio.src === SILENT_PRIMER_URI) {
              try {
                audio.pause();
                audio.currentTime = 0;
              } catch {}
            }
          })
          .catch(() => {});
      } else {
        this.isBlessed = true;
      }
    } catch {}
  }

  private static async listAllAvailableTrackIds(): Promise<string[]> {
    if (this.deps.resolveAvailableTrackIds) {
      try {
        return await this.deps.resolveAvailableTrackIds();
      } catch {
        return BUILT_IN_CHECKPOINT_MUSIC_OPTIONS.map((o) => o.id);
      }
    }
    const builtInIds = BUILT_IN_CHECKPOINT_MUSIC_OPTIONS.map((o) => o.id);
    try {
      const customTracks = await CheckpointMusicStorage.listTracks();
      return [...builtInIds, ...customTracks.map((t) => t.id)];
    } catch {
      return builtInIds;
    }
  }

  private static async resolvePlayableTrackSource(trackId: string): Promise<{
    resolvedId: string;
    src: string;
    targetVolume: number;
    isCustomBlobUrl: boolean;
  } | null> {
    const normalizedId = normalizeCheckpointMusicTrackId(trackId);

    if (isShuffleCheckpointMusicId(normalizedId)) {
      const availableIds = await this.listAllAvailableTrackIds();
      const remainingPool = Array.from(
        new Set(
          availableIds.filter(
            (id) =>
              typeof id === "string" &&
              id.length > 0 &&
              !isShuffleCheckpointMusicId(id)
          )
        )
      );
      const rng = this.deps.rng ?? Math.random;

      while (remainingPool.length > 0) {
        const picked = this.shuffleBag.pickNext(remainingPool, rng);
        if (!picked) break;
        const resolved = await this.resolveConcreteTrackSource(picked);
        if (resolved) {
          return { ...resolved, resolvedId: picked };
        }
        // Automatically exclude unavailable/deleted local track and try another
        const idx = remainingPool.indexOf(picked);
        if (idx >= 0) {
          remainingPool.splice(idx, 1);
        } else {
          break;
        }
      }
      return null;
    }

    const concrete = await this.resolveConcreteTrackSource(normalizedId);
    return concrete ? { ...concrete, resolvedId: normalizedId } : null;
  }

  private static async resolveConcreteTrackSource(trackId: string): Promise<{
    src: string;
    targetVolume: number;
    isCustomBlobUrl: boolean;
  } | null> {
    if (isBuiltInCheckpointMusicId(trackId)) {
      return {
        src: getBuiltInCheckpointMusicSrc(trackId),
        targetVolume: BUILT_IN_PLAYBACK_VOLUME,
        isCustomBlobUrl: false,
      };
    }

    if (isCustomCheckpointMusicId(trackId)) {
      const resolver =
        this.deps.resolveCustomBlob ??
        ((id: string) => CheckpointMusicStorage.getTrackBlob(id));
      let blob: Blob | null = null;
      try {
        blob = await resolver(trackId);
      } catch {
        blob = null;
      }
      if (!blob) {
        return null;
      }
      const createUrl =
        this.deps.createObjectURL ??
        (typeof URL !== "undefined" && typeof URL.createObjectURL === "function"
          ? (b: Blob) => URL.createObjectURL(b)
          : null);
      if (!createUrl) return null;
      try {
        const objectUrl = createUrl(blob);
        return {
          src: objectUrl,
          targetVolume: CUSTOM_PLAYBACK_VOLUME,
          isCustomBlobUrl: true,
        };
      } catch {
        return null;
      }
    }

    return null;
  }

  private static fadeVolumeTo(
    audio: HTMLAudioElement,
    targetVolume: number,
    durationMs: number,
    expectedRunId: number
  ): void {
    this.clearFadeTimer();
    const clampedTarget = Math.max(0, Math.min(1, targetVolume));
    if (durationMs <= 0) {
      try {
        audio.volume = clampedTarget;
      } catch {}
      return;
    }

    const startVolume =
      typeof audio.volume === "number" && Number.isFinite(audio.volume)
        ? audio.volume
        : 0;
    const steps = Math.max(1, Math.round(durationMs / 30));
    const stepMs = Math.max(15, Math.round(durationMs / steps));
    let currentStep = 0;

    this.fadeTimer = setInterval(() => {
      if (expectedRunId !== this.runId) {
        this.clearFadeTimer();
        return;
      }
      currentStep += 1;
      const ratio = Math.min(1, currentStep / steps);
      try {
        audio.volume = startVolume + (clampedTarget - startVolume) * ratio;
      } catch {}
      if (ratio >= 1) {
        this.clearFadeTimer();
      }
    }, stepMs);
  }

  private static async playTrack(
    trackId: string,
    nextMode: "checkpoint" | "preview",
    options?: { fadeInMs?: number }
  ): Promise<boolean> {
    const myRunId = ++this.runId;
    this.clearFadeTimer();

    const audio = this.getOrCreateAudioElement();
    if (!audio) {
      this.mode = "idle";
      this.activeTrackId = null;
      this.resolvedTrackId = null;
      this.notify();
      return false;
    }

    const normalizedRequested = normalizeCheckpointMusicTrackId(trackId);
    const resolved = await this.resolvePlayableTrackSource(normalizedRequested);
    if (myRunId !== this.runId) {
      // Cancelled while loading IndexedDB Blob — revoke newly created URL if any
      if (resolved?.isCustomBlobUrl) {
        try {
          if (this.deps.revokeObjectURL) {
            this.deps.revokeObjectURL(resolved.src);
          } else if (
            typeof URL !== "undefined" &&
            typeof URL.revokeObjectURL === "function"
          ) {
            URL.revokeObjectURL(resolved.src);
          }
        } catch {}
      }
      return false;
    }

    if (!resolved) {
      this.stopInternal(false);
      return false;
    }

    try {
      audio.pause();
    } catch {}

    // Revoke any previous custom Blob URL before swapping src
    this.revokeActiveCustomUrl();
    if (resolved.isCustomBlobUrl) {
      this.activeCustomBlobUrl = resolved.src;
    }

    const fadeInMs = options?.fadeInMs ?? 0;

    try {
      audio.loop = true;
      audio.volume = fadeInMs > 0 ? 0.01 : resolved.targetVolume;
      if (audio.src !== resolved.src) {
        audio.src = resolved.src;
      }
      try {
        audio.currentTime = 0;
      } catch {}

      audio.onerror = () => {
        if (myRunId !== this.runId) return;
        this.stop();
      };

      this.mode = nextMode;
      this.activeTrackId = normalizedRequested;
      this.resolvedTrackId = resolved.resolvedId;
      this.notify();

      const playPromise = audio.play();
      if (playPromise && typeof playPromise.then === "function") {
        await playPromise;
      }

      if (myRunId !== this.runId) {
        try {
          audio.pause();
        } catch {}
        return false;
      }

      this.isBlessed = true;
      if (fadeInMs > 0) {
        this.fadeVolumeTo(audio, resolved.targetVolume, fadeInMs, myRunId);
      } else {
        audio.volume = resolved.targetVolume;
      }
      return true;
    } catch {
      if (myRunId === this.runId) {
        this.stopInternal(false);
      }
      return false;
    }
  }

  /**
   * Starts soft looping background music for an active Periodic Pause checkpoint.
   * When `trackId === "shuffle"`, picks one random available track (built-in or personal)
   * and loops it for the duration of the checkpoint.
   * Never throws and never blocks if playback is unavailable or track is missing.
   */
  static async startCheckpointMusic(trackId: string): Promise<boolean> {
    return this.playTrack(trackId, "checkpoint", { fadeInMs: 320 });
  }

  /**
   * Plays a preview of the requested track, stopping any active preview first.
   * When `trackId === "shuffle"`, picks a new random available track each call.
   */
  static async preview(trackId: string): Promise<boolean> {
    return this.playTrack(normalizeCheckpointMusicTrackId(trackId), "preview", {
      fadeInMs: 120,
    });
  }

  /**
   * Toggles preview playback in Quick Review Setup. Clicking preview on the
   * currently previewing track stops it cleanly; clicking another switches cleanly.
   * When re-clicking Shuffle after stopping, a new random track is chosen.
   */
  static async togglePreview(trackId: string): Promise<boolean> {
    const normalized = normalizeCheckpointMusicTrackId(trackId);
    if (this.mode === "preview" && this.activeTrackId === normalized) {
      this.stop();
      return false;
    }
    return this.playTrack(normalized, "preview", { fadeInMs: 120 });
  }

  /**
   * Smoothly fades out active checkpoint music before the resume warning chime
   * or flashcard speech begins so they never overlap.
   */
  static async fadeOutAndStop(fadeMs = 180): Promise<void> {
    const audio = this.audioElement;
    if (this.mode === "idle" || !audio) {
      this.stop();
      return;
    }

    const myRunId = ++this.runId;
    this.clearFadeTimer();

    const startVol =
      typeof audio.volume === "number" && Number.isFinite(audio.volume)
        ? audio.volume
        : 0;

    if (fadeMs <= 0 || startVol <= 0.01) {
      this.stopInternal(false);
      return;
    }

    await new Promise<void>((resolve) => {
      const steps = Math.max(1, Math.round(fadeMs / 30));
      const stepMs = Math.max(15, Math.round(fadeMs / steps));
      let step = 0;

      const finish = () => {
        this.clearFadeTimer();
        if (myRunId === this.runId) {
          this.stopInternal(false);
        }
        resolve();
      };

      this.fadeTimer = setInterval(() => {
        if (myRunId !== this.runId) {
          this.clearFadeTimer();
          resolve();
          return;
        }
        step += 1;
        const ratio = Math.min(1, step / steps);
        try {
          audio.volume = Math.max(0, startVol * (1 - ratio));
        } catch {}
        if (ratio >= 1) {
          finish();
        }
      }, stepMs);
    });
  }

  static stop(): void {
    this.runId += 1;
    this.stopInternal(true);
  }

  private static stopInternal(shouldNotify: boolean): void {
    this.clearFadeTimer();
    const hadState =
      this.mode !== "idle" ||
      this.activeTrackId !== null ||
      this.resolvedTrackId !== null;
    this.mode = "idle";
    this.activeTrackId = null;
    this.resolvedTrackId = null;

    if (this.audioElement) {
      try {
        this.audioElement.onerror = null;
        this.audioElement.pause();
        this.audioElement.currentTime = 0;
        this.audioElement.loop = false;
      } catch {}
    }

    this.revokeActiveCustomUrl();

    if (shouldNotify || hadState) {
      this.notify();
    }
  }

  static resetForTests(): void {
    this.stop();
    this.audioElement = null;
    this.isBlessed = false;
    this.shuffleBag.reset();
    this.listeners.clear();
    this.deps = {};
  }
}
