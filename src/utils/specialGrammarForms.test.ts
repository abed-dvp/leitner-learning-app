import { describe, it, expect } from "vitest";
import {
  checkSpecialNounPlural,
  checkSpecialVerbGrammar,
  getSpecialGrammarForm,
} from "./specialGrammarForms";
import type { Flashcard } from "../types";

function createNounCard(term: string, plural: string, pluralUsesUmlaut = false): Flashcard {
  return {
    id: `noun-${term}`,
    learningLanguage: "de",
    explanationLanguage: "fa",
    term,
    canonicalForm: term,
    partOfSpeech: "Nomen",
    primaryMeaning: "معنی",
    exampleFull: "Beispielsatz.",
    exampleCloze: "Beispielsatz.",
    exampleTranslation: "ترجمه مثال",
    grammar: {
      kind: "noun",
      article: "der",
      plural,
      pluralUsesUmlaut,
    },
    similarWords: [],
    explanation: "توضیح",
    templateId: "tpl",
    templateVersion: 1,
    createdAt: "",
    updatedAt: "",
  };
}

function createVerbCard(
  term: string,
  participleII: string,
  auxiliary: "haben" | "sein" = "haben",
  usesSeinInPerfect = false
): Flashcard {
  return {
    id: `verb-${term}`,
    learningLanguage: "de",
    explanationLanguage: "fa",
    term,
    canonicalForm: term,
    partOfSpeech: "Verb",
    primaryMeaning: "معنی",
    exampleFull: "Beispielsatz.",
    exampleCloze: "Beispielsatz.",
    exampleTranslation: "ترجمه مثال",
    grammar: {
      kind: "verb",
      infinitive: term,
      auxiliary,
      participleII,
      usesSeinInPerfect: usesSeinInPerfect || auxiliary === "sein",
    },
    similarWords: [],
    explanation: "توضیح",
    templateId: "tpl",
    templateVersion: 1,
    createdAt: "",
    updatedAt: "",
  };
}

