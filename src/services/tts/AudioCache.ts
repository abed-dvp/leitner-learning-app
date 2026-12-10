import { db, type CachedAudioRecord } from "../../db/database";

const MAX_CACHE_ENTRIES = 500;
const BATCH_EVICTION_SIZE = 50;

export class AudioCache {
  /**
   * Generates a deterministic cache key based on text, language, and slow flag.
   * Format: text|language|slow
   * Example: schwören|de|false
   */
  static getCacheKey(
    text: string,
    language = "de",
    slow = false
  ): string {
    const cleanText = (text || "").trim().toLowerCase();
    const cleanLang = (language || "de").trim().split("-")[0].toLowerCase();
    const isSlow = Boolean(slow);
    return `v4|${cleanText}|${cleanLang}|${isSlow}`;
  }

  /**
   * Retrieves a cached audio record by its key.
   * If found, updates lastAccessedAt timestamp for LRU management.
   */
  static async get(key: string): Promise<CachedAudioRecord | null> {
    try {
      const record = await db.audioCache.get(key);
      if (record) {
        // Update last accessed time without blocking
        db.audioCache.update(key, { lastAccessedAt: Date.now() }).catch(() => {});
        return record;
      }
      return null;
    } catch (err) {
      console.warn("AudioCache: Failed to get item from cache", err);
      return null;
    }
  }

  /**
   * Stores an audio clip in the cache and performs LRU eviction if needed.
   */
  static async set(entry: {
    key: string;
    text: string;
    audioBase64: string;
    mimeType?: string;
    slow?: boolean;
    language?: string;
  }): Promise<void> {
    try {
      const now = Date.now();
      const sizeBytes = Math.round((entry.audioBase64.length * 3) / 4);

      const record: CachedAudioRecord = {
        key: entry.key,
        text: entry.text,
        audioBase64: entry.audioBase64,
        mimeType: entry.mimeType || "audio/mpeg",
        slow: Boolean(entry.slow),
        language: entry.language || "de",
        sizeBytes,
        createdAt: now,
        lastAccessedAt: now,
      };

      await db.audioCache.put(record);

      // Check for cache eviction asynchronously
      this.maintainCacheSize().catch(() => {});
    } catch (err) {
      console.warn("AudioCache: Failed to store item in cache", err);
    }
  }

  /**
   * Deletes a specific cached audio entry by key
   */
  static async remove(key: string): Promise<void> {
    try {
      await db.audioCache.delete(key);
    } catch (err) {
      console.warn("AudioCache: Failed to delete key from cache", err);
    }
  }

  /**
   * Evicts oldest records if cache exceeds MAX_CACHE_ENTRIES
   */
  private static async maintainCacheSize(): Promise<void> {
    try {
      const total = await db.audioCache.count();
      if (total > MAX_CACHE_ENTRIES) {
        const excess = total - MAX_CACHE_ENTRIES + BATCH_EVICTION_SIZE;
        const oldestKeys = await db.audioCache
          .orderBy("lastAccessedAt")
          .limit(excess)
          .primaryKeys();

        if (oldestKeys.length > 0) {
          await db.audioCache.bulkDelete(oldestKeys);
        }
      }
    } catch (err) {
      console.warn("AudioCache: Cache eviction error", err);
    }
  }

  /**
   * Clears all cached audio files
   */
  static async clear(): Promise<void> {
    try {
      await db.audioCache.clear();
    } catch (err) {
      console.warn("AudioCache: Failed to clear cache", err);
    }
  }

  /**
   * Returns the count of cached clips
   */
  static async count(): Promise<number> {
    try {
      return await db.audioCache.count();
    } catch {
      return 0;
    }
  }

  /**
   * Converts base64 audio data to a playable object URL
   */
  static base64ToBlobUrl(base64: string, mimeType = "audio/mpeg"): string {
    const cleanBase64 = (base64 || "")
      .replace(/^data:audio\/[a-z0-9]+;base64,/i, "")
      .replace(/\s+/g, "");
    if (!cleanBase64 || cleanBase64.length < 50) {
      throw new Error("Invalid or empty base64 audio data");
    }
    const byteCharacters = atob(cleanBase64);
    const byteArray = new Uint8Array(byteCharacters.length);
    for (let i = 0; i < byteCharacters.length; i++) {
      byteArray[i] = byteCharacters.charCodeAt(i);
    }
    const blob = new Blob([byteArray], { type: mimeType || "audio/mpeg" });
    return URL.createObjectURL(blob);
  }
}
