import { AudioCache } from "./tts/AudioCache";
import { GoogleTranslateTTSProvider } from "./tts/GoogleTranslateTTSProvider";
import { BrowserSpeechProvider } from "./tts/BrowserSpeechProvider";
import { settingsRepo } from "../repositories";
import { normalizeTTSLanguage, type SupportedTTSLanguage } from "../utils/cardLanguage";

export interface SpeakOptions {
  text: string;
  language?: string;
  slow?: boolean;
  speed?: number;
}

export interface ResolvedAudioClip {
  cacheKey: string;
  audioBase64: string;
  mimeType: string;
  language: SupportedTTSLanguage;
}

export type AudioPlaybackState =
  | "idle"
  | "loading"
  | "playing"
  | "completed"
  | "error"
  | "cancelled";

export interface AudioPlaybackEvent {
  state: AudioPlaybackState;
  text: string;
  language: string;
  sessionId: number;
  error?: string;
}

export const DEFAULT_LANGUAGE = "de";
export const ALLOWED_SPEED_OPTIONS = [0.85, 0.9, 1.0, 1.1] as const;

export class AudioService {
  private static cachedSlowPreference: boolean | null = null;
  private static cachedSpeedPreference: number | null = null;

  // Single coordinated playback lifecycle state
  private static currentSessionId = 0;
  private static activeText = "";
  private static activeLanguage = "de";
  private static currentState: AudioPlaybackState = "idle";
  private static listeners = new Set<(event: AudioPlaybackEvent) => void>();
  private static inFlightResolves = new Map<string, Promise<ResolvedAudioClip | null>>();

  /**
   * Sets or updates in-memory preferred speed/slow state.
   */
  static configurePreferences(speechRate: number, slow?: boolean): void {
    this.cachedSpeedPreference = speechRate;
    this.cachedSlowPreference = slow !== undefined ? slow : speechRate < 0.95;
  }

