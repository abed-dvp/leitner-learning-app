import { GoogleGenAI, Type, ThinkingLevel } from "@google/genai";
import {
  PRIMARY_MODEL,
  MAX_TRANSIENT_RETRIES,
  TRANSIENT_RETRY_DELAYS_MS,
} from "./geminiPipeline";
import type {
  FlashcardOutput,
  SituationGenerationMode,
} from "../src/types";
import {
  normalizeClozeString,
  countClozeTokens,
} from "../src/utils/flashcardValidator";

export interface GenerateSituationRequest {
  description: string;
  mode?: SituationGenerationMode;
  count?: number;
  instruction?: string | null;
  currentFocus?: string | null;
  followUpHistory?: string[];
  existingGermanExpressions?: string[];
  isMoreRequest?: boolean;
}

export interface GeneratedSituationExpression {
  german: string;
  persian: string;
  role: string | null;
  contextNote: string | null;
}

export interface GenerateSituationResult {
  title: string;
  updatedFocus: string | null;
  mode: SituationGenerationMode;
  expressions: GeneratedSituationExpression[];
  suggestedFollowUps: string[];
  durationMs: number;
  attempts: number;
}

export interface ConvertExpressionInput {
  expressionId: string;
  german: string;
  persian: string;
  role?: string | null;
  contextNote?: string | null;
}

export interface ConvertExpressionsToFlashcardsRequest {
  situationTitle?: string;
  situationDescription?: string;
  expressions: ConvertExpressionInput[];
}

export interface ConvertedPhraseFlashcard {
  expressionId: string;
  role: string | null;
  card: FlashcardOutput;
}

export interface ConvertExpressionsToFlashcardsResult {
  previews: ConvertedPhraseFlashcard[];
  durationMs: number;
  attempts: number;
}

const PER_ATTEMPT_TIMEOUT_MS = 40000;

const SITUATION_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    title: {
      type: Type.STRING,
      description: "Short natural Persian title for the situation (2-5 words).",
    },
    updatedFocus: {
      type: Type.STRING,
      nullable: true,
      description: "Short Persian summary of the active focus or speaker role after this request.",
    },
    expressions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          german: {
            type: Type.STRING,
            description: "Natural, idiomatic, spoken everyday German expression or dialogue line.",
          },
          persian: {
            type: Type.STRING,
            description: "Accurate, natural Persian translation.",
          },
          role: {
            type: Type.STRING,
            nullable: true,
            description: "Speaker role in Persian when relevant (e.g. صندوقدار، مشتری، پزشک، بیمار).",
          },
          contextNote: {
            type: Type.STRING,
            nullable: true,
            description: "Very short practical Persian usage tip (register, tone, or when to say it).",
          },
        },
        required: ["german", "persian"],
      },
    },
    suggestedFollowUps: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description:
        "3 to 4 short, practical follow-up instruction ideas in natural Persian tailored SPECIFICALLY to this exact real-life situation, its roles, and the next logical sub-topics.",
    },
  },
  required: ["title", "expressions", "suggestedFollowUps"],
};

const PHRASE_FLASHCARDS_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    cards: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          expressionId: { type: Type.STRING },
          primaryMeaning: { type: Type.STRING },
          secondaryMeaning: { type: Type.STRING },
          exampleCloze: { type: Type.STRING },
          synonym: { type: Type.STRING, nullable: true },
          noSynonym: { type: Type.BOOLEAN, nullable: true },
          grammarDetails: { type: Type.STRING, nullable: true },
          explanation: { type: Type.STRING },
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
        required: [
          "expressionId",
          "primaryMeaning",
          "secondaryMeaning",
          "exampleCloze",
          "explanation",
        ],
      },
    },
  },
  required: ["cards"],
};

