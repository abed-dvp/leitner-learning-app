import { describe, it, expect, vi } from "vitest";
import {
  AI_IMAGE_GENERATION_ENABLED as SERVER_IMAGE_GEN_ENABLED,
  generateAndSaveMemoryImage,
  resolveGrammaticalGender,
  buildMemoryImagePrompt,
} from "../../server/memoryImageGenerator";
import {
  AI_IMAGE_GENERATION_ENABLED as CLIENT_IMAGE_GEN_ENABLED,
  MemoryImageService,
} from "./MemoryImageService";
import type { ImagePlacement } from "../types";

describe("resolveGrammaticalGender", () => {
  it("resolves masculine nouns (der / m)", () => {
    const res1 = resolveGrammaticalGender({
      term: "Tisch",
      canonicalForm: "der Tisch",
      partOfSpeech: "Nomen",
      article: "der",
      gender: "m",
    });
    expect(res1.isNoun).toBe(true);
    expect(res1.gender).toBe("der");

    const res2 = resolveGrammaticalGender({
      term: "der Stuhl",
      primaryMeaning: "صندلی",
    } as any);
    expect(res2.isNoun).toBe(true);
    expect(res2.gender).toBe("der");
  });

  it("resolves feminine nouns (die / f)", () => {
    const res = resolveGrammaticalGender({
      term: "Blume",
      canonicalForm: "die Blume",
      partOfSpeech: "Nomen",
      article: "die",
      gender: "f",
    });
    expect(res.isNoun).toBe(true);
    expect(res.gender).toBe("die");
  });

  it("resolves neuter nouns (das / n)", () => {
    const res = resolveGrammaticalGender({
      term: "Auto",
      canonicalForm: "das Auto",
      partOfSpeech: "Nomen",
      article: "das",
      gender: "n",
    });
    expect(res.isNoun).toBe(true);
    expect(res.gender).toBe("das");
  });

  it("detects non-nouns like verbs and adjectives", () => {
    const resVerb = resolveGrammaticalGender({
      term: "laufen",
      canonicalForm: "laufen",
      partOfSpeech: "Verb",
    });
    expect(resVerb.isNoun).toBe(false);
    expect(resVerb.gender).toBeNull();

    const resAdj = resolveGrammaticalGender({
      term: "schnell",
      canonicalForm: "schnell",
      partOfSpeech: "Adjektiv",
    });
    expect(resAdj.isNoun).toBe(false);
    expect(resAdj.gender).toBeNull();
  });
});

describe("buildMemoryImagePrompt", () => {
  it("generates masculine bald human cue prompt prioritizing example sentence and photorealistic light-blue palette for der nouns", () => {
    const { prompt, isNoun, gender } = buildMemoryImagePrompt({
      term: "Tisch",
      canonicalForm: "der Tisch",
      partOfSpeech: "Nomen",
      article: "der",
      primaryMeaning: "میز",
      exampleFull: "Der Tisch ist aus Holz.",
    });

    expect(isNoun).toBe(true);
    expect(gender).toBe("der");
    expect(prompt).toContain("bald");
    expect(prompt).toContain("muscular");
    expect(prompt).toContain("LIGHT BLUE");
    expect(prompt).toContain("PHOTOREALISTIC");
    expect(prompt).toContain("example sentence");
    expect(prompt).toContain("PRIMARY SUBJECT");
    expect(prompt).toContain("NO text");
  });

  it("generates feminine blonde woman character prompt with pink palette for die nouns", () => {
    const { prompt, isNoun, gender } = buildMemoryImagePrompt({
      term: "Blume",
      canonicalForm: "die Blume",
      partOfSpeech: "Nomen",
      article: "die",
      primaryMeaning: "گل",
    });

    expect(isNoun).toBe(true);
    expect(gender).toBe("die");
    expect(prompt).toContain("blonde woman");
    expect(prompt).toContain("pink");
    expect(prompt).toContain("photorealistic");
    expect(prompt).toContain("NO text");
  });

  it("generates neuter bat-inspired voxel superhero prompt with neutral palette for das nouns", () => {
    const { prompt, isNoun, gender } = buildMemoryImagePrompt({
      term: "Auto",
      canonicalForm: "das Auto",
      partOfSpeech: "Nomen",
      article: "das",
      primaryMeaning: "خودرو",
    });

    expect(isNoun).toBe(true);
    expect(gender).toBe("das");
    expect(prompt).toContain("bat-inspired");
    expect(prompt).toContain("voxel");
    expect(prompt).toContain("black");
    expect(prompt).toContain("neutral");
    expect(prompt).toContain("NO text");
  });

  it("generates meaning-first scene for verbs without inventing grammatical gender", () => {
    const { prompt, isNoun, gender } = buildMemoryImagePrompt({
      term: "schwimmen",
      canonicalForm: "schwimmen",
      partOfSpeech: "Verb",
      primaryMeaning: "شنا کردن",
    });

    expect(isNoun).toBe(false);
    expect(gender).toBeNull();
    expect(prompt).not.toContain("MASCULINE (der)");
    expect(prompt).not.toContain("FEMININE (die)");
    expect(prompt).not.toContain("NEUTER (das)");
    expect(prompt).toContain("شنا کردن");
    expect(prompt).toContain("NO text");
  });
});

describe("ImagePlacement options type validity", () => {
  it("validates all 4 user requested placement options", () => {
    const options: ImagePlacement[] = [
      "afterPrimaryMeaning",
      "beforeExample",
      "afterExample",
      "endOfCard",
    ];
    expect(options).toHaveLength(4);
    expect(options).toContain("afterPrimaryMeaning");
    expect(options).toContain("beforeExample");
    expect(options).toContain("afterExample");
    expect(options).toContain("endOfCard");
  });
});

describe("AI image generation temporary disablement", () => {
  it("disables AI image generation feature flags on both server and client", () => {
    expect(SERVER_IMAGE_GEN_ENABLED).toBe(false);
    expect(CLIENT_IMAGE_GEN_ENABLED).toBe(false);
  });

  it("blocks server generateAndSaveMemoryImage without calling the AI client", async () => {
    const generateContentSpy = vi.fn();
    const mockAi = {
      models: {
        generateContent: generateContentSpy,
      },
    } as any;

    const result = await generateAndSaveMemoryImage(mockAi, {
      term: "Tisch",
      canonicalForm: "der Tisch",
      partOfSpeech: "Nomen",
      article: "der",
      primaryMeaning: "میز",
    });

    expect(result.success).toBe(false);
    expect(result.imageUrl).toBe("");
    expect(result.error).toContain("disabled");
    expect(generateContentSpy).not.toHaveBeenCalled();
  });

  it("blocks client MemoryImageService.generateImageForCard without issuing fetch requests", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    const result = await MemoryImageService.generateImageForCard({
      term: "Tisch",
      canonicalForm: "der Tisch",
      partOfSpeech: "Nomen",
      primaryMeaning: "میز",
      otherMeanings: [],
      exampleFull: "Der Tisch ist aus Holz.",
      exampleCloze: "Der ___ ist aus Holz.",
      exampleTranslation: "میز از چوب است.",
      grammar: { kind: "noun", article: "der", gender: "m", plural: "die Tische" },
      memoryImageUrl: "/api/memory-images/existing.png",
    } as any);

    expect(result.success).toBe(false);
    expect(result.error).toContain("disabled");
    expect(fetchSpy).not.toHaveBeenCalled();

    fetchSpy.mockRestore();
  });
});
