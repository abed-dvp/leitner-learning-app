/**
 * Intelligent Local German Vocabulary Extractor
 * Extracts German vocabulary candidates from pasted text without making API calls.
 */

// Common standalone German stopwords, pronouns, prepositions, and grammatical function words
const GERMAN_STOPWORDS = new Set([
  "aber", "als", "am", "an", "auch", "auf", "aus", "bei", "beim", "bis", "da", "damit",
  "dann", "darum", "das", "dass", "daß", "dein", "deine", "dem", "den", "denn", "der",
  "des", "deshalb", "dessen", "dich", "die", "dies", "diese", "diesem", "diesen",
  "dieser", "dieses", "dir", "doch", "dort", "du", "durch", "ein", "eine", "einem",
  "einen", "einer", "eines", "er", "es", "euch", "euer", "eure", "für", "gab", "ganz",
  "gar", "gegen", "geht", "gibt", "habe", "haben", "hat", "hatte", "hatten", "hier",
  "hinter", "ich", "ihm", "ihn", "ihr", "ihre", "ihrem", "ihren", "ihrer", "ihres",
  "im", "immer", "in", "ins", "ist", "ja", "jede", "jedem", "jeden", "jeder", "jedes",
  "jetzt", "kann", "kannst", "können", "könnte", "könnten", "macht", "machen", "man",
  "mehr", "mein", "meine", "meinem", "meinen", "meiner", "meines", "mich", "mir",
  "mit", "muss", "muß", "müssen", "nach", "nachdem", "nein", "nicht", "nichts", "noch",
  "nun", "nur", "oder", "ohne", "sehr", "sein", "seine", "seinem", "seinen", "seiner",
  "seines", "sich", "sie", "sind", "so", "sogar", "solche", "solchem", "solchen",
  "solcher", "solches", "soll", "sollen", "sollte", "sollten", "somit", "sonst",
  "über", "um", "und", "uns", "unser", "unsere", "unserem", "unseren", "unserer",
  "unter", "viel", "viele", "vom", "von", "vor", "war", "waren", "warum", "was",
  "weder", "weil", "weiter", "welche", "welchem", "welchen", "welcher", "welches",
  "wem", "wen", "wenn", "wer", "werde", "werden", "werdet", "wie", "wieder", "will",
  "wir", "wird", "wirst", "wo", "wollen", "wollte", "wollten", "wurde", "wurden",
  "zu", "zum", "zur", "zwar", "zwischen"
]);

// Common German collocations and multi-word expressions
const KNOWN_EXPRESSIONS = [
  "in Betracht ziehen",
  "in Frage kommen",
  "infrage kommen",
  "zur Verfügung stehen",
  "zur Verfügung stellen",
  "Bescheid wissen",
  "Bescheid geben",
  "Bescheid sagen",
  "Angst haben",
  "Wert legen auf",
  "sich Mühe geben",
  "eine Rolle spielen",
  "Schluss machen",
  "Eindruck machen",
  "Abschied nehmen",
  "Kritik üben",
  "Ruhe bewahren",
  "Recht haben",
  "Erfahrungen sammeln",
  "im Voraus",
  "von Bedeutung sein",
  "unter Druck stehen",
  "sich Sorgen machen",
  "auf dem Laufenden halten",
  "jdm. die Daumen drücken",
  "die Daumen drücken",
  "im Klaren sein",
  "eine Entscheidung treffen",
  "in Kauf nehmen",
  "zum Ausdruck bringen"
];

// Common German article mapping helpers
const ARTICLE_NOMINATIVE_MAP: Record<string, "der" | "die" | "das"> = {
  der: "der",
  die: "die",
  das: "das",
  dem: "der", // common heuristic; article can be refined during generation
  den: "der",
  des: "der",
  ein: "der",
  eine: "die",
  einen: "der",
  einem: "der",
  einer: "die",
  eines: "das",
};

/**
 * Normalizes term candidate for deduplication and sorting
 */
