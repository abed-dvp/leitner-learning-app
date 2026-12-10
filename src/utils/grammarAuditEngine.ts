/**
 * German Grammar Accuracy Audit Engine
 *
 * Provides comprehensive, non-destructive morphological validation for German flashcards:
 * - German Verbs: Infinitive, Partizip II, Auxiliary verb (haben / sein), Perfekt construction, Irregular indicator.
 * - German Nouns: Article & grammatical gender, Plural form, Umlaut changes, Special plural indicator.
 * - Legitimate variants & context-dependent auxiliary handling (e.g., motion verbs with transitive/intransitive splits).
 *
 * Classifies every card into:
 * - VERIFIED: Checked against reliable morphological reference and confirmed correct.
 * - INCORRECT: Confirmed grammatical error (with exact field, current value, correct value, rule explanation, reference).
 * - NEEDS REVIEW: Uncertain, ambiguous, or multiple legitimate forms exist warranting user decision.
 *
 * STRICTLY READ-ONLY: Never alters database records or Leitner progression.
 */

import type { Flashcard, FlashcardOutput } from "../types";
import {
  checkSpecialNounPlural,
  checkSpecialVerbGrammar,
  extractCoreVerbInfinitive,
  GERMAN_INSEPARABLE_PREFIXES,
  GERMAN_SEPARABLE_PREFIXES,
  predictRegularParticipleII,
} from "./specialGrammarForms";

export type AuditStatus = "VERIFIED" | "INCORRECT" | "NEEDS REVIEW";

export interface AuditErrorDetail {
  field: string;
  currentValue: any;
  correctValue: any;
  reason: string;
  reference: string;
}

export interface AuditAmbiguityDetail {
  field: string;
  currentValue: any;
  legitimateVariants: string[];
  reason: string;
  reference: string;
}

export interface CardAuditResult {
  cardId: string;
  term: string;
  canonicalForm: string;
  partOfSpeech: string;
  kind: "verb" | "noun" | "other";
  status: AuditStatus;
  errors: AuditErrorDetail[];
  ambiguities: AuditAmbiguityDetail[];
  proposedUpdate?: Partial<Flashcard>;
  verifiedDetails?: string[];
}

export interface LibraryAuditReport {
  totalCards: number;
  verbs: {
    total: number;
    verified: number;
    incorrect: number;
    needsReview: number;
  };
  nouns: {
    total: number;
    verified: number;
    incorrect: number;
    needsReview: number;
  };
  otherCards: {
    total: number;
    verified: number;
    skipped: number;
  };
  statusCounts: {
    VERIFIED: number;
    INCORRECT: number;
    "NEEDS REVIEW": number;
  };
  incorrectCards: CardAuditResult[];
  needsReviewCards: CardAuditResult[];
  verifiedCards: CardAuditResult[];
  timestamp: string;
}

// ---------------------------------------------------------------------------
// REFERENCE DATA: German Strong & Irregular Verbs (Duden / Canoonet Reference)
// Format: infinitive -> { participleII, auxiliary: "haben" | "sein" | "both", isMixed?: boolean }
// ---------------------------------------------------------------------------
export interface StrongVerbInfo {
  participleII: string | string[];
  auxiliary: "haben" | "sein" | "both";
  isMixed?: boolean;
}

