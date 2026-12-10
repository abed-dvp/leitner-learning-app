import type {
  AudioStepType,
  Flashcard,
  FlashcardOutput,
  QuickReviewAudioSettings,
} from "../types";
import { getPerfektString } from "../components/flashcard/FlashcardRenderer";
import { getEffectiveAudioSequence } from "./audioSequence";
import {
  isTransformedExampleApplicable,
  isVerbCard,
} from "./backSectionRegistry";
import {
  resolveCardOutputLanguage,
  type SupportedTTSLanguage,
} from "./cardLanguage";

export type QuickReviewAudioType = AudioStepType;

export interface QuickReviewPlaylistItem {
  stepId?: string;
  type: QuickReviewAudioType;
  text: string;
  language: SupportedTTSLanguage;
  label: string;
}

/**
 * Extracts the Partizip II / Perfekt pronunciation text for a flashcard.
 * Returns null if the card is not a verb or does not contain Partizip II data.
 */
export function extractPartizipII(card: Flashcard | FlashcardOutput): string | null {
  const pos = (card.partOfSpeech || "").trim().toLowerCase();
  const isVerb =
    card.grammar?.kind === "verb" ||
    pos.includes("verb") ||
    pos === "فعل";

  if (!isVerb) return null;

  const perfekt = getPerfektString(card);
  if (perfekt && perfekt.fullPerfekt) {
    return perfekt.fullPerfekt.trim();
  }

  const rawP2 = (
    (card.grammar?.kind === "verb" ? card.grammar.participleII : "") ||
    (card.grammar as any)?.participleII ||
    (card as any)?.participleII ||
    ""
  ).trim();

  if (!rawP2) return null;

  return rawP2;
}

/**
 * Extracts the plural pronunciation text for a noun flashcard.
 * Returns null if the card is not a noun or does not contain plural metadata.
 */
export function extractNounPlural(card: Flashcard | FlashcardOutput): string | null {
  const pos = (card.partOfSpeech || "").trim().toLowerCase();
  const isNoun =
    card.grammar?.kind === "noun" ||
    pos.includes("noun") ||
    pos.includes("nomen") ||
    pos.includes("substantiv") ||
    pos === "اسم";

  if (!isNoun) return null;

  const plural = (
    (card.grammar?.kind === "noun" ? card.grammar.plural : "") ||
    (card.grammar as any)?.plural ||
    (card as any)?.plural ||
    ""
  ).trim();

  if (!plural) return null;

  // If already starts with an article like "die ", return as is
  if (/^(die|der|das)\s+/i.test(plural)) {
    return plural;
  }

  const article =
    (card.grammar?.kind === "noun" ? card.grammar.pluralArticle : "") ||
    (card.grammar as any)?.pluralArticle ||
    "die";
  return `${article} ${plural}`.trim();
}

/**
 * Extracts grammatical form audio:
 * - For VERBS: Partizip II (e.g. "ist gegangen" or "gegangen")
 * - For NOUNS: Plural form (e.g. "die Zangen")
 * - For other word types: null
 */
export function extractGrammarFormAudio(
  card: Flashcard | FlashcardOutput
): { text: string; language: "de" } | null {
  const p2 = extractPartizipII(card);
  if (p2) {
    return { text: p2, language: "de" };
  }

  const plural = extractNounPlural(card);
  if (plural) {
    return { text: plural, language: "de" };
  }

  return null;
}

/**
 * Returns the text and language for a specific Quick Review audio setting.
 * Returns null if the content is missing or not applicable (e.g. Partizip II / Plural on an adjective).
 */
export function getQuickReviewItemAudio(
  card: Flashcard | FlashcardOutput,
  type: QuickReviewAudioType
): { text: string; language: SupportedTTSLanguage } | null {
  switch (type) {
    case "word": {
      const text = (card.canonicalForm || card.term || "").trim();
      return text ? { text, language: "de" } : null;
    }
    case "persianMeaning": {
      const text = (card.primaryMeaning || "").trim();
      return text ? { text, language: resolveCardOutputLanguage(card) } : null;
    }
    case "germanExample": {
      const text = (card.exampleFull || "").trim();
      return text ? { text, language: "de" } : null;
    }
    case "transformedExample": {
      if (!isTransformedExampleApplicable(card)) return null;
      const text = (card.transformedExample || "").trim();
      return text ? { text, language: "de" } : null;
    }
    case "partizipII": {
      return extractGrammarFormAudio(card);
    }
    default:
      return null;
  }
}

function getPlaylistLabel(
  card: Flashcard | FlashcardOutput,
  type: QuickReviewAudioType
): string {
  switch (type) {
    case "word":
      return "صوت کلمه";
    case "partizipII":
      return "صوت Partizip II / شکل جمع";
    case "persianMeaning":
      return resolveCardOutputLanguage(card) === "en"
        ? "صوت معنی انگلیسی"
        : "صوت معنی فارسی";
    case "germanExample":
      return "صوت جمله آلمانی";
    case "transformedExample":
      return isVerbCard(card) ? "مثال گذشته (Perfekt)" : "مثال جمع (Plural)";
  }
}

/**
 * Builds the strictly sequential playlist for a card based on enabled steps
 * in the saved ordered sequence, skipping disabled steps without lookup.
 */
export function getQuickReviewPlaylist(
  card: Flashcard | FlashcardOutput,
  settings: QuickReviewAudioSettings
): QuickReviewPlaylistItem[] {
  const sequence = getEffectiveAudioSequence(settings);
  const playlist: QuickReviewPlaylistItem[] = [];

  for (const step of sequence) {
    if (!step.enabled) continue;
    const item = getQuickReviewItemAudio(card, step.type);
    if (!item) continue;
    playlist.push({
      stepId: step.id,
      type: step.type,
      text: item.text,
      language: item.language,
      label: getPlaylistLabel(card, step.type),
    });
  }

  return playlist;
}
