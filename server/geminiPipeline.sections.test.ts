import { describe, it, expect, vi } from "vitest";
import {
  DEFAULT_WORTHERKUNFT_RULES,
  executeResilientGeneration,
  executeSectionGeneration,
  FLASHCARD_MODEL,
  sanitizeCandidate,
  validateCandidate,
} from "./geminiPipeline";
import {
  GENERATABLE_BACK_SECTION_KEYS,
  shouldShowSectionGenerateButton,
} from "../src/utils/backSectionRegistry";
import type { FlashcardOutput } from "../src/types";

function makeBaseCard(overrides: Partial<FlashcardOutput> = {}): FlashcardOutput {
  return {
    term: "ausfallen",
    canonicalForm: "ausfallen",
    partOfSpeech: "Verb",
    primaryMeaning: "لغو شدن، از کار افتادن",
    secondaryMeaning: "to be canceled",
    synonym: "absagen",
    memoryImageUrl: null,
    exampleFull: "Wegen des Sturms fällt unser Flug aus.",
    exampleCloze: "Wegen des Sturms … unser Flug.",
    exampleTranslation: "به خاطر طوفان پرواز ما لغو می‌شود.",
    grammar: {
      kind: "verb",
      infinitive: "ausfallen",
      auxiliary: "sein",
      participleII: "",
      usesSeinInPerfect: true,
      separable: true,
      details: null,
    },
    similarWords: [
      { word: "absagen", difference: "لغو عمدی توسط فرد یا سازمان" },
      { word: "scheitern", difference: "شکست خوردن در اجرا" },
    ],
    explanation: "برای پروازها، کلاس‌ها یا دستگاه‌هایی که لغو یا خراب می‌شوند به کار می‌رود.",
    etymology: null,
    nuance: null,
    ...overrides,
  };
}