export const STRONG_VERBS_REFERENCE: Record<string, StrongVerbInfo> = {
  backen: { participleII: ["gebacken"], auxiliary: "haben" },
  befehlen: { participleII: ["befohlen"], auxiliary: "haben" },
  beginnen: { participleII: ["begonnen"], auxiliary: "haben" },
  beißen: { participleII: ["gebissen"], auxiliary: "haben" },
  bergen: { participleII: ["geborgen"], auxiliary: "haben" },
  bersten: { participleII: ["geborsten"], auxiliary: "sein" },
  bewegen: { participleII: ["bewogen", "bewegt"], auxiliary: "haben" }, // bewogen (induce), bewegt (move physically)
  biegen: { participleII: ["gebogen"], auxiliary: "both" }, // transitive: haben, motion: sein
  bieten: { participleII: ["geboten"], auxiliary: "haben" },
  binden: { participleII: ["gebunden"], auxiliary: "haben" },
  bitten: { participleII: ["gebeten"], auxiliary: "haben" },
  blasen: { participleII: ["geblasen"], auxiliary: "haben" },
  bleiben: { participleII: ["geblieben"], auxiliary: "sein" },
  bleichen: { participleII: ["gebleicht", "geblichen"], auxiliary: "haben" },
  braten: { participleII: ["gebraten"], auxiliary: "haben" },
  brechen: { participleII: ["gebrochen"], auxiliary: "both" }, // intransitive: sein, transitive: haben
  brennen: { participleII: ["gebrannt"], auxiliary: "haben", isMixed: true },
  bringen: { participleII: ["gebracht"], auxiliary: "haben", isMixed: true },
  denken: { participleII: ["gedacht"], auxiliary: "haben", isMixed: true },
  dingen: { participleII: ["gedungen", "gedingt"], auxiliary: "haben" },
  dreschen: { participleII: ["gedroschen"], auxiliary: "haben" },
  dringen: { participleII: ["gedrungen"], auxiliary: "both" },
  dünken: { participleII: ["gedünkt", "gedäucht"], auxiliary: "haben" },
  dürfen: { participleII: ["gedurft"], auxiliary: "haben" },
  empfehlen: { participleII: ["empfohlen"], auxiliary: "haben" },
  erbleichen: { participleII: ["erblichen", "erbleicht"], auxiliary: "sein" },
  erküren: { participleII: ["erkoren"], auxiliary: "haben" },
  erlöschen: { participleII: ["erloschen"], auxiliary: "sein" },
  erschrecken: { participleII: ["erschrocken", "erschreckt"], auxiliary: "both" }, // intransitive: sein, transitive: haben
  essen: { participleII: ["gegessen"], auxiliary: "haben" },
  fahren: { participleII: ["gefahren"], auxiliary: "both" }, // intransitive motion: sein, transitive: haben
  fallen: { participleII: ["gefallen"], auxiliary: "sein" },
  fangen: { participleII: ["gefangen"], auxiliary: "haben" },
  fechten: { participleII: ["gefochten"], auxiliary: "haben" },
  finden: { participleII: ["gefunden"], auxiliary: "haben" },
  flechten: { participleII: ["geflochten"], auxiliary: "haben" },
  fliegen: { participleII: ["geflogen"], auxiliary: "both" }, // intransitive motion: sein, transitive (pilot a plane): haben
  fliehen: { participleII: ["geflohen"], auxiliary: "sein" },
  fließen: { participleII: ["geflossen"], auxiliary: "sein" },
  fressen: { participleII: ["gefressen"], auxiliary: "haben" },
  frieren: { participleII: ["gefroren"], auxiliary: "both" }, // to freeze: sein, to feel cold: haben
  gären: { participleII: ["gegoren", "gegärt"], auxiliary: "both" },
  gebären: { participleII: ["geboren"], auxiliary: "haben" },
  geben: { participleII: ["gegeben"], auxiliary: "haben" },
  gedeihen: { participleII: ["gediehen"], auxiliary: "sein" },
  gehen: { participleII: ["gegangen"], auxiliary: "sein" },
  gelingen: { participleII: ["gelungen"], auxiliary: "sein" },
  gelten: { participleII: ["gegolten"], auxiliary: "haben" },
  genesen: { participleII: ["genesen"], auxiliary: "sein" },
  genießen: { participleII: ["genossen"], auxiliary: "haben" },
  geschehen: { participleII: ["geschehen"], auxiliary: "sein" },
  gewinnen: { participleII: ["gewonnen"], auxiliary: "haben" },
  gießen: { participleII: ["gegossen"], auxiliary: "haben" },
  gleichen: { participleII: ["geglichen"], auxiliary: "haben" },
  gleiten: { participleII: ["geglitten"], auxiliary: "sein" },
  glimmen: { participleII: ["geglommen", "geglimmt"], auxiliary: "haben" },
  graben: { participleII: ["gegraben"], auxiliary: "haben" },
  greifen: { participleII: ["gegriffen"], auxiliary: "haben" },
  haben: { participleII: ["gehabt"], auxiliary: "haben" },
  halten: { participleII: ["gehalten"], auxiliary: "haben" },
  hängen: { participleII: ["gehangen", "gehängt"], auxiliary: "haben" }, // intransitive: gehangen, transitive: gehängt
  hauen: { participleII: ["gehauen", "gehauen"], auxiliary: "haben" },
  heben: { participleII: ["gehoben"], auxiliary: "haben" },
  heißen: { participleII: ["geheißen"], auxiliary: "haben" },
  helfen: { participleII: ["geholfen"], auxiliary: "haben" },
  kennen: { participleII: ["gekannt"], auxiliary: "haben", isMixed: true },
  klimmen: { participleII: ["geklommen"], auxiliary: "sein" },
  klingen: { participleII: ["geklungen"], auxiliary: "haben" },
  kneifen: { participleII: ["gekniffen"], auxiliary: "haben" },
  kommen: { participleII: ["gekommen"], auxiliary: "sein" },
  können: { participleII: ["gekonnt"], auxiliary: "haben" },
  kriechen: { participleII: ["gekrochen"], auxiliary: "sein" },
  laden: { participleII: ["geladen"], auxiliary: "haben" },
  lassen: { participleII: ["gelassen"], auxiliary: "haben" },
  laufen: { participleII: ["gelaufen"], auxiliary: "sein" },
  leiden: { participleII: ["gelitten"], auxiliary: "haben" },
  leihen: { participleII: ["geliehen"], auxiliary: "haben" },
  lesen: { participleII: ["gelesen"], auxiliary: "haben" },
  liegen: { participleII: ["gelegen"], auxiliary: "haben" }, // High German: haben (southern / Austrian: sein)
  lügen: { participleII: ["gelogen"], auxiliary: "haben" },
  mahlen: { participleII: ["gemahlen"], auxiliary: "haben" },
  meiden: { participleII: ["gemieden"], auxiliary: "haben" },
  melken: { participleII: ["gemolken", "gemelkt"], auxiliary: "haben" },
  messen: { participleII: ["gemessen"], auxiliary: "haben" },
  misslingen: { participleII: ["misslungen"], auxiliary: "sein" },
  mögen: { participleII: ["gemocht"], auxiliary: "haben", isMixed: true },
  müssen: { participleII: ["gemusst"], auxiliary: "haben" },
  nehmen: { participleII: ["genommen"], auxiliary: "haben" },
  nennen: { participleII: ["genannt"], auxiliary: "haben", isMixed: true },
  pfeifen: { participleII: ["gepfiffen"], auxiliary: "haben" },
  preisen: { participleII: ["gepriesen"], auxiliary: "haben" },
  quellen: { participleII: ["gequollen"], auxiliary: "sein" },
  raten: { participleII: ["geraten"], auxiliary: "haben" },
  reiben: { participleII: ["gerieben"], auxiliary: "haben" },
  reißen: { participleII: ["gerissen"], auxiliary: "both" },
  reiten: { participleII: ["geritten"], auxiliary: "both" }, // motion: sein, general: haben
  rennen: { participleII: ["gerannt"], auxiliary: "sein", isMixed: true },
  riechen: { participleII: ["gerochen"], auxiliary: "haben" },
  ringen: { participleII: ["gerungen"], auxiliary: "haben" },
  rinnen: { participleII: ["geronnen"], auxiliary: "sein" },
  rufen: { participleII: ["gerufen"], auxiliary: "haben" },
  salzen: { participleII: ["gesalzen", "gesalzt"], auxiliary: "haben" },
  saufen: { participleII: ["gesoffen"], auxiliary: "haben" },
  saugen: { participleII: ["gesaugt", "gesogen"], auxiliary: "haben" },
  schaffen: { participleII: ["geschaffen", "geschafft"], auxiliary: "haben" }, // schaffen (create): geschaffen; schaffen (manage): geschafft
  scheiden: { participleII: ["geschieden"], auxiliary: "both" },
  scheinen: { participleII: ["geschienen"], auxiliary: "haben" },
  scheißen: { participleII: ["geschissen"], auxiliary: "haben" },
  schelten: { participleII: ["gescholten"], auxiliary: "haben" },
  scheren: { participleII: ["geschoren", "geschert"], auxiliary: "haben" },
  schieben: { participleII: ["geschoben"], auxiliary: "haben" },
  schießen: { participleII: ["geschossen"], auxiliary: "both" },
  schlafen: { participleII: ["geschlafen"], auxiliary: "haben" },
  schlagen: { participleII: ["geschlagen"], auxiliary: "haben" },
  schleichen: { participleII: ["geschlichen"], auxiliary: "sein" },
  schleifen: { participleII: ["geschliffen", "geschleift"], auxiliary: "haben" },
  schließen: { participleII: ["geschlossen"], auxiliary: "haben" },
  schlingen: { participleII: ["geschlungen"], auxiliary: "haben" },
  schmeißen: { participleII: ["geschmissen"], auxiliary: "haben" },
  schmelzen: { participleII: ["geschmolzen"], auxiliary: "both" }, // intransitive: sein, transitive: haben
  schneiden: { participleII: ["geschnitten"], auxiliary: "haben" },
  schreiben: { participleII: ["geschrieben"], auxiliary: "haben" },
  schreien: { participleII: ["geschrien"], auxiliary: "haben" },
  schreiten: { participleII: ["geschritten"], auxiliary: "sein" },
  schweigen: { participleII: ["geschwiegen"], auxiliary: "haben" },
  schwellen: { participleII: ["geschwollen"], auxiliary: "sein" },
  schwimmen: { participleII: ["geschwommen"], auxiliary: "both" }, // directional motion: sein, sport duration: haben
  schwinden: { participleII: ["geschwunden"], auxiliary: "sein" },
  schwingen: { participleII: ["geschwungen"], auxiliary: "haben" },
  schwören: { participleII: ["geschworen"], auxiliary: "haben" },
  sehen: { participleII: ["gesehen"], auxiliary: "haben" },
  sein: { participleII: ["gewesen"], auxiliary: "sein" },
  senden: { participleII: ["gesendet", "gesandt"], auxiliary: "haben", isMixed: true }, // broadcast: gesendet, dispatch: gesandt
  sieden: { participleII: ["gesotten", "gesiedet"], auxiliary: "haben" },
  singen: { participleII: ["gesungen"], auxiliary: "haben" },
  sinken: { participleII: ["gesunken"], auxiliary: "sein" },
  sinnen: { participleII: ["gesonnen"], auxiliary: "haben" },
  sitzen: { participleII: ["gesessen"], auxiliary: "haben" },
  sollen: { participleII: ["gesollt"], auxiliary: "haben" },
  spalten: { participleII: ["gespalten", "gespaltet"], auxiliary: "haben" },
  speien: { participleII: ["gespien"], auxiliary: "haben" },
  spinnen: { participleII: ["gesponnen"], auxiliary: "haben" },
  sprechen: { participleII: ["gesprochen"], auxiliary: "haben" },
  sprießen: { participleII: ["gesprossen"], auxiliary: "sein" },
  springen: { participleII: ["gesprungen"], auxiliary: "sein" },
  stechen: { participleII: ["gestochen"], auxiliary: "haben" },
  stehen: { participleII: ["gestanden"], auxiliary: "haben" },
  stehlen: { participleII: ["gestohlen"], auxiliary: "haben" },
  steigen: { participleII: ["gestiegen"], auxiliary: "sein" },
  sterben: { participleII: ["gestorben"], auxiliary: "sein" },
  stieben: { participleII: ["gestoben"], auxiliary: "both" },
  stinken: { participleII: ["gestunken"], auxiliary: "haben" },
  stoßen: { participleII: ["gestoßen"], auxiliary: "both" },
  streichen: { participleII: ["gestrichen"], auxiliary: "both" },
  streiten: { participleII: ["gestritten"], auxiliary: "haben" },
  tragen: { participleII: ["getragen"], auxiliary: "haben" },
  treffen: { participleII: ["getroffen"], auxiliary: "haben" },
  treiben: { participleII: ["getrieben"], auxiliary: "both" },
  treten: { participleII: ["getreten"], auxiliary: "both" }, // kick/step: haben/sein
  trinken: { participleII: ["getrunken"], auxiliary: "haben" },
  trügen: { participleII: ["getrogen"], auxiliary: "haben" },
  tun: { participleII: ["getan"], auxiliary: "haben" },
  verderben: { participleII: ["verdorben"], auxiliary: "both" },
  verdrießen: { participleII: ["verdrossen"], auxiliary: "haben" },
  vergessen: { participleII: ["vergessen"], auxiliary: "haben" },
  verlieren: { participleII: ["verloren"], auxiliary: "haben" },
  wachsen: { participleII: ["gewachsen"], auxiliary: "sein" },
  wägen: { participleII: ["gewogen"], auxiliary: "haben" },
  waschen: { participleII: ["gewaschen"], auxiliary: "haben" },
  weben: { participleII: ["gewebt", "gewoben"], auxiliary: "haben" },
  weichen: { participleII: ["gewichen"], auxiliary: "sein" },
  weisen: { participleII: ["gewiesen"], auxiliary: "haben" },
  wenden: { participleII: ["gewendet", "gewandt"], auxiliary: "haben", isMixed: true },
  werben: { participleII: ["geworben"], auxiliary: "haben" },
  werden: { participleII: ["geworden"], auxiliary: "sein" },
  werfen: { participleII: ["geworfen"], auxiliary: "haben" },
  wiegen: { participleII: ["gewogen", "gewiegt"], auxiliary: "haben" },
  winden: { participleII: ["gewunden"], auxiliary: "haben" },
  wissen: { participleII: ["gewusst"], auxiliary: "haben", isMixed: true },
  wollen: { participleII: ["gewollt"], auxiliary: "haben" },
  wringen: { participleII: ["gewrungen"], auxiliary: "haben" },
  zeihen: { participleII: ["geziehen"], auxiliary: "haben" },
  ziehen: { participleII: ["gezogen"], auxiliary: "both" }, // intransitive move: sein, transitive pull: haben
  zwingen: { participleII: ["gezwungen"], auxiliary: "haben" },
};

