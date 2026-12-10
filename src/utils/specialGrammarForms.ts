import type { Flashcard, FlashcardOutput } from "../types";

export type SpecialFormKind = "special_plural" | "irregular_participle" | "sein_perfekt";

export interface SpecialGrammarFormResult {
  hasSpecialForm: boolean;
  kind?: SpecialFormKind;
  reasons: string[];
}

/**
 * Common German non-separable prefixes (sorted longest-first) where the regular Partizip II
 * is formed as prefix + stem + "(e)t" without any "ge-" prefix.
 */
export const GERMAN_INSEPARABLE_PREFIXES: readonly string[] = [
  "miss",
  "emp",
  "ent",
  "ver",
  "zer",
  "be",
  "er",
  "ge",
].sort((a, b) => b.length - a.length);

/**
 * Unambiguously separable German verb prefixes including compound prefixes
 * (e.g. "heran", "heraus", "hinauf", "zurück", "zusammen", "voraus", "zurecht"),
 * strictly sorted longest-first so compound prefixes always match before shorter
 * overlapping prefixes (e.g. "heran" before "her", "zurück" before "zu").
 */
export const GERMAN_SEPARABLE_PREFIXES: readonly string[] = [
  "auseinander",
  "dazwischen",
  "gegenüber",
  "entgegen",
  "herunter",
  "hinunter",
  "zusammen",
  "entlang",
  "herüber",
  "hinüber",
  "vorüber",
  "zurecht",
  "darauf",
  "herauf",
  "heraus",
  "herein",
  "hervor",
  "hinauf",
  "hinaus",
  "hinein",
  "hinweg",
  "nieder",
  "sicher",
  "voraus",
  "vorbei",
  "vorher",
  "weiter",
  "zurück",
  "dabei",
  "daran",
  "davon",
  "empor",
  "herab",
  "heran",
  "hinab",
  "hinzu",
  "offen",
  "preis",
  "statt",
  "voran",
  "dazu",
  "fehl",
  "fern",
  "fest",
  "fort",
  "frei",
  "heim",
  "hoch",
  "klar",
  "leer",
  "nach",
  "teil",
  "wahr",
  "auf",
  "aus",
  "bei",
  "ein",
  "her",
  "hin",
  "los",
  "mit",
  "vor",
  "weg",
  "ab",
  "an",
  "zu",
].sort((a, b) => b.length - a.length);

const INSEPARABLE_PREFIXES = GERMAN_INSEPARABLE_PREFIXES;
const SEPARABLE_PREFIXES = GERMAN_SEPARABLE_PREFIXES;

const NON_VERB_TRAILING_WORDS = new Set([
  "gegen",
  "wegen",
  "neben",
  "zwischen",
  "oben",
  "unten",
  "innen",
  "außen",
  "morgen",
  "gestern",
  "selten",
  "eigen",
  "offen",
  "trocken",
  "einzeln",
  "zusammen",
  "allein",
  "immerhin",
  "soeben",
  "inzwischen",
  "schon",
  "denn",
  "wenn",
  "dann",
  "wann",
  "von",
  "an",
  "in",
  "ein",
  "kein",
  "mein",
  "dein",
  "ihren",
  "seinen",
  "meinen",
  "deinen",
  "unseren",
  "einen",
  "keinen",
  "allen",
  "vielen",
  "wenigen",
  "anderen",
  "beiden",
  "ersten",
  "letzten",
  "neuen",
  "alten",
  "guten",
  "großen",
  "kleinen",
  "ganzen",
  "halben",
  "eigenen",
  "besten",
  "meisten",
  "nächsten",
  "daran",
  "darin",
  "davon",
  "dagegen",
  "daneben",
  "deswegen",
  "trotzdem",
  "außerdem",
  "zudem",
  "indem",
  "nachdem",
  "seitdem",
  "hin",
  "her",
  "nun",
  "eben",
  "etwa",
  "kaum",
  "gern",
  "fern",
  "unten",
  "hinten",
  "vorn",
]);

const KNOWN_EN_PARTICIPLE_WORDS = new Set([
  "genommen",
  "gegangen",
  "gekommen",
  "gegeben",
  "gesehen",
  "gesprochen",
  "getan",
  "gewesen",
  "geworden",
  "geblieben",
  "gefunden",
  "gehalten",
  "gestanden",
  "getroffen",
  "gezogen",
  "gefallen",
  "geschlafen",
  "geschrieben",
  "getragen",
  "gefahren",
  "geflogen",
  "gelaufen",
  "gegessen",
  "getrunken",
  "gesessen",
  "gelegen",
  "geschlossen",
  "geholfen",
  "gebunden",
  "gebrochen",
  "gewonnen",
  "gelungen",
  "abgesehen",
  "ausgenommen",
  "verbunden",
  "bezogen",
  "entschieden",
  "verstanden",
  "verglichen",
  "betroffen",
]);