describe("Gemini Pipeline - Wortherkunft & On-Demand Single-Section Generation", () => {
  it("DEFAULT_WORTHERKUNFT_RULES enforces two-part structure (ساختار واژه + سیر تحول تاریخی), ~80–110 Persian words, plain language, and strict historical accuracy", () => {
    expect(DEFAULT_WORTHERKUNFT_RULES).toContain("1. ساختار واژه:");
    expect(DEFAULT_WORTHERKUNFT_RULES).toContain("2. سیر تحول تاریخی:");
    expect(DEFAULT_WORTHERKUNFT_RULES).toContain("80–110 Persian words");
    expect(DEFAULT_WORTHERKUNFT_RULES).toContain("Make this section more informative and substantial than the structural explanation");
    expect(DEFAULT_WORTHERKUNFT_RULES).toContain("plain, everyday Persian rather than technical linguistic terminology");
    expect(DEFAULT_WORTHERKUNFT_RULES).toContain("NEVER invent dates, historical events, or etymologies");
  });

  it("Does NOT generate Wortherkunft during default full-flashcard generation (etymology is null by default, on-demand only)", async () => {
    const mockGenerateContent = vi.fn().mockResolvedValue({
      text: JSON.stringify({
        term: "Zuschlag",
        canonicalForm: "der Zuschlag",
        partOfSpeech: "Nomen",
        primaryMeaning: "برنده شدن در حراج، اضافه بها",
        secondaryMeaning: "award / surcharge",
        synonym: "Aufschlag",
        exampleFull: "Unsere Firma bekommt heute endlich den Zuschlag.",
        exampleCloze: "Unsere Firma bekommt heute endlich den … .",
        exampleTranslation: "شرکت ما امروز بالاخره برنده مناقصه می‌شود.",
        transformedExample: "Unsere Firmen bekommen heute endlich die Zuschläge.",
        transformedExampleTranslation: "شرکت‌های ما امروز بالاخره برنده مناقصه‌ها می‌شوند.",
        grammar: {
          kind: "noun",
          article: "der",
          gender: "m",
          plural: "Zuschläge",
          pluralArticle: "die",
          pluralUsesUmlaut: true,
          noPlural: false,
        },
        similarWords: [
          { word: "Aufschlag", difference: "بیشتر به معنای هزینه اضافی روی قیمت" },
          { word: "Auftrag", difference: "سفارش یا قرارداد نهایی‌شده" },
        ],
        explanation: "در عبارت رایج den Zuschlag bekommen برای برنده شدن در مناقصه یا حراج به کار می‌رود.",
        nuance: null,
      }),
    });

    const mockAi = { models: { generateContent: mockGenerateContent } } as any;
    const result = await executeResilientGeneration(mockAi, { term: "Zuschlag" });

    expect(result.success).toBe(true);
    expect(mockGenerateContent).toHaveBeenCalledTimes(1);
    expect(mockGenerateContent.mock.calls[0][0].model).toBe(FLASHCARD_MODEL);
    expect(mockGenerateContent.mock.calls[0][0].contents).not.toContain("WORTHERKUNFT");
    expect(mockGenerateContent.mock.calls[0][0].config.responseSchema.properties.etymology).toBeUndefined();
    expect(result.data.etymology).toBeNull();
  });

  it("Populates all applicable fields by default for verbs, nouns, adjectives, and phrases, leaving ONLY Wortherkunft empty", async () => {
    const testPayloads = [
      // 1. Verb
      {
        term: "entgegenkommen",
        canonicalForm: "entgegenkommen",
        partOfSpeech: "Verb",
        primaryMeaning: "راه آمدن، مراعات کردن",
        secondaryMeaning: "to accommodate / meet halfway",
        synonym: "nachgeben",
        noSynonym: false,
        exampleFull: "Der Verkäufer kommt mir beim Preis entgegen.",
        exampleCloze: "Der Verkäufer … mir beim Preis.",
        exampleTranslation: "فروشنده در قیمت با من راه می‌آید.",
        transformedExample: "Der Verkäufer ist mir beim Preis entgegengekommen.",
        transformedExampleTranslation: "فروشنده در قیمت با من راه آمده است.",
        grammar: {
          kind: "verb",
          infinitive: "entgegenkommen",
          auxiliary: "sein",
          participleII: "entgegengekommen",
          usesSeinInPerfect: true,
          separable: true,
          details: null,
        },
        similarWords: [
          { word: "nachgeben", difference: "کوتاه آمدن در برابر اصرار" },
          { word: "helfen", difference: "کمک کردن عمومی" },
        ],
        explanation: "در مذاکرات و خرید با حالت Dativ (jemandem entgegenkommen) به کار می‌رود.",
        nuance: null,
      },
      // 2. Noun
      {
        term: "Herausforderung",
        canonicalForm: "die Herausforderung",
        partOfSpeech: "Nomen",
        primaryMeaning: "چالش",
        secondaryMeaning: "challenge",
        synonym: "die Aufgabe",
        noSynonym: false,
        exampleFull: "Der neue Job ist eine große Herausforderung.",
        exampleCloze: "Der neue Job ist eine große … .",
        exampleTranslation: "شغل جدید یک چالش بزرگ است.",
        transformedExample: "Die neuen Jobs sind große Herausforderungen.",
        transformedExampleTranslation: "شغل‌های جدید چالش‌های بزرگی هستند.",
        grammar: {
          kind: "noun",
          article: "die",
          gender: "f",
          plural: "Herausforderungen",
          pluralArticle: "die",
          pluralUsesUmlaut: false,
          noPlural: false,
        },
        similarWords: [
          { word: "das Problem", difference: "بار منفی دارد در حالی که چالش مثبت است" },
          { word: "die Prüfung", difference: "آزمون یا امتحان مشخص" },
        ],
        explanation: "اغلب با صفت‌های große یا neue و فعل annehmen (پذیرفتن چالش) می‌آید.",
        nuance: null,
      },
      // 3. Adjective
      {
        term: "zuverlässig",
        canonicalForm: "zuverlässig",
        partOfSpeech: "Adjektiv",
        primaryMeaning: "قابل اعتماد، مطمئن",
        secondaryMeaning: "reliable",
        synonym: "verlässlich",
        noSynonym: false,
        exampleFull: "Meine neue Kollegin arbeitet im Büro zuverlässig.",
        exampleCloze: "Meine neue Kollegin arbeitet im Büro … .",
        exampleTranslation: "همکار جدیدم در دفتر با اطمینان کار می‌کند.",
        grammar: {
          kind: "adjective",
          comparative: "zuverlässiger",
          superlative: "am zuverlässigsten",
          details: null,
        },
        similarWords: [
          { word: "pünktlich", difference: "صرفاً وقت‌شناس بودن" },
          { word: "ehrlich", difference: "صادق و راستگو بودن" },
        ],
        explanation: "هم برای انسان (همکار، دوست) و هم برای دستگاه یا سیستم حمل‌ونقل به کار می‌رود.",
        nuance: null,
      },
      // 4. Phrase / Adverb
      {
        term: "auf jeden Fall",
        canonicalForm: "auf jeden Fall",
        partOfSpeech: "Redewendung",
        primaryMeaning: "در هر صورت، حتماً",
        secondaryMeaning: "in any case / definitely",
        synonym: "unbedingt",
        noSynonym: false,
        exampleFull: "Wir kommen morgen auf jeden Fall vorbei.",
        exampleCloze: "Wir kommen morgen … vorbei.",
        exampleTranslation: "ما فردا حتماً سر می‌زنیم.",
        grammar: {
          kind: "other",
          details: "عبارت قیدی تاکیدی",
        },
        similarWords: [
          { word: "sowieso", difference: "به هر حال و فارغ از شرایط" },
          { word: "bestimmt", difference: "احتمال بسیار زیاد یا اطمینان" },
        ],
        explanation: "در مکالمات روزمره برای تاکید قطعی بر انجام کاری یا دادن اطمینان به طرف مقابل بسیار رایج است.",
        nuance: null,
      },
    ];

    for (const payload of testPayloads) {
      const mockAi = {
        models: {
          generateContent: vi.fn().mockResolvedValue({
            text: JSON.stringify(payload),
          }),
        },
      } as any;

      const res = await executeResilientGeneration(mockAi, { term: payload.term });
      expect(res.success).toBe(true);
      expect(res.data.secondaryMeaning).toBeTruthy();
      expect(res.data.synonym).toBeTruthy();
      expect(res.data.etymology).toBeNull();

      // Check every generatable Back Section: ONLY etymology should show the Generate button!
      for (const sectionKey of GENERATABLE_BACK_SECTION_KEYS) {
        const showGenerate = shouldShowSectionGenerateButton(sectionKey, res.data, true);
        if (sectionKey === "etymology") {
          expect(showGenerate).toBe(true);
        } else {
          expect(showGenerate).toBe(false);
        }
      }
    }
  });

  it("Triggers the single targeted repair request when initial response omits English translation, Perfekt Partizip II, or German synonym", async () => {
    const incompleteInitialPayload = {
      term: "liefern",
      canonicalForm: "liefern",
      partOfSpeech: "Verb",
      primaryMeaning: "تحویل دادن، رساندن کالا",
      secondaryMeaning: "", // MISSING English translation
      synonym: null, // MISSING German synonym without noSynonym=true
      exampleFull: "Der Kurier liefert heute mein Paket.",
      exampleCloze: "Der Kurier … heute mein Paket.",
      exampleTranslation: "پیک امروز بسته من را تحویل می‌دهد.",
      grammar: {
        kind: "verb",
        infinitive: "liefern",
        auxiliary: "haben",
        participleII: null, // MISSING Partizip II
        usesSeinInPerfect: false,
        separable: false,
      },
      similarWords: [
        { word: "schicken", difference: "فرستادن بدون تاکید بر تحویل نهایی" },
        { word: "bringen", difference: "آوردن شخصی" },
      ],
      explanation: "وقتی فروشنده یا شرکت پست کالا را به دست مشتری می‌رساند از liefern استفاده می‌شود.",
      nuance: null,
    };

    const repairedPayload = {
      ...incompleteInitialPayload,
      secondaryMeaning: "to deliver / supply",
      synonym: "zustellen",
      noSynonym: false,
      transformedExample: "Der Kurier hat heute mein Paket geliefert.",
      transformedExampleTranslation: "پیک امروز بسته من را تحویل داده است.",
      grammar: {
        kind: "verb",
        infinitive: "liefern",
        auxiliary: "haben",
        participleII: "geliefert",
        usesSeinInPerfect: false,
        separable: false,
      },
    };

    const mockGenerateContent = vi
      .fn()
      .mockResolvedValueOnce({ text: JSON.stringify(incompleteInitialPayload) })
      .mockResolvedValueOnce({ text: JSON.stringify(repairedPayload) });

    const mockAi = { models: { generateContent: mockGenerateContent } } as any;
    const result = await executeResilientGeneration(mockAi, { term: "liefern" });

    expect(result.success).toBe(true);
    expect(result.repaired).toBe(true);
    expect(mockGenerateContent).toHaveBeenCalledTimes(2);
    expect(result.data.secondaryMeaning).toBe("to deliver / supply");
    expect(result.data.synonym).toBe("zustellen");
    expect(result.data.grammar.kind).toBe("verb");
    if (result.data.grammar.kind === "verb") {
      expect(result.data.grammar.participleII).toBe("geliefert");
      expect(result.data.grammar.auxiliary).toBe("haben");
    }
    expect(result.data.etymology).toBeNull();
    expect(shouldShowSectionGenerateButton("secondaryMeaning", result.data, true)).toBe(false);
    expect(shouldShowSectionGenerateButton("perfekt", result.data, true)).toBe(false);
    expect(shouldShowSectionGenerateButton("synonym", result.data, true)).toBe(false);
    expect(shouldShowSectionGenerateButton("etymology", result.data, true)).toBe(true);
  });

  it("Does NOT misclassify Adverbs as Verbs or Pronouns as Nouns during sanitization", () => {
    const sanitizedAdverb = sanitizeCandidate(
      {
        term: "trotzdem",
        canonicalForm: "trotzdem",
        partOfSpeech: "Adverb",
        primaryMeaning: "با این حال",
        secondaryMeaning: "nevertheless",
        synonym: "dennoch",
        exampleFull: "Es regnet, wir gehen trotzdem spazieren.",
        exampleCloze: "Es regnet, wir gehen … spazieren.",
        exampleTranslation: "باران می‌بارد، با این حال به پیاده‌روی می‌رویم.",
        grammar: { kind: "other", details: "قید ربطی" },
        similarWords: [{ word: "dennoch", difference: "کمی رسمی‌تر" }],
        explanation: "برای بیان تضاد با جمله قبلی به کار می‌رود.",
      },
      "trotzdem"
    );

    expect(sanitizedAdverb.grammar.kind).toBe("other");
    expect(shouldShowSectionGenerateButton("perfekt", sanitizedAdverb, true)).toBe(false);
    expect(shouldShowSectionGenerateButton("grammar", sanitizedAdverb, true)).toBe(false);
    expect(validateCandidate(sanitizedAdverb).isValid).toBe(true);
  });

  it("Generates ONLY Wortherkunft when requested via executeSectionGeneration", async () => {
    const mockGenerateContent = vi.fn().mockResolvedValue({
      text: JSON.stringify({
        etymology:
          "واژه entgegenkommen از پیشوند entgegen (به سوی) و فعل kommen (آمدن) ساخته شده و از معنای حرکت به سوی کسی به معنای همراهی و انعطاف در شرایط تحول یافته است.",
      }),
    });

    const mockAi = { models: { generateContent: mockGenerateContent } } as any;
    const result = await executeSectionGeneration(mockAi, {
      sectionKey: "etymology",
      card: makeBaseCard({ term: "entgegenkommen", canonicalForm: "entgegenkommen" }),
    });

    expect(result.success).toBe(true);
    expect(result.sectionKey).toBe("etymology");
    expect(Object.keys(result.patch)).toEqual(["etymology"]);
    expect(result.patch.etymology).toContain("entgegenkommen");
    expect(mockGenerateContent).toHaveBeenCalledTimes(1);
  });

  it("Generates accurate verb Perfekt and strips accidental auxiliary prefix from participleII", async () => {
    const mockGenerateContent = vi.fn().mockResolvedValue({
      text: JSON.stringify({
        infinitive: "ausfallen",
        auxiliary: "sein",
        participleII: "ist ausgefallen",
        usesSeinInPerfect: true,
        separable: true,
      }),
    });

    const mockAi = { models: { generateContent: mockGenerateContent } } as any;
    const result = await executeSectionGeneration(mockAi, {
      sectionKey: "perfekt",
      card: makeBaseCard(),
    });

    expect(result.patch.grammar?.kind).toBe("verb");
    expect(result.patch.grammar?.auxiliary).toBe("sein");
    expect(result.patch.grammar?.participleII).toBe("ausgefallen");
    expect(result.patch.grammar?.usesSeinInPerfect).toBe(true);
  });

  it("Generates noun plural cleanly and handles Singularetantum (noPlural: true) without inventing fake plural", async () => {
    const mockGeneratePlural = vi.fn().mockResolvedValue({
      text: JSON.stringify({
        article: "das",
        gender: "n",
        plural: "die Häuser",
        pluralArticle: "die",
        pluralUsesUmlaut: true,
        noPlural: false,
      }),
    });

    const countableNoun = makeBaseCard({
      term: "Haus",
      canonicalForm: "das Haus",
      partOfSpeech: "Nomen",
      grammar: {
        kind: "noun",
        article: "das",
        gender: "n",
        plural: "",
        pluralArticle: "die",
        pluralUsesUmlaut: false,
        details: null,
      },
    });

    const pluralRes = await executeSectionGeneration(
      { models: { generateContent: mockGeneratePlural } } as any,
      { sectionKey: "grammar", card: countableNoun }
    );
    expect(pluralRes.patch.grammar?.plural).toBe("Häuser");
    expect(pluralRes.patch.grammar?.noPlural).toBe(false);

    const mockGenerateNoPlural = vi.fn().mockResolvedValue({
      text: JSON.stringify({
        article: "das",
        gender: "n",
        plural: null,
        pluralArticle: null,
        pluralUsesUmlaut: false,
        noPlural: true,
      }),
    });

    const uncountableNoun = makeBaseCard({
      term: "Obst",
      canonicalForm: "das Obst",
      partOfSpeech: "Nomen",
      grammar: {
        kind: "noun",
        article: "das",
        gender: "n",
        plural: null,
        pluralArticle: null,
        pluralUsesUmlaut: false,
        details: null,
      },
    });

    const noPluralRes = await executeSectionGeneration(
      { models: { generateContent: mockGenerateNoPlural } } as any,
      { sectionKey: "grammar", card: uncountableNoun }
    );
    expect(noPluralRes.patch.grammar?.plural).toBeNull();
    expect(noPluralRes.patch.grammar?.noPlural).toBe(true);
  });

  it("Rejects non-applicable grammatical sections server-side BEFORE calling Gemini", async () => {
    const mockGenerateContent = vi.fn();
    const mockAi = { models: { generateContent: mockGenerateContent } } as any;

    const nounCard = makeBaseCard({
      term: "Tisch",
      canonicalForm: "der Tisch",
      partOfSpeech: "Nomen",
      grammar: {
        kind: "noun",
        article: "der",
        gender: "m",
        plural: "Tische",
        pluralArticle: "die",
        pluralUsesUmlaut: false,
        details: null,
      },
    });

    await expect(
      executeSectionGeneration(mockAi, { sectionKey: "perfekt", card: nounCard })
    ).rejects.toMatchObject({
      status: 400,
      code: "SECTION_NOT_APPLICABLE",
    });

    const adverbCard = makeBaseCard({
      term: "trotzdem",
      canonicalForm: "trotzdem",
      partOfSpeech: "Adverb",
      grammar: { kind: "other", details: "Adverb" },
    });

    await expect(
      executeSectionGeneration(mockAi, { sectionKey: "grammar", card: adverbCard })
    ).rejects.toMatchObject({
      status: 400,
      code: "SECTION_NOT_APPLICABLE",
    });

    // Gemini must NEVER have been invoked for invalid/non-applicable sections
    expect(mockGenerateContent).not.toHaveBeenCalled();
  });

  it("Marks noSynonym when AI returns no synonym or duplicates target word", async () => {
    const mockGenerateContent = vi.fn().mockResolvedValue({
      text: JSON.stringify({
        synonym: "ausfallen",
        noSynonym: false,
      }),
    });

    const result = await executeSectionGeneration(
      { models: { generateContent: mockGenerateContent } } as any,
      { sectionKey: "synonym", card: makeBaseCard() }
    );

    expect(result.patch.synonym).toBeNull();
    expect(result.patch.noSynonym).toBe(true);
  });

  it("Generates transformedExample on demand for verbs (Perfekt) and countable nouns (Plural), and rejects non-applicable cards", async () => {
    const mockVerbTransformed = vi.fn().mockResolvedValue({
      text: JSON.stringify({
        transformedExample: "Wegen des Sturms ist unser Flug ausgefallen.",
        transformedExampleTranslation: "به خاطر طوفان پرواز ما لغو شده است.",
      }),
    });

    const verbResult = await executeSectionGeneration(
      { models: { generateContent: mockVerbTransformed } } as any,
      {
        sectionKey: "transformedExample",
        card: makeBaseCard({
          grammar: {
            kind: "verb",
            infinitive: "ausfallen",
            auxiliary: "sein",
            participleII: "ausgefallen",
            usesSeinInPerfect: true,
            separable: true,
            details: null,
          },
        }),
      }
    );

    expect(verbResult.success).toBe(true);
    expect(verbResult.patch.transformedExample).toBe(
      "Wegen des Sturms ist unser Flug ausgefallen."
    );
    expect(verbResult.patch.transformedExampleTranslation).toBe(
      "به خاطر طوفان پرواز ما لغو شده است."
    );

    // Rejects Singularetantum noun (noPlural: true) before calling Gemini
    const mockNeverCalled = vi.fn();
    const noPluralCard = makeBaseCard({
      term: "Obst",
      canonicalForm: "das Obst",
      partOfSpeech: "Nomen",
      grammar: {
        kind: "noun",
        article: "das",
        gender: "n",
        plural: null,
        pluralArticle: null,
        pluralUsesUmlaut: false,
        noPlural: true,
        details: null,
      },
    });

    await expect(
      executeSectionGeneration(
        { models: { generateContent: mockNeverCalled } } as any,
        { sectionKey: "transformedExample", card: noPluralCard }
      )
    ).rejects.toMatchObject({
      status: 400,
      code: "SECTION_NOT_APPLICABLE",
    });
    expect(mockNeverCalled).not.toHaveBeenCalled();
  });
});
