import type { FlashcardOutput } from "../types";
import { isPrateritumForm, resolveVerbMorphology } from "./grammarAuditEngine";
import {
  countWhitespaceGermanWords,
  checkTargetVocabularyInSentence,
} from "./simplerExampleValidator";
export * from "./simplerExampleValidator";

export interface SemanticValidationError {
  field: keyof FlashcardOutput | "exampleCloze" | "grammar" | "similarWords" | "synonym";
  message: string;
}

export interface SemanticValidationResult {
  isValid: boolean;
  errors: SemanticValidationError[];
}

/**
 * Normalizes cloze tokens in a sentence to the standard single ellipsis character '…'.
 * Handles '...', '[...]', '___', '{{...}}', '[blank]', etc.
 */
export function normalizeClozeString(clozeStr: string): string {
  if (!clozeStr) return "";
  return clozeStr
    .replace(/\{\{c\d+::(.*?)\}\}/gi, "…")
    .replace(/\{\{(.*?)\}\}/g, "…")
    .replace(/\[\s*\.{3,}\s*\]/g, "…")
    .replace(/\[\s*…\s*\]/g, "…")
    .replace(/\(\s*\.{3,}\s*\)/g, "…")
    .replace(/\(\s*…\s*\)/g, "…")
    .replace(/\[\s*_{1,}\s*\]/g, "…")
    .replace(/\(\s*_{1,}\s*\)/g, "…")
    .replace(/\[\s*(blank|gap|hole)\s*\]/gi, "…")
    .replace(/_{2,}/g, "…")
    .replace(/\.{3,}/g, "…")
    .replace(/…+/g, "…")
    .trim();
}

/**
 * Extracts the actual hidden word or phrase targeted by the cloze gap in a sentence.
 * Accurately extracts inflected verbs, particles, nouns with umlauts, and multi-word expressions.
 */
