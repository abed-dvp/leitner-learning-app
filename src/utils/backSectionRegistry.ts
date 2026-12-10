import type { Flashcard, FlashcardOutput, GrammarData, SimilarWord } from "../types";
import type { Translations } from "../locales/types";
import { resolveCardOutputLanguage } from "./cardLanguage";

export type GeneratableBackSectionKey =
  | "etymology"
  | "perfekt"
  | "grammar"
  | "synonym"
  | "explanation"
  | "similarWords"
  | "secondaryMeaning"
  | "example"
  | "exampleTranslation"
  | "transformedExample";

export const GENERATABLE_BACK_SECTION_KEYS: readonly GeneratableBackSectionKey[] = [
  "etymology",
  "perfekt",
  "grammar",
  "synonym",
  "explanation",
  "similarWords",
  "secondaryMeaning",
  "example",
  "exampleTranslation",
  "transformedExample",
] as const;

export function isGeneratableBackSectionKey(key: string): key is GeneratableBackSectionKey {
  return (GENERATABLE_BACK_SECTION_KEYS as readonly string[]).includes(key);
}

/**
 * Payload returned by the server for a single targeted section generation.
 * Only fields relevant to the requested section are present.
 */
export interface SectionGenerationPatch {
  etymology?: string | null;
  synonym?: string | null;
  noSynonym?: boolean | null;
  explanation?: string;
  secondaryMeaning?: string | null;
  similarWords?: SimilarWord[];
  exampleFull?: string;
  exampleCloze?: string;
  exampleTranslation?: string;
  transformedExample?: string | null;
  transformedExampleTranslation?: string | null;
  grammar?: Partial<GrammarData> & {
    kind?: GrammarData["kind"];
    article?: string | null;
    gender?: string | null;
    plural?: string | null;
    pluralArticle?: string | null;
    pluralUsesUmlaut?: boolean;
    noPlural?: boolean;
    infinitive?: string | null;
    auxiliary?: "haben" | "sein" | null;
    participleII?: string | null;
    usesSeinInPerfect?: boolean;
    separable?: boolean | null;
    comparative?: string | null;
    superlative?: string | null;
    details?: string | null;
  };
}

export interface BackSectionDescriptor {
  key: GeneratableBackSectionKey;
  labelKey: keyof Translations["flashcardLabels"];
  /** True when this section is linguistically applicable to the given flashcard */
  isApplicable: (card: Flashcard | FlashcardOutput) => boolean;
  /** True when this section already has saved/resolved content */
  hasContent: (card: Flashcard | FlashcardOutput) => boolean;
  /** Applies ONLY the generated section patch to a copy of the card without overwriting unrelated fields */
  applyGeneratedPatch: <T extends Flashcard | FlashcardOutput>(
    card: T,
    patch: SectionGenerationPatch
  ) => T;
}

// --- Word-type helpers (respecting existing grammar & partOfSpeech fields) ---

export function isVerbCard(card: Flashcard | FlashcardOutput): boolean {
  if (card.grammar?.kind === "verb") return true;
  if (card.grammar?.kind === "noun" || card.grammar?.kind === "adjective") return false;
  const pos = (card.partOfSpeech || "").trim().toLowerCase();
  if (!pos || pos.includes("adverb")) return false;
  return pos === "verb" || /\bverb/i.test(pos) || pos.endsWith("verb") || pos === "فعل";
}

export function isNounCard(card: Flashcard | FlashcardOutput): boolean {
  if (card.grammar?.kind === "noun") return true;
  if (card.grammar?.kind === "verb" || card.grammar?.kind === "adjective") return false;
  const pos = (card.partOfSpeech || "").trim().toLowerCase();
  if (pos.includes("pronomen") || pos.includes("pronoun")) return false;
  if (
    pos === "noun" ||
    pos.includes("noun") ||
    pos.includes("nomen") ||
    pos.includes("substantiv") ||
    pos === "اسم"
  ) {
    return true;
  }
  const canonical = (card.canonicalForm || card.term || "").trim();
  return /^(der|die|das)\s+\p{Lu}/u.test(canonical);
}

export function isAdjectiveCard(card: Flashcard | FlashcardOutput): boolean {
  if (card.grammar?.kind === "adjective") return true;
  if (card.grammar?.kind === "verb" || card.grammar?.kind === "noun") return false;
  const pos = (card.partOfSpeech || "").trim().toLowerCase();
  return pos.includes("adjektiv") || pos.includes("adjective") || pos === "صفت";
}

export function hasVerbPerfektContent(card: Flashcard | FlashcardOutput): boolean {
  if (!isVerbCard(card)) return false;
  if (card.grammar?.kind !== "verb") return false;
  return Boolean(card.grammar.participleII && card.grammar.participleII.trim().length > 0);
}

