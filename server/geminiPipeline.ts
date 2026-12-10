import { GoogleGenAI, Type, ThinkingLevel } from "@google/genai";
import { FlashcardOutputSchema, type Flashcard, type FlashcardOutput } from "../src/types";
import {
  validateFlashcardSemantics,
  normalizeClozeString,
  generateClozeFromFullSentence,
  countClozeTokens,
  isTargetExposedInCloze,
  isSimplerExampleInstruction,
  countWhitespaceGermanWords,
  validateSimplerExampleSentence,
} from "../src/utils/flashcardValidator";
import {
  BACK_SECTION_REGISTRY,
  isGeneratableBackSectionKey,
  isVerbCard,
  isNounCard,
  isAdjectiveCard,
  isTransformedExampleApplicable,
  type GeneratableBackSectionKey,
  type SectionGenerationPatch,
} from "../src/utils/backSectionRegistry";
import { resolveVerbMorphology } from "../src/utils/grammarAuditEngine";
import { extractCoreVerbInfinitive } from "../src/utils/specialGrammarForms";
import {
  areEquivalentMeanings,
  getOutputLanguagePromptName,
  normalizeOutputLanguage,
  resolveCardOutputLanguage,
  type FlashcardOutputLanguage,
} from "../src/utils/cardLanguage";

export const FLASHCARD_MODEL = "gemini-3.5-flash-lite";
export const VALID_MODELS = [FLASHCARD_MODEL] as const;
export type GeminiModelId = (typeof VALID_MODELS)[number];
export const PRIMARY_MODEL: GeminiModelId = FLASHCARD_MODEL;

// Delays for transient error retries (maximum 2 retries): ~1s, ~2s (+ random jitter)
export const TRANSIENT_RETRY_DELAYS_MS = [1000, 2000] as const;
export const MAX_TRANSIENT_RETRIES = 2;
const PER_ATTEMPT_TIMEOUT_MS = 35000;

export const FLASHCARD_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    term: { type: Type.STRING },
    canonicalForm: { type: Type.STRING },
    partOfSpeech: { type: Type.STRING },
    primaryMeaning: { type: Type.STRING },
    secondaryMeaning: { type: Type.STRING, nullable: true },
    synonym: { type: Type.STRING, nullable: true },
    noSynonym: { type: Type.BOOLEAN, nullable: true },
    exampleFull: { type: Type.STRING },
    exampleCloze: { type: Type.STRING },
    exampleTranslation: { type: Type.STRING },
    transformedExample: { type: Type.STRING, nullable: true },
    transformedExampleTranslation: { type: Type.STRING, nullable: true },
    grammar: {
      type: Type.OBJECT,
      properties: {
        kind: { type: Type.STRING },
        article: { type: Type.STRING, nullable: true },
        gender: { type: Type.STRING, nullable: true },
        plural: { type: Type.STRING, nullable: true },
        pluralArticle: { type: Type.STRING, nullable: true },
        pluralUsesUmlaut: { type: Type.BOOLEAN, nullable: true },
        noPlural: { type: Type.BOOLEAN, nullable: true },
        infinitive: { type: Type.STRING, nullable: true },
        auxiliary: { type: Type.STRING, nullable: true },
        participleII: { type: Type.STRING, nullable: true },
        usesSeinInPerfect: { type: Type.BOOLEAN, nullable: true },
        separable: { type: Type.BOOLEAN, nullable: true },
        comparative: { type: Type.STRING, nullable: true },
        superlative: { type: Type.STRING, nullable: true },
        details: { type: Type.STRING, nullable: true },
      },
      required: ["kind"],
    },
    similarWords: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          word: { type: Type.STRING },
          difference: { type: Type.STRING },
        },
        required: ["word", "difference"],
      },
    },
    explanation: { type: Type.STRING },
    nuance: { type: Type.STRING, nullable: true },
  },
  required: [
    "term",
    "canonicalForm",
    "partOfSpeech",
    "primaryMeaning",
    "synonym",
    "exampleFull",
    "exampleCloze",
    "exampleTranslation",
    "transformedExample",
    "transformedExampleTranslation",
    "grammar",
    "similarWords",
    "explanation",
  ],
};

/**
 * Shared Default German Example Sentence Generation Rules
 * Applied across single generation, bulk generation, vocabulary extraction,
 * card regeneration, and the "Simple Example" revision action.
 */
export const DEFAULT_GERMAN_EXAMPLE_RULES = `
DEFAULT GERMAN EXAMPLE SENTENCE RULES (MANDATORY FOR ALL FLASHCARDS):
- EXACT LENGTH: MUST strictly contain 5–8 German words (whitespace-separated German words), preferably 6–7 words. NEVER fewer than 5 words; NEVER more than 8 words.
- CONCRETE & VISUALIZABLE SITUATIONS (CRITICAL):
  * Every example MUST describe a specific, easy-to-visualize everyday situation (work, home, shopping, transport, appointments, friends).
  * Prefer concrete nouns, familiar objects, named people/roles, and clear places over abstract concepts or vague references.
  * Make it clear WHO is doing WHAT, and to WHAT or WHOM, so the sentence stands on its own without missing context.
  * Choose situations that naturally demonstrate the target vocabulary's real meaning.
  * Avoid abstract or context-dependent sentences that require additional explanation.
- DIRECT VERBS & AVOIDING VAGUE PRONOUNS / MODAL OVERUSE:
  * Use simple, direct verbs in PRÄSENS (present tense) instead of unnecessarily relying on modal verbs ("müssen", "können", "sollen", "wollen", "dürfen").
  * Prefer concrete nouns over vague pronouns ("das", "es", "ihn", "sie"). Use pronouns and modal verbs ONLY when they genuinely make the example more natural or meaningful.
  * Strictly avoid overusing generic frames or low-value templates such as:
    - "Wir müssen ..."
    - "Ich kann ..."
    - "Das ist ..."
    - "X ist wichtig." / "X ist interessant." / "X ist gut."
    - "Ich habe X."
- TENSE, GRAMMAR & VARIETY:
  * MUST strictly be in PRÄSENS (present tense) only — do NOT use past tense (Perfekt, Präteritum) or future.
  * Use accessible A1–A2 grammar and natural, idiomatic German.
  * Vary subjects, sentence structures, and everyday situations across generated cards (e.g., Die Mitarbeiter, Der Techniker, Meine Nachbarin, Die Lieferung, Der Arzt, Unsere Kunden). Do NOT make all sentences follow the same template; naturalness and meaningful context are more important than mechanical variation.
- QUALITY CONTRAST & BENCHMARKS:
  * Target "an andere Stellen verschieben":
    - WEAK (vague pronoun + unnecessary modal): "Wir müssen das an andere Stellen verschieben."
    - BETTER (still modal-heavy): "Wir müssen Aufgaben an andere Stellen verschieben."
    - PREFERRED (concrete object, direct verb, clear scene): "Die Mitarbeiter verschieben Tische an andere Stellen." (7 words)
  * "ausfallen" -> "Wegen des Sturms fällt unser Flug aus." (7 words)
  * "prüfen" -> "Der Techniker prüft heute meinen Internetanschluss." (6 words)
  * "bezahlen" -> "Wir bezahlen die Rechnung direkt am Tisch." (7 words)
  * "ankommen" -> "Die Lieferung kommt morgen bei uns an." (7 words)
  * "suchen" -> "Meine Nachbarin sucht heute ihre Katze." (6 words)
- NATURAL TARGET VOCABULARY: Naturally include the target vocabulary word, including its correctly inflected or conjugated form in Präsens (including separable verb prefixes, noun plural forms, or adjective declensions).
- CLOZE REQUIREMENT ("exampleCloze"): Created from "exampleFull" by replacing ONLY the target expression with exactly ONE cloze token: "…". The target word must NOT remain exposed elsewhere in exampleCloze. For separable verbs or multi-word idioms, treat the target unit as one single cloze "…".
- TRANSLATION ("exampleTranslation"): Provide an accurate, natural Persian translation strictly matching "exampleFull".
- CONSISTENCY & MEANING ALIGNMENT: Whenever an example is generated or changed, keep "exampleFull", "exampleCloze", and "exampleTranslation" consistent, and place the sense/usage demonstrated in this example at position #1 (the very beginning) of "primaryMeaning" while preserving other valid meanings after meaning #1.
`;

/**
 * Shared Persian Explanation & Usage Quality Rules
 * Applied across single generation, bulk generation, regeneration,
 * validation repair, and AI revisions of the explanation field.
 */
export const DEFAULT_PERSIAN_EXPLANATION_RULES = `
PERSIAN EXPLANATION & USAGE QUALITY RULES (MANDATORY FOR "explanation"):
- CORE OBJECTIVE: Teach the learner something concrete and useful that is NOT already obvious from "primaryMeaning", "exampleFull" / "exampleTranslation", or "grammar".
- PRIORITIZE (include only what is genuinely relevant — do NOT force all four categories into every card):
  1. Real usage: When and in what real situations Germans naturally use this word (context, register, domain, typical actor/subject).
  2. Important distinctions: Differences from a commonly confused German word, ONLY when genuinely relevant.
  3. Useful patterns: Common collocations, prepositions/cases, or recurring sentence structures worth remembering.
  4. Common mistakes: A specific mistake learners should avoid, when applicable.
- WRITING RULES:
  * Write in natural, concise Persian (or the requested Explanation Language).
  * Normally use 1–3 short, information-rich sentences.
  * Include a short German phrase or collocation when it makes the explanation more useful.
  * Do NOT repeat the word's translation ("primaryMeaning") or paraphrase the existing example sentence ("exampleFull").
  * STRICTLY AVOID generic filler such as "این واژه در زبان آلمانی کاربرد زیادی دارد", "در مکالمات روزمره و محیط کاری بسیار مفید است", "This word is commonly used in German", or "It is useful in everyday situations."
  * Do NOT invent distinctions, usage restrictions, or grammar rules.
  * Do NOT force all four information categories into every card.
  * If a word needs little explanation, keep it very short (1 brief useful sentence) rather than adding filler.
- QUALITY BENCHMARK:
  * Word: "liefern"
    - GOOD: "معمولاً وقتی فروشنده یا شرکت حمل‌ونقل کالا را به مقصد می‌رساند از liefern استفاده می‌کنیم. schicken بیشتر بر فرستادن تأکید دارد، نه تحویل. ترکیب رایج: an Kunden liefern."
    - BAD (NEVER write like this): "این فعل در زبان آلمانی کاربرد زیادی دارد و برای تحویل دادن استفاده می‌شود. در مکالمات روزمره و محیط کاری بسیار مفید است."
`;

/**
 * Shared Wortherkunft ("ریشه و داستان واژه") Rules
 * Applied across new flashcard generation, on-demand single-section generation, and AI revision.
 */
export const DEFAULT_WORTHERKUNFT_RULES = `
WORTHERKUNFT ("etymology" — ریشه و داستان واژه) RULES:
- GOAL:
  Explain the word's structure, reveal an interesting piece of its real history, and clearly connect that history to its modern meaning — in plain, enjoyable Persian that is easy to understand, without academic jargon.
- REQUIRED STRUCTURE (use two readable sections separated by a line break, with these exact Persian headings):
  1. ساختار واژه:
     * Briefly explain the word's meaningful components (prefixes, roots, or compound parts) and their literal meanings.
     * Keep this part concise so the main focus remains on the historical evolution.
  2. سیر تحول تاریخی:
     * Make this section more informative and substantial than the structural explanation.
     * Explain an earlier meaning or historical form when reliably known.
     * Include one or two interesting, concrete historical details (such as real cultural practices, everyday objects, metaphors, or older contexts).
     * Clearly show how the earlier meaning relates to and evolved into the word's modern usage.
     * Explain semantic changes in plain, everyday Persian rather than technical linguistic terminology.
- WRITING GUIDELINES & LENGTH:
  * Aim for approximately 80–110 Persian words, depending on the available historical information.
  * Prefer clear, concrete explanations with meaningful historical depth instead of explaining only the word's components.
  * Avoid excessive details, long lists of ancient word forms, and academic etymological analysis.
  * NEVER invent dates, historical events, or etymologies.
  * Do NOT force an unsupported historical timeline. If little is known, explain the documented connections briefly.
  * STRICTLY no fictional stories, memory tricks, mnemonics, or separate mental images.
`;

export const DEFAULT_TRANSFORMED_EXAMPLE_RULES = `
GRAMMATICAL VARIATION OF EXAMPLE SENTENCE ("transformedExample" & "transformedExampleTranslation"):
- CRITICAL RULE: "transformedExample" MUST be a direct grammatical transformation of the EXACT "exampleFull" sentence — preserving the original people, objects, modal verbs, context, and meaning as much as grammatically possible. NEVER invent a completely different sentence or scene, and NEVER drop or rewrite a modal verb just to simplify the transformation!
- Do NOT force "transformedExample" into the 5–8-word limit if natural Perfekt or Plural grammar requires an extra word.
- FOR VERBS AND VERBAL EXPRESSIONS (grammar.kind === "verb") — PERFEKT EXAMPLE:
  * Convert the EXACT "exampleFull" from Präsens into Perfekt.
  * Direct verb example:
    - exampleFull: "Das Kind zertritt versehentlich die Blumen."
    - transformedExample: "Das Kind hat versehentlich die Blumen zertreten."
  * Separable / multiword verbal expression example:
    - exampleFull: "Das Team geht rational an das Problem heran."
    - transformedExample: "Das Team ist rational an das Problem herangegangen."
  * MODAL VERB RULE (CRITICAL — DOUBLE INFINITIVE / ERSATZINFINITIV):
    - If "exampleFull" contains a modal verb ("müssen", "können", "sollen", "wollen", "dürfen", "mögen") + infinitive, you MUST preserve the modal verb, subject, objects, and exact meaning using German double-infinitive Perfekt ("haben" conjugated + main verb infinitive + modal verb infinitive).
    - Example:
      - exampleFull: "Wir müssen jetzt rational herangehen."
      - transformedExample: "Wir haben jetzt rational herangehen müssen."
      (Notice: use "haben ... herangehen müssen", even though the core verb "herangehen" itself takes "sein" + "herangegangen" in standalone Perfekt!)
    - NEVER replace or rewrite the sentence to eliminate the modal verb!
  * For non-modal sentences, use the correct auxiliary ("haben" or "sein") conjugated for the subject, the exact Partizip II (matching grammar.participleII), and natural German Satzklammer word order.
  * "transformedExampleTranslation": accurate, natural Persian translation of the Perfekt sentence.
- FOR COUNTABLE NOUNS (grammar.kind === "noun" and grammar.noPlural !== true) — PLURAL EXAMPLE:
  * Convert "exampleFull" so that the target noun appears in its plural form (matching grammar.plural).
  * Example:
    - exampleFull: "Die Blume wächst im Garten."
    - transformedExample: "Die Blumen wachsen im Garten."
  * Adjust articles (e.g. der/die/das -> die, ein/eine -> keine or omit indefinite article, dem/der -> den + -n in Dative plural), verb conjugation (singular -> plural when the target noun is the subject), pronouns, and adjective endings as grammatically needed while preserving the exact same scene and context.
  * "transformedExampleTranslation": accurate, natural Persian translation of the Plural sentence.
- FOR OTHER WORD TYPES (adjectives, adverbs, prepositions, non-verbal idioms/phrases) OR UNCOUNTABLE NOUNS (grammar.noPlural === true):
  * Set BOTH "transformedExample": null and "transformedExampleTranslation": null.
`;