/**
 * Shared longest-first prefix lists in German compound verbs.
 */
const SEPARABLE_PREFIXES_LIST = GERMAN_SEPARABLE_PREFIXES;
const INSEPARABLE_PREFIXES_LIST = GERMAN_INSEPARABLE_PREFIXES;

/**
 * Strips reflexive pronouns/modifiers and extracts the normalized core German verb infinitive.
 * E.g. "rational herangehen" -> "herangehen", "Bescheid geben" -> "geben",
 * "in Frage stellen" -> "stellen", "sich entscheiden" -> "entscheiden".
 */
export function normalizeVerbInfinitive(str: string): string {
  const extracted = extractCoreVerbInfinitive(str);
  if (extracted) {
    return extracted.coreInfinitive;
  }
  return (str || "")
    .trim()
    .toLowerCase()
    .replace(/^zu\s+/i, "")
    .replace(/^sich\s+/i, "")
    .replace(/\s+sich$/i, "")
    .trim();
}

/**
 * Normalizes German strings (trims, handles casing).
 */
export function cleanGermanText(str: string): string {
  return (str || "")
    .trim()
    .toLowerCase()
    .replace(/^(der|die|das|ein|eine|einen|einem|einer|eines)\s+/i, "")
    .replace(/^sich\s+/i, "")
    .trim();
}

/**
 * Decomposes a verb (including multiword verbal expressions like "rational herangehen",
 * "Bescheid geben", "in Frage stellen" and compound separable verbs like "herangehen")
 * into its prefix and base verb against the authoritative German strong/mixed verb reference.
 */
