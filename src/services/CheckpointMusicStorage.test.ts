import { describe, it, expect } from "vitest";
import type { CheckpointMusicTrackRecord } from "../db/database";
import {
  CheckpointMusicStorage,
  isCustomCheckpointMusicId,
  MAX_CHECKPOINT_MUSIC_FILE_BYTES,
  validateUploadedAudioFile,
  type CheckpointMusicTableAdapter,
} from "./CheckpointMusicStorage";

function createInMemoryTable(options?: {
  throwOnPut?: Error;
}): CheckpointMusicTableAdapter & { store: Map<string, CheckpointMusicTrackRecord> } {
  const store = new Map<string, CheckpointMusicTrackRecord>();
  return {
    store,
    toArray: async () => Array.from(store.values()),
    get: async (id) => store.get(id),
    put: async (record) => {
      if (options?.throwOnPut) {
        throw options.throwOnPut;
      }
      store.set(record.id, record);
      return record.id;
    },
    delete: async (id) => {
      store.delete(id);
    },
  };
}

function makeFakeAudioFile(
  name: string,
  type: string,
  sizeBytes = 1024
): File {
  const content = new Uint8Array(Math.min(sizeBytes, 64));
  const file = new File([content], name, { type });
  if (file.size !== sizeBytes) {
    Object.defineProperty(file, "size", { value: sizeBytes });
  }
  return file;
}

describe("CheckpointMusicStorage", () => {
  it("validates MP3, M4A/AAC, WAV, and OGG files and rejects unsupported or oversized files", () => {
    expect(
      validateUploadedAudioFile(makeFakeAudioFile("calm.mp3", "audio/mpeg")).valid
    ).toBe(true);
    expect(
      validateUploadedAudioFile(makeFakeAudioFile("study.m4a", "audio/mp4")).valid
    ).toBe(true);
    expect(
      validateUploadedAudioFile(makeFakeAudioFile("tone.wav", "audio/wav")).valid
    ).toBe(true);
    expect(
      validateUploadedAudioFile(makeFakeAudioFile("pad.ogg", "audio/ogg")).valid
    ).toBe(true);

    const unsupported = validateUploadedAudioFile(
      makeFakeAudioFile("notes.txt", "text/plain")
    );
    expect(unsupported).toEqual({ valid: false, code: "unsupported_format" });

    const empty = validateUploadedAudioFile(
      makeFakeAudioFile("empty.mp3", "audio/mpeg", 0)
    );
    expect(empty).toEqual({ valid: false, code: "unsupported_format" });

    const tooLarge = validateUploadedAudioFile(
      makeFakeAudioFile(
        "huge.mp3",
        "audio/mpeg",
        MAX_CHECKPOINT_MUSIC_FILE_BYTES + 1
      )
    );
    expect(tooLarge).toEqual({ valid: false, code: "file_too_large" });

    const browserRejected = validateUploadedAudioFile(
      makeFakeAudioFile("weird.ogg", "audio/ogg"),
      { canPlayType: () => "" }
    );
    expect(browserRejected).toEqual({
      valid: false,
      code: "unsupported_format",
    });
  });

  it("saves multiple personal audio files as raw Blobs, preserves filenames, lists, reads, and deletes", async () => {
    const table = createInMemoryTable();
    const mp3 = makeFakeAudioFile("Lofi Rain - 01.mp3", "audio/mpeg", 4096);
    const wav = makeFakeAudioFile("Soft Guitar.wav", "audio/wav", 8192);
    const invalid = makeFakeAudioFile("document.pdf", "application/pdf", 512);

    const result = await CheckpointMusicStorage.saveFiles([mp3, invalid, wav], {
      table,
      now: () => 1_700_000_000_000,
    });

    expect(result.added).toHaveLength(2);
    expect(result.errors).toEqual([
      { fileName: "document.pdf", code: "unsupported_format" },
    ]);

    expect(result.added[0].name).toBe("Lofi Rain - 01.mp3");
    expect(result.added[1].name).toBe("Soft Guitar.wav");
    expect(isCustomCheckpointMusicId(result.added[0].id)).toBe(true);
    expect(isCustomCheckpointMusicId(result.added[1].id)).toBe(true);

    // Persisted raw Blob (not Base64) in IndexedDB table
    const storedRecord = table.store.get(result.added[0].id);
    expect(storedRecord?.blob).toBeInstanceOf(Blob);

    const listed = await CheckpointMusicStorage.listTracks(table);
    expect(listed.map((t) => t.name)).toEqual([
      "Lofi Rain - 01.mp3",
      "Soft Guitar.wav",
    ]);

    const blob = await CheckpointMusicStorage.getTrackBlob(
      result.added[0].id,
      table
    );
    expect(blob).toBeInstanceOf(Blob);

    // Missing track returns null safely without throwing
    expect(
      await CheckpointMusicStorage.getTrackBlob("custom:does_not_exist", table)
    ).toBeNull();

    // Deleting removes the track cleanly
    expect(
      await CheckpointMusicStorage.deleteTrack(result.added[0].id, table)
    ).toBe(true);
    const afterDelete = await CheckpointMusicStorage.listTracks(table);
    expect(afterDelete.map((t) => t.name)).toEqual(["Soft Guitar.wav"]);
  });

  it("handles browser QuotaExceededError gracefully with clear error code", async () => {
    const quotaError = Object.assign(new Error("Storage quota exceeded"), {
      name: "QuotaExceededError",
    });
    const table = createInMemoryTable({ throwOnPut: quotaError });
    const mp3 = makeFakeAudioFile("Track.mp3", "audio/mpeg", 2048);

    const result = await CheckpointMusicStorage.saveFiles([mp3], { table });

    expect(result.added).toHaveLength(0);
    expect(result.errors).toEqual([
      { fileName: "Track.mp3", code: "quota_exceeded" },
    ]);
  });
});