function cleanCandidateTerm(term: string): string {
  return term
    .replace(/[«»"“”„‚‘()[\]{}<>.,;:!?_/~\\#+=*^%$@|]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Extracts unique German vocabulary candidates from raw text
 */
export function extractGermanVocabularyFromText(text: string): string[] {
  if (!text || typeof text !== "string") return [];

  const raw = text.trim();
  if (!raw) return [];

  const extractedList: string[] = [];
  const seenLower = new Set<string>();

  const addCandidate = (candidate: string) => {
    const cleaned = cleanCandidateTerm(candidate);
    if (!cleaned || cleaned.length < 2) return;
    
    // Ignore pure numbers or single letters
    if (/^\d+$/.test(cleaned) || cleaned.length === 1) return;

    const lower = cleaned.toLowerCase();
    if (seenLower.has(lower)) return;

    // Check if it's just a single stopword
    if (GERMAN_STOPWORDS.has(lower) && !cleaned.includes(" ")) {
      return;
    }

    seenLower.add(lower);
    extractedList.push(cleaned);
  };

  // 1. Check for known multi-word expressions in the text
  for (const expr of KNOWN_EXPRESSIONS) {
    const regex = new RegExp(`\\b${expr.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
    if (regex.test(raw)) {
      addCandidate(expr);
    }
  }

  // 2. Tokenize by sentences and phrases
  const sentences = raw.split(/[.!?;\n\r\t]+/).map((s) => s.trim()).filter(Boolean);

  for (const sentence of sentences) {
    const words = sentence.split(/\s+/).map((w) => w.replace(/[«»"“”„‚‘()[\]{}<>.,;:!?_/~\\#+=*^%$@|]/g, "").trim()).filter(Boolean);

    for (let i = 0; i < words.length; i++) {
      const current = words[i];
      if (!current || current.length < 2) continue;

      const lowerCurrent = current.toLowerCase();

      // Check for reflexive verbs (e.g. "sich freuen", "sich erinnern")
      if (lowerCurrent === "sich" && i + 1 < words.length) {
        const nextWord = words[i + 1].toLowerCase();
        if (nextWord.endsWith("en") || nextWord.endsWith("eln") || nextWord.endsWith("ern")) {
          addCandidate(`sich ${words[i + 1]}`);
          i++; // skip next
          continue;
        }
      }

      // Check for article + Capitalized Noun (e.g., "der Engpass", "die Sprache", "das Haus", "ein Problem")
      if (
        (lowerCurrent === "der" ||
          lowerCurrent === "die" ||
          lowerCurrent === "das" ||
          lowerCurrent === "ein" ||
          lowerCurrent === "eine" ||
          lowerCurrent === "einen" ||
          lowerCurrent === "einem" ||
          lowerCurrent === "einer") &&
        i + 1 < words.length
      ) {
        const nextWord = words[i + 1];
        // If next word is a capitalized German noun
        if (/^[A-ZÄÖÜ][a-zäöüß]+$/.test(nextWord) && !GERMAN_STOPWORDS.has(nextWord.toLowerCase())) {
          const article = ARTICLE_NOMINATIVE_MAP[lowerCurrent] || lowerCurrent;
          // Check if followed by an adjective or compound
          addCandidate(`${article} ${nextWord}`);
          i++; // skip next
          continue;
        }
      }

      // Check for standalone Capitalized German Noun (e.g., "Engpass", "Entscheidung", "Herausforderung")
      if (/^[A-ZÄÖÜ][a-zäöüß]+$/.test(current)) {
        if (!GERMAN_STOPWORDS.has(lowerCurrent)) {
          addCandidate(current);
          continue;
        }
      }

      // Check for common German Infinitives or meaningful verbs (e.g., "schwören", "entgegenkommen", "verhandeln")
      if (/^[a-zäöüß]+(en|eln|ern)$/.test(lowerCurrent)) {
        if (!GERMAN_STOPWORDS.has(lowerCurrent) && lowerCurrent.length >= 4) {
          addCandidate(lowerCurrent);
          continue;
        }
      }

      // Check for meaningful adjectives/adverbs (e.g., "wohlwollend", "mittlerweile", "zuverlässig", "nachhaltig")
      if (
        lowerCurrent.endsWith("ig") ||
        lowerCurrent.endsWith("lich") ||
        lowerCurrent.endsWith("bar") ||
        lowerCurrent.endsWith("sam") ||
        lowerCurrent.endsWith("haft") ||
        lowerCurrent.endsWith("los") ||
        lowerCurrent.endsWith("voll") ||
        lowerCurrent.endsWith("end") ||
        lowerCurrent.endsWith("weise")
      ) {
        if (!GERMAN_STOPWORDS.has(lowerCurrent) && lowerCurrent.length >= 4) {
          addCandidate(lowerCurrent);
          continue;
        }
      }

      // General word check for other German words (>= 4 letters and not stopword)
      if (
        /^[A-ZÄÖÜa-zäöüß-]+$/.test(current) &&
        current.length >= 4 &&
        !GERMAN_STOPWORDS.has(lowerCurrent)
      ) {
        addCandidate(current);
      }
    }
  }

  // Sort candidates: Multi-word expressions and capitalized nouns first, then verbs/adjectives
  return extractedList.slice(0, 50); // Cap at 50 candidate items max for UI clarity
}