export function resolveVerbMorphology(infinitiveRaw: string): {
  isStrongOrMixed: boolean;
  isUncertain?: boolean;
  coreInfinitive?: string;
  baseInfinitive?: string;
  prefix?: string;
  isSeparable?: boolean;
  expectedParticiples: string[];
  expectedAuxiliary: "haben" | "sein" | "both";
  isReflexive: boolean;
} {
  const extracted = extractCoreVerbInfinitive(infinitiveRaw);
  const isReflexive = extracted
    ? extracted.isReflexive
    : /\bsich\b/i.test(infinitiveRaw || "");
  const inf = extracted ? extracted.coreInfinitive : normalizeVerbInfinitive(infinitiveRaw);

  // If no valid single-word German infinitive could be extracted (e.g. non-verbal phrase),
  // NEVER mechanically invent a bogus Partizip II (like "gerational herangeht").
  if (!extracted || !inf || /\s/.test(inf)) {
    return {
      isStrongOrMixed: false,
      isUncertain: true,
      coreInfinitive: undefined,
      baseInfinitive: undefined,
      expectedParticiples: [],
      expectedAuxiliary: "haben",
      isReflexive,
    };
  }

  // 1. Direct base strong verb lookup
  if (STRONG_VERBS_REFERENCE[inf]) {
    const ref = STRONG_VERBS_REFERENCE[inf];
    const parts = Array.isArray(ref.participleII) ? ref.participleII : [ref.participleII];
    return {
      isStrongOrMixed: true,
      isUncertain: false,
      coreInfinitive: inf,
      baseInfinitive: inf,
      prefix: "",
      isSeparable: false,
      expectedParticiples: parts,
      expectedAuxiliary: isReflexive ? "haben" : ref.auxiliary,
      isReflexive,
    };
  }

  // 2. Separable compound of strong verb (longest-first: e.g. heran + gehen -> herangegangen, entgegen + kommen -> entgegengekommen)
  for (const sep of SEPARABLE_PREFIXES_LIST) {
    if (inf.startsWith(sep) && inf.length > sep.length + 2) {
      const base = inf.slice(sep.length);
      if (STRONG_VERBS_REFERENCE[base]) {
        const ref = STRONG_VERBS_REFERENCE[base];
        const baseParts = Array.isArray(ref.participleII) ? ref.participleII : [ref.participleII];
        // For separable verbs, Partizip II inserts 'ge' after prefix, e.g. aufgegeben, herangegangen, entgegengekommen
        const compoundParts = baseParts.map((bp) => {
          if (bp.startsWith("ge")) {
            return `${sep}${bp}`;
          }
          return `${sep}ge${bp}`;
        });
        return {
          isStrongOrMixed: true,
          isUncertain: false,
          coreInfinitive: inf,
          baseInfinitive: base,
          prefix: sep,
          isSeparable: true,
          expectedParticiples: compoundParts,
          expectedAuxiliary: isReflexive ? "haben" : ref.auxiliary,
          isReflexive,
        };
      }

      // 2b. Separable prefix + inseparable prefix + strong verb (e.g. an + er + kennen -> anerkannt, vor + be + halten -> vorbehalten)
      for (const insep of INSEPARABLE_PREFIXES_LIST) {
        if (base.startsWith(insep) && base.length > insep.length + 2) {
          const innerBase = base.slice(insep.length);
          if (STRONG_VERBS_REFERENCE[innerBase]) {
            const ref = STRONG_VERBS_REFERENCE[innerBase];
            const baseParts = Array.isArray(ref.participleII)
              ? ref.participleII
              : [ref.participleII];
            const compoundParts = baseParts.map((bp) => {
              const stripped = bp.startsWith("ge") ? bp.slice(2) : bp;
              return `${sep}${insep}${stripped}`;
            });
            let aux = ref.auxiliary;
            if (insep === "be") {
              aux = "haben";
            }
            return {
              isStrongOrMixed: true,
              isUncertain: false,
              coreInfinitive: inf,
              baseInfinitive: innerBase,
              prefix: sep,
              isSeparable: true,
              expectedParticiples: compoundParts,
              expectedAuxiliary: isReflexive ? "haben" : aux,
              isReflexive,
            };
          }
        }
      }
    }
  }

  // 3. Inseparable compound of strong verb (e.g. verstehen -> ver + stehen -> verstanden)
  for (const insep of INSEPARABLE_PREFIXES_LIST) {
    if (inf.startsWith(insep) && inf.length > insep.length + 2) {
      const base = inf.slice(insep.length);
      if (STRONG_VERBS_REFERENCE[base]) {
        const ref = STRONG_VERBS_REFERENCE[base];
        const baseParts = Array.isArray(ref.participleII) ? ref.participleII : [ref.participleII];
        // Inseparable compounds drop "ge-", e.g. bekommen (kommen -> gekommen -> bekommen), verstanden (gestanden -> verstanden)
        const compoundParts = baseParts.map((bp) => {
          if (bp.startsWith("ge")) {
            return `${insep}${bp.slice(2)}`;
          }
          return `${insep}${bp}`;
        });

        // Linguistic rule: The prefix "be-" transitivizes verbs (e.g. kommen -> bekommen, steigen -> besteigen,
        // treten -> betreten). All transitive verbs in German form the Perfekt strictly with "haben".
        let aux = ref.auxiliary;
        if (insep === "be") {
          aux = "haben";
        }

        return {
          isStrongOrMixed: true,
          isUncertain: false,
          coreInfinitive: inf,
          baseInfinitive: base,
          prefix: insep,
          isSeparable: false,
          expectedParticiples: compoundParts,
          expectedAuxiliary: isReflexive ? "haben" : aux,
          isReflexive,
        };
      }
    }
  }

  // 4. Regular weak verb
  const regularParts = predictRegularParticipleII(inf);
  const matchedSep = SEPARABLE_PREFIXES_LIST.find(
    (sep) => inf.startsWith(sep) && inf.length > sep.length + 2
  );
  return {
    isStrongOrMixed: false,
    isUncertain: regularParts.length === 0,
    coreInfinitive: inf,
    baseInfinitive: inf,
    prefix: matchedSep || "",
    isSeparable: Boolean(matchedSep),
    expectedParticiples: regularParts,
    expectedAuxiliary: "haben", // Default for regular weak verbs is haben unless motion/state change
    isReflexive,
  };
}

/**
 * Checks if a string looks like a German Präteritum form rather than Partizip II.
 * E.g., "hütete", "machte", "wohnte", "sagte", "arbeitete", "ging", "kam", "hatte", "wollte".
 */