export const FLASHCARD_JSON_INSTRUCTIONS = `
Return a strictly valid JSON object representing a flashcard without any markdown formatting, backticks, or extra commentary.
The JSON must adhere to this exact schema:
{
  "term": string (the exact word or phrase entered by user),
  "canonicalForm": string (for verbs: infinitive; for multiword verbal expressions: canonical expression e.g. "rational herangehen", "Bescheid geben", "in Frage stellen"; for nouns: canonical form with article; for other parts of speech: dictionary headword),
  "partOfSpeech": string (e.g. "Nomen", "Verb", "Verbphrase", "Adjektiv", "Adverb", "Präposition", "Redewendung"),
  "primaryMeaning": string (REQUIRED: short, natural Persian meaning focused on the most common everyday usage. Meaning at position #1 MUST match the usage demonstrated in exampleFull),
  "secondaryMeaning": string (REQUIRED: short, accurate, natural English translation/meaning of the word or phrase — NEVER null or empty),
  "synonym": string | null (REQUIRED WHENEVER APPLICABLE: one natural direct German synonym or short synonymous German expression semantically close in everyday contexts. Never repeat the target word. Almost all verbs, adjectives, adverbs, common nouns, and idioms/phrases have a natural German synonym or equivalent expression—always provide one when it exists! Set to null ONLY in the rare case where a concrete object noun or grammatical word genuinely has no natural German synonym),
  "noSynonym": boolean | null (true ONLY in the rare case where no natural German synonym exists and "synonym" is null; false whenever "synonym" is provided),
  "exampleFull": string (a concrete, easy-to-visualize everyday German sentence. MUST strictly be in Präsens / present tense. MUST contain 5–8 WORDS, preferably 6–7 words. NEVER fewer than 5; NEVER more than 8 words. Prefer concrete nouns and simple direct verbs over vague pronouns like 'das'/'es'/'ihn'/'sie' or unnecessary modal verbs like 'müssen'/'können'/'sollen'. Avoid generic frames like 'Wir müssen ...', 'Ich kann ...', 'Das ist ...', or 'X ist wichtig'. Varied realistic everyday situations with simple A1–A2 syntax),
  "exampleCloze": string (the exact exampleFull sentence with ONLY the target word/phrase replaced by "…". Exactly ONE cloze token per sentence. For separable verbs or idioms, treat the target unit as one cloze "…"),
  "exampleTranslation": string (REQUIRED: natural Persian translation strictly matching exampleFull),
  "transformedExample": string | null (REQUIRED for verbs, verbal expressions with grammar.kind="verb", and countable nouns: direct grammatical transformation of exampleFull into Perfekt for verbs, or Plural of the target noun for countable nouns, preserving the exact same people, objects, modal verbs, context, and meaning; null for adjectives, non-verbal idioms/phrases, adverbs, prepositions, or uncountable nouns with noPlural=true),
  "transformedExampleTranslation": string | null (REQUIRED whenever transformedExample is non-null: accurate Persian translation of transformedExample; null otherwise),
  "grammar": {
    "kind": "noun" | "verb" | "adjective" | "other" (CRITICAL: use "verb" for BOTH single-word verbs AND multiword verbal expressions like "rational herangehen", "Bescheid geben", "in Frage stellen"; use "other" for non-verbal idioms/phrases like "auf jeden Fall", "unter anderem", "im Grunde genommen", adverbs, prepositions, and particles),
    "article": "der" | "die" | "das" | null (REQUIRED for nouns),
    "plural": string | null (REQUIRED for countable nouns: plural form without article, e.g. "Tische", "Zuschläge"; null ONLY if noun has no ordinary plural / Singularetantum with noPlural=true),
    "pluralArticle": "die" | null (for nouns when plural exists),
    "pluralUsesUmlaut": boolean (true if noun plural adds umlaut),
    "noPlural": boolean | null (for nouns: true ONLY if the noun has no ordinary plural form in German / Singularetantum, otherwise false),
    "infinitive": string | null (REQUIRED for verbs & verbal expressions: the core verb infinitive, e.g. "gehen", "herangehen", "geben", "stellen", "aufräumen", "sich entscheiden". For "rational herangehen" use "herangehen"; for "Bescheid geben" use "geben"; for "in Frage stellen" use "stellen"),
    "auxiliary": "haben" | "sein" | null (REQUIRED for verbs & verbal expressions: "haben" or "sein" for the core verb, e.g. "herangehen" -> "sein", "geben" -> "haben", "stellen" -> "haben"),
    "participleII": string | null (REQUIRED for verbs & verbal expressions: exact canonical single-word German Partizip II of the core verb WITHOUT leading hat/ist/sich and NEVER multiword, e.g. "herangegangen", "gegeben", "gestellt", "gegangen", "aufgeräumt", "entschieden", "gebracht", "studiert", "verstanden". CRITICAL: DO NOT use Präteritum/simple past and NEVER attach modifiers like "gerational herangeht"),
    "usesSeinInPerfect": boolean | null (REQUIRED for verbs & verbal expressions: true if the core verb uses sein in Perfekt, false if haben),
    "separable": boolean | null (for verbs & verbal expressions: true if the core verb has a separable prefix like "herangehen"/"aufräumen", false otherwise),
    "comparative": string | null (REQUIRED for gradable adjectives: e.g. "schneller", "besser"; null if non-gradable),
    "superlative": string | null (REQUIRED for gradable adjectives: e.g. "am schnellsten", "am besten"; null if non-gradable),
    "details": string | null (REQUIRED for grammar.kind="other" such as non-verbal phrases, idioms, adverbs, prepositions, and for non-gradable adjectives: concise practical grammatical note in Persian)
  },
  "similarWords": [
    {
      "word": string (REQUIRED: first genuinely close German word, not identical to target),
      "difference": string (REQUIRED: short practical difference in Persian)
    },
    {
      "word": string (REQUIRED: second genuinely close German word, not identical to target),
      "difference": string (REQUIRED: short practical difference in Persian)
    }
  ],
  "explanation": string (REQUIRED: 1 to 3 short, concrete, information-rich sentences in Persian teaching real usage, relevant distinctions, useful collocations/prepositions, or common mistakes NOT already obvious from primaryMeaning, exampleFull, or grammar. Include a short German phrase when helpful. Do not repeat the translation, paraphrase the example, or write generic filler. Keep very short if little explanation is needed),
  "nuance": string | null (short note if formal, colloquial, or specific context, or null)
}
`;

export function buildGermanExampleRules(outputLang: FlashcardOutputLanguage): string {
  if (outputLang === "fa") return DEFAULT_GERMAN_EXAMPLE_RULES;
  return DEFAULT_GERMAN_EXAMPLE_RULES.replace(
    `Provide an accurate, natural Persian translation strictly matching "exampleFull".`,
    `Provide an accurate, natural English translation strictly matching "exampleFull".`
  );
}

export function buildExplanationRules(outputLang: FlashcardOutputLanguage): string {
  if (outputLang === "fa") return DEFAULT_PERSIAN_EXPLANATION_RULES;
  return `
ENGLISH EXPLANATION & USAGE QUALITY RULES (MANDATORY FOR "explanation"):
- CORE OBJECTIVE: Teach the learner something concrete and useful that is NOT already obvious from "primaryMeaning", "exampleFull" / "exampleTranslation", or "grammar".
- PRIORITIZE (include only what is genuinely relevant — do NOT force all four categories into every card):
  1. Real usage: When and in what real situations Germans naturally use this word (context, register, domain, typical actor/subject).
  2. Important distinctions: Differences from a commonly confused German word, ONLY when genuinely relevant.
  3. Useful patterns: Common collocations, prepositions/cases, or recurring sentence structures worth remembering.
  4. Common mistakes: A specific mistake learners should avoid, when applicable.
- WRITING RULES:
  * Write in natural, concise English.
  * Normally use 1–3 short, information-rich sentences.
  * Include a short German phrase or collocation when it makes the explanation more useful.
  * Do NOT repeat the word's translation ("primaryMeaning") or paraphrase the existing example sentence ("exampleFull").
  * STRICTLY AVOID generic filler such as "This word is commonly used in German" or "It is useful in everyday situations."
  * Do NOT invent distinctions, usage restrictions, or grammar rules.
  * Do NOT force all four information categories into every card.
  * If a word needs little explanation, keep it very short (1 brief useful sentence) rather than adding filler.
- QUALITY BENCHMARK:
  * Word: "liefern"
    - GOOD: "Used when a seller or courier delivers goods to a destination. Unlike 'schicken' (which focuses on sending), 'liefern' emphasizes arrival. Common pattern: an Kunden liefern."
    - BAD (NEVER write like this): "This verb is commonly used in German and means to deliver. It is very useful in everyday conversations and at work."
`;
}

export function buildWortherkunftRules(outputLang: FlashcardOutputLanguage): string {
  if (outputLang === "fa") return DEFAULT_WORTHERKUNFT_RULES;
  return `
WORTHERKUNFT ("etymology" — Word Origin & History) RULES:
- GOAL:
  Explain the word's structure, reveal an interesting piece of its real history, and clearly connect that history to its modern meaning — in plain, enjoyable English that is easy to understand, without academic jargon.
- REQUIRED STRUCTURE (use two readable sections separated by a line break, with these exact English headings):
  1. Word Structure:
     * Briefly explain the word's meaningful components (prefixes, roots, or compound parts) and their literal meanings.
     * Keep this part concise so the main focus remains on the historical evolution.
  2. Historical Evolution:
     * Make this section more informative and substantial than the structural explanation.
     * Explain an earlier meaning or historical form when reliably known.
     * Include one or two interesting, concrete historical details (such as real cultural practices, everyday objects, metaphors, or older contexts).
     * Clearly show how the earlier meaning relates to and evolved into the word's modern usage.
     * Explain semantic changes in plain, everyday English rather than technical linguistic terminology.
- WRITING GUIDELINES & LENGTH:
  * Aim for approximately 80–110 English words, depending on the available historical information.
  * Prefer clear, concrete explanations with meaningful historical depth instead of explaining only the word's components.
  * Avoid excessive details, long lists of ancient word forms, and academic etymological analysis.
  * NEVER invent dates, historical events, or etymologies.
  * Do NOT force an unsupported historical timeline. If little is known, explain the documented connections briefly.
  * STRICTLY no fictional stories, memory tricks, mnemonics, or separate mental images.
`;
}

export function buildTransformedExampleRules(outputLang: FlashcardOutputLanguage): string {
  if (outputLang === "fa") return DEFAULT_TRANSFORMED_EXAMPLE_RULES;
  return DEFAULT_TRANSFORMED_EXAMPLE_RULES.replace(
    /accurate, natural Persian translation/g,
    "accurate, natural English translation"
  );
}

export function buildFlashcardJsonInstructions(outputLang: FlashcardOutputLanguage): string {
  if (outputLang === "fa") return FLASHCARD_JSON_INSTRUCTIONS;
  return `
Return a strictly valid JSON object representing a flashcard without any markdown formatting, backticks, or extra commentary.
The JSON must adhere to this exact schema:
{
  "term": string (the exact German word or phrase entered by user),
  "canonicalForm": string (for verbs: infinitive; for multiword verbal expressions: canonical expression e.g. "rational herangehen", "Bescheid geben", "in Frage stellen"; for nouns: canonical form with article; for other parts of speech: dictionary headword),
  "partOfSpeech": string (e.g. "Nomen", "Verb", "Verbphrase", "Adjektiv", "Adverb", "Präposition", "Redewendung"),
  "primaryMeaning": string (REQUIRED: short, natural English meaning focused on the most common everyday usage. Meaning at position #1 MUST match the usage demonstrated in exampleFull),
  "secondaryMeaning": null (MUST be null when generating in English so primaryMeaning is not duplicated),
  "synonym": string | null (REQUIRED WHENEVER APPLICABLE: one natural direct German synonym or short synonymous German expression semantically close in everyday contexts. Never repeat the target word. Set to null ONLY in the rare case where a concrete object noun or grammatical word genuinely has no natural German synonym),
  "noSynonym": boolean | null (true ONLY in the rare case where no natural German synonym exists and "synonym" is null; false whenever "synonym" is provided),
  "exampleFull": string (a concrete, easy-to-visualize everyday German sentence. MUST strictly be in Präsens / present tense. MUST contain 5–8 WORDS, preferably 6–7 words. NEVER fewer than 5; NEVER more than 8 words. Prefer concrete nouns and simple direct verbs over vague pronouns like 'das'/'es'/'ihn'/'sie' or unnecessary modal verbs like 'müssen'/'können'/'sollen'. Avoid generic frames like 'Wir müssen ...', 'Ich kann ...', 'Das ist ...', or 'X ist wichtig'. Varied realistic everyday situations with simple A1–A2 syntax),
  "exampleCloze": string (the exact exampleFull sentence with ONLY the target word/phrase replaced by "…". Exactly ONE cloze token per sentence. For separable verbs or idioms, treat the target unit as one cloze "…"),
  "exampleTranslation": string (REQUIRED: natural English translation strictly matching exampleFull),
  "transformedExample": string | null (REQUIRED for verbs, verbal expressions with grammar.kind="verb", and countable nouns: direct grammatical transformation of exampleFull into Perfekt for verbs, or Plural of the target noun for countable nouns, preserving the exact same people, objects, modal verbs, context, and meaning; null for adjectives, non-verbal idioms/phrases, adverbs, prepositions, or uncountable nouns with noPlural=true),
  "transformedExampleTranslation": string | null (REQUIRED whenever transformedExample is non-null: accurate English translation of transformedExample; null otherwise),
  "grammar": {
    "kind": "noun" | "verb" | "adjective" | "other" (CRITICAL: use "verb" for BOTH single-word verbs AND multiword verbal expressions; use "other" for non-verbal idioms/phrases, adverbs, prepositions, and particles),
    "article": "der" | "die" | "das" | null (REQUIRED for nouns),
    "plural": string | null (REQUIRED for countable nouns: plural form without article, e.g. "Tische", "Zuschläge"; null ONLY if noun has no ordinary plural / Singularetantum with noPlural=true),
    "pluralArticle": "die" | null (for nouns when plural exists),
    "pluralUsesUmlaut": boolean (true if noun plural adds umlaut),
    "noPlural": boolean | null (for nouns: true ONLY if the noun has no ordinary plural form in German / Singularetantum, otherwise false),
    "infinitive": string | null (REQUIRED for verbs & verbal expressions: the core verb infinitive),
    "auxiliary": "haben" | "sein" | null (REQUIRED for verbs & verbal expressions: "haben" or "sein" for the core verb),
    "participleII": string | null (REQUIRED for verbs & verbal expressions: exact canonical single-word German Partizip II of the core verb WITHOUT leading hat/ist/sich and NEVER multiword),
    "usesSeinInPerfect": boolean | null (REQUIRED for verbs & verbal expressions: true if the core verb uses sein in Perfekt, false if haben),
    "separable": boolean | null (for verbs & verbal expressions: true if the core verb has a separable prefix, false otherwise),
    "comparative": string | null (REQUIRED for gradable adjectives: e.g. "schneller", "besser"; null if non-gradable),
    "superlative": string | null (REQUIRED for gradable adjectives: e.g. "am schnellsten", "am besten"; null if non-gradable),
    "details": string | null (REQUIRED for grammar.kind="other" and for non-gradable adjectives: concise practical grammatical note in English)
  },
  "similarWords": [
    {
      "word": string (REQUIRED: first genuinely close German word, not identical to target),
      "difference": string (REQUIRED: short practical difference in English)
    },
    {
      "word": string (REQUIRED: second genuinely close German word, not identical to target),
      "difference": string (REQUIRED: short practical difference in English)
    }
  ],
  "explanation": string (REQUIRED: 1 to 3 short, concrete, information-rich sentences in English teaching real usage, relevant distinctions, useful collocations/prepositions, or common mistakes NOT already obvious from primaryMeaning, exampleFull, or grammar. Include a short German phrase when helpful. Do not repeat the translation, paraphrase the example, or write generic filler. Keep very short if little explanation is needed),
  "nuance": string | null (short note in English if formal, colloquial, or specific context, or null)
}
`;
}

export interface GenerationMetrics {
  totalLogicalGenerations: number;
  successFirstAttempt: number;
  successAfterTransientRetry: number;
  successAfterValidationRepair: number;
  finalFailures: number;
  failuresByCategory: {
    transient_api: number;
    timeout: number;
    invalid_json: number;
    schema_validation: number;
    semantic_validation: number;
    permanent_error: number;
  };
  recentOperations: Array<{
    opId: string;
    term: string;
    status: "success" | "failure";
    attempts: number;
    repaired: boolean;
    repairType?: "json" | "validation";
    category?: string;
    errors?: string[];
    durationMs: number;
    timestamp: string;
  }>;
}

export const generationMetrics: GenerationMetrics = {
  totalLogicalGenerations: 0,
  successFirstAttempt: 0,
  successAfterTransientRetry: 0,
  successAfterValidationRepair: 0,
  finalFailures: 0,
  failuresByCategory: {
    transient_api: 0,
    timeout: 0,
    invalid_json: 0,
    schema_validation: 0,
    semantic_validation: 0,
    permanent_error: 0,
  },
  recentOperations: [],
};

export type FailureCategory =
  | "TRANSIENT_API"
  | "TIMEOUT"
  | "INVALID_JSON"
  | "SCHEMA_VALIDATION"
  | "SEMANTIC_VALIDATION"
  | "PERMANENT_ERROR";

export interface ClassifiedError {
  category: FailureCategory;
  status: number;
  code: string;
  message: string;
  isRetryable: boolean;
  retryAfterMs?: number;
}

/**
 * Classifies an error into specific transient vs permanent buckets
 */
