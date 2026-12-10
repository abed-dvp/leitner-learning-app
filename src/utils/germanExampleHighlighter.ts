import type { GrammarData } from "../types";

export interface HighlightSegment {
  text: string;
  highlighted: boolean;
  auxiliaryHighlighted?: boolean;
}

export interface HighlightExampleOptions {
  highlightSeinAuxiliary?: boolean;
}

export interface HighlightTarget {
  term?: string | null;
  canonicalForm?: string | null;
  partOfSpeech?: string | null;
  grammar?: GrammarData | null;
}

interface WordToken {
  text: string;
  lower: string;
  start: number;
  end: number;
  wordIndex: number;
}

/**
 * Always-separable German verb prefixes, sorted longest-first so compound prefixes
 * (e.g. "zurück", "entgegen", "vorbei", "heraus", "zusammen") match before shorter ones.
 */
const ALWAYS_SEPARABLE_PREFIXES = [
  "gegenüber",
  "entgegen",
  "herunter",
  "hinunter",
  "zusammen",
  "zwischen",
  "entlang",
  "herüber",
  "hinüber",
  "vorüber",
  "zurecht",
  "heraus",
  "herein",
  "herauf",
  "herbei",
  "hervor",
  "hinaus",
  "hinein",
  "hinauf",
  "hinweg",
  "nieder",
  "runter",
  "voraus",
  "vorbei",
  "vorher",
  "weiter",
  "zurück",
  "empor",
  "herab",
  "heran",
  "herum",
  "hinab",
  "hinan",
  "statt",
  "fehl",
  "fern",
  "fest",
  "fort",
  "frei",
  "heim",
  "hoch",
  "nach",
  "raus",
  "rein",
  "teil",
  "auf",
  "aus",
  "bei",
  "dar",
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
] as const;

/**
 * Dual-use prefixes that can be separable or inseparable depending on the verb
 * (e.g. umziehen [sep] vs. umarmen [insep], übersetzen [both], wiederholen [insep] vs. wiedersehen [sep]).
 */
const DUAL_SEPARABLE_PREFIXES = [
  "wieder",
  "durch",
  "unter",
  "über",
  "um",
] as const;

const INSEPARABLE_PREFIXES = [
  "miss",
  "emp",
  "ent",
  "ver",
  "zer",
  "be",
  "er",
  "ge",
] as const;

const REFLEXIVE_PRONOUNS = new Set([
  "sich",
  "mich",
  "dich",
  "uns",
  "euch",
  "mir",
  "dir",
]);

const LEADING_ARTICLES = new Set([
  "der",
  "die",
  "das",
  "den",
  "dem",
  "des",
  "ein",
  "eine",
  "einen",
  "einem",
  "einer",
  "eines",
]);

const PLACEHOLDER_TOKENS = new Set([
  "etw",
  "jmd",
  "jmdm",
  "jmdn",
  "jdn",
  "jdm",
  "jd",
]);

const LONG_PLACEHOLDER_WORDS = new Set([
  "etwas",
  "jemand",
  "jemanden",
  "jemandem",
  "jemandes",
]);

const FUNCTION_WORDS = new Set([
  "der",
  "die",
  "das",
  "den",
  "dem",
  "des",
  "ein",
  "eine",
  "einen",
  "einem",
  "einer",
  "eines",
  "kein",
  "keine",
  "keinen",
  "keinem",
  "keiner",
  "keines",
  "und",
  "oder",
  "aber",
  "sich",
  "es",
]);

const CLAUSE_BREAK_CONJUNCTIONS = new Set([
  "und",
  "aber",
  "oder",
  "denn",
  "sondern",
  "doch",
  "weil",
  "dass",
  "obwohl",
  "wenn",
  "als",
  "bevor",
  "nachdem",
  "während",
  "bis",
  "damit",
  "sodass",
  "ob",
]);

interface IrregularVerbEntry {
  /** Extra conjugated exact word forms (Präsens, Imperativ, Präteritum, Konjunktiv II, Partizip II). */
  forms?: string[];
  /** Extra stems that accept standard present/imperative endings (-, -e, -st, -t, -en, etc.). */
  presentStems?: string[];
  /** Strong Präteritum stems (accept "", -st, -est, -en, -t, -et). */
  pastStems?: string[];
}

/**
 * Common German strong, irregular, modal, and auxiliary base verbs.
 * Keyed by base infinitive so both prefixed inseparable verbs (e.g. verstehen -> ver + stehen)
 * and separable verbs (e.g. aufstehen -> auf + stehen) inherit all conjugated forms automatically.
 */
