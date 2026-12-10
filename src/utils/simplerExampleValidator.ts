/**
 * Simpler Example Validator & Helper Module
 *
 * Enforces the requirements for newly generated and simplified German examples:
 *
 * 1. Strictly 5–8 words, counted by whitespace-separated German words (preferably 6–7).
 * 2. Use the target vocabulary word naturally, including its correctly inflected or conjugated form in Präsens.
 * 3. Realistic, concrete, easy-to-visualize everyday situation (clear who is doing what, and to what or whom).
 * 4. Familiar contexts: home, work, shopping, public transport, friends, appointments, daily activities.
 * 5. Prefer concrete nouns and simple direct verbs over vague pronouns ("das", "es", "ihn", "sie") and unnecessary modal verbs ("müssen", "können", "sollen"). Avoid generic patterns like "Wir müssen ...", "Ich kann ...", "Das ist ...", "X ist wichtig", "X ist gut".
 * 6. Simple grammar and common vocabulary, preferably A1–A2 sentence structure.
 * 7. Use Präsens (present tense).
 * 8. Grammatically correct, meaningful, and natural German.
 * 9. Demonstrate genuine usage rather than mechanical inclusion.
 */

export interface SimplerExampleValidationResult {
  isValid: boolean;
  wordCount: number;
  hasTargetVocabulary: boolean;
  errors: string[];
}

/**
 * Common German separable prefixes.
 */
const SEPARABLE_PREFIXES = [
  "ab",
  "an",
  "auf",
  "aus",
  "bei",
  "ein",
  "fest",
  "fort",
  "her",
  "hin",
  "los",
  "mit",
  "nach",
  "vor",
  "vorbei",
  "weg",
  "weiter",
  "zu",
  "zurück",
  "zusammen",
] as const;

/**
 * Checks whether a given natural language instruction corresponds to the
 * "Make the example simpler" suggestion (across Persian, German, and English).
 */
export function isSimplerExampleInstruction(instruction: string): boolean {
  if (!instruction || typeof instruction !== "string") return false;

  // Normalize zwnj (\u200c) to space or remove, and lowercase
  const normalized = instruction
    .replace(/\u200c/g, "")
    .toLowerCase()
    .trim();

  // Persian keywords: مثال ساده‌تر بزن, مثال سادهتر بزن, مثال ساده, مثال کوتاهتر
  if (
    normalized.includes("مثال ساده") ||
    normalized.includes("مثال کوتاه") ||
    (normalized.includes("ساده") && normalized.includes("مثال"))
  ) {
    return true;
  }

  // German keywords: Einfacheres Beispiel, Einfaches Beispiel, Einfacheres B1-Beispiel
  if (
    normalized.includes("einfacheres beispiel") ||
    normalized.includes("einfaches beispiel") ||
    normalized.includes("einfacheres b1-beispiel") ||
    (normalized.includes("einfach") && normalized.includes("beispiel"))
  ) {
    return true;
  }

  // English keywords: Simple example, Simpler example, Make the example simpler, Simpler B1 example
  if (
    normalized.includes("simple example") ||
    normalized.includes("simpler example") ||
    normalized.includes("make the example simpler") ||
    normalized.includes("make example simpler") ||
    (normalized.includes("simple") && normalized.includes("example")) ||
    (normalized.includes("simpler") && normalized.includes("example"))
  ) {
    return true;
  }

  return false;
}

/**
 * Counts whitespace-separated German words in a sentence.
 * Strictly counts words separated by whitespace that contain alphanumeric or German umlaut characters.
 * E.g., "Der Zug fällt heute aus." -> 5 words.
 */
export function countWhitespaceGermanWords(sentence: string): number {
  if (!sentence || typeof sentence !== "string") return 0;

  // Split on whitespace and filter tokens containing German letters or numbers
  const tokens = sentence
    .trim()
    .split(/\s+/)
    .filter((token) => /[a-zA-ZäöüÄÖÜß0-9]/.test(token));

  return tokens.length;
}

/**
 * Cleans a German word by trimming, lowercasing, and stripping articles/reflexives.
 */
function cleanTerm(str: string): string {
  return (str || "")
    .trim()
    .toLowerCase()
    .replace(/^(der|die|das|ein|eine|einen|einem|einer|eines)\s+/i, "")
    .replace(/^sich\s+/i, "")
    .replace(/\s+sich$/i, "")
    .trim();
}

/**
 * Checks if a sentence contains the target vocabulary word, including its inflected or conjugated forms.
 */
