import {
  getSessionLanguageOverride,
  getSessionOutputLanguageOverride,
} from "./urlLanguage";

export type FlashcardOutputLanguage = "fa" | "en";
export type SupportedTTSLanguage = "de" | "fa" | "en";

const PERSIAN_SCRIPT_REGEX = /[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
const LATIN_LETTER_REGEX = /[A-Za-z]/;

export function isFlashcardOutputLanguage(
  value: unknown
): value is FlashcardOutputLanguage {
  return value === "fa" || value === "en";
}

/**
 * Normalizes any output-language representation ("fa", "Persian", "en", "English", "en-US", etc.)
 * into one of the two supported flashcard output languages: "fa" (default) or "en".
 */
export function normalizeOutputLanguage(
  value?: unknown
): FlashcardOutputLanguage {
  if (typeof value !== "string") return "fa";
  const cleaned = value.trim().toLowerCase();
  if (
    cleaned === "en" ||
    cleaned.startsWith("en-") ||
    cleaned.startsWith("en_") ||
    cleaned === "english" ||
    cleaned === "انگلیسی"
  ) {
    return "en";
  }
  return "fa";
}

export function getOutputLanguagePromptName(
  lang: FlashcardOutputLanguage
): "Persian" | "English" {
  return lang === "en" ? "English" : "Persian";
}

export interface OutputLanguageAwareCard {
  outputLanguage?: FlashcardOutputLanguage | string | null;
  explanationLanguage?: string | null;
  primaryMeaning?: string | null;
  exampleTranslation?: string | null;
  explanation?: string | null;
}

/**
 * Resolves the authoritative output language of a single flashcard.
 *
 * Priority:
 * 1. Explicit per-card `outputLanguage` ("fa" | "en")
 * 2. Explicit `explanationLanguage` ("en"/"English" -> "en", "fa"/"Persian" -> "fa")
 * 3. Legacy card content heuristic (only classifies as "en" when there is NO Persian script
 *    and English Latin text is present across meaning + translation/explanation)
 * 4. Default to "fa" to preserve all legacy Persian cards safely.
 */
export function resolveCardOutputLanguage(
  card?: OutputLanguageAwareCard | null
): FlashcardOutputLanguage {
  if (!card) return "fa";

  if (isFlashcardOutputLanguage(card.outputLanguage)) {
    return card.outputLanguage;
  }
  if (typeof card.outputLanguage === "string" && card.outputLanguage.trim()) {
    return normalizeOutputLanguage(card.outputLanguage);
  }

  if (
    typeof card.explanationLanguage === "string" &&
    card.explanationLanguage.trim()
  ) {
    const exp = card.explanationLanguage.trim().toLowerCase();
    if (
      exp === "en" ||
      exp.startsWith("en-") ||
      exp.startsWith("en_") ||
      exp === "english" ||
      exp === "انگلیسی"
    ) {
      return "en";
    }
    if (
      exp === "fa" ||
      exp.startsWith("fa-") ||
      exp.startsWith("fa_") ||
      exp === "persian" ||
      exp === "farsi" ||
      exp === "فارسی"
    ) {
      return "fa";
    }
  }

  // Legacy card without explicit metadata: inspect content carefully
  const fields = [
    card.primaryMeaning || "",
    card.exampleTranslation || "",
    card.explanation || "",
  ]
    .map((s) => s.trim())
    .filter(Boolean);

  if (fields.length === 0) {
    return "fa";
  }

  if (fields.some((text) => PERSIAN_SCRIPT_REGEX.test(text))) {
    return "fa";
  }

  const latinFieldCount = fields.filter((text) =>
    LATIN_LETTER_REGEX.test(text)
  ).length;
  if (latinFieldCount >= 2) {
    return "en";
  }

  return "fa";
}

/**
 * Resolves the global preference used ONLY for newly generated flashcards.
 * Respects an active session-scoped URL language override (e.g. `?lang=en`)
 * without overwriting the account's persisted Firestore settings.
 */
export function resolveGlobalOutputLanguage(
  settings?: {
    languages?: {
      flashcardOutputLanguage?: FlashcardOutputLanguage | string | null;
      explanationLanguage?: string | null;
    } | null;
  } | null
): FlashcardOutputLanguage {
  const explicitOutputOverride = getSessionOutputLanguageOverride();
  if (explicitOutputOverride) {
    return explicitOutputOverride;
  }
  const sessionOverride = getSessionLanguageOverride();
  if (sessionOverride) {
    return sessionOverride;
  }
  const configured = settings?.languages?.flashcardOutputLanguage;
  if (typeof configured === "string" && configured.trim()) {
    return normalizeOutputLanguage(configured);
  }
  const fallbackExp = settings?.languages?.explanationLanguage;
  if (typeof fallbackExp === "string" && fallbackExp.trim()) {
    return normalizeOutputLanguage(fallbackExp);
  }
  return "fa";
}

export function isCardOutputRTL(
  cardOrLang?: FlashcardOutputLanguage | OutputLanguageAwareCard | null
): boolean {
  if (typeof cardOrLang === "string") {
    return normalizeOutputLanguage(cardOrLang) === "fa";
  }
  return resolveCardOutputLanguage(cardOrLang) === "fa";
}

/**
 * Normalizes a requested TTS language into one of the supported TTS lanes: "de" | "fa" | "en".
 * Never routes English text to Persian voice or Persian text to English/German voice.
 */
export function normalizeTTSLanguage(
  language?: string | null,
  text?: string | null
): SupportedTTSLanguage {
  const rawLang = (language || "").trim().toLowerCase();
  const hasPersian = Boolean(text && PERSIAN_SCRIPT_REGEX.test(text));
  const hasLatin = Boolean(text && LATIN_LETTER_REGEX.test(text));

  if (
    rawLang === "en" ||
    rawLang.startsWith("en-") ||
    rawLang.startsWith("en_") ||
    rawLang.includes("english") ||
    rawLang.includes("انگلیسی")
  ) {
    return hasPersian && !hasLatin ? "fa" : "en";
  }

  if (
    rawLang === "fa" ||
    rawLang.startsWith("fa-") ||
    rawLang.startsWith("fa_") ||
    rawLang.includes("persian") ||
    rawLang.includes("farsi") ||
    rawLang.includes("فارسی")
  ) {
    return "fa";
  }

  if (
    rawLang === "de" ||
    rawLang.startsWith("de-") ||
    rawLang.startsWith("de_") ||
    rawLang.includes("german") ||
    rawLang.includes("deutsch") ||
    rawLang.includes("آلمانی")
  ) {
    return hasPersian && !hasLatin ? "fa" : "de";
  }

  return hasPersian ? "fa" : "de";
}

/**
 * Returns true if two meaning strings are effectively duplicates (ignoring case/whitespace/punctuation).
 */
export function areEquivalentMeanings(
  a?: string | null,
  b?: string | null
): boolean {
  if (!a || !b) return false;
  const norm = (s: string) =>
    s
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .replace(/\s+/g, " ")
      .trim();
  const na = norm(a);
  const nb = norm(b);
  return Boolean(na && nb && na === nb);
}
