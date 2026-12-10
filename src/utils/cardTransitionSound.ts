import type { CardTransitionSoundId } from "../types";

export interface CardTransitionSoundOption {
  id: CardTransitionSoundId;
  label: string;
  durationSec: number;
}

export const DEFAULT_CARD_TRANSITION_SOUND: CardTransitionSoundId = "soft_tick";

export const CARD_TRANSITION_SOUND_OPTIONS: readonly CardTransitionSoundOption[] =
  [
    { id: "soft_tick", label: "Soft Tick", durationSec: 0.08 },
    { id: "warm_chime", label: "Warm Chime", durationSec: 0.24 },
    { id: "soft_wood", label: "Soft Wood", durationSec: 0.11 },
    { id: "air_drop", label: "Air Drop", durationSec: 0.14 },
  ] as const;

export const TRANSITION_SOUND_SAMPLE_RATE = 22050;

const OPTION_MAP = new Map<CardTransitionSoundId, CardTransitionSoundOption>(
  CARD_TRANSITION_SOUND_OPTIONS.map((opt) => [opt.id, opt])
);

export function isValidCardTransitionSoundId(
  value: unknown
): value is CardTransitionSoundId {
  return (
    value === "soft_tick" ||
    value === "warm_chime" ||
    value === "soft_wood" ||
    value === "air_drop"
  );
}

export function normalizeCardTransitionSound(
  value: unknown
): CardTransitionSoundId {
  return isValidCardTransitionSoundId(value)
    ? value
    : DEFAULT_CARD_TRANSITION_SOUND;
}

export function getCardTransitionSoundDurationSec(
  soundId: CardTransitionSoundId
): number {
  const safeId = normalizeCardTransitionSound(soundId);
  return OPTION_MAP.get(safeId)?.durationSec ?? 0.08;
}

const cachedSamplesMap = new Map<CardTransitionSoundId, Float32Array>();
const cachedWavBufferMap = new Map<CardTransitionSoundId, ArrayBuffer>();
const cachedDataUriMap = new Map<CardTransitionSoundId, string>();
const cachedBlobUrlMap = new Map<CardTransitionSoundId, string>();

/**
 * Generates normalized float32 [-1, 1] mono samples for each gentle, low-volume
 * card transition sound preset (suitable for extended headphone listening).
 */
