import { describe, it, expect, vi } from "vitest";
import {
  DEFAULT_TRANSFORMED_EXAMPLE_RULES,
  FLASHCARD_MODEL,
  executeResilientGeneration,
  finalizeCandidateAfterRepair,
  sanitizeCandidate,
  validateCandidate,
} from "./geminiPipeline";
import {
  extractCoreVerbInfinitive,
  predictRegularParticipleII,
  checkSpecialVerbGrammar,
} from "../src/utils/specialGrammarForms";
import { auditGermanVerb, resolveVerbMorphology } from "../src/utils/grammarAuditEngine";
import {
  isTransformedExampleApplicable,
  shouldShowSectionGenerateButton,
} from "../src/utils/backSectionRegistry";
import { DEFAULT_TEMPLATE } from "../src/repositories";
import type { FlashcardOutput } from "../src/types";

function makeVerbCard(
  term: string,
  infinitive: string,
  participleII: string,
  auxiliary: "haben" | "sein",
  separable = false
): FlashcardOutput {
  return {
    term,
    canonicalForm: term,
    partOfSpeech: "Verb",
    primaryMeaning: "معنی تست",
    secondaryMeaning: "test meaning",
    synonym: "prüfen",
    memoryImageUrl: null,
    exampleFull: "Das Team arbeitet heute im Büro.",
    exampleCloze: "Das Team … heute im Büro.",
    exampleTranslation: "تیم امروز در دفتر کار می‌کند.",
    transformedExample: "Das Team hat heute im Büro gearbeitet.",
    transformedExampleTranslation: "تیم امروز در دفتر کار کرده است.",
    grammar: {
      kind: "verb",
      infinitive,
      auxiliary,
      participleII,
      usesSeinInPerfect: auxiliary === "sein",
      separable,
      details: null,
    },
    similarWords: [{ word: "testen", difference: "تفاوت" }],
    explanation: "توضیح کاربردی.",
    etymology: null,
    nuance: null,
  };
}