export function extractClozeTarget(card: {
  exampleCloze?: string;
  exampleFull?: string;
  term?: string;
  canonicalForm?: string;
}): string {
  const cloze = normalizeClozeString(card.exampleCloze || "");
  const full = (card.exampleFull || "").trim();
  const term = (card.term || "").trim();
  const canon = (card.canonicalForm || "")
    .replace(/^(der|die|das|ein|eine|einen|einem|einer|eines)\s+/i, "")
    .trim();

  if (cloze.includes("…") && full) {
    const parts = cloze.split("…");
    const prefixRaw = parts[0];
    const suffixRaw = parts.slice(1).join("…");

    let startIndex = -1;
    const prefixTrim = prefixRaw.trim();
    if (prefixTrim.length === 0) {
      startIndex = 0;
    } else {
      const idx = full.indexOf(prefixTrim);
      if (idx !== -1) {
        startIndex = idx + prefixTrim.length;
      } else {
        const lowerFull = full.toLowerCase();
        const lowerPref = prefixTrim.toLowerCase();
        const lIdx = lowerFull.indexOf(lowerPref);
        if (lIdx !== -1) {
          startIndex = lIdx + prefixTrim.length;
        } else {
          // Match the last words of prefix to recover from minor whitespace variation
          const pWords = prefixTrim.split(/\s+/).filter(Boolean);
          for (let w = Math.min(2, pWords.length); w >= 1; w--) {
            const lastWords = pWords.slice(-w).join(" ");
            const subIdx = full.indexOf(lastWords);
            if (subIdx !== -1) {
              startIndex = subIdx + lastWords.length;
              break;
            }
          }
        }
      }
    }

    if (startIndex !== -1) {
      while (startIndex < full.length && /\s/.test(full[startIndex])) {
        startIndex++;
      }

      let endIndex = -1;
      const suffixTrim = suffixRaw.trim();
      if (suffixTrim.length === 0) {
        endIndex = full.length;
      } else {
        const sIdx = full.indexOf(suffixTrim, startIndex);
        if (sIdx !== -1) {
          endIndex = sIdx;
        } else {
          // Match the first word of suffix
          const suffixWordMatch = suffixTrim.match(/[a-zA-ZäöüßÄÖÜ0-9]+/);
          if (suffixWordMatch) {
            const firstWord = suffixWordMatch[0];
            const wIdx = full.indexOf(firstWord, startIndex);
            if (wIdx !== -1) {
              let e = wIdx;
              while (e > startIndex && /[\s.,!?;:«»"'\`]/.test(full[e - 1])) {
                e--;
              }
              endIndex = e;
            }
          }
        }
      }

      if (endIndex > startIndex) {
        let extracted = full.substring(startIndex, endIndex).trim();
        extracted = extracted.replace(/^[.,!?;:«»"'\`]+|[.,!?;:«»"'\`]+$/g, "").trim();
        if (extracted.length > 0) {
          return extracted;
        }
      }
    }
  }

  // Fallbacks if extraction could not resolve
  if (term) return term;
  if (canon) return canon;
  return "";
}

/**
 * Automatically creates a single cloze sentence from a full sentence by replacing the target term/canonical form.
 */
export function generateClozeFromFullSentence(
  fullSentence: string,
  term: string,
  canonicalForm?: string
): string {
  if (!fullSentence) return "…";
  
  const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  
  // Candidates to replace in priority order
  const candidates: string[] = [];
  if (term && term.trim()) {
    candidates.push(term.trim());
  }
  if (canonicalForm && canonicalForm.trim()) {
    const strippedCanon = canonicalForm.replace(/^(der|die|das|ein|eine)\s+/i, "").trim();
    if (strippedCanon && !candidates.includes(strippedCanon)) {
      candidates.push(strippedCanon);
    }
  }

  for (const target of candidates) {
    if (target.length < 2) continue;
    const escaped = escapeRegex(target);
    const regex = new RegExp(`(^|[\\s.,!?;:«»"'\`])${escaped}([\\s.,!?;:«»"'\`]|$)`, "i");
    if (regex.test(fullSentence)) {
      return fullSentence.replace(regex, "$1…$2").replace(/\s*…\s*/g, " … ").replace(/\s{2,}/g, " ").trim();
    }
  }

  // Fallback: case-insensitive substring replacement if boundary regex failed
  for (const target of candidates) {
    if (target.length < 2) continue;
    const lowerFull = fullSentence.toLowerCase();
    const lowerTarget = target.toLowerCase();
    const idx = lowerFull.indexOf(lowerTarget);
    if (idx !== -1) {
      return (
        fullSentence.substring(0, idx) +
        "…" +
        fullSentence.substring(idx + target.length)
      ).trim();
    }
  }

  // If no match found, append cloze placeholder
  return `${fullSentence} (…)`;
}

/**
 * Counts the number of cloze tokens in a sentence.
 */
export function countClozeTokens(sentence: string): number {
  const normalized = normalizeClozeString(sentence);
  const matches = normalized.match(/…/g);
  return matches ? matches.length : 0;
}

/**
 * Checks if a target string or significant part of it still appears as an exposed word in the cloze sentence.
 */
export function isTargetExposedInCloze(
  clozeSentence: string,
  term: string,
  canonicalForm: string
): boolean {
  const normalizedCloze = normalizeClozeString(clozeSentence).toLowerCase();
  const cleanTerm = term.trim().toLowerCase();
  const cleanCanonical = canonicalForm.trim().toLowerCase();

  // Helper to safely escape regex characters
  const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  // Helper to test if a word appears as a standalone word (boundary check)
  const containsWord = (text: string, word: string) => {
    if (!word || word.length < 3) return false;
    // Strip common leading German articles if present in canonical (e.g. "der Engpass" -> "Engpass")
    const strippedWord = word.replace(/^(der|die|das|ein|eine)\s+/i, "").trim();
    if (!strippedWord || strippedWord.length < 3) return false;

    try {
      const escaped = escapeRegex(strippedWord);
      const regex = new RegExp(`(^|[\\s.,!?;:«»"'\`])${escaped}([\\s.,!?;:«»"'\`]|$)`, "i");
      return regex.test(text);
    } catch {
      return text.includes(strippedWord);
    }
  };

  return containsWord(normalizedCloze, cleanTerm) || containsWord(normalizedCloze, cleanCanonical);
}

/**
 * Performs strict application-side semantic validation of a generated flashcard.
 */
export function validateFlashcardSemantics(
  card: Partial<FlashcardOutput> | null | undefined
): SemanticValidationResult {
  const errors: SemanticValidationError[] = [];

  if (!card) {
    return {
      isValid: false,
      errors: [{ field: "term", message: "Flashcard payload is empty" }],
    };
  }

  // 1. term exists
  if (!card.term || !card.term.trim()) {
    errors.push({ field: "term", message: "Term is missing or empty" });
  }

  // 2. canonicalForm exists
  if (!card.canonicalForm || !card.canonicalForm.trim()) {
    errors.push({ field: "canonicalForm", message: "Canonical form is missing or empty" });
  }

  // 3. primaryMeaning exists
  if (!card.primaryMeaning || !card.primaryMeaning.trim()) {
    errors.push({ field: "primaryMeaning", message: "Primary Persian meaning is missing or empty" });
  }

  // 4. exampleFull exists, length 5–8 words (preferably 6–7), and contains target vocabulary
  if (!card.exampleFull || !card.exampleFull.trim()) {
    errors.push({ field: "exampleFull", message: "Full example sentence is missing or empty" });
  } else {
    const trimmedExample = card.exampleFull.trim();
    const wordCount = countWhitespaceGermanWords(trimmedExample);
    if (wordCount < 5 || wordCount > 8) {
      errors.push({
        field: "exampleFull",
        message: `Example sentence has ${wordCount} words, which violates the 5–8-word rule (required: 5–8 words, preferably 6–7).`,
      });
    }

    if (card.term && !checkTargetVocabularyInSentence(trimmedExample, card as any)) {
      errors.push({
        field: "exampleFull",
        message: `Example sentence does not contain the target word "${card.term}".`,
      });
    }
  }

  // 5. exampleTranslation exists
  if (!card.exampleTranslation || !card.exampleTranslation.trim()) {
    errors.push({ field: "exampleTranslation", message: "Example sentence translation is missing or empty" });
  }

  // 6. exampleCloze contains exactly one cloze token and is not empty
  if (!card.exampleCloze || !card.exampleCloze.trim()) {
    errors.push({ field: "exampleCloze", message: "Cloze sentence is missing or empty" });
  } else {
    const clozeCount = countClozeTokens(card.exampleCloze);
    if (clozeCount === 0) {
      errors.push({
        field: "exampleCloze",
        message: "Cloze sentence must contain exactly one cloze token ('…'). None was found.",
      });
    } else if (clozeCount > 1) {
      errors.push({
        field: "exampleCloze",
        message: `Cloze sentence contains ${clozeCount} cloze tokens. Exactly ONE cloze token ('…') is required. Treat multi-word or separable verbs as a single learning unit.`,
      });
    }

    // 7. target does not remain exposed incorrectly in Cloze
    if (
      card.term &&
      card.canonicalForm &&
      isTargetExposedInCloze(card.exampleCloze, card.term, card.canonicalForm)
    ) {
      errors.push({
        field: "exampleCloze",
        message: "The target word or canonical form is still visibly exposed in the cloze sentence instead of being replaced by '…'.",
      });
    }
  }

  // 8. grammar matches partOfSpeech
  if (!card.grammar || !card.grammar.kind) {
    errors.push({ field: "grammar", message: "Grammar information is missing" });
  } else {
    const pos = (card.partOfSpeech || "").toLowerCase().trim();
    const isPronoun = pos.includes("pronomen") || pos.includes("pronoun");
    const isAdverb = pos.includes("adverb");
    const isNoun =
      !isPronoun &&
      (pos.includes("nomen") || pos.includes("substantiv") || pos.includes("noun") || pos === "اسم");
    const isVerb =
      !isAdverb &&
      (pos === "verb" || /\bverb/i.test(pos) || pos.endsWith("verb") || pos === "فعل");

    if (isNoun && card.grammar.kind !== "noun") {
      errors.push({
        field: "grammar",
        message: `Part of speech is '${card.partOfSpeech}' but grammar kind is '${card.grammar.kind}'. Expected kind 'noun'.`,
      });
    } else if (isVerb && card.grammar.kind !== "verb") {
      errors.push({
        field: "grammar",
        message: `Part of speech is '${card.partOfSpeech}' but grammar kind is '${card.grammar.kind}'. Expected kind 'verb'.`,
      });
    }

    // Check specific grammar details
    if (card.grammar.kind === "noun" && !card.grammar.article) {
      errors.push({
        field: "grammar",
        message: "Noun grammar must include the grammatical article ('der', 'die', or 'das').",
      });
    }

    if (card.grammar.kind === "verb") {
      if (!card.grammar.auxiliary || !["haben", "sein"].includes(card.grammar.auxiliary)) {
        errors.push({
          field: "grammar",
          message: "Verb grammar must specify auxiliary ('haben' or 'sein').",
        });
      }
      if (!card.grammar.participleII || !card.grammar.participleII.trim()) {
        errors.push({
          field: "grammar",
          message: "Verb grammar must specify Partizip II form.",
        });
      } else {
        const cleanP2 = card.grammar.participleII.trim();
        const inf = card.grammar.infinitive || card.canonicalForm || card.term || "";
        const morph = inf ? resolveVerbMorphology(inf) : null;

        if (/\s/.test(cleanP2)) {
          errors.push({
            field: "grammar",
            message: `Partizip II '${cleanP2}' must be a single German past participle word of the core verb${
              morph?.expectedParticiples?.[0] ? ` (expected '${morph.expectedParticiples[0]}')` : ""
            }.`,
          });
        } else if (inf && isPrateritumForm(cleanP2, inf)) {
          const expectedHint = morph?.expectedParticiples?.[0]
            ? ` Expected Partizip II form is '${morph.expectedParticiples[0]}'.`
            : " Provide the authentic canonical German Partizip II form.";
          errors.push({
            field: "grammar",
            message: `Partizip II '${cleanP2}' is a Präteritum past-tense form.${expectedHint}`,
          });
        } else if (morph && morph.isStrongOrMixed && morph.expectedParticiples.length > 0) {
          const lowerP2 = cleanP2.toLowerCase();
          if (!morph.expectedParticiples.includes(lowerP2)) {
            errors.push({
              field: "grammar",
              message: `Partizip II '${cleanP2}' does not match the canonical German Partizip II for '${morph.coreInfinitive || inf}' (expected '${morph.expectedParticiples.join("' or '")}').`,
            });
          }
          if (
            morph.expectedAuxiliary !== "both" &&
            card.grammar.auxiliary &&
            card.grammar.auxiliary !== morph.expectedAuxiliary
          ) {
            errors.push({
              field: "grammar",
              message: `Auxiliary '${card.grammar.auxiliary}' is incorrect for '${morph.coreInfinitive || inf}' (expected '${morph.expectedAuxiliary}').`,
            });
          }
        }
      }
    }
  }

  // 9. similarWords are not duplicates and not identical to target
  if (Array.isArray(card.similarWords) && card.similarWords.length > 0) {
    const termLower = (card.term || "").trim().toLowerCase();
    const canonLower = (card.canonicalForm || "").trim().toLowerCase();
    const seenWords = new Set<string>();

    card.similarWords.forEach((sim, idx) => {
      const w = (sim.word || "").trim().toLowerCase();
      if (!w) {
        errors.push({
          field: "similarWords",
          message: `Similar word #${idx + 1} has an empty word field.`,
        });
      } else {
        if (seenWords.has(w)) {
          errors.push({
            field: "similarWords",
            message: `Duplicate similar word found: '${sim.word}'. Two distinct words are required.`,
          });
        }
        seenWords.add(w);

        if (w === termLower || w === canonLower) {
          errors.push({
            field: "similarWords",
            message: `Similar word '${sim.word}' cannot be identical to the target term.`,
          });
        }
      }

      if (!sim.difference || !sim.difference.trim()) {
        errors.push({
          field: "similarWords",
          message: `Similar word #${idx + 1} ('${sim.word}') must have a short Persian distinction in 'difference'.`,
        });
      }
    });
  }

  // 10. synonym is not identical to target
  if (card.synonym && typeof card.synonym === "string" && card.synonym.trim()) {
    const synLower = card.synonym.trim().toLowerCase();
    const termLower = (card.term || "").trim().toLowerCase();
    const canonLower = (card.canonicalForm || "").trim().toLowerCase();
    if (synLower === termLower || synLower === canonLower) {
      errors.push({
        field: "synonym",
        message: "Synonym cannot be identical to the target term or canonical form.",
      });
    }
  }

  // 11. explanation is not empty
  if (!card.explanation || !card.explanation.trim()) {
    errors.push({ field: "explanation", message: "Persian explanation is missing or empty" });
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
}
