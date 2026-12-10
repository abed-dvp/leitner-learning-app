import { describe, it, expect, vi } from "vitest";
import {
  DEFAULT_GERMAN_EXAMPLE_RULES,
  DEFAULT_PERSIAN_EXPLANATION_RULES,
  FLASHCARD_JSON_INSTRUCTIONS,
  FLASHCARD_MODEL,
  executeResilientGeneration,
  executeResilientRevision,
  executeSectionGeneration,
} from "./geminiPipeline";
import type { FlashcardOutput } from "../src/types";

const MOCK_VALID_CARD: FlashcardOutput = {
  term: "liefern",
  canonicalForm: "liefern",
  partOfSpeech: "Verb",
  primaryMeaning: "تحویل دادن، رساندن کالا",
  secondaryMeaning: "to deliver",
  synonym: "zustellen",
  memoryImageUrl: null,
  exampleFull: "Der Kurier liefert heute mein Paket.",
  exampleCloze: "Der Kurier … heute mein Paket.",
  exampleTranslation: "پیک امروز بسته من را تحویل می‌دهد.",
  transformedExample: "Der Kurier hat heute mein Paket geliefert.",
  transformedExampleTranslation: "پیک امروز بسته من را تحویل داده است.",
  grammar: {
    kind: "verb",
    infinitive: "liefern",
    auxiliary: "haben",
    participleII: "geliefert",
    usesSeinInPerfect: false,
    separable: false,
    details: null,
  },
  similarWords: [
    { word: "schicken", difference: "بیشتر بر فرستادن تأکید دارد نه تحویل به مقصد" },
    { word: "bringen", difference: "آوردن شخصی توسط خود فرد، نه ارسال تجاری" },
  ],
  explanation:
    "معمولاً وقتی فروشنده یا شرکت حمل‌ونقل کالا را به مقصد می‌رساند از liefern استفاده می‌کنیم. schicken بیشتر بر فرستادن تأکید دارد، نه تحویل. ترکیب رایج: an Kunden liefern.",
  nuance: null,
};

describe("Persian explanation & usage quality prompt rules", () => {
  it("defines concise 1–3 sentence rules prioritizing real usage, distinctions, patterns, and common mistakes without generic filler", () => {
    expect(DEFAULT_PERSIAN_EXPLANATION_RULES).toContain("1–3 short, information-rich sentences");
    expect(DEFAULT_PERSIAN_EXPLANATION_RULES).toContain("Real usage");
    expect(DEFAULT_PERSIAN_EXPLANATION_RULES).toContain("Important distinctions");
    expect(DEFAULT_PERSIAN_EXPLANATION_RULES).toContain("Useful patterns");
    expect(DEFAULT_PERSIAN_EXPLANATION_RULES).toContain("Common mistakes");
    expect(DEFAULT_PERSIAN_EXPLANATION_RULES).toContain("Do NOT repeat the word's translation");
    expect(DEFAULT_PERSIAN_EXPLANATION_RULES).toContain("STRICTLY AVOID generic filler");
    expect(DEFAULT_PERSIAN_EXPLANATION_RULES).toContain("an Kunden liefern");

    expect(FLASHCARD_JSON_INSTRUCTIONS).toContain("1 to 3 short, concrete, information-rich sentences");
    expect(FLASHCARD_JSON_INSTRUCTIONS).not.toContain("4 to 6 short clear educational sentences");
  });

  it("injects explanation quality rules into default generation prompt using a single Gemini call and unchanged model", async () => {
    const generateContentSpy = vi.fn().mockResolvedValue({
      text: JSON.stringify(MOCK_VALID_CARD),
    });
    const mockAi = {
      models: { generateContent: generateContentSpy },
    } as any;

    const result = await executeResilientGeneration(mockAi, { term: "liefern" });

    expect(result.success).toBe(true);
    expect(generateContentSpy).toHaveBeenCalledTimes(1);
    const callArgs = generateContentSpy.mock.calls[0][0];
    expect(callArgs.model).toBe(FLASHCARD_MODEL);
    expect(callArgs.contents).toContain("PERSIAN EXPLANATION & USAGE QUALITY RULES");
    expect(callArgs.contents).toContain("an Kunden liefern");
    expect(callArgs.contents).not.toContain("4 to 6 short clear sentences");
  });

  it("injects explanation quality rules into AI revision prompt while keeping single call and unchanged model", async () => {
    const generateContentSpy = vi.fn().mockResolvedValue({
      text: JSON.stringify(MOCK_VALID_CARD),
    });
    const mockAi = {
      models: { generateContent: generateContentSpy },
    } as any;

    const result = await executeResilientRevision(mockAi, {
      currentCard: MOCK_VALID_CARD,
      instruction: "توضیحات را کوتاه‌تر و کاربردی‌تر کن",
    });

    expect(result.success).toBe(true);
    expect(generateContentSpy).toHaveBeenCalledTimes(1);
    const callArgs = generateContentSpy.mock.calls[0][0];
    expect(callArgs.model).toBe(FLASHCARD_MODEL);
    expect(callArgs.contents).toContain("EXPLANATION & USAGE REVISION RULES");
    expect(callArgs.contents).toContain("PERSIAN EXPLANATION & USAGE QUALITY RULES");
  });
});