describe("Flashcard Generation Completeness & German Grammar Regression Suite", () => {
  describe("1. Verb morphology & compound separable prefixes", () => {
    it("recognizes compound separable prefix 'heran-' on 'herangehen' -> 'herangegangen' + 'sein' (never 'hergeangeht')", () => {
      const morph = resolveVerbMorphology("herangehen");
      expect(morph.coreInfinitive).toBe("herangehen");
      expect(morph.isSeparable).toBe(true);
      expect(morph.isStrongOrMixed).toBe(true);
      expect(morph.isUncertain).toBe(false);
      expect(morph.expectedParticiples).toEqual(["herangegangen"]);
      expect(morph.expectedAuxiliary).toBe("sein");

      // Audit rejects broken 'hergeangeht' and validates 'herangegangen'
      const wrongAudit = auditGermanVerb(
        makeVerbCard("herangehen", "herangehen", "hergeangeht", "haben", true)
      );
      expect(wrongAudit.status).toBe("INCORRECT");
      expect(wrongAudit.errors.some((e) => e.field === "grammar.participleII" && e.correctValue === "herangegangen")).toBe(true);
      expect(wrongAudit.errors.some((e) => e.field === "grammar.auxiliary" && e.correctValue === "sein")).toBe(true);

      const correctAudit = auditGermanVerb(
        makeVerbCard("herangehen", "herangehen", "herangegangen", "sein", true)
      );
      expect(correctAudit.status).toBe("VERIFIED");
    });

    it("handles core verbs 'gehen', 'arbeiten', 'Bescheid geben', 'in Frage stellen', and 'rational herangehen' accurately", () => {
      // gehen
      const gehenMorph = resolveVerbMorphology("gehen");
      expect(gehenMorph.expectedParticiples).toEqual(["gegangen"]);
      expect(gehenMorph.expectedAuxiliary).toBe("sein");
      expect(auditGermanVerb(makeVerbCard("gehen", "gehen", "gegangen", "sein")).status).toBe("VERIFIED");

      // arbeiten
      const arbeitenMorph = resolveVerbMorphology("arbeiten");
      expect(arbeitenMorph.expectedParticiples).toEqual(["gearbeitet"]);
      expect(arbeitenMorph.expectedAuxiliary).toBe("haben");
      expect(auditGermanVerb(makeVerbCard("arbeiten", "arbeiten", "gearbeitet", "haben")).status).toBe("VERIFIED");

      // rational herangehen -> core verb herangehen
      const rationalMorph = resolveVerbMorphology("rational herangehen");
      expect(rationalMorph.coreInfinitive).toBe("herangehen");
      expect(rationalMorph.expectedParticiples).toEqual(["herangegangen"]);
      expect(rationalMorph.expectedAuxiliary).toBe("sein");
      expect(rationalMorph.isSeparable).toBe(true);
      expect(
        auditGermanVerb(
          makeVerbCard("rational herangehen", "herangehen", "herangegangen", "sein", true)
        ).status
      ).toBe("VERIFIED");

      // Bescheid geben -> core verb geben
      const bescheidMorph = resolveVerbMorphology("Bescheid geben");
      expect(bescheidMorph.coreInfinitive).toBe("geben");
      expect(bescheidMorph.expectedParticiples).toEqual(["gegeben"]);
      expect(bescheidMorph.expectedAuxiliary).toBe("haben");
      expect(
        auditGermanVerb(makeVerbCard("Bescheid geben", "geben", "gegeben", "haben")).status
      ).toBe("VERIFIED");

      // in Frage stellen -> core verb stellen
      const frageMorph = resolveVerbMorphology("in Frage stellen");
      expect(frageMorph.coreInfinitive).toBe("stellen");
      expect(frageMorph.expectedParticiples).toEqual(["gestellt"]);
      expect(frageMorph.expectedAuxiliary).toBe("haben");
      expect(
        auditGermanVerb(makeVerbCard("in Frage stellen", "stellen", "gestellt", "haben")).status
      ).toBe("VERIFIED");

      // checkSpecialVerbGrammar must not falsely mark regular 'gestellt' on 'in Frage stellen' as irregular
      const specialCheck = checkSpecialVerbGrammar(
        makeVerbCard("in Frage stellen", "stellen", "gestellt", "haben")
      );
      expect(specialCheck.isSpecial).toBe(false);
      expect(specialCheck.isIrregularParticiple).toBe(false);
    });

    it("never fabricates multiword participles like 'gerational herangeht' and handles uncertain verbs safely", () => {
      // predictRegularParticipleII extracts core verb instead of prefixing 'ge' to whole phrase
      expect(predictRegularParticipleII("rational herangehen")).not.toContain("gerational herangeht");
      expect(predictRegularParticipleII("auf jeden Fall")).toEqual([]);
      expect(predictRegularParticipleII("im Grunde genommen")).toEqual([]);

      // Uncertain / non-infinitive input in auditGermanVerb must return NEEDS REVIEW without fabricating a bogus correctValue
      const uncertainAudit = auditGermanVerb(
        makeVerbCard("auf jeden Fall", "auf jeden Fall", "irgendwas", "haben")
      );
      expect(uncertainAudit.status).toBe("NEEDS REVIEW");
      expect(uncertainAudit.errors).toHaveLength(0);
      expect(uncertainAudit.ambiguities.length).toBeGreaterThan(0);

      // finalizeCandidateAfterRepair strips fabricated multiword participleII and never invents mechanical guess for regular/uncertain verbs
      const finalizedUncertain = finalizeCandidateAfterRepair({
        term: "xyzverbieren",
        canonicalForm: "xyzverbieren",
        partOfSpeech: "Verb",
        primaryMeaning: "تست",
        secondaryMeaning: "test",
        synonym: "prüfen",
        exampleFull: "Wir xyzverbieren heute diesen neuen Plan.",
        exampleCloze: "Wir … heute diesen neuen Plan.",
        exampleTranslation: "ما امروز این برنامه جدید را بررسی می‌کنیم.",
        grammar: {
          kind: "verb",
          infinitive: "xyzverbieren",
          auxiliary: "haben",
          participleII: "ge xyzverbiert", // invalid multiword fabricated form
          usesSeinInPerfect: false,
          separable: false,
        },
        similarWords: [{ word: "prüfen", difference: "تفاوت" }],
        explanation: "توضیح کاربردی.",
      });
      expect(finalizedUncertain.grammar.participleII).toBeNull();

      // For authoritative strong verb 'herangehen', strips fabricated multiword and resolves authoritative 'herangegangen' + 'sein'
      const finalizedHerangehen = finalizeCandidateAfterRepair({
        term: "rational herangehen",
        canonicalForm: "rational herangehen",
        partOfSpeech: "Verbphrase",
        primaryMeaning: "منطقی برخورد کردن",
        secondaryMeaning: "to approach rationally",
        synonym: "sachlich vorgehen",
        exampleFull: "Wir müssen jetzt rational herangehen.",
        exampleCloze: "Wir müssen jetzt … .",
        exampleTranslation: "ما باید الان منطقی برخورد کنیم.",
        grammar: {
          kind: "verb",
          infinitive: "rational herangehen",
          auxiliary: null,
          participleII: "gerational herangeht",
          usesSeinInPerfect: false,
          separable: true,
        },
        similarWords: [{ word: "vorgehen", difference: "تفاوت" }],
        explanation: "توضیح کاربردی.",
      });
      expect(finalizedHerangehen.grammar.infinitive).toBe("herangehen");
      expect(finalizedHerangehen.grammar.participleII).toBe("herangegangen");
      expect(finalizedHerangehen.grammar.auxiliary).toBe("sein");
      expect(finalizedHerangehen.grammar.usesSeinInPerfect).toBe(true);
      expect(finalizedHerangehen.etymology).toBeNull();
    });
  });

  describe("2. Multiword verbal expression classification vs. non-verbal idioms", () => {
    it("extracts core infinitives for verbal expressions while returning null for non-verbal idioms", () => {
      expect(extractCoreVerbInfinitive("rational herangehen")).toEqual({
        coreInfinitive: "herangehen",
        isReflexive: false,
        hasModifiers: true,
      });
      expect(extractCoreVerbInfinitive("Bescheid geben")).toEqual({
        coreInfinitive: "geben",
        isReflexive: false,
        hasModifiers: true,
      });
      expect(extractCoreVerbInfinitive("in Frage stellen")).toEqual({
        coreInfinitive: "stellen",
        isReflexive: false,
        hasModifiers: true,
      });

      // Non-verbal idioms MUST return null
      expect(extractCoreVerbInfinitive("auf jeden Fall")).toBeNull();
      expect(extractCoreVerbInfinitive("unter anderem")).toBeNull();
      expect(extractCoreVerbInfinitive("im Grunde genommen")).toBeNull();
      expect(extractCoreVerbInfinitive("am besten")).toBeNull();
    });

    it("promotes misclassified 'rational herangehen', 'Bescheid geben', and 'in Frage stellen' to grammar.kind='verb' and triggers single repair for full fields including modal Perfekt", async () => {
      const misclassifiedInitial = {
        term: "rational herangehen",
        canonicalForm: "rational herangehen",
        partOfSpeech: "Redewendung",
        primaryMeaning: "منطقی برخورد کردن، عاقلانه پیش رفتن",
        secondaryMeaning: "to approach rationally",
        synonym: "sachlich vorgehen",
        noSynonym: false,
        exampleFull: "Wir müssen jetzt rational herangehen.",
        exampleCloze: "Wir müssen jetzt … .",
        exampleTranslation: "ما باید الان منطقی برخورد کنیم.",
        transformedExample: null, // omitted due to misclassification
        transformedExampleTranslation: null,
        grammar: {
          kind: "other",
          details: "عبارت فعلی",
        },
        similarWords: [
          { word: "sachlich vorgehen", difference: "رسمی‌تر و متمرکز بر عینی‌گرایی" },
          { word: "überlegt handeln", difference: "بیشتر بر سنجیده عمل کردن تأکید دارد" },
        ],
        explanation: "معمولاً با حرف اضافه an + Akkusativ (an ein Problem rational herangehen) به کار می‌رود.",
        nuance: null,
      };

      const repairedComplete = {
        ...misclassifiedInitial,
        partOfSpeech: "Verbphrase",
        transformedExample: "Wir haben jetzt rational herangehen müssen.",
        transformedExampleTranslation: "ما مجبور شدیم الان منطقی برخورد کنیم.",
        grammar: {
          kind: "verb",
          infinitive: "herangehen",
          auxiliary: "sein",
          participleII: "herangegangen",
          usesSeinInPerfect: true,
          separable: true,
          details: null,
        },
      };

      const mockGenerateContent = vi
        .fn()
        .mockResolvedValueOnce({ text: JSON.stringify(misclassifiedInitial) })
        .mockResolvedValueOnce({ text: JSON.stringify(repairedComplete) });

      const result = await executeResilientGeneration(
        { models: { generateContent: mockGenerateContent } } as any,
        { term: "rational herangehen" }
      );

      expect(result.success).toBe(true);
      expect(result.repaired).toBe(true);
      expect(mockGenerateContent).toHaveBeenCalledTimes(2);
      expect(mockGenerateContent.mock.calls[0][0].model).toBe(FLASHCARD_MODEL);

      // Repair prompt explicitly mentions modal verb double-infinitive Perfekt preservation
      const repairPromptText = mockGenerateContent.mock.calls[1][0].contents;
      expect(repairPromptText).toContain("Wir haben jetzt rational herangehen müssen.");
      expect(repairPromptText).toContain("transformedExample");

      // Final card is complete, grammatically accurate, and leaves ONLY Wortherkunft empty
      expect(result.data.grammar.kind).toBe("verb");
      if (result.data.grammar.kind === "verb") {
        expect(result.data.grammar.infinitive).toBe("herangehen");
        expect(result.data.grammar.auxiliary).toBe("sein");
        expect(result.data.grammar.participleII).toBe("herangegangen");
        expect(result.data.grammar.usesSeinInPerfect).toBe(true);
        expect(result.data.grammar.separable).toBe(true);
      }
      expect(result.data.transformedExample).toBe("Wir haben jetzt rational herangehen müssen.");
      expect(result.data.transformedExampleTranslation).toBe("ما مجبور شدیم الان منطقی برخورد کنیم.");
      expect(result.data.secondaryMeaning).toBe("to approach rationally");
      expect(result.data.synonym).toBe("sachlich vorgehen");
      expect(result.data.similarWords).toHaveLength(2);
      expect(result.data.explanation).toBeTruthy();
      expect(result.data.etymology).toBeNull();

      expect(isTransformedExampleApplicable(result.data)).toBe(true);
      expect(shouldShowSectionGenerateButton("transformedExample", result.data, true)).toBe(false);
      expect(shouldShowSectionGenerateButton("perfekt", result.data, true)).toBe(false);
      expect(shouldShowSectionGenerateButton("secondaryMeaning", result.data, true)).toBe(false);
      expect(shouldShowSectionGenerateButton("etymology", result.data, true)).toBe(true);
    });

    it("keeps non-verbal idioms ('auf jeden Fall', 'im Grunde genommen', 'unter anderem') as kind='other' with null transformedExample", () => {
      const idioms = [
        {
          term: "auf jeden Fall",
          exampleFull: "Wir kommen morgen auf jeden Fall vorbei.",
          exampleCloze: "Wir kommen morgen … vorbei.",
          exampleTranslation: "ما فردا حتماً سر می‌زنیم.",
          details: "عبارت قیدی تاکیدی",
        },
        {
          term: "im Grunde genommen",
          exampleFull: "Der Vorschlag ist im Grunde genommen sinnvoll.",
          exampleCloze: "Der Vorschlag ist … sinnvoll.",
          exampleTranslation: "این پیشنهاد در اصل منطقی است.",
          details: "عبارت قیدی برای بیان اصل مطلب",
        },
        {
          term: "unter anderem",
          exampleFull: "Wir besprechen heute unter anderem neue Termine.",
          exampleCloze: "Wir besprechen heute … neue Termine.",
          exampleTranslation: "ما امروز از جمله درباره قرارهای جدید صحبت می‌کنیم.",
          details: "عبارت قیدی ثابت (مخفف: u. a.)",
        },
      ];

      for (const idiom of idioms) {
        const sanitized = sanitizeCandidate(
          {
            term: idiom.term,
            canonicalForm: idiom.term,
            partOfSpeech: "Redewendung",
            primaryMeaning: "معنی فارسی",
            secondaryMeaning: "English meaning",
            synonym: "jedenfalls",
            exampleFull: idiom.exampleFull,
            exampleCloze: idiom.exampleCloze,
            exampleTranslation: idiom.exampleTranslation,
            transformedExample: null,
            transformedExampleTranslation: null,
            grammar: { kind: "other", details: idiom.details },
            similarWords: [
              { word: "eigentlich", difference: "تفاوت اول" },
              { word: "sowieso", difference: "تفاوت دوم" },
            ],
            explanation: "در جمله برای تاکید یا توضیح بیشتر به کار می‌رود.",
            nuance: null,
          },
          idiom.term
        );

        expect(sanitized.grammar.kind).toBe("other");
        expect(sanitized.transformedExample).toBeNull();
        expect(sanitized.transformedExampleTranslation).toBeNull();
        expect(isTransformedExampleApplicable(sanitized)).toBe(false);
        expect(validateCandidate(sanitized).isValid).toBe(true);
      }
    });
  });

  describe("3. Countable vs. Uncountable Nouns & Transformed Example Completeness", () => {
    it("requires Plural transformedExample for countable nouns and repairs when omitted", async () => {
      const missingPluralExample = {
        term: "Blume",
        canonicalForm: "die Blume",
        partOfSpeech: "Nomen",
        primaryMeaning: "گل",
        secondaryMeaning: "flower",
        synonym: "die Blüte",
        noSynonym: false,
        exampleFull: "Die Blume wächst heute schön im Garten.",
        exampleCloze: "Die … wächst heute schön im Garten.",
        exampleTranslation: "گل امروز به زیبایی در باغ رشد می‌کند.",
        transformedExample: null,
        transformedExampleTranslation: null,
        grammar: {
          kind: "noun",
          article: "die",
          gender: "f",
          plural: "Blumen",
          pluralArticle: "die",
          pluralUsesUmlaut: false,
          noPlural: false,
        },
        similarWords: [
          { word: "die Pflanze", difference: "گیاه به‌طور کلی" },
          { word: "die Blüte", difference: "شکوفه یا بخش گلبرگ" },
        ],
        explanation: "برای گل‌های تزئینی و باغچه‌ای رایج‌ترین واژه است (Blumen schenken).",
        nuance: null,
      };

      const repairedNoun = {
        ...missingPluralExample,
        transformedExample: "Die Blumen wachsen heute schön im Garten.",
        transformedExampleTranslation: "گل‌ها امروز به زیبایی در باغ رشد می‌کنند.",
      };

      const mockGenerate = vi
        .fn()
        .mockResolvedValueOnce({ text: JSON.stringify(missingPluralExample) })
        .mockResolvedValueOnce({ text: JSON.stringify(repairedNoun) });

      const result = await executeResilientGeneration(
        { models: { generateContent: mockGenerate } } as any,
        { term: "Blume" }
      );

      expect(result.repaired).toBe(true);
      expect(mockGenerate).toHaveBeenCalledTimes(2);
      expect(result.data.transformedExample).toBe("Die Blumen wachsen heute schön im Garten.");
      expect(result.data.transformedExampleTranslation).toBe(
        "گل‌ها امروز به زیبایی در باغ رشد می‌کنند."
      );
      expect(result.data.etymology).toBeNull();
    });

    it("does NOT require or display transformedExample for uncountable nouns (Singularetantum)", async () => {
      const uncountablePayload = {
        term: "Obst",
        canonicalForm: "das Obst",
        partOfSpeech: "Nomen",
        primaryMeaning: "میوه",
        secondaryMeaning: "fruit",
        synonym: "die Früchte",
        noSynonym: false,
        exampleFull: "Meine Nachbarin kauft morgens frisches Obst ein.",
        exampleCloze: "Meine Nachbarin kauft morgens frisches … ein.",
        exampleTranslation: "همسایه‌ام صبح‌ها میوه تازه می‌خرد.",
        transformedExample: null,
        transformedExampleTranslation: null,
        grammar: {
          kind: "noun",
          article: "das",
          gender: "n",
          plural: null,
          pluralArticle: null,
          pluralUsesUmlaut: false,
          noPlural: true,
        },
        similarWords: [
          { word: "die Frucht", difference: "به یک دانه میوه مشخص اشاره دارد و جمع دارد" },
          { word: "das Gemüse", difference: "سبزیجات" },
        ],
        explanation: "اسم غیرقابل‌شمارش (Singularetantum) است و همیشه مفرد به کار می‌رود.",
        nuance: null,
      };

      const mockGenerate = vi.fn().mockResolvedValue({
        text: JSON.stringify(uncountablePayload),
      });

      const result = await executeResilientGeneration(
        { models: { generateContent: mockGenerate } } as any,
        { term: "Obst" }
      );

      expect(result.success).toBe(true);
      expect(result.repaired).toBe(false);
      expect(mockGenerate).toHaveBeenCalledTimes(1);
      expect(result.data.transformedExample).toBeNull();
      expect(isTransformedExampleApplicable(result.data)).toBe(false);
      expect(shouldShowSectionGenerateButton("transformedExample", result.data, true)).toBe(false);
    });
  });

  describe("4. Prompt rules & Default template English meaning visibility", () => {
    it("documents modal verb double-infinitive Perfekt preservation in DEFAULT_TRANSFORMED_EXAMPLE_RULES", () => {
      expect(DEFAULT_TRANSFORMED_EXAMPLE_RULES).toContain("Wir müssen jetzt rational herangehen.");
      expect(DEFAULT_TRANSFORMED_EXAMPLE_RULES).toContain(
        "Wir haben jetzt rational herangehen müssen."
      );
      expect(DEFAULT_TRANSFORMED_EXAMPLE_RULES).toContain("NEVER replace or rewrite the sentence");
    });

    it("enables English meaning (secondaryMeaning) by default in DEFAULT_TEMPLATE without altering section order", () => {
      const sec = DEFAULT_TEMPLATE.backSections.find((s) => s.key === "secondaryMeaning");
      expect(sec).toBeDefined();
      expect(sec?.visible).toBe(true);
      expect(sec?.order).toBe(12);
    });

    it("keeps transformedExample applicable for multiword verbal expressions even when partOfSpeech says Verbphrase or Ausdruck", () => {
      const verbalExprCard: FlashcardOutput = {
        term: "Bescheid geben",
        canonicalForm: "Bescheid geben",
        partOfSpeech: "Verbphrase",
        primaryMeaning: "اطلاع دادن، خبر دادن",
        secondaryMeaning: "to let someone know",
        synonym: "informieren",
        memoryImageUrl: null,
        exampleFull: "Der Mechaniker gibt mir morgen Bescheid.",
        exampleCloze: "Der Mechaniker … mir morgen.",
        exampleTranslation: "مکانیک فردا به من خبر می‌دهد.",
        transformedExample: "Der Mechaniker hat mir gestern Bescheid gegeben.",
        transformedExampleTranslation: "مکانیک دیروز به من خبر داده است.",
        grammar: {
          kind: "verb",
          infinitive: "geben",
          auxiliary: "haben",
          participleII: "gegeben",
          usesSeinInPerfect: false,
          separable: false,
          details: null,
        },
        similarWords: [
          { word: "informieren", difference: "رسمی‌تر است" },
          { word: "benachrichtigen", difference: "بیشتر در مکاتبات اداری" },
        ],
        explanation: "در مکالمات روزمره و کاری با Dativ (jemandem Bescheid geben) بسیار رایج است.",
        etymology: null,
        nuance: null,
      };

      expect(isTransformedExampleApplicable(verbalExprCard)).toBe(true);
      expect(validateCandidate(verbalExprCard).isValid).toBe(true);
    });
  });
});
