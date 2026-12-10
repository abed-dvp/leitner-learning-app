import { describe, it, expect } from "vitest";
import {
  extractClozeTarget,
  normalizeClozeString,
  validateSimplerExampleSentence,
  validateFlashcardSemantics,
} from "./flashcardValidator";

describe("extractClozeTarget", () => {
  it("extracts inflected verb target correctly from exampleFull", () => {
    const target = extractClozeTarget({
      term: "entgegenkommen",
      canonicalForm: "entgegenkommen",
      exampleFull: "Die Firma kommt den Kunden bei den Preisen entgegen.",
      exampleCloze: "Die Firma kommt den Kunden bei den Preisen [...] .",
    });
    expect(target).toBe("entgegen");
  });

  it("extracts single noun correctly", () => {
    const target = extractClozeTarget({
      term: "Herausforderung",
      canonicalForm: "die Herausforderung",
      exampleFull: "Die neue Stelle im Krankenhaus ist eine große Herausforderung für sie.",
      exampleCloze: "Die neue Stelle im Krankenhaus ist eine große … für sie.",
    });
    expect(target).toBe("Herausforderung");
  });

  it("extracts German words with umlauts (ä, ö, ü, ß)", () => {
    const target = extractClozeTarget({
      term: "lösen",
      canonicalForm: "lösen",
      exampleFull: "Er hat das schwierige Problem gelöst.",
      exampleCloze: "Er hat das schwierige Problem ….",
    });
    expect(target).toBe("gelöst");
  });

  it("extracts separable prefix target from sentence", () => {
    const target = extractClozeTarget({
      term: "aufgeben",
      canonicalForm: "aufgeben",
      exampleFull: "Gib niemals deine Träume auf, auch wenn es schwer ist.",
      exampleCloze: "Gib niemals deine Träume [...] , auch wenn es schwer ist.",
    });
    expect(target).toBe("auf");
  });

  it("extracts multi-word target preserving internal spaces", () => {
    const target = extractClozeTarget({
      term: "auf der Hand liegen",
      canonicalForm: "auf der Hand liegen",
      exampleFull: "Das liegt doch auf der Hand.",
      exampleCloze: "Das liegt doch … .",
    });
    expect(target).toBe("auf der Hand");
  });

  it("extracts cloze when located at the beginning of sentence", () => {
    const target = extractClozeTarget({
      term: "Guten Morgen",
      canonicalForm: "Guten Morgen",
      exampleFull: "Guten Morgen allerseits!",
      exampleCloze: "… allerseits!",
    });
    expect(target).toBe("Guten Morgen");
  });

  it("falls back to term if exampleFull is missing", () => {
    const target = extractClozeTarget({
      term: "Verbindung",
      canonicalForm: "die Verbindung",
      exampleCloze: "Wir brauchen eine schnelle … .",
    });
    expect(target).toBe("Verbindung");
  });

  it("falls back to stripped canonicalForm if term is missing", () => {
    const target = extractClozeTarget({
      canonicalForm: "die Verbindung",
    });
    expect(target).toBe("Verbindung");
  });
});

describe("Progressive Cloze Hint Progression", () => {
  function getHintDisplay(target: string, revealedCount: number): string {
    const chars = Array.from(target);
    if (chars.length === 0) return "…";
    if (revealedCount >= chars.length) return target;
    if (revealedCount === 0) return "…";
    return chars.slice(0, revealedCount).join("") + "…";
  }

  it("follows the exact sequence for 'Verbindung'", () => {
    const target = "Verbindung";
    expect(getHintDisplay(target, 0)).toBe("…");
    expect(getHintDisplay(target, 1)).toBe("V…");
    expect(getHintDisplay(target, 2)).toBe("Ve…");
    expect(getHintDisplay(target, 3)).toBe("Ver…");
    expect(getHintDisplay(target, 9)).toBe("Verbindun…");
    expect(getHintDisplay(target, 10)).toBe("Verbindung");
    // After complete reveal, it stays as the full target without ellipsis
    expect(getHintDisplay(target, 11)).toBe("Verbindung");
  });

  it("preserves German special characters (ä, ö, ü, ß)", () => {
    const target = "lösen";
    expect(getHintDisplay(target, 0)).toBe("…");
    expect(getHintDisplay(target, 1)).toBe("l…");
    expect(getHintDisplay(target, 2)).toBe("lö…");
    expect(getHintDisplay(target, 3)).toBe("lös…");
    expect(getHintDisplay(target, 4)).toBe("löse…");
    expect(getHintDisplay(target, 5)).toBe("lösen");
  });

  it("preserves spaces in multi-word expressions (e.g. 'ins Kino')", () => {
    const target = "ins Kino";
    expect(getHintDisplay(target, 0)).toBe("…");
    expect(getHintDisplay(target, 1)).toBe("i…");
    expect(getHintDisplay(target, 2)).toBe("in…");
    expect(getHintDisplay(target, 3)).toBe("ins…");
    expect(getHintDisplay(target, 4)).toBe("ins …");
    expect(getHintDisplay(target, 5)).toBe("ins K…");
    expect(getHintDisplay(target, 8)).toBe("ins Kino");
  });
});