describe("Special Grammar Form Detection", () => {
  describe("Required Validation Test Cases", () => {
    // 1. das Buch → die Bücher (ON)
    it("das Buch → die Bücher => ON (umlaut + -er)", () => {
      const card = createNounCard("das Buch", "die Bücher", true);
      const res = getSpecialGrammarForm(card);
      expect(res.hasSpecialForm).toBe(true);
      expect(res.kind).toBe("special_plural");
    });

    // 2. der Kauf → die Käufe (ON)
    it("der Kauf → die Käufe => ON (umlaut change)", () => {
      const card = createNounCard("der Kauf", "die Käufe", true);
      const res = getSpecialGrammarForm(card);
      expect(res.hasSpecialForm).toBe(true);
      expect(res.kind).toBe("special_plural");
    });

    // 3. die Maus → die Mäuse (ON)
    it("die Maus → die Mäuse => ON (umlaut change)", () => {
      const card = createNounCard("die Maus", "die Mäuse", true);
      const res = getSpecialGrammarForm(card);
      expect(res.hasSpecialForm).toBe(true);
      expect(res.kind).toBe("special_plural");
    });

    // 4. das Auto → die Autos (OFF)
    it("das Auto → die Autos => OFF (regular -s plural)", () => {
      const card = createNounCard("das Auto", "die Autos", false);
      const res = getSpecialGrammarForm(card);
      expect(res.hasSpecialForm).toBe(false);
    });

    // 5. der Tisch → die Tische (OFF)
    it("der Tisch → die Tische => OFF (regular -e plural)", () => {
      const card = createNounCard("der Tisch", "die Tische", false);
      const res = getSpecialGrammarForm(card);
      expect(res.hasSpecialForm).toBe(false);
    });

    // 6. machen → gemacht (haben) (OFF)
    it("machen → gemacht (haben) => OFF (regular weak verb with haben)", () => {
      const card = createVerbCard("machen", "gemacht", "haben");
      const res = getSpecialGrammarForm(card);
      expect(res.hasSpecialForm).toBe(false);
    });

    // 7. besuchen → besucht (haben) (OFF)
    it("besuchen → besucht (haben) => OFF (regular weak inseparable verb with haben)", () => {
      const card = createVerbCard("besuchen", "besucht", "haben");
      const res = getSpecialGrammarForm(card);
      expect(res.hasSpecialForm).toBe(false);
    });

    // 8. studieren → studiert (haben) (OFF)
    it("studieren → studiert (haben) => OFF (regular -ieren verb with haben)", () => {
      const card = createVerbCard("studieren", "studiert", "haben");
      const res = getSpecialGrammarForm(card);
      expect(res.hasSpecialForm).toBe(false);
    });

    // 9. bekommen → bekommen (haben) (ON)
    it("bekommen → bekommen (haben) => ON (strong participle ending in -en)", () => {
      const card = createVerbCard("bekommen", "bekommen", "haben");
      const res = getSpecialGrammarForm(card);
      expect(res.hasSpecialForm).toBe(true);
      expect(res.kind).toBe("irregular_participle");
    });

    // 10. gehen → gegangen (sein) (ON)
    it("gehen → gegangen (sein) => ON (uses sein and irregular participle)", () => {
      const card = createVerbCard("gehen", "gegangen", "sein", true);
      const res = getSpecialGrammarForm(card);
      expect(res.hasSpecialForm).toBe(true);
      expect(res.kind).toBe("sein_perfekt");
    });

    // 11. aufstehen → aufgestanden (sein) (ON)
    it("aufstehen → aufgestanden (sein) => ON (uses sein and irregular participle)", () => {
      const card = createVerbCard("aufstehen", "aufgestanden", "sein", true);
      const res = getSpecialGrammarForm(card);
      expect(res.hasSpecialForm).toBe(true);
      expect(res.kind).toBe("sein_perfekt");
    });
  });

  describe("Additional Edge Cases & Irregular Patterns", () => {
    it("denken → gedacht (haben) => ON (mixed irregular verb)", () => {
      const card = createVerbCard("denken", "gedacht", "haben");
      const res = getSpecialGrammarForm(card);
      expect(res.hasSpecialForm).toBe(true);
      expect(res.kind).toBe("irregular_participle");
    });

    it("schreiben → geschrieben (haben) => ON (irregular Partizip II)", () => {
      const card = createVerbCard("schreiben", "geschrieben", "haben");
      const res = getSpecialGrammarForm(card);
      expect(res.hasSpecialForm).toBe(true);
      expect(res.kind).toBe("irregular_participle");
    });

    it("fahren → ist gefahren => ON (uses sein and irregular participle)", () => {
      const card = createVerbCard("fahren", "gefahren", "sein", true);
      const res = getSpecialGrammarForm(card);
      expect(res.hasSpecialForm).toBe(true);
      expect(res.kind).toBe("sein_perfekt");
    });

    it("aufmachen → aufgemacht (haben) => OFF (regular separable verb)", () => {
      const card = createVerbCard("aufmachen", "aufgemacht", "haben");
      const res = getSpecialGrammarForm(card);
      expect(res.hasSpecialForm).toBe(false);
    });

    it("die Frau → die Frauen => OFF (regular -en plural)", () => {
      const card = createNounCard("die Frau", "die Frauen", false);
      const res = getSpecialGrammarForm(card);
      expect(res.hasSpecialForm).toBe(false);
    });

    it("der Lehrer → die Lehrer => OFF (unchanged plural without umlaut)", () => {
      const card = createNounCard("der Lehrer", "die Lehrer", false);
      const res = getSpecialGrammarForm(card);
      expect(res.hasSpecialForm).toBe(false);
    });

    it("der Vater → die Väter => ON (vowel umlaut without suffix)", () => {
      const card = createNounCard("der Vater", "die Väter", true);
      const res = getSpecialGrammarForm(card);
      expect(res.hasSpecialForm).toBe(true);
      expect(res.kind).toBe("special_plural");
    });

    it("das Kind → die Kinder => ON (-er plural)", () => {
      const card = createNounCard("das Kind", "die Kinder", false);
      const res = getSpecialGrammarForm(card);
      expect(res.hasSpecialForm).toBe(true);
      expect(res.kind).toBe("special_plural");
    });

    it("handles incomplete / missing grammar data gracefully without throwing or false positive", () => {
      const emptyCard: Flashcard = {
        id: "empty",
        learningLanguage: "de",
        explanationLanguage: "fa",
        term: "irgendwas",
        canonicalForm: "irgendwas",
        partOfSpeech: "Andere",
        primaryMeaning: "",
        exampleFull: "",
        exampleCloze: "",
        exampleTranslation: "",
        grammar: { kind: "other" },
        similarWords: [],
        explanation: "",
        templateId: "tpl",
        templateVersion: 1,
        createdAt: "",
        updatedAt: "",
      };
      const res = getSpecialGrammarForm(emptyCard);
      expect(res.hasSpecialForm).toBe(false);
      expect(res.reasons).toEqual([]);
    });

    it("honors manual hasSpecialPlural override when explicitly set to true", () => {
      const card = createNounCard("das Wort", "die Wörter");
      (card.grammar as any).hasSpecialPlural = true;
      const res = getSpecialGrammarForm(card);
      expect(res.hasSpecialForm).toBe(true);
    });

    it("honors manual hasSpecialPlural override when explicitly set to false", () => {
      const card = createNounCard("das Buch", "die Bücher", true);
      (card.grammar as any).hasSpecialPlural = false;
      const res = getSpecialGrammarForm(card);
      expect(res.hasSpecialForm).toBe(false);
    });

    it("honors manual hasIrregularParticiple override", () => {
      const card = createVerbCard("machen", "gemacht", "haben");
      (card.grammar as any).hasIrregularParticiple = true;
      const res = getSpecialGrammarForm(card);
      expect(res.hasSpecialForm).toBe(true);
    });
  });
});