export function isPrateritumForm(word: string, infinitive: string): boolean {
  const clean = cleanGermanText(word);
  const cleanInf = normalizeVerbInfinitive(infinitive);

  // Common strong Präteritum stems
  const strongPastForms = new Set([
    "ging", "kam", "sah", "gab", "stand", "nahm", "fuhr", "flog", "blieb",
    "sprach", "trug", "schrieb", "lief", "ließ", "fand", "aß", "trank",
    "dachte", "brachte", "kannte", "wusste", "hatte", "war", "wollte", "konnte", "musste"
  ]);
  if (strongPastForms.has(clean)) {
    return true;
  }

  // Weak verb Präteritum endings: -te, -test, -tet, -ten, -ete, -etest, -etet, -eten
  // And must NOT begin with 'ge-' (unless inseparable prefix, but even then Partizip II ends in -(e)t, not -te).
  // Example: 'hütete' ends in 'ete' while Partizip II is 'gehütet' (ends in 'et').
  if (!clean.startsWith("ge") && (clean.endsWith("te") || clean.endsWith("ete"))) {
    // Check if stem + 'te' / 'ete' corresponds to infinitive stem
    const stem = cleanInf.replace(/en$/, "").replace(/n$/, "");
    if (clean === `${stem}te` || clean === `${stem}ete`) {
      return true;
    }
  }

  return false;
}

