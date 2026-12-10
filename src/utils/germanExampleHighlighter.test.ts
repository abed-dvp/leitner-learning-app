import { describe, it, expect } from "vitest";
import React from "react";
import { renderToString } from "react-dom/server";
import {
  getHighlightedGermanExampleSegments,
  type HighlightTarget,
} from "./germanExampleHighlighter";
import { HighlightedGermanExample } from "../components/flashcard/HighlightedGermanExample";

function getHighlightedTexts(sentence: string, target: HighlightTarget): string[] {
  const segments = getHighlightedGermanExampleSegments(sentence, target);
  // Invariant: segments always reconstruct the exact original sentence verbatim
  expect(segments.map((s) => s.text).join("")).toBe(sentence);
  return segments.filter((s) => s.highlighted).map((s) => s.text);
}

describe("germanExampleHighlighter", () => {
  describe("simple words", () => {
    it("highlights a simple adjective without punctuation", () => {
      const result = getHighlightedTexts(
        "Rauchen ist für die Lunge schädlich.",
        { term: "schädlich", canonicalForm: "schädlich", partOfSpeech: "Adjektiv" }
      );
      expect(result).toEqual(["schädlich"]);
    });

    it("highlights inflected adjective forms (declensions & comparatives)", () => {
      expect(
        getHighlightedTexts("Das ist eine schädliche Gewohnheit.", {
          term: "schädlich",
          canonicalForm: "schädlich",
          partOfSpeech: "Adjektiv",
          grammar: { kind: "adjective" },
        })
      ).toEqual(["schädliche"]);

      expect(
        getHighlightedTexts("Wir vermeiden schädlichen Rauch in der Wohnung.", {
          term: "schädlich",
          canonicalForm: "schädlich",
          partOfSpeech: "Adjektiv",
          grammar: { kind: "adjective" },
        })
      ).toEqual(["schädlichen"]);

      expect(
        getHighlightedTexts("Das ist ein großes Haus.", {
          term: "groß",
          canonicalForm: "groß",
          partOfSpeech: "Adjektiv",
          grammar: { kind: "adjective", comparative: "größer", superlative: "am größten" },
        })
      ).toEqual(["großes"]);
    });

    it("highlights nouns with stripped articles, plural forms, and umlauts", () => {
      expect(
        getHighlightedTexts("Diese neuen Herausforderungen sind schwer.", {
          term: "Herausforderung",
          canonicalForm: "die Herausforderung",
          partOfSpeech: "Nomen",
          grammar: { kind: "noun", article: "die", plural: "die Herausforderungen" },
        })
      ).toEqual(["Herausforderungen"]);

      expect(
        getHighlightedTexts("Ich kaufe frische Äpfel auf dem Markt.", {
          term: "Apfel",
          canonicalForm: "der Apfel",
          partOfSpeech: "Nomen",
          grammar: { kind: "noun", article: "der", plural: "Äpfel" },
        })
      ).toEqual(["Äpfel"]);
    });

    it("handles German umlauts and ß with strict Unicode word boundaries", () => {
      expect(
        getHighlightedTexts("Außerdem öffnet die Bäckerei früh.", {
          term: "außerdem",
          canonicalForm: "außerdem",
          partOfSpeech: "Adverb",
        })
      ).toEqual(["Außerdem"]);

      expect(
        getHighlightedTexts("Die Straßen sind heute sehr glatt.", {
          term: "die Straße",
          canonicalForm: "die Straße",
          partOfSpeech: "Nomen",
          grammar: { kind: "noun", article: "die", plural: "Straßen" },
        })
      ).toEqual(["Straßen"]);
    });

    it("never matches unrelated substrings inside other words", () => {
      expect(
        getHighlightedTexts("Wir halten den Termin ein.", {
          term: "alt",
          canonicalForm: "alt",
          partOfSpeech: "Adjektiv",
          grammar: { kind: "adjective" },
        })
      ).toEqual([]);

      expect(
        getHighlightedTexts("Der Mann kann gut kochen.", {
          term: "an",
          canonicalForm: "an",
          partOfSpeech: "Präposition",
        })
      ).toEqual([]);
    });
  });

  describe("separable verbs", () => {
    it("highlights both verb stem and separated prefix for 'darstellen'", () => {
      expect(
        getHighlightedTexts("Er stellt das Problem klar dar.", {
          term: "darstellen",
          canonicalForm: "darstellen",
          partOfSpeech: "Verb",
          grammar: { kind: "verb", infinitive: "darstellen", separable: true, participleII: "dargestellt" },
        })
      ).toEqual(["stellt", "dar"]);
    });

    it("highlights both parts for 'ankommen' and avoids unrelated prepositions", () => {
      expect(
        getHighlightedTexts("Der Zug kommt pünktlich an.", {
          term: "ankommen",
          canonicalForm: "ankommen",
          partOfSpeech: "Verb",
          grammar: { kind: "verb", infinitive: "ankommen", separable: true, participleII: "angekommen" },
        })
      ).toEqual(["kommt", "an"]);

      // Preposition "an" before "der Station" must NOT be highlighted; only clause-final "an"
      expect(
        getHighlightedTexts("Der Zug kommt an der Station pünktlich an.", {
          term: "ankommen",
          canonicalForm: "ankommen",
          partOfSpeech: "Verb",
          grammar: { kind: "verb", infinitive: "ankommen", separable: true, participleII: "angekommen" },
        })
      ).toEqual(["kommt", "an"]);

      const segments = getHighlightedGermanExampleSegments(
        "Der Zug kommt an der Station pünktlich an.",
        {
          term: "ankommen",
          canonicalForm: "ankommen",
          partOfSpeech: "Verb",
          grammar: { kind: "verb", infinitive: "ankommen", separable: true, participleII: "angekommen" },
        }
      );
      // Verify " an der Station pünktlich " stays unhighlighted
      expect(segments.some((s) => !s.highlighted && s.text.includes("an der Station"))).toBe(true);
    });

    it("highlights both parts for 'aufstehen' in Präsens and Imperativ", () => {
      expect(
        getHighlightedTexts("Ich stehe jeden Tag früh auf.", {
          term: "aufstehen",
          canonicalForm: "aufstehen",
          partOfSpeech: "Verb",
          grammar: { kind: "verb", infinitive: "aufstehen", separable: true, participleII: "aufgestanden" },
        })
      ).toEqual(["stehe", "auf"]);

      expect(
        getHighlightedTexts("Steh bitte früh auf!", {
          term: "aufstehen",
          canonicalForm: "aufstehen",
          partOfSpeech: "Verb",
          grammar: { kind: "verb", infinitive: "aufstehen", separable: true, participleII: "aufgestanden" },
        })
      ).toEqual(["Steh", "auf"]);
    });

    it("highlights strong stem-changing separable verbs ('ausfallen', 'aufgeben', 'fernsehen', 'teilnehmen', 'entgegenkommen')", () => {
      expect(
        getHighlightedTexts("Der Unterricht fällt heute leider aus.", {
          term: "ausfallen",
          canonicalForm: "ausfallen",
          partOfSpeech: "Verb",
          grammar: { kind: "verb", infinitive: "ausfallen", separable: true, participleII: "ausgefallen" },
        })
      ).toEqual(["fällt", "aus"]);

      expect(
        getHighlightedTexts("Gib bitte nicht so schnell auf!", {
          term: "aufgeben",
          canonicalForm: "aufgeben",
          partOfSpeech: "Verb",
          grammar: { kind: "verb", infinitive: "aufgeben", separable: true, participleII: "aufgegeben" },
        })
      ).toEqual(["Gib", "auf"]);

      expect(
        getHighlightedTexts("Abends sieht mein Vater gern fern.", {
          term: "fernsehen",
          canonicalForm: "fernsehen",
          partOfSpeech: "Verb",
          grammar: { kind: "verb", infinitive: "fernsehen", separable: true, participleII: "ferngesehen" },
        })
      ).toEqual(["sieht", "fern"]);

      expect(
        getHighlightedTexts("Er nimmt an dem Kurs teil.", {
          term: "teilnehmen",
          canonicalForm: "teilnehmen",
          partOfSpeech: "Verb",
          grammar: { kind: "verb", infinitive: "teilnehmen", separable: true, participleII: "teilgenommen" },
        })
      ).toEqual(["nimmt", "teil"]);

      expect(
        getHighlightedTexts("Der Verkäufer kommt mir beim Preis gerne entgegen.", {
          term: "entgegenkommen",
          canonicalForm: "entgegenkommen",
          partOfSpeech: "Verb",
          grammar: { kind: "verb", infinitive: "entgegenkommen", separable: true, participleII: "entgegengekommen" },
        })
      ).toEqual(["kommt", "entgegen"]);
    });

    it("highlights unseparated infinitive, zu-infinitive, subordinate verb, and Partizip II without over-highlighting prepositions", () => {
      const target: HighlightTarget = {
        term: "darstellen",
        canonicalForm: "darstellen",
        partOfSpeech: "Verb",
        grammar: { kind: "verb", infinitive: "darstellen", separable: true, participleII: "dargestellt" },
      };

      expect(getHighlightedTexts("Er will das Problem klar darstellen.", target)).toEqual(["darstellen"]);
      expect(getHighlightedTexts("Er hat das Problem klar dargestellt.", target)).toEqual(["dargestellt"]);
      expect(getHighlightedTexts("Es ist wichtig, das Problem klar darzustellen.", target)).toEqual(["darzustellen"]);
      expect(getHighlightedTexts("Ich sehe, wie er das Problem klar darstellt.", target)).toEqual(["darstellt"]);

      // Unrelated preposition "an" must NOT be highlighted when verb appears unseparated
      expect(
        getHighlightedTexts("Ich warte an der Tür, bis der Zug ankommt.", {
          term: "ankommen",
          canonicalForm: "ankommen",
          partOfSpeech: "Verb",
          grammar: { kind: "verb", infinitive: "ankommen", separable: true, participleII: "angekommen" },
        })
      ).toEqual(["ankommt"]);
    });

    it("highlights multiple separated occurrences across two clauses", () => {
      expect(
        getHighlightedTexts("Er steht früh auf und sie steht spät auf.", {
          term: "aufstehen",
          canonicalForm: "aufstehen",
          partOfSpeech: "Verb",
          grammar: { kind: "verb", infinitive: "aufstehen", separable: true },
        })
      ).toEqual(["steht", "auf", "steht", "auf"]);
    });

    it("respects inseparable flag on dual-use prefixes and detects separable dual-use verbs", () => {
      // Inseparable: umarmen
      expect(
        getHighlightedTexts("Sie umarmt ihre Mutter um acht Uhr.", {
          term: "umarmen",
          canonicalForm: "umarmen",
          partOfSpeech: "Verb",
          grammar: { kind: "verb", infinitive: "umarmen", separable: false, participleII: "umarmt" },
        })
      ).toEqual(["umarmt"]);

      // Separable: umziehen
      expect(
        getHighlightedTexts("Nächsten Monat zieht Anna nach Berlin um.", {
          term: "umziehen",
          canonicalForm: "umziehen",
          partOfSpeech: "Verb",
          grammar: { kind: "verb", infinitive: "umziehen", separable: true, participleII: "umgezogen" },
        })
      ).toEqual(["zieht", "um"]);
    });
  });

  describe("inseparable & irregular verbs", () => {
    it("highlights conjugated forms of strong and inseparable-prefixed verbs", () => {
      expect(
        getHighlightedTexts("Mein Bruder fährt mit dem Fahrrad zur Arbeit.", {
          term: "fahren",
          canonicalForm: "fahren",
          partOfSpeech: "Verb",
          grammar: { kind: "verb", infinitive: "fahren", participleII: "gefahren" },
        })
      ).toEqual(["fährt"]);

      expect(
        getHighlightedTexts("Er verlässt das Büro um fünf Uhr.", {
          term: "verlassen",
          canonicalForm: "verlassen",
          partOfSpeech: "Verb",
          grammar: { kind: "verb", infinitive: "verlassen", separable: false, participleII: "verlassen" },
        })
      ).toEqual(["verlässt"]);

      expect(
        getHighlightedTexts("Der Kellner empfiehlt die frische Suppe.", {
          term: "empfehlen",
          canonicalForm: "empfehlen",
          partOfSpeech: "Verb",
          grammar: { kind: "verb", infinitive: "empfehlen", separable: false, participleII: "empfohlen" },
        })
      ).toEqual(["empfiehlt"]);
    });
  });

  describe("reflexive verbs and multi-word expressions", () => {
    it("highlights reflexive verb and reflexive pronoun", () => {
      expect(
        getHighlightedTexts("Ich entscheide mich für das blaue Hemd.", {
          term: "sich entscheiden",
          canonicalForm: "sich entscheiden",
          partOfSpeech: "Verb",
          grammar: { kind: "verb", infinitive: "entscheiden", separable: false },
        })
      ).toEqual(["entscheide", "mich"]);

      expect(
        getHighlightedTexts("Er regt sich über den Stau auf.", {
          term: "sich aufregen",
          canonicalForm: "sich aufregen",
          partOfSpeech: "Verb",
          grammar: { kind: "verb", infinitive: "aufregen", separable: true },
        })
      ).toEqual(["regt", "sich", "auf"]);
    });

    it("highlights idioms and multi-word expressions", () => {
      expect(
        getHighlightedTexts("Die Antwort auf die Frage liegt auf der Hand.", {
          term: "auf der Hand liegen",
          canonicalForm: "auf der Hand liegen",
          partOfSpeech: "Redewendung",
        })
      ).toEqual(["liegt", "auf", "der", "Hand"]);

      expect(
        getHighlightedTexts("Der Raum steht allen Gästen zur Verfügung.", {
          term: "zur Verfügung stehen",
          canonicalForm: "zur Verfügung stehen",
          partOfSpeech: "Ausdruck",
        })
      ).toEqual(["steht", "zur", "Verfügung"]);

      expect(
        getHighlightedTexts("Ich komme auf jeden Fall zur Feier.", {
          term: "auf jeden Fall",
          canonicalForm: "auf jeden Fall",
          partOfSpeech: "Ausdruck",
        })
      ).toEqual(["auf", "jeden", "Fall"]);
    });
  });

  describe("edge cases & fallback", () => {
    it("renders sentence normally without highlighting when target is not found", () => {
      const sentence = "Das Wetter ist heute angenehm warm.";
      const segments = getHighlightedGermanExampleSegments(sentence, {
        term: "unmöglich",
        canonicalForm: "unmöglich",
        partOfSpeech: "Adjektiv",
      });
      expect(segments).toEqual([{ text: sentence, highlighted: false }]);
    });

    it("preserves exact punctuation and spacing when rendering HighlightedGermanExample component", () => {
      const html = renderToString(
        React.createElement(HighlightedGermanExample, {
          sentence: "Er stellt das Problem klar dar.",
          target: {
            term: "darstellen",
            canonicalForm: "darstellen",
            partOfSpeech: "Verb",
            grammar: { kind: "verb", infinitive: "darstellen", separable: true },
          },
        })
      );

      expect(html).toBe(
        'Er <span data-target-highlight="true" class="text-example-highlight">stellt</span> das Problem klar <span data-target-highlight="true" class="text-example-highlight">dar</span>.'
      );
      expect(html.replace(/<[^>]+>/g, "")).toBe("Er stellt das Problem klar dar.");
    });
  });

  describe("Perfekt 'sein' auxiliary highlighting", () => {
    const getAuxAndTarget = (sentence: string, target: HighlightTarget) => {
      const segments = getHighlightedGermanExampleSegments(sentence, target, {
        highlightSeinAuxiliary: true,
      });
      expect(segments.map((s) => s.text).join("")).toBe(sentence);
      return {
        aux: segments.filter((s) => s.auxiliaryHighlighted).map((s) => s.text),
        target: segments.filter((s) => s.highlighted).map((s) => s.text),
      };
    };

    it("highlights 'sind' in yellow and 'rational'/'herangegangen' in teal for 'Wir sind rational an Probleme herangegangen.'", () => {
      const target: HighlightTarget = {
        term: "rational herangehen",
        canonicalForm: "rational herangehen",
        partOfSpeech: "Verbphrase",
        grammar: {
          kind: "verb",
          infinitive: "herangehen",
          auxiliary: "sein",
          participleII: "herangegangen",
          usesSeinInPerfect: true,
          separable: true,
        },
      };
      const sentence = "Wir sind rational an Probleme herangegangen.";
      expect(getAuxAndTarget(sentence, target)).toEqual({
        aux: ["sind"],
        target: ["rational", "herangegangen"],
      });

      const html = renderToString(
        React.createElement(HighlightedGermanExample, {
          sentence,
          target,
          highlightPerfektAuxiliary: true,
        })
      );
      expect(html).toContain(
        '<span data-aux-highlight="true" class="text-example-aux-highlight">sind</span>'
      );
      expect(html).toContain(
        '<span data-target-highlight="true" class="text-example-highlight">herangegangen</span>'
      );
      expect(html.replace(/<[^>]+>/g, "")).toBe(sentence);
    });

    it("keeps 'haben' unhighlighted and target in teal for 'Ich habe die Rechnung bezahlt.'", () => {
      const target: HighlightTarget = {
        term: "bezahlen",
        canonicalForm: "bezahlen",
        partOfSpeech: "Verb",
        grammar: {
          kind: "verb",
          infinitive: "bezahlen",
          auxiliary: "haben",
          participleII: "bezahlt",
          usesSeinInPerfect: false,
          separable: false,
        },
      };
      expect(getAuxAndTarget("Ich habe die Rechnung bezahlt.", target)).toEqual({
        aux: [],
        target: ["bezahlt"],
      });
    });

    it("handles all conjugated 'sein' forms (bin, bist, ist, sind, seid) in main, question, and subordinate clauses", () => {
      const kommenTarget: HighlightTarget = {
        term: "ankommen",
        canonicalForm: "ankommen",
        partOfSpeech: "Verb",
        grammar: {
          kind: "verb",
          infinitive: "ankommen",
          auxiliary: "sein",
          participleII: "angekommen",
          usesSeinInPerfect: true,
          separable: true,
        },
      };

      expect(getAuxAndTarget("Ich bin gestern spät angekommen.", kommenTarget)).toEqual({
        aux: ["bin"],
        target: ["angekommen"],
      });
      expect(getAuxAndTarget("Du bist pünktlich angekommen.", kommenTarget)).toEqual({
        aux: ["bist"],
        target: ["angekommen"],
      });
      expect(getAuxAndTarget("Ist der Zug schon angekommen?", kommenTarget)).toEqual({
        aux: ["Ist"],
        target: ["angekommen"],
      });
      expect(getAuxAndTarget("Ihr seid sicher angekommen.", kommenTarget)).toEqual({
        aux: ["seid"],
        target: ["angekommen"],
      });
      expect(
        getAuxAndTarget("Ich weiß, dass der Zug pünktlich angekommen ist.", kommenTarget)
      ).toEqual({
        aux: ["ist"],
        target: ["angekommen"],
      });
    });

    it("handles modal-verb Perfekt constructions using haben without highlighting copula 'ist'", () => {
      const target: HighlightTarget = {
        term: "rational herangehen",
        canonicalForm: "rational herangehen",
        partOfSpeech: "Verbphrase",
        grammar: {
          kind: "verb",
          infinitive: "herangehen",
          auxiliary: "sein",
          participleII: "herangegangen",
          usesSeinInPerfect: true,
          separable: true,
        },
      };

      expect(getAuxAndTarget("Wir haben jetzt rational herangehen müssen.", target)).toEqual({
        aux: [],
        target: ["rational", "herangehen"],
      });

      expect(
        getAuxAndTarget(
          "Wir haben rational herangehen müssen, weil das Problem groß ist.",
          target
        )
      ).toEqual({
        aux: [],
        target: ["rational", "herangehen"],
      });
    });

    it("does NOT blindly highlight copula 'ist', Zustandspassiv, or noun plural examples", () => {
      const gehenTarget: HighlightTarget = {
        term: "gehen",
        canonicalForm: "gehen",
        partOfSpeech: "Verb",
        grammar: {
          kind: "verb",
          infinitive: "gehen",
          auxiliary: "sein",
          participleII: "gegangen",
          usesSeinInPerfect: true,
          separable: false,
        },
      };

      // Copula "ist" in first clause, Perfekt "ist" in second clause -> only second "ist"
      expect(
        getAuxAndTarget("Er ist müde, weil er weit gegangen ist.", gehenTarget)
      ).toEqual({
        aux: ["ist"],
        target: ["gegangen"],
      });
      const segments = getHighlightedGermanExampleSegments(
        "Er ist müde, weil er weit gegangen ist.",
        gehenTarget,
        { highlightSeinAuxiliary: true }
      );
      expect(segments[0].text).toBe("Er ist müde, weil er weit ");
      expect(segments[0].auxiliaryHighlighted).toBeFalsy();

      // Coordinated phrase with "und" keeps single Perfekt auxiliary highlighted
      expect(
        getAuxAndTarget("Wir sind durch den Park und über die Brücke gegangen.", gehenTarget)
      ).toEqual({
        aux: ["sind"],
        target: ["gegangen"],
      });

      // Coordinated two-clause sentence with finite "hat": copula "ist" is NOT highlighted
      expect(
        getAuxAndTarget("Er ist oft krank und hat heute gefehlt.", {
          term: "fehlen",
          canonicalForm: "fehlen",
          partOfSpeech: "Verb",
          grammar: {
            kind: "verb",
            infinitive: "fehlen",
            auxiliary: "haben",
            participleII: "gefehlt",
            usesSeinInPerfect: false,
          },
        })
      ).toEqual({
        aux: [],
        target: ["gefehlt"],
      });

      // Zustandspassiv on haben verb must NOT highlight "ist", while Vorgangspassiv Perfekt ("worden") DOES
      const bezahlenTarget: HighlightTarget = {
        term: "bezahlen",
        canonicalForm: "bezahlen",
        partOfSpeech: "Verb",
        grammar: {
          kind: "verb",
          infinitive: "bezahlen",
          auxiliary: "haben",
          participleII: "bezahlt",
          usesSeinInPerfect: false,
        },
      };
      expect(getAuxAndTarget("Die Rechnung ist schon bezahlt.", bezahlenTarget)).toEqual({
        aux: [],
        target: ["bezahlt"],
      });
      expect(getAuxAndTarget("Die Rechnung ist heute bezahlt worden.", bezahlenTarget)).toEqual({
        aux: ["ist"],
        target: ["bezahlt"],
      });

      // Noun plural example must NOT highlight "sind"
      expect(
        getAuxAndTarget("Die Blumen sind heute sehr schön.", {
          term: "Blume",
          canonicalForm: "die Blume",
          partOfSpeech: "Nomen",
          grammar: { kind: "noun", article: "die", plural: "Blumen" },
        })
      ).toEqual({
        aux: [],
        target: ["Blumen"],
      });
    });

    it("highlights 'bin' as yellow auxiliary and 'gewesen' as teal target when target verb is 'sein'", () => {
      const seinTarget: HighlightTarget = {
        term: "sein",
        canonicalForm: "sein",
        partOfSpeech: "Verb",
        grammar: {
          kind: "verb",
          infinitive: "sein",
          auxiliary: "sein",
          participleII: "gewesen",
          usesSeinInPerfect: true,
        },
      };

      expect(getAuxAndTarget("Ich bin gestern zu Hause gewesen.", seinTarget)).toEqual({
        aux: ["bin"],
        target: ["gewesen"],
      });
    });
  });
});