export function synthesizeCardTransitionSamples(
  soundId: CardTransitionSoundId
): Float32Array {
  const safeId = normalizeCardTransitionSound(soundId);
  const existing = cachedSamplesMap.get(safeId);
  if (existing) {
    return existing;
  }

  const durationSec = getCardTransitionSoundDurationSec(safeId);
  const numSamples = Math.max(
    1,
    Math.round(durationSec * TRANSITION_SOUND_SAMPLE_RATE)
  );
  const samples = new Float32Array(numSamples);

  const raisedCosineAttack = (t: number, attackSec: number) =>
    t < attackSec ? 0.5 * (1 - Math.cos((Math.PI * t) / attackSec)) : 1;

  const smoothTail = (t: number, fadeStartSec: number, totalSec: number) => {
    if (t <= fadeStartSec) return 1;
    const progress = Math.min(
      1,
      (t - fadeStartSec) / Math.max(0.005, totalSec - fadeStartSec)
    );
    return 0.5 * (1 + Math.cos(Math.PI * progress));
  };

  if (safeId === "soft_tick") {
    // Ultra-clean damped micro-tick (gentle downward glide 980Hz -> 500Hz)
    const masterGain = 0.14;
    const f0 = 980;
    const fEnd = 500;
    const sweepRate = 38;
    for (let i = 0; i < numSamples; i++) {
      const t = i / TRANSITION_SOUND_SAMPLE_RATE;
      const phase =
        2 *
        Math.PI *
        (fEnd * t + ((f0 - fEnd) * (1 - Math.exp(-sweepRate * t))) / sweepRate);
      const env =
        raisedCosineAttack(t, 0.004) *
        Math.exp(-46 * t) *
        smoothTail(t, durationSec - 0.016, durationSec);
      const raw =
        0.84 * Math.sin(phase) +
        0.16 * Math.sin(2 * phase) * Math.exp(-35 * t);
      samples[i] = Math.max(-1, Math.min(1, raw * env * masterGain));
    }
  } else if (safeId === "warm_chime") {
    // Single gentle bell note with soft harmonic warmth (distinct from 2-note pause chime)
    const masterGain = 0.13;
    for (let i = 0; i < numSamples; i++) {
      const t = i / TRANSITION_SOUND_SAMPLE_RATE;
      const env =
        raisedCosineAttack(t, 0.014) *
        smoothTail(t, durationSec - 0.045, durationSec);
      const fundamental = 0.65 * Math.sin(2 * Math.PI * 783.99 * t) * Math.exp(-11.5 * t);
      const warmSub = 0.27 * Math.sin(2 * Math.PI * 392.0 * t) * Math.exp(-9.5 * t);
      const shimmer = 0.12 * Math.sin(2 * Math.PI * 1567.98 * t) * Math.exp(-22 * t);
      const raw = fundamental + warmSub + shimmer;
      samples[i] = Math.max(-1, Math.min(1, raw * env * masterGain));
    }
  } else if (safeId === "soft_wood") {
    // Warm muted wooden/marimba tap
    const masterGain = 0.15;
    for (let i = 0; i < numSamples; i++) {
      const t = i / TRANSITION_SOUND_SAMPLE_RATE;
      const env =
        raisedCosineAttack(t, 0.005) *
        smoothTail(t, durationSec - 0.025, durationSec);
      const core = 0.72 * Math.sin(2 * Math.PI * 440 * t) * Math.exp(-32 * t);
      const body = 0.24 * Math.sin(2 * Math.PI * 285 * t) * Math.exp(-26 * t);
      const knock = 0.18 * Math.sin(2 * Math.PI * 880 * t) * Math.exp(-55 * t);
      const raw = core + body + knock;
      samples[i] = Math.max(-1, Math.min(1, raw * env * masterGain));
    }
  } else {
    // "air_drop": velvet rising droplet blip (490Hz -> 820Hz)
    const masterGain = 0.14;
    const fStart = 490;
    const fTarget = 820;
    const k = 22;
    for (let i = 0; i < numSamples; i++) {
      const t = i / TRANSITION_SOUND_SAMPLE_RATE;
      const phase =
        2 *
        Math.PI *
        (fTarget * t - ((fTarget - fStart) * (1 - Math.exp(-k * t))) / k);
      const env =
        raisedCosineAttack(t, 0.009) *
        Math.exp(-19 * t) *
        smoothTail(t, durationSec - 0.032, durationSec);
      const raw = Math.sin(phase);
      samples[i] = Math.max(-1, Math.min(1, raw * env * masterGain));
    }
  }

  cachedSamplesMap.set(safeId, samples);
  return samples;
}

/**
 * Builds and caches a valid 16-bit mono PCM WAV buffer for the given preset.
 */
export function buildCardTransitionSoundWavBuffer(
  soundId: CardTransitionSoundId
): ArrayBuffer {
  const safeId = normalizeCardTransitionSound(soundId);
  const existing = cachedWavBufferMap.get(safeId);
  if (existing) {
    return existing;
  }

  const samples = synthesizeCardTransitionSamples(safeId);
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
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, TRANSITION_SOUND_SAMPLE_RATE, true);
  view.setUint32(28, TRANSITION_SOUND_SAMPLE_RATE * bytesPerSample, true);
  view.setUint16(32, bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeString(36, "data");
  view.setUint32(40, dataSize, true);

  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, Math.round(clamped * 32767), true);
  }

  cachedWavBufferMap.set(safeId, buffer);
  return buffer;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x2000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...sub);
  }
  if (typeof btoa === "function") {
    return btoa(binary);
  }
  return Buffer.from(buffer).toString("base64");
}

export function getCardTransitionSoundDataUri(
  soundId: CardTransitionSoundId
): string {
  const safeId = normalizeCardTransitionSound(soundId);
  const existing = cachedDataUriMap.get(safeId);
  if (existing) {
    return existing;
  }
  const wav = buildCardTransitionSoundWavBuffer(safeId);
  const uri = `data:audio/wav;base64,${arrayBufferToBase64(wav)}`;
  cachedDataUriMap.set(safeId, uri);
  return uri;
}