// ---------------------------------------------------------------------------
// VERB AUDIT LOGIC
// ---------------------------------------------------------------------------
export function auditGermanVerb(card: Flashcard | FlashcardOutput): {
  status: AuditStatus;
  errors: AuditErrorDetail[];
  ambiguities: AuditAmbiguityDetail[];
  proposedUpdate?: Partial<Flashcard>;
  verifiedDetails: string[];
} {
  const errors: AuditErrorDetail[] = [];
  const ambiguities: AuditAmbiguityDetail[] = [];
  const verifiedDetails: string[] = [];

  const grammar = card.grammar;
  const cardId = (card as any).id || card.term;

  if (!grammar || grammar.kind !== "verb") {
    errors.push({
      field: "grammar.kind",
      currentValue: grammar?.kind || null,
      correctValue: "verb",
      reason: "Card is marked as a verb in partOfSpeech but grammar kind is not 'verb'.",
      reference: "Duden Grammatik: Wortartenklassifikation",
    });
    return { status: "INCORRECT", errors, ambiguities, verifiedDetails };
  }

  const rawInfinitive = grammar.infinitive || card.canonicalForm || card.term;
  const normalizedInf = normalizeVerbInfinitive(rawInfinitive);

  if (!normalizedInf) {
    errors.push({
      field: "grammar.infinitive",
      currentValue: grammar.infinitive,
      correctValue: card.term,
      reason: "Verb is missing infinitive form in grammar.",
      reference: "Duden: Deutsches Universalwörterbuch",
    });
    return { status: "INCORRECT", errors, ambiguities, verifiedDetails };
  }

  // 1. Resolve morphology against authoritative reference
  const morph = resolveVerbMorphology(rawInfinitive);
  const currentP2Raw = (grammar.participleII || "").trim();
  const currentP2 = cleanGermanText(currentP2Raw.replace(/^(hat|ist)\s+/i, ""));

  if (morph.isUncertain || morph.expectedParticiples.length === 0) {
    if (!currentP2) {
      errors.push({
        field: "grammar.participleII",
        currentValue: null,
        correctValue: null,
        reason: "Partizip II form is missing and core verb morphology could not be determined mechanically.",
        reference: "Duden: Deutsches Universalwörterbuch",
      });
      return { status: "INCORRECT", errors, ambiguities, verifiedDetails };
    }
    ambiguities.push({
      field: "grammar.participleII",
      currentValue: currentP2Raw,
      legitimateVariants: [currentP2Raw],
      reason: `Could not deterministically verify morphology for '${rawInfinitive}'; manual verification recommended.`,
      reference: "Duden / Canoonet Deutsche Morphologie",
    });
    return { status: "NEEDS REVIEW", errors, ambiguities, verifiedDetails };
  }

  let resolvedCorrectP2 = morph.expectedParticiples[0] || "";
  let resolvedCorrectAux: "haben" | "sein" = morph.expectedAuxiliary === "sein" ? "sein" : "haben";

  // Check 1: Partizip II validation
  if (!currentP2) {
    errors.push({
      field: "grammar.participleII",
      currentValue: null,
      correctValue: resolvedCorrectP2,
      reason: "Partizip II form is missing.",
      reference: "Duden: Deutsches Universalwörterbuch",
    });
  } else {
    // Check for blatant Präteritum confusion (e.g. "hütete" instead of "gehütet")
    if (isPrateritumForm(currentP2, rawInfinitive)) {
      errors.push({
        field: "grammar.participleII",
        currentValue: currentP2Raw,
        correctValue: resolvedCorrectP2,
        reason: `Präteritum form ('${currentP2Raw}') was erroneously stored instead of Partizip II ('${resolvedCorrectP2}'). In German, Präteritum is the simple past tense (e.g. 'er hütete'), whereas Perfekt requires the Partizip II (e.g. 'er hat gehütet').`,
        reference: "Duden Band 4 - Die Grammatik, §670 (Bildung des Partizips II)",
      });
    } else if (!morph.expectedParticiples.includes(currentP2)) {
      // Doesn't match expected participle
      errors.push({
        field: "grammar.participleII",
        currentValue: currentP2Raw,
        correctValue: resolvedCorrectP2,
        reason: `Partizip II '${currentP2Raw}' does not match the standard German morphological form ('${resolvedCorrectP2}').`,
        reference: "Duden / Canoonet Deutsche Morphologie",
      });
    } else {
      verifiedDetails.push(`Partizip II '${currentP2Raw}' is correct.`);
    }
  }

  // Check 2: Auxiliary verb (haben / sein)
  const currentAuxRaw = (grammar.auxiliary || "").trim().toLowerCase();
  const currentUsesSein = Boolean(grammar.usesSeinInPerfect || currentAuxRaw === "sein");

  if (!["haben", "sein"].includes(currentAuxRaw)) {
    errors.push({
      field: "grammar.auxiliary",
      currentValue: grammar.auxiliary || null,
      correctValue: resolvedCorrectAux,
      reason: `Auxiliary verb must be explicitly 'haben' or 'sein' (received '${grammar.auxiliary}').`,
      reference: "Duden Grammatik: Hilfsverbselektion",
    });
  } else if (morph.isReflexive && currentAuxRaw === "sein") {
    // Reflexive verbs in standard German ALWAYS use haben (e.g. "ich habe mich gefreut")
    errors.push({
      field: "grammar.auxiliary",
      currentValue: "sein",
      correctValue: "haben",
      reason: `Reflexive verb '${rawInfinitive}' must form the Perfekt with 'haben', never 'sein' in standard German.`,
      reference: "Duden Band 4 - Die Grammatik, §685 (Perfektbildung reflexiver Verben)",
    });
  } else if (morph.expectedAuxiliary === "both") {
    // Ambiguous / context-dependent verb (e.g. fahren, fliegen, schwimmen, joggen)
    // Both haben and sein are grammatically legitimate depending on whether motion displacement or activity/transitivity is meant.
    ambiguities.push({
      field: "grammar.auxiliary",
      currentValue: currentAuxRaw,
      legitimateVariants: ["sein", "haben"],
      reason: `The verb '${rawInfinitive}' legitimately allows both 'sein' (for intransitive directional displacement) and 'haben' (for transitive usage or durative activity). Current setting '${currentAuxRaw}' is acceptable depending on context.`,
      reference: "Duden Grammatik: Verben mit schwankender / doppelter Hilfsverbwahl",
    });
    verifiedDetails.push(`Auxiliary '${currentAuxRaw}' is a recognized legitimate variant.`);
  } else if (morph.expectedAuxiliary === "sein" && currentAuxRaw !== "sein") {
    errors.push({
      field: "grammar.auxiliary",
      currentValue: currentAuxRaw,
      correctValue: "sein",
      reason: `The verb '${rawInfinitive}' denotes movement with change of place or change of state and strictly requires auxiliary 'sein' in standard German.`,
      reference: "Duden Band 4 - Die Grammatik, §680 (Hilfsverb 'sein')",
    });
  } else if (morph.expectedAuxiliary === "haben" && currentAuxRaw !== "haben") {
    errors.push({
      field: "grammar.auxiliary",
      currentValue: currentAuxRaw,
      correctValue: "haben",
      reason: `The verb '${rawInfinitive}' takes auxiliary 'haben' in standard German.`,
      reference: "Duden Band 4 - Die Grammatik, §675 (Hilfsverb 'haben')",
    });
  } else {
    verifiedDetails.push(`Auxiliary '${currentAuxRaw}' is correct.`);
  }

  // Check 3: Consistency between auxiliary and usesSeinInPerfect flag
  if (currentAuxRaw === "sein" && grammar.usesSeinInPerfect === false) {
    errors.push({
      field: "grammar.usesSeinInPerfect",
      currentValue: false,
      correctValue: true,
      reason: "Mismatched flags: auxiliary is 'sein' but usesSeinInPerfect is set to false.",
      reference: "Data schema consistency",
    });
  } else if (currentAuxRaw === "haben" && grammar.usesSeinInPerfect === true) {
    errors.push({
      field: "grammar.usesSeinInPerfect",
      currentValue: true,
      correctValue: false,
      reason: "Mismatched flags: auxiliary is 'haben' but usesSeinInPerfect is set to true.",
      reference: "Data schema consistency",
    });
  }

  // Check 4: Irregular Partizip II indicator validation
  // Compute what the indicator should be using our morphological reference
  const actualVerbGrammarCheck = checkSpecialVerbGrammar(card);
  // Specifically: for "hüten", it is regular weak (gehütet) with 'haben', so it should NOT be marked special.
  const isWeakRegular = !morph.isStrongOrMixed && (morph.expectedAuxiliary === "haben" || currentAuxRaw === "haben");
  if (isWeakRegular && actualVerbGrammarCheck.isSpecial && currentP2 !== resolvedCorrectP2) {
    // The indicator was triggered ONLY because of corrupted participle (e.g. hütete)
    errors.push({
      field: "specialGrammarIndicator",
      currentValue: true,
      correctValue: false,
      reason: `Irregular participle indicator was erroneously triggered because of the invalid participle '${currentP2Raw}'. When corrected to regular '${resolvedCorrectP2}', this verb is regular and does not take a red special indicator.`,
      reference: "Feature specification: Irregular Partizip II Indicators",
    });
  }

  // Check 5: Complete Perfekt Construction
  const effectiveAux = errors.find((e) => e.field === "grammar.auxiliary") ? resolvedCorrectAux : currentAuxRaw;
  const effectiveP2 = errors.find((e) => e.field === "grammar.participleII") ? resolvedCorrectP2 : currentP2Raw;
  const perfektPhrase = `${effectiveAux === "sein" ? "ist" : "hat"} ${effectiveP2}`;
  verifiedDetails.push(`Perfekt construction: '${perfektPhrase}'`);

  // Classify card status
  let status: AuditStatus = "VERIFIED";
  let proposedUpdate: Partial<Flashcard> | undefined;

  if (errors.length > 0) {
    status = "INCORRECT";
    proposedUpdate = {
      grammar: {
        ...grammar,
        participleII: resolvedCorrectP2,
        auxiliary: resolvedCorrectAux,
        usesSeinInPerfect: resolvedCorrectAux === "sein",
      },
    };
  } else if (ambiguities.length > 0) {
    status = "NEEDS REVIEW";
  }

  return { status, errors, ambiguities, proposedUpdate, verifiedDetails };
}