export interface ExtractedVerbInfinitive {
  coreInfinitive: string;
  isReflexive: boolean;
  hasModifiers: boolean;
}

/**
 * Checks whether a single German token looks like a valid lowercase verb infinitive
 * (e.g. "herangehen", "geben", "stellen", "arbeiten", "tun", "sein") and NOT a
 * capitalized noun, adjective/pronoun inflected form, or past participle.
 */
export function isPlausibleGermanVerbInfinitiveToken(rawToken: string): boolean {
  const token = (rawToken || "").trim();
  if (!token || token.length < 3) return false;
  // German verb infinitives in dictionary/phrase form are strictly lowercase
  if (!/^[a-zäöüß][a-zäöüß-]+$/.test(token)) return false;
  if (NON_VERB_TRAILING_WORDS.has(token) || KNOWN_EN_PARTICIPLE_WORDS.has(token)) {
    return false;
  }
  return (
    token === "tun" ||
    token === "sein" ||
    token.endsWith("en") ||
    token.endsWith("eln") ||
    token.endsWith("ern")
  );
}

/**
 * Extracts the core single-word German infinitive verb from either a simple verb
 * ("herangehen", "sich entscheiden") or a multiword verbal expression
 * ("rational herangehen" -> "herangehen", "Bescheid geben" -> "geben",
 * "in Frage stellen" -> "stellen").
 *
 * Returns null for non-verbal idioms/phrases (e.g. "auf jeden Fall", "unter anderem",
 * "im Grunde genommen", "zum Beispiel").
 */