function isRetryableError(err: any): boolean {
  const status = Number(err?.status || err?.statusCode || 0);
  const msg = String(err?.message || "").toLowerCase();
  return (
    status === 429 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    msg.includes("unavailable") ||
    msg.includes("overloaded") ||
    msg.includes("timeout") ||
    msg.includes("resource_exhausted") ||
    msg.includes("fetch failed") ||
    msg.includes("econnreset")
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function callGeminiWithRetry(
  ai: GoogleGenAI,
  params: Parameters<GoogleGenAI["models"]["generateContent"]>[0]
): Promise<{ text: string; attempts: number }> {
  let attempts = 0;
  let lastError: any = null;

  for (let attempt = 0; attempt <= MAX_TRANSIENT_RETRIES; attempt++) {
    attempts = attempt + 1;
    try {
      const response = await Promise.race([
        ai.models.generateContent(params),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("Gemini request timeout")), PER_ATTEMPT_TIMEOUT_MS)
        ),
      ]);

      const text = (response.text ?? "").trim();
      if (!text) {
        throw new Error("Empty response from Gemini API");
      }
      return { text, attempts };
    } catch (err: any) {
      lastError = err;
      if (attempt < MAX_TRANSIENT_RETRIES && isRetryableError(err)) {
        const baseDelay = TRANSIENT_RETRY_DELAYS_MS[attempt] ?? 2000;
        const jitter = Math.floor(Math.random() * 350);
        await sleep(baseDelay + jitter);
        continue;
      }
      throw err;
    }
  }

  throw lastError || new Error("Gemini request failed");
}