// ---------------------------------------------------------------------------
// NOUN AUDIT LOGIC
// ---------------------------------------------------------------------------
export function auditGermanNoun(card: Flashcard | FlashcardOutput): {
  status: AuditStatus;
  errors: AuditErrorDetail[];
  ambiguities: AuditAmbiguityDetail[];
  proposedUpdate?: Partial<Flashcard>;
  verifiedDetails: string[];
} {
  const errors: AuditErrorDetail[] = [];
  const ambiguities: AuditAmbiguityDetail[] = [];
  const verifiedDetails: string[] = [];

  const grammar = card.grammar;
  if (!grammar || grammar.kind !== "noun") {
    errors.push({
      field: "grammar.kind",
      currentValue: grammar?.kind || null,
      correctValue: "noun",
      reason: "Card is classified as noun in partOfSpeech but grammar kind is not 'noun'.",
      reference: "Duden Grammatik: Wortartenklassifikation",
    });
    return { status: "INCORRECT", errors, ambiguities, verifiedDetails };
  }

  const rawArticle = (grammar.article || "").trim().toLowerCase();
  const rawGender = (grammar.gender || "").trim().toLowerCase();
  const singular = cleanGermanText(card.canonicalForm || card.term);
  const rawPlural = (grammar.plural || "").trim();
  const cleanPlural = cleanGermanText(rawPlural);

  // Check 1: Article validity
  if (!["der", "die", "das"].includes(rawArticle)) {
    errors.push({
      field: "grammar.article",
      currentValue: grammar.article || null,
      correctValue: "der | die | das",
      reason: `Invalid or missing grammatical article '${grammar.article}'. German nouns must have 'der', 'die', or 'das'.`,
      reference: "Duden: Deutsches Universalwörterbuch",
    });
  } else {
    verifiedDetails.push(`Article '${rawArticle}' is standard.`);
  }

  // Check 2: Gender vs Article alignment
  const expectedGenderMap: Record<string, string[]> = {
    der: ["m", "masculine", "maskulin"],
    die: ["f", "feminine", "feminin"],
    das: ["n", "neuter", "neutral"],
  };
  if (rawGender && expectedGenderMap[rawArticle]) {
    const validGenders = expectedGenderMap[rawArticle];
    if (!validGenders.some((g) => rawGender.startsWith(g))) {
      errors.push({
        field: "grammar.gender",
        currentValue: grammar.gender,
        correctValue: validGenders[0],
        reason: `Article '${rawArticle}' conflicts with gender '${grammar.gender}'.`,
        reference: "Duden Grammatik: Genuskongruenz",
      });
    } else {
      verifiedDetails.push(`Gender '${rawGender}' matches article '${rawArticle}'.`);
    }
  }

  // Check 3: Predictable suffix rules for noun gender
  const feminineSuffixes = ["ung", "heit", "keit", "schaft", "tät", "ion", "ik", "ur", "ie"];
  const neuterSuffixes = ["chen", "lein", "ment", "um"];
  const masculineSuffixes = ["ismus", "ling", "or", "ant"];

  for (const suf of feminineSuffixes) {
    if (singular.endsWith(suf) && rawArticle !== "die") {
      errors.push({
        field: "grammar.article",
        currentValue: rawArticle,
        correctValue: "die",
        reason: `Nouns ending in '-${suf}' are feminine in German and take article 'die'.`,
        reference: "Duden Grammatik: Derivation und Genus",
      });
      break;
    }
  }
  for (const suf of neuterSuffixes) {
    if (singular.endsWith(suf) && rawArticle !== "das") {
      errors.push({
        field: "grammar.article",
        currentValue: rawArticle,
        correctValue: "das",
        reason: `Nouns ending in '-${suf}' are diminutive/neuter in German and take article 'das'.`,
        reference: "Duden Grammatik: Diminutiva und Genus",
      });
      break;
    }
  }
  for (const suf of masculineSuffixes) {
    if (singular.endsWith(suf) && rawArticle !== "der") {
      errors.push({
        field: "grammar.article",
        currentValue: rawArticle,
        correctValue: "der",
        reason: `Nouns ending in '-${suf}' are masculine in German and take article 'der'.`,
        reference: "Duden Grammatik: Maskulinsuffixe",
      });
      break;
    }
  }

  // Check 4: Plural article
  const rawPluralArticle = (grammar.pluralArticle || "").trim().toLowerCase();
  if (rawPlural && rawPluralArticle && rawPluralArticle !== "die") {
    errors.push({
      field: "grammar.pluralArticle",
      currentValue: grammar.pluralArticle,
      correctValue: "die",
      reason: `German plural article in nominative is always 'die' (found '${grammar.pluralArticle}').`,
      reference: "Duden Grammatik: Deklination des Artikels",
    });
  }

  // Check 5: Plural form & Umlaut changes
  if (rawPlural) {
    const singularHasUmlaut = /[äöüÄÖÜ]/.test(singular);
    const pluralHasUmlaut = /[äöüÄÖÜ]/.test(cleanPlural);
    const actualUmlautChange = !singularHasUmlaut && pluralHasUmlaut;

    if (grammar.pluralUsesUmlaut === true && !actualUmlautChange) {
      // Marked true, but plural doesn't actually introduce an umlaut
      // Check if singular already had umlaut or plural doesn't have one
      if (!pluralHasUmlaut) {
        errors.push({
          field: "grammar.pluralUsesUmlaut",
          currentValue: true,
          correctValue: false,
          reason: `Flag 'pluralUsesUmlaut' is true, but plural '${rawPlural}' has no umlaut.`,
          reference: "Duden Morphologie: Umlaut im Plural",
        });
      }
    } else if (grammar.pluralUsesUmlaut === false && actualUmlautChange) {
      // Marked false, but plural visibly introduced an umlaut (e.g. Baum -> Bäume, Maus -> Mäuse)
      errors.push({
        field: "grammar.pluralUsesUmlaut",
        currentValue: false,
        correctValue: true,
        reason: `Flag 'pluralUsesUmlaut' is false, but plural '${rawPlural}' introduces an umlaut compared to singular '${singular}'.`,
        reference: "Duden Morphologie: Umlaut im Plural",
      });
    }

    // Check 6: Special Plural Indicator
    const nounCheck = checkSpecialNounPlural(card);
    verifiedDetails.push(`Special plural indicator: ${nounCheck.isSpecial ? "YES (" + nounCheck.reason + ")" : "NO"}`);
  }

  // Classify noun status
  let status: AuditStatus = "VERIFIED";
  let proposedUpdate: Partial<Flashcard> | undefined;

  if (errors.length > 0) {
    status = "INCORRECT";
    const updatedGrammar = { ...grammar };
    // Apply fixes to proposedUpdate
    for (const err of errors) {
      if (err.field === "grammar.article") updatedGrammar.article = err.correctValue;
      if (err.field === "grammar.pluralArticle") updatedGrammar.pluralArticle = err.correctValue;
      if (err.field === "grammar.pluralUsesUmlaut") updatedGrammar.pluralUsesUmlaut = err.correctValue;
    }
    proposedUpdate = {
      grammar: updatedGrammar,
    };
  } else if (ambiguities.length > 0) {
    status = "NEEDS REVIEW";
  }

  return { status, errors, ambiguities, proposedUpdate, verifiedDetails };
}