export function getCardTransitionSoundAudioSrc(
  soundId: CardTransitionSoundId
): string {
  const safeId = normalizeCardTransitionSound(soundId);
  const existing = cachedBlobUrlMap.get(safeId);
  if (existing) {
    return existing;
  }
  if (
    typeof Blob !== "undefined" &&
    typeof URL !== "undefined" &&
    typeof URL.createObjectURL === "function"
  ) {
    try {
      const wav = buildCardTransitionSoundWavBuffer(safeId);
      const blob = new Blob([wav], { type: "audio/wav" });
      const url = URL.createObjectURL(blob);
      cachedBlobUrlMap.set(safeId, url);
      return url;
    } catch {}
  }
  return getCardTransitionSoundDataUri(safeId);
}

const SILENT_PRIMER_URI =
  "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";

export class CardTransitionSoundPlayer {
  private static audioElement: HTMLAudioElement | null = null;
  private static sharedAudioCtx: AudioContext | null = null;
  private static isAudioElementBlessed = false;
  private static isPlayingSound = false;
  private static activeBufferSources: AudioBufferSourceNode[] = [];
  private static activeOscillators: OscillatorNode[] = [];
  private static playRunId = 0;
  private static pendingFinishCancel: (() => void) | null = null;

  private static getOrCreateAudioContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    try {
      if (this.sharedAudioCtx && this.sharedAudioCtx.state !== "closed") {
        return this.sharedAudioCtx;
      }
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.sharedAudioCtx = new AudioCtx();
      return this.sharedAudioCtx;
    } catch {
      return null;
    }
  }

  private static getOrCreateAudioElement(): HTMLAudioElement | null {
    if (typeof window === "undefined" || typeof Audio === "undefined") {
      return null;
    }
    try {
      if (!this.audioElement) {
        const audio = new Audio();
        audio.preload = "auto";
        audio.setAttribute("playsinline", "true");
        this.audioElement = audio;
      }
      return this.audioElement;
    } catch {
      return null;
    }
  }

  static isReady(): boolean {
    const ctxRunning =
      Boolean(this.sharedAudioCtx) && this.sharedAudioCtx?.state === "running";
    return ctxRunning && this.isAudioElementBlessed;
  }

  static unlock(): void {
    if (typeof window === "undefined") return;

    try {
      const ctx = this.getOrCreateAudioContext();
      if (ctx) {
        if (ctx.state === "suspended" && typeof ctx.resume === "function") {
          ctx.resume().catch(() => {});
        }
        if (
          typeof ctx.createBuffer === "function" &&
          typeof ctx.createBufferSource === "function"
        ) {
          const silentBuffer = ctx.createBuffer(1, 1, 22050);
          const source = ctx.createBufferSource();
          source.buffer = silentBuffer;
          source.connect(ctx.destination);
          source.start(0);
        }
      }
    } catch {}

    try {
      if (this.isPlayingSound) return;
      const audio = this.getOrCreateAudioElement();
      if (!audio || this.isAudioElementBlessed) return;

      audio.src = SILENT_PRIMER_URI;
      const p = audio.play();
      if (p && typeof p.then === "function") {
        p.then(() => {
          this.isAudioElementBlessed = true;
          if (!this.isPlayingSound && audio.src === SILENT_PRIMER_URI) {
            try {
              audio.pause();
              audio.currentTime = 0;
            } catch {}
          }
        }).catch(() => {});
      }
    } catch {}
  }

  static async preview(soundId: CardTransitionSoundId): Promise<boolean> {
    this.unlock();
    return this.play(soundId);
  }

  static async play(soundId: CardTransitionSoundId): Promise<boolean> {
    if (typeof window === "undefined") return false;
    const safeId = normalizeCardTransitionSound(soundId);
    const runId = ++this.playRunId;
    this.cancelPendingFinishWait();
    this.stopActiveNodes();

    const webAudioStarted = await this.tryPlayViaSharedAudioContext(
      safeId,
      runId
    );
    if (webAudioStarted) {
      return true;
    }
    if (runId !== this.playRunId) return false;

    const elementStarted = await this.tryPlayViaAudioElement(safeId, runId);
    if (elementStarted) {
      return true;
    }

    return false;
  }

  static async playAndWaitUntilFinished(
    soundId: CardTransitionSoundId
  ): Promise<boolean> {
    if (typeof window === "undefined") return false;
    const safeId = normalizeCardTransitionSound(soundId);
    const runId = ++this.playRunId;
    this.cancelPendingFinishWait();
    this.stopActiveNodes();

    const durationSec = getCardTransitionSoundDurationSec(safeId);
    const webAudioStarted = await this.tryPlayViaSharedAudioContext(
      safeId,
      runId
    );
    if (webAudioStarted) {
      return this.waitForSoundCompletion(
        runId,
        Math.ceil(durationSec * 1000) + 15
      );
    }
    if (runId !== this.playRunId) return false;

    const elementStarted = await this.tryPlayViaAudioElement(safeId, runId);
    if (elementStarted) {
      return this.waitForAudioElementCompletion(runId, durationSec);
    }

    return false;
  }

  static stop(): void {
    this.playRunId += 1;
    this.isPlayingSound = false;
    this.cancelPendingFinishWait();
    this.stopActiveNodes();
    if (!this.audioElement) return;
    try {
      this.audioElement.pause();
      this.audioElement.currentTime = 0;
    } catch {}
  }

  private static cancelPendingFinishWait(): void {
    const cancel = this.pendingFinishCancel;
    this.pendingFinishCancel = null;
    if (cancel) {
      cancel();
    }
  }

  private static waitForSoundCompletion(
    runId: number,
    durationMs: number
  ): Promise<boolean> {
    if (runId !== this.playRunId) return Promise.resolve(false);
    return new Promise<boolean>((resolve) => {
      let settled = false;
      const done = (completed: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (this.pendingFinishCancel === cancelFn) {
          this.pendingFinishCancel = null;
        }
        resolve(completed);
      };
      const cancelFn = () => done(false);
      this.pendingFinishCancel = cancelFn;
      const timer = setTimeout(() => {
        done(runId === this.playRunId);
      }, Math.max(0, durationMs));
    });
  }

  private static waitForAudioElementCompletion(
    runId: number,
    durationSec: number
  ): Promise<boolean> {
    if (runId !== this.playRunId) return Promise.resolve(false);
    const audio = this.audioElement;
    if (!audio) return Promise.resolve(false);

    return new Promise<boolean>((resolve) => {
      let settled = false;
      const maxWaitMs = Math.ceil((durationSec + 0.35) * 1000);
      const prevOnEnded = audio.onended;
      const prevOnError = audio.onerror;

      const done = (completed: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(safetyTimer);
        if (this.pendingFinishCancel === cancelFn) {
          this.pendingFinishCancel = null;
        }
        resolve(completed);
      };

      const cancelFn = () => done(false);
      this.pendingFinishCancel = cancelFn;

      audio.onended = (ev) => {
        if (typeof prevOnEnded === "function") {
          prevOnEnded.call(audio, ev);
        }
        done(runId === this.playRunId);
      };
      audio.onerror = (ev) => {
        if (typeof prevOnError === "function") {
          prevOnError.call(audio, ev);
        }
        done(false);
      };

      const safetyTimer = setTimeout(() => {
        done(runId === this.playRunId);
      }, maxWaitMs);
    });
  }

  static resetForTests(): void {
    this.stop();
    this.audioElement = null;
    if (this.sharedAudioCtx && typeof this.sharedAudioCtx.close === "function") {
      try {
        this.sharedAudioCtx.close().catch(() => {});
      } catch {}
    }
    this.sharedAudioCtx = null;
    this.isAudioElementBlessed = false;
    this.isPlayingSound = false;
  }

  private static stopActiveNodes(): void {
    const sources = this.activeBufferSources;
    this.activeBufferSources = [];
    for (const src of sources) {
      try {
        src.stop();
        src.disconnect();
      } catch {}
    }

    const oscs = this.activeOscillators;
    this.activeOscillators = [];
    for (const osc of oscs) {
      try {
        osc.stop();
        osc.disconnect();
      } catch {}
    }
  }

  private static async tryPlayViaSharedAudioContext(
    soundId: CardTransitionSoundId,
    runId: number
  ): Promise<boolean> {
    try {
      const ctx = this.getOrCreateAudioContext();
      if (!ctx) return false;

      if (ctx.state === "suspended" && typeof ctx.resume === "function") {
        try {
          await ctx.resume();
        } catch {}
      }

      if (runId !== this.playRunId) return false;
      if (ctx.state !== "running") return false;

      const samples = synthesizeCardTransitionSamples(soundId);
      const durationSec = getCardTransitionSoundDurationSec(soundId);
      const now = ctx.currentTime + 0.005;

      // Primary path: play exact synthesized buffer so Web Audio & WAV match seamlessly
      if (
        typeof ctx.createBuffer === "function" &&
        typeof ctx.createBufferSource === "function"
      ) {
        const audioBuffer = ctx.createBuffer(
          1,
          samples.length,
          TRANSITION_SOUND_SAMPLE_RATE
        );
        if (audioBuffer && typeof audioBuffer.getChannelData === "function") {
          audioBuffer.getChannelData(0).set(samples);
          const src = ctx.createBufferSource();
          src.buffer = audioBuffer;
          src.connect(ctx.destination);
          this.isPlayingSound = true;
          this.activeBufferSources = [src];
          src.start(now);
          setTimeout(() => {
            if (runId === this.playRunId) {
              this.isPlayingSound = false;
              this.activeBufferSources = [];
            }
          }, Math.ceil((durationSec + 0.08) * 1000));
          return true;
        }
      }

      // Fallback Web Audio oscillator synthesis (for environments with minimal AudioContext mocks)
      if (
        typeof ctx.createOscillator !== "function" ||
        typeof ctx.createGain !== "function"
      ) {
        return false;
      }

      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();
      const freqMap: Record<CardTransitionSoundId, number> = {
        soft_tick: 820,
        warm_chime: 783.99,
        soft_wood: 440,
        air_drop: 640,
      };
      osc.type = "sine";
      osc.frequency.setValueAtTime(freqMap[soundId], now);
      gainNode.gain.setValueAtTime(0.0001, now);
      gainNode.gain.linearRampToValueAtTime(0.11, now + 0.01);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
      osc.connect(gainNode);
      gainNode.connect(ctx.destination);
      this.isPlayingSound = true;
      this.activeOscillators = [osc];
      osc.start(now);
      osc.stop(now + durationSec + 0.015);
      setTimeout(() => {
        if (runId === this.playRunId) {
          this.isPlayingSound = false;
          this.activeOscillators = [];
        }
      }, Math.ceil((durationSec + 0.08) * 1000));

      return true;
    } catch {
      this.isPlayingSound = false;
      return false;
    }
  }

  private static async tryPlayViaAudioElement(
    soundId: CardTransitionSoundId,
    runId: number
  ): Promise<boolean> {
    try {
      const audio = this.getOrCreateAudioElement();
      if (!audio) return false;

      const targetSrc = getCardTransitionSoundAudioSrc(soundId);
      this.isPlayingSound = true;
      try {
        audio.pause();
      } catch {}
      audio.loop = false;
      if (audio.src !== targetSrc) {
        audio.src = targetSrc;
      }
      try {
        audio.currentTime = 0;
      } catch {}

      const clearFlag = () => {
        if (runId === this.playRunId) {
          this.isPlayingSound = false;
        }
      };
      audio.onended = clearFlag;
      audio.onerror = clearFlag;

      const playPromise = audio.play();
      if (playPromise && typeof playPromise.then === "function") {
        await playPromise;
      }
      if (runId !== this.playRunId) {
        try {
          audio.pause();
        } catch {}
        return false;
      }
      this.isAudioElementBlessed = true;
      return true;
    } catch {
      if (runId === this.playRunId) {
        this.isPlayingSound = false;
      }
      return false;
    }
  }
}