function normalizeGermanForDedup(text: string): string {
  return text
    .toLowerCase()
    .replace(/[.,!?;:„“"«»'()\-–—]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function isAskingForAlternatives(instruction?: string | null): boolean {
  if (!instruction) return false;
  const lower = instruction.toLowerCase();
  return (
    lower.includes("جایگزین") ||
    lower.includes("مدل دیگر") ||
    lower.includes("روش دیگر") ||
    lower.includes("راه دیگر") ||
    lower.includes("مؤدبانه‌تر") ||
    lower.includes("مودبانه‌تر") ||
    lower.includes("محترمانه‌تر") ||
    lower.includes("صمیمی‌تر") ||
    lower.includes("alternative") ||
    lower.includes("polite") ||
    lower.includes("different way") ||
    lower.includes("höflicher") ||
    lower.includes("anders")
  );
}

/**
 * Deterministic fallback cloze builder for a complete German phrase when Gemini
 * does not produce a valid single-blank cloze string.
 * Hides one meaningful content word (never an article/tiny function word unless unavoidable).
 */
export function buildFallbackPhraseCloze(germanExpression: string): string {
  const trimmed = germanExpression.trim();
  if (!trimmed) return "…";

  const stopWords = new Set([
    "ich", "du", "er", "sie", "es", "wir", "ihr",
    "der", "die", "das", "den", "dem", "des",
    "ein", "eine", "einen", "einem", "einer", "eines",
    "und", "oder", "aber", "bitte", "ja", "nein", "nicht",
    "in", "im", "an", "am", "auf", "zu", "zum", "zur", "mit", "für", "von",
    "ist", "sind", "bin", "war", "habe", "haben", "hat", "kann", "möchte",
  ]);

  const wordMatches = Array.from(
    trimmed.matchAll(/[A-Za-zÄÖÜäöüß]+(?:-[A-Za-zÄÖÜäöüß]+)*/g)
  );
  if (wordMatches.length === 0) return `${trimmed} (…)`;

  // Pick the most informative word (prefer longer non-stopword near the middle/end)
  let chosen = wordMatches[wordMatches.length - 1];
  let bestScore = -1;

  for (let i = 0; i < wordMatches.length; i++) {
    const m = wordMatches[i];
    const w = m[0];
    const lower = w.toLowerCase();
    const isStop = stopWords.has(lower);
    const score = (isStop ? 0 : 10) + Math.min(w.length, 12) + (i > 0 ? 1 : 0);
    if (score > bestScore) {
      bestScore = score;
      chosen = m;
    }
  }

  const start = chosen.index ?? 0;
  const end = start + chosen[0].length;
  return `${trimmed.slice(0, start)}…${trimmed.slice(end)}`.replace(/\s{2,}/g, " ").trim();
}

export function sanitizePhraseCloze(rawCloze: string | undefined, fullGerman: string): string {
  const normalized = normalizeClozeString(rawCloze || "");
  if (
    normalized &&
    countClozeTokens(normalized) === 1 &&
    normalized.length >= 3 &&
    normalized !== "…"
  ) {
    return normalized;
  }
  return buildFallbackPhraseCloze(fullGerman);
}

/**
 * Generates practical German expressions or a realistic dialogue for a real-life situation,
 * maintaining full context across follow-up instructions, role switches, and "10 More" requests.
 */
export async function executeSituationGeneration(
  ai: GoogleGenAI,
  req: GenerateSituationRequest
): Promise<GenerateSituationResult> {
  const startedAt = Date.now();
  const description = (req.description || "").trim();
  if (!description) {
    throw Object.assign(new Error("Situation description is required"), {
      status: 400,
      code: "INVALID_DESCRIPTION",
    });
  }

  const mode: SituationGenerationMode =
    req.mode === "dialogue" ? "dialogue" : "expressions";
  const requestedCountRaw = Number(req.count ?? 10);
  const count = [5, 10, 20].includes(requestedCountRaw)
    ? requestedCountRaw
    : Math.max(5, Math.min(20, Number.isFinite(requestedCountRaw) ? Math.round(requestedCountRaw) : 10));

  const instruction = (req.instruction || "").trim() || null;
  const currentFocus = (req.currentFocus || "").trim() || null;
  const followUpHistory = Array.isArray(req.followUpHistory)
    ? req.followUpHistory.map((s) => String(s || "").trim()).filter(Boolean).slice(-8)
    : [];
  const existingExpressions = Array.isArray(req.existingGermanExpressions)
    ? req.existingGermanExpressions.map((s) => String(s || "").trim()).filter(Boolean)
    : [];
  const allowAlternatives = isAskingForAlternatives(instruction);

  const systemInstruction = `You are a native German language coach specializing in authentic, real-life spoken German (Alltagssituationen) for Persian-speaking learners living in Germany/Austria/Switzerland.

STRICT QUALITY RULES:
1. Authentic Everyday German:
   - Write natural, idiomatic German that native speakers ACTUALLY say in real life in that exact scenario.
   - Use appropriate register (polite "Sie" in service/formal contexts, casual "du" among friends/informal contexts).
   - NEVER generate stiff, textbook-like, robotic, generic, or overly literal sentences.
2. Accurate Natural Persian Translations:
   - Translate the real communicative meaning into natural, fluent everyday Persian (NOT word-for-word machine translation).
3. Speaker Roles:
   - Identify the speaker's role in Persian in the "role" field whenever two or more roles exist in the situation (e.g., "صندوقدار", "مشتری", "پزشک", "بیمار", "کارمند", "متقاضی").
   - In "dialogue" mode, EVERY line MUST have a clear speaker role and form a natural, coherent back-and-forth conversation while keeping every individual line useful and self-contained enough to save as a flashcard.
4. Short Practical Context Note:
   - Include a concise 1-sentence Persian "contextNote" explaining when/how to use the expression or its tone (polite, direct, common reply, etc.).
5. Context & Follow-Up Continuity:
   - Carefully honor any follow-up instruction, topic focus (e.g., payment issues, complaints), tone shift (more polite / firmer), or speaker role switch (e.g., switching from employee to customer).
   - Return "updatedFocus" as a short Persian label (2–6 words) summarizing the current role/focus.
   - Do NOT repeat previously generated German expressions unless the user explicitly requested alternative formulations for the same intent.
6. Exact Count:
   - Generate EXACTLY the requested number of distinct items.
7. Context-Aware Follow-Up Suggestions ("suggestedFollowUps"):
   - Return 3–4 short, natural Persian follow-up prompts specifically tailored to THIS exact situation and its participants (e.g., switching speaker role, focusing on a realistic next phase, handling a common problem/misunderstanding in THIS scenario, or requesting more polite/casual phrasing).
   - NEVER suggest topics unrelated to this situation (e.g., never mention restaurants or payment issues for a doctor's visit).
   - Do not repeat instructions already listed in PREVIOUS FOLLOW-UP INSTRUCTIONS.`;

  const existingSummary =
    existingExpressions.length > 0
      ? `\nPREVIOUSLY GENERATED GERMAN EXPRESSIONS (${existingExpressions.length} items — DO NOT REPEAT${
          allowAlternatives ? " verbatim; provide genuinely different alternative phrasings" : ""
        }):\n${existingExpressions
          .slice(-60)
          .map((e, i) => `${i + 1}. ${e}`)
          .join("\n")}`
      : "";

  const historySummary =
    followUpHistory.length > 0
      ? `\nPREVIOUS FOLLOW-UP INSTRUCTIONS (chronological):\n${followUpHistory
          .map((h, i) => `${i + 1}. ${h}`)
          .join("\n")}`
      : "";

  const taskLine = instruction
    ? `NEW FOLLOW-UP INSTRUCTION FROM USER (HIGHEST PRIORITY — adapt role, topic, or tone accordingly):\n"${instruction}"`
    : req.isMoreRequest
    ? `USER CLICKED "MORE": Generate ${count} NEW, fresh, non-repetitive expressions continuing the current situation${
        currentFocus ? ` and latest active focus ("${currentFocus}")` : ""
      }. Cover practical sub-cases, reactions, or follow-up moments not yet covered.`
    : `INITIAL GENERATION: Generate ${count} high-value, practical German ${
        mode === "dialogue" ? "dialogue lines forming a realistic conversation" : "independent expressions"
      } for this scenario.`;

  const userPrompt = `REAL-LIFE SITUATION DESCRIPTION (user's original scenario):
"${description}"

GENERATION MODE: ${
    mode === "dialogue"
      ? "Realistic Dialogue (coherent natural conversation with individually selectable lines, alternating speakers clearly via 'role')"
      : "Practical Expressions (independent, directly usable sentences and expressions for this scenario)"
  }
REQUESTED COUNT: ${count} items
${currentFocus ? `CURRENT ACTIVE FOCUS / ROLE: ${currentFocus}` : ""}${historySummary}${existingSummary}

${taskLine}

Return valid JSON matching the schema with EXACTLY ${count} items in "expressions".`;

  const { text, attempts } = await callGeminiWithRetry(ai, {
    model: PRIMARY_MODEL,
    contents: userPrompt,
    config: {
      systemInstruction,
      responseMimeType: "application/json",
      responseSchema: SITUATION_RESPONSE_SCHEMA,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });

  let parsed: any;
  try {
    parsed = JSON.parse(text);
  } catch {
    const cleaned = text.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
    parsed = JSON.parse(cleaned);
  }

  const rawList = Array.isArray(parsed?.expressions) ? parsed.expressions : [];
  const existingSet = new Set(existingExpressions.map(normalizeGermanForDedup));
  const batchSeen = new Set<string>();

  const expressions: GeneratedSituationExpression[] = [];
  for (const item of rawList) {
    const german = typeof item?.german === "string" ? item.german.trim() : "";
    const persian = typeof item?.persian === "string" ? item.persian.trim() : "";
    if (!german || !persian) continue;

    const dedupKey = normalizeGermanForDedup(german);
    if (!dedupKey || batchSeen.has(dedupKey)) continue;
    if (!allowAlternatives && existingSet.has(dedupKey)) continue;

    batchSeen.add(dedupKey);
    expressions.push({
      german,
      persian,
      role: typeof item?.role === "string" && item.role.trim() ? item.role.trim() : null,
      contextNote:
        typeof item?.contextNote === "string" && item.contextNote.trim()
          ? item.contextNote.trim()
          : null,
    });
  }

  if (expressions.length === 0) {
    throw Object.assign(new Error("No usable German expressions were generated. Please try again."), {
      status: 502,
      code: "EMPTY_SITUATION_RESULT",
    });
  }

  const title =
    typeof parsed?.title === "string" && parsed.title.trim()
      ? parsed.title.trim()
      : description.slice(0, 42);

  const updatedFocus =
    typeof parsed?.updatedFocus === "string" && parsed.updatedFocus.trim()
      ? parsed.updatedFocus.trim()
      : instruction
      ? instruction.slice(0, 50)
      : currentFocus;

  const suggestedFollowUps: string[] = Array.isArray(parsed?.suggestedFollowUps)
    ? Array.from(
        new Set<string>(
          (parsed.suggestedFollowUps as unknown[])
            .map((s) => (typeof s === "string" ? s.trim() : ""))
            .filter((s) => s.length >= 6 && s.length <= 120)
        )
      ).slice(0, 4)
    : [];

  return {
    title,
    updatedFocus,
    mode,
    expressions,
    suggestedFollowUps,
    durationMs: Date.now() - startedAt,
    attempts,
  };
}

/**
 * Converts ONLY user-selected expressions into practical phrase FlashcardOutput previews.
 *
 * Strictly adheres to practical phrase flashcard constraints:
 * - Preserves full natural expression verbatim (no 5-8 word rewriting).
 * - Uses the expression itself as the main learning sentence (exampleFull).
 * - Produces a single-blank phrase-appropriate Cloze sentence.
 * - Uses grammar.kind = "other" (never invents Partizip II, plurals, or articles).
 * - Never generates Wortherkunft (etymology = null).
 */
export async function executePhraseFlashcardsGeneration(
  ai: GoogleGenAI,
  req: ConvertExpressionsToFlashcardsRequest
): Promise<ConvertExpressionsToFlashcardsResult> {
  const startedAt = Date.now();
  const inputExpressions = Array.isArray(req.expressions)
    ? req.expressions.filter(
        (e) =>
          e &&
          typeof e.expressionId === "string" &&
          e.expressionId.trim() &&
          typeof e.german === "string" &&
          e.german.trim()
      )
    : [];

  if (inputExpressions.length === 0) {
    throw Object.assign(new Error("At least one selected expression is required"), {
      status: 400,
      code: "NO_EXPRESSIONS_SELECTED",
    });
  }

  const CHUNK_SIZE = 10;
  const allPreviews: ConvertedPhraseFlashcard[] = [];
  let totalAttempts = 0;

  const systemInstruction = `You convert selected everyday German expressions into practical phrase flashcards for a Persian-speaking learner.

MANDATORY RULES FOR PRACTICAL PHRASE FLASHCARDS:
1. NEVER rewrite, shorten, or replace the German expression. Treat the full natural expression itself as the main learning sentence.
2. For each item (matched by "expressionId"):
   - "primaryMeaning": Accurate, natural Persian meaning of the complete expression (keep concise and clear).
   - "secondaryMeaning": Short, natural English equivalent of the expression.
   - "exampleCloze": The EXACT SAME German expression with ONLY ONE key meaningful word (or tight 2-word core phrase) replaced by "…" (single Unicode ellipsis). NEVER use more than one "…". Keep all surrounding words and punctuation identical to the original German expression!
   - "synonym": One natural German alternative way to express the same idea in this real-life situation, or null with "noSynonym": true if no direct alternative fits.
   - "grammarDetails": Optional very short practical register/structure note in Persian (e.g. "محترمانه (Sie) • کاربردی هنگام پرداخت"). NEVER mention irrelevant Partizip II, verb auxiliaries, or noun plurals.
   - "explanation": Short practical Persian usage context (1–2 concise sentences: who says it, when, tone, or typical response).
   - "similarWords": 0–2 closely related practical alternatives/variations with a short Persian difference.
3. Do NOT invent etymology or Wortherkunft.`;

  for (let offset = 0; offset < inputExpressions.length; offset += CHUNK_SIZE) {
    const chunk = inputExpressions.slice(offset, offset + CHUNK_SIZE);

    const prompt = `SITUATION CONTEXT:
Title: ${req.situationTitle || "موقعیت روزمره"}
Description: ${req.situationDescription || "عبارت‌های کاربردی روزمره"}

SELECTED EXPRESSIONS TO CONVERT (${chunk.length} items):
${chunk
  .map(
    (item, idx) =>
      `${idx + 1}. expressionId="${item.expressionId}" | German: "${item.german.trim()}" | Persian: "${(
        item.persian || ""
      ).trim()}"${item.role ? ` | Role: "${item.role}"` : ""}${
        item.contextNote ? ` | Context: "${item.contextNote}"` : ""
      }`
  )
  .join("\n")}

Return JSON with a "cards" array containing one entry per expressionId above.`;

    const { text, attempts } = await callGeminiWithRetry(ai, {
      model: PRIMARY_MODEL,
      contents: prompt,
      config: {
        systemInstruction,
        responseMimeType: "application/json",
        responseSchema: PHRASE_FLASHCARDS_RESPONSE_SCHEMA,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });
    totalAttempts += attempts;

    let parsed: any;
    try {
      parsed = JSON.parse(text);
    } catch {
      const cleaned = text.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
      parsed = JSON.parse(cleaned);
    }

    const generatedList: any[] = Array.isArray(parsed?.cards) ? parsed.cards : [];
    const byId = new Map<string, any>();
    for (const c of generatedList) {
      if (c && typeof c.expressionId === "string") {
        byId.set(c.expressionId.trim(), c);
      }
    }

    for (const input of chunk) {
      const gen = byId.get(input.expressionId) || {};
      const fullGerman = input.german.trim();
      const primaryMeaning =
        typeof gen.primaryMeaning === "string" && gen.primaryMeaning.trim()
          ? gen.primaryMeaning.trim()
          : input.persian.trim() || fullGerman;
      const secondaryMeaning =
        typeof gen.secondaryMeaning === "string" && gen.secondaryMeaning.trim()
          ? gen.secondaryMeaning.trim()
          : null;
      const exampleCloze = sanitizePhraseCloze(gen.exampleCloze, fullGerman);

      const rawSynonym =
        typeof gen.synonym === "string" && gen.synonym.trim()
          ? gen.synonym.trim()
          : null;
      const noSynonym =
        Boolean(gen.noSynonym) ||
        !rawSynonym ||
        rawSynonym.toLowerCase() === fullGerman.toLowerCase();

      const rolePrefix = input.role ? `گوینده: ${input.role}` : "";
      const rawExplanation =
        typeof gen.explanation === "string" && gen.explanation.trim()
          ? gen.explanation.trim()
          : input.contextNote?.trim() ||
            (req.situationTitle
              ? `عبارت کاربردی برای موقعیت «${req.situationTitle}».`
              : "عبارت کاربردی برای مکالمات روزمره آلمانی.");

      const explanation =
        rolePrefix && !rawExplanation.includes(input.role || "")
          ? `${rolePrefix} — ${rawExplanation}`
          : rawExplanation;

      const grammarDetails =
        typeof gen.grammarDetails === "string" && gen.grammarDetails.trim()
          ? gen.grammarDetails.trim()
          : rolePrefix || null;

      const similarWords = Array.isArray(gen.similarWords)
        ? gen.similarWords
            .filter(
              (sw: any) =>
                sw &&
                typeof sw.word === "string" &&
                sw.word.trim() &&
                sw.word.trim().toLowerCase() !== fullGerman.toLowerCase()
            )
            .slice(0, 2)
            .map((sw: any) => ({
              word: sw.word.trim(),
              difference: typeof sw.difference === "string" ? sw.difference.trim() : "",
            }))
        : [];

      const card: FlashcardOutput = {
        term: fullGerman,
        canonicalForm: fullGerman,
        partOfSpeech: "Ausdruck",
        primaryMeaning,
        secondaryMeaning,
        synonym: noSynonym ? null : rawSynonym,
        noSynonym,
        memoryImageUrl: null,
        exampleFull: fullGerman,
        exampleCloze,
        exampleTranslation: primaryMeaning,
        grammar: {
          kind: "other",
          details: grammarDetails,
        },
        similarWords,
        explanation,
        etymology: null, // NEVER auto-generate Wortherkunft
        nuance: null,
      };

      allPreviews.push({
        expressionId: input.expressionId,
        role: input.role || null,
        card,
      });
    }
  }

  return {
    previews: allPreviews,
    durationMs: Date.now() - startedAt,
    attempts: totalAttempts,
  };
}