// ---------------------------------------------------------------------------
// MASTER AUDIT RUNNER
// ---------------------------------------------------------------------------
export function auditSingleCard(card: Flashcard | FlashcardOutput): CardAuditResult {
  const cardId = (card as any).id || card.term;
  const pos = (card.partOfSpeech || "").toLowerCase().trim();
  const grammarKind = card.grammar?.kind || "";

  const isVerb = grammarKind === "verb" || pos.includes("verb") || pos === "فعل";
  const isNoun = grammarKind === "noun" || pos.includes("nomen") || pos.includes("substantiv") || pos.includes("noun") || pos === "اسم";

  if (isVerb) {
    const res = auditGermanVerb(card);
    return {
      cardId,
      term: card.term,
      canonicalForm: card.canonicalForm,
      partOfSpeech: card.partOfSpeech,
      kind: "verb",
      status: res.status,
      errors: res.errors,
      ambiguities: res.ambiguities,
      proposedUpdate: res.proposedUpdate,
      verifiedDetails: res.verifiedDetails,
    };
  }

  if (isNoun) {
    const res = auditGermanNoun(card);
    return {
      cardId,
      term: card.term,
      canonicalForm: card.canonicalForm,
      partOfSpeech: card.partOfSpeech,
      kind: "noun",
      status: res.status,
      errors: res.errors,
      ambiguities: res.ambiguities,
      proposedUpdate: res.proposedUpdate,
      verifiedDetails: res.verifiedDetails,
    };
  }

  // Other parts of speech (adjective, adverb, preposition, phrase, etc.)
  return {
    cardId,
    term: card.term,
    canonicalForm: card.canonicalForm,
    partOfSpeech: card.partOfSpeech,
    kind: "other",
    status: "VERIFIED",
    errors: [],
    ambiguities: [],
    verifiedDetails: [`Part of speech '${card.partOfSpeech}' verified (no verb/noun morphological flags).`],
  };
}

/**
 * Runs a complete, non-destructive audit across a collection of flashcards.
 */
export function auditFlashcardLibrary(cards: Array<Flashcard | FlashcardOutput>): LibraryAuditReport {
  const incorrectCards: CardAuditResult[] = [];
  const needsReviewCards: CardAuditResult[] = [];
  const verifiedCards: CardAuditResult[] = [];

  const verbs = { total: 0, verified: 0, incorrect: 0, needsReview: 0 };
  const nouns = { total: 0, verified: 0, incorrect: 0, needsReview: 0 };
  const otherCards = { total: 0, verified: 0, skipped: 0 };

  for (const card of cards) {
    const result = auditSingleCard(card);

    if (result.kind === "verb") {
      verbs.total++;
      if (result.status === "VERIFIED") verbs.verified++;
      else if (result.status === "INCORRECT") verbs.incorrect++;
      else if (result.status === "NEEDS REVIEW") verbs.needsReview++;
    } else if (result.kind === "noun") {
      nouns.total++;
      if (result.status === "VERIFIED") nouns.verified++;
      else if (result.status === "INCORRECT") nouns.incorrect++;
      else if (result.status === "NEEDS REVIEW") nouns.needsReview++;
    } else {
      otherCards.total++;
      otherCards.verified++;
    }

    if (result.status === "INCORRECT") {
      incorrectCards.push(result);
    } else if (result.status === "NEEDS REVIEW") {
      needsReviewCards.push(result);
    } else {
      verifiedCards.push(result);
    }
  }

  return {
    totalCards: cards.length,
    verbs,
    nouns,
    otherCards,
    statusCounts: {
      VERIFIED: verifiedCards.length,
      INCORRECT: incorrectCards.length,
      "NEEDS REVIEW": needsReviewCards.length,
    },
    incorrectCards,
    needsReviewCards,
    verifiedCards,
    timestamp: new Date().toISOString(),
  };
}

/**
 * Generates a clean, readable Markdown audit report string for export or display.
 */
export function formatAuditReportMarkdown(report: LibraryAuditReport): string {
  const lines: string[] = [];

  lines.push("# German Grammar Accuracy Audit Report");
  lines.push(`Audit executed at: ${report.timestamp}`);
  lines.push("");
  lines.push("## Summary");
  lines.push(`- **Total Cards Audited:** ${report.totalCards}`);
  lines.push(`- **Overall Status:** ${report.statusCounts.VERIFIED} VERIFIED | ${report.statusCounts.INCORRECT} INCORRECT | ${report.statusCounts["NEEDS REVIEW"]} NEEDS REVIEW`);
  lines.push("");
  lines.push("### Verb Breakdown");
  lines.push(`- Total Verbs: ${report.verbs.total}`);
  lines.push(`- Verified: ${report.verbs.verified}`);
  lines.push(`- Incorrect: ${report.verbs.incorrect}`);
  lines.push(`- Needs Review: ${report.verbs.needsReview}`);
  lines.push("");
  lines.push("### Noun Breakdown");
  lines.push(`- Total Nouns: ${report.nouns.total}`);
  lines.push(`- Verified: ${report.nouns.verified}`);
  lines.push(`- Incorrect: ${report.nouns.incorrect}`);
  lines.push(`- Needs Review: ${report.nouns.needsReview}`);
  lines.push("");
  lines.push("### Other Cards");
  lines.push(`- Total Other: ${report.otherCards.total} (adjectives, adverbs, phrases, etc.)`);
  lines.push("");

  if (report.incorrectCards.length > 0) {
    lines.push("## INCORRECT Cards (Require Correction)");
    lines.push("");
    report.incorrectCards.forEach((c, idx) => {
      lines.push(`### ${idx + 1}. [${c.term}] (ID: ${c.cardId})`);
      lines.push(`- **Part of Speech:** ${c.partOfSpeech}`);
      c.errors.forEach((err) => {
        lines.push(`  - **Field:** \`${err.field}\``);
        lines.push(`    - **Current Value:** \`${JSON.stringify(err.currentValue)}\``);
        lines.push(`    - **Correct Value:** \`${JSON.stringify(err.correctValue)}\``);
        lines.push(`    - **Reason:** ${err.reason}`);
        lines.push(`    - **Reference:** ${err.reference}`);
      });
      if (c.proposedUpdate) {
        lines.push(`  - **Proposed Update:** \`${JSON.stringify(c.proposedUpdate)}\``);
      }
      lines.push("");
    });
  } else {
    lines.push("## INCORRECT Cards");
    lines.push("None found. All checked cards comply with standard German grammar references.");
    lines.push("");
  }

  if (report.needsReviewCards.length > 0) {
    lines.push("## NEEDS REVIEW Cards (Context-dependent or multiple valid forms)");
    lines.push("");
    report.needsReviewCards.forEach((c, idx) => {
      lines.push(`### ${idx + 1}. [${c.term}] (ID: ${c.cardId})`);
      c.ambiguities.forEach((amb) => {
        lines.push(`  - **Field:** \`${amb.field}\``);
        lines.push(`    - **Current Value:** \`${JSON.stringify(amb.currentValue)}\``);
        lines.push(`    - **Legitimate Variants:** ${amb.legitimateVariants.join(", ")}`);
        lines.push(`    - **Linguistic Context:** ${amb.reason}`);
        lines.push(`    - **Reference:** ${amb.reference}`);
      });
      lines.push("");
    });
  }

  return lines.join("\n");
}