export function extractCoreVerbInfinitive(raw: string): ExtractedVerbInfinitive | null {
  if (!raw || typeof raw !== "string") return null;

  // Strip parenthetical hints (e.g. "rational herangehen (an + Akk.)") and outer punctuation
  const cleaned = raw
    .replace(/\([^)]*\)/g, " ")
    .replace(/[.,!?;:„“"«»'()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) return null;

  const rawTokens = cleaned.split(" ").filter(Boolean);
  if (rawTokens.length === 0) return null;

  const isReflexive = rawTokens.some((tok) => tok.toLowerCase() === "sich");

  // Drop leading "zu" if present (e.g. "zu gehen")
  const filteredTokens =
    rawTokens.length > 1 && rawTokens[0].toLowerCase() === "zu"
      ? rawTokens.slice(1)
      : rawTokens;

  if (filteredTokens.length === 0) return null;

  const lastToken = filteredTokens[filteredTokens.length - 1];
  if (!isPlausibleGermanVerbInfinitiveToken(lastToken)) {
    return null;
  }

  // Non-reflexive modifiers exist if there are tokens other than "sich" before the core verb
  const nonVerbTokens = filteredTokens.slice(0, -1).filter((t) => t.toLowerCase() !== "sich");

  return {
    coreInfinitive: lastToken.toLowerCase(),
    isReflexive,
    hasModifiers: nonVerbTokens.length > 0,
  };
}

/**
 * Checks if a string has German umlauts (ä, ö, ü, Ä, Ö, Ü).
 */
export function hasUmlaut(str: string): boolean {
  return /[äöüÄÖÜ]/.test(str);
}

/**
 * Normalizes a word by trimming, lowercasing, and removing articles.
 */
function cleanWord(str: string): string {
  return (str || "")
    .trim()
    .toLowerCase()
    .replace(/^(der|die|das|ein|eine|einen|einem|einer|eines)\s+/i, "")
    .replace(/^sich\s+/i, "")
    .trim();
}

/**
 * Determines whether a noun has a special or less predictable plural form.
 *
 * Rules:
 * - Explicit override: `grammar.hasSpecialPlural === true`
 * - Explicit override: `grammar.hasSpecialPlural === false`
 * - `pluralUsesUmlaut === true` (e.g. Maus -> Mäuse, Kauf -> Käufe, Buch -> Bücher)
 * - Umlaut introduced in plural compared to singular:
 *   Singular has no umlaut, but plural has umlaut (e.g. Maus -> Mäuse, Baum -> Bäume, Buch -> Bücher, Mann -> Männer).
 * - Plural adds `-er` / `-ër` ending (e.g. Buch -> Bücher, Bild -> Bilder, Kind -> Kinder, Geist -> Geister).
 *   This is an irregular neuter/masculine class that always requires special memorization.
 * - Umlaut vowel mutation (e.g. Vater -> Väter, Mutter -> Mütter, Vogel -> Vögel).
 *
 * NOT special:
 * - Regular `-en` / `-n` without umlaut (e.g. die Frau -> die Frauen, die Blume -> die Blumen).
 * - Regular `-e` without umlaut (e.g. der Tisch -> die Tische, das Jahr -> die Jahre).
 * - Foreign / predictable `-s` without umlaut (e.g. das Auto -> die Autos, das Sofa -> die Sofas).
 * - Unchanged plural without umlaut (e.g. der Lehrer -> die Lehrer, das Fenster -> die Fenster).
 */
export function checkSpecialNounPlural(card: Flashcard | FlashcardOutput): {
  isSpecial: boolean;
  reason?: string;
} {
  const grammar = card.grammar;
  const pos = (card.partOfSpeech || "").trim().toLowerCase();
  const isNoun =
    grammar?.kind === "noun" ||
    pos.includes("noun") ||
    pos.includes("nomen") ||
    pos.includes("substantiv") ||
    pos === "اسم";

  if (!isNoun) {
    return { isSpecial: false };
  }

  // 1. Explicit override in grammar
  if (grammar?.kind === "noun" && typeof (grammar as any).hasSpecialPlural === "boolean") {
    if ((grammar as any).hasSpecialPlural) {
      return { isSpecial: true, reason: "Special plural form (manual override)" };
    }
    return { isSpecial: false };
  }

  // 2. Check pluralUsesUmlaut flag
  if (grammar?.kind === "noun" && grammar.pluralUsesUmlaut) {
    return { isSpecial: true, reason: "Plural with umlaut change" };
  }

  // 3. Compare singular and plural forms
  const singular = cleanWord(card.canonicalForm || card.term);
  const rawPlural = (
    (grammar?.kind === "noun" ? grammar.plural : "") ||
    (card as any)?.plural ||
    ""
  ).trim();

  if (!singular || !rawPlural) {
    return { isSpecial: false };
  }

  const plural = cleanWord(rawPlural);

  // If plural is identical to singular without umlaut, it's a normal unchanged plural (e.g. der Lehrer -> die Lehrer)
  if (plural === singular && !hasUmlaut(plural)) {
    return { isSpecial: false };
  }

  const singularHasUmlaut = hasUmlaut(singular);
  const pluralHasUmlaut = hasUmlaut(plural);

  // A. Newly acquired umlaut (e.g. Maus -> Mäuse, Kauf -> Käufe, Buch -> Bücher, Hand -> Hände)
  if (!singularHasUmlaut && pluralHasUmlaut) {
    return { isSpecial: true, reason: "Plural with umlaut transformation" };
  }

  // B. `-er` plural ending (e.g. Kind -> Kinder, Bild -> Bilder, Buch -> Bücher, Lied -> Lieder)
  // This is a small, distinct German plural class that learners must memorize.
  if (
    plural.endsWith("er") &&
    !singular.endsWith("er") &&
    (plural === `${singular}er` || plural === `${singular.slice(0, -1)}er` || pluralHasUmlaut)
  ) {
    return { isSpecial: true, reason: "Plural with -er ending" };
  }

  // C. Internal vowel change or irregular stem alternation (e.g. Museum -> Museen, Thema -> Themen)
  // Check if singular stem was mutated beyond simple suffix
  if (singular.length >= 4 && !plural.startsWith(singular.slice(0, 3))) {
    return { isSpecial: true, reason: "Irregular plural stem change" };
  }

  // Otherwise, normal plural (-e, -n, -en, -s, or unmodified without umlaut)
  return { isSpecial: false };
}

/**
 * Extracts the base infinitive stem without common endings.
 */
function extractVerbStem(inf: string): { prefix: string; stem: string; suffix: string } {
  let clean = cleanWord(inf);
  let prefix = "";

  // Check separable prefixes
  for (const p of SEPARABLE_PREFIXES) {
    if (clean.startsWith(p) && clean.length > p.length + 2) {
      prefix = p;
      clean = clean.slice(p.length);
      break;
    }
  }

  // Check inseparable prefixes if no separable prefix
  if (!prefix) {
    for (const p of INSEPARABLE_PREFIXES) {
      if (clean.startsWith(p) && clean.length > p.length + 2) {
        prefix = p;
        clean = clean.slice(p.length);
        break;
      }
    }
  }

  let suffix = "en";
  let stem = clean;
  if (clean.endsWith("eln")) {
    suffix = "eln";
    stem = clean.slice(0, -3) + "el";
  } else if (clean.endsWith("ern")) {
    suffix = "ern";
    stem = clean.slice(0, -3) + "er";
  } else if (clean.endsWith("en")) {
    suffix = "en";
    stem = clean.slice(0, -2);
  } else if (clean.endsWith("n")) {
    suffix = "n";
    stem = clean.slice(0, -1);
  }

  return { prefix, stem, suffix };
}

/**
 * Computes the regular (weak) Partizip II form of a verb.
 *
 * Rules for regular weak German verbs:
 * - Base verbs: ge + stem + (e)t (e.g. machen -> gemacht, kaufen -> gekauft, warten -> gewartet)
 * - Verbs ending in "-ieren": stem + t WITHOUT "ge-" (e.g. studieren -> studiert, reparieren -> repariert)
 * - Verbs with inseparable prefix: prefix + stem + (e)t WITHOUT "ge-" (e.g. besuchen -> besucht, bezahlen -> bezahlt)
 * - Verbs with separable prefix: prefix + ge + stem + (e)t (e.g. aufmachen -> aufgemacht, einkaufen -> eingekauft)
 */
export function predictRegularParticipleII(infinitive: string): string[] {
  const extracted = extractCoreVerbInfinitive(infinitive);
  const clean = extracted ? extracted.coreInfinitive : cleanWord(infinitive);
  // Never mechanically fabricate a Partizip II for multiword strings or non-infinitives
  if (!clean || /\s/.test(clean) || !isPlausibleGermanVerbInfinitiveToken(clean)) {
    return [];
  }

  // 1. Verbs ending in "-ieren" (e.g. studieren, fotografieren, reparieren)
  if (clean.endsWith("ieren")) {
    const stem = clean.slice(0, -2); // e.g. "studier"
    return [`${stem}t`]; // "studiert"
  }

  // 2. Check for separable prefixes (longest-first, e.g. heran before her, zurück before zu)
  for (const sep of SEPARABLE_PREFIXES) {
    if (clean.startsWith(sep) && clean.length > sep.length + 2) {
      const remainder = clean.slice(sep.length);
      if (remainder.endsWith("ieren")) {
        const stem = remainder.slice(0, -2);
        return [`${sep}${stem}t`];
      }
      // If remainder begins with an inseparable prefix (e.g. vorbereiten -> vor + bereiten),
      // do NOT insert "ge-" (vorbereitet, NOT vorgebereitet).
      const hasInnerInseparable = INSEPARABLE_PREFIXES.some(
        (insep) => remainder.startsWith(insep) && remainder.length > insep.length + 2
      );
      const remainderStem = remainder.endsWith("eln")
        ? remainder.slice(0, -3) + "el"
        : remainder.endsWith("ern")
        ? remainder.slice(0, -3) + "er"
        : remainder.endsWith("en")
        ? remainder.slice(0, -2)
        : remainder.endsWith("n")
        ? remainder.slice(0, -1)
        : remainder;

      const needsEt =
        /[td]$/.test(remainderStem) ||
        (/[^aeiouäöü][mn]$/.test(remainderStem) && !/[rl][mn]$/.test(remainderStem));
      const ending = needsEt ? "et" : "t";
      return hasInnerInseparable
        ? [`${sep}${remainderStem}${ending}`]
        : [`${sep}ge${remainderStem}${ending}`];
    }
  }

  // 3. Check for inseparable prefixes (e.g. besuchen -> besucht, bezahlen -> bezahlt, zerbrechen -> *zerbrecht)
  for (const insep of INSEPARABLE_PREFIXES) {
    if (clean.startsWith(insep) && clean.length > insep.length + 2) {
      const remainder = clean.slice(insep.length);
      const remainderStem = remainder.endsWith("en")
        ? remainder.slice(0, -2)
        : remainder.endsWith("n")
        ? remainder.slice(0, -1)
        : remainder;

      const needsEt = /[td]$/.test(remainderStem) || (/[^aeiou][mn]$/.test(remainderStem) && !/[rl][mn]$/.test(remainderStem));
      const ending = needsEt ? "et" : "t";
      return [`${insep}${remainderStem}${ending}`];
    }
  }

  // 4. Base verb (e.g. machen -> gemacht, arbeiten -> gearbeitet)
  let baseStem = clean;
  if (clean.endsWith("eln")) {
    baseStem = clean.slice(0, -3) + "el";
  } else if (clean.endsWith("ern")) {
    baseStem = clean.slice(0, -3) + "er";
  } else if (clean.endsWith("en")) {
    baseStem = clean.slice(0, -2);
  } else if (clean.endsWith("n")) {
    baseStem = clean.slice(0, -1);
  }

  const needsEt = /[td]$/.test(baseStem) || (/[^aeiou][mn]$/.test(baseStem) && !/[rl][mn]$/.test(baseStem));
  const ending = needsEt ? "et" : "t";
  return [`ge${baseStem}${ending}`];
}

/**
 * Determines whether a verb has an irregular Partizip II or uses 'sein' in Perfekt.
 */
export function checkSpecialVerbGrammar(card: Flashcard | FlashcardOutput): {
  isSpecial: boolean;
  isIrregularParticiple: boolean;
  usesSein: boolean;
  reason?: string;
} {
  const grammar = card.grammar;
  const pos = (card.partOfSpeech || "").trim().toLowerCase();
  const isVerb =
    grammar?.kind === "verb" ||
    pos.includes("verb") ||
    pos === "فعل";

  if (!isVerb) {
    return { isSpecial: false, isIrregularParticiple: false, usesSein: false };
  }

  // 1. Check Perfekt Auxiliary (Condition B): sein
  const aux = (grammar?.kind === "verb" ? grammar.auxiliary : undefined) || "";
  const usesSeinFlag = Boolean(
    (grammar?.kind === "verb" && grammar.usesSeinInPerfect) ||
    (grammar?.kind === "verb" && (grammar as any).auxiliary === "sein") ||
    aux.toString().toLowerCase().trim() === "sein" ||
    aux.toString().toLowerCase().trim() === "ist"
  );

  // 2. Check Irregular Partizip II (Condition A)
  // Check explicit override first
  let isIrregularParticiple = false;
  if (grammar?.kind === "verb" && typeof (grammar as any).hasIrregularParticiple === "boolean") {
    isIrregularParticiple = (grammar as any).hasIrregularParticiple;
  } else {
    // Determine from infinitive and actual participleII
    const infinitive = cleanWord(
      (grammar?.kind === "verb" ? grammar.infinitive : "") ||
      card.canonicalForm ||
      card.term
    );

    const rawP2 = (
      (grammar?.kind === "verb" ? grammar.participleII : "") ||
      (card as any)?.participleII ||
      ""
    ).trim();

    // Clean participleII: strip auxiliary prefix "hat " or "ist " if included
    const participle = cleanWord(rawP2.replace(/^(hat|ist)\s+/i, ""));

    if (infinitive && participle) {
      // 2a. Any Partizip II ending in "-en" is a strong/irregular verb!
      // In German, all regular/weak participles end in "-t" or "-et".
      // Strong verbs end in "-en" (e.g. bekommen, gegangen, geschrieben, geschlafen, gesehen, aufgestanden).
      if (participle.endsWith("en")) {
        isIrregularParticiple = true;
      } else {
        // 2b. Mixed / irregular verbs ending in "-t" with stem vowel change or irregularity:
        // Examples: denken -> gedacht, bringen -> gebracht, kennen -> gekannt, wissen -> gewusst, nennen -> genannt
        const regularForms = predictRegularParticipleII(infinitive);
        if (!regularForms.includes(participle)) {
          isIrregularParticiple = true;
        }
      }
    }
  }

  const isSpecial = usesSeinFlag || isIrregularParticiple;

  let reason = "";
  if (usesSeinFlag && isIrregularParticiple) {
    reason = "Irregular Partizip II and uses 'sein'";
  } else if (usesSeinFlag) {
    reason = "Uses 'sein' in Perfekt";
  } else if (isIrregularParticiple) {
    reason = "Irregular Partizip II";
  }

  return {
    isSpecial,
    isIrregularParticiple,
    usesSein: usesSeinFlag,
    reason,
  };
}

/**
 * Master check for the single unified special grammar form indicator.
 * Returns whether the card qualifies for the red indicator dot, along with details.
 */
export function getSpecialGrammarForm(card: Flashcard | FlashcardOutput | null | undefined): SpecialGrammarFormResult {
  if (!card) {
    return { hasSpecialForm: false, reasons: [] };
  }

  const nounCheck = checkSpecialNounPlural(card);
  if (nounCheck.isSpecial) {
    return {
      hasSpecialForm: true,
      kind: "special_plural",
      reasons: [nounCheck.reason || "Special plural form"],
    };
  }

  const verbCheck = checkSpecialVerbGrammar(card);
  if (verbCheck.isSpecial) {
    return {
      hasSpecialForm: true,
      kind: verbCheck.usesSein ? "sein_perfekt" : "irregular_participle",
      reasons: [verbCheck.reason || "Special verb form"],
    };
  }

  return {
    hasSpecialForm: false,
    reasons: [],
  };
}
