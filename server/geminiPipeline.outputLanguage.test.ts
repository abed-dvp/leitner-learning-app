import { describe, it, expect, vi } from "vitest";
import {
  executeResilientGeneration,
  executeResilientRevision,
  executeSectionGeneration,
  sanitizeCandidate,
  validateCandidate,
} from "./geminiPipeline";
import type { FlashcardOutput } from "../src/types";

function makeMockAI(responsePayload: unknown) {
  const generateContent = vi.fn().mockResolvedValue({
    text: JSON.stringify(responsePayload),
  });
  return {
    ai: {
      models: {
        generateContent,
      },
    } as any,
    generateContent,
  };
}

describe("Gemini Pipeline — Independent Persian & English Flashcard Output Language", () => {
  const validEnglishVerbPayload = {
    term: "ausfallen",
    canonicalForm: "ausfallen",
    partOfSpeech: "Verb",
    primaryMeaning: "to be canceled, to fail",
    secondaryMeaning: "to be canceled, to fail", // Even if AI duplicates it, sanitizer must strip it to null
    synonym: "entfallen",
    noSynonym: false,
    exampleFull: "Wegen des Sturms fällt unser Flug aus.",
    exampleCloze: "Wegen des Sturms … unser Flug aus.",
    exampleTranslation: "Because of the storm, our flight is canceled.",
    transformedExample: "Wegen des Sturms ist unser Flug ausgefallen.",
    transformedExampleTranslation: "Because of the storm, our flight was canceled.",
    grammar: {
      kind: "verb" as const,
      infinitive: "ausfallen",
      auxiliary: "sein" as const,
      participleII: "ausgefallen",
      usesSeinInPerfect: true,
      separable: true,
      details: null,
    },
    similarWords: [
      {
        word: "absagen",
        difference: "Used when someone actively cancels an event.",
      },
      {
        word: "verschieben",
        difference: "Means postponing to a later time rather than canceling.",
      },
    ],
    explanation:
      "Commonly used for flights, classes, or equipment that fail or do not take place. Typical pattern: ein Termin fällt aus.",
    nuance: "Neutral everyday German.",
    memoryImageUrl: null,
  };

  it("generates an English flashcard with English prompts, outputLanguage='en', and null secondaryMeaning (no duplication)", async () => {
    const { ai, generateContent } = makeMockAI(validEnglishVerbPayload);

    const result = await executeResilientGeneration(ai, {
      term: "ausfallen",
      outputLanguage: "en",
    });

    expect(result.success).toBe(true);
    expect(result.data.outputLanguage).toBe("en");
    expect(result.data.primaryMeaning).toBe("to be canceled, to fail");
    expect(result.data.secondaryMeaning).toBeNull();
    expect(result.data.exampleFull).toBe("Wegen des Sturms fällt unser Flug aus.");
    expect(result.data.exampleTranslation).toBe(
      "Because of the storm, our flight is canceled."
    );
    expect(result.data.transformedExampleTranslation).toBe(
      "Because of the storm, our flight was canceled."
    );
    expect(result.data.etymology).toBeNull();

    // Only 1 Gemini API call (no repair needed because secondaryMeaning is NOT required for English cards)
    expect(generateContent).toHaveBeenCalledTimes(1);
    const promptSent = generateContent.mock.calls[0][0].contents as string;
    expect(promptSent).toContain("Flashcard Output Language: English (en)");
    expect(promptSent).toContain("ENGLISH EXPLANATION & USAGE QUALITY RULES");
    expect(promptSent).toContain('set "secondaryMeaning": null');
  });

  it("validates English cards without requiring secondaryMeaning, while still requiring secondaryMeaning on Persian cards", () => {
    const englishSanitized = sanitizeCandidate(
      { ...validEnglishVerbPayload, secondaryMeaning: null },
      "ausfallen",
      "en"
    );
    expect(englishSanitized.outputLanguage).toBe("en");
    expect(englishSanitized.secondaryMeaning).toBeNull();
    const enValidation = validateCandidate(englishSanitized, "en");
    expect(enValidation.isValid).toBe(true);

    const persianMissingSecondary = sanitizeCandidate(
      {
        ...validEnglishVerbPayload,
        primaryMeaning: "لغو شدن",
        secondaryMeaning: null,
        exampleTranslation: "به دلیل طوفان پرواز ما لغو می‌شود.",
        transformedExampleTranslation: "به دلیل طوفان پرواز ما لغو شد.",
      },
      "ausfallen",
      "fa"
    );
    const faValidation = validateCandidate(persianMissingSecondary, "fa");
    expect(faValidation.isValid).toBe(false);
    expect(
      faValidation.semanticErrors.some((e) => e.includes("secondaryMeaning"))
    ).toBe(true);
  });

  it("revises an existing Persian card in Persian even when global language would be English, and preserves outputLanguage", async () => {
    const existingPersianCard: FlashcardOutput = {
      term: "liefern",
      canonicalForm: "liefern",
      partOfSpeech: "Verb",
      outputLanguage: "fa",
      primaryMeaning: "تحویل دادن",
      secondaryMeaning: "to deliver",
      synonym: "zustellen",
      noSynonym: false,
      exampleFull: "Der Fahrer liefert heute unser Paket.",
      exampleCloze: "Der Fahrer … heute unser Paket.",
      exampleTranslation: "راننده امروز بسته ما را تحویل می‌دهد.",
      transformedExample: "Der Fahrer hat heute unser Paket geliefert.",
      transformedExampleTranslation: "راننده امروز بسته ما را تحویل داد.",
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
        { word: "schicken", difference: "بیشتر به فرستادن اشاره دارد." },
        { word: "bringen", difference: "آوردن توسط خود شخص است." },
      ],
      explanation: "معمولاً برای تحویل کالا توسط فروشگاه یا پیک به کار می‌رود.",
      etymology: null,
      nuance: null,
      memoryImageUrl: null,
    };

    const { ai, generateContent } = makeMockAI({
      ...existingPersianCard,
      exampleFull: "Die Firma liefert frisches Brot morgens.",
      exampleCloze: "Die Firma … frisches Brot morgens.",
      exampleTranslation: "شرکت صبح‌ها نان تازه تحویل می‌دهد.",
      transformedExample: "Die Firma hat frisches Brot morgens geliefert.",
      transformedExampleTranslation: "شرکت صبح‌ها نان تازه تحویل داد.",
    });

    const result = await executeResilientRevision(ai, {
      currentCard: existingPersianCard,
      instruction: "مثال ساده",
      // Simulate no explicit override passed -> must default to card's own "fa"
    });

    expect(result.success).toBe(true);
    expect(result.data.outputLanguage).toBe("fa");
    expect(result.data.secondaryMeaning).toBe("to deliver");

    const promptSent = generateContent.mock.calls[0][0].contents as string;
    expect(promptSent).toContain("Flashcard Output Language: Persian (fa)");
  });

  it("generates on-demand Wortherkunft (etymology) in English for English cards and Persian for Persian cards", async () => {
    const englishCard: FlashcardOutput = {
      ...validEnglishVerbPayload,
      outputLanguage: "en",
      secondaryMeaning: null,
      etymology: null,
    };

    const { ai: enAi, generateContent: enGen } = makeMockAI({
      etymology:
        "1. Word Structure:\nComposed of aus- (out) + fallen (to fall).\n\n2. Historical Evolution:\nOriginally described something physically dropping out of place before expanding to events falling out of a schedule.",
    });

    const enSec = await executeSectionGeneration(enAi, {
      sectionKey: "etymology",
      card: englishCard,
    });

    expect(enSec.success).toBe(true);
    expect(enSec.patch.etymology).toContain("1. Word Structure:");
    const enPrompt = enGen.mock.calls[0][0].contents as string;
    expect(enPrompt).toContain("English-speaking German learners");
    expect(enPrompt).toContain("1. Word Structure:");

    const persianCard: FlashcardOutput = {
      ...englishCard,
      outputLanguage: "fa",
      primaryMeaning: "لغو شدن",
      secondaryMeaning: "to be canceled",
    };

    const { ai: faAi, generateContent: faGen } = makeMockAI({
      etymology:
        "۱. ساختار واژه:\nاز پیشوند aus و فعل fallen ساخته شده است.\n\n۲. سیر تحول تاریخی:\nدر اصل به معنای افتادن از جای خود بود و سپس به لغو شدن برنامه تعمیم یافت.",
    });

    const faSec = await executeSectionGeneration(faAi, {
      sectionKey: "etymology",
      card: persianCard,
    });

    expect(faSec.success).toBe(true);
    expect(faSec.patch.etymology).toContain("ساختار واژه");
    const faPrompt = faGen.mock.calls[0][0].contents as string;
    expect(faPrompt).toContain("Persian-speaking German learners");
    expect(faPrompt).toContain("ساختار واژه:");
  });

  it("rejects secondaryMeaning section generation on English cards without calling Gemini", async () => {
    const { ai, generateContent } = makeMockAI({ secondaryMeaning: "duplicate" });
    const englishCard: FlashcardOutput = {
      ...validEnglishVerbPayload,
      outputLanguage: "en",
      secondaryMeaning: null,
      etymology: null,
    };

    await expect(
      executeSectionGeneration(ai, {
        sectionKey: "secondaryMeaning",
        card: englishCard,
      })
    ).rejects.toMatchObject({ code: "SECTION_NOT_APPLICABLE" });

    expect(generateContent).not.toHaveBeenCalled();
  });
});
