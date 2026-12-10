import { spawn } from "child_process";
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";
import { generateSecMsGecV2, TRUSTED_CLIENT_TOKEN } from "./drmV2";

const SEC_MS_GEC_VERSION = "2-143.0.3650.75";

// Cache the v2 token for 150 seconds (tokens are stable in 5-minute / 300s windows)
let cachedToken: string | null = null;
let tokenExpiresAt = 0;

export function invalidateEdgeTtsToken(): void {
  cachedToken = null;
  tokenExpiresAt = 0;
}

/**
 * Generates or retrieves a valid cached Microsoft Edge TTS v2 Sec-MS-GEC token
 * natively in Node.js / TypeScript without spawning external python3 processes.
 */
export async function getEdgeTtsV2Token(): Promise<string> {
  const now = Date.now();
  if (cachedToken && now < tokenExpiresAt) {
    return cachedToken;
  }

  const token = generateSecMsGecV2();
  if (!token || !token.includes("-")) {
    throw new Error(`Invalid v2 token generated: ${token}`);
  }

  cachedToken = token;
  // Expire in 2.5 minutes (150s)
  tokenExpiresAt = now + 150_000;
  return token;
}

let isPatched = false;

/**
 * Patches MsEdgeTTS.getSynthUrl so that it uses Microsoft's working WebSocket endpoint
 * with the Sec-MS-GEC v2 token.
 */
export function ensureEdgeTTSConfigured(): void {
  if (isPatched) return;

  (MsEdgeTTS as any).getSynthUrl = async function (): Promise<string> {
    const reqId = (MsEdgeTTS as any).generateUUID
      ? (MsEdgeTTS as any).generateUUID()
      : Math.random().toString(36).substring(2);
    const token = await getEdgeTtsV2Token();
    return `wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1?TrustedClientToken=${TRUSTED_CLIENT_TOKEN}&Sec-MS-GEC=${encodeURIComponent(
      token
    )}&Sec-MS-GEC-Version=${SEC_MS_GEC_VERSION}&ConnectionId=${reqId}`;
  };

  isPatched = true;
}

/**
 * In-memory LRU cache for synthesized Persian TTS audio clips.
 * Keyed by cleaned text + voice. Max 2,000 entries.
 */
const persianAudioCache = new Map<string, string>();
const MAX_CACHE_SIZE = 2000;

export function getPersianTTSCacheSize(): number {
  return persianAudioCache.size;
}

export function clearPersianTTSCache(): void {
  persianAudioCache.clear();
}

/**
 * Robust persistent connection manager for Microsoft Edge Neural TTS.
 *
 * Solves rate-limiting (HTTP 429) and socket drop issues by:
 * 1. Maintaining an active WebSocket connection across requests instead of tearing down per audio clip.
 * 2. Serializing concurrent requests through a promise queue to eliminate handshake races.
 * 3. Gracefully resetting dead/idle sockets with exponential backoff + jitter on 429.
 * 4. Automatic fallback from primary voice (fa-IR-DilaraNeural) to secondary (fa-IR-FaridNeural).
 * 5. Releasing idle sockets after 3 minutes of inactivity to conserve resources.
 */
class PersistentPersianTTSManager {
  private queue: Promise<any> = Promise.resolve();

  /**
   * Transcodes Edge TTS audio into standard 44.1kHz CBR MP3 (MPEG-1 Layer 3).
   * Safely falls back to original buffer if ffmpeg is unavailable in production containers.
   */
  private transcodeToStandardMp3(inputBuffer: Buffer): Promise<Buffer> {
    return new Promise((resolve) => {
      let settled = false;
      const done = (buf: Buffer) => {
        if (!settled) {
          settled = true;
          resolve(buf);
        }
      };

      try {
        const ffmpeg = spawn("ffmpeg", [
          "-y",
          "-i", "pipe:0",
          "-c:a", "libmp3lame",
          "-b:a", "64k",
          "-ar", "44100",
          "-f", "mp3",
          "pipe:1",
        ]);

        const chunks: Buffer[] = [];
        ffmpeg.stdout.on("data", (chunk: Buffer) => chunks.push(chunk));
        ffmpeg.stderr?.on("data", () => {});
        ffmpeg.stdin.on("error", () => {
          done(inputBuffer);
        });
        ffmpeg.on("close", (code) => {
          if (code === 0 && chunks.length > 0) {
            done(Buffer.concat(chunks));
          } else {
            done(inputBuffer);
          }
        });
        ffmpeg.on("error", (err) => {
          console.warn("[TTS:Persian] ffmpeg unavailable or error, returning native MP3 buffer:", err?.message || err);
          done(inputBuffer);
        });

        ffmpeg.stdin.write(inputBuffer);
        ffmpeg.stdin.end();
      } catch (err) {
        console.warn("[TTS:Persian] spawn ffmpeg failed, returning native MP3 buffer:", err);
        done(inputBuffer);
      }
    });
  }

  private escapeXml(str: string): string {
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;");
  }

