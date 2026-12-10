import { describe, it, expect } from "vitest";
import {
  auditGermanVerb,
  auditGermanNoun,
  auditSingleCard,
  auditFlashcardLibrary,
  formatAuditReportMarkdown,
  isPrateritumForm,
  resolveVerbMorphology,
} from "./grammarAuditEngine";
import type { Flashcard } from "../types";

describe("grammarAuditEngine", () => {
  describe("Verb Morphology & Präteritum Detection", () => {
    it("detects Präteritum forms vs Partizip II", () => {
      expect(isPrateritumForm("hütete", "hüten")).toBe(true);
      expect(isPrateritumForm("machte", "machen")).toBe(true);
      expect(isPrateritumForm("wartete", "warten")).toBe(true);
      expect(isPrateritumForm("arbeitete", "arbeiten")).toBe(true);
      expect(isPrateritumForm("ging", "gehen")).toBe(true);
      expect(isPrateritumForm("sah", "sehen")).toBe(true);

      // Partizip II forms should NOT be flagged as Präteritum
      expect(isPrateritumForm("gehütet", "hüten")).toBe(false);
      expect(isPrateritumForm("gemacht", "machen")).toBe(false);
      expect(isPrateritumForm("gegangen", "gehen")).toBe(false);
      expect(isPrateritumForm("gesehen", "sehen")).toBe(false);
    });

    it("resolves morphology for regular weak verb hüten", () => {
      const morph = resolveVerbMorphology("hüten");
      expect(morph.isStrongOrMixed).toBe(false);
      expect(morph.expectedParticiples).toEqual(["gehütet"]);
      expect(morph.expectedAuxiliary).toBe("haben");
    });

    it("resolves morphology for strong verb with separable prefix: aufgeben", () => {
      const morph = resolveVerbMorphology("aufgeben");
      expect(morph.isStrongOrMixed).toBe(true);
      expect(morph.expectedParticiples).toContain("aufgegeben");
      expect(morph.expectedAuxiliary).toBe("haben");
    });

    it("resolves morphology for strong verb with inseparable prefix: bekommen", () => {
      const morph = resolveVerbMorphology("bekommen");
      expect(morph.isStrongOrMixed).toBe(true);
      expect(morph.expectedParticiples).toContain("bekommen");
      expect(morph.expectedAuxiliary).toBe("haben");
    });

    it("resolves morphology for motion verb: gehen", () => {
      const morph = resolveVerbMorphology("gehen");
      expect(morph.isStrongOrMixed).toBe(true);
      expect(morph.expectedParticiples).toContain("gegangen");
      expect(morph.expectedAuxiliary).toBe("sein");
    });
  });

  describe("Audit hüten (The Reported Error)", () => {
    const corruptedHütenCard: Flashcard = {
      id: "card-hueten-error",
      learningLanguage: "de",
      explanationLanguage: "fa",
      secondaryTranslationLanguage: "en",
      term: "hüten",
      canonicalForm: "hüten",
      partOfSpeech: "Verb",
      primaryMeaning: "مراقبت کردن، نگهبانی دادن",
      synonym: "beschützen, bewachen",
      exampleFull: "Er hütet das Geheimnis seit vielen Jahren.",
      exampleCloze: "Er [...] das Geheimnis seit vielen Jahren.",
      exampleTranslation: "او سال‌هاست از این راز محافظت می‌کند.",
      grammar: {
        kind: "verb",
        infinitive: "hüten",
        separable: false,
        auxiliary: "haben",
        participleII: "hütete", // The erroneous Präteritum form!
        usesSeinInPerfect: false,
      },
      similarWords: [
        { word: "beschützen", difference: "محافظت کردن فیزیکی" },
        { word: "pflegen", difference: "پرستاری و رسیدگی کردن" },
      ],
      explanation: "فعل باقاعده آلمانی.",
      templateId: "default-german-template",
      templateVersion: 1,
      createdAt: "2026-03-01T10:00:00.000Z",
      updatedAt: "2026-03-01T10:00:00.000Z",
    };

    it("correctly flags corrupted hüten as INCORRECT with exact Präteritum diagnosis and proposed update", () => {
      const res = auditGermanVerb(corruptedHütenCard);
      expect(res.status).toBe("INCORRECT");
      expect(res.errors.length).toBeGreaterThan(0);

      const p2Error = res.errors.find((e) => e.field === "grammar.participleII");
      expect(p2Error).toBeDefined();
      expect(p2Error?.currentValue).toBe("hütete");
      expect(p2Error?.correctValue).toBe("gehütet");
      expect(p2Error?.reason).toContain("Präteritum");

      // Proposed update should contain corrected Partizip II
      const updatedGrammar = res.proposedUpdate?.grammar as any;
      expect(updatedGrammar?.participleII).toBe("gehütet");
      expect(updatedGrammar?.auxiliary).toBe("haben");
      expect(updatedGrammar?.usesSeinInPerfect).toBe(false);
    });

    it("verifies correctly formatted hüten as VERIFIED", () => {
      const validHütenCard: Flashcard = {
        ...corruptedHütenCard,
        grammar: {
          kind: "verb",
          infinitive: "hüten",
          separable: false,
          auxiliary: "haben",
          participleII: "gehütet",
          usesSeinInPerfect: false,
        },
      };

      const res = auditGermanVerb(validHütenCard);
      expect(res.status).toBe("VERIFIED");
      expect(res.errors).toHaveLength(0);
    });
  });

  describe("Verb Auxiliary and Classification", () => {
    it("flags reflexive verb using 'sein' as INCORRECT", () => {
      const card: Flashcard = {
        id: "card-sich-freuen",
        learningLanguage: "de",
        explanationLanguage: "fa",
        secondaryTranslationLanguage: "en",
        term: "sich freuen",
        canonicalForm: "sich freuen",
        partOfSpeech: "Verb",
        primaryMeaning: "خوشحال شدن",
        exampleFull: "Ich freue mich auf das Wochenende.",
        exampleCloze: "Ich [...] mich auf das Wochenende.",
        exampleTranslation: "من برای آخر هفته خوشحالم.",
        grammar: {
          kind: "verb",
          infinitive: "sich freuen",
          separable: false,
          auxiliary: "sein", // INCORRECT: reflexive verbs ALWAYS take haben in German
          participleII: "gefreut",
          usesSeinInPerfect: true,
        },
        similarWords: [{ word: "genießen", difference: "لذت بردن" }, { word: "feiern", difference: "جشن گرفتن" }],
        explanation: "فعل انعکاسی.",
        templateId: "default-german-template",
        templateVersion: 1,
        createdAt: "2026-03-01T10:00:00.000Z",
        updatedAt: "2026-03-01T10:00:00.000Z",
      };

      const res = auditGermanVerb(card);
      expect(res.status).toBe("INCORRECT");
      const auxErr = res.errors.find((e) => e.field === "grammar.auxiliary");
      expect(auxErr?.correctValue).toBe("haben");
    });

    it("flags context-dependent motion verb (e.g. fahren) as NEEDS REVIEW", () => {
      const card: Flashcard = {
        id: "card-fahren",
        learningLanguage: "de",
        explanationLanguage: "fa",
        secondaryTranslationLanguage: "en",
        term: "fahren",
        canonicalForm: "fahren",
        partOfSpeech: "Verb",
        primaryMeaning: "راندن، رفتن با وسیله نقلیه",
        exampleFull: "Er ist nach Berlin gefahren.",
        exampleCloze: "Er ist nach Berlin [...] .",
        exampleTranslation: "او به برلین رفت.",
        grammar: {
          kind: "verb",
          infinitive: "fahren",
          separable: false,
          auxiliary: "sein",
          participleII: "gefahren",
          usesSeinInPerfect: true,
        },
        similarWords: [{ word: "reisen", difference: "سفر کردن" }, { word: "fliegen", difference: "پرواز کردن" }],
        explanation: "فعل حرکتی با sein.",
        templateId: "default-german-template",
        templateVersion: 1,
        createdAt: "2026-03-01T10:00:00.000Z",
        updatedAt: "2026-03-01T10:00:00.000Z",
      };

      const res = auditGermanVerb(card);
      // Because fahren legitimately supports both 'sein' (intransitive) and 'haben' (transitive)
      expect(res.ambiguities.length).toBeGreaterThan(0);
      expect(res.status).toBe("NEEDS REVIEW");
    });
  });

  describe("Noun Morphology Audits", () => {
    it("flags gender mismatch for feminine suffix -ung with wrong article", () => {
      const card: Flashcard = {
        id: "card-herausforderung-wrong",
        learningLanguage: "de",
        explanationLanguage: "fa",
        secondaryTranslationLanguage: "en",
        term: "Herausforderung",
        canonicalForm: "der Herausforderung",
        partOfSpeech: "Nomen",
        primaryMeaning: "چالش",
        exampleFull: "Das ist eine große Herausforderung.",
        exampleCloze: "Das ist eine große [...] .",
        exampleTranslation: "این یک چالش بزرگ است.",
        grammar: {
          kind: "noun",
          article: "der", // WRONG: -ung nouns are ALWAYS die
          gender: "m",
          plural: "die Herausforderungen",
          pluralArticle: "die",
          pluralUsesUmlaut: false,
        },
        similarWords: [{ word: "Problem", difference: "مشکل" }, { word: "Aufgabe", difference: "وظیفه" }],
        explanation: "اسم مؤنث.",
        templateId: "default-german-template",
        templateVersion: 1,
        createdAt: "2026-03-01T10:00:00.000Z",
        updatedAt: "2026-03-01T10:00:00.000Z",
      };

      const res = auditGermanNoun(card);
      expect(res.status).toBe("INCORRECT");
      expect(res.errors.some((e) => e.correctValue === "die")).toBe(true);
    });

    it("flags pluralUsesUmlaut mismatch when plural clearly introduces an umlaut", () => {
      const card: Flashcard = {
        id: "card-maus-wrong",
        learningLanguage: "de",
        explanationLanguage: "fa",
        secondaryTranslationLanguage: "en",
        term: "Maus",
        canonicalForm: "die Maus",
        partOfSpeech: "Nomen",
        primaryMeaning: "موش",
        exampleFull: "Die Katze fängt die Maus.",
        exampleCloze: "Die Katze fängt die [...] .",
        exampleTranslation: "گربه موش را می‌گیرد.",
        grammar: {
          kind: "noun",
          article: "die",
          gender: "f",
          plural: "die Mäuse",
          pluralArticle: "die",
          pluralUsesUmlaut: false, // WRONG: Maus -> Mäuse definitely uses umlaut!
        },
        similarWords: [{ word: "Ratte", difference: "موش صحرایی" }, { word: "Tier", difference: "حیوان" }],
        explanation: "اسم با تغییر اوملاوت در جمع.",
        templateId: "default-german-template",
        templateVersion: 1,
        createdAt: "2026-03-01T10:00:00.000Z",
        updatedAt: "2026-03-01T10:00:00.000Z",
      };

      const res = auditGermanNoun(card);
      expect(res.status).toBe("INCORRECT");
      const umlautErr = res.errors.find((e) => e.field === "grammar.pluralUsesUmlaut");
      expect(umlautErr?.correctValue).toBe(true);
    });

    it("verifies standard noun: der Eindruck", () => {
      const card: Flashcard = {
        id: "card-eindruck",
        learningLanguage: "de",
        explanationLanguage: "fa",
        secondaryTranslationLanguage: "en",
        term: "Eindruck",
        canonicalForm: "der Eindruck",
        partOfSpeech: "Substantiv",
        primaryMeaning: "تصور، اثر",
        exampleFull: "Er hat einen guten Eindruck gemacht.",
        exampleCloze: "Er hat einen guten [...] gemacht.",
        exampleTranslation: "او تأثیر خوبی گذاشت.",
        grammar: {
          kind: "noun",
          article: "der",
          gender: "m",
          plural: "die Eindrücke",
          pluralArticle: "die",
          pluralUsesUmlaut: true,
        },
        similarWords: [{ word: "Einfluss", difference: "نفوذ" }, { word: "Wirkung", difference: "اثر" }],
        explanation: "اسم مذکر با اوملاوت.",
        templateId: "default-german-template",
        templateVersion: 1,
        createdAt: "2026-03-01T10:00:00.000Z",
        updatedAt: "2026-03-01T10:00:00.000Z",
      };

      const res = auditGermanNoun(card);
      expect(res.status).toBe("VERIFIED");
    });
  });

  describe("Flashcard Library Master Audit & Markdown Export", () => {
    it("runs audit across multiple cards and produces structured report and markdown", () => {
      const sampleCards: Flashcard[] = [
        {
          id: "card-1",
          learningLanguage: "de",
          explanationLanguage: "fa",
          secondaryTranslationLanguage: "en",
          term: "hüten",
          canonicalForm: "hüten",
          partOfSpeech: "Verb",
          primaryMeaning: "مراقبت کردن",
          exampleFull: "Er hütet das Haus.",
          exampleCloze: "Er [...] das Haus.",
          exampleTranslation: "او از خانه مراقبت می‌کند.",
          grammar: {
            kind: "verb",
            infinitive: "hüten",
            separable: false,
            auxiliary: "haben",
            participleII: "hütete", // INCORRECT
            usesSeinInPerfect: false,
          },
          similarWords: [{ word: "bewachen", difference: "نگهبانی" }, { word: "schützen", difference: "محافظت" }],
          explanation: "فعل باقاعده.",
          templateId: "t1",
          templateVersion: 1,
          createdAt: "2026-03-01T10:00:00.000Z",
          updatedAt: "2026-03-01T10:00:00.000Z",
        },
        {
          id: "card-2",
          learningLanguage: "de",
          explanationLanguage: "fa",
          secondaryTranslationLanguage: "en",
          term: "Ziel",
          canonicalForm: "das Ziel",
          partOfSpeech: "Nomen",
          primaryMeaning: "هدف",
          exampleFull: "Wir haben das Ziel erreicht.",
          exampleCloze: "Wir haben das [...] erreicht.",
          exampleTranslation: "ما به هدف رسیدیم.",
          grammar: {
            kind: "noun",
            article: "das",
            gender: "n",
            plural: "die Ziele",
            pluralArticle: "die",
            pluralUsesUmlaut: false,
          },
          similarWords: [{ word: "Zweck", difference: "منظور" }, { word: "Absicht", difference: "نیت" }],
          explanation: "اسم خنثی.",
          templateId: "t1",
          templateVersion: 1,
          createdAt: "2026-03-01T10:00:00.000Z",
          updatedAt: "2026-03-01T10:00:00.000Z",
        },
        {
          id: "card-3",
          learningLanguage: "de",
          explanationLanguage: "fa",
          secondaryTranslationLanguage: "en",
          term: "fahren",
          canonicalForm: "fahren",
          partOfSpeech: "Verb",
          primaryMeaning: "راندن",
          exampleFull: "Ich bin nach Hause gefahren.",
          exampleCloze: "Ich bin nach Hause [...] .",
          exampleTranslation: "من به خانه رفتم.",
          grammar: {
            kind: "verb",
            infinitive: "fahren",
            separable: false,
            auxiliary: "sein",
            participleII: "gefahren",
            usesSeinInPerfect: true,
          },
          similarWords: [{ word: "reisen", difference: "سفر" }, { word: "gehen", difference: "رفتن" }],
          explanation: "فعل دوگانه.",
          templateId: "t1",
          templateVersion: 1,
          createdAt: "2026-03-01T10:00:00.000Z",
          updatedAt: "2026-03-01T10:00:00.000Z",
        },
      ];

      const report = auditFlashcardLibrary(sampleCards);

      expect(report.totalCards).toBe(3);
      expect(report.verbs.total).toBe(2);
      expect(report.verbs.incorrect).toBe(1);
      expect(report.verbs.needsReview).toBe(1);
      expect(report.nouns.total).toBe(1);
      expect(report.nouns.verified).toBe(1);

      expect(report.incorrectCards).toHaveLength(1);
      expect(report.incorrectCards[0].term).toBe("hüten");

      expect(report.needsReviewCards).toHaveLength(1);
      expect(report.needsReviewCards[0].term).toBe("fahren");

      const md = formatAuditReportMarkdown(report);
      expect(md).toContain("# German Grammar Accuracy Audit Report");
      expect(md).toContain("hüten");
      expect(md).toContain("hütete");
      expect(md).toContain("gehütet");
    });
  });
});
