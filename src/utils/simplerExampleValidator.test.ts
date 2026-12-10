import { describe, it, expect } from "vitest";
import {
  isSimplerExampleInstruction,
  countWhitespaceGermanWords,
  checkTargetVocabularyInSentence,
  validateSimplerExampleSentence,
} from "./simplerExampleValidator";

describe("simplerExampleValidator", () => {
  describe("isSimplerExampleInstruction", () => {
    it("recognizes Persian phrases for 'Make the example simpler'", () => {
      expect(isSimplerExampleInstruction("مثال ساده‌تر بزن")).toBe(true);
      expect(isSimplerExampleInstruction("مثال سادهتر بزن")).toBe(true);
      expect(isSimplerExampleInstruction("مثال ساده تر بزن")).toBe(true);
      expect(isSimplerExampleInstruction("یک مثال ساده‌تر بگو")).toBe(true);
      expect(isSimplerExampleInstruction("مثال ساده")).toBe(true);
      expect(isSimplerExampleInstruction("مثال کوتاه‌تر")).toBe(true);
    });

    it("recognizes English phrases for 'Make the example simpler'", () => {
      expect(isSimplerExampleInstruction("Simpler example")).toBe(true);
      expect(isSimplerExampleInstruction("simpler example")).toBe(true);
      expect(isSimplerExampleInstruction("Make the example simpler")).toBe(true);
      expect(isSimplerExampleInstruction("Make example simpler")).toBe(true);
      expect(isSimplerExampleInstruction("Simpler B1 example")).toBe(true);
    });

    it("recognizes German phrases for 'Make the example simpler'", () => {
      expect(isSimplerExampleInstruction("Einfacheres Beispiel")).toBe(true);
      expect(isSimplerExampleInstruction("einfacheres beispiel")).toBe(true);
      expect(isSimplerExampleInstruction("Einfacheres B1-Beispiel")).toBe(true);
      expect(isSimplerExampleInstruction("Einfaches Beispiel")).toBe(true);
    });

    it("does not trigger on unrelated instructions", () => {
      expect(isSimplerExampleInstruction("توضیح را کمی کوتاه‌تر کن")).toBe(false);
      expect(isSimplerExampleInstruction("مترادف طبیعی‌تری پیشنهاد بده")).toBe(false);
      expect(isSimplerExampleInstruction("نکته کاربردی‌تری اضافه کن")).toBe(false);
      expect(isSimplerExampleInstruction("Shorter explanation")).toBe(false);
      expect(isSimplerExampleInstruction("More natural synonym")).toBe(false);
      expect(isSimplerExampleInstruction("Erklärung etwas kürzen")).toBe(false);
      expect(isSimplerExampleInstruction("")).toBe(false);
    });
  });

  describe("countWhitespaceGermanWords", () => {
    it("correctly counts whitespace-separated German words", () => {
      expect(countWhitespaceGermanWords("Der Zug fällt heute aus.")).toBe(5);
      expect(countWhitespaceGermanWords("Er hütet das Haus.")).toBe(4);
      expect(countWhitespaceGermanWords("Ich hüte heute den Hund.")).toBe(5);
      expect(countWhitespaceGermanWords("Das ist ein sehr schönes Buch.")).toBe(6);
      expect(countWhitespaceGermanWords("Das ist ein wirklich sehr schönes Buch.")).toBe(7);
      expect(countWhitespaceGermanWords("Er kommt morgen.")).toBe(3);
      expect(countWhitespaceGermanWords("")).toBe(0);
      expect(countWhitespaceGermanWords("   ")).toBe(0);
    });

    it("handles multiple spaces and trailing punctuation without miscounting", () => {
      expect(countWhitespaceGermanWords("  Der   Bus   kommt   pünktlich.  ")).toBe(4);
      expect(countWhitespaceGermanWords("Das Essen schmeckt wirklich ausgezeichnet!")).toBe(5);
      expect(countWhitespaceGermanWords("Er sagt: „Guten Morgen!“")).toBe(4);
    });
  });

  describe("checkTargetVocabularyInSentence", () => {
    it("detects regular verbs with Präsens conjugations (e.g. hüten)", () => {
      const card = {
        term: "hüten",
        canonicalForm: "hüten",
        partOfSpeech: "Verb",
        grammar: { kind: "verb", infinitive: "hüten" },
      };

      expect(checkTargetVocabularyInSentence("Er hütet das Haus.", card)).toBe(true);
      expect(checkTargetVocabularyInSentence("Ich hüte den Hund.", card)).toBe(true);
      expect(checkTargetVocabularyInSentence("Wir hüten heute die Kinder.", card)).toBe(true);
      expect(checkTargetVocabularyInSentence("Der Hund schläft im Garten.", card)).toBe(false);
    });

    it("detects separable verbs with split prefix and stem (e.g. ausfallen)", () => {
      const card = {
        term: "ausfallen",
        canonicalForm: "ausfallen",
        partOfSpeech: "Verb",
        grammar: { kind: "verb", infinitive: "ausfallen", separable: true },
      };

      expect(checkTargetVocabularyInSentence("Der Zug fällt heute aus.", card)).toBe(true);
      expect(checkTargetVocabularyInSentence("Die Heizung fällt oft aus.", card)).toBe(true);
      expect(checkTargetVocabularyInSentence("Der Computer fällt aus.", card)).toBe(true);
      expect(checkTargetVocabularyInSentence("Der Zug kommt heute an.", card)).toBe(false);
    });

    it("detects nouns in singular and plural", () => {
      const card = {
        term: "Herausforderung",
        canonicalForm: "die Herausforderung",
        partOfSpeech: "Nomen",
        grammar: { kind: "noun", article: "die", plural: "die Herausforderungen" },
      };

      expect(checkTargetVocabularyInSentence("Das ist eine große Herausforderung.", card)).toBe(true);
      expect(checkTargetVocabularyInSentence("Wir meistern alle Herausforderungen.", card)).toBe(true);
      expect(checkTargetVocabularyInSentence("Das Projekt ist sehr schwer.", card)).toBe(false);
    });

    it("detects adjectives with endings", () => {
      const card = {
        term: "zuverlässig",
        canonicalForm: "zuverlässig",
        partOfSpeech: "Adjektiv",
        grammar: { kind: "adjective" },
      };

      expect(checkTargetVocabularyInSentence("Mein Kollege ist sehr zuverlässig.", card)).toBe(true);
      expect(checkTargetVocabularyInSentence("Er ist ein zuverlässiger Mitarbeiter.", card)).toBe(true);
      expect(checkTargetVocabularyInSentence("Er arbeitet pünktlich.", card)).toBe(false);
    });
  });

  describe("validateSimplerExampleSentence", () => {
    const huetenCard = {
      term: "hüten",
      canonicalForm: "hüten",
      partOfSpeech: "Verb",
      grammar: { kind: "verb", infinitive: "hüten" },
    };

    it("accepts sentences with 5 to 8 words that contain the target word", () => {
      const res5 = validateSimplerExampleSentence("Ich hüte heute den Hund.", huetenCard);
      expect(res5.isValid).toBe(true);
      expect(res5.wordCount).toBe(5);
      expect(res5.errors).toHaveLength(0);

      const res6 = validateSimplerExampleSentence("Ich hüte heute den Hund gerne.", huetenCard);
      expect(res6.isValid).toBe(true);
      expect(res6.wordCount).toBe(6);

      const res7 = validateSimplerExampleSentence("Ich hüte heute den Hund sehr gerne.", huetenCard);
      expect(res7.isValid).toBe(true);
      expect(res7.wordCount).toBe(7);

      const res8 = validateSimplerExampleSentence(
        "Ich hüte heute den lieben Hund sehr gerne.", // 8 words
        huetenCard
      );
      expect(res8.isValid).toBe(true);
      expect(res8.wordCount).toBe(8);
      expect(res8.errors).toHaveLength(0);
    });

    it("accepts quality benchmark examples within 5 to 8 words", () => {
      // ausfallen (7 words): Wegen des Sturms fällt unser Flug aus.
      const ausfallenCard = {
        term: "ausfallen",
        canonicalForm: "ausfallen",
        partOfSpeech: "Verb",
        grammar: { kind: "verb", infinitive: "ausfallen" },
      };
      const resAusfallen = validateSimplerExampleSentence("Wegen des Sturms fällt unser Flug aus.", ausfallenCard);
      expect(resAusfallen.isValid).toBe(true);
      expect(resAusfallen.wordCount).toBe(7);

      // prüfen (6 words): Der Techniker prüft heute meinen Internetanschluss.
      const pruefenCard = {
        term: "prüfen",
        canonicalForm: "prüfen",
        partOfSpeech: "Verb",
        grammar: { kind: "verb", infinitive: "prüfen" },
      };
      const resPruefen = validateSimplerExampleSentence("Der Techniker prüft heute meinen Internetanschluss.", pruefenCard);
      expect(resPruefen.isValid).toBe(true);
      expect(resPruefen.wordCount).toBe(6);

      // bezahlen (7 words): Wir bezahlen die Rechnung direkt am Tisch.
      const bezahlenCard = {
        term: "bezahlen",
        canonicalForm: "bezahlen",
        partOfSpeech: "Verb",
        grammar: { kind: "verb", infinitive: "bezahlen" },
      };
      const resBezahlen = validateSimplerExampleSentence("Wir bezahlen die Rechnung direkt am Tisch.", bezahlenCard);
      expect(resBezahlen.isValid).toBe(true);
      expect(resBezahlen.wordCount).toBe(7);

      // ankommen (7 words): Die Lieferung kommt morgen bei uns an.
      const ankommenCard = {
        term: "ankommen",
        canonicalForm: "ankommen",
        partOfSpeech: "Verb",
        grammar: { kind: "verb", infinitive: "ankommen" },
      };
      const resAnkommen = validateSimplerExampleSentence("Die Lieferung kommt morgen bei uns an.", ankommenCard);
      expect(resAnkommen.isValid).toBe(true);
      expect(resAnkommen.wordCount).toBe(7);

      // suchen (6 words): Meine Nachbarin sucht heute ihre Katze.
      const suchenCard = {
        term: "suchen",
        canonicalForm: "suchen",
        partOfSpeech: "Verb",
        grammar: { kind: "verb", infinitive: "suchen" },
      };
      const resSuchen = validateSimplerExampleSentence("Meine Nachbarin sucht heute ihre Katze.", suchenCard);
      expect(resSuchen.isValid).toBe(true);
      expect(resSuchen.wordCount).toBe(6);
    });

    it("rejects sentences with fewer than 5 words", () => {
      const res4 = validateSimplerExampleSentence("Er hütet das Haus.", huetenCard); // 4 words
      expect(res4.isValid).toBe(false);
      expect(res4.wordCount).toBe(4);
      expect(res4.errors[0]).toContain("violates the 5–8-word rule");
    });

    it("rejects sentences with more than 8 words", () => {
      const res9 = validateSimplerExampleSentence(
        "Ich hüte heute den lieben kleinen Hund sehr gerne.", // 9 words
        huetenCard
      );
      expect(res9.isValid).toBe(false);
      expect(res9.wordCount).toBe(9);
      expect(res9.errors[0]).toContain("violates the 5–8-word rule");
    });

    it("rejects sentences that omit the target vocabulary word", () => {
      const resMissing = validateSimplerExampleSentence(
        "Der Hund schläft im Garten heute.", // 6 words, but does not use hüten
        huetenCard
      );
      expect(resMissing.isValid).toBe(false);
      expect(resMissing.hasTargetVocabulary).toBe(false);
      expect(resMissing.errors[0]).toContain('omits the target vocabulary word "hüten"');
    });

    it("accepts concrete multi-word phrase examples where an object sits inside the phrase", () => {
      const phraseCard = {
        term: "an andere Stellen verschieben",
        canonicalForm: "an andere Stellen verschieben",
        partOfSpeech: "Redewendung",
        grammar: { kind: "other" },
      };

      const res = validateSimplerExampleSentence(
        "Die Mitarbeiter verschieben Tische an andere Stellen.",
        phraseCard
      );
      expect(res.isValid).toBe(true);
      expect(res.wordCount).toBe(7);
      expect(res.hasTargetVocabulary).toBe(true);
    });
  });
});
