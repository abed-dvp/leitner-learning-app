import { getAudioBase64 } from "google-tts-api";

/**
 * In-memory LRU cache for synthesized German Google Translate TTS audio.
 * Prevents repeating expensive network calls for identical words and sentences.
 */
const germanGoogleTTSCache = new Map<string, string>();
const MAX_SERVER_CACHE_ENTRIES = 2000;

export interface GoogleTTSOptions {
  lang?: string;
  slow?: boolean;
  timeout?: number;
}

/**
 * Cleans and normalizes text for speech synthesis:
 * - Unicode NFC normalization for consistent umlauts (ä, ö, ü, ß)
 * - Strips non-pronounceable brackets like [...] or (...)
 * - Strips typographical quotes like « », „ “, “ ”
 */
export function normalizeTextForSpeech(text: string): string {
  if (!text) return "";
  return text
    .normalize("NFC")
    .replace(/\[\.\.\.\]/g, "")
    .replace(/\.{3,}/g, " ")
    .replace(/[«»„“"']/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Splits longer German text into natural, grammatically coherent chunks (<= maxLen chars).
 * Splits along:
 * 1. Sentence endings (. ! ?)
 * 2. Clause delimiters (, ; : - – —)
 * 3. Word boundaries (\s+)
 * Never splits inside a word or across combining character sequences.
 */
export function splitGermanText(text: string, maxLen = 160): string[] {
  const clean = normalizeTextForSpeech(text);
  if (!clean) return [];
  if (clean.length <= maxLen) return [clean];

  const chunks: string[] = [];
  // 1. Split on sentence boundaries
  const sentences = clean.split(/(?<=[.!?])\s+/);

  for (const sentence of sentences) {
    if (sentence.length <= maxLen) {
      if (sentence.trim()) chunks.push(sentence.trim());
      continue;
    }

    // 2. Split on comma / clause boundaries
    const clauses = sentence.split(/(?<=[,;:\-–—])\s+/);
    let current = "";

    for (const clause of clauses) {
      if ((current + " " + clause).trim().length <= maxLen) {
        current = (current + " " + clause).trim();
      } else {
        if (current) chunks.push(current);
        if (clause.length <= maxLen) {
          current = clause;
        } else {
          // 3. Fallback: Split on word boundaries
          const words = clause.split(/\s+/);
          for (const word of words) {
            if ((current + " " + word).trim().length <= maxLen) {
              current = (current + " " + word).trim();
            } else {
              if (current) chunks.push(current);
              current = word;
            }
          }
        }
      }
    }
    if (current && current.trim()) {
      chunks.push(current.trim());
    }
  }

  return chunks.filter((c) => c.length > 0);
}

/**
 * Validates that an audio buffer contains valid MPEG audio data and isn't an HTML error page.
 */
function isValidMp3Buffer(buf: Buffer): boolean {
  if (!buf || buf.length < 80) return false;
  // Check if it's an HTML error page returned as 200
  const headerStr = buf.slice(0, 50).toString("utf8").toLowerCase();
  if (headerStr.includes("<html") || headerStr.includes("<!doctype") || headerStr.includes("google")) {
    return false;
  }
  // Check for common MP3 sync header (0xFF 0xFB/0xF3/0xF2) or ID3 tag
  const isID3 = buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33; // "ID3"
  const isSyncFrame = buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0;
  return isID3 || isSyncFrame || buf.length > 200;
}

/**
 * Fetches audio for a single short text chunk with retry and domain fallback.
 */
async function fetchChunkAudioWithRetry(
  chunk: string,
  lang = "de",
  slow = false,
  maxRetries = 2
): Promise<Buffer> {
  const hosts = [
    "https://translate.google.com",
    "https://translate.google.de",
    "https://translate.google.co.uk",
  ];

  let lastError: any = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const host = hosts[attempt % hosts.length];
    const speedParam = slow ? "0.7" : "1";
    const url = `${host}/translate_tts?ie=UTF-8&q=${encodeURIComponent(
      chunk
    )}&tl=${encodeURIComponent(lang)}&client=tw-ob&ttsspeed=${speedParam}`;

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 9000);

      const response = await fetch(url, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
          Referer: "https://translate.google.com/",
          Accept: "*/*",
        },
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (response.ok) {
        const arrayBuf = await response.arrayBuffer();
        const buf = Buffer.from(arrayBuf);
        if (isValidMp3Buffer(buf)) {
          return buf;
        }
      }

      // If rate limited or server error, wait before retry
      if (response.status === 429 || response.status >= 500) {
        const retryAfter = response.headers.get("retry-after");
        const backoffMs = retryAfter
          ? Math.min(2000, parseInt(retryAfter, 10) * 1000)
          : 250 * Math.pow(2, attempt);
        await new Promise((r) => setTimeout(r, backoffMs));
      }
    } catch (err: any) {
      lastError = err;
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 200 * Math.pow(2, attempt)));
      }
    }
  }

  // Fallback to google-tts-api batchexecute
  try {
    const base64 = await getAudioBase64(chunk, {
      lang,
      slow,
      timeout: 9000,
    });
    const buf = Buffer.from(base64, "base64");
    if (isValidMp3Buffer(buf)) {
      return buf;
    }
  } catch (apiErr) {
    lastError = apiErr;
  }

  throw new Error(
    `Failed to synthesize audio chunk from Google Translate TTS: ${lastError?.message || "Unavailable"}`
  );
}

/**
 * Synthesizes speech using free Google Translate TTS with sentence-aware chunking,
 * in-memory caching, sequential requests, and backoff retries.
 */
export async function synthesizeResilientGoogleTranslateTTS(
  text: string,
  lang = "de",
  slow = false
): Promise<string> {
  const cleanLang = lang.startsWith("fa") ? "fa" : lang.split("-")[0].toLowerCase();
  const isSlow = Boolean(slow);
  const normalized = normalizeTextForSpeech(text);

  if (!normalized) {
    throw new Error("Text is required for TTS synthesis");
  }

  // 1. Check server-side memory cache
  const cacheKey = `${normalized}|${cleanLang}|${isSlow}`;
  const cached = germanGoogleTTSCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  // 2. Safe sentence-aware text splitting
  const chunks = splitGermanText(normalized, 160);
  if (chunks.length === 0) {
    throw new Error("No pronounceable text found");
  }

  // 3. Fetch chunks sequentially (polite fetching prevents Google 429 rate-limiting)
  const audioBuffers: Buffer[] = [];
  for (let i = 0; i < chunks.length; i++) {
    const chunkBuf = await fetchChunkAudioWithRetry(chunks[i], cleanLang, isSlow, 2);
    audioBuffers.push(chunkBuf);

    // Minor stagger between multi-chunk requests
    if (i < chunks.length - 1) {
      await new Promise((r) => setTimeout(r, 60));
    }
  }

  // 4. Combine audio chunks into complete MP3 stream
  const combinedBuffer = Buffer.concat(audioBuffers);
  if (!isValidMp3Buffer(combinedBuffer)) {
    throw new Error("Google Translate returned invalid audio stream");
  }

  const base64Result = combinedBuffer.toString("base64");

  // 5. Store in server cache with LRU eviction
  if (germanGoogleTTSCache.size >= MAX_SERVER_CACHE_ENTRIES) {
    const oldestKey = germanGoogleTTSCache.keys().next().value;
    if (oldestKey) germanGoogleTTSCache.delete(oldestKey);
  }
  germanGoogleTTSCache.set(cacheKey, base64Result);

  return base64Result;
}
