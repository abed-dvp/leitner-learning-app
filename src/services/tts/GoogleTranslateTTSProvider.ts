export interface GoogleTranslateTTSOptions {
  text: string;
  language?: string;
  slow?: boolean;
}

// 48-byte minimal valid PCM WAV silence used to synchronously bless HTMLAudioElement on iOS/Android user gesture
const SILENT_WAV_DATA_URI =
  "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";

export class GoogleTranslateTTSProvider {
  private static audioContext: AudioContext | null = null;
  private static activeSource: AudioBufferSourceNode | null = null;
  private static sharedAudio: HTMLAudioElement | null = null;
  private static activeReject: ((reason?: any) => void) | null = null;
  private static activeTimeoutId: any = null;
  private static isPlayingState = false;
  private static isAudioBlessed = false;
  private static isUnlocked = false;

  /**
   * Synchronously primes and unlocks audio on mobile devices (iOS Safari, Android Chrome, and PWAs).
   * Blesses the persistent shared HTMLAudioElement using a silent sound during direct user gesture.
   */
  static unlock(): void {
    if (typeof window === "undefined") return;

    // 1. Bless persistent HTMLAudioElement synchronously within user gesture
    try {
      if (!this.sharedAudio) {
        const audio = new Audio();
        audio.preload = "auto";
        this.sharedAudio = audio;
      }

      if (!this.isAudioBlessed && this.sharedAudio) {
        const audio = this.sharedAudio;
        audio.src = SILENT_WAV_DATA_URI;
        const playPromise = audio.play();
        if (playPromise !== undefined) {
          playPromise
            .then(() => {
              this.isAudioBlessed = true;
              try {
                audio.pause();
                audio.currentTime = 0;
              } catch {}
            })
            .catch(() => {
              // Ignore initial gesture catch
            });
        }
      }
    } catch {
      // ignore
    }

    // 2. Web Audio API AudioContext resume
    try {
      const AudioCtxClass =
        window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtxClass) {
        if (!this.audioContext) {
          this.audioContext = new AudioCtxClass();
        }
        if (this.audioContext && this.audioContext.state === "suspended") {
          this.audioContext.resume().catch(() => {});
        }
        // Actively play a 1-sample silent node to prime audio hardware pipeline on mobile
        try {
          const silentBuf = this.audioContext.createBuffer(1, 1, 22050);
          const src = this.audioContext.createBufferSource();
          src.buffer = silentBuf;
          src.connect(this.audioContext.destination);
          src.start(0);
        } catch {}
      }
    } catch {
      // ignore
    }

