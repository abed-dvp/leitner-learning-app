import { db, type CheckpointMusicTrackRecord } from "../db/database";

export const CUSTOM_CHECKPOINT_MUSIC_PREFIX = "custom:";
export const MAX_CHECKPOINT_MUSIC_FILE_BYTES = 25 * 1024 * 1024; // 25 MB per track

export interface CheckpointMusicTrackMeta {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: number;
}

export type CheckpointMusicUploadErrorCode =
  | "unsupported_format"
  | "file_too_large"
  | "quota_exceeded"
  | "storage_error";

export interface CheckpointMusicUploadError {
  fileName: string;
  code: CheckpointMusicUploadErrorCode;
}

export interface CheckpointMusicSaveResult {
  added: CheckpointMusicTrackMeta[];
  errors: CheckpointMusicUploadError[];
}

export interface CheckpointMusicTableAdapter {
  toArray: () => Promise<CheckpointMusicTrackRecord[]>;
  get: (id: string) => Promise<CheckpointMusicTrackRecord | undefined>;
  put: (record: CheckpointMusicTrackRecord) => Promise<unknown>;
  delete: (id: string) => Promise<void>;
}

const SUPPORTED_EXTENSIONS = new Set([
  "mp3",
  "m4a",
  "aac",
  "wav",
  "ogg",
  "oga",
  "opus",
]);

const SUPPORTED_MIME_TYPES = new Set([
  "audio/mpeg",
  "audio/mp3",
  "audio/mp4",
  "audio/x-m4a",
  "audio/m4a",
  "audio/aac",
  "audio/aacp",
  "audio/wav",
  "audio/x-wav",
  "audio/wave",
  "audio/vnd.wave",
  "audio/ogg",
  "audio/opus",
  "application/ogg",
]);

const EXTENSION_TO_MIME: Record<string, string> = {
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  aac: "audio/aac",
  wav: "audio/wav",
  ogg: "audio/ogg",
  oga: "audio/ogg",
  opus: "audio/ogg",
};

export function isCustomCheckpointMusicId(
  trackId: string | null | undefined
): boolean {
  return (
    typeof trackId === "string" &&
    trackId.startsWith(CUSTOM_CHECKPOINT_MUSIC_PREFIX) &&
    trackId.length > CUSTOM_CHECKPOINT_MUSIC_PREFIX.length
  );
}

function getFileExtension(fileName: string): string {
  const clean = fileName.trim().toLowerCase();
  const lastDot = clean.lastIndexOf(".");
  if (lastDot < 0 || lastDot === clean.length - 1) return "";
  return clean.slice(lastDot + 1);
}

function normalizeMimeType(rawType: string | undefined, ext: string): string {
  const base = (rawType || "").split(";")[0].trim().toLowerCase();
  if (base) return base;
  return EXTENSION_TO_MIME[ext] || "";
}

function browserCanPlayMime(
  mimeType: string,
  canPlayTypeFn?: (mime: string) => string
): boolean | null {
  if (!mimeType) return null;
  if (canPlayTypeFn) {
    return canPlayTypeFn(mimeType) !== "";
  }
  if (typeof document === "undefined") return null;
  try {
    const audio = document.createElement("audio");
    if (typeof audio.canPlayType !== "function") return null;
    // Detect environments (such as jsdom) where canPlayType is unimplemented and always returns ""
    const probeMp3 = audio.canPlayType("audio/mpeg");
    const probeWav = audio.canPlayType("audio/wav");
    if (probeMp3 === "" && probeWav === "") {
      return null;
    }
    return audio.canPlayType(mimeType) !== "";
  } catch {
    return null;
  }
}

export function validateUploadedAudioFile(
  file: Pick<File, "name" | "type" | "size">,
  options?: {
    maxBytes?: number;
    canPlayType?: (mime: string) => string;
  }
): { valid: true; mimeType: string } | { valid: false; code: CheckpointMusicUploadErrorCode } {
  const maxBytes = options?.maxBytes ?? MAX_CHECKPOINT_MUSIC_FILE_BYTES;
  const ext = getFileExtension(file.name || "");
  const mimeType = normalizeMimeType(file.type, ext);

  if (!Number.isFinite(file.size) || file.size <= 0) {
    return { valid: false, code: "unsupported_format" };
  }

  if (file.size > maxBytes) {
    return { valid: false, code: "file_too_large" };
  }

  const hasSupportedExt = SUPPORTED_EXTENSIONS.has(ext);
  const hasSupportedMime = SUPPORTED_MIME_TYPES.has(mimeType);
  const isGenericAudioMime = mimeType.startsWith("audio/");

  if (!hasSupportedExt && !hasSupportedMime && !isGenericAudioMime) {
    return { valid: false, code: "unsupported_format" };
  }

  if (mimeType) {
    const canPlay = browserCanPlayMime(mimeType, options?.canPlayType);
    if (canPlay === false) {
      // Check alternate MIME for the file extension (e.g. audio/x-m4a vs audio/mp4)
      const fallbackMime = EXTENSION_TO_MIME[ext];
      const canPlayFallback =
        fallbackMime && fallbackMime !== mimeType
          ? browserCanPlayMime(fallbackMime, options?.canPlayType)
          : false;
      if (canPlayFallback !== true) {
        return { valid: false, code: "unsupported_format" };
      }
      return { valid: true, mimeType: fallbackMime };
    }
  }

  return {
    valid: true,
    mimeType: mimeType || EXTENSION_TO_MIME[ext] || "audio/mpeg",
  };
}