describe("Concrete, natural & varied German example generation rules", () => {
  it("defines concrete situation rules, avoids modal verb / vague pronoun overuse, and includes the quality benchmark", () => {
    expect(DEFAULT_GERMAN_EXAMPLE_RULES).toContain("5–8 German words");
    expect(DEFAULT_GERMAN_EXAMPLE_RULES).toContain("PRÄSENS");
    expect(DEFAULT_GERMAN_EXAMPLE_RULES).toContain("A1–A2");
    expect(DEFAULT_GERMAN_EXAMPLE_RULES).toContain("Prefer concrete nouns over vague pronouns");
    expect(DEFAULT_GERMAN_EXAMPLE_RULES).toContain("simple, direct verbs in PRÄSENS");
    expect(DEFAULT_GERMAN_EXAMPLE_RULES).toContain("Die Mitarbeiter verschieben Tische an andere Stellen.");
    expect(DEFAULT_GERMAN_EXAMPLE_RULES).toContain("Wir müssen ...");
    expect(DEFAULT_GERMAN_EXAMPLE_RULES).toContain("Ich kann ...");
    expect(DEFAULT_GERMAN_EXAMPLE_RULES).toContain("Das ist ...");

    expect(FLASHCARD_JSON_INSTRUCTIONS).toContain("concrete, easy-to-visualize everyday German sentence");
    expect(FLASHCARD_JSON_INSTRUCTIONS).toContain("vague pronouns");
  });

  it("injects concrete example rules into default/bulk/regenerate generation without forcing modal verbs for separable verbs", async () => {
    const generateContentSpy = vi.fn().mockResolvedValue({
      text: JSON.stringify(MOCK_VALID_CARD),
    });
    const mockAi = {
      models: { generateContent: generateContentSpy },
    } as any;

    const result = await executeResilientGeneration(mockAi, { term: "liefern" });

    expect(result.success).toBe(true);
    expect(generateContentSpy).toHaveBeenCalledTimes(1);
    const promptText = generateContentSpy.mock.calls[0][0].contents;
    expect(promptText).toContain("Die Mitarbeiter verschieben Tische an andere Stellen.");
    expect(promptText).toContain("rather than adding an unnecessary modal verb");
    expect(promptText).not.toContain("structure the sentence with a modal verb or infinitive");
  });

  it("applies concrete example rules to Simple Example and Make the Example Simpler revisions in a single Gemini call", async () => {
    const generateContentSpy = vi.fn().mockResolvedValue({
      text: JSON.stringify({
        ...MOCK_VALID_CARD,
        exampleFull: "Der Fahrer liefert heute frisches Brot.",
        exampleCloze: "Der Fahrer … heute frisches Brot.",
        exampleTranslation: "راننده امروز نان تازه تحویل می‌دهد.",
      }),
    });
    const mockAi = {
      models: { generateContent: generateContentSpy },
    } as any;

    const result = await executeResilientRevision(mockAi, {
      currentCard: MOCK_VALID_CARD,
      instruction: "مثال ساده‌تر بزن",
    });

    expect(result.success).toBe(true);
    expect(generateContentSpy).toHaveBeenCalledTimes(1);
    const callArgs = generateContentSpy.mock.calls[0][0];
    expect(callArgs.model).toBe(FLASHCARD_MODEL);
    expect(callArgs.contents).toContain("CONCRETE NOUNS & DIRECT VERBS");
    expect(callArgs.contents).toContain("Die Mitarbeiter verschieben Tische an andere Stellen.");
    expect(result.data.exampleFull).toBe("Der Fahrer liefert heute frisches Brot.");
    expect(result.data.exampleCloze).toBe("Der Fahrer … heute frisches Brot.");
    expect(result.data.exampleTranslation).toBe("راننده امروز نان تازه تحویل می‌دهد.");
  });

  it("applies concrete example rules to single-section example generation", async () => {
    const generateContentSpy = vi.fn().mockResolvedValue({
      text: JSON.stringify({
        exampleFull: "Die Mitarbeiter verschieben Tische an andere Stellen.",
        exampleCloze: "Die Mitarbeiter … Tische an andere Stellen.",
        exampleTranslation: "کارکنان میزها را به جاهای دیگر جابه‌جا می‌کنند.",
      }),
    });
    const mockAi = {
      models: { generateContent: generateContentSpy },
    } as any;

    const result = await executeSectionGeneration(mockAi, {
      sectionKey: "example",
      card: {
        ...MOCK_VALID_CARD,
        term: "an andere Stellen verschieben",
        canonicalForm: "an andere Stellen verschieben",
        exampleFull: "",
        exampleCloze: "",
        exampleTranslation: "",
      },
    });

    expect(result.success).toBe(true);
    expect(generateContentSpy).toHaveBeenCalledTimes(1);
    expect(generateContentSpy.mock.calls[0][0].contents).toContain(
      "Die Mitarbeiter verschieben Tische an andere Stellen."
    );
  });
});