describe("simplerExampleValidator via flashcardValidator", () => {
  it("validates that simpler example must strictly contain 5 to 8 words", () => {
    const card = {
      term: "hüten",
      canonicalForm: "hüten",
      partOfSpeech: "Verb",
      grammar: { kind: "verb", infinitive: "hüten" },
    };

    // 4 words is rejected (under 5 words minimum)
    expect(validateSimplerExampleSentence("Er hütet das Haus.", card).isValid).toBe(false);
    // 5 words is accepted
    expect(validateSimplerExampleSentence("Ich hüte heute den Hund.", card).isValid).toBe(true);
    // 7 words is accepted
    expect(validateSimplerExampleSentence("Ich hüte heute den Hund sehr gerne.", card).isValid).toBe(true);
    // 8 words is accepted
    expect(validateSimplerExampleSentence("Ich hüte heute den lieben Hund sehr gerne.", card).isValid).toBe(true);
    // 9 words exceeds limit
    expect(validateSimplerExampleSentence("Ich hüte heute den lieben kleinen Hund sehr gerne.", card).isValid).toBe(false);
  });
});

describe("Default German Example Sentence Rules in validateFlashcardSemantics", () => {
  const baseCard = {
    term: "der Tisch",
    canonicalForm: "der Tisch",
    partOfSpeech: "Nomen",
    primaryMeaning: "میز",
    exampleFull: "Der Tisch steht im Zimmer.",
    exampleCloze: "Der … steht im Zimmer.",
    exampleTranslation: "میز در اتاق قرار دارد.",
    grammar: {
      kind: "noun" as const,
      article: "der" as const,
      gender: "m",
      plural: "die Tische",
      pluralArticle: "die" as const,
      pluralUsesUmlaut: false,
      details: null,
    },
    similarWords: [
      { word: "der Schreibtisch", difference: "میز تحریر در برابر میز معمولی" },
      { word: "die Tafel", difference: "میز غذاخوری بزرگ یا تخته" },
    ],
    explanation: "این واژه برای میز به کار می‌رود و در خانه و محل کار بسیار پرکاربرد است.",
  };

  it("accepts a natural 5-word sentence containing the target word", () => {
    const result = validateFlashcardSemantics({
      ...baseCard,
      exampleFull: "Der Tisch steht im Zimmer.", // 5 words
      exampleCloze: "Der … steht im Zimmer.",
    });
    expect(result.isValid).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it("accepts a 7-word sentence containing the target word", () => {
    const result = validateFlashcardSemantics({
      ...baseCard,
      exampleFull: "Der neue Tisch steht in der Küche.", // 7 words
      exampleCloze: "Der neue … steht in der Küche.",
    });
    expect(result.isValid).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it("accepts an 8-word sentence containing the target word", () => {
    const result = validateFlashcardSemantics({
      ...baseCard,
      exampleFull: "Der neue weiße Tisch steht in der Küche.", // 8 words
      exampleCloze: "Der neue weiße … steht in der Küche.",
    });
    expect(result.isValid).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it("rejects a sentence with fewer than 5 words", () => {
    const result = validateFlashcardSemantics({
      ...baseCard,
      exampleFull: "Der Tisch steht hier.", // 4 words
      exampleCloze: "Der … steht hier.",
    });
    expect(result.isValid).toBe(false);
    expect(result.errors.some((e) => e.field === "exampleFull" && e.message.includes("violates the 5–8-word rule"))).toBe(true);
  });

  it("rejects a sentence with more than 8 words", () => {
    const result = validateFlashcardSemantics({
      ...baseCard,
      exampleFull: "Der neue weiße Tisch steht heute in der Küche.", // 9 words
      exampleCloze: "Der neue weiße … steht heute in der Küche.",
    });
    expect(result.isValid).toBe(false);
    expect(result.errors.some((e) => e.field === "exampleFull" && e.message.includes("violates the 5–8-word rule"))).toBe(true);
  });

  it("rejects an example sentence that omits the target vocabulary", () => {
    const result = validateFlashcardSemantics({
      ...baseCard,
      exampleFull: "Der Stuhl steht heute im Zimmer.", // 6 words, omits Tisch
      exampleCloze: "Der … steht heute im Zimmer.",
    });
    expect(result.isValid).toBe(false);
    expect(result.errors.some((e) => e.field === "exampleFull" && e.message.includes("does not contain the target word"))).toBe(true);
  });

  it("accepts conjugated verb forms in the example sentence", () => {
    const verbCard = {
      term: "hüten",
      canonicalForm: "hüten",
      partOfSpeech: "Verb",
      primaryMeaning: "مراقبت کردن، نگهبانی دادن",
      exampleFull: "Er hütet heute das Haus.", // 5 words, conjugated "hütet"
      exampleCloze: "Er … heute das Haus.",
      exampleTranslation: "او امروز از خانه مراقبت می‌کند.",
      grammar: {
        kind: "verb" as const,
        infinitive: "hüten",
        auxiliary: "haben" as const,
        participleII: "gehütet",
        usesSeinInPerfect: false,
      },
      similarWords: [
        { word: "bewachen", difference: "نگهبانی فیزیکی و امنیتی" },
        { word: "pflegen", difference: "پرستاری و مراقبت جسمی" },
      ],
      explanation: "این فعل به معنای پاسداری و مراقبت است و با هوس یا گوسفندان به کار می‌رود.",
    };

    const result = validateFlashcardSemantics(verbCard as any);
    expect(result.isValid).toBe(true);
    expect(result.errors).toEqual([]);
  });
});


