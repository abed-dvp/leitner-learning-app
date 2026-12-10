import { describe, it, expect } from "vitest";
import {
  AUDIO_STEP_TYPES,
  MAX_AUDIO_SEQUENCE_STEPS,
  addAudioStep,
  deleteAudioStep,
  deriveAudioBooleansFromSequence,
  getEffectiveAudioSequence,
  migrateLegacyAudioBooleansToSequence,
  moveAudioStep,
  normalizeAudioSequenceSteps,
  resolveQuickReviewAudioSettings,
  resolveStudyRevealAudioSequence,
  toggleAudioStep,
  validateAudioSequence,
} from "./audioSequence";
import type { AudioSequenceStep, QuickReviewAudioSettings } from "../types";

describe("audioSequence — Ordered Audio Sequence Engine", () => {
  it("1 & 2. Enables/disables individual steps while keeping disabled steps in the sequence", () => {
    const initial: AudioSequenceStep[] = [
      { id: "s1", type: "word", enabled: true },
      { id: "s2", type: "persianMeaning", enabled: true },
      { id: "s3", type: "germanExample", enabled: true },
    ];

    const afterDisable = toggleAudioStep(initial, "s2");
    expect(afterDisable).toHaveLength(3);
    expect(afterDisable[1]).toEqual({
      id: "s2",
      type: "persianMeaning",
      enabled: false,
    });

    // Disabled step persists through normalization & resolution
    const resolved = resolveQuickReviewAudioSettings({
      sequence: afterDisable,
      intervalSeconds: 1,
    });
    expect(resolved.sequence).toEqual(afterDisable);
    expect(resolved.persianMeaning).toBe(false);
    expect(resolved.word).toBe(true);
    expect(resolved.germanExample).toBe(true);
  });

  it("3. Re-enabling a disabled step restores it at its exact original position and ID", () => {
    const initial: AudioSequenceStep[] = [
      { id: "s1", type: "word", enabled: true },
      { id: "s2", type: "partizipII", enabled: true },
      { id: "s3", type: "persianMeaning", enabled: true },
      { id: "s4", type: "germanExample", enabled: true },
    ];

    const disabled = toggleAudioStep(initial, "s3");
    expect(disabled[2].enabled).toBe(false);

    const reEnabled = toggleAudioStep(disabled, "s3");
    expect(reEnabled).toEqual(initial);
    expect(reEnabled[2].id).toBe("s3");
    expect(reEnabled[2].enabled).toBe(true);
  });

  it("4. Supports duplicate audio types with unique IDs and independent toggles", () => {
    let seq: AudioSequenceStep[] = [
      { id: "w1", type: "word", enabled: true },
      { id: "m1", type: "persianMeaning", enabled: true },
    ];
    seq = addAudioStep(seq, "word");
    seq = addAudioStep(seq, "word");

    expect(seq).toHaveLength(4);
    expect(seq[2].type).toBe("word");
    expect(seq[3].type).toBe("word");
    expect(new Set(seq.map((s) => s.id)).size).toBe(4);

    // Disable only the middle duplicate (index 2)
    const middleWordId = seq[2].id;
    const updated = toggleAudioStep(seq, middleWordId);

    expect(updated[0].enabled).toBe(true);
    expect(updated[1].enabled).toBe(true);
    expect(updated[2].enabled).toBe(false);
    expect(updated[3].enabled).toBe(true);

    // Derived boolean stays true because other "word" occurrences are enabled
    expect(deriveAudioBooleansFromSequence(updated).word).toBe(true);
  });

  it("5. Deleting one occurrence of a duplicate type removes only that exact step ID", () => {
    const seq: AudioSequenceStep[] = [
      { id: "w-first", type: "word", enabled: true },
      { id: "m-1", type: "persianMeaning", enabled: true },
      { id: "w-second", type: "word", enabled: false },
      { id: "w-third", type: "word", enabled: true },
    ];

    const afterDelete = deleteAudioStep(seq, "w-second");
    expect(afterDelete).toEqual([
      { id: "w-first", type: "word", enabled: true },
      { id: "m-1", type: "persianMeaning", enabled: true },
      { id: "w-third", type: "word", enabled: true },
    ]);
  });

  it("6. Reordering enabled and disabled steps preserves enabled states and duplicates", () => {
    const seq: AudioSequenceStep[] = [
      { id: "w1", type: "word", enabled: true },
      { id: "m1", type: "persianMeaning", enabled: false },
      { id: "w2", type: "word", enabled: true },
      { id: "ex1", type: "germanExample", enabled: false },
    ];

    // Move disabled "persianMeaning" to index 0
    const movedUp = moveAudioStep(seq, 1, 0);
    expect(movedUp.map((s) => `${s.id}:${s.enabled}`)).toEqual([
      "m1:false",
      "w1:true",
      "w2:true",
      "ex1:false",
    ]);

    // Move enabled "w2" to the end
    const movedDown = moveAudioStep(movedUp, 2, 3);
    expect(movedDown.map((s) => `${s.id}:${s.enabled}`)).toEqual([
      "m1:false",
      "w1:true",
      "ex1:false",
      "w2:true",
    ]);

    // Out-of-bounds or no-op returns same reference
    expect(moveAudioStep(movedDown, -1, 0)).toBe(movedDown);
    expect(moveAudioStep(movedDown, 0, 99)).toBe(movedDown);
    expect(moveAudioStep(movedDown, 1, 1)).toBe(movedDown);
  });

  it("10. Validates that at least one step is enabled while permitting empty enabled count check", () => {
    const allDisabled: AudioSequenceStep[] = [
      { id: "s1", type: "word", enabled: false },
      { id: "s2", type: "persianMeaning", enabled: false },
    ];
    expect(validateAudioSequence(allDisabled)).toEqual({
      isValid: false,
      enabledCount: 0,
      totalCount: 2,
    });

    expect(validateAudioSequence([])).toEqual({
      isValid: false,
      enabledCount: 0,
      totalCount: 0,
    });

    const oneEnabled = toggleAudioStep(allDisabled, "s2");
    expect(validateAudioSequence(oneEnabled)).toEqual({
      isValid: true,
      enabledCount: 1,
      totalCount: 2,
    });
  });

  it("11. Migrates legacy Quick Review and Study boolean settings preserving exact legacy order", () => {
    expect(AUDIO_STEP_TYPES).toEqual([
      "word",
      "partizipII",
      "persianMeaning",
      "germanExample",
      "transformedExample",
    ]);

    const legacyQuickReview: QuickReviewAudioSettings = {
      word: true,
      partizipII: false,
      persianMeaning: true,
      germanExample: false,
      transformedExample: true,
      intervalSeconds: 1.5,
    };

    const migratedQR = getEffectiveAudioSequence(legacyQuickReview);
    expect(migratedQR.map((s) => [s.type, s.enabled])).toEqual([
      ["word", true],
      ["partizipII", false],
      ["persianMeaning", true],
      ["germanExample", false],
      ["transformedExample", true],
    ]);

    const migratedStudy = resolveStudyRevealAudioSequence({
      autoPlayAudioOnReveal: false,
      autoPlayGrammarFormOnReveal: true,
      autoPlayPersianMeaningOnReveal: true,
      autoPlayExampleOnReveal: false,
      autoPlayTransformedExampleOnReveal: true,
    });
    expect(migratedStudy.map((s) => [s.type, s.enabled])).toEqual([
      ["word", false],
      ["partizipII", true],
      ["persianMeaning", true],
      ["germanExample", false],
      ["transformedExample", true],
    ]);

    const directMigrated = migrateLegacyAudioBooleansToSequence(
      { word: true, germanExample: true },
      "legacy"
    );
    expect(directMigrated.map((s) => s.type)).toEqual(AUDIO_STEP_TYPES);
    expect(directMigrated.filter((s) => s.enabled).map((s) => s.type)).toEqual([
      "word",
      "germanExample",
    ]);
  });

  it("caps sequences at MAX_AUDIO_SEQUENCE_STEPS and deduplicates corrupted step IDs safely", () => {
    let seq: AudioSequenceStep[] = [];
    for (let i = 0; i < MAX_AUDIO_SEQUENCE_STEPS + 5; i++) {
      seq = addAudioStep(seq, "word");
    }
    expect(seq).toHaveLength(MAX_AUDIO_SEQUENCE_STEPS);

    const normalized = normalizeAudioSequenceSteps([
      { id: "dup", type: "word", enabled: true },
      { id: "dup", type: "persianMeaning", enabled: false },
      { id: "bad", type: "invalidType", enabled: true },
    ]);
    expect(normalized).toHaveLength(2);
    expect(normalized![0].id).not.toBe(normalized![1].id);
    expect(normalized![1].enabled).toBe(false);
  });
});