const IRREGULAR_BASE_VERBS: Record<string, IrregularVerbEntry> = {
  sein: {
    forms: [
      "bin", "bist", "ist", "sind", "seid", "sei", "seien", "seiest", "seiet",
      "war", "warst", "waren", "wart", "wäre", "wärst", "wärest", "wären", "wäret", "wärt",
      "gewesen",
    ],
  },
  haben: {
    forms: [
      "habe", "hast", "hat", "haben", "habt", "hab",
      "hatte", "hattest", "hatten", "hattet",
      "hätte", "hättest", "hätten", "hättet",
      "gehabt",
    ],
  },
  werden: {
    forms: [
      "werde", "wirst", "wird", "werden", "werdet",
      "wurde", "wurdest", "wurden", "wurdet", "ward",
      "würde", "würdest", "würden", "würdet",
      "geworden", "worden",
    ],
  },
  tun: {
    forms: [
      "tu", "tue", "tust", "tut", "tun", "tät",
      "tat", "tatst", "tatest", "taten", "tatet",
      "täte", "tätest", "täten", "tätet",
      "getan",
    ],
  },
  wissen: {
    forms: [
      "weiß", "weißt", "wissen", "wisst", "wisse",
      "wusste", "wusstest", "wussten", "wusstet",
      "wüsste", "wüsstest", "wüssten", "wüsstet",
      "gewusst",
    ],
  },
  können: {
    forms: ["kann", "kannst", "könnt", "konnte", "konntest", "konnten", "konntet", "könnte", "könntest", "könnten", "könntet", "gekonnt"],
  },
  müssen: {
    forms: ["muss", "musst", "müsst", "musste", "musstest", "mussten", "musstet", "müsste", "müsstest", "müssten", "müsstet", "gemusst"],
  },
  dürfen: {
    forms: ["darf", "darfst", "dürft", "durfte", "durftest", "durften", "durftet", "dürfte", "dürftest", "dürften", "dürftet", "gedurft"],
  },
  wollen: {
    forms: ["will", "willst", "wollt", "wollte", "wolltest", "wollten", "wolltet", "gewollt"],
  },
  sollen: {
    forms: ["soll", "sollst", "sollt", "sollte", "solltest", "sollten", "solltet", "gesollt"],
  },
  mögen: {
    forms: ["mag", "magst", "mögt", "mochte", "mochtest", "mochten", "mochtet", "möchte", "möchtest", "möchten", "möchtet", "gemocht"],
  },
  backen: { presentStems: ["bäck"], pastStems: ["buk", "bük"], forms: ["gebacken"] },
  befehlen: { presentStems: ["befiehl"], pastStems: ["befahl", "befähl", "beföhl"], forms: ["befohlen"] },
  beginnen: { pastStems: ["begann", "begänn", "begönn"], forms: ["begonnen"] },
  beißen: { pastStems: ["biss"], forms: ["gebissen"] },
  bergen: { presentStems: ["birg"], pastStems: ["barg", "bärg"], forms: ["geborgen"] },
  biegen: { pastStems: ["bog", "bög"], forms: ["gebogen"] },
  bieten: { pastStems: ["bot", "böt"], forms: ["geboten"] },
  binden: { pastStems: ["band", "bänd"], forms: ["gebunden"] },
  bitten: { pastStems: ["bat", "bät"], forms: ["gebeten"] },
  bleiben: { pastStems: ["blieb"], forms: ["geblieben"] },
  braten: { presentStems: ["brät"], pastStems: ["briet"], forms: ["gebraten"] },
  brechen: { presentStems: ["brich"], pastStems: ["brach", "bräch"], forms: ["gebrochen"] },
  brennen: { forms: ["brannte", "branntest", "brannten", "branntet", "brennte", "gebrannt"] },
  bringen: { forms: ["brachte", "brachtest", "brachten", "brachtet", "brächte", "brächtest", "brächten", "gebracht"] },
  denken: { forms: ["dachte", "dachtest", "dachten", "dachtet", "dächte", "dächtest", "dächten", "gedacht"] },
  dringen: { pastStems: ["drang", "dräng"], forms: ["gedrungen"] },
  empfehlen: { presentStems: ["empfiehl"], pastStems: ["empfahl", "empfähl", "empföhl"], forms: ["empfohlen"] },
  erschrecken: { presentStems: ["erschrick"], pastStems: ["erschrak", "erschräk"], forms: ["erschrocken"] },
  essen: { presentStems: ["iss"], pastStems: ["aß", "äß"], forms: ["isst", "gegessen"] },
  fahren: { presentStems: ["fähr"], pastStems: ["fuhr", "führ"], forms: ["gefahren"] },
  fallen: { presentStems: ["fäll"], pastStems: ["fiel"], forms: ["gefallen"] },
  fangen: { presentStems: ["fäng"], pastStems: ["fing"], forms: ["gefangen"] },
  finden: { pastStems: ["fand", "fänd"], forms: ["gefunden"] },
  fliegen: { pastStems: ["flog", "flög"], forms: ["geflogen"] },
  fliehen: { pastStems: ["floh", "flöh"], forms: ["geflohen"] },
  fließen: { pastStems: ["floss", "flöss"], forms: ["geflossen"] },
  fressen: { presentStems: ["friss"], pastStems: ["fraß", "fräß"], forms: ["frisst", "gefressen"] },
  frieren: { pastStems: ["fror", "frör"], forms: ["gefroren"] },
  gebären: { presentStems: ["gebier"], pastStems: ["gebar", "gebär"], forms: ["geboren"] },
  geben: { presentStems: ["gib"], pastStems: ["gab", "gäb"], forms: ["gegeben"] },
  gehen: { pastStems: ["ging"], forms: ["gegangen"] },
  gelingen: { pastStems: ["gelang", "geläng"], forms: ["gelungen"] },
  gelten: { presentStems: ["gilt"], pastStems: ["galt", "gält", "gölt"], forms: ["gegolten"] },
  genießen: { pastStems: ["genoss", "genöss"], forms: ["genossen"] },
  geschehen: { presentStems: ["geschieh"], pastStems: ["geschah", "geschäh"], forms: ["geschehen"] },
  gewinnen: { pastStems: ["gewann", "gewänn", "gewönn"], forms: ["gewonnen"] },
  gießen: { pastStems: ["goss", "göss"], forms: ["gegossen"] },
  gleichen: { pastStems: ["glich"], forms: ["geglichen"] },
  gleiten: { pastStems: ["glitt"], forms: ["geglitten"] },
  graben: { presentStems: ["gräb"], pastStems: ["grub", "grüb"], forms: ["gegraben"] },
  greifen: { pastStems: ["griff"], forms: ["gegriffen"] },
  halten: { presentStems: ["hält"], pastStems: ["hielt"], forms: ["gehalten"] },
  hängen: { pastStems: ["hing"], forms: ["gehangen"] },
  heben: { pastStems: ["hob", "höb"], forms: ["gehoben"] },
  heißen: { pastStems: ["hieß"], forms: ["geheißen"] },
  helfen: { presentStems: ["hilf"], pastStems: ["half", "hälf", "hülf"], forms: ["geholfen"] },
  kennen: { forms: ["kannte", "kanntest", "kannten", "kanntet", "kennte", "gekannt"] },
  klingen: { pastStems: ["klang", "kläng"], forms: ["geklungen"] },
  kommen: { pastStems: ["kam", "käm"], forms: ["gekommen"] },
  kriechen: { pastStems: ["kroch", "kröch"], forms: ["gekrochen"] },
  laden: { presentStems: ["läd"], pastStems: ["lud", "lüd"], forms: ["lädst", "lädt", "geladen"] },
  lassen: { presentStems: ["läss"], pastStems: ["ließ"], forms: ["lässt", "gelassen"] },
  laufen: { presentStems: ["läuf"], pastStems: ["lief"], forms: ["gelaufen"] },
  leiden: { pastStems: ["litt"], forms: ["gelitten"] },
  leihen: { pastStems: ["lieh"], forms: ["geliehen"] },
  lesen: { presentStems: ["lies"], pastStems: ["las", "läs"], forms: ["liest", "gelesen"] },
  liegen: { pastStems: ["lag", "läg"], forms: ["gelegen"] },
  lügen: { pastStems: ["log", "lög"], forms: ["gelogen"] },
  meiden: { pastStems: ["mied"], forms: ["gemieden"] },
  messen: { presentStems: ["miss"], pastStems: ["maß", "mäß"], forms: ["misst", "gemessen"] },
  nehmen: { presentStems: ["nimm"], pastStems: ["nahm", "nähm"], forms: ["genommen"] },
  nennen: { forms: ["nannte", "nanntest", "nannten", "nanntet", "nennte", "genannt"] },
  pfeifen: { pastStems: ["pfiff"], forms: ["gepfiffen"] },
  preisen: { pastStems: ["pries"], forms: ["gepriesen"] },
  quellen: { presentStems: ["quill"], pastStems: ["quoll", "quöll"], forms: ["gequollen"] },
  raten: { presentStems: ["rät"], pastStems: ["riet"], forms: ["geraten"] },
  reiben: { pastStems: ["rieb"], forms: ["gerieben"] },
  reißen: { pastStems: ["riss"], forms: ["gerissen"] },
  reiten: { pastStems: ["ritt"], forms: ["geritten"] },
  rennen: { forms: ["rannte", "ranntest", "rannten", "ranntet", "rennte", "gerannt"] },
  riechen: { pastStems: ["roch", "röch"], forms: ["gerochen"] },
  ringen: { pastStems: ["rang", "räng"], forms: ["gerungen"] },
  rufen: { pastStems: ["rief"], forms: ["gerufen"] },
  schaffen: { pastStems: ["schuf", "schüf"], forms: ["geschaffen"] },
  scheiden: { pastStems: ["schied"], forms: ["geschieden"] },
  scheinen: { pastStems: ["schien"], forms: ["geschienen"] },
  schieben: { pastStems: ["schob", "schöb"], forms: ["geschoben"] },
  schießen: { pastStems: ["schoss", "schöss"], forms: ["geschossen"] },
  schlafen: { presentStems: ["schläf"], pastStems: ["schlief"], forms: ["geschlafen"] },
  schlagen: { presentStems: ["schläg"], pastStems: ["schlug", "schlüg"], forms: ["geschlagen"] },
  schleichen: { pastStems: ["schlich"], forms: ["geschlichen"] },
  schleifen: { pastStems: ["schliff"], forms: ["geschliffen"] },
  schließen: { pastStems: ["schloss", "schlöss"], forms: ["geschlossen"] },
  schlingen: { pastStems: ["schlang", "schläng"], forms: ["geschlungen"] },
  schmelzen: { presentStems: ["schmilz"], pastStems: ["schmolz", "schmölz"], forms: ["geschmolzen"] },
  schneiden: { pastStems: ["schnitt"], forms: ["geschnitten"] },
  schreiben: { pastStems: ["schrieb"], forms: ["geschrieben"] },
  schreien: { pastStems: ["schrie"], forms: ["geschrien", "geschrieen"] },
  schreiten: { pastStems: ["schritt"], forms: ["geschritten"] },
  schweigen: { pastStems: ["schwieg"], forms: ["geschwiegen"] },
  schwellen: { presentStems: ["schwill"], pastStems: ["schwoll", "schwöll"], forms: ["geschwollen"] },
  schwimmen: { pastStems: ["schwamm", "schwämm", "schwömm"], forms: ["geschwommen"] },
  schwingen: { pastStems: ["schwang", "schwäng"], forms: ["geschwungen"] },
  schwören: { pastStems: ["schwor", "schwör", "schwur", "schwür"], forms: ["geschworen"] },
  sehen: { presentStems: ["sieh"], pastStems: ["sah", "säh"], forms: ["gesehen"] },
  senden: { forms: ["sandte", "sandtest", "sandten", "sandtet", "gesandt"] },
  singen: { pastStems: ["sang", "säng"], forms: ["gesungen"] },
  sinken: { pastStems: ["sank", "sänk"], forms: ["gesunken"] },
  sitzen: { pastStems: ["saß", "säß"], forms: ["gesessen"] },
  sprechen: { presentStems: ["sprich"], pastStems: ["sprach", "spräch"], forms: ["gesprochen"] },
  springen: { pastStems: ["sprang", "spräng"], forms: ["gesprungen"] },
  stechen: { presentStems: ["stich"], pastStems: ["stach", "stäch"], forms: ["gestochen"] },
  stehen: { pastStems: ["stand", "ständ", "stünd"], forms: ["gestanden"] },
  stehlen: { presentStems: ["stiehl"], pastStems: ["stahl", "stähl", "stöhl"], forms: ["gestohlen"] },
  steigen: { pastStems: ["stieg"], forms: ["gestiegen"] },
  sterben: { presentStems: ["stirb"], pastStems: ["starb", "stärb", "stürb"], forms: ["gestorben"] },
  stinken: { pastStems: ["stank", "stänk"], forms: ["gestunken"] },
  stoßen: { presentStems: ["stöß"], pastStems: ["stieß"], forms: ["stößt", "gestoßen"] },
  streichen: { pastStems: ["strich"], forms: ["gestrichen"] },
  streiten: { pastStems: ["stritt"], forms: ["gestritten"] },
  tragen: { presentStems: ["träg"], pastStems: ["trug", "trüg"], forms: ["getragen"] },
  treffen: { presentStems: ["triff"], pastStems: ["traf", "träf"], forms: ["getroffen"] },
  treiben: { pastStems: ["trieb"], forms: ["getrieben"] },
  treten: { presentStems: ["tritt"], pastStems: ["trat", "trät"], forms: ["getreten"] },
  trinken: { pastStems: ["trank", "tränk"], forms: ["getrunken"] },
  trügen: { pastStems: ["trog", "trög"], forms: ["getrogen"] },
  verderben: { presentStems: ["verdirb"], pastStems: ["verdarb", "verdärb", "verdürb"], forms: ["verdorben"] },
  vergessen: { presentStems: ["vergiss"], pastStems: ["vergaß", "vergäß"], forms: ["vergisst", "vergessen"] },
  verlieren: { pastStems: ["verlor", "verlör"], forms: ["verloren"] },
  verzeihen: { pastStems: ["verzieh"], forms: ["verziehen"] },
  wachsen: { presentStems: ["wächs"], pastStems: ["wuchs", "wüchs"], forms: ["wächst", "gewachsen"] },
  waschen: { presentStems: ["wäsch"], pastStems: ["wusch", "wüsch"], forms: ["gewaschen"] },
  weichen: { pastStems: ["wich"], forms: ["gewichen"] },
  weisen: { pastStems: ["wies"], forms: ["gewiesen"] },
  wenden: { forms: ["wandte", "wandtest", "wandten", "wandtet", "gewandt"] },
  werben: { presentStems: ["wirb"], pastStems: ["warb", "wärb", "würb"], forms: ["geworben"] },
  werfen: { presentStems: ["wirf"], pastStems: ["warf", "wärf", "würf"], forms: ["geworfen"] },
  wiegen: { pastStems: ["wog", "wög"], forms: ["gewogen"] },
  ziehen: { pastStems: ["zog", "zög"], forms: ["gezogen"] },
  zwingen: { pastStems: ["zwang", "zwäng"], forms: ["gezwungen"] },
};