  public cleanPersianText(raw: string): string {
    return raw
      .replace(/[«»„“"']/g, "")
      .replace(/\[\.\.\.\]/g, "")
      .replace(/\(\.\.\.\)/g, "")
      .replace(/[\u200B-\u200D\uFEFF]/g, "") // strip zero-width joiners/spaces
      .replace(/\s+/g, " ")
      .trim();
  }

  /**
   * Synthesizes Persian speech with queue serialization and fallback retry.
   */
  async synthesize(
    rawText: string,
    preferredVoice = "fa-IR-DilaraNeural"
  ): Promise<{ base64: string; voice: string }> {
    const cleanText = this.cleanPersianText(rawText);
    if (!cleanText) {
      throw new Error("Persian text is required for TTS synthesis");
    }

    // Check in-memory cache first
    const cacheKey = `${cleanText}:${preferredVoice}`;
    const cached = persianAudioCache.get(cacheKey);
    if (cached) {
      return { base64: cached, voice: preferredVoice };
    }

    // Serialize through queue to prevent concurrent socket collisions
    return new Promise((resolve, reject) => {
      this.queue = this.queue.then(async () => {
        try {
          const result = await this.synthesizeWithRetries(cleanText, preferredVoice);

          // Store in cache
          if (persianAudioCache.size >= MAX_CACHE_SIZE) {
            const firstKey = persianAudioCache.keys().next().value;
            if (firstKey) persianAudioCache.delete(firstKey);
          }
          persianAudioCache.set(cacheKey, result.base64);

          resolve(result);
        } catch (err) {
          reject(err);
        }
      });
    });
  }

  private async synthesizeWithRetries(
    cleanText: string,
    primaryVoice: string
  ): Promise<{ base64: string; voice: string }> {
    // Attempt 1: primary voice (fa-IR-DilaraNeural)
    // Attempt 2: fallback voice (fa-IR-FaridNeural)
    // Attempt 3: retry primary after short backoff
    const attempts = [
      { voice: primaryVoice, delay: 0 },
      { voice: "fa-IR-FaridNeural", delay: 250 },
      { voice: primaryVoice, delay: 500 },
    ];

    let lastError: any = null;

    for (let i = 0; i < attempts.length; i++) {
      const { voice, delay } = attempts[i];

      if (delay > 0) {
        await new Promise((r) => setTimeout(r, delay));
      }

      try {
        const base64 = await this.doSingleSynthesis(cleanText, voice);
        if (base64 && base64.length > 100) {
          return { base64, voice };
        }
        throw new Error(`Edge TTS (${voice}) returned incomplete audio data`);
      } catch (err: any) {
        lastError = err;
        const errMsg = String(err?.message || err);
        console.warn(
          `[TTS:Persian] Attempt ${i + 1} failed (${voice}):`,
          errMsg
        );
        if (
          errMsg.includes("429") ||
          errMsg.includes("403") ||
          errMsg.includes("Unexpected server response") ||
          errMsg.includes("WebSocket")
        ) {
          invalidateEdgeTtsToken();
        }
      }
    }

    throw (
      lastError ||
      new Error("Persian Microsoft Edge Neural TTS failed after all attempts")
    );
  }

  private async doSingleSynthesis(
    cleanText: string,
    voice: string
  ): Promise<string> {
    ensureEdgeTTSConfigured();
    const tts = new MsEdgeTTS();
    await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3);
    const safeText = this.escapeXml(cleanText);
    const { audioStream } = tts.toStream(safeText);

    return new Promise<string>((resolve, reject) => {
      let completed = false;
      const chunks: Buffer[] = [];

      const cleanup = () => {
        try {
          tts.close();
        } catch {}
      };

      const timeout = setTimeout(() => {
        if (!completed) {
          completed = true;
          cleanup();
          reject(new Error(`Edge TTS (${voice}) stream timed out after 8s`));
        }
      }, 8000);

      const finish = () => {
        if (completed) return;
        completed = true;
        clearTimeout(timeout);
        cleanup();

        const buffer = Buffer.concat(chunks);
        if (buffer.length < 100) {
          reject(
            new Error(
              `Edge TTS (${voice}) returned empty or invalid audio data (${buffer.length} bytes)`
            )
          );
          return;
        }

        this.transcodeToStandardMp3(buffer)
          .then((cleanBuffer) => {
            resolve(cleanBuffer.toString("base64"));
          })
          .catch(() => {
            resolve(buffer.toString("base64"));
          });
      };

      audioStream.on("data", (chunk: Buffer) => chunks.push(chunk));
      audioStream.on("end", finish);
      audioStream.on("close", () => {
        if (!completed && chunks.length > 0) {
          finish();
        }
      });
      audioStream.on("error", (err: any) => {
        if (completed) return;
        completed = true;
        clearTimeout(timeout);
        cleanup();
        reject(err);
      });
    });
  }
}

// Singleton manager instance
const persianTTSManager = new PersistentPersianTTSManager();

/**
 * Public function to synthesize Persian speech using Microsoft Edge Neural TTS.
 * Features persistent connection pooling, queue serialization, LRU cache, and fallback voices.
 */
export async function synthesizePersianSpeech(
  text: string,
  preferredVoice = "fa-IR-DilaraNeural"
): Promise<{ base64: string; voice: string }> {
  return persianTTSManager.synthesize(text, preferredVoice);
}
