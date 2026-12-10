import { describe, it, expect } from "vitest";
import {
  extractPartizipII,
  extractNounPlural,
  extractGrammarFormAudio,
  getQuickReviewPlaylist,
} from "./quickReviewAudio";
import type { Flashcard, QuickReviewAudioSettings } from "../types";

describe("quickReviewAudio grammar form extraction", () => {
  it("extracts Partizip II for verbs", () => {
    const verbCard: Partial<Flashcard> = {
      term: "gehen",
      partOfSpeech: "Verb",
      grammar: {
        kind: "verb",
        auxiliary: "sein",
        participleII: "gegangen",
      },
    };

    expect(extractPartizipII(verbCard as Flashcard)).toBe("ist gegangen");
    expect(extractGrammarFormAudio(verbCard as Flashcard)).toEqual({
      text: "ist gegangen",
      language: "de",
    });
  });

  it("extracts plural form for nouns", () => {
    const nounCard: Partial<Flashcard> = {
      term: "Zange",
      partOfSpeech: "Nomen",
      grammar: {
        kind: "noun",
        article: "die",
        gender: "f",
        plural: "Zangen",
        pluralArticle: "die",
      },
    };

    expect(extractNounPlural(nounCard as Flashcard)).toBe("die Zangen");
    expect(extractGrammarFormAudio(nounCard as Flashcard)).toEqual({
      text: "die Zangen",
      language: "de",
    });
  });

  it("returns null for adjectives and other non-noun/non-verb cards", () => {
    const adjCard: Partial<Flashcard> = {
      term: "schnell",
      partOfSpeech: "Adjektiv",
      grammar: {
        kind: "other",
      },
    };

    expect(extractPartizipII(adjCard as Flashcard)).toBeNull();
    expect(extractNounPlural(adjCard as Flashcard)).toBeNull();
    expect(extractGrammarFormAudio(adjCard as Flashcard)).toBeNull();
  });

  it("orders sequential playlist correctly: Word -> Partizip/Plural -> Persian -> Example -> TransformedExample", () => {
    const card: Partial<Flashcard> = {
      term: "gehen",
      canonicalForm: "gehen",
      primaryMeaning: "رفتن",
      exampleFull: "Ich gehe nach Hause.",
      transformedExample: "Ich bin nach Hause gegangen.",
      partOfSpeech: "Verb",
      grammar: {
        kind: "verb",
        auxiliary: "sein",
        participleII: "gegangen",
      },
    };

    const allEnabled: QuickReviewAudioSettings = {
      word: true,
      partizipII: true,
      persianMeaning: true,
      germanExample: true,
      transformedExample: true,
    };

    const playlist = getQuickReviewPlaylist(card as Flashcard, allEnabled);
    expect(playlist).toHaveLength(5);
    expect(playlist[0].type).toBe("word");
    expect(playlist[1].type).toBe("partizipII");
    expect(playlist[2].type).toBe("persianMeaning");
    expect(playlist[3].type).toBe("germanExample");
    expect(playlist[4].type).toBe("transformedExample");
    expect(playlist[4].text).toBe("Ich bin nach Hause gegangen.");
    expect(playlist[4].language).toBe("de");
  });

  it("plays only enabled steps in exact custom order with duplicates while skipping disabled steps and missing fields", () => {
    const verbCard: Partial<Flashcard> = {
      term: "gehen",
      canonicalForm: "gehen",
      primaryMeaning: "رفتن",
      exampleFull: "Ich gehe nach Hause.",
      transformedExample: "Ich bin nach Hause gegangen.",
      partOfSpeech: "Verb",
      grammar: {
        kind: "verb",
        auxiliary: "sein",
        participleII: "gegangen",
      },
    };

    const customSettings: QuickReviewAudioSettings = {
      word: true,
      partizipII: false,
      persianMeaning: true,
      germanExample: true,
      transformedExample: false,
      intervalSeconds: 1,
      sequence: [
        { id: "step-disabled-ex", type: "germanExample", enabled: false },
        { id: "step-meaning", type: "persianMeaning", enabled: true },
        { id: "step-word-1", type: "word", enabled: true },
        { id: "step-word-disabled", type: "word", enabled: false },
        { id: "step-word-2", type: "word", enabled: true },
        { id: "step-p2-disabled", type: "partizipII", enabled: false },
        { id: "step-ex-enabled", type: "germanExample", enabled: true },
      ],
    };

    const playlist = getQuickReviewPlaylist(verbCard as Flashcard, customSettings);
    expect(playlist.map((item) => ({ stepId: item.stepId, type: item.type }))).toEqual([
      { stepId: "step-meaning", type: "persianMeaning" },
      { stepId: "step-word-1", type: "word" },
      { stepId: "step-word-2", type: "word" },
      { stepId: "step-ex-enabled", type: "germanExample" },
    ]);

    // Non-applicable field (adjective Partizip II) is skipped even if enabled
    const adjCard: Partial<Flashcard> = {
      term: "schnell",
      canonicalForm: "schnell",
      primaryMeaning: "سریع",
      exampleFull: "Er läuft schnell.",
      partOfSpeech: "Adjektiv",
      grammar: { kind: "other" },
    };

    const adjPlaylist = getQuickReviewPlaylist(adjCard as Flashcard, {
      word: true,
      partizipII: true,
      persianMeaning: true,
      germanExample: false,
      intervalSeconds: 1,
      sequence: [
        { id: "w1", type: "word", enabled: true },
        { id: "p2", type: "partizipII", enabled: true },
        { id: "m1", type: "persianMeaning", enabled: false },
      ],
    });
    expect(adjPlaylist.map((i) => i.stepId)).toEqual(["w1"]);
  });
});