export function classifyError(error: any): ClassifiedError {
  let status = 500;
  let code = "INTERNAL_ERROR";
  let message = error?.message || "Unknown error";

  // Check for timeout
  if (
    error?.isTimeout ||
    error?.code === "TIMEOUT" ||
    error?.name === "AbortError" ||
    (typeof message === "string" && message.toLowerCase().includes("timed out"))
  ) {
    return {
      category: "TIMEOUT",
      status: 504,
      code: "TIMEOUT",
      message,
      isRetryable: true,
    };
  }

  if (typeof error?.status === "number") status = error.status;
  else if (typeof error?.code === "number") status = error.code;
  else if (typeof error?.statusCode === "number") status = error.statusCode;

  if (error?.code && typeof error.code === "string") code = error.code;

  const msgLower = `${message} ${code}`.toLowerCase();

  // Parse Retry-After if provided
  let retryAfterMs: number | undefined;
  const retryHeader =
    error?.response?.headers?.get?.("retry-after") ||
    error?.retryAfter ||
    error?.retryDelay;
  if (retryHeader) {
    const sec = parseFloat(retryHeader);
    if (!isNaN(sec)) {
      retryAfterMs = Math.min(Math.max(sec * 1000, 1000), 10000);
    }
  }

  // Permanent errors (400, 401, 403, bad API key)
  if (
    status === 400 ||
    status === 401 ||
    status === 403 ||
    msgLower.includes("api_key_invalid") ||
    msgLower.includes("invalid api key") ||
    msgLower.includes("api key not found")
  ) {
    return {
      category: "PERMANENT_ERROR",
      status: status >= 400 && status < 500 ? status : 400,
      code: code || "CONFIG_ERROR",
      message,
      isRetryable: false,
    };
  }

  // Transient errors (429, 500, 502, 503, 504, network drops)
  if (
    status === 429 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    msgLower.includes("resource_exhausted") ||
    msgLower.includes("quota") ||
    msgLower.includes("rate limit") ||
    msgLower.includes("unavailable") ||
    msgLower.includes("high demand") ||
    msgLower.includes("overloaded") ||
    msgLower.includes("spikes in demand") ||
    msgLower.includes("econnreset") ||
    msgLower.includes("etimedout") ||
    msgLower.includes("socket hang up") ||
    msgLower.includes("fetch failed") ||
    msgLower.includes("failed to fetch") ||
    msgLower.includes("networkerror")
  ) {
    return {
      category: "TRANSIENT_API",
      status: status === 429 ? 429 : 503,
      code: status === 429 ? "RESOURCE_EXHAUSTED" : "UNAVAILABLE",
      message,
      isRetryable: true,
      retryAfterMs,
    };
  }

  // Default server internal error is treated as transient to attempt recovery
  return {
    category: "TRANSIENT_API",
    status,
    code,
    message,
    isRetryable: true,
  };
}

/**
 * Normalizes a verb's grammar.infinitive field to its core infinitive while preserving
 * simple reflexive verbs ("sich entscheiden" -> "sich entscheiden",
 * "rational herangehen" -> "herangehen", "Bescheid geben" -> "geben", "in Frage stellen" -> "stellen").
 */
function normalizeVerbGrammarInfinitive(raw: string): string {
  const trimmed = (raw || "").trim().replace(/^zu\s+/i, "").trim();
  if (!trimmed) return "";
  const extracted = extractCoreVerbInfinitive(trimmed);
  if (!extracted) return trimmed;
  if (extracted.isReflexive && !extracted.hasModifiers) {
    return `sich ${extracted.coreInfinitive}`;
  }
  return extracted.coreInfinitive;
}

/**
 * Safely detects multiword German verbal expressions (e.g. "rational herangehen",
 * "Bescheid geben", "in Frage stellen") that Gemini may have misclassified as
 * kind="other" / Redewendung, while strictly preserving non-verbal idioms,
 * prepositional phrases, adverbs, adjectives, and full sentences.
 */
function detectMultiwordVerbalExpression(
  phrase: string,
  partOfSpeech: string
): { isVerbal: boolean; coreInfinitive: string | null; isReflexive: boolean } {
  const cleaned = (phrase || "").trim();
  if (!cleaned || !/\s/.test(cleaned)) {
    return { isVerbal: false, coreInfinitive: null, isReflexive: false };
  }
  // Full sentences ending with punctuation are not verb entries
  if (/[.?!]$/.test(cleaned)) {
    return { isVerbal: false, coreInfinitive: null, isReflexive: false };
  }
  // Reject superlative/prepositional nominalized adverbial idioms like "am liebsten", "im wesentlichen", "im allgemeinen"
  if (
    /^am\s+\S+sten$/i.test(cleaned) ||
    /^(im|zum|beim|vom)\s+\S+(sten|lichen|igen|eren)$/i.test(cleaned)
  ) {
    return { isVerbal: false, coreInfinitive: null, isReflexive: false };
  }

  const pos = (partOfSpeech || "").toLowerCase().trim();
  if (
    pos.includes("عبارت کاربردی") ||
    pos.includes("جمله کاربردی") ||
    pos.includes("nomen") ||
    pos.includes("substantiv") ||
    pos.includes("noun") ||
    pos === "اسم" ||
    pos.includes("adjektiv") ||
    pos.includes("adjective") ||
    pos === "صفت" ||
    pos.includes("adverb") ||
    pos === "قید" ||
    pos.includes("präposition") ||
    pos.includes("preposition") ||
    pos.includes("pronomen") ||
    pos.includes("pronoun") ||
    pos.includes("konjunktion") ||
    pos.includes("conjunction")
  ) {
    return { isVerbal: false, coreInfinitive: null, isReflexive: false };
  }

  const extracted = extractCoreVerbInfinitive(cleaned);
  if (!extracted || !extracted.hasModifiers) {
    return { isVerbal: false, coreInfinitive: null, isReflexive: false };
  }
  return {
    isVerbal: true,
    coreInfinitive: extracted.coreInfinitive,
    isReflexive: extracted.isReflexive,
  };
}

/**
 * Strips formatting and normalizes parsed candidate fields safely with comprehensive auto-repair
 */