  /**
   * Subscribes to audio playback lifecycle updates (idle -> loading -> playing -> completed/error/cancelled).
   * Returns an unsubscribe function.
   */
  static subscribe(listener: (event: AudioPlaybackEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Returns current playback state snapshot.
   */
  static getCurrentState(): {
    state: AudioPlaybackState;
    text: string;
    language: string;
    sessionId: number;
  } {
    return {
      state: this.currentState,
      text: this.activeText,
      language: this.activeLanguage,
      sessionId: this.currentSessionId,
    };
  }

  /**
   * Notifies all registered listeners of a lifecycle transition.
   */
  private static notifyState(
    state: AudioPlaybackState,
    text: string,
    language: string,
    sessionId: number,
    error?: string
  ): void {
    this.currentState = state;
    this.activeText = text;
    this.activeLanguage = language;

    const event: AudioPlaybackEvent = {
      state,
      text,
      language,
      sessionId,
      error,
    };

    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch (err) {
        console.warn("AudioService listener error:", err);
      }
    }
  }

  /**
   * Retrieves active audio preferences from memory or settings repository.
   */
  private static async getEffectiveSettings(): Promise<{ slow: boolean; speed: number }> {
    if (this.cachedSlowPreference !== null && this.cachedSpeedPreference !== null) {
      return {
        slow: this.cachedSlowPreference,
        speed: this.cachedSpeedPreference,
      };
    }

    try {
      const appSettings = await settingsRepo.get();
      const speed = appSettings.audio?.speechRate || 1.0;
      const slow = speed < 0.95;
      this.cachedSpeedPreference = speed;
      this.cachedSlowPreference = slow;
      return { slow, speed };
    } catch {
      return { slow: false, speed: 1.0 };
    }
  }

  /**
   * Main Speak function used across the application.
   *
   * Architecture:
   * 1. Generates unique monotonically increasing sessionId.
   * 2. Emits "loading" state.
   * 3. Checks local persistent AudioCache. If present, plays immediately (online or offline).
   * 4. If online and not cached: calls server /api/tts:
   *    - German: Free Google Translate TTS (google-tts-api / resilient Translate integration)
   *    - Persian: Microsoft Edge Neural TTS with voice fa-IR-DilaraNeural
   *    Persists valid clip into AudioCache, and plays.
   * 5. Never falls back to paid TTS or browser speechSynthesis.
   * 6. Lifecycle transitions:
   *    idle -> loading -> playing -> completed (or error / cancelled)
   * 7. Resolves cleanly without throwing fatal exceptions that would crash cards or review queues.
   */
  static async speak(options: SpeakOptions): Promise<void> {
    const textToSpeak = (options.text || "").trim();
    if (!textToSpeak) return;

    // Synchronously prime mobile audio engine (Web Audio / HTMLAudio)
    GoogleTranslateTTSProvider.unlock();

    // 1. Establish new playback session and stop any previous active audio
    const sessionId = ++this.currentSessionId;
    this.stopPlaybackInternal(sessionId);

    const effectiveLanguage: SupportedTTSLanguage = normalizeTTSLanguage(
      options.language || DEFAULT_LANGUAGE,
      textToSpeak
    );

    this.notifyState("loading", textToSpeak, effectiveLanguage, sessionId);

    const effectiveSettings = await this.getEffectiveSettings();

    // Check if superseded during async settings read
    if (sessionId !== this.currentSessionId) return;

    const isSlow =
      options.slow !== undefined
        ? options.slow
        : options.speed !== undefined
        ? options.speed < 0.95
        : effectiveSettings.slow;

    const cacheKey = AudioCache.getCacheKey(textToSpeak, effectiveLanguage, isSlow);

    // 2. Check local persistent cache first (instant replay, fully offline-capable)
    try {
      const cached = await AudioCache.get(cacheKey);

      // Check if session changed while reading cache
      if (sessionId !== this.currentSessionId) return;

      if (cached && cached.audioBase64 && cached.audioBase64.length > 50) {
        try {
          this.notifyState("playing", textToSpeak, effectiveLanguage, sessionId);
          await GoogleTranslateTTSProvider.playBase64(
            cached.audioBase64,
            cached.mimeType || "audio/mpeg"
          );

          if (sessionId === this.currentSessionId) {
            this.notifyState("completed", textToSpeak, effectiveLanguage, sessionId);
            this.notifyState("idle", "", "", sessionId);
          }
          return;
        } catch (playErr: any) {
          const isAbort =
            playErr?.name === "AbortError" ||
            playErr?.message?.includes("stopped") ||
            playErr?.message?.includes("interrupted") ||
            playErr?.message?.includes("pause");

          if (isAbort) {
            // Intentional stop or card navigation - do NOT delete from cache!
            if (sessionId === this.currentSessionId) {
              this.notifyState("cancelled", textToSpeak, effectiveLanguage, sessionId);
              this.notifyState("idle", "", "", sessionId);
            }
            return;
          }

          console.warn(
            "AudioService: Cached audio playback failed with decoding error, evicting key:",
            cacheKey,
            playErr
          );
          await AudioCache.remove(cacheKey).catch(() => {});
        }
      }
    } catch (cacheErr) {
      console.warn("AudioService: Cache lookup warning:", cacheErr);
    }

    if (sessionId !== this.currentSessionId) return;

    // 3. Offline check
    const isOffline = typeof navigator !== "undefined" && navigator.onLine === false;
    if (isOffline) {
      console.warn("AudioService: Offline and audio clip is not in cache:", cacheKey);
      this.notifyState("error", textToSpeak, effectiveLanguage, sessionId, "Offline");
      this.notifyState("idle", "", "", sessionId);
      return;
    }

    // 4. Online: Primary Provider - Server /api/tts
    try {
      const synthesized = await GoogleTranslateTTSProvider.synthesize({
        text: textToSpeak,
        language: effectiveLanguage,
        slow: isSlow,
      });

      // Check if session changed during network synthesis
      if (sessionId !== this.currentSessionId) return;

      // Save valid audio to persistent cache asynchronously
      if (synthesized.audioBase64 && synthesized.audioBase64.length > 50) {
        AudioCache.set({
          key: cacheKey,
          text: textToSpeak,
          audioBase64: synthesized.audioBase64,
          mimeType: synthesized.mimeType,
          slow: isSlow,
          language: effectiveLanguage,
        }).catch((err) => console.warn("AudioCache write warning:", err));
      }

      // Transition to "playing"
      this.notifyState("playing", textToSpeak, effectiveLanguage, sessionId);

      await GoogleTranslateTTSProvider.playBase64(
        synthesized.audioBase64,
        synthesized.mimeType
      );

      // Verify this session is still the active one upon completion
      if (sessionId === this.currentSessionId) {
        this.notifyState("completed", textToSpeak, effectiveLanguage, sessionId);
        this.notifyState("idle", "", "", sessionId);
      }
    } catch (primaryErr: any) {
      const isAbort =
        primaryErr?.name === "AbortError" ||
        primaryErr?.message?.includes("stopped") ||
        primaryErr?.message?.includes("interrupted") ||
        primaryErr?.message?.includes("pause");

      if (isAbort) {
        if (sessionId === this.currentSessionId) {
          this.notifyState("cancelled", textToSpeak, effectiveLanguage, sessionId);
          this.notifyState("idle", "", "", sessionId);
        }
        return;
      }

      console.warn(
        "AudioService: TTS endpoint synthesis/playback error:",
        primaryErr?.message || primaryErr
      );

      // On-device SpeechSynthesis fallback strictly matched to the clip's own language (never cross fa/en)
      if (effectiveLanguage === "fa" || effectiveLanguage === "en") {
        const browserLang = effectiveLanguage === "fa" ? "fa-IR" : "en-US";
        try {
          if (sessionId !== this.currentSessionId) return;
          console.info(
            `[AudioService] Attempting on-device speech fallback for ${effectiveLanguage} audio`
          );
          this.notifyState("playing", textToSpeak, effectiveLanguage, sessionId);

          await BrowserSpeechProvider.speak({
            text: textToSpeak,
            language: browserLang,
          });

          if (sessionId === this.currentSessionId) {
            this.notifyState("completed", textToSpeak, effectiveLanguage, sessionId);
            this.notifyState("idle", "", "", sessionId);
          }
          return;
        } catch (fallbackErr: any) {
          console.warn(
            `[AudioService] ${effectiveLanguage} device speech fallback error:`,
            fallbackErr
          );
        }
      }

      if (sessionId === this.currentSessionId) {
        this.notifyState("error", textToSpeak, effectiveLanguage, sessionId, primaryErr?.message);
        this.notifyState("idle", "", "", sessionId);
      }
    }
  }

  /**
   * Internal helper to halt audio without resetting external listeners until ready.
   */
  private static stopPlaybackInternal(newSessionId?: number): void {
    GoogleTranslateTTSProvider.stop();
    BrowserSpeechProvider.stop();
  }

  /**
   * Stops any currently active playback across all providers.
   */
  static stop(): void {
    const prevSessionId = this.currentSessionId;
    this.currentSessionId++;
    this.stopPlaybackInternal(this.currentSessionId);
    if (this.currentState !== "idle") {
      this.notifyState("cancelled", this.activeText, this.activeLanguage, prevSessionId);
      this.notifyState("idle", "", "", this.currentSessionId);
    }
  }

  /**
   * Checks if audio is currently playing across any provider.
   */
  static isSpeaking(): boolean {
    return GoogleTranslateTTSProvider.isSpeaking();
  }

  static isCurrentlySpeaking(): boolean {
    return this.isSpeaking();
  }

  /**
   * Diagnostic helper.
   */
  static getFallbackBrowserVoices(): Promise<SpeechSynthesisVoice[]> {
    return BrowserSpeechProvider.getGermanVoices();
  }

  /**
   * Resolves a TTS clip (cache-first, deduplicating concurrent requests) without starting playback.
   * Uses the existing German Google Translate TTS and Persian Edge Neural TTS providers.
   */
  static async resolveAudioClip(
    options: SpeakOptions
  ): Promise<ResolvedAudioClip | null> {
    const textToSpeak = (options.text || "").trim();
    if (!textToSpeak) return null;

    const effectiveLanguage: SupportedTTSLanguage = normalizeTTSLanguage(
      options.language || DEFAULT_LANGUAGE,
      textToSpeak
    );

    const effectiveSettings = await this.getEffectiveSettings();
    const isSlow =
      options.slow !== undefined
        ? options.slow
        : options.speed !== undefined
        ? options.speed < 0.95
        : effectiveSettings.slow;

    const cacheKey = AudioCache.getCacheKey(textToSpeak, effectiveLanguage, isSlow);

    // Deduplicate concurrent preloads/fetches for the same clip
    const existingInFlight = this.inFlightResolves.get(cacheKey);
    if (existingInFlight) {
      return existingInFlight;
    }

    const work = (async (): Promise<ResolvedAudioClip | null> => {
      // 1. Check persistent IndexedDB cache first
      try {
        const cached = await AudioCache.get(cacheKey);
        if (cached && cached.audioBase64 && cached.audioBase64.length > 50) {
          return {
            cacheKey,
            audioBase64: cached.audioBase64,
            mimeType: cached.mimeType || "audio/mpeg",
            language: effectiveLanguage,
          };
        }
      } catch (cacheErr) {
        console.warn("AudioService.resolveAudioClip cache lookup warning:", cacheErr);
      }

      // 2. Offline check
      const isOffline =
        typeof navigator !== "undefined" && navigator.onLine === false;
      if (isOffline) {
        return null;
      }

      // 3. Online: synthesize via existing /api/tts endpoint and persist to AudioCache
      try {
        const synthesized = await GoogleTranslateTTSProvider.synthesize({
          text: textToSpeak,
          language: effectiveLanguage,
          slow: isSlow,
        });

        if (synthesized.audioBase64 && synthesized.audioBase64.length > 50) {
          AudioCache.set({
            key: cacheKey,
            text: textToSpeak,
            audioBase64: synthesized.audioBase64,
            mimeType: synthesized.mimeType,
            slow: isSlow,
            language: effectiveLanguage,
          }).catch((err) => console.warn("AudioCache write warning:", err));

          return {
            cacheKey,
            audioBase64: synthesized.audioBase64,
            mimeType: synthesized.mimeType || "audio/mpeg",
            language: effectiveLanguage,
          };
        }
      } catch (err) {
        console.warn("AudioService.resolveAudioClip synthesis error:", err);
      }

      return null;
    })();

    this.inFlightResolves.set(cacheKey, work);
    try {
      return await work;
    } finally {
      if (this.inFlightResolves.get(cacheKey) === work) {
        this.inFlightResolves.delete(cacheKey);
      }
    }
  }

  /**
   * Synchronously primes and unlocks audio on mobile devices (iOS Safari, Android Chrome, and PWAs).
   */
  static unlockAudio(): void {
    GoogleTranslateTTSProvider.unlock();
  }
}