export function isQuotaExceededError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const record = err as {
    name?: string;
    code?: number;
    message?: string;
    inner?: { name?: string; code?: number; message?: string };
  };
  const names = [record.name, record.inner?.name].filter(Boolean);
  if (
    names.some(
      (n) =>
        n === "QuotaExceededError" ||
        n === "NS_ERROR_DOM_QUOTA_REACHED"
    )
  ) {
    return true;
  }
  const codes = [record.code, record.inner?.code];
  if (codes.includes(22) || codes.includes(1014)) {
    return true;
  }
  const messages = [record.message, record.inner?.message]
    .filter((m): m is string => typeof m === "string")
    .map((m) => m.toLowerCase());
  return messages.some((m) => m.includes("quota"));
}

function generateCustomTrackId(): string {
  const rand =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().replace(/-/g, "").slice(0, 12)
      : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  return `${CUSTOM_CHECKPOINT_MUSIC_PREFIX}${rand}`;
}

function toMeta(record: CheckpointMusicTrackRecord): CheckpointMusicTrackMeta {
  return {
    id: record.id,
    name: record.name,
    mimeType: record.mimeType,
    sizeBytes: record.sizeBytes,
    createdAt: record.createdAt,
  };
}

export class CheckpointMusicStorage {
  private static getDefaultTable(): CheckpointMusicTableAdapter {
    return db.checkpointMusicTracks;
  }

  static async listTracks(
    table: CheckpointMusicTableAdapter = this.getDefaultTable()
  ): Promise<CheckpointMusicTrackMeta[]> {
    try {
      const records = await table.toArray();
      return records
        .filter(
          (r): r is CheckpointMusicTrackRecord =>
            Boolean(r && typeof r.id === "string" && typeof r.name === "string")
        )
        .sort((a, b) => a.createdAt - b.createdAt)
        .map(toMeta);
    } catch (err) {
      console.warn("[CheckpointMusicStorage] Failed to list tracks:", err);
      return [];
    }
  }

  static async getTrackById(
    id: string,
    table: CheckpointMusicTableAdapter = this.getDefaultTable()
  ): Promise<CheckpointMusicTrackRecord | null> {
    if (!isCustomCheckpointMusicId(id)) return null;
    try {
      const record = await table.get(id);
      if (!record || !record.blob) return null;
      return record;
    } catch (err) {
      console.warn("[CheckpointMusicStorage] Failed to load track:", err);
      return null;
    }
  }

  static async getTrackBlob(
    id: string,
    table: CheckpointMusicTableAdapter = this.getDefaultTable()
  ): Promise<Blob | null> {
    const record = await this.getTrackById(id, table);
    return record?.blob ?? null;
  }

  static async saveFiles(
    files: Iterable<File>,
    options?: {
      table?: CheckpointMusicTableAdapter;
      maxBytes?: number;
      canPlayType?: (mime: string) => string;
      now?: () => number;
    }
  ): Promise<CheckpointMusicSaveResult> {
    const table = options?.table ?? this.getDefaultTable();
    const nowFn = options?.now ?? (() => Date.now());
    const added: CheckpointMusicTrackMeta[] = [];
    const errors: CheckpointMusicUploadError[] = [];

    let offset = 0;
    for (const file of Array.from(files)) {
      const displayName = (file.name || "").trim() || "audio";
      const validation = validateUploadedAudioFile(file, {
        maxBytes: options?.maxBytes,
        canPlayType: options?.canPlayType,
      });

      if (validation.valid === false) {
        errors.push({ fileName: displayName, code: validation.code });
        continue;
      }

      const record: CheckpointMusicTrackRecord = {
        id: generateCustomTrackId(),
        name: displayName,
        mimeType: validation.mimeType,
        sizeBytes: file.size,
        blob: file,
        createdAt: nowFn() + offset,
      };
      offset += 1;

      try {
        await table.put(record);
        added.push(toMeta(record));
      } catch (err) {
        if (isQuotaExceededError(err)) {
          errors.push({ fileName: displayName, code: "quota_exceeded" });
          break;
        }
        console.warn("[CheckpointMusicStorage] Failed to save track:", err);
        errors.push({ fileName: displayName, code: "storage_error" });
      }
    }

    return { added, errors };
  }

  static async deleteTrack(
    id: string,
    table: CheckpointMusicTableAdapter = this.getDefaultTable()
  ): Promise<boolean> {
    if (!isCustomCheckpointMusicId(id)) return false;
    try {
      await table.delete(id);
      return true;
    } catch (err) {
      console.warn("[CheckpointMusicStorage] Failed to delete track:", err);
      return false;
    }
  }
}