export function sanitizeCandidate(
  candidate: any,
  targetTerm?: string,
  outputLang?: FlashcardOutputLanguage
): any {
  if (!candidate || typeof candidate !== "object") return candidate;

  const resolvedLang: FlashcardOutputLanguage =
    outputLang ??
    (candidate.outputLanguage
      ? normalizeOutputLanguage(candidate.outputLanguage)
      : "fa");
  candidate.outputLanguage = resolvedLang;

  // 1. Trim string fields
  const stringKeys = [
    "term",
    "canonicalForm",
    "partOfSpeech",
    "primaryMeaning",
    "secondaryMeaning",
    "synonym",
    "exampleFull",
    "exampleCloze",
    "exampleTranslation",
    "explanation",
    "etymology",
    "nuance",
  ];
  for (const k of stringKeys) {
    if (typeof candidate[k] === "string") {
      candidate[k] = candidate[k].trim();
    }
  }

  // 2. Ensure term & canonicalForm exist
  if ((!candidate.term || !candidate.term.trim()) && targetTerm) {
    candidate.term = targetTerm.trim();
  }
  if (!candidate.canonicalForm || !candidate.canonicalForm.trim()) {
    candidate.canonicalForm = candidate.term || targetTerm || "";
  }

  // 3. Fallback for primaryMeaning if missing
  if (!candidate.primaryMeaning || !candidate.primaryMeaning.trim()) {
    candidate.primaryMeaning =
      candidate.term ||
      targetTerm ||
      (resolvedLang === "en" ? "Word meaning" : "معنای واژه");
  }

  // 4. Ensure exampleFull and exampleTranslation exist
  if (!candidate.exampleFull || !candidate.exampleFull.trim()) {
    candidate.exampleFull = `Das ist ${candidate.canonicalForm || candidate.term}.`;
  }
  if (!candidate.exampleTranslation || !candidate.exampleTranslation.trim()) {
    candidate.exampleTranslation =
      resolvedLang === "en"
        ? `This is ${candidate.primaryMeaning}.`
        : `این ${candidate.primaryMeaning} است.`;
  }

  // 5. Intelligent Cloze Normalization & Auto-Repair
  if (candidate.exampleCloze) {
    candidate.exampleCloze = normalizeClozeString(candidate.exampleCloze);
  }

  const clozeCount = countClozeTokens(candidate.exampleCloze || "");
  const isExposed = isTargetExposedInCloze(
    candidate.exampleCloze || "",
    candidate.term || targetTerm || "",
    candidate.canonicalForm || ""
  );

  // If cloze token is missing, multiple, or target is still exposed, reconstruct cloze from exampleFull
  if (!candidate.exampleCloze || clozeCount !== 1 || isExposed || candidate.exampleCloze === candidate.exampleFull) {
    const generatedCloze = generateClozeFromFullSentence(
      candidate.exampleFull,
      candidate.term || targetTerm || "",
      candidate.canonicalForm
    );
    candidate.exampleCloze = normalizeClozeString(generatedCloze);
  }

  // Nullify empty string optionals & prevent duplicate English secondaryMeaning on English cards
  if (
    candidate.secondaryMeaning === "" ||
    resolvedLang === "en" ||
    areEquivalentMeanings(candidate.primaryMeaning, candidate.secondaryMeaning)
  ) {
    candidate.secondaryMeaning = null;
  }
  if (candidate.synonym === "") candidate.synonym = null;
  if (candidate.etymology === "") candidate.etymology = null;
  if (candidate.nuance === "") candidate.nuance = null;

  // 6. Comprehensive Grammar normalization
  const pos = (candidate.partOfSpeech || "").toLowerCase().trim();
  if (!candidate.grammar || typeof candidate.grammar !== "object") {
    candidate.grammar = { kind: "other", details: null };
  }

  const kind = (candidate.grammar.kind || "").toLowerCase().trim();
  const isPronoun = pos.includes("pronomen") || pos.includes("pronoun");
  const isAdverb = pos.includes("adverb");
  const hasLeadingArticle = /^(der|die|das)\s+\p{Lu}/u.test((candidate.canonicalForm || "").trim());
  const isPhraseOrIdiom =
    pos.includes("redewendung") ||
    pos.includes("phrase") ||
    pos.includes("idiom") ||
    pos.includes("ausdruck") ||
    pos.includes("عبارت") ||
    pos.includes("اصطلاح");

  const verbalExprCheck = detectMultiwordVerbalExpression(
    candidate.canonicalForm || candidate.term || targetTerm || "",
    candidate.partOfSpeech || ""
  );

  if (
    !isPronoun &&
    (pos.includes("nomen") ||
      pos.includes("substantiv") ||
      pos.includes("noun") ||
      pos === "اسم" ||
      kind === "noun" ||
      kind === "nomen" ||
      (hasLeadingArticle && !isPhraseOrIdiom && kind !== "verb" && kind !== "adjective"))
  ) {
    candidate.grammar.kind = "noun";
    candidate.partOfSpeech = candidate.partOfSpeech || "Nomen";

    // Extract article if missing
    let article =
      (typeof candidate.grammar.article === "string"
        ? candidate.grammar.article.toLowerCase().trim()
        : "") || "";
    if (!["der", "die", "das"].includes(article)) {
      const canonMatch = (candidate.canonicalForm || "").match(/^(der|die|das)\b/i);
      if (canonMatch) {
        article = canonMatch[1].toLowerCase();
      } else {
        // Fallback guess from common endings or default to "der"
        const canonLower = (candidate.canonicalForm || "").toLowerCase();
        if (
          canonLower.endsWith("ung") ||
          canonLower.endsWith("heit") ||
          canonLower.endsWith("keit") ||
          canonLower.endsWith("schaft") ||
          canonLower.endsWith("tion")
        ) {
          article = "die";
        } else if (
          canonLower.endsWith("chen") ||
          canonLower.endsWith("lein") ||
          canonLower.endsWith("ment") ||
          canonLower.endsWith("um")
        ) {
          article = "das";
        } else {
          article = "der";
        }
      }
    }
    candidate.grammar.article = article;
    candidate.grammar.gender = article === "der" ? "m" : article === "die" ? "f" : "n";

    const rawPluralInput =
      typeof candidate.grammar.plural === "string" ? candidate.grammar.plural.trim() : "";
    const isNoPluralToken =
      /^(none|null|n\/a|-|—|–|kein\s*plural|keine|singularetantum|uncountable)$/i.test(
        rawPluralInput
      );

    if (candidate.grammar.noPlural === true || isNoPluralToken) {
      candidate.grammar.noPlural = true;
      candidate.grammar.plural = null;
      candidate.grammar.pluralArticle = null;
      candidate.grammar.pluralUsesUmlaut = false;
    } else {
      const cleanedPlural = rawPluralInput.replace(/^(die|der|das)\s+/i, "").trim();
      if (cleanedPlural) {
        candidate.grammar.noPlural = false;
        candidate.grammar.plural = cleanedPlural;
        candidate.grammar.pluralArticle = "die";
        candidate.grammar.pluralUsesUmlaut = Boolean(candidate.grammar.pluralUsesUmlaut);
      } else {
        // Keep plural null (do NOT invent a fake plural from canonicalForm) so validation triggers repair
        candidate.grammar.noPlural = false;
        candidate.grammar.plural = null;
        candidate.grammar.pluralArticle = null;
        candidate.grammar.pluralUsesUmlaut = false;
      }
    }
  } else if (
    !isAdverb &&
    (pos === "verb" ||
      /\bverb/i.test(pos) ||
      pos.endsWith("verb") ||
      pos === "فعل" ||
      kind === "verb" ||
      (kind !== "adjective" && verbalExprCheck.isVerbal))
  ) {
    candidate.grammar.kind = "verb";
    candidate.partOfSpeech = candidate.partOfSpeech || (verbalExprCheck.isVerbal ? "Verbphrase" : "Verb");

    let rawP2 =
      typeof candidate.grammar.participleII === "string"
        ? candidate.grammar.participleII.trim()
        : "";
    const p2InferredSein = /^(ist|sein)\s+/i.test(rawP2);
    const p2InferredHaben = /^(hat|haben)\s+/i.test(rawP2);

    if (typeof candidate.grammar.auxiliary === "string" && candidate.grammar.auxiliary.trim()) {
      const aux = candidate.grammar.auxiliary.toLowerCase().trim();
      if (aux === "sein" || aux === "ist") {
        candidate.grammar.auxiliary = "sein";
      } else if (aux === "haben" || aux === "hat") {
        candidate.grammar.auxiliary = "haben";
      } else {
        candidate.grammar.auxiliary = null;
      }
    } else if (p2InferredSein || candidate.grammar.usesSeinInPerfect === true) {
      candidate.grammar.auxiliary = "sein";
    } else if (p2InferredHaben || candidate.grammar.usesSeinInPerfect === false) {
      candidate.grammar.auxiliary = "haben";
    } else {
      // Leave auxiliary null so validation triggers targeted repair instead of silently defaulting to "haben"
      candidate.grammar.auxiliary = null;
    }

    const rawInfinitive =
      typeof candidate.grammar.infinitive === "string" && candidate.grammar.infinitive.trim()
        ? candidate.grammar.infinitive.trim()
        : candidate.canonicalForm || candidate.term || targetTerm || "";
    candidate.grammar.infinitive = normalizeVerbGrammarInfinitive(rawInfinitive) || null;

    if (rawP2) {
      // Remove any leading auxiliary verb or reflexive pronoun prefix if Gemini included it
      rawP2 = rawP2
        .replace(/^(hat|ist|haben|sein)\s+/i, "")
        .replace(/^sich\s+/i, "")
        .trim();
      candidate.grammar.participleII = rawP2 || null;
    } else {
      // Do NOT guess Partizip II mechanically with "ge-".
      // Set to null so validation triggers the ONE targeted repair request where Gemini provides authentic German Partizip II.
      candidate.grammar.participleII = null;
    }

    candidate.grammar.usesSeinInPerfect = candidate.grammar.auxiliary === "sein";
    if (typeof candidate.grammar.separable === "boolean") {
      candidate.grammar.separable = candidate.grammar.separable;
    } else if (candidate.grammar.infinitive) {
      const morphHint = resolveVerbMorphology(candidate.grammar.infinitive);
      candidate.grammar.separable = morphHint.isSeparable;
    } else {
      candidate.grammar.separable = false;
    }
  } else if (
    pos.includes("adjektiv") ||
    pos.includes("adjective") ||
    pos === "صفت" ||
    kind === "adjective" ||
    kind === "adjektiv"
  ) {
    candidate.grammar.kind = "adjective";
    candidate.partOfSpeech = candidate.partOfSpeech || "Adjektiv";
    const rawComp =
      typeof candidate.grammar.comparative === "string"
        ? candidate.grammar.comparative.trim()
        : "";
    const rawSup =
      typeof candidate.grammar.superlative === "string"
        ? candidate.grammar.superlative.trim()
        : "";
    const isNonGradableToken = (val: string) =>
      /^(none|null|n\/a|-|—|–|keine|nicht\s*steigerbar)$/i.test(val);

    if (isNonGradableToken(rawComp) || isNonGradableToken(rawSup)) {
      candidate.grammar.comparative = null;
      candidate.grammar.superlative = null;
      candidate.grammar.details =
        (typeof candidate.grammar.details === "string" && candidate.grammar.details.trim()) ||
        (resolvedLang === "en"
          ? "Non-gradable adjective (no comparative/superlative)"
          : "صفت مطلق (بدون درجه تفضیلی)");
    } else {
      candidate.grammar.comparative = rawComp || null;
      candidate.grammar.superlative = rawSup || null;
    }
  } else {
    candidate.grammar.kind = "other";
    candidate.grammar.details =
      (typeof candidate.grammar.details === "string" && candidate.grammar.details.trim()) || null;
  }

  if (candidate.grammar.details === "") candidate.grammar.details = null;

  // 7. Clean, deduplicate and ensure differences for similarWords
  const termLower = (candidate.term || targetTerm || "").trim().toLowerCase();
  const canonLower = (candidate.canonicalForm || "").trim().toLowerCase();
  const stripArticleAndReflexive = (s: string) =>
    s
      .toLowerCase()
      .replace(/^(der|die|das|ein|eine)\s+/i, "")
      .replace(/^sich\s+/i, "")
      .trim();
  const bareTermLower = stripArticleAndReflexive(termLower);
  const bareCanonLower = stripArticleAndReflexive(canonLower);

  if (Array.isArray(candidate.similarWords)) {
    const seenWords = new Set<string>();
    candidate.similarWords = candidate.similarWords
      .map((sw: any) => {
        const word = typeof sw?.word === "string" ? sw.word.trim() : "";
        let difference = typeof sw?.difference === "string" ? sw.difference.trim() : "";
        if (!difference && word) {
          difference =
            resolvedLang === "en"
              ? "Used in a slightly different context or register."
              : "کاربرد یا بافت استفاده تا حدی متفاوت است.";
        }
        return { word, difference };
      })
      .filter((sw: any) => {
        if (!sw.word) return false;
        const wLower = sw.word.toLowerCase();
        const bareW = stripArticleAndReflexive(wLower);
        if (seenWords.has(wLower)) return false;
        if (
          wLower === termLower ||
          wLower === canonLower ||
          (bareW && (bareW === bareTermLower || bareW === bareCanonLower))
        ) {
          return false;
        }
        seenWords.add(wLower);
        return true;
      });
  } else {
    candidate.similarWords = [];
  }

  // 8. Normalize synonym and noSynonym
  if (typeof candidate.synonym === "string") {
    const rawSyn = candidate.synonym.trim();
    const isNoSynToken = /^(none|null|n\/a|-|—|–|kein\s*synonym|keine)$/i.test(rawSyn);
    if (isNoSynToken) {
      candidate.synonym = null;
      candidate.noSynonym = true;
    } else {
      const synLower = rawSyn.toLowerCase();
      const bareSyn = stripArticleAndReflexive(synLower);
      if (
        synLower === termLower ||
        synLower === canonLower ||
        (bareSyn && (bareSyn === bareTermLower || bareSyn === bareCanonLower))
      ) {
        candidate.synonym = null;
        candidate.noSynonym = false;
      } else {
        candidate.synonym = rawSyn;
        candidate.noSynonym = false;
      }
    }
  } else {
    candidate.synonym = null;
    candidate.noSynonym = candidate.noSynonym === true ? true : false;
  }

  // 9. Normalize transformedExample & transformedExampleTranslation (Perfekt for verbs, Plural for countable nouns)
  if (!isTransformedExampleApplicable(candidate)) {
    candidate.transformedExample = null;
    candidate.transformedExampleTranslation = null;
  } else {
    const rawTransformed =
      typeof candidate.transformedExample === "string"
        ? candidate.transformedExample
            .trim()
            .replace(/^["'«»„“]+|["'«»„“]+$/g, "")
            .trim()
        : "";
    const isNullToken = /^(none|null|n\/a|-|—|–|kein\s*plural)$/i.test(rawTransformed);
    if (!rawTransformed || isNullToken) {
      candidate.transformedExample = null;
      candidate.transformedExampleTranslation = null;
    } else {
      candidate.transformedExample = rawTransformed;
      const rawTransTranslation =
        typeof candidate.transformedExampleTranslation === "string"
          ? candidate.transformedExampleTranslation
              .trim()
              .replace(/^["'«»„“]+|["'«»„“]+$/g, "")
              .trim()
          : "";
      candidate.transformedExampleTranslation =
        rawTransTranslation && !/^(none|null|n\/a|-|—|–)$/i.test(rawTransTranslation)
          ? rawTransTranslation
          : null;
    }
  }

  return candidate;
}

/**
 * Post-repair safeguard ensuring all applicable fields are resolved before saving a newly generated flashcard.
 * Never invents invalid grammatical forms; uses deterministic verb morphology reference when available.
 */
export function finalizeCandidateAfterRepair(
  candidate: any,
  outputLang?: FlashcardOutputLanguage
): any {
  if (!candidate || typeof candidate !== "object") return candidate;

  const resolvedLang: FlashcardOutputLanguage =
    outputLang ??
    (candidate.outputLanguage
      ? normalizeOutputLanguage(candidate.outputLanguage)
      : "fa");
  candidate.outputLanguage = resolvedLang;
  if (resolvedLang === "en") {
    candidate.secondaryMeaning = null;
  }

  // 1. Verb Perfekt post-repair safeguard:
  // Normalize infinitive, strip fabricated multiword participles, and ONLY apply deterministic
  // fallback from authoritative strong/mixed verb references (never mechanical regular guesses).
  if (candidate.grammar?.kind === "verb" || isVerbCard(candidate)) {
    candidate.grammar = candidate.grammar || { kind: "verb" };
    candidate.grammar.kind = "verb";
    const rawInf =
      (typeof candidate.grammar.infinitive === "string" && candidate.grammar.infinitive.trim()) ||
      candidate.canonicalForm ||
      candidate.term ||
      "";
    const normalizedInf = normalizeVerbGrammarInfinitive(rawInf);
    if (normalizedInf) {
      candidate.grammar.infinitive = normalizedInf;
    }

    // Never persist space-containing / fabricated multiword Partizip II forms (e.g. "gerational herangeht")
    if (
      typeof candidate.grammar.participleII === "string" &&
      /\s/.test(candidate.grammar.participleII.trim())
    ) {
      candidate.grammar.participleII = null;
    }

    const morph = resolveVerbMorphology(normalizedInf || rawInf);
    if (!candidate.grammar.participleII || !candidate.grammar.participleII.trim()) {
      if (
        morph.isStrongOrMixed &&
        !morph.isUncertain &&
        morph.expectedParticiples &&
        morph.expectedParticiples.length > 0
      ) {
        candidate.grammar.participleII = morph.expectedParticiples[0];
      } else {
        candidate.grammar.participleII = null;
      }
    }

    if (!candidate.grammar.auxiliary || !["haben", "sein"].includes(candidate.grammar.auxiliary)) {
      if (morph.isStrongOrMixed && morph.expectedAuxiliary === "sein") {
        candidate.grammar.auxiliary = "sein";
      } else if (morph.isStrongOrMixed && morph.expectedAuxiliary === "haben") {
        candidate.grammar.auxiliary = "haben";
      } else if (candidate.grammar.usesSeinInPerfect === true) {
        candidate.grammar.auxiliary = "sein";
      } else {
        candidate.grammar.auxiliary = "haben";
      }
    }
    candidate.grammar.usesSeinInPerfect = candidate.grammar.auxiliary === "sein";
    if (typeof candidate.grammar.separable !== "boolean") {
      candidate.grammar.separable = morph.isSeparable;
    }
  }

  // 2. Noun plural resolution if still missing after repair
  if (candidate.grammar?.kind === "noun" || isNounCard(candidate)) {
    if (!candidate.grammar.plural && candidate.grammar.noPlural !== true) {
      candidate.grammar.noPlural = true;
      candidate.grammar.plural = null;
      candidate.grammar.pluralArticle = null;
      candidate.grammar.pluralUsesUmlaut = false;
    }
  }

  // 3. Adjective grammar resolution if non-gradable and details still empty after repair
  if (candidate.grammar?.kind === "adjective" || isAdjectiveCard(candidate)) {
    if (
      !candidate.grammar.comparative &&
      !candidate.grammar.superlative &&
      !candidate.grammar.details
    ) {
      candidate.grammar.details =
        resolvedLang === "en"
          ? "Non-gradable adjective (no comparative/superlative)"
          : "صفت مطلق (بدون درجه تفضیلی)";
    }
  }

  // 4. Synonym resolution: if synonym is still null after repair, mark noSynonym=true so UI shows "No direct synonym" instead of "Generate"
  if (!candidate.synonym || !candidate.synonym.trim()) {
    candidate.synonym = null;
    candidate.noSynonym = true;
  } else {
    candidate.noSynonym = false;
  }

  // 5. Explanation minimal fallback if still empty after repair
  if (!candidate.explanation || !candidate.explanation.trim()) {
    const nuanceFallback =
      typeof candidate.nuance === "string" && candidate.nuance.trim()
        ? candidate.nuance.trim()
        : "";
    candidate.explanation =
      nuanceFallback ||
      `${candidate.canonicalForm || candidate.term} — ${candidate.primaryMeaning || ""}`.trim();
  }

  // 6. Wortherkunft MUST remain null during initial generation (on-demand only)
  candidate.etymology = null;

  return candidate;
}

/**
 * Validates a candidate with Zod schema, Semantic validation rules, and Applicable-Field Completeness rules
 * for the detected word type (excluding Wortherkunft, which is strictly on-demand).
 */
export function validateCandidate(
  candidate: any,
  outputLang?: FlashcardOutputLanguage
): {
  isValid: boolean;
  errors: string[];
  zodErrors: string[];
  semanticErrors: string[];
} {
  const zodErrors: string[] = [];
  const semanticErrors: string[] = [];
  const resolvedLang: FlashcardOutputLanguage =
    outputLang ??
    (candidate?.outputLanguage
      ? normalizeOutputLanguage(candidate.outputLanguage)
      : "fa");
  const targetLangName = getOutputLanguagePromptName(resolvedLang);

  // 1. Zod Schema Check
  const zodResult = FlashcardOutputSchema.safeParse(candidate);
  if (!zodResult.success) {
    for (const issue of zodResult.error.issues) {
      const fieldPath = issue.path.join(".");
      zodErrors.push(`[Schema: ${fieldPath}]: ${issue.message}`);
    }
  }

  // 2. Semantic Validation Check
  const semanticResult = validateFlashcardSemantics(candidate);
  if (!semanticResult.isValid) {
    for (const err of semanticResult.errors) {
      semanticErrors.push(`[Semantic: ${err.field}]: ${err.message}`);
    }
  }

  // 3. Applicable-Field Completeness Check for Detected Word Type (all fields except Wortherkunft)
  if (candidate && typeof candidate === "object") {
    // 3a. English Translation (secondaryMeaning) is required ONLY for Persian cards (not duplicated on English cards)
    if (
      resolvedLang !== "en" &&
      (!candidate.secondaryMeaning || !candidate.secondaryMeaning.trim())
    ) {
      semanticErrors.push(
        `[Completeness: secondaryMeaning]: English translation ("secondaryMeaning") is missing or empty. Provide a short, natural English meaning.`
      );
    }

    // 3b. German Synonym (synonym) is required unless noSynonym is explicitly true
    if (
      (!candidate.synonym || !candidate.synonym.trim()) &&
      candidate.noSynonym !== true
    ) {
      semanticErrors.push(
        `[Completeness: synonym]: German synonym ("synonym") is missing. Provide a natural German synonym or short synonymous expression (not identical to "${candidate.term}"), or set "noSynonym": true ONLY if the word genuinely has no natural German synonym.`
      );
    }

    // 3c. Similar Words (similarWords) must have at least 1 valid entry
    if (!Array.isArray(candidate.similarWords) || candidate.similarWords.length === 0) {
      semanticErrors.push(
        `[Completeness: similarWords]: Similar words ("similarWords") are missing. Provide two genuinely close German words with short ${targetLangName} distinctions.`
      );
    }

    // 3d. Noun plural completeness
    if (candidate.grammar?.kind === "noun" || isNounCard(candidate)) {
      const hasPlural =
        typeof candidate.grammar?.plural === "string" &&
        candidate.grammar.plural.trim().length > 0;
      const markedNoPlural = candidate.grammar?.noPlural === true;
      if (!hasPlural && !markedNoPlural) {
        semanticErrors.push(
          `[Completeness: grammar.plural]: Noun plural form ("grammar.plural") is missing. Provide the plural form without article, or set "grammar.noPlural": true ONLY if the noun has no plural form (Singularetantum).`
        );
      }
    }

    // 3e. Adjective comparative/superlative completeness
    if (candidate.grammar?.kind === "adjective" || isAdjectiveCard(candidate)) {
      const hasComp =
        typeof candidate.grammar?.comparative === "string" &&
        candidate.grammar.comparative.trim().length > 0;
      const hasSup =
        typeof candidate.grammar?.superlative === "string" &&
        candidate.grammar.superlative.trim().length > 0;
      const hasDetails =
        typeof candidate.grammar?.details === "string" &&
        candidate.grammar.details.trim().length > 0;
      if (!hasComp && !hasSup && !hasDetails) {
        semanticErrors.push(
          `[Completeness: grammar]: Adjective grammar must specify "comparative" and "superlative" forms (or a brief note in "details" if the adjective is non-gradable).`
        );
      }
    }

    // 3f. Transformed Example (Perfekt for verbs/verbal expressions, Plural for countable nouns)
    if (isTransformedExampleApplicable(candidate)) {
      const transformed =
        typeof candidate.transformedExample === "string"
          ? candidate.transformedExample.trim()
          : "";
      const transformedTrans =
        typeof candidate.transformedExampleTranslation === "string"
          ? candidate.transformedExampleTranslation.trim()
          : "";
      const exampleFullTrimmed =
        typeof candidate.exampleFull === "string" ? candidate.exampleFull.trim() : "";

      if (!transformed) {
        semanticErrors.push(
          candidate.grammar?.kind === "verb"
            ? `[Completeness: transformedExample]: Perfekt version of "exampleFull" is missing. Transform the EXACT sentence "${exampleFullTrimmed}" into Perfekt (preserving participants, objects, modal verbs via double infinitive, and meaning).`
            : `[Completeness: transformedExample]: Plural version of "exampleFull" is missing. Transform the EXACT sentence "${exampleFullTrimmed}" so the target noun appears in its plural form with proper agreement.`
        );
      } else if (
        exampleFullTrimmed &&
        transformed.toLowerCase() === exampleFullTrimmed.toLowerCase()
      ) {
        semanticErrors.push(
          `[Completeness: transformedExample]: "transformedExample" must be a real grammatical transformation (Perfekt for verbs or Plural for countable nouns), not an unchanged copy of "exampleFull".`
        );
      }

      if (!transformedTrans) {
        semanticErrors.push(
          `[Completeness: transformedExampleTranslation]: Natural ${targetLangName} translation of "transformedExample" is missing.`
        );
      }
    }

    // 3g. Non-verbal expressions / idioms / adverbs / prepositions grammar details completeness
    if (candidate.grammar?.kind === "other") {
      const hasDetails =
        typeof candidate.grammar?.details === "string" &&
        candidate.grammar.details.trim().length > 0;
      if (!hasDetails) {
        semanticErrors.push(
          `[Completeness: grammar.details]: Provide a concise, practical ${targetLangName} grammatical note in "grammar.details" for this non-verbal expression/word.`
        );
      }
    }
  }

  const allErrors = [...zodErrors, ...semanticErrors];
  return {
    isValid: allErrors.length === 0,
    errors: allErrors,
    zodErrors,
    semanticErrors,
  };
}

/**
 * Attempts to parse JSON and handles markdown code blocks or outermost braces
 */
export function parseAndRepairJson(rawText: string): {
  success: boolean;
  data?: any;
  error?: string;
} {
  if (!rawText || typeof rawText !== "string") {
    return { success: false, error: "Empty or non-string response text" };
  }

  try {
    return { success: true, data: JSON.parse(rawText) };
  } catch {
    // Strip markdown code fences
    const cleaned = rawText
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/```$/i, "")
      .trim();

    try {
      return { success: true, data: JSON.parse(cleaned) };
    } catch {
      // Find outermost braces { ... }
      const firstBrace = cleaned.indexOf("{");
      const lastBrace = cleaned.lastIndexOf("}");
      if (firstBrace !== -1 && lastBrace > firstBrace) {
        const sliced = cleaned.slice(firstBrace, lastBrace + 1);
        try {
          return { success: true, data: JSON.parse(sliced) };
        } catch {
          // fall through
        }
      }
      return { success: false, error: "Malformed JSON syntax" };
    }
  }
}

/**
 * Calls Gemini with gemini-3.5-flash-lite, minimal thinking, and a strict timeout
 */
export async function callGeminiWithTimeout(
  ai: GoogleGenAI,
  promptOrModel: string,
  maybePromptOrTimeout?: string | number,
  maybeTimeoutOrTemp?: number,
  maybeTemp?: number
): Promise<string> {
  // Support both (ai, prompt, timeoutMs?, temp?) and (ai, model, prompt, timeoutMs?, temp?)
  let prompt: string;
  let timeoutMs = PER_ATTEMPT_TIMEOUT_MS;
  let temperature = 0.2;

  if (typeof maybePromptOrTimeout === "string") {
    prompt = maybePromptOrTimeout;
    if (typeof maybeTimeoutOrTemp === "number") timeoutMs = maybeTimeoutOrTemp;
    if (typeof maybeTemp === "number") temperature = maybeTemp;
  } else {
    prompt = promptOrModel;
    if (typeof maybePromptOrTimeout === "number") timeoutMs = maybePromptOrTimeout;
    if (typeof maybeTimeoutOrTemp === "number") temperature = maybeTimeoutOrTemp;
  }

  let timer: any;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const err: any = new Error(`Gemini request timed out after ${timeoutMs}ms`);
      err.code = "TIMEOUT";
      err.status = 504;
      err.isTimeout = true;
      reject(err);
    }, timeoutMs);
  });

  try {
    const responsePromise = ai.models.generateContent({
      model: FLASHCARD_MODEL,
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: FLASHCARD_RESPONSE_SCHEMA,
        temperature,
        thinkingConfig: {
          thinkingLevel: ThinkingLevel.MINIMAL,
        },
      },
    });

    const response = await Promise.race([responsePromise, timeoutPromise]);
    clearTimeout(timer);
    return response.text?.trim() || "";
  } catch (err: any) {
    clearTimeout(timer);
    throw err;
  }
}

export interface GenerationParams {
  term: string;
  learningLanguage?: string;
  outputLanguage?: FlashcardOutputLanguage;
  explanationLanguage?: string;
  secondaryTranslationLanguage?: string | null;
  customInstructions?: string;
  model?: GeminiModelId;
}

export interface GenerationResult {
  success: boolean;
  data: FlashcardOutput;
  operationId: string;
  attempts: number;
  repaired: boolean;
  repairType?: "json" | "validation";
  durationMs: number;
}

/**
 * Simplified, cost-effective flashcard generation orchestrator:
 * - Single model: gemini-3.5-flash-lite (no fallback chain)
 * - Thinking reduced/disabled via thinkingLevel: ThinkingLevel.MINIMAL
 * - Transient error retries: maximum 2 retries (429, 5xx, network, timeout)
 * - Validation: Zod schema + semantic rules
 * - Repair: allows ONE targeted repair request if validation or parsing fails
 * - No other automatic Gemini calls
 */
export async function executeResilientGeneration(
  ai: GoogleGenAI,
  params: GenerationParams
): Promise<GenerationResult> {
  const startTime = Date.now();
  const opId = `gen_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const {
    term,
    learningLanguage = "German",
    explanationLanguage,
    secondaryTranslationLanguage,
    customInstructions,
  } = params;

  const resolvedOutputLang: FlashcardOutputLanguage = params.outputLanguage
    ? normalizeOutputLanguage(params.outputLanguage)
    : normalizeOutputLanguage(explanationLanguage);
  const targetLangName = getOutputLanguagePromptName(resolvedOutputLang);
  const effectiveSecondaryLang =
    resolvedOutputLang === "en"
      ? null
      : secondaryTranslationLanguage || "English";

  const cleanTerm = term.trim();
  generationMetrics.totalLogicalGenerations += 1;

  console.log(
    `[GenOp:${opId}] Starting generation for term: "${cleanTerm}" (Model: ${FLASHCARD_MODEL}, OutputLang: ${resolvedOutputLang})`
  );

  const exampleRules = buildGermanExampleRules(resolvedOutputLang);
  const explanationRules = buildExplanationRules(resolvedOutputLang);
  const transformedRules = buildTransformedExampleRules(resolvedOutputLang);
  const jsonInstructions = buildFlashcardJsonInstructions(resolvedOutputLang);

  const prompt = `
You are a language education expert specializing in creating vocabulary flashcards for students learning ${learningLanguage}.
Target Term: "${cleanTerm}"
Learning Language: ${learningLanguage}
Flashcard Output Language: ${targetLangName} (${resolvedOutputLang})${
    effectiveSecondaryLang
      ? `\nSecondary Translation Language: ${effectiveSecondaryLang}`
      : `\nSecondary Translation: None (set "secondaryMeaning": null to avoid duplicating English "primaryMeaning")`
  }

IMPORTANT LANGUAGE SEPARATION RULE:
- Keep all German vocabulary, headwords, articles, plurals, Partizip II, examples, cloze sentences, transformed examples, German synonyms, and similar German words strictly in ${learningLanguage}.
- Write ALL learner-facing meanings, translations, explanations, grammar notes ("grammar.details"), similar-word distinctions ("similarWords[].difference"), and nuance notes strictly in natural ${targetLangName}.

CORE RULES (GENERATE ALL APPLICABLE FIELDS IN THIS SINGLE REQUEST):
1. Canonical Form: If input is conjugated or inflected, determine the canonical form (e.g., "ging" -> "gehen", "Engpass" -> "der Engpass").
2. Example Sentence (CRITICAL - DEFAULT EXAMPLE RULES):
${exampleRules}
3. Cloze Sentence (CRITICAL): Generate "exampleCloze" from "exampleFull".
   - Replace ONLY the target word or phrase with exactly ONE cloze token: "…".
   - There must be EXACTLY ONE "…" in the entire cloze sentence.
   - For separable verbs (e.g. "entgegenkommen", "ausfallen"): prefer a natural direct conjugated verb in Präsens (e.g. "Wegen des Sturms fällt unser Flug aus.") rather than adding an unnecessary modal verb. Replace the conjugated verb so there is still EXACTLY ONE "…" in exampleCloze (e.g. "Wegen des Sturms … unser Flug aus.")—do NOT create multiple holes.
   - For multi-word expressions: hide the whole expression as one single unit "…".
   - The target word must NOT remain visible elsewhere in exampleCloze.
4. Meanings ("primaryMeaning" & "secondaryMeaning"):
   - "primaryMeaning": Short, natural meaning in ${targetLangName}, focusing on the primary everyday meaning. Position #1 (the very beginning) MUST reflect the specific meaning and sense used in the example sentence.${
     resolvedOutputLang === "en"
       ? `\n   - "secondaryMeaning": MUST be null (do NOT duplicate the English meaning).`
       : `\n   - "secondaryMeaning": Short, accurate, natural translation/meaning in ${effectiveSecondaryLang} (English). REQUIRED for every word and phrase—NEVER leave "secondaryMeaning" null or empty!`
   }
5. German Synonym ("synonym" & "noSynonym" — REQUIRED):
   - Provide one natural direct German synonym or short synonymous German expression in ${learningLanguage} that is semantically close in everyday contexts (must NOT be identical to the target term or canonicalForm).
   - Almost all verbs, nouns, adjectives, adverbs, and phrases have a natural German synonym or equivalent expression—you MUST populate "synonym" with a valid German synonym whenever one exists!
   - Set "synonym": null and "noSynonym": true ONLY in the rare case where a concrete object noun or grammatical particle genuinely has no natural German synonym.
6. Grammar (REQUIRED FOR ALL WORD TYPES):
   - For Nouns: kind="noun", specify article ("der", "die", "das"), plural form (without repeating "die") with pluralArticle ("die"), pluralUsesUmlaut (true/false), and noPlural (false). If the noun has NO ordinary plural form in German (Singularetantum, e.g. das Obst, die Milch, die Geduld), set plural=null, pluralArticle=null, and noPlural=true instead of inventing a plural. Never leave both plural and noPlural empty!
   - For Verbs AND Multiword Verbal Expressions (e.g. "gehen", "herangehen", "rational herangehen", "Bescheid geben", "in Frage stellen", "aufräumen", "sich entscheiden"):
     * Set kind="verb" even when the expression contains multiple words!
     * Set "infinitive" to the core verb infinitive (e.g. "rational herangehen" -> "herangehen"; "Bescheid geben" -> "geben"; "in Frage stellen" -> "stellen"; "sich entscheiden" -> "sich entscheiden").
     * Specify exact "auxiliary" ("haben" or "sein"), single-word canonical "participleII" WITHOUT leading hat/ist/sich and NEVER multiword (e.g. "herangehen" -> sein + "herangegangen"; "geben" -> haben + "gegeben"; "stellen" -> haben + "gestellt"; "gehen" -> sein + "gegangen"; "arbeiten" -> haben + "gearbeitet"; "aufräumen" -> haben + "aufgeräumt"; "sich entscheiden" -> haben + "entschieden"), "usesSeinInPerfect" (true/false), and "separable" (true/false).
     * Handle compound separable prefixes (heran-, heraus-, zurück-, zusammen-, etc.), irregular/strong verbs, inseparable prefixes, reflexive verbs, and -ieren verbs accurately. Never omit participleII or auxiliary!
   - For Adjectives: kind="adjective", specify comparative (e.g. "schneller") and superlative (e.g. "am schnellsten"). If non-gradable (e.g. "täglich"), set comparative=null, superlative=null, and explain briefly in ${targetLangName} in details.
   - For Non-Verbal Phrases, Idioms, Adverbs, Prepositions, or others (e.g. "auf jeden Fall", "unter anderem", "im Grunde genommen", "zum Beispiel"): keep kind="other", provide a concise practical ${targetLangName} grammatical note in "details", and set transformedExample=null and transformedExampleTranslation=null.
7. Similar Words ("similarWords" — REQUIRED): Exactly two genuinely close words in ${learningLanguage}, each with a short practical distinction in ${targetLangName}.
8. Explanation ("explanation" — CRITICAL, WRITE IN ${targetLangName}):
${explanationRules}
9. Grammatical Variation Example ("transformedExample" & "transformedExampleTranslation" — REQUIRED FOR VERBS, VERBAL EXPRESSIONS & COUNTABLE NOUNS):
${transformedRules}
${customInstructions ? `Custom template instructions: ${customInstructions}` : ""}

${jsonInstructions}
`;

  let lastError: ClassifiedError | null = null;
  let rawText = "";
  let totalApiAttempts = 0;
  let wasRepaired = false;
  let repairType: "json" | "validation" | undefined;

  // 1. Transient API retry loop: initial attempt + maximum 2 retries (total 3 attempts max)
  const maxAttempts = MAX_TRANSIENT_RETRIES + 1;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    totalApiAttempts = attempt + 1;
    const attemptStart = Date.now();

    try {
      console.log(
        `[GenOp:${opId}] API Attempt ${totalApiAttempts}/${maxAttempts} requesting Gemini (${FLASHCARD_MODEL})...`
      );
      rawText = await callGeminiWithTimeout(ai, prompt, PER_ATTEMPT_TIMEOUT_MS);
      const attemptDuration = Date.now() - attemptStart;
      console.log(
        `[GenOp:${opId}] API Attempt ${totalApiAttempts} succeeded with ${FLASHCARD_MODEL} in ${attemptDuration}ms`
      );
      break;
    } catch (err: any) {
      const attemptDuration = Date.now() - attemptStart;
      const classified = classifyError(err);
      lastError = classified;

      console.warn(
        `[GenOp:${opId}] API Attempt ${totalApiAttempts} (${FLASHCARD_MODEL}) failed after ${attemptDuration}ms: [${classified.category}] ${classified.code}: ${classified.message}`
      );

      // Permanent error (400, 401, 403, bad API key) -> do not retry
      if (!classified.isRetryable) {
        console.error(
          `[GenOp:${opId}] Non-retryable permanent error encountered (${classified.code}). Aborting.`
        );
        break;
      }

      // Retry transient 429/5xx/network failures maximum 2 times with backoff + jitter
      if (attempt < maxAttempts - 1) {
        const baseDelay = TRANSIENT_RETRY_DELAYS_MS[attempt] || 2000;
        const jitter = Math.floor(Math.random() * 350) + 100;
        const delay = Math.max(baseDelay + jitter, classified.retryAfterMs || 0);

        console.log(
          `[GenOp:${opId}] Scheduling transient retry ${attempt + 1}/${MAX_TRANSIENT_RETRIES} in ${delay}ms...`
        );
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }

  // If no raw text was retrieved after retries:
  if (!rawText) {
    const totalDuration = Date.now() - startTime;
    generationMetrics.finalFailures += 1;
    if (lastError?.category === "TIMEOUT") {
      generationMetrics.failuresByCategory.timeout += 1;
    } else if (lastError?.category === "PERMANENT_ERROR") {
      generationMetrics.failuresByCategory.permanent_error += 1;
    } else {
      generationMetrics.failuresByCategory.transient_api += 1;
    }

    generationMetrics.recentOperations.unshift({
      opId,
      term: cleanTerm,
      status: "failure",
      attempts: totalApiAttempts,
      repaired: false,
      category: lastError?.category || "TRANSIENT_API",
      errors: [lastError?.message || "All generation attempts failed"],
      durationMs: totalDuration,
      timestamp: new Date().toISOString(),
    });

    throw lastError || {
      category: "TRANSIENT_API",
      status: 503,
      code: "UNAVAILABLE",
      message: "Generation attempts failed",
    };
  }

  // 2. Local JSON parsing and validation check
  let parseResult = parseAndRepairJson(rawText);
  let candidate: any = null;
  let validation: { isValid: boolean; errors: string[]; zodErrors: string[]; semanticErrors: string[] };

  if (parseResult.success && parseResult.data) {
    candidate = sanitizeCandidate(parseResult.data, cleanTerm, resolvedOutputLang);
    validation = validateCandidate(candidate, resolvedOutputLang);
  } else {
    validation = {
      isValid: false,
      errors: ["Response contained malformed JSON syntax"],
      zodErrors: [],
      semanticErrors: [],
    };
  }

  // 3. If output fails validation (or JSON parsing), allow ONE targeted repair request
  if (!validation.isValid) {
    console.warn(
      `[GenOp:${opId}] Candidate failed validation with ${validation.errors.length} error(s). Initiating ONE targeted repair request...`,
      validation.errors
    );

    const validationRepairPrompt = `
You are a language education expert creating vocabulary flashcards for students learning ${learningLanguage}.
Target Term: "${cleanTerm}"
Flashcard Output Language: ${targetLangName} (${resolvedOutputLang})

The generated flashcard candidate failed validation:
${validation.errors.map((e) => `- ${e}`).join("\n")}

Current candidate content:
${candidate ? JSON.stringify(candidate, null, 2) : rawText.slice(0, 1500)}

STRICT REPAIR INSTRUCTIONS:
1. Fix the invalid field(s) listed above to satisfy all schema and educational rules.
2. PRESERVE all already valid fields verbatim.
3. If exampleFull or exampleCloze was invalid:
   - "exampleFull" MUST contain strictly 5–8 words (preferably 6–7 words). NEVER fewer than 5; NEVER more than 8 words.
   - MUST naturally include the target word "${cleanTerm}" (or its correctly conjugated/inflected form in Präsens).
   - MUST strictly be in Präsens (present tense) and describe a concrete, easy-to-visualize everyday situation (home, work, transport, shopping, appointments, friends) with simple A1–A2 grammar.
   - Prefer concrete nouns and simple direct verbs over vague pronouns ("das", "es", "ihn", "sie") and unnecessary modal verbs ("müssen", "können", "sollen"). Use pronouns or modal verbs only when genuinely more natural.
   - Avoid generic templates like "Wir müssen ...", "Ich kann ...", "Das ist ...", "X ist wichtig", or "Ich habe X". Demonstrate clear, recognizable usage.
   - "exampleCloze" MUST have EXACTLY ONE cloze token ("…") replacing ONLY the target expression as a single learning unit.
   - The target word must NOT remain exposed elsewhere in exampleCloze.
   - "exampleTranslation" MUST accurately translate this sentence in natural ${targetLangName}.
   - Keep "exampleFull", "exampleCloze", and "exampleTranslation" consistent, and place the meaning used in this example at position #1 of "primaryMeaning".
4. ${
      resolvedOutputLang === "en"
        ? `Keep "secondaryMeaning": null so the English "primaryMeaning" is not duplicated.`
        : `If secondaryMeaning (English translation) was missing or empty: Provide a concise, accurate, natural English translation/meaning in "secondaryMeaning". Never leave it null or empty.`
    }
5. If synonym was missing or invalid:
   - Provide a natural German synonym or short synonymous German expression in "synonym" (must NOT be identical to "${cleanTerm}"). Set "synonym": null and "noSynonym": true ONLY if the word genuinely has no natural German synonym.
6. If grammar was invalid or incomplete:
   - "kind" must be one of: "noun", "verb", "adjective", "other".
   - For nouns: kind="noun", article ("der", "die", "das") is REQUIRED, and either plural (without article, with pluralArticle="die") OR noPlural=true (only for Singularetantum / uncountable nouns) is REQUIRED.
   - For verbs AND multiword verbal expressions (e.g. "rational herangehen" -> core verb "herangehen", "Bescheid geben" -> "geben", "in Frage stellen" -> "stellen"): kind="verb", "infinitive" (core verb infinitive), "auxiliary" ("haben" or "sein"), and single-word canonical "participleII" WITHOUT leading hat/ist/sich or modifiers (e.g. "herangegangen", "gegeben", "gestellt", "gegangen", "aufgeräumt", "entschieden", "gebracht", "studiert") are REQUIRED. Do NOT use Präteritum or multiword fabricated participles.
   - For adjectives: kind="adjective", comparative and superlative forms are REQUIRED (or a brief note in ${targetLangName} in "details" if non-gradable).
   - For non-verbal expressions/idioms/adverbs/prepositions (kind="other"): provide a concise, practical ${targetLangName} grammatical note in "details".
7. If similarWords was invalid or empty:
   - Exactly TWO genuinely close German words, distinct from each other, neither identical to "${cleanTerm}".
   - Each must have a short ${targetLangName} distinction in 'difference'.
8. If explanation was invalid or missing:
   - Write 1–3 concise, information-rich sentences in ${targetLangName} teaching real usage, a relevant distinction, useful collocations/prepositions, or a common mistake — without repeating the translation or adding generic filler.
9. If transformedExample or transformedExampleTranslation was missing or invalid:
   - For verbs/verbal expressions (kind="verb"): convert the EXACT "exampleFull" sentence into Perfekt while preserving original people, objects, modal verbs, context, and meaning. CRITICAL: if "exampleFull" contains a modal verb ("müssen", "können", "sollen", "wollen", "dürfen", "mögen"), preserve it using German double-infinitive Perfekt (e.g., "Wir müssen jetzt rational herangehen." -> "Wir haben jetzt rational herangehen müssen.") — NEVER rewrite the sentence to drop the modal verb.
   - For countable nouns (kind="noun" and noPlural!==true): convert the EXACT "exampleFull" so the target noun appears in its plural form with proper article/verb/case agreement.
   - Provide an accurate, natural ${targetLangName} translation in "transformedExampleTranslation".
10. Return ONLY the complete, strictly valid JSON flashcard conforming to the schema.
`;

    try {
      console.log(`[GenOp:${opId}] Executing ONE targeted validation repair request with ${FLASHCARD_MODEL}...`);
      const repairRaw = await callGeminiWithTimeout(
        ai,
        validationRepairPrompt,
        PER_ATTEMPT_TIMEOUT_MS,
        0.1
      );

      const repairedParse = parseAndRepairJson(repairRaw);
      if (repairedParse.success && repairedParse.data) {
        const repairedCandidate = sanitizeCandidate(
          repairedParse.data,
          cleanTerm,
          resolvedOutputLang
        );
        const reValidation = validateCandidate(repairedCandidate, resolvedOutputLang);

        if (reValidation.isValid || (reValidation.zodErrors.length === 0 && reValidation.semanticErrors.length === 0)) {
          console.log(`[GenOp:${opId}] Targeted validation repair succeeded!`);
          candidate = repairedCandidate;
          validation = reValidation;
          wasRepaired = true;
          repairType = "validation";
        } else {
          console.warn(
            `[GenOp:${opId}] Candidate after repair still has warnings:`,
            reValidation.errors
          );
          candidate = repairedCandidate;
          validation = reValidation;
          wasRepaired = true;
          repairType = "validation";
        }
      }
    } catch (repairErr) {
      console.error(`[GenOp:${opId}] Validation repair attempt encountered error:`, repairErr);
    }
  }

  candidate = finalizeCandidateAfterRepair(candidate, resolvedOutputLang);

  const totalDuration = Date.now() - startTime;

  // Final check: Candidate must satisfy FlashcardOutputSchema
  const finalZodCheck = FlashcardOutputSchema.safeParse(candidate);
  if (!finalZodCheck.success) {
    console.error(`[GenOp:${opId}] Final schema verification failed:`, finalZodCheck.error);
    generationMetrics.finalFailures += 1;
    generationMetrics.failuresByCategory.schema_validation += 1;

    generationMetrics.recentOperations.unshift({
      opId,
      term: cleanTerm,
      status: "failure",
      attempts: totalApiAttempts,
      repaired: wasRepaired,
      category: "SCHEMA_VALIDATION",
      errors: finalZodCheck.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`),
      durationMs: totalDuration,
      timestamp: new Date().toISOString(),
    });

    const err: any = new Error("Flashcard schema verification failed");
    err.status = 500;
    err.code = "SCHEMA_VALIDATION_ERROR";
    err.category = "SCHEMA_VALIDATION";
    throw err;
  }

  // Update success metrics
  if (wasRepaired) {
    generationMetrics.successAfterValidationRepair += 1;
  } else if (totalApiAttempts > 1) {
    generationMetrics.successAfterTransientRetry += 1;
  } else {
    generationMetrics.successFirstAttempt += 1;
  }

  generationMetrics.recentOperations.unshift({
    opId,
    term: cleanTerm,
    status: "success",
    attempts: totalApiAttempts,
    repaired: wasRepaired,
    repairType,
    durationMs: totalDuration,
    timestamp: new Date().toISOString(),
  });

  if (generationMetrics.recentOperations.length > 50) {
    generationMetrics.recentOperations.pop();
  }

  console.log(
    `[GenOp:${opId}] Flashcard generation for "${cleanTerm}" completed in ${totalDuration}ms (Attempts: ${totalApiAttempts}, Repaired: ${wasRepaired})`
  );

  return {
    success: true,
    data: {
      ...finalZodCheck.data,
      outputLanguage: resolvedOutputLang,
      secondaryMeaning:
        resolvedOutputLang === "en" ? null : finalZodCheck.data.secondaryMeaning ?? null,
      etymology: null,
    },
    operationId: opId,
    attempts: totalApiAttempts,
    repaired: wasRepaired,
    repairType,
    durationMs: totalDuration,
  };
}

export interface RevisionParams {
  currentCard: FlashcardOutput;
  instruction: string;
  learningLanguage?: string;
  outputLanguage?: FlashcardOutputLanguage;
  explanationLanguage?: string;
  secondaryTranslationLanguage?: string | null;
  customInstructions?: string;
  model?: GeminiModelId;
}

/**
 * Resilient flashcard revision orchestrator using gemini-3.5-flash-lite
 */
export async function executeResilientRevision(
  ai: GoogleGenAI,
  params: RevisionParams
): Promise<GenerationResult> {
  const startTime = Date.now();
  const opId = `rev_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const {
    currentCard,
    instruction,
    learningLanguage = "German",
    secondaryTranslationLanguage,
    customInstructions,
  } = params;

  const resolvedOutputLang: FlashcardOutputLanguage = params.outputLanguage
    ? normalizeOutputLanguage(params.outputLanguage)
    : resolveCardOutputLanguage(currentCard);
  const targetLangName = getOutputLanguagePromptName(resolvedOutputLang);
  const effectiveSecondaryLang =
    resolvedOutputLang === "en"
      ? null
      : secondaryTranslationLanguage || "English";

  const exampleRules = buildGermanExampleRules(resolvedOutputLang);
  const explanationRules = buildExplanationRules(resolvedOutputLang);
  const transformedRules = buildTransformedExampleRules(resolvedOutputLang);
  const jsonInstructions = buildFlashcardJsonInstructions(resolvedOutputLang);

  const isSimplerExample = isSimplerExampleInstruction(instruction);

  console.log(
    `[RevOp:${opId}] Starting revision for term: "${currentCard.term}" with instruction: "${instruction}" (isSimplerExample=${isSimplerExample}, OutputLang=${resolvedOutputLang})`
  );

  const prompt = `
You are a language education expert specializing in revising vocabulary flashcards for students learning ${learningLanguage}.
Current Flashcard JSON:
${JSON.stringify(currentCard, null, 2)}

User Revision Request: "${instruction}"
Learning Language: ${learningLanguage}
Flashcard Output Language: ${targetLangName} (${resolvedOutputLang})${
    effectiveSecondaryLang
      ? `\nSecondary Translation Language: ${effectiveSecondaryLang}`
      : `\nSecondary Translation: None (keep "secondaryMeaning": null)`
  }
${customInstructions ? `Template instructions: ${customInstructions}` : ""}

CRITICAL REVISION DIRECTIVES:
1. Modify ONLY the fields required to fulfill the User Revision Request, except as specifically directed below for example revisions.
2. PRESERVE the card's output language (${targetLangName}) and preserve all unrelated fields verbatim from Current Flashcard JSON (canonicalForm, partOfSpeech, grammar, Partizip II, auxiliary, article, synonym, similarWords, etymology, memoryImageUrl). Do NOT switch the card's language unless the user explicitly asks to translate it.
${
  isSimplerExample
    ? `3. **MANDATORY RULES FOR "SIMPLE EXAMPLE" / "MAKE THE EXAMPLE SIMPLER" ("مثال ساده")**:
   When the user requests "مثال ساده" / "مثال ساده‌تر بزن" (Simple Example / Make the example simpler), you MUST generate a brand-new German example sentence ("exampleFull") adhering strictly to ALL of these rules:
   - RULE 1 - EXACT LENGTH 5–8 WORDS: Counted strictly by whitespace-separated German words. Must contain 5–8 German words (preferably 6–7 words). NEVER fewer than 5 words; NEVER more than 8 words under any circumstance!
   - RULE 2 - CONCRETE & VISUALIZABLE SCENE: Describe a specific, easy-to-visualize everyday situation (home, work, shopping, transport, appointments, friends) making it clear who is doing what, and to what or whom—no missing context.
   - RULE 3 - CONCRETE NOUNS & DIRECT VERBS: Prefer concrete nouns and simple direct verbs in Präsens over vague pronouns ("das", "es", "ihn", "sie") and unnecessary modal verbs ("müssen", "können", "sollen"). Use pronouns or modal verbs ONLY when they genuinely make the sentence more natural or meaningful.
   - RULE 4 - AVOID GENERIC PATTERNS & VARIETY: Strictly avoid overusing generic templates like "Wir müssen ...", "Ich kann ...", "Das ist ...", "X ist wichtig", "X ist gut", or "Ich habe X". Use varied subjects and realistic actions without mechanical repetition; naturalness and clear meaning come first.
   - RULE 5 - QUALITY EXAMPLE: Instead of weak/vague "Wir müssen das an andere Stellen verschieben.", prefer concrete direct action like "Die Mitarbeiter verschieben Tische an andere Stellen."
   - RULE 6 - NATURAL VOCABULARY USAGE: Naturally include the target vocabulary word "${currentCard.term}", including its correctly inflected or conjugated form in Präsens (present tense).
   - RULE 7 - SIMPLE A1-A2 GRAMMAR & PRÄSENS ONLY: Use accessible A1–A2 grammar strictly in Präsens (present tense).
   - RULE 8 - CONSISTENCY ("exampleFull", "exampleCloze", "exampleTranslation"):
     * "exampleCloze": Replace ONLY the target vocabulary word/phrase in "exampleFull" with exactly ONE cloze blank ("…").
     * "exampleTranslation": Update the natural, accurate ${targetLangName} translation to match this new "exampleFull" accurately.
`
    : `3. CUSTOM / NEW EXAMPLE SENTENCE HANDLING:
   - If the user provides a specific German sentence (e.g. "Der Computer ist ausgefallen.") or requests "از این مثال استفاده کن" / "Use this example" / "Dieses Beispiel verwenden":
     * Set "exampleFull" to this exact German example sentence (preserving its intended grammatical tense, such as Perfekt or Präsens). Do NOT enforce the 5–8 word length rule on user-provided sentences.
     * Set "exampleCloze" to this sentence with the target word/phrase replaced by exactly ONE cloze token ("…").
     * Set "exampleTranslation" to the accurate, natural ${targetLangName} translation of this example sentence.
   - If the user asked for a simpler/different/more concrete example without providing a sentence, create a realistic everyday German sentence adhering strictly to the example rules and keep "exampleFull", "exampleCloze", and "exampleTranslation" consistent:
${exampleRules}`
}

4. **MANDATORY SEMANTIC RE-ORDERING OF "primaryMeaning" (${targetLangName}) WHEN AN EXAMPLE IS GIVEN OR CHANGED**:
Whenever the user provides a new example sentence, changes the example, or says "از این مثال استفاده کن" / "Use this example" / "Dieses Beispiel verwenden" / "مثال ساده‌تر بزن" / "Simpler example":
- STEP 1 - SEMANTIC USAGE ANALYSIS:
  Analyze the target word "${currentCard.term}" in the context of the new example sentence to determine the exact, specific meaning/usage of the word demonstrated in that sentence.
- STEP 2 - HIGHEST PRIORITY FOR POSITION #1:
  The meaning used in the new example MUST ALWAYS be placed at position #1 (the very beginning of the "primaryMeaning" field).
- STEP 3 - MERGING WITH EXISTING MEANINGS:
  * If this meaning ALREADY EXISTS in the current card's "primaryMeaning":
    - Move that exact meaning to position #1 at the very beginning.
    - If appropriate, refine its ${targetLangName} wording to be even more natural and accurate for the context of the new example.
  * If this meaning is NOT in the current card's "primaryMeaning":
    - Add a concise, natural, and accurate ${targetLangName} translation for this usage at position #1.
  * PRESERVE VALID PREVIOUS MEANINGS: Do NOT delete other valid previous meanings from the card! Keep the previous valid meanings preserved after meaning #1.
  * NO DUPLICATES: If the new example expresses the same existing meaning with slightly different wording, do NOT create a duplicate; simply promote the existing meaning to position #1.
  * NO UNRELATED MEANINGS: Do NOT add meanings that are neither in the new example nor in the previous card.

5. EXPLANATION & USAGE REVISION RULES (WHENEVER REVISING "explanation"):
- Modify "explanation" ONLY when the User Revision Request asks to update, improve, shorten, clarify, or add usage tips/notes to the explanation (otherwise preserve existing "explanation" verbatim per Rule 2).
- Whenever "explanation" IS revised or rewritten, strictly follow these rules (in ${targetLangName}):
${explanationRules}

6. **MANDATORY SYNCHRONIZATION OF "transformedExample" & "transformedExampleTranslation" WHENEVER "exampleFull" CHANGES**:
- Whenever "exampleFull" is changed, simplified, or replaced, you MUST also update "transformedExample" and "transformedExampleTranslation" so they correspond to the NEW "exampleFull":
${transformedRules}

7. Output the complete, revised JSON flashcard strictly matching the schema.

${jsonInstructions}
`;

  let lastError: ClassifiedError | null = null;
  let rawText = "";
  let totalApiAttempts = 0;

  const maxAttempts = MAX_TRANSIENT_RETRIES + 1;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    totalApiAttempts = attempt + 1;
    try {
      rawText = await callGeminiWithTimeout(ai, prompt, PER_ATTEMPT_TIMEOUT_MS);
      break;
    } catch (err: any) {
      const classified = classifyError(err);
      lastError = classified;

      if (!classified.isRetryable) break;

      if (attempt < maxAttempts - 1) {
        const baseDelay = TRANSIENT_RETRY_DELAYS_MS[attempt] || 2000;
        const jitter = Math.floor(Math.random() * 350) + 100;
        const delay = Math.max(baseDelay + jitter, classified.retryAfterMs || 0);
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }

  if (!rawText) {
    throw lastError || {
      category: "TRANSIENT_API",
      status: 503,
      code: "UNAVAILABLE",
      message: "Revision attempts failed",
    };
  }

  let parseResult = parseAndRepairJson(rawText);
  if (!parseResult.success || !parseResult.data) {
    const err: any = new Error("Failed to parse revised JSON response");
    err.status = 500;
    err.code = "INVALID_JSON";
    throw err;
  }

  let sanitized = sanitizeCandidate(
    parseResult.data,
    currentCard.term,
    resolvedOutputLang
  );
  let wasRepaired = false;

  // Programmatic validation for "Make the example simpler" / "Simple Example" suggestion:
  // Must be strictly 5–8 words (preferably 6–7 words) and must include the target vocabulary word.
  if (isSimplerExample) {
    let simplerValidation = validateSimplerExampleSentence(sanitized.exampleFull, currentCard);
    if (!simplerValidation.isValid) {
      console.warn(
        `[RevOp:${opId}] Simpler example validation failed (${simplerValidation.errors.join("; ")}). Sentence was: "${sanitized.exampleFull}" (${simplerValidation.wordCount} words). Initiating 1 targeted repair attempt...`
      );

      const repairPrompt = `
You previously revised this flashcard:
${JSON.stringify(sanitized, null, 2)}

VALIDATION ERROR ON THE SIMPLER EXAMPLE SENTENCE:
${simplerValidation.errors.map((e) => `- ${e}`).join("\n")}

CRITICAL CORRECTION REQUIRED:
1. "exampleFull" MUST contain strictly 5–8 words (preferably 6–7 words). NEVER fewer than 5; NEVER more than 8 words.
2. It MUST naturally include the target word "${currentCard.term}" (or its correctly conjugated/inflected form in Präsens).
3. It MUST describe a concrete, easy-to-visualize everyday situation (home, work, transport, shopping, friends) in Präsens (present tense) with simple A1–A2 grammar.
4. Prefer concrete nouns and direct verbs over vague pronouns ("das", "es", "ihn", "sie") and unnecessary modal verbs ("müssen", "können", "sollen"). Avoid generic templates like "Wir müssen ...", "Ich kann ...", "Das ist ...", or "X ist wichtig".
5. Keep "exampleFull", "exampleCloze", and "exampleTranslation" strictly consistent: "exampleCloze" MUST replace the target word with exactly ONE "…", and "exampleTranslation" MUST accurately translate the new sentence in ${targetLangName}.
6. Position #1 of "primaryMeaning" must reflect the meaning used in this shorter example while preserving other valid previous meanings.
7. PRESERVE existing grammar fields verbatim.

Output strictly valid JSON matching the schema without markdown or commentary:
${jsonInstructions}
`;

      try {
        totalApiAttempts++;
        const repairRaw = await callGeminiWithTimeout(ai, repairPrompt, PER_ATTEMPT_TIMEOUT_MS);
        const repairParsed = parseAndRepairJson(repairRaw);
        if (repairParsed.success && repairParsed.data) {
          const repairedSanitized = sanitizeCandidate(
            repairParsed.data,
            currentCard.term,
            resolvedOutputLang
          );
          const secondCheck = validateSimplerExampleSentence(repairedSanitized.exampleFull, currentCard);
          if (secondCheck.isValid) {
            console.log(
              `[RevOp:${opId}] Simpler example repair succeeded: "${repairedSanitized.exampleFull}" (${secondCheck.wordCount} words)`
            );
            sanitized = repairedSanitized;
            wasRepaired = true;
          } else {
            console.warn(
              `[RevOp:${opId}] Simpler example repair still invalid (${secondCheck.wordCount} words): "${repairedSanitized.exampleFull}"`
            );
            if (secondCheck.wordCount >= 5 && secondCheck.wordCount <= 8 && secondCheck.hasTargetVocabulary) {
              sanitized = repairedSanitized;
              wasRepaired = true;
            }
          }
        }
      } catch (repairErr) {
        console.error(`[RevOp:${opId}] Simpler example repair attempt error:`, repairErr);
      }
    }
  }

  // Preserve existing grammar, meanings, synonym, outputLanguage, and etymology fields strictly when revising card
  const exampleChanged =
    (sanitized.exampleFull || "").trim() !== (currentCard.exampleFull || "").trim();

  let merged: FlashcardOutput = {
    ...currentCard,
    ...sanitized,
    outputLanguage: resolvedOutputLang,
    secondaryMeaning:
      resolvedOutputLang === "en"
        ? null
        : sanitized.secondaryMeaning || currentCard.secondaryMeaning || null,
    synonym: sanitized.synonym ?? currentCard.synonym ?? null,
    noSynonym: sanitized.synonym
      ? false
      : Boolean(sanitized.noSynonym ?? currentCard.noSynonym ?? false),
    explanation: sanitized.explanation || currentCard.explanation,
    etymology: currentCard.etymology ?? null,
    grammar: isSimplerExample
      ? currentCard.grammar || sanitized.grammar
      : sanitized.grammar || currentCard.grammar,
    similarWords:
      Array.isArray(sanitized.similarWords) && sanitized.similarWords.length > 0
        ? sanitized.similarWords
        : currentCard.similarWords,
  };

  if (!isTransformedExampleApplicable(merged)) {
    merged.transformedExample = null;
    merged.transformedExampleTranslation = null;
  } else if (exampleChanged) {
    const newTransformed = (sanitized.transformedExample || "").trim();
    const oldTransformed = (currentCard.transformedExample || "").trim();
    if (newTransformed && newTransformed !== oldTransformed) {
      merged.transformedExample = newTransformed;
      merged.transformedExampleTranslation =
        sanitized.transformedExampleTranslation?.trim() || null;
    } else {
      // Never retain an outdated transformedExample when exampleFull changed
      merged.transformedExample = null;
      merged.transformedExampleTranslation = null;
    }
  } else {
    merged.transformedExample =
      sanitized.transformedExample ?? currentCard.transformedExample ?? null;
    merged.transformedExampleTranslation =
      sanitized.transformedExampleTranslation ??
      currentCard.transformedExampleTranslation ??
      null;
  }

  const zodCheck = FlashcardOutputSchema.safeParse(merged);
  if (!zodCheck.success) {
    console.error(`[RevOp:${opId}] Schema check failed after revision:`, zodCheck.error);
    const err: any = new Error("Revised flashcard did not match schema");
    err.status = 500;
    err.code = "SCHEMA_VALIDATION_ERROR";
    throw err;
  }

  const durationMs = Date.now() - startTime;
  console.log(`[RevOp:${opId}] Revision completed in ${durationMs}ms (wasRepaired=${wasRepaired})`);

  return {
    success: true,
    data: zodCheck.data,
    operationId: opId,
    attempts: totalApiAttempts,
    repaired: wasRepaired,
    durationMs,
  };
}

export interface SectionGenerationParams {
  sectionKey: string;
  card: Flashcard | FlashcardOutput;
  learningLanguage?: string;
  outputLanguage?: FlashcardOutputLanguage;
  explanationLanguage?: string;
  secondaryTranslationLanguage?: string | null;
  customInstructions?: string;
}

export interface SectionGenerationResult {
  success: boolean;
  sectionKey: GeneratableBackSectionKey;
  patch: SectionGenerationPatch;
  operationId: string;
  attempts: number;
  durationMs: number;
}

/**
 * Calls Gemini with a targeted per-section JSON responseSchema using FLASHCARD_MODEL.
 */
async function callGeminiStructuredWithTimeout(
  ai: GoogleGenAI,
  prompt: string,
  responseSchema: Record<string, any>,
  timeoutMs = PER_ATTEMPT_TIMEOUT_MS,
  temperature = 0.2
): Promise<string> {
  let timer: any;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const err: any = new Error(`Gemini request timed out after ${timeoutMs}ms`);
      err.code = "TIMEOUT";
      err.status = 504;
      err.isTimeout = true;
      reject(err);
    }, timeoutMs);
  });

  try {
    const responsePromise = ai.models.generateContent({
      model: FLASHCARD_MODEL,
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema,
        temperature,
        thinkingConfig: {
          thinkingLevel: ThinkingLevel.MINIMAL,
        },
      },
    });

    const response = await Promise.race([responsePromise, timeoutPromise]);
    clearTimeout(timer);
    return response.text?.trim() || "";
  } catch (err: any) {
    clearTimeout(timer);
    throw err;
  }
}

function buildSectionPromptAndSchema(
  sectionKey: GeneratableBackSectionKey,
  card: Flashcard | FlashcardOutput,
  opts: {
    learningLanguage: string;
    outputLanguage: FlashcardOutputLanguage;
    explanationLanguage: string;
    secondaryTranslationLanguage: string;
    customInstructions?: string;
  }
): { prompt: string; schema: Record<string, any> } {
  const headword = (card.canonicalForm || card.term || "").trim();
  const targetLangName = getOutputLanguagePromptName(opts.outputLanguage);
  const contextBlock = `Target Term: "${card.term}"
Canonical Form: "${headword}"
Part of Speech: "${card.partOfSpeech || ""}"
Primary ${targetLangName} Meaning: "${card.primaryMeaning || ""}"${
    card.exampleFull ? `\nExisting Example: "${card.exampleFull}"` : ""
  }${
    card.grammar ? `\nExisting Grammar: ${JSON.stringify(card.grammar)}` : ""
  }${
    opts.customInstructions ? `\nCustom template instructions: ${opts.customInstructions}` : ""
  }`;

  const verbPerfektSpec = () => ({
    schema: {
      type: Type.OBJECT,
      properties: {
        infinitive: { type: Type.STRING },
        auxiliary: { type: Type.STRING },
        participleII: { type: Type.STRING },
        usesSeinInPerfect: { type: Type.BOOLEAN },
        separable: { type: Type.BOOLEAN },
      },
      required: ["infinitive", "auxiliary", "participleII", "usesSeinInPerfect"],
    },
    prompt: `You are a German linguistics expert. Generate ONLY the accurate German Perfekt form (auxiliary + Partizip II) for the verb below.
${contextBlock}

STRICT RULES:
- Return ONLY JSON matching the schema.
- "infinitive": exact canonical infinitive (e.g. "gehen", "aufräumen", "sich entscheiden").
- "auxiliary": strictly "haben" or "sein".
- "participleII": exact canonical German Partizip II form WITHOUT leading auxiliary (e.g. "gegangen", "aufgeräumt", "entschieden", "gebracht", "studiert", "verstanden").
- CRITICAL: NEVER output Präteritum / simple past! (e.g. for "hüten" output "gehütet", NOT "hütete"; for "arbeiten" output "gearbeitet", NOT "arbeitete").
- Handle irregular, separable, inseparable, reflexive, and -ieren verbs accurately.
- "usesSeinInPerfect": true if auxiliary is "sein", false if "haben".
- "separable": true if the verb has a separable prefix, else false.`,
  });

  switch (sectionKey) {
    case "etymology": {
      const wortherkunftRules = buildWortherkunftRules(opts.outputLanguage);
      const isEnglish = opts.outputLanguage === "en";
      return {
        schema: {
          type: Type.OBJECT,
          properties: {
            etymology: { type: Type.STRING },
          },
          required: ["etymology"],
        },
        prompt: isEnglish
          ? `You are a German historical linguistics and etymology expert writing for English-speaking German learners.
Generate ONLY the "etymology" (Wortherkunft / Word Origin) field for this flashcard, formatted into two readable sections with the headings "1. Word Structure:" and "2. Historical Evolution:" in plain, engaging English (~80–110 words).
${contextBlock}${
              card.etymology && card.etymology.trim()
                ? `\nPrevious Wortherkunft (user requested a fresh regeneration — write a clearer, more historically interesting version in plain English with the two headings "1. Word Structure:" and "2. Historical Evolution:", without academic jargon or repeating weak phrasing):\n"${card.etymology.trim()}"`
                : ""
            }

${wortherkunftRules}

Return ONLY valid JSON: { "etymology": "..." }`
          : `You are a German historical linguistics and etymology expert writing for Persian-speaking German learners.
Generate ONLY the "etymology" ("ریشه و داستان واژه" / Wortherkunft) field for this flashcard, formatted into two readable sections with the headings «ساختار واژه:» and «سیر تحول تاریخی:» in plain, engaging Persian (~80–110 words).
${contextBlock}${
              card.etymology && card.etymology.trim()
                ? `\nPrevious Wortherkunft (user requested a fresh regeneration — write a clearer, more historically interesting version in plain language with the two headings «ساختار واژه:» and «سیر تحول تاریخی:», without academic jargon or repeating weak phrasing):\n"${card.etymology.trim()}"`
                : ""
            }

${wortherkunftRules}

Return ONLY valid JSON: { "etymology": "..." }`,
      };
    }

    case "perfekt":
      return verbPerfektSpec();

    case "grammar": {
      if (isVerbCard(card)) {
        return verbPerfektSpec();
      }
      if (isNounCard(card)) {
        return {
          schema: {
            type: Type.OBJECT,
            properties: {
              article: { type: Type.STRING, nullable: true },
              gender: { type: Type.STRING, nullable: true },
              plural: { type: Type.STRING, nullable: true },
              pluralArticle: { type: Type.STRING, nullable: true },
              pluralUsesUmlaut: { type: Type.BOOLEAN },
              noPlural: { type: Type.BOOLEAN },
              details: { type: Type.STRING, nullable: true },
            },
            required: ["noPlural"],
          },
          prompt: `You are a German linguistics expert. Generate ONLY the accurate German noun grammar (especially the plural form) for the noun below.
${contextBlock}

STRICT RULES:
- Return ONLY JSON matching the schema.
- "article": "der", "die", or "das".
- "gender": "m", "f", or "n".
- If the noun has a standard plural form in German:
  * Set "noPlural": false.
  * Set "plural": the exact plural noun WITHOUT repeating the article "die" (e.g. "Häuser", "Bücher", "Ärzte", "Tische").
  * Set "pluralArticle": "die".
  * Set "pluralUsesUmlaut": true if the plural adds an umlaut (ä/ö/ü), else false.
- CRITICAL: If the noun has NO ordinary plural form in German (Singularetantum, e.g. "das Obst", "die Milch", "der Schnee", "die Geduld", "das Geld"):
  * Set "noPlural": true.
  * Set "plural": null.
  * Set "pluralArticle": null.
  * Set "pluralUsesUmlaut": false.
  * NEVER invent a fake plural form!`,
        };
      }
      if (isAdjectiveCard(card)) {
        return {
          schema: {
            type: Type.OBJECT,
            properties: {
              comparative: { type: Type.STRING, nullable: true },
              superlative: { type: Type.STRING, nullable: true },
              details: { type: Type.STRING, nullable: true },
            },
            required: ["comparative", "superlative"],
          },
          prompt: `You are a German linguistics expert. Generate ONLY the accurate German comparison forms (Komparativ & Superlativ) for the adjective below.
${contextBlock}

STRICT RULES:
- If the adjective is gradable in German, provide exact "comparative" (e.g. "größer", "besser") and "superlative" (e.g. "am größten", "am besten").
- If the adjective is NOT gradable in standard German (e.g. "tot", "schwanger", "einzig"), set "comparative": null, "superlative": null, and briefly note in ${targetLangName} in "details" that it has no comparative/superlative form. Never invent invalid comparison forms.`,
        };
      }
      return {
        schema: {
          type: Type.OBJECT,
          properties: {
            details: { type: Type.STRING, nullable: true },
          },
        },
        prompt: `Provide a concise grammar note in ${targetLangName} for "${headword}".`,
      };
    }

    case "synonym":
      return {
        schema: {
          type: Type.OBJECT,
          properties: {
            synonym: { type: Type.STRING, nullable: true },
            noSynonym: { type: Type.BOOLEAN },
          },
          required: ["noSynonym"],
        },
        prompt: `You are a German language expert. Generate ONLY ONE natural, direct German synonym semantically close to the target word in everyday contexts.
${contextBlock}

STRICT RULES:
- "synonym" MUST be a real German word or expression, NEVER identical to "${card.term}" or "${headword}".
- If no natural direct synonym exists in German, set "synonym": null and "noSynonym": true. Do NOT force an inaccurate synonym.
- Otherwise set "noSynonym": false and provide the synonym.`,
      };

    case "explanation":
      return {
        schema: {
          type: Type.OBJECT,
          properties: {
            explanation: { type: Type.STRING },
          },
          required: ["explanation"],
        },
        prompt: `You are a German language education expert. Generate ONLY the "explanation" field in ${targetLangName} for this flashcard.
${contextBlock}${
          card.explanation && card.explanation.trim()
            ? `\nPrevious Explanation (user requested a fresh, more practical regeneration — write a sharper, more useful version without generic filler):\n"${card.explanation.trim()}"`
            : ""
        }

${buildExplanationRules(opts.outputLanguage)}

Return ONLY valid JSON: { "explanation": "..." }`,
      };

    case "similarWords":
      return {
        schema: {
          type: Type.OBJECT,
          properties: {
            similarWords: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  word: { type: Type.STRING },
                  difference: { type: Type.STRING },
                },
                required: ["word", "difference"],
              },
            },
          },
          required: ["similarWords"],
        },
        prompt: `You are a German language education expert. Generate ONLY the "similarWords" list for this flashcard.
${contextBlock}

STRICT RULES:
- Provide exactly 2 genuinely close or commonly confused German words, distinct from each other and NOT identical to "${card.term}" or "${headword}".
- For each word, write a short, practical difference in ${targetLangName}.
- Return ONLY valid JSON matching the schema.`,
      };

    case "secondaryMeaning":
      return {
        schema: {
          type: Type.OBJECT,
          properties: {
            secondaryMeaning: { type: Type.STRING },
          },
          required: ["secondaryMeaning"],
        },
        prompt: `You are a German language education expert. Generate ONLY a concise, natural ${opts.secondaryTranslationLanguage} translation for this German flashcard matching its ${targetLangName} meaning.
${contextBlock}

Return ONLY valid JSON: { "secondaryMeaning": "..." }`,
      };

    case "example":
      return {
        schema: {
          type: Type.OBJECT,
          properties: {
            exampleFull: { type: Type.STRING },
            exampleCloze: { type: Type.STRING },
            exampleTranslation: { type: Type.STRING },
            transformedExample: { type: Type.STRING, nullable: true },
            transformedExampleTranslation: { type: Type.STRING, nullable: true },
          },
          required: [
            "exampleFull",
            "exampleCloze",
            "exampleTranslation",
            "transformedExample",
            "transformedExampleTranslation",
          ],
        },
        prompt: `You are a German language education expert. Generate an example sentence ("exampleFull"), its cloze version ("exampleCloze"), its natural ${targetLangName} translation ("exampleTranslation"), and its grammatical variation ("transformedExample" and "transformedExampleTranslation") for this flashcard.
${contextBlock}

${buildGermanExampleRules(opts.outputLanguage)}

${buildTransformedExampleRules(opts.outputLanguage)}

Return ONLY valid JSON matching the schema.`,
      };

    case "exampleTranslation":
      return {
        schema: {
          type: Type.OBJECT,
          properties: {
            exampleTranslation: { type: Type.STRING },
          },
          required: ["exampleTranslation"],
        },
        prompt: `You are a German-to-${targetLangName} translator. Translate ONLY the existing German example sentence into natural, accurate ${targetLangName}.
${contextBlock}

German Sentence to Translate: "${card.exampleFull}"
Return ONLY valid JSON: { "exampleTranslation": "..." }`,
      };

    case "transformedExample": {
      const verbMode = isVerbCard(card);
      return {
        schema: {
          type: Type.OBJECT,
          properties: {
            transformedExample: { type: Type.STRING },
            transformedExampleTranslation: { type: Type.STRING },
          },
          required: ["transformedExample", "transformedExampleTranslation"],
        },
        prompt: `You are a German linguistics expert. Transform the existing German example sentence below into its ${
          verbMode ? "Perfekt (past tense)" : "Plural (target noun in plural form)"
        } grammatical variation and provide its natural ${targetLangName} translation.
${contextBlock}

Original German Sentence ("exampleFull"): "${card.exampleFull}"

${buildTransformedExampleRules(opts.outputLanguage)}

CRITICAL:
- Transform the EXACT sentence "${card.exampleFull}" into ${
          verbMode
            ? "Perfekt using correct Partizip II, haben/sein auxiliary conjugation, and German word order"
            : "use the target noun in its plural form, adjusting articles, verbs, cases, and agreement as needed"
        }.
- Preserve the original people, objects, context, and meaning as much as grammatically possible. Do NOT write an unrelated sentence!
- Return ONLY valid JSON: { "transformedExample": "...", "transformedExampleTranslation": "..." }`,
      };
    }
  }
}

function sanitizeSectionPatch(
  sectionKey: GeneratableBackSectionKey,
  rawData: any,
  card: Flashcard | FlashcardOutput,
  outputLang: FlashcardOutputLanguage = resolveCardOutputLanguage(card)
): SectionGenerationPatch {
  if (!rawData || typeof rawData !== "object") {
    throw new Error("Empty section payload returned from AI");
  }

  const termLower = (card.term || "").trim().toLowerCase();
  const canonLower = (card.canonicalForm || "").trim().toLowerCase();

  switch (sectionKey) {
    case "etymology": {
      const text = typeof rawData.etymology === "string" ? rawData.etymology.trim() : "";
      if (!text) throw new Error("Generated Wortherkunft was empty");
      return { etymology: text };
    }

    case "perfekt": {
      const rawP2 = typeof rawData.participleII === "string" ? rawData.participleII.trim() : "";
      const cleanP2 = rawP2
        .replace(/^(hat|ist|haben|sein)\s+/i, "")
        .replace(/^sich\s+/i, "")
        .trim();
      if (!cleanP2 || /\s/.test(cleanP2)) {
        throw new Error("Generated Partizip II was empty or invalid");
      }
      const rawAux = typeof rawData.auxiliary === "string" ? rawData.auxiliary.toLowerCase().trim() : "";
      const auxiliary: "haben" | "sein" =
        rawAux === "sein" || rawAux === "ist" || (rawAux !== "haben" && Boolean(rawData.usesSeinInPerfect))
          ? "sein"
          : "haben";
      const rawInfinitive =
        (typeof rawData.infinitive === "string" && rawData.infinitive.trim()) ||
        (card.grammar?.kind === "verb" ? card.grammar.infinitive : "") ||
        card.canonicalForm ||
        card.term;
      const infinitive = normalizeVerbGrammarInfinitive(rawInfinitive) || rawInfinitive;
      return {
        grammar: {
          kind: "verb",
          infinitive,
          auxiliary,
          participleII: cleanP2,
          usesSeinInPerfect: auxiliary === "sein",
          separable:
            typeof rawData.separable === "boolean"
              ? rawData.separable
              : card.grammar?.kind === "verb"
              ? Boolean(card.grammar.separable)
              : false,
        },
      };
    }

    case "grammar": {
      if (isVerbCard(card)) {
        return sanitizeSectionPatch("perfekt", rawData, card);
      }
      if (isNounCard(card)) {
        const noPlural = Boolean(rawData.noPlural);
        const rawPlural =
          !noPlural && typeof rawData.plural === "string"
            ? rawData.plural.trim().replace(/^die\s+/i, "").trim()
            : null;
        const resolvedNoPlural = noPlural || !rawPlural;
        const rawArticle = typeof rawData.article === "string" ? rawData.article.toLowerCase().trim() : "";
        const article = ["der", "die", "das"].includes(rawArticle)
          ? rawArticle
          : card.grammar?.kind === "noun"
          ? card.grammar.article || null
          : null;
        const gender =
          article === "der"
            ? "m"
            : article === "die"
            ? "f"
            : article === "das"
            ? "n"
            : card.grammar?.kind === "noun"
            ? card.grammar.gender || null
            : null;
        return {
          grammar: {
            kind: "noun",
            article,
            gender,
            plural: resolvedNoPlural ? null : rawPlural,
            pluralArticle: resolvedNoPlural ? null : "die",
            pluralUsesUmlaut: resolvedNoPlural ? false : Boolean(rawData.pluralUsesUmlaut),
            noPlural: resolvedNoPlural,
            details:
              typeof rawData.details === "string" && rawData.details.trim()
                ? rawData.details.trim()
                : undefined,
          },
        };
      }
      if (isAdjectiveCard(card)) {
        const comparative =
          typeof rawData.comparative === "string" && rawData.comparative.trim()
            ? rawData.comparative.trim()
            : null;
        const superlative =
          typeof rawData.superlative === "string" && rawData.superlative.trim()
            ? rawData.superlative.trim()
            : null;
        const details =
          typeof rawData.details === "string" && rawData.details.trim()
            ? rawData.details.trim()
            : null;
        if (!comparative && !superlative && !details) {
          throw new Error("Generated adjective grammar forms were empty");
        }
        return {
          grammar: {
            kind: "adjective",
            comparative,
            superlative,
            details,
          },
        };
      }
      throw new Error("Grammar section is not applicable to this word type");
    }

    case "synonym": {
      const rawSyn = typeof rawData.synonym === "string" ? rawData.synonym.trim() : "";
      const synLower = rawSyn.toLowerCase();
      if (
        rawData.noSynonym === true ||
        !rawSyn ||
        synLower === termLower ||
        synLower === canonLower
      ) {
        return { synonym: null, noSynonym: true };
      }
      return { synonym: rawSyn, noSynonym: false };
    }

    case "explanation": {
      const explanation = typeof rawData.explanation === "string" ? rawData.explanation.trim() : "";
      if (!explanation) throw new Error("Generated explanation was empty");
      return { explanation };
    }

    case "similarWords": {
      if (!Array.isArray(rawData.similarWords)) {
        throw new Error("Generated similarWords must be an array");
      }
      const seen = new Set<string>();
      const cleaned = rawData.similarWords
        .map((sw: any) => ({
          word: typeof sw?.word === "string" ? sw.word.trim() : "",
          difference:
            typeof sw?.difference === "string" && sw.difference.trim()
              ? sw.difference.trim()
              : outputLang === "en"
              ? "Used in a slightly different context or register."
              : "کاربرد یا بافت استفاده تا حدی متفاوت است.",
        }))
        .filter((sw: { word: string; difference: string }) => {
          if (!sw.word) return false;
          const lower = sw.word.toLowerCase();
          if (seen.has(lower) || lower === termLower || lower === canonLower) return false;
          seen.add(lower);
          return true;
        });
      if (cleaned.length === 0) throw new Error("Generated similarWords list was empty");
      return { similarWords: cleaned };
    }

    case "secondaryMeaning": {
      const secondaryMeaning =
        typeof rawData.secondaryMeaning === "string" ? rawData.secondaryMeaning.trim() : "";
      if (!secondaryMeaning) throw new Error("Generated English meaning was empty");
      return { secondaryMeaning };
    }

    case "example": {
      const exampleFull = typeof rawData.exampleFull === "string" ? rawData.exampleFull.trim() : "";
      if (!exampleFull) throw new Error("Generated example sentence was empty");
      let exampleCloze =
        typeof rawData.exampleCloze === "string" ? normalizeClozeString(rawData.exampleCloze.trim()) : "";
      const clozeCount = countClozeTokens(exampleCloze);
      const isExposed = isTargetExposedInCloze(
        exampleCloze,
        card.term || "",
        card.canonicalForm || ""
      );
      if (!exampleCloze || clozeCount !== 1 || isExposed || exampleCloze === exampleFull) {
        exampleCloze = normalizeClozeString(
          generateClozeFromFullSentence(exampleFull, card.term || "", card.canonicalForm || "")
        );
      }
      const exampleTranslation =
        typeof rawData.exampleTranslation === "string" ? rawData.exampleTranslation.trim() : "";
      const applicable = isTransformedExampleApplicable(card);
      const rawTransformed =
        applicable && typeof rawData.transformedExample === "string"
          ? rawData.transformedExample.trim()
          : "";
      const rawTransformedTrans =
        applicable && typeof rawData.transformedExampleTranslation === "string"
          ? rawData.transformedExampleTranslation.trim()
          : "";
      return {
        exampleFull,
        exampleCloze,
        ...(exampleTranslation ? { exampleTranslation } : {}),
        transformedExample: rawTransformed || null,
        transformedExampleTranslation: rawTransformed ? rawTransformedTrans || null : null,
      };
    }

    case "exampleTranslation": {
      const exampleTranslation =
        typeof rawData.exampleTranslation === "string" ? rawData.exampleTranslation.trim() : "";
      if (!exampleTranslation) throw new Error("Generated example translation was empty");
      return { exampleTranslation };
    }

    case "transformedExample": {
      if (!isTransformedExampleApplicable(card)) {
        throw new Error("Perfekt / Plural example is not applicable to this card");
      }
      const transformedExample =
        typeof rawData.transformedExample === "string"
          ? rawData.transformedExample
              .trim()
              .replace(/^["'«»„“]+|["'«»„“]+$/g, "")
              .trim()
          : "";
      if (!transformedExample) {
        throw new Error("Generated Perfekt / Plural example sentence was empty");
      }
      const transformedExampleTranslation =
        typeof rawData.transformedExampleTranslation === "string"
          ? rawData.transformedExampleTranslation
              .trim()
              .replace(/^["'«»„“]+|["'«»„“]+$/g, "")
              .trim()
          : "";
      return {
        transformedExample,
        transformedExampleTranslation: transformedExampleTranslation || null,
      };
    }
  }
}

/**
 * Generates ONLY the requested missing Back Section for an existing flashcard.
 * Enforces server-side applicability guards BEFORE calling Gemini so non-applicable
 * grammatical sections (e.g., Perfekt on a noun) never trigger AI calls or invent invalid forms.
 */
export async function executeSectionGeneration(
  ai: GoogleGenAI,
  params: SectionGenerationParams
): Promise<SectionGenerationResult> {
  const startTime = Date.now();
  const opId = `sec_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const {
    sectionKey,
    card,
    learningLanguage = "German",
    secondaryTranslationLanguage = "English",
    customInstructions,
  } = params;

  if (!sectionKey || !isGeneratableBackSectionKey(sectionKey)) {
    const err: any = new Error(`Unsupported section key: "${sectionKey}"`);
    err.status = 400;
    err.code = "INVALID_SECTION_KEY";
    err.category = "PERMANENT_ERROR";
    throw err;
  }

  if (!card || (!card.term?.trim() && !card.canonicalForm?.trim())) {
    const err: any = new Error("Valid flashcard with term is required");
    err.status = 400;
    err.code = "INVALID_CARD";
    err.category = "PERMANENT_ERROR";
    throw err;
  }

  const resolvedOutputLang: FlashcardOutputLanguage = params.outputLanguage
    ? normalizeOutputLanguage(params.outputLanguage)
    : resolveCardOutputLanguage(card);
  const cardWithLang = { ...card, outputLanguage: resolvedOutputLang };

  const descriptor = BACK_SECTION_REGISTRY[sectionKey];
  if (!descriptor.isApplicable(cardWithLang)) {
    const err: any = new Error(
      `Section "${sectionKey}" is not applicable to this word type ("${card.partOfSpeech || card.grammar?.kind || "unknown"}")`
    );
    err.status = 400;
    err.code = "SECTION_NOT_APPLICABLE";
    err.category = "PERMANENT_ERROR";
    throw err;
  }

  const { prompt, schema } = buildSectionPromptAndSchema(sectionKey, cardWithLang, {
    learningLanguage,
    outputLanguage: resolvedOutputLang,
    explanationLanguage: getOutputLanguagePromptName(resolvedOutputLang),
    secondaryTranslationLanguage: secondaryTranslationLanguage || "English",
    customInstructions,
  });

  console.log(
    `[SecOp:${opId}] Generating missing section "${sectionKey}" for "${card.canonicalForm || card.term}" (Model: ${FLASHCARD_MODEL}, OutputLang: ${resolvedOutputLang})`
  );

  let lastError: ClassifiedError | null = null;
  let rawText = "";
  let totalApiAttempts = 0;
  const maxAttempts = MAX_TRANSIENT_RETRIES + 1;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    totalApiAttempts = attempt + 1;
    try {
      rawText = await callGeminiStructuredWithTimeout(
        ai,
        prompt,
        schema,
        PER_ATTEMPT_TIMEOUT_MS,
        0.2
      );
      break;
    } catch (err: any) {
      const classified = classifyError(err);
      lastError = classified;
      if (!classified.isRetryable) break;
      if (attempt < maxAttempts - 1) {
        const baseDelay = TRANSIENT_RETRY_DELAYS_MS[attempt] || 2000;
        const jitter = Math.floor(Math.random() * 350) + 100;
        const delay = Math.max(baseDelay + jitter, classified.retryAfterMs || 0);
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }

  if (!rawText) {
    throw (
      lastError || {
        category: "TRANSIENT_API",
        status: 503,
        code: "UNAVAILABLE",
        message: "Section generation attempts failed",
      }
    );
  }

  const parseResult = parseAndRepairJson(rawText);
  if (!parseResult.success || !parseResult.data) {
    const err: any = new Error("Failed to parse section JSON response");
    err.status = 500;
    err.code = "INVALID_JSON";
    throw err;
  }

  const patch = sanitizeSectionPatch(
    sectionKey,
    parseResult.data,
    cardWithLang,
    resolvedOutputLang
  );
  const durationMs = Date.now() - startTime;
  console.log(
    `[SecOp:${opId}] Generated section "${sectionKey}" for "${card.canonicalForm || card.term}" in ${durationMs}ms`
  );

  return {
    success: true,
    sectionKey,
    patch,
    operationId: opId,
    attempts: totalApiAttempts,
    durationMs,
  };
}