export function hasNounPluralResolved(card: Flashcard | FlashcardOutput): boolean {
  if (!isNounCard(card)) return true;
  if (card.grammar?.kind !== "noun") return false;
  const hasPluralStr = Boolean(card.grammar.plural && card.grammar.plural.trim().length > 0);
  const markedNoPlural = Boolean(card.grammar.noPlural);
  return hasPluralStr || markedNoPlural;
}

export function isNoPluralNoun(card: Flashcard | FlashcardOutput): boolean {
  if (!isNounCard(card)) return false;
  if (card.grammar?.kind === "noun" && card.grammar.noPlural === true) {
    return true;
  }
  return false;
}

/**
 * Returns true if the card is eligible for a Perfekt (verb) or Plural (countable noun) example sentence.
 * Excludes practical phrase/sentence cards, other parts of speech (adjectives, adverbs, etc.),
 * and uncountable/Singularetantum nouns (noPlural === true).
 */
export function isTransformedExampleApplicable(card: Flashcard | FlashcardOutput): boolean {
  const pos = (card.partOfSpeech || "").trim().toLowerCase();
  const isSituationPhrase = pos === "عبارت کاربردی" || pos === "جمله کاربردی";
  if (isSituationPhrase) return false;

  // Verbal expressions explicitly modeled with grammar.kind === "verb"
  // (e.g. "rational herangehen", "Bescheid geben", "in Frage stellen")
  // MUST remain eligible for Perfekt transformed examples even if partOfSpeech mentions Wendung/Phrase/Ausdruck.
  if (card.grammar?.kind === "verb") return true;

  const isNonVerbalPhrase =
    pos === "اصطلاح" ||
    pos.includes("phrase") ||
    pos.includes("redemittel") ||
    pos.includes("redewendung") ||
    pos.includes("ausdruck");
  if (isNonVerbalPhrase) return false;

  if (isVerbCard(card)) return true;
  if (isNounCard(card)) {
    return !isNoPluralNoun(card);
  }
  return false;
}

function mergeVerbGrammarPatch<T extends Flashcard | FlashcardOutput>(
  card: T,
  patch: SectionGenerationPatch
): T {
  const g = patch.grammar;
  if (!g) return card;

  const existing = card.grammar?.kind === "verb" ? card.grammar : undefined;
  const aux =
    g.auxiliary === "sein" || g.auxiliary === "haben"
      ? g.auxiliary
      : existing?.auxiliary || "haben";
  const usesSein =
    typeof g.usesSeinInPerfect === "boolean"
      ? g.usesSeinInPerfect
      : aux === "sein";
  const participleII =
    typeof g.participleII === "string" && g.participleII.trim()
      ? g.participleII.trim()
      : existing?.participleII || "";

  if (!participleII) return card;

  const nextGrammar: GrammarData = {
    ...(existing || {}),
    kind: "verb",
    infinitive:
      (typeof g.infinitive === "string" && g.infinitive.trim()) ||
      existing?.infinitive ||
      card.canonicalForm ||
      card.term,
    auxiliary: aux,
    participleII,
    usesSeinInPerfect: usesSein,
    separable:
      typeof g.separable === "boolean"
        ? g.separable
        : existing?.separable ?? false,
    details: existing?.details ?? g.details ?? null,
  };

  return {
    ...card,
    grammar: nextGrammar,
  };
}

function mergeNounGrammarPatch<T extends Flashcard | FlashcardOutput>(
  card: T,
  patch: SectionGenerationPatch
): T {
  const g = patch.grammar;
  if (!g) return card;

  const existing = card.grammar?.kind === "noun" ? card.grammar : undefined;
  const noPlural = Boolean(g.noPlural);
  const pluralVal =
    noPlural
      ? null
      : typeof g.plural === "string" && g.plural.trim()
      ? g.plural.trim()
      : existing?.plural ?? null;

  const articleVal =
    existing?.article ||
    (typeof g.article === "string" && g.article.trim() ? g.article.trim() : null);

  const genderVal =
    existing?.gender ||
    (typeof g.gender === "string" && g.gender.trim()
      ? g.gender.trim()
      : articleVal === "der"
      ? "m"
      : articleVal === "die"
      ? "f"
      : articleVal === "das"
      ? "n"
      : null);

  const nextGrammar: GrammarData = {
    ...(existing || {}),
    kind: "noun",
    article: articleVal,
    gender: genderVal,
    plural: pluralVal,
    pluralArticle: pluralVal ? g.pluralArticle || existing?.pluralArticle || "die" : null,
    pluralUsesUmlaut: pluralVal
      ? Boolean(g.pluralUsesUmlaut ?? existing?.pluralUsesUmlaut ?? false)
      : false,
    noPlural,
    details: existing?.details ?? g.details ?? null,
  };

  return {
    ...card,
    grammar: nextGrammar,
  };
}