    this.isUnlocked = true;
  }

  /**
   * Calls server-side endpoint /api/tts to synthesize audio:
   * - German: Free Google Translate TTS with sentence-aware chunking & LRU cache
   * - Persian: Microsoft Edge Neural TTS with voice fa-IR-DilaraNeural
   * Includes automatic retry for network/502 errors.
   */
  static async synthesize(
    options: GoogleTranslateTTSOptions
  ): Promise<{ audioBase64: string; mimeType: string }> {
    const cleanText = (options.text || "").trim();
    if (!cleanText) {
      throw new Error("Text is required for TTS synthesis");
    }

    const payload = {
      text: cleanText,
      language: options.language || "de",
      slow: Boolean(options.slow),
    };

    let lastError: any = null;

    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 15000);

        const response = await fetch("/api/tts", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });

        clearTimeout(timeoutId);

        if (!response.ok) {
          throw new Error(`TTS synthesis HTTP ${response.status}`);
        }

        const data = await response.json();
        if (!data.success || !data.audioContent || data.audioContent.length < 50) {
          throw new Error(data.error || "TTS synthesis returned invalid audio");
        }

        return {
          audioBase64: data.audioContent,
          mimeType: data.mimeType || "audio/mpeg",
        };
      } catch (err: any) {
        lastError = err;
        if (attempt === 0) {
          // Wait 600ms before retry
          await new Promise((r) => setTimeout(r, 600));
        }
      }
    }

    throw lastError || new Error("Google Translate TTS synthesis failed");
  }

  /**
   * Plays synthesized base64 audio data using a mobile-resilient dual-engine architecture:
   *
   * Strategy 1: Blessed HTMLAudioElement with Data URL
   *  - Native hardware playback on iOS Safari, Android, and PWAs without Blob URL restrictions.
   *  - Immune to gesture timeout when primed via `unlock()`.
   *
   * Strategy 2: Web Audio API (AudioContext)
   *  - Fallback engine if HTMLAudio is not ready.
   */
  static playBase64(audioBase64: string, mimeType = "audio/mpeg"): Promise<void> {
    return new Promise(async (resolve, reject) => {
      // Stop any existing playback first
      this.stop();

      const cleanBase64 = (audioBase64 || "")
        .replace(/^data:audio\/[a-z0-9]+;base64,/i, "")
        .replace(/\s+/g, "");

      if (!cleanBase64 || cleanBase64.length < 50) {
        reject(new Error("Invalid audio base64 data for playback"));
        return;
      }

      this.isPlayingState = true;
      this.activeReject = reject;

      // Safety timeout: automatically resolve after 35s to prevent any review countdown hang
      this.activeTimeoutId = setTimeout(() => {
        this.cleanup();
        resolve();
      }, 35000);

      const dataUrl = `data:${mimeType || "audio/mpeg"};base64,${cleanBase64}`;

      // 1. Try Web Audio API first (instant, hardware accelerated, works with unlocked AudioContext)
      const webAudioSuccess = await this.tryPlayWebAudio(cleanBase64, resolve, reject);
      if (webAudioSuccess) {
        return;
      }

      // 2. Fallback to blessed HTMLAudioElement (with Blob URL & Data URL support)
      const htmlSuccess = await this.playViaBlessedAudio(dataUrl, cleanBase64, mimeType, resolve, reject);
      if (htmlSuccess) {
        return;
      }

      // If both fail, cleanly reject
      this.cleanup();
      reject(new Error("Audio playback failed on this device"));
    });
  }

  private static playViaBlessedAudio(
    dataUrl: string,
    cleanBase64: string,
    mimeType: string,
    onEnded: () => void,
    onError: (err: any) => void
  ): Promise<boolean> {
    return new Promise<boolean>((resolveResult) => {
      try {
        if (!this.sharedAudio) {
          this.sharedAudio = new Audio();
        }
        const audio = this.sharedAudio;

        let resolved = false;
        let blobUrl: string | null = null;

        const finishSuccess = () => {
          if (resolved) return;
          resolved = true;
          if (blobUrl) {
            try {
              URL.revokeObjectURL(blobUrl);
            } catch {}
            blobUrl = null;
          }
          this.cleanup();
          onEnded();
        };

        const finishError = (e: any) => {
          if (resolved) return;
          resolved = true;
          if (blobUrl) {
            try {
              URL.revokeObjectURL(blobUrl);
            } catch {}
            blobUrl = null;
          }
          console.warn("[Audio] HTMLAudio error event:", e);
          resolveResult(false);
        };

        audio.onended = finishSuccess;
        audio.onerror = finishError;
        audio.preload = "auto";

        try {
          const binary = atob(cleanBase64);
          const len = binary.length;
          const bytes = new Uint8Array(len);
          for (let i = 0; i < len; i++) {
            bytes[i] = binary.charCodeAt(i);
          }
          const blob = new Blob([bytes], { type: mimeType || "audio/mpeg" });
          blobUrl = URL.createObjectURL(blob);
          audio.src = blobUrl;
        } catch {
          audio.src = dataUrl;
        }

        try {
          audio.load();
        } catch {}

        const playPromise = audio.play();
        if (playPromise !== undefined) {
          playPromise
            .then(() => {
              this.isAudioBlessed = true;
              resolveResult(true);
            })
            .catch((err) => {
              if (err?.name === "AbortError") {
                this.cleanup();
                onError(err);
                resolveResult(true);
                return;
              }
              console.warn("[Audio] HTMLAudio play error:", err?.message || err);
              resolveResult(false);
            });
        } else {
          resolveResult(true);
        }
      } catch (err) {
        console.warn("[Audio] HTMLAudio exception:", err);
        resolveResult(false);
      }
    });
  }

  private static async tryPlayWebAudio(
    cleanBase64: string,
    onEnded: () => void,
    onError: (err: any) => void
  ): Promise<boolean> {
    if (typeof window === "undefined") return false;

    try {
      const AudioCtxClass =
        window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtxClass) return false;

      if (!this.audioContext) {
        this.audioContext = new AudioCtxClass();
      }

      const ctx = this.audioContext;
      if (ctx.state === "suspended") {
        await ctx.resume().catch(() => {});
      }

      // Convert base64 string to ArrayBuffer
      const binary = atob(cleanBase64);
      const len = binary.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        bytes[i] = binary.charCodeAt(i);
      }

      // Decode audio data safely with timeout guard (prevents silent promise hanging)
      const audioBuffer = await new Promise<AudioBuffer>((res, rej) => {
        let finished = false;
        const timer = setTimeout(() => {
          if (!finished) {
            finished = true;
            rej(new Error("decodeAudioData timeout"));
          }
        }, 6000);

        try {
          const promise = ctx.decodeAudioData(
            bytes.buffer.slice(0),
            (buf) => {
              if (!finished) {
                finished = true;
                clearTimeout(timer);
                res(buf);
              }
            },
            (err) => {
              if (!finished) {
                finished = true;
                clearTimeout(timer);
                rej(err || new Error("decodeAudioData failure"));
              }
            }
          );
          if (promise && typeof promise.then === "function") {
            promise
              .then((buf) => {
                if (!finished) {
                  finished = true;
                  clearTimeout(timer);
                  res(buf);
                }
              })
              .catch((err) => {
                if (!finished) {
                  finished = true;
                  clearTimeout(timer);
                  rej(err);
                }
              });
          }
        } catch (callErr) {
          clearTimeout(timer);
          rej(callErr);
        }
      });

      if (!this.isPlayingState) {
        // Was stopped while decoding was in progress
        return true;
      }

      const source = ctx.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(ctx.destination);
      this.activeSource = source;

      source.onended = () => {
        if (this.activeSource === source) {
          this.activeSource = null;
        }
        this.cleanup();
        onEnded();
      };

      source.start(0);
      return true;
    } catch (webAudioErr) {
      console.warn("[Audio] Web Audio API playback failed:", webAudioErr);
      return false;
    }
  }

  private static cleanup(): void {
    if (this.activeTimeoutId) {
      clearTimeout(this.activeTimeoutId);
      this.activeTimeoutId = null;
    }
    this.isPlayingState = false;
    this.activeReject = null;

    if (this.activeSource) {
      try {
        this.activeSource.stop();
        this.activeSource.disconnect();
      } catch {}
      this.activeSource = null;
    }

    if (this.sharedAudio) {
      this.sharedAudio.onended = null;
      this.sharedAudio.onerror = null;
    }
  }

  /**
   * Stops currently playing audio if any.
   */
  static stop(): void {
    const rej = this.activeReject;
    this.cleanup();

    if (rej) {
      const abortErr = new Error("Playback was stopped");
      abortErr.name = "AbortError";
      try {
        rej(abortErr);
      } catch {}
    }

    if (this.sharedAudio) {
      try {
        this.sharedAudio.pause();
        this.sharedAudio.currentTime = 0;
      } catch {}
    }
  }

  /**
   * Checks if audio is currently playing.
   */
  static isSpeaking(): boolean {
    return this.isPlayingState;
  }
}