/**
 * Tokenizes a German sentence into word tokens while keeping exact character offsets.
 * Supports German umlauts (ä, ö, ü, Ä, Ö, Ü), Eszett (ß), and internal hyphens (e.g. E-Mail, U-Bahn).
 */
function tokenizeWords(sentence: string): WordToken[] {
  const tokens: WordToken[] = [];
  const wordRegex = /[A-Za-zÄÖÜäöüß]+(?:-[A-Za-zÄÖÜäöüß]+)*/g;
  let match: RegExpExecArray | null;
  while ((match = wordRegex.exec(sentence)) !== null) {
    tokens.push({
      text: match[0],
      lower: match[0].toLowerCase(),
      start: match.index,
      end: match.index + match[0].length,
      wordIndex: tokens.length,
    });
  }
  return tokens;
}

/**
 * Cleans parenthetical notes, slashes/extra punctuation, and grammatical placeholders from a raw target term.
 */
function normalizeTargetString(raw: string): string {
  return (raw || "")
    .replace(/\([^)]*\)/g, " ")
    .replace(/[„“"«»\[\]]/g, " ")
    .replace(/[.,!?;:]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function extractWordParts(str: string): string[] {
  const normalized = normalizeTargetString(str);
  const matches = normalized.match(/[A-Za-zÄÖÜäöüß]+(?:-[A-Za-zÄÖÜäöüß]+)*/g);
  return matches ? matches.map((w) => w.toLowerCase()) : [];
}

function isLikelyVerbInfinitive(word: string): boolean {
  if (!word || word.length < 3) return false;
  if (word === "tun" || word === "sein") return true;
  return word.length >= 4 && (word.endsWith("en") || word.endsWith("eln") || word.endsWith("ern"));
}

function addPresentFormsForStem(set: Set<string>, stem: string): void {
  if (!stem) return;
  set.add(stem);
  set.add(`${stem}e`);
  set.add(`${stem}st`);
  set.add(`${stem}est`);
  set.add(`${stem}t`);
  set.add(`${stem}et`);
  set.add(`${stem}en`);
  set.add(`${stem}n`);
  // Weak Präteritum / Konjunktiv II
  set.add(`${stem}te`);
  set.add(`${stem}test`);
  set.add(`${stem}tet`);
  set.add(`${stem}ten`);
  set.add(`${stem}ete`);
  set.add(`${stem}etest`);
  set.add(`${stem}etet`);
  set.add(`${stem}eten`);
  // Partizip I
  set.add(`${stem}end`);
  set.add(`${stem}ende`);
  set.add(`${stem}enden`);
  set.add(`${stem}ender`);
  set.add(`${stem}endes`);
  set.add(`${stem}endem`);
}

function addPastFormsForStem(set: Set<string>, stem: string): void {
  if (!stem) return;
  set.add(stem);
  set.add(`${stem}st`);
  set.add(`${stem}est`);
  set.add(`${stem}t`);
  set.add(`${stem}et`);
  set.add(`${stem}en`);
  set.add(`${stem}e`);
}

function getVerbBaseStems(infinitive: string): string[] {
  const lower = infinitive.toLowerCase();
  if (lower.endsWith("eln") && lower.length > 4) {
    const stem = lower.slice(0, -1); // sammel
    const syncopated = `${lower.slice(0, -3)}l`; // samml
    return [stem, syncopated];
  }
  if (lower.endsWith("ern") && lower.length > 4) {
    const stem = lower.slice(0, -1); // änder
    const syncopated = `${lower.slice(0, -3)}r`; // ändr
    return [stem, syncopated];
  }
  if (lower.endsWith("en") && lower.length > 3) {
    return [lower.slice(0, -2)];
  }
  if (lower.endsWith("n") && lower.length > 2) {
    return [lower.slice(0, -1)];
  }
  return [lower];
}

/**
 * Generates all valid conjugated forms (Präsens, Imperativ, Präteritum, Konjunktiv II, Partizip II)
 * for a base or inseparable-prefixed German verb.
 */
function buildConjugatedVerbForms(verbInfinitive: string, extraParticipleII?: string | null): Set<string> {
  const lower = verbInfinitive.toLowerCase().trim();
  const forms = new Set<string>();
  if (!lower) return forms;

  forms.add(lower);

  // Regular stems
  const baseStems = getVerbBaseStems(lower);
  for (const stem of baseStems) {
    addPresentFormsForStem(forms, stem);
    // Regular Partizip II (both ge- and inseparable non-ge-)
    forms.add(`ge${stem}t`);
    forms.add(`ge${stem}et`);
    forms.add(`${stem}t`);
    forms.add(`${stem}et`);
  }

  // Direct irregular lookup
  const applyIrregularEntry = (entry: IrregularVerbEntry, prefixToPrepend: string) => {
    if (entry.forms) {
      for (const f of entry.forms) {
        if (prefixToPrepend) {
          // For inseparable prefixed verbs (e.g. ver + stehen), strip leading "ge" from participle II (ver + standen)
          const adjusted = f.startsWith("ge") && f.length > 4 ? f.slice(2) : f;
          forms.add(`${prefixToPrepend}${adjusted}`);
          forms.add(`${prefixToPrepend}${f}`);
        } else {
          forms.add(f);
        }
      }
    }
    if (entry.presentStems) {
      for (const pStem of entry.presentStems) {
        const temp = new Set<string>();
        addPresentFormsForStem(temp, pStem);
        for (const f of temp) {
          forms.add(`${prefixToPrepend}${f}`);
        }
      }
    }
    if (entry.pastStems) {
      for (const pastStem of entry.pastStems) {
        const temp = new Set<string>();
        addPastFormsForStem(temp, pastStem);
        for (const f of temp) {
          forms.add(`${prefixToPrepend}${f}`);
        }
      }
    }
  };

  if (IRREGULAR_BASE_VERBS[lower]) {
    applyIrregularEntry(IRREGULAR_BASE_VERBS[lower], "");
  } else {
    // Check if verb starts with an inseparable prefix + known irregular base verb
    // (e.g. verstehen -> ver + stehen, besprechen -> be + sprechen, entnehmen -> ent + nehmen)
    for (const insep of INSEPARABLE_PREFIXES) {
      if (lower.startsWith(insep) && lower.length > insep.length + 2) {
        const rest = lower.slice(insep.length);
        if (IRREGULAR_BASE_VERBS[rest]) {
          applyIrregularEntry(IRREGULAR_BASE_VERBS[rest], insep);
          break;
        }
      }
    }
  }

  // Explicit Partizip II from flashcard grammar metadata (strip leading "hat "/"ist ")
  if (extraParticipleII) {
    const cleanedParticiples = extraParticipleII
      .split(/[,/]/)
      .map((p) => p.replace(/^(hat|ist)\s+/i, "").trim().toLowerCase())
      .filter(Boolean);
    for (const part of cleanedParticiples) {
      const partWords = extractWordParts(part);
      if (partWords.length > 0) {
        forms.add(partWords[partWords.length - 1]);
      }
    }
  }

  return forms;
}

/**
 * Splits a verb into separable prefix + base verb if applicable.
 */
function splitSeparableVerb(
  infinitive: string,
  grammar?: GrammarData | null
): { prefix: string; baseVerb: string; definite: boolean } | null {
  const lower = infinitive.toLowerCase().trim();
  if (!isLikelyVerbInfinitive(lower)) return null;

  const isExplicitlyInseparable = grammar?.kind === "verb" && grammar.separable === false;
  if (isExplicitlyInseparable) return null;

  const isExplicitlySeparable = grammar?.kind === "verb" && grammar.separable === true;
  const rawParticiple =
    grammar?.kind === "verb" && grammar.participleII
      ? grammar.participleII.replace(/^(hat|ist)\s+/i, "").trim().toLowerCase()
      : "";

  const checkPrefixList = (
    prefixes: readonly string[],
    defaultDefinite: boolean
  ): { prefix: string; baseVerb: string; definite: boolean } | null => {
    for (const prefix of prefixes) {
      if (!lower.startsWith(prefix)) continue;
      const baseVerb = lower.slice(prefix.length);
      if (!isLikelyVerbInfinitive(baseVerb)) continue;
      // Guard against non-verb roots like "an-tworten" or "ein-igen"
      if (baseVerb.startsWith("tw") || baseVerb === "igen") continue;

      const participleConfirms = Boolean(rawParticiple && rawParticiple.startsWith(`${prefix}ge`));
      return {
        prefix,
        baseVerb,
        definite: defaultDefinite || isExplicitlySeparable || participleConfirms,
      };
    }
    return null;
  };

  // First check always-separable prefixes (sorted longest-first)
  const alwaysMatch = checkPrefixList(ALWAYS_SEPARABLE_PREFIXES, true);
  if (alwaysMatch) return alwaysMatch;

  // Then check dual-use prefixes
  const dualMatch = checkPrefixList(DUAL_SEPARABLE_PREFIXES, false);
  if (dualMatch) return dualMatch;

  return null;
}

/**
 * Checks whether a word token sits at a German clause boundary
 * (immediately before punctuation, end of sentence, or a clause-breaking conjunction).
 */
function isAtClauseBoundary(sentence: string, tokens: WordToken[], idx: number): boolean {
  const token = tokens[idx];
  const nextToken = tokens[idx + 1];

  if (!nextToken) return true;

  const between = sentence.slice(token.end, nextToken.start);
  if (/[.,!?;:–—]/.test(between)) return true;

  if (CLAUSE_BREAK_CONJUNCTIONS.has(nextToken.lower)) return true;

  return false;
}

/**
 * Matches a single verb (separable or inseparable) against sentence tokens.
 */
function matchSingleVerb(
  sentence: string,
  tokens: WordToken[],
  verbInfinitive: string,
  grammar?: GrammarData | null
): Set<number> {
  const matched = new Set<number>();
  const lower = verbInfinitive.toLowerCase().trim();
  if (!lower) return matched;

  const extraParticipleII = grammar?.kind === "verb" ? grammar.participleII : null;
  const split = splitSeparableVerb(lower, grammar);

  if (split) {
    const { prefix, baseVerb } = split;
    const baseForms = buildConjugatedVerbForms(baseVerb);

    // 1. Build all valid UNSEPARATED forms of the separable verb:
    //    - full infinitive (darstellen, ankommen)
    //    - zu-infinitive (darzustellen, anzukommen)
    //    - unseparated conjugated forms for subordinate clauses (darstellt, ankommt, aufstehe)
    //    - Partizip II (dargestellt, angekommen, aufgestanden)
    const unseparatedForms = new Set<string>();
    unseparatedForms.add(lower);
    unseparatedForms.add(`${prefix}zu${baseVerb}`);
    for (const bf of baseForms) {
      unseparatedForms.add(`${prefix}${bf}`);
      // Also handle ge- forms already in baseForms (e.g. gestellt -> dargestellt, gekommen -> angekommen)
    }
    if (extraParticipleII) {
      const cleaned = extraParticipleII
        .split(/[,/]/)
        .map((p) => p.replace(/^(hat|ist)\s+/i, "").trim().toLowerCase())
        .filter(Boolean);
      for (const part of cleaned) {
        const words = extractWordParts(part);
        if (words.length > 0) {
          unseparatedForms.add(words[words.length - 1]);
        }
      }
    }

    // Match unseparated forms
    for (const tok of tokens) {
      if (unseparatedForms.has(tok.lower)) {
        matched.add(tok.wordIndex);
      }
    }

    // 2. Match SEPARATED occurrences: conjugated baseVerb token + standalone prefix token
    const verbStemIndices: number[] = [];
    const prefixIndices: number[] = [];

    for (const tok of tokens) {
      if (matched.has(tok.wordIndex)) continue;
      if (tok.lower === prefix) {
        prefixIndices.push(tok.wordIndex);
      } else if (baseForms.has(tok.lower)) {
        verbStemIndices.push(tok.wordIndex);
      }
    }

    if (verbStemIndices.length > 0 && prefixIndices.length > 0) {
      const usedPrefixIndices = new Set<number>();

      for (let i = 0; i < verbStemIndices.length; i++) {
        const vIdx = verbStemIndices[i];
        const nextVIdx = i + 1 < verbStemIndices.length ? verbStemIndices[i + 1] : tokens.length;

        // Find candidate prefix tokens AFTER this verb stem (and before any next matched verb stem)
        const followingCandidates = prefixIndices.filter(
          (pIdx) => pIdx > vIdx && pIdx < nextVIdx && !usedPrefixIndices.has(pIdx)
        );

        let chosenPrefixIdx: number | undefined;
        if (followingCandidates.length > 0) {
          // Prefer a prefix sitting at a clause boundary (avoids highlighting prepositions like "an der Station")
          const boundaryCandidates = followingCandidates.filter((pIdx) =>
            isAtClauseBoundary(sentence, tokens, pIdx)
          );
          if (boundaryCandidates.length > 0) {
            chosenPrefixIdx = boundaryCandidates[boundaryCandidates.length - 1];
          } else {
            chosenPrefixIdx = followingCandidates[followingCandidates.length - 1];
          }
        } else if (
          verbStemIndices.length === 1 &&
          prefixIndices.length === 1 &&
          prefixIndices[0] === 0 &&
          !usedPrefixIndices.has(0)
        ) {
          // Rare topicalized prefix at sentence start
          chosenPrefixIdx = 0;
        }

        if (chosenPrefixIdx !== undefined) {
          matched.add(vIdx);
          matched.add(chosenPrefixIdx);
          usedPrefixIndices.add(chosenPrefixIdx);
        }
      }
    }

    // If unseparated or separated matches succeeded, return them
    if (matched.size > 0) {
      return matched;
    }

    // If dual-use prefix and nothing matched yet, fall through to inseparable matching below
  }

  // Inseparable / simple verb matching
  const verbForms = buildConjugatedVerbForms(lower, extraParticipleII);
  for (const tok of tokens) {
    if (verbForms.has(tok.lower)) {
      matched.add(tok.wordIndex);
    }
  }

  return matched;
}

/**
 * Generates umlauted vowel variants for German noun plurals or adjective comparatives
 * (e.g. haus -> häus, apfel -> äpfel, zug -> züg, groß -> größ, hoch -> höch).
 */
function generateUmlautVariants(word: string): string[] {
  const variants: string[] = [];
  const lower = word.toLowerCase();

  // Replace last occurrence of au -> äu, a -> ä, o -> ö, u -> ü
  const auIdx = lower.lastIndexOf("au");
  if (auIdx !== -1) {
    variants.push(`${lower.slice(0, auIdx)}äu${lower.slice(auIdx + 2)}`);
  }
  for (const [vowel, umlaut] of [
    ["a", "ä"],
    ["o", "ö"],
    ["u", "ü"],
  ] as const) {
    const idx = lower.lastIndexOf(vowel);
    if (idx !== -1) {
      variants.push(`${lower.slice(0, idx)}${umlaut}${lower.slice(idx + 1)}`);
    }
  }
  return variants;
}

/**
 * Builds valid inflected forms for a German noun.
 */
function buildNounForms(singular: string, grammar?: GrammarData | null): Set<string> {
  const forms = new Set<string>();
  const lower = singular.toLowerCase().trim();
  if (!lower) return forms;

  forms.add(lower);

  // Common genitive/dative/plural suffixes
  for (const suffix of ["s", "es", "e", "n", "en", "er", "ern", "nen"]) {
    forms.add(`${lower}${suffix}`);
  }

  // Handle nouns ending in -e (e.g. Sprache -> Sprachen) or -in (Lehrerin -> Lehrerinnen)
  if (lower.endsWith("in") && lower.length > 3) {
    forms.add(`${lower}nen`);
  }

  // Explicit plural from grammar metadata
  if (grammar?.kind === "noun" && grammar.plural) {
    const cleanedPlurals = grammar.plural
      .split(/[,/]/)
      .map((p) =>
        normalizeTargetString(p)
          .replace(/^(der|die|das)\s+/i, "")
          .trim()
          .toLowerCase()
      )
      .filter(Boolean);

    for (const pl of cleanedPlurals) {
      if (pl.startsWith("-") && pl.length > 1) {
        const suffixed = `${lower}${pl.slice(1)}`;
        forms.add(suffixed);
        forms.add(`${suffixed}n`);
      } else {
        const words = extractWordParts(pl);
        const plWord = words[words.length - 1];
        if (plWord) {
          forms.add(plWord);
          forms.add(`${plWord}n`);
          forms.add(`${plWord}en`);
        }
      }
    }
  }

  // Umlaut plural fallback (Zug -> Züge/Zügen, Haus -> Häuser/Häusern, Apfel -> Äpfel/Äpfeln)
  if (lower.length >= 3) {
    for (const variant of generateUmlautVariants(lower)) {
      forms.add(variant);
      for (const suffix of ["e", "en", "er", "ern", "n"]) {
        forms.add(`${variant}${suffix}`);
      }
    }
  }

  return forms;
}

/**
 * Builds valid inflected forms for a German adjective or adverb.
 */
function buildAdjectiveForms(word: string, grammar?: GrammarData | null): Set<string> {
  const forms = new Set<string>();
  const lower = word.toLowerCase().trim();
  if (!lower) return forms;

  const addDeclensions = (stem: string) => {
    if (!stem) return;
    forms.add(stem);
    for (const ending of ["e", "en", "er", "es", "em"]) {
      forms.add(`${stem}${ending}`);
    }
  };

  addDeclensions(lower);

  // Ending in -e (e.g. leise -> leisen, müde -> müder)
  if (lower.endsWith("e") && lower.length > 2) {
    addDeclensions(lower.slice(0, -1));
  }
  // Syncope for -el / -er (e.g. dunkel -> dunkle, teuer -> teure)
  if (lower.endsWith("el") && lower.length > 3) {
    addDeclensions(`${lower.slice(0, -2)}l`);
  }
  if (lower.endsWith("er") && lower.length > 3) {
    addDeclensions(`${lower.slice(0, -2)}r`);
  }
  // Irregular "hoch" -> "hohe/hohen/hoher/hohes/hohem", "höher", "höchst-"
  if (lower === "hoch") {
    addDeclensions("hoh");
    addDeclensions("höher");
    addDeclensions("höchst");
  }
  if (lower === "gut") {
    addDeclensions("besser");
    addDeclensions("best");
  }
  if (lower === "viel") {
    addDeclensions("mehr");
    addDeclensions("meist");
  }
  if (lower === "nah" || lower === "nahe") {
    addDeclensions("nah");
    addDeclensions("näher");
    addDeclensions("nächst");
  }

  // Regular comparative & superlative
  addDeclensions(`${lower}er`);
  addDeclensions(`${lower}st`);
  addDeclensions(`${lower}est`);

  // Umlaut comparative & superlative (e.g. groß -> größer/größte, alt -> älter/älteste)
  if (lower.length >= 3) {
    for (const variant of generateUmlautVariants(lower)) {
      addDeclensions(`${variant}er`);
      addDeclensions(`${variant}st`);
      addDeclensions(`${variant}est`);
    }
  }

  // Explicit comparative / superlative from grammar metadata
  if (grammar?.kind === "adjective") {
    for (const rawForm of [grammar.comparative, grammar.superlative]) {
      if (!rawForm) continue;
      const cleaned = normalizeTargetString(rawForm)
        .replace(/^am\s+/i, "")
        .trim()
        .toLowerCase();
      const parts = extractWordParts(cleaned);
      const last = parts[parts.length - 1];
      if (last) {
        addDeclensions(last);
        if (last.endsWith("en") && last.length > 3) {
          addDeclensions(last.slice(0, -2));
        }
      }
    }
  }

  return forms;
}

/**
 * Matches a single German word (noun, verb, adjective, adverb, etc.) against sentence tokens.
 */
function matchSingleWord(
  sentence: string,
  tokens: WordToken[],
  word: string,
  partOfSpeech: string,
  grammar?: GrammarData | null
): Set<number> {
  const lower = word.toLowerCase().trim();
  if (!lower) return new Set();

  const pos = partOfSpeech.toLowerCase();
  const isVerb =
    grammar?.kind === "verb" ||
    pos.includes("verb") ||
    pos === "فعل";
  const isNoun =
    grammar?.kind === "noun" ||
    pos.includes("nomen") ||
    pos.includes("substantiv") ||
    pos.includes("noun") ||
    pos === "اسم";
  const isAdjective =
    grammar?.kind === "adjective" ||
    pos.includes("adjektiv") ||
    pos.includes("adjective") ||
    pos === "صفت";

  if (isVerb) {
    return matchSingleVerb(sentence, tokens, lower, grammar);
  }

  if (isNoun) {
    const forms = buildNounForms(lower, grammar);
    const matched = new Set<number>();
    for (const tok of tokens) {
      if (forms.has(tok.lower)) matched.add(tok.wordIndex);
    }
    return matched;
  }

  if (isAdjective) {
    const forms = buildAdjectiveForms(lower, grammar);
    const matched = new Set<number>();
    for (const tok of tokens) {
      if (forms.has(tok.lower)) matched.add(tok.wordIndex);
    }
    return matched;
  }

  // Unknown / "other" partOfSpeech: try exact match first, then verb (if infinitive), then adjective/noun declensions
  const exactMatched = new Set<number>();
  for (const tok of tokens) {
    if (tok.lower === lower) exactMatched.add(tok.wordIndex);
  }
  if (exactMatched.size > 0) return exactMatched;

  if (isLikelyVerbInfinitive(lower)) {
    const verbMatched = matchSingleVerb(sentence, tokens, lower, grammar);
    if (verbMatched.size > 0) return verbMatched;
  }

  const fallbackForms = new Set<string>([
    ...buildAdjectiveForms(lower, grammar),
    ...buildNounForms(lower, grammar),
  ]);
  const fallbackMatched = new Set<number>();
  for (const tok of tokens) {
    if (fallbackForms.has(tok.lower)) fallbackMatched.add(tok.wordIndex);
  }
  return fallbackMatched;
}

/**
 * Checks if a single sentence token matches a single phrase token (exact or inflected noun/adjective).
 */
function tokenMatchesPhraseWord(sentenceTokenLower: string, phraseWordLower: string): boolean {
  if (sentenceTokenLower === phraseWordLower) return true;
  if (phraseWordLower.length < 3 || FUNCTION_WORDS.has(phraseWordLower)) return false;

  // Check simple adjective/noun declension suffixes without substring leaks
  for (const suffix of ["e", "en", "er", "es", "em", "s", "n", "ern"]) {
    if (sentenceTokenLower === `${phraseWordLower}${suffix}`) return true;
  }
  if (phraseWordLower.endsWith("e") && phraseWordLower.length > 3) {
    const base = phraseWordLower.slice(0, -1);
    for (const suffix of ["e", "en", "er", "es", "em"]) {
      if (sentenceTokenLower === `${base}${suffix}`) return true;
    }
  }
  return false;
}

/**
 * Finds the nearest reflexive pronoun token near any matched verb index.
 */
function findNearbyReflexiveIndices(tokens: WordToken[], verbIndices: Set<number>): number[] {
  const result: number[] = [];
  if (verbIndices.size === 0) return result;

  const verbArr = Array.from(verbIndices);
  let bestIdx: number | null = null;
  let bestDist = Infinity;

  for (const tok of tokens) {
    if (!REFLEXIVE_PRONOUNS.has(tok.lower)) continue;
    for (const vIdx of verbArr) {
      const dist = Math.abs(tok.wordIndex - vIdx);
      if (dist <= 4 && dist < bestDist) {
        bestDist = dist;
        bestIdx = tok.wordIndex;
      }
    }
  }

  if (bestIdx !== null) {
    result.push(bestIdx);
  }
  return result;
}

/**
 * Matches a multi-word expression, idiom, or reflexive verb phrase against sentence tokens.
 */
function matchMultiWordTarget(
  sentence: string,
  tokens: WordToken[],
  rawWords: string[],
  partOfSpeech: string,
  grammar?: GrammarData | null
): Set<number> {
  const matched = new Set<number>();

  // Remove abbreviation placeholders (etw., jmdm., jmdn., etc.)
  let words = rawWords.filter((w) => !PLACEHOLDER_TOKENS.has(w));
  // If 3+ words, also strip "etwas" / "jemanden" / "jemandem" placeholders (e.g. "sich für etwas interessieren")
  if (words.length >= 3) {
    const withoutLongPlaceholders = words.filter((w) => !LONG_PLACEHOLDER_WORDS.has(w));
    if (withoutLongPlaceholders.length >= 2) {
      words = withoutLongPlaceholders;
    }
  }

  if (words.length === 0) return matched;
  if (words.length === 1) {
    return matchSingleWord(sentence, tokens, words[0], partOfSpeech, grammar);
  }

  // 1. Check for leading article + single noun (e.g. "der Zug", "die Herausforderung", "das Problem")
  if (words.length === 2 && LEADING_ARTICLES.has(words[0])) {
    return matchSingleWord(sentence, tokens, words[1], partOfSpeech || "Nomen", grammar);
  }

  // 2. Check for exact contiguous phrase match (allows light declension on content words)
  for (let start = 0; start <= tokens.length - words.length; start++) {
    let allMatch = true;
    for (let j = 0; j < words.length; j++) {
      if (!tokenMatchesPhraseWord(tokens[start + j].lower, words[j])) {
        allMatch = false;
        break;
      }
    }
    if (allMatch) {
      for (let j = 0; j < words.length; j++) {
        matched.add(start + j);
      }
    }
  }
  if (matched.size > 0) return matched;

  // 3. Reflexive verb or verb phrase with "sich" + optional fixed preposition (e.g. "sich entscheiden", "sich aufregen", "sich für ... interessieren")
  const hasSich = words.includes("sich");
  const nonSichWords = words.filter((w) => w !== "sich");

  if (hasSich && nonSichWords.length === 1 && isLikelyVerbInfinitive(nonSichWords[0])) {
    const verbMatches = matchSingleVerb(sentence, tokens, nonSichWords[0], grammar);
    if (verbMatches.size > 0) {
      for (const idx of verbMatches) matched.add(idx);
      for (const rIdx of findNearbyReflexiveIndices(tokens, verbMatches)) {
        matched.add(rIdx);
      }
      return matched;
    }
  }

  // 4. Idiom / Verb-final expression (e.g. "auf der Hand liegen", "zur Verfügung stehen", "Bescheid geben", "sich Mühe geben", "sich für interessieren")
  const lastWord = nonSichWords[nonSichWords.length - 1];
  const hasTrailingVerb =
    nonSichWords.length >= 2 &&
    (isLikelyVerbInfinitive(lastWord) || grammar?.kind === "verb");

  if (hasTrailingVerb) {
    const verbMatches = matchSingleVerb(sentence, tokens, lastWord, grammar);
    const restWords = nonSichWords.slice(0, -1);

    if (verbMatches.size > 0) {
      for (const idx of verbMatches) matched.add(idx);

      if (hasSich) {
        for (const rIdx of findNearbyReflexiveIndices(tokens, verbMatches)) {
          matched.add(rIdx);
        }
      }

      // 4a. Try contiguous match of the non-verb part (e.g. "auf der Hand", "zur Verfügung", "in Betracht", "an andere Stellen")
      let foundContiguousRest = false;
      for (let start = 0; start <= tokens.length - restWords.length; start++) {
        let allMatch = true;
        for (let j = 0; j < restWords.length; j++) {
          if (
            matched.has(start + j) ||
            !tokenMatchesPhraseWord(tokens[start + j].lower, restWords[j])
          ) {
            allMatch = false;
            break;
          }
        }
        if (allMatch) {
          foundContiguousRest = true;
          for (let j = 0; j < restWords.length; j++) {
            matched.add(start + j);
          }
        }
      }

      // 4b. If not contiguous (e.g. "eine große Rolle" for "eine Rolle spielen", or "sich für Kunst interessieren"),
      //     match non-function words and single fixed prepositions near the verb.
      if (!foundContiguousRest) {
        const contentWords = restWords.filter((w) => !FUNCTION_WORDS.has(w));
        for (const cw of contentWords) {
          for (const tok of tokens) {
            if (matched.has(tok.wordIndex)) continue;
            if (tokenMatchesPhraseWord(tok.lower, cw)) {
              matched.add(tok.wordIndex);
            }
          }
        }
      }

      return matched;
    }
  }

  // 5. Verb-first / verb-middle expression (e.g. "es geht um", "geht es um")
  const verbIdxInPhrase = nonSichWords.findIndex((w) =>
    isLikelyVerbInfinitive(w) || ["geht", "ist", "hat", "wird", "gibt", "macht", "kommt", "steht", "liegt"].includes(w)
  );
  if (verbIdxInPhrase !== -1) {
    const phraseVerb = nonSichWords[verbIdxInPhrase];
    const otherWords = nonSichWords.filter((_, i) => i !== verbIdxInPhrase);
    const verbMatches = isLikelyVerbInfinitive(phraseVerb)
      ? matchSingleVerb(sentence, tokens, phraseVerb, grammar)
      : new Set(tokens.filter((t) => t.lower === phraseVerb).map((t) => t.wordIndex));

    if (verbMatches.size > 0) {
      const otherMatchedIndices: number[] = [];
      for (const ow of otherWords) {
        const found = tokens.find(
          (t) => !verbMatches.has(t.wordIndex) && tokenMatchesPhraseWord(t.lower, ow)
        );
        if (found) otherMatchedIndices.push(found.wordIndex);
      }
      if (otherMatchedIndices.length === otherWords.length) {
        for (const idx of verbMatches) matched.add(idx);
        for (const idx of otherMatchedIndices) matched.add(idx);
        return matched;
      }
    }
  }

  // 6. Fallback for multi-word terms: match all non-function content words only if all of them appear
  const contentWords = nonSichWords.filter((w) => !FUNCTION_WORDS.has(w) && w.length >= 2);
  if (contentWords.length > 0) {
    const perWordMatches: number[][] = [];
    for (const cw of contentWords) {
      const idxs: number[] = [];
      for (const tok of tokens) {
        if (tokenMatchesPhraseWord(tok.lower, cw)) {
          idxs.push(tok.wordIndex);
        }
      }
      if (idxs.length === 0) {
        return new Set(); // Require all content words to be present to prevent spurious partial highlights
      }
      perWordMatches.push(idxs);
    }
    for (const idxs of perWordMatches) {
      for (const idx of idxs) matched.add(idx);
    }
  }

  return matched;
}

/**
 * Matches a single candidate string (e.g. canonicalForm or term) against sentence tokens.
 */
function matchCandidate(
  sentence: string,
  tokens: WordToken[],
  candidate: string,
  partOfSpeech: string,
  grammar?: GrammarData | null
): Set<number> {
  const words = extractWordParts(candidate);
  if (words.length === 0) return new Set();
  if (words.length === 1) {
    return matchSingleWord(sentence, tokens, words[0], partOfSpeech, grammar);
  }
  return matchMultiWordTarget(sentence, tokens, words, partOfSpeech, grammar);
}

const SEIN_PERF_AUX_FORMS = new Set(["bin", "bist", "ist", "sind", "seid"]);

const CLAUSE_COORDINATING_CONJUNCTIONS = new Set([
  "und",
  "oder",
  "aber",
  "denn",
  "sondern",
  "doch",
]);

const FINITE_AUX_OR_MODAL_VERBS = new Set([
  "bin", "bist", "ist", "sind", "seid", "war", "warst", "waren", "wart",
  "habe", "hast", "hat", "haben", "habt", "hatte", "hattest", "hatten", "hattet",
  "werde", "wirst", "wird", "werden", "werdet", "wurde", "wurdest", "wurden", "wurdet",
  "muss", "musst", "müssen", "müsst", "musste", "mussten",
  "kann", "kannst", "können", "könnt", "konnte", "konnten",
  "soll", "sollst", "sollen", "sollt", "sollte", "sollten",
  "will", "willst", "wollen", "wollt", "wollte", "wollten",
  "darf", "darfst", "dürfen", "dürft", "durfte", "durften",
  "mag", "magst", "mögen", "mögt", "mochte", "mochten", "möchte", "möchten",
]);

/**
 * Base Partizip II forms of German verbs that form Perfekt with "sein"
 * (including movement/change-of-state strong verbs, sein/werden/bleiben, and common -iert sein verbs).
 */
const SEIN_BASE_PARTICIPLES = new Set([
  "gegangen",
  "gekommen",
  "gefahren",
  "geflogen",
  "gelaufen",
  "geblieben",
  "gewesen",
  "geworden",
  "worden",
  "gestorben",
  "gefallen",
  "gewachsen",
  "geschehen",
  "gelungen",
  "misslungen",
  "gestiegen",
  "gesunken",
  "geschwommen",
  "gesprungen",
  "gerannt",
  "geschritten",
  "geflossen",
  "geflohen",
  "gekrochen",
  "getreten",
  "gezogen",
  "geritten",
  "geglitten",
  "geschlichen",
  "gewichen",
  "gebogen",
  "gebrochen",
  "gestanden",
  "erschrocken",
  "erwacht",
  "entstanden",
  "verreist",
  "verhungert",
  "verdorben",
  "verschwunden",
  "passiert",
  "gereist",
  "gelandet",
  "gestartet",
  "explodiert",
  "spaziert",
  "marschiert",
  "joggt",
  "gejoggt",
  "gewandert",
  "geklettert",
  "gestolpert",
  "gestürzt",
  "gescheitert",
  "geklingelt",
]);

const SEIN_BASE_VERBS = new Set([
  "sein",
  "werden",
  "bleiben",
  "gehen",
  "kommen",
  "fahren",
  "fliegen",
  "laufen",
  "rennen",
  "springen",
  "schwimmen",
  "steigen",
  "sinken",
  "fallen",
  "wachsen",
  "sterben",
  "geschehen",
  "gelingen",
  "misslingen",
  "fließen",
  "fliehen",
  "kriechen",
  "reiten",
  "gleiten",
  "schleichen",
  "weichen",
  "schreiten",
  "treten",
  "ziehen",
  "biegen",
  "brechen",
  "reisen",
  "wandern",
  "klettern",
  "joggen",
  "stolpern",
  "stürzen",
  "landen",
  "starten",
  "passieren",
  "scheitern",
  "aufstehen",
  "entstehen",
  "auferstehen",
  "einschlafen",
  "aufwachen",
  "erwachen",
  "umziehen",
  "einziehen",
  "ausziehen",
  "verschwinden",
  "erscheinen",
  "begegnen",
  "folgen",
]);

const NON_PARTICIPLE_ADJECTIVES = new Set([
  "gut", "alt", "kalt", "spät", "weit", "laut", "hart", "zart", "nett", "fett",
  "fit", "rot", "tot", "bunt", "echt", "recht", "schlecht", "leicht", "feucht",
  "satt", "glatt", "matt", "platt", "bereit", "gesund", "kaputt", "geheim",
  "genau", "genug", "gesamt", "gemein", "gescheit", "offen", "trocken", "eigen",
  "selten", "müde", "krank", "hoch", "groß", "klein", "schnell", "langsam",
]);

function isKnownSeinParticiple(wordLower: string): boolean {
  if (!wordLower || NON_PARTICIPLE_ADJECTIVES.has(wordLower)) return false;
  if (SEIN_BASE_PARTICIPLES.has(wordLower)) return true;

  for (const prefix of ALWAYS_SEPARABLE_PREFIXES) {
    if (wordLower.startsWith(prefix) && wordLower.length > prefix.length + 3) {
      const rest = wordLower.slice(prefix.length);
      if (SEIN_BASE_PARTICIPLES.has(rest)) return true;
    }
  }
  for (const prefix of DUAL_SEPARABLE_PREFIXES) {
    if (wordLower.startsWith(prefix) && wordLower.length > prefix.length + 3) {
      const rest = wordLower.slice(prefix.length);
      if (SEIN_BASE_PARTICIPLES.has(rest)) return true;
    }
  }
  for (const prefix of INSEPARABLE_PREFIXES) {
    if (wordLower.startsWith(prefix) && wordLower.length > prefix.length + 3) {
      const rest = wordLower.slice(prefix.length);
      if (SEIN_BASE_PARTICIPLES.has(rest)) return true;
      if (SEIN_BASE_PARTICIPLES.has(`ge${rest}`)) return true;
    }
  }

  return false;
}

function isTargetVerbCard(target: HighlightTarget | null | undefined): boolean {
  if (!target) return false;
  if (target.grammar?.kind === "verb") return true;
  if (target.grammar?.kind) return false;
  const pos = (target.partOfSpeech || "").toLowerCase();
  return pos.includes("verb") || pos === "فعل";
}

function targetVerbCanUseSein(target: HighlightTarget): boolean {
  const grammar = target.grammar;
  if (grammar?.kind === "verb") {
    if (grammar.usesSeinInPerfect === true || grammar.auxiliary === "sein") return true;
    if (grammar.auxiliary === "haben") {
      // Allow dual-auxiliary movement/change-of-state base verbs even if stored with "haben",
      // while blocking purely transitive haben-verbs (e.g. bezahlen, öffnen) from Zustandspassiv false positives.
      const infCandidate = (grammar.infinitive || target.canonicalForm || target.term || "")
        .trim()
        .toLowerCase();
      const parts = extractWordParts(infCandidate);
      const lastWord = parts[parts.length - 1] || "";
      if (SEIN_BASE_VERBS.has(lastWord)) return true;
      for (const prefix of [...ALWAYS_SEPARABLE_PREFIXES, ...DUAL_SEPARABLE_PREFIXES, ...INSEPARABLE_PREFIXES]) {
        if (lastWord.startsWith(prefix) && lastWord.length > prefix.length + 2) {
          if (SEIN_BASE_VERBS.has(lastWord.slice(prefix.length))) return true;
        }
      }
      return false;
    }
  }
  return true;
}

function collectTargetExplicitParticiples(target: HighlightTarget): Set<string> {
  const result = new Set<string>();
  const grammar = target.grammar;
  if (grammar?.kind === "verb" && grammar.participleII) {
    const cleanedList = grammar.participleII
      .split(/[,/]/)
      .map((p) => p.replace(/^(hat|ist|haben|sein)\s+/i, "").replace(/^sich\s+/i, "").trim().toLowerCase())
      .filter(Boolean);
    for (const p of cleanedList) {
      const parts = extractWordParts(p);
      const last = parts[parts.length - 1];
      if (last) result.add(last);
    }
  }

  // Fallback derived participles if grammar.participleII was omitted
  if (result.size === 0) {
    const infSource =
      (grammar?.kind === "verb" && grammar.infinitive) ||
      target.canonicalForm ||
      target.term ||
      "";
    const parts = extractWordParts(infSource);
    const coreInf = parts[parts.length - 1] || "";
    if (coreInf && isLikelyVerbInfinitive(coreInf)) {
      const split = splitSeparableVerb(coreInf, grammar);
      if (split) {
        for (const bf of buildConjugatedVerbForms(split.baseVerb)) {
          const candidate = `${split.prefix}${bf}`;
          if (bf.startsWith("ge") || candidate.endsWith("t") || SEIN_BASE_PARTICIPLES.has(bf)) {
            result.add(candidate);
          }
        }
      } else {
        const forms = buildConjugatedVerbForms(coreInf);
        for (const f of forms) {
          if (
            (f.startsWith("ge") && f !== coreInf) ||
            isKnownSeinParticiple(f) ||
            (coreInf.endsWith("ieren") && f.endsWith("iert"))
          ) {
            result.add(f);
          }
        }
      }
    }
  }

  return result;
}

function splitSentenceIntoClauses(sentence: string, tokens: WordToken[]): WordToken[][] {
  if (tokens.length === 0) return [];

  // 1. Split by sentence/clause punctuation
  const punctuationSpans: WordToken[][] = [];
  let current: WordToken[] = [];
  for (let i = 0; i < tokens.length; i++) {
    current.push(tokens[i]);
    if (i < tokens.length - 1) {
      const between = sentence.slice(tokens[i].end, tokens[i + 1].start);
      if (/[.,!?;:–—()]/.test(between)) {
        punctuationSpans.push(current);
        current = [];
      }
    }
  }
  if (current.length > 0) punctuationSpans.push(current);

  // 2. Within a punctuation span, split on coordinating conjunctions only if BOTH sides have a finite verb
  const clauses: WordToken[][] = [];
  const hasFiniteVerb = (slice: WordToken[]) =>
    slice.some((t) => FINITE_AUX_OR_MODAL_VERBS.has(t.lower));

  for (const span of punctuationSpans) {
    let start = 0;
    for (let i = 1; i < span.length - 1; i++) {
      if (CLAUSE_COORDINATING_CONJUNCTIONS.has(span[i].lower)) {
        const left = span.slice(start, i);
        const right = span.slice(i + 1);
        if (hasFiniteVerb(left) && hasFiniteVerb(right)) {
          clauses.push(left);
          start = i + 1;
        }
      }
    }
    const tail = span.slice(start);
    if (tail.length > 0) clauses.push(tail);
  }

  return clauses;
}

/**
 * Finds word indices of conjugated "sein" Perfekt auxiliaries (bin, bist, ist, sind, seid)
 * in a Perfekt example sentence, using grammatical auxiliary rules and clause structure
 * so copula "ist", Zustandspassiv, and modal-verb "haben" constructions are not mis-highlighted.
 */
export function findPerfektSeinAuxiliaryIndices(
  sentence: string,
  tokens: WordToken[],
  target: HighlightTarget | null | undefined
): Set<number> {
  const auxIndices = new Set<number>();
  if (!sentence || tokens.length === 0 || !target || !isTargetVerbCard(target)) {
    return auxIndices;
  }

  const explicitParticiples = collectTargetExplicitParticiples(target);
  const canTargetUseSein = targetVerbCanUseSein(target);
  const clauses = splitSentenceIntoClauses(sentence, tokens);

  for (const clause of clauses) {
    const seinCandidates = clause.filter((t) => SEIN_PERF_AUX_FORMS.has(t.lower));
    if (seinCandidates.length === 0) continue;

    // If this clause has a finite non-sein auxiliary (e.g. "haben" for modal double infinitive), skip
    const hasFiniteHabenOrWerden = clause.some((t) =>
      ["habe", "hast", "hat", "haben", "habt", "werde", "wirst", "wird", "werden", "werdet"].includes(t.lower)
    );
    if (hasFiniteHabenOrWerden) continue;

    // Check if this clause actually contains a valid Perfekt Partizip II paired with sein
    let hasPerfektParticipleInClause = false;
    for (let i = 0; i < clause.length; i++) {
      const tok = clause[i];
      if (SEIN_PERF_AUX_FORMS.has(tok.lower) || FINITE_AUX_OR_MODAL_VERBS.has(tok.lower)) {
        continue;
      }
      // Reject capitalized nouns in mid-clause (e.g., "Das Gespräch ist gut.")
      const isMidClauseCapitalized = i > 0 && /^[A-ZÄÖÜ]/.test(tok.text);
      if (isMidClauseCapitalized) continue;
      // Reject zu-infinitives immediately preceded by "zu"
      if (i > 0 && clause[i - 1].lower === "zu") continue;

      if (tok.lower === "worden") {
        hasPerfektParticipleInClause = true;
        break;
      }

      if (isKnownSeinParticiple(tok.lower)) {
        hasPerfektParticipleInClause = true;
        break;
      }

      if (canTargetUseSein && explicitParticiples.has(tok.lower) && !NON_PARTICIPLE_ADJECTIVES.has(tok.lower)) {
        hasPerfektParticipleInClause = true;
        break;
      }
    }

    if (hasPerfektParticipleInClause) {
      for (const sTok of seinCandidates) {
        auxIndices.add(sTok.wordIndex);
      }
    }
  }

  return auxIndices;
}

/**
 * Converts a sentence and sets of highlighted word indices into contiguous HighlightSegments.
 * Guarantees segments.map(s => s.text).join("") === sentence.
 */
function buildSegments(
  sentence: string,
  tokens: WordToken[],
  highlightedIndices: Set<number>,
  auxiliaryIndices: Set<number> = new Set()
): HighlightSegment[] {
  if (!sentence) return [];
  if (highlightedIndices.size === 0 && auxiliaryIndices.size === 0) {
    return [{ text: sentence, highlighted: false }];
  }

  const segments: HighlightSegment[] = [];
  let cursor = 0;

  for (const tok of tokens) {
    const isAux = auxiliaryIndices.has(tok.wordIndex);
    const isTarget = !isAux && highlightedIndices.has(tok.wordIndex);
    if (!isAux && !isTarget) continue;

    if (tok.start > cursor) {
      segments.push({
        text: sentence.slice(cursor, tok.start),
        highlighted: false,
      });
    }
    segments.push(
      isAux
        ? {
            text: sentence.slice(tok.start, tok.end),
            highlighted: false,
            auxiliaryHighlighted: true,
          }
        : {
            text: sentence.slice(tok.start, tok.end),
            highlighted: true,
          }
    );
    cursor = tok.end;
  }

  if (cursor < sentence.length) {
    segments.push({
      text: sentence.slice(cursor),
      highlighted: false,
    });
  }

  return segments;
}

/**
 * Splits a German example sentence into plain and highlighted segments for the target vocabulary word,
 * and optionally highlights conjugated "sein" Perfekt auxiliaries when requested.
 *
 * - Supports simple words, inflected verbs/adjectives/nouns, separable verbs (highlighting both
 *   the conjugated stem and the separated prefix), reflexive verbs, and multi-word expressions.
 * - Strictly word-boundary safe and fully Unicode-aware for German umlauts (ä, ö, ü) and ß.
 * - Never modifies the sentence text, spacing, or punctuation.
 * - Falls back cleanly to returning the unhighlighted sentence if no valid match is found.
 */
export function getHighlightedGermanExampleSegments(
  sentence: string,
  target: HighlightTarget | null | undefined,
  options?: HighlightExampleOptions
): HighlightSegment[] {
  if (!sentence) return [];
  if (!target) return [{ text: sentence, highlighted: false }];

  const tokens = tokenizeWords(sentence);
  if (tokens.length === 0) {
    return [{ text: sentence, highlighted: false }];
  }

  const pos = (target.partOfSpeech || "").trim();
  const grammar = target.grammar || null;
  const auxiliaryIndices = options?.highlightSeinAuxiliary
    ? findPerfektSeinAuxiliaryIndices(sentence, tokens, target)
    : new Set<number>();

  // Build ordered, deduplicated list of candidate target forms
  const candidates: string[] = [];
  const addCandidate = (val?: string | null) => {
    const cleaned = normalizeTargetString(val || "");
    if (!cleaned) return;
    if (!candidates.some((c) => c.toLowerCase() === cleaned.toLowerCase())) {
      candidates.push(cleaned);
    }
  };

  // Prefer canonicalForm (dictionary lemma), then grammar.infinitive, then raw term
  addCandidate(target.canonicalForm);
  if (grammar?.kind === "verb" && grammar.infinitive) {
    addCandidate(grammar.infinitive);
  }
  addCandidate(target.term);

  // Also handle slash-separated variants like "der/die Bekannte" or "aufmachen / öffnen"
  const expandedCandidates: string[] = [];
  for (const c of candidates) {
    expandedCandidates.push(c);
    if (c.includes("/")) {
      for (const part of c.split("/")) {
        const trimmed = part.trim();
        if (trimmed && !expandedCandidates.some((x) => x.toLowerCase() === trimmed.toLowerCase())) {
          expandedCandidates.push(trimmed);
        }
      }
    }
  }

  for (const candidate of expandedCandidates) {
    const matchedIndices = matchCandidate(sentence, tokens, candidate, pos, grammar);
    if (matchedIndices.size > 0) {
      // For complete practical phrase cards where the sentence IS the full target expression,
      // avoid coloring 100% of the sentence text in highlight color.
      if (tokens.length >= 3 && matchedIndices.size === tokens.length && auxiliaryIndices.size === 0) {
        return [{ text: sentence, highlighted: false }];
      }
      return buildSegments(sentence, tokens, matchedIndices, auxiliaryIndices);
    }
  }

  if (auxiliaryIndices.size > 0) {
    return buildSegments(sentence, tokens, new Set<number>(), auxiliaryIndices);
  }

  return [{ text: sentence, highlighted: false }];
}