function mergeAdjectiveGrammarPatch<T extends Flashcard | FlashcardOutput>(
  card: T,
  patch: SectionGenerationPatch
): T {
  const g = patch.grammar;
  if (!g) return card;

  const existing = card.grammar?.kind === "adjective" ? card.grammar : undefined;
  const nextGrammar: GrammarData = {
    ...(existing || {}),
    kind: "adjective",
    comparative:
      (typeof g.comparative === "string" && g.comparative.trim()) ||
      existing?.comparative ||
      undefined,
    superlative:
      (typeof g.superlative === "string" && g.superlative.trim()) ||
      existing?.superlative ||
      undefined,
    details:
      (typeof g.details === "string" && g.details.trim()) ||
      existing?.details ||
      null,
  };

  return {
    ...card,
    grammar: nextGrammar,
  };
}

/**
 * Reusable declarative registry for all configurable, AI-generatable Back Sections.
 * Any future Back Section can simply register a descriptor here to inherit the
 * universal missing-content Generate UI, loading/error handling, and Firestore sync.
 */
export const BACK_SECTION_REGISTRY: Record<GeneratableBackSectionKey, BackSectionDescriptor> = {
  etymology: {
    key: "etymology",
    labelKey: "etymology",
    isApplicable: () => true,
    hasContent: (card) => Boolean(card.etymology && card.etymology.trim().length > 0),
    applyGeneratedPatch: (card, patch) => {
      if (typeof patch.etymology !== "string" || !patch.etymology.trim()) return card;
      return {
        ...card,
        etymology: patch.etymology.trim(),
      };
    },
  },

  perfekt: {
    key: "perfekt",
    labelKey: "perfekt",
    isApplicable: (card) => isVerbCard(card),
    hasContent: (card) => hasVerbPerfektContent(card),
    applyGeneratedPatch: (card, patch) => {
      if (!isVerbCard(card)) return card;
      return mergeVerbGrammarPatch(card, patch);
    },
  },

  grammar: {
    key: "grammar",
    labelKey: "grammar",
    isApplicable: (card) => isNounCard(card) || isVerbCard(card) || isAdjectiveCard(card),
    hasContent: (card) => {
      if (isNounCard(card)) {
        return hasNounPluralResolved(card);
      }
      if (isVerbCard(card)) {
        return hasVerbPerfektContent(card);
      }
      if (isAdjectiveCard(card)) {
        if (card.grammar?.kind !== "adjective") return false;
        return Boolean(
          (card.grammar.comparative && card.grammar.comparative.trim()) ||
            (card.grammar.superlative && card.grammar.superlative.trim()) ||
            (card.grammar.details && card.grammar.details.trim())
        );
      }
      return true;
    },
    applyGeneratedPatch: (card, patch) => {
      if (isNounCard(card)) {
        return mergeNounGrammarPatch(card, patch);
      }
      if (isVerbCard(card)) {
        return mergeVerbGrammarPatch(card, patch);
      }
      if (isAdjectiveCard(card)) {
        return mergeAdjectiveGrammarPatch(card, patch);
      }
      return card;
    },
  },

  synonym: {
    key: "synonym",
    labelKey: "synonym",
    isApplicable: () => true,
    hasContent: (card) =>
      Boolean(card.synonym && card.synonym.trim().length > 0) || Boolean(card.noSynonym),
    applyGeneratedPatch: (card, patch) => {
      if (patch.noSynonym) {
        return {
          ...card,
          synonym: null,
          noSynonym: true,
        };
      }
      if (typeof patch.synonym === "string" && patch.synonym.trim()) {
        return {
          ...card,
          synonym: patch.synonym.trim(),
          noSynonym: false,
        };
      }
      return card;
    },
  },

  explanation: {
    key: "explanation",
    labelKey: "explanation",
    isApplicable: () => true,
    hasContent: (card) => Boolean(card.explanation && card.explanation.trim().length > 0),
    applyGeneratedPatch: (card, patch) => {
      if (typeof patch.explanation !== "string" || !patch.explanation.trim()) return card;
      return {
        ...card,
        explanation: patch.explanation.trim(),
      };
    },
  },

  similarWords: {
    key: "similarWords",
    labelKey: "similarWords",
    isApplicable: () => true,
    hasContent: (card) => Array.isArray(card.similarWords) && card.similarWords.length > 0,
    applyGeneratedPatch: (card, patch) => {
      if (!Array.isArray(patch.similarWords) || patch.similarWords.length === 0) return card;
      return {
        ...card,
        similarWords: patch.similarWords
          .filter((sw) => sw && sw.word && sw.word.trim())
          .map((sw) => ({
            word: sw.word.trim(),
            difference: (sw.difference || "").trim(),
          })),
      };
    },
  },

  secondaryMeaning: {
    key: "secondaryMeaning",
    labelKey: "secondaryMeaning",
    isApplicable: (card) => resolveCardOutputLanguage(card) !== "en",
    hasContent: (card) =>
      Boolean(card.secondaryMeaning && card.secondaryMeaning.trim().length > 0),
    applyGeneratedPatch: (card, patch) => {
      if (typeof patch.secondaryMeaning !== "string" || !patch.secondaryMeaning.trim()) {
        return card;
      }
      return {
        ...card,
        secondaryMeaning: patch.secondaryMeaning.trim(),
      };
    },
  },

  example: {
    key: "example",
    labelKey: "example",
    isApplicable: () => true,
    hasContent: (card) => Boolean(card.exampleFull && card.exampleFull.trim().length > 0),
    applyGeneratedPatch: (card, patch) => {
      if (typeof patch.exampleFull !== "string" || !patch.exampleFull.trim()) return card;
      const nextExampleFull = patch.exampleFull.trim();
      const exampleChanged = nextExampleFull !== (card.exampleFull || "").trim();
      const hasNewTransformed =
        typeof patch.transformedExample === "string" && patch.transformedExample.trim().length > 0;
      return {
        ...card,
        exampleFull: nextExampleFull,
        exampleCloze:
          typeof patch.exampleCloze === "string" && patch.exampleCloze.trim()
            ? patch.exampleCloze.trim()
            : card.exampleCloze,
        exampleTranslation:
          typeof patch.exampleTranslation === "string" && patch.exampleTranslation.trim()
            ? patch.exampleTranslation.trim()
            : card.exampleTranslation,
        transformedExample: hasNewTransformed
          ? patch.transformedExample!.trim()
          : exampleChanged
          ? null
          : card.transformedExample,
        transformedExampleTranslation: hasNewTransformed
          ? typeof patch.transformedExampleTranslation === "string" &&
            patch.transformedExampleTranslation.trim()
            ? patch.transformedExampleTranslation.trim()
            : null
          : exampleChanged
          ? null
          : card.transformedExampleTranslation,
      };
    },
  },

  exampleTranslation: {
    key: "exampleTranslation",
    labelKey: "exampleTranslation",
    isApplicable: (card) => Boolean(card.exampleFull && card.exampleFull.trim().length > 0),
    hasContent: (card) =>
      Boolean(card.exampleTranslation && card.exampleTranslation.trim().length > 0),
    applyGeneratedPatch: (card, patch) => {
      if (typeof patch.exampleTranslation !== "string" || !patch.exampleTranslation.trim()) {
        return card;
      }
      return {
        ...card,
        exampleTranslation: patch.exampleTranslation.trim(),
      };
    },
  },

  transformedExample: {
    key: "transformedExample",
    labelKey: "transformedExample",
    isApplicable: (card) =>
      isTransformedExampleApplicable(card) &&
      Boolean(card.exampleFull && card.exampleFull.trim().length > 0),
    hasContent: (card) =>
      Boolean(card.transformedExample && card.transformedExample.trim().length > 0),
    applyGeneratedPatch: (card, patch) => {
      if (patch.grammar?.noPlural === true && isNounCard(card)) {
        const withGrammar = mergeNounGrammarPatch(card, patch);
        return {
          ...withGrammar,
          transformedExample: null,
          transformedExampleTranslation: null,
        };
      }
      if (
        typeof patch.transformedExample !== "string" ||
        !patch.transformedExample.trim()
      ) {
        return card;
      }
      return {
        ...card,
        transformedExample: patch.transformedExample.trim(),
        transformedExampleTranslation:
          typeof patch.transformedExampleTranslation === "string" &&
          patch.transformedExampleTranslation.trim()
            ? patch.transformedExampleTranslation.trim()
            : card.transformedExampleTranslation ?? null,
      };
    },
  },
};

/**
 * Evaluates whether a Back Section should show a Generate action on the given card.
 */
export function shouldShowSectionGenerateButton(
  sectionKey: string,
  card: Flashcard | FlashcardOutput,
  isSectionEnabled: boolean
): boolean {
  if (!isSectionEnabled) return false;
  if (!isGeneratableBackSectionKey(sectionKey)) return false;
  const descriptor = BACK_SECTION_REGISTRY[sectionKey];
  return descriptor.isApplicable(card) && !descriptor.hasContent(card);
}
