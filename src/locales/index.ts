import type { AppLanguage } from "../types";
import type { Translations, Direction } from "./types";
import { fa } from "./fa";
import { en } from "./en";
import { de } from "./de";
import { toPersianDigits, daysUntilReview, getLocalToday } from "../utils/dateUtils";

export * from "./types";

export const translations: Record<AppLanguage, Translations> = {
  fa,
  en,
  de,
};

export interface LanguageOption {
  code: AppLanguage;
  name: string;
  dir: Direction;
}

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  { code: "fa", name: "فارسی", dir: "rtl" },
  { code: "en", name: "English", dir: "ltr" },
  { code: "de", name: "Deutsch", dir: "ltr" },
];

export function getTranslations(lang: AppLanguage = "fa"): Translations {
  return translations[lang] || translations.fa;
}

export function getDirection(lang: AppLanguage = "fa"): Direction {
  return lang === "fa" ? "rtl" : "ltr";
}

export function formatDigits(
  n: number | string | null | undefined,
  lang: AppLanguage = "fa"
): string {
  if (n === null || n === undefined) {
    return lang === "fa" ? "۰" : "0";
  }
  if (lang === "fa") {
    return toPersianDigits(n);
  }
  return String(n);
}

export function formatRelativeDate(
  nextReviewDate: string | null | undefined,
  lang: AppLanguage = "fa",
  today: string = getLocalToday()
): string {
  if (!nextReviewDate) return "";
  const diff = daysUntilReview(nextReviewDate, today);
  const t = getTranslations(lang);


  if (diff < 0) {
    const overdue = Math.abs(diff);
    return t.common.daysOverdue.replace("{count}", formatDigits(overdue, lang));
  }
  if (diff === 0) {
    return t.common.today;
  }
  if (diff === 1) {
    return t.common.tomorrow;
  }
  return t.common.daysRemaining.replace("{count}", formatDigits(diff, lang));
}

/**
 * Localizes German/Persian part of speech labels based on current app language.
 * Ensures that badges on the card match the app interface language (e.g. Nomen, Verb, Adjektiv in German).
 */
export function localizePartOfSpeech(pos: string | undefined, lang: AppLanguage = "fa"): string {
  if (!pos || typeof pos !== "string") return "";
  const clean = pos.trim();
  const lower = clean.toLowerCase();

  let canonical:
    | "noun"
    | "verb"
    | "adj"
    | "adv"
    | "prep"
    | "pron"
    | "conj"
    | "interj"
    | "idiom"
    | "phrase"
    | null = null;

  if (lower === "فعل" || lower === "verb" || lower.includes("verb") || lower.includes("فعل")) {
    canonical = "verb";
  } else if (
    lower === "اسم" ||
    lower === "nomen" ||
    lower === "substantiv" ||
    lower === "noun" ||
    lower.includes("nomen") ||
    lower.includes("اسم")
  ) {
    canonical = "noun";
  } else if (
    lower === "صفت" ||
    lower === "adjektiv" ||
    lower === "adjective" ||
    lower.includes("adjektiv") ||
    lower.includes("صفت")
  ) {
    canonical = "adj";
  } else if (lower === "قید" || lower === "adverb" || lower.includes("adverb") || lower.includes("قید")) {
    canonical = "adv";
  } else if (
    lower === "حرف اضافه" ||
    lower === "präposition" ||
    lower === "preposition" ||
    lower.includes("präposition") ||
    lower.includes("حرف اضافه")
  ) {
    canonical = "prep";
  } else if (
    lower === "ضمیر" ||
    lower === "pronomen" ||
    lower === "pronoun" ||
    lower.includes("pronomen") ||
    lower.includes("ضمیر")
  ) {
    canonical = "pron";
  } else if (
    lower === "حرف ربط" ||
    lower === "konjunktion" ||
    lower === "conjunction" ||
    lower.includes("konjunktion") ||
    lower.includes("حرف ربط")
  ) {
    canonical = "conj";
  } else if (
    lower === "صوت" ||
    lower === "interjektion" ||
    lower === "interjection" ||
    lower.includes("interjektion") ||
    lower.includes("صوت")
  ) {
    canonical = "interj";
  } else if (
    lower === "ausdruck" ||
    lower === "عبارت کاربردی" ||
    lower === "practical phrase" ||
    lower.includes("ausdruck") ||
    lower.includes("عبارت کاربردی")
  ) {
    canonical = "phrase";
  } else if (
    lower === "اصطلاح" ||
    lower === "عبارت" ||
    lower === "redewendung" ||
    lower === "idiom" ||
    lower === "phrase" ||
    lower.includes("redewendung") ||
    lower.includes("اصطلاح")
  ) {
    canonical = "idiom";
  }

  if (!canonical) return clean;

  if (lang === "de") {
    switch (canonical) {
      case "verb":
        return "Verb";
      case "noun":
        return "Nomen";
      case "adj":
        return "Adjektiv";
      case "adv":
        return "Adverb";
      case "prep":
        return "Präposition";
      case "pron":
        return "Pronomen";
      case "conj":
        return "Konjunktion";
      case "interj":
        return "Interjektion";
      case "idiom":
        return "Redewendung";
      case "phrase":
        return "Ausdruck";
    }
  }

  if (lang === "fa") {
    switch (canonical) {
      case "verb":
        return "فعل";
      case "noun":
        return "اسم";
      case "adj":
        return "صفت";
      case "adv":
        return "قید";
      case "prep":
        return "حرف اضافه";
      case "pron":
        return "ضمیر";
      case "conj":
        return "حرف ربط";
      case "interj":
        return "صوت";
      case "idiom":
        return "اصطلاح";
      case "phrase":
        return "عبارت کاربردی";
    }
  }

  // English (en)
  switch (canonical) {
    case "verb":
      return "Verb";
    case "noun":
      return "Noun";
    case "adj":
      return "Adjective";
    case "adv":
      return "Adverb";
    case "prep":
      return "Preposition";
    case "pron":
      return "Pronoun";
    case "conj":
      return "Conjunction";
    case "interj":
      return "Interjection";
    case "idiom":
      return "Idiom / Phrase";
    case "phrase":
      return "Practical Phrase";
  }
}

