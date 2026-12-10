/**
 * Generates and plays a soft, pleasant two-note harmonic chime (~0.72s)
 * when Quick Review reaches a scheduled Periodic Pause checkpoint.
 *
 * Uses locally synthesized 16-bit mono PCM WAV audio AND a persistent
 * gesture-unlocked Web Audio AudioContext (no network, no paid API, no Gemini TTS)
 * so checkpoint chimes fire reliably offline, in mobile browsers, in installed
 * Android PWAs, in Energy Saving mode, and through the background Media Session
 * audio pipeline when the screen is locked.
 */

export const PERIODIC_PAUSE_CHIME_DURATION_SEC = 0.72;
const CHIME_SAMPLE_RATE = 22050;

// Peak amplitude kept gentle (~0.20 / -14 dBFS) so it is soothing relative to TTS
const MASTER_GAIN = 0.2;

let cachedChimeWavBuffer: ArrayBuffer | null = null;
let cachedChimeDataUri: string | null = null;
let cachedChimeBlobUrl: string | null = null;

/**
 * Synthesizes a 16-bit mono PCM WAV buffer containing a warm, gentle two-note
 * ascending chime (C5 -> E5/G5 harmonic bell with raised-cosine attack and smooth
 * exponential decay).
 */
export function buildPeriodicPauseChimeWavBuffer(): ArrayBuffer {
  if (cachedChimeWavBuffer) {
    return cachedChimeWavBuffer;
  }

  const numSamples = Math.round(
    PERIODIC_PAUSE_CHIME_DURATION_SEC * CHIME_SAMPLE_RATE
  );
  const bytesPerSample = 2;
  const dataSize = numSamples * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  // Standard 44-byte RIFF WAVE header
  writeString(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // Linear PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, CHIME_SAMPLE_RATE, true);
  view.setUint32(28, CHIME_SAMPLE_RATE * bytesPerSample, true);
  view.setUint16(32, bytesPerSample, true);
  view.setUint16(34, 16, true); // 16-bit
  writeString(36, "data");
  view.setUint32(40, dataSize, true);

  // Two gentle bell notes:
  // Note 1 (t = 0.00s): C5 (523.25 Hz)
  // Note 2 (t = 0.15s): G5 (783.99 Hz) with a soft E5 (659.25 Hz) warmth
  const notes = [
    { startSec: 0.0, freq: 523.25, overtoneFreq: 1046.5, weight: 0.52, decayRate: 5.5 },
    { startSec: 0.15, freq: 659.25, overtoneFreq: 1318.5, weight: 0.24, decayRate: 6.0 },
    { startSec: 0.15, freq: 783.99, overtoneFreq: 1567.98, weight: 0.56, decayRate: 4.8 },
  ];

  const attackSec = 0.018;
  const fadeOutStartSec = PERIODIC_PAUSE_CHIME_DURATION_SEC - 0.06;

  for (let i = 0; i < numSamples; i++) {
    const t = i / CHIME_SAMPLE_RATE;
    let sample = 0;

    for (const note of notes) {
      const localT = t - note.startSec;
      if (localT < 0) continue;

      // Smooth raised-cosine attack to avoid any click/pop
      const attackEnv =
        localT < attackSec
          ? 0.5 * (1 - Math.cos((Math.PI * localT) / attackSec))
          : 1;

      const decayEnv = Math.exp(-note.decayRate * localT);
      const overtoneDecay = Math.exp(-note.decayRate * 1.9 * localT);

      const fundamental = Math.sin(2 * Math.PI * note.freq * localT);
      const overtone = 0.18 * Math.sin(2 * Math.PI * note.overtoneFreq * localT);

      sample +=
        note.weight *
        attackEnv *
        (fundamental * decayEnv + overtone * overtoneDecay);
    }

    // Smooth tail fade-out to zero at end of clip
    if (t > fadeOutStartSec) {
      const tailProgress =
        (t - fadeOutStartSec) /
        (PERIODIC_PAUSE_CHIME_DURATION_SEC - fadeOutStartSec);
      const tailEnv = 0.5 * (1 + Math.cos(Math.PI * Math.min(1, tailProgress)));
      sample *= tailEnv;
    }

    const scaled = Math.max(-1, Math.min(1, sample * MASTER_GAIN));
    view.setInt16(44 + i * 2, Math.round(scaled * 32767), true);
  }

  cachedChimeWavBuffer = buffer;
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

export function getPeriodicPauseChimeDataUri(): string {
  if (cachedChimeDataUri) {
    return cachedChimeDataUri;
  }
  const wav = buildPeriodicPauseChimeWavBuffer();
  cachedChimeDataUri = `data:audio/wav;base64,${arrayBufferToBase64(wav)}`;
  return cachedChimeDataUri;
}

export function getPeriodicPauseChimeAudioSrc(): string {
  if (cachedChimeBlobUrl) {
    return cachedChimeBlobUrl;
  }
  if (
    typeof Blob !== "undefined" &&
    typeof URL !== "undefined" &&
    typeof URL.createObjectURL === "function"
  ) {
    try {
      const wav = buildPeriodicPauseChimeWavBuffer();
      const blob = new Blob([wav], { type: "audio/wav" });
      cachedChimeBlobUrl = URL.createObjectURL(blob);
      return cachedChimeBlobUrl;
    } catch {}
  }
  return getPeriodicPauseChimeDataUri();
}

/**
 * Returns a deterministic checkpoint key so the chime plays at most once per
 * periodic pause checkpoint (and never re-triggers on re-render or page restore).
 */
export function getPeriodicPauseCheckpointKey(
  state: {
    completedUniqueCount: number;
    repeatPassCount: number;
  },
  loopCycle = 1
): string {
  const baseKey = `cp_${state.completedUniqueCount}_rep_${state.repeatPassCount}`;
  return loopCycle > 1 ? `${baseKey}_cycle_${loopCycle}` : baseKey;
}

/**
 * Deterministic single-source guard deciding whether the periodic pause chime
 * should fire for a checkpoint transition.
 */
export function shouldTriggerCheckpointChime(params: {
  wasAlreadyPausedAtCheckpoint: boolean;
  lastPlayedCheckpointKey: string | null;
  nextCheckpointKey: string;
  soundEnabled?: boolean;
}): boolean {
  if (params.wasAlreadyPausedAtCheckpoint) return false;
  if (params.soundEnabled === false) return false;
  if (!params.nextCheckpointKey) return false;
  return params.lastPlayedCheckpointKey !== params.nextCheckpointKey;
}

// 48-byte minimal valid PCM WAV silence used to bless HTMLAudioElement on user gesture
const SILENT_PRIMER_URI =
  "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";

export class PeriodicPauseChimePlayer {
  private static audioElement: HTMLAudioElement | null = null;
  private static sharedAudioCtx: AudioContext | null = null;
  private static isAudioElementBlessed = false;
  private static isPlayingChime = false;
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

  /**
   * Returns true once either Web Audio is running or HTMLAudioElement is blessed.
   */
  static isReady(): boolean {
    const ctxRunning =
      Boolean(this.sharedAudioCtx) && this.sharedAudioCtx?.state === "running";
    return ctxRunning && this.isAudioElementBlessed;
  }

  /**
   * Synchronously primes BOTH the shared Web Audio AudioContext and the
   * HTMLAudioElement during a direct user gesture so later timer-driven
   * checkpoint arrivals always succeed reliably.
   */
  static unlock(): void {
    if (typeof window === "undefined") return;

    // 1. Prime persistent Web Audio AudioContext (primary zero-contention chime path)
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

    // 2. Prime HTMLAudioElement without ever interrupting an active chime
    try {
      if (this.isPlayingChime) return;
      const audio = this.getOrCreateAudioElement();
      if (!audio) return;

      if (!this.isAudioElementBlessed) {
        audio.src = SILENT_PRIMER_URI;
        const p = audio.play();
        if (p && typeof p.then === "function") {
          p.then(() => {
            this.isAudioElementBlessed = true;
            // Only pause if nothing else replaced the primer src in the meantime
            if (!this.isPlayingChime && audio.src === SILENT_PRIMER_URI) {
              try {
                audio.pause();
                audio.currentTime = 0;
              } catch {}
            }
          }).catch(() => {});
        }
      }
    } catch {}
  }

  /**
   * Plays the gentle periodic pause chime once with deterministic fallback between
   * persistent Web Audio synthesis and HTMLAudioElement WAV playback.
   * Returns true if playback started cleanly.
   */
  static async play(): Promise<boolean> {
    if (typeof window === "undefined") return false;
    const runId = ++this.playRunId;
    this.stopActiveNodes();

    // Path 1: Persistent Web Audio AudioContext (immune to HTMLAudioElement contention
    // right after stopCurrentAudio() / TTS cancellation and fast/deterministic in PWAs)
    const webAudioStarted = await this.tryPlayViaSharedAudioContext(runId);
    if (webAudioStarted) {
      return true;
    }
    if (runId !== this.playRunId) return false;

    // Path 2: Blessed HTMLAudioElement with cached Blob/Data WAV URI
    const elementStarted = await this.tryPlayViaAudioElement(runId);
    if (elementStarted) {
      return true;
    }

    return false;
  }

  /**
   * Plays the notification chime once and waits until playback completes.
   * Resolves with true when the chime finishes naturally, or false if stopped
   * early by user interaction or if playback could not start.
   */
  static async playAndWaitUntilFinished(): Promise<boolean> {
    if (typeof window === "undefined") return false;
    const runId = ++this.playRunId;
    this.cancelPendingFinishWait();
    this.stopActiveNodes();

    const webAudioStarted = await this.tryPlayViaSharedAudioContext(runId);
    if (webAudioStarted) {
      return this.waitForChimeCompletion(
        runId,
        Math.ceil(PERIODIC_PAUSE_CHIME_DURATION_SEC * 1000)
      );
    }
    if (runId !== this.playRunId) return false;

    const elementStarted = await this.tryPlayViaAudioElement(runId);
    if (elementStarted) {
      return this.waitForAudioElementCompletion(runId);
    }

    return false;
  }

  static stop(): void {
    this.playRunId += 1;
    this.isPlayingChime = false;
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

  private static waitForChimeCompletion(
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

  private static waitForAudioElementCompletion(runId: number): Promise<boolean> {
    if (runId !== this.playRunId) return Promise.resolve(false);
    const audio = this.audioElement;
    if (!audio) return Promise.resolve(false);

    return new Promise<boolean>((resolve) => {
      let settled = false;
      const maxWaitMs = Math.ceil((PERIODIC_PAUSE_CHIME_DURATION_SEC + 0.5) * 1000);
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

  /**
   * Test helper to reset cached static state between unit tests.
   */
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
    this.isPlayingChime = false;
  }

  private static stopActiveNodes(): void {
    const nodes = this.activeOscillators;
    this.activeOscillators = [];
    for (const osc of nodes) {
      try {
        osc.stop();
        osc.disconnect();
      } catch {}
    }
  }

  private static async tryPlayViaSharedAudioContext(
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

      const now = ctx.currentTime + 0.01;
      const notes = [
        { start: 0.0, freq: 523.25, gain: 0.11, dur: 0.55 },
        { start: 0.15, freq: 659.25, gain: 0.055, dur: 0.5 },
        { start: 0.15, freq: 783.99, gain: 0.12, dur: 0.55 },
      ];

      this.isPlayingChime = true;
      const createdOscillators: OscillatorNode[] = [];

      for (const n of notes) {
        const osc = ctx.createOscillator();
        const gainNode = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(n.freq, now + n.start);
        gainNode.gain.setValueAtTime(0.0001, now + n.start);
        gainNode.gain.linearRampToValueAtTime(n.gain, now + n.start + 0.02);
        gainNode.gain.exponentialRampToValueAtTime(
          0.0001,
          now + n.start + n.dur
        );
        osc.connect(gainNode);
        gainNode.connect(ctx.destination);
        osc.start(now + n.start);
        osc.stop(now + n.start + n.dur + 0.02);
        createdOscillators.push(osc);
      }

      this.activeOscillators = createdOscillators;
      setTimeout(() => {
        if (runId === this.playRunId) {
          this.isPlayingChime = false;
          this.activeOscillators = [];
        }
      }, Math.ceil((PERIODIC_PAUSE_CHIME_DURATION_SEC + 0.15) * 1000));

      return true;
    } catch {
      this.isPlayingChime = false;
      return false;
    }
  }

  private static async tryPlayViaAudioElement(runId: number): Promise<boolean> {
    try {
      const audio = this.getOrCreateAudioElement();
      if (!audio) return false;

      const targetSrc = getPeriodicPauseChimeAudioSrc();
      this.isPlayingChime = true;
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
          this.isPlayingChime = false;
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
        this.isPlayingChime = false;
      }
      return false;
    }
  }
}