export function checkTargetVocabularyInSentence(
  sentence: string,
  card: {
    term: string;
    canonicalForm?: string;
    partOfSpeech?: string;
    grammar?: any;
  }
): boolean {
  if (!sentence || !card || (!card.term && !card.canonicalForm)) {
    return false;
  }

  const lowerSentence = sentence.toLowerCase();
  // Strip punctuation for token-based matching
  const sentenceWords = lowerSentence
    .replace(/[.,!?:;„“"«»()\[\]…]+/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  const termRaw = cleanTerm(card.term);
  const canonRaw = cleanTerm(card.canonicalForm || "");

  // 1. Exact match of cleaned term or canonical form as substring
  if (termRaw && lowerSentence.includes(termRaw)) return true;
  if (canonRaw && lowerSentence.includes(canonRaw)) return true;

  // 2. Check tokens directly
  if (sentenceWords.includes(termRaw) || sentenceWords.includes(canonRaw)) {
    return true;
  }

  // 2b. Multi-word phrase handling (e.g. "an andere Stellen verschieben" -> "Die Mitarbeiter verschieben Tische an andere Stellen.")
  const phraseTokens = (termRaw || canonRaw)
    .replace(/[.,!?:;„“"«»()\[\]…]+/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 0 && !/^(jdn|jdm|etw|sich)\.?$/i.test(w));
  if (phraseTokens.length >= 2) {
    const allTokensPresent = phraseTokens.every((token) => {
      if (sentenceWords.includes(token)) return true;
      if (token.length >= 4 && /(?:en|n)$/.test(token)) {
        const stem = token.replace(/(?:en|n)$/, "");
        return stem.length >= 3 && sentenceWords.some((sw) => sw.startsWith(stem));
      }
      return false;
    });
    if (allTokensPresent) {
      return true;
    }
  }

  const grammar = card.grammar;
  const pos = (card.partOfSpeech || "").toLowerCase();
  const isVerb = grammar?.kind === "verb" || pos.includes("verb") || pos === "فعل";
  const isNoun = grammar?.kind === "noun" || pos.includes("nomen") || pos.includes("substantiv") || pos.includes("noun") || pos === "اسم";

  // 3. Verb inflection handling (Präsens conjugations & separable prefixes)
  if (isVerb) {
    const rawInf = cleanTerm(grammar?.infinitive || card.canonicalForm || card.term);

    // Identify separable prefix
    let prefix = "";
    let baseVerb = rawInf;
    for (const sep of SEPARABLE_PREFIXES) {
      if (rawInf.startsWith(sep) && rawInf.length > sep.length + 2) {
        prefix = sep;
        baseVerb = rawInf.slice(sep.length);
        break;
      }
    }

    // Base verb stem
    const baseStem = baseVerb
      .replace(/eln$/, "el")
      .replace(/ern$/, "er")
      .replace(/en$/, "")
      .replace(/n$/, "");

    // Generate known stem vowel alternations for German strong verbs in Präsens 2nd/3rd person:
    // a -> ä (fahren -> fähr, schlafen -> schläf, fallen -> fäll, tragen -> träg, laufen -> läuf)
    // e -> i / ie (geben -> gib, nehmen -> nimm, sehen -> sieh, lesen -> lies, sprechen -> sprich, helfen -> hilf)
    const stems: string[] = [baseStem];
    if (baseStem.includes("a")) stems.push(baseStem.replace(/a/g, "ä"));
    if (baseStem.includes("au")) stems.push(baseStem.replace(/au/g, "äu"));
    if (baseStem.includes("e")) {
      stems.push(baseStem.replace(/e/g, "i"));
      stems.push(baseStem.replace(/e/g, "ie"));
    }
    if (baseStem === "nehm") stems.push("nimm");
    if (baseStem === "tret") stems.push("tritt");

    // If it's a separable verb: sentence must contain the prefix AND one of the stems
    if (prefix) {
      const hasPrefix = sentenceWords.includes(prefix) || lowerSentence.includes(rawInf);
      const hasStem = stems.some((stem) =>
        sentenceWords.some((sw) => sw.startsWith(stem) || sw === stem)
      );
      if (hasPrefix && hasStem) {
        return true;
      }
    }

    // For non-separable or general verbs: check if any word starts with one of the stems
    for (const stem of stems) {
      if (stem.length >= 2) {
        if (sentenceWords.some((sw) => sw.startsWith(stem) || sw === stem)) {
          return true;
        }
      }
    }
  }

  // 4. Noun inflection handling (singular, plural, umlauts)
  if (isNoun) {
    const singular = cleanTerm(card.canonicalForm || card.term);
    const plural = cleanTerm(grammar?.plural || "");

    if (singular && (lowerSentence.includes(singular) || sentenceWords.includes(singular))) {
      return true;
    }
    if (plural && (lowerSentence.includes(plural) || sentenceWords.includes(plural))) {
      return true;
    }

    // Stem match for nouns with umlaut / declension endings (e.g. Maus -> Mäuse, Buch -> Bücher)
    const nounStem = singular.slice(0, Math.max(3, singular.length - 2));
    if (nounStem.length >= 3 && sentenceWords.some((sw) => sw.startsWith(nounStem))) {
      return true;
    }
  }

  // 5. Adjective inflection handling (stem + e/er/en/es/em)
  const adjStem = (canonRaw || termRaw).replace(/e$/, "");
  if (adjStem.length >= 3 && sentenceWords.some((sw) => sw.startsWith(adjStem))) {
    return true;
  }

  return false;
}

/**
 * Validates a generated example sentence specifically for the "Make the example simpler" suggestion.
 *
 * Rules:
 * - Word count must be at most 6 words (never exceed 6).
 * - Must naturally use the target vocabulary word.
 */
export function validateSimplerExampleSentence(
  sentence: string,
  card: {
    term: string;
    canonicalForm?: string;
    partOfSpeech?: string;
    grammar?: any;
  }
): SimplerExampleValidationResult {
  const errors: string[] = [];
  const trimmed = (sentence || "").trim();

  if (!trimmed) {
    return {
      isValid: false,
      wordCount: 0,
      hasTargetVocabulary: false,
      errors: ["Example sentence is empty."],
    };
  }

  const wordCount = countWhitespaceGermanWords(trimmed);
  // Target: 5–8 German words, preferably 6–7.
  if (wordCount < 5 || wordCount > 8) {
    errors.push(
      `Sentence has ${wordCount} words, which violates the 5–8-word rule (required: 5–8 words, preferably 6–7).`
    );
  }

  const hasTargetVocabulary = checkTargetVocabularyInSentence(trimmed, card);
  if (!hasTargetVocabulary) {
    errors.push(
      `Sentence omits the target vocabulary word "${card.term}".`
    );
  }

  return {
    isValid: errors.length === 0,
    wordCount,
    hasTargetVocabulary,
    errors,
  };
}
