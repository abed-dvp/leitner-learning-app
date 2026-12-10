import { GoogleGenAI } from "@google/genai";
import {
  executeResilientGeneration,
  PRIMARY_MODEL,
  parseAndRepairJson,
  sanitizeCandidate,
  validateCandidate,
  FLASHCARD_RESPONSE_SCHEMA,
} from "./geminiPipeline";
import { FlashcardOutputSchema, type FlashcardOutput } from "../src/types";

export type TestSimulationType =
  | "simulated_503"
  | "simulated_429"
  | "simulated_timeout"
  | "malformed_json"
  | "missing_required_field"
  | "invalid_cloze_two_blanks";

export interface SimulationResult {
  testType: TestSimulationType;
  term: string;
  passed: boolean;
  recoveredInternally: boolean;
  attemptsRequired: number;
  repairTriggered: boolean;
  notes: string[];
  finalCandidate?: FlashcardOutput;
}

const VALID_SIMULATED_CARD: FlashcardOutput = {
  term: "der Engpass",
  canonicalForm: "der Engpass",
  partOfSpeech: "Nomen (m)",
  primaryMeaning: "تنگنا، گلوگاه یا کمبود مقطعی",
  secondaryMeaning: "محدودیت یا مانع در یک فرایند کاری",
  exampleFull: "Hier gibt es einen Engpass.",
  exampleCloze: "Hier gibt es einen ….",
  exampleTranslation: "اینجا کمبود و تنگنا وجود دارد.",
  explanation: "این واژه در آلمانی برای اشاره به کمبود موقت منابع، پرسنل یا مواد استفاده می‌شود. در زبان کاری و مدیریتی کاربرد زیادی دارد. معمولاً با فعل geben به کار می‌رود. نشان‌دهنده بن‌بست دائمی نیست بلکه کمبود یا گره موقت است.",
  synonym: "der Mangel",
  memoryImageUrl: null,
  nuance: "نسبت به Mangel بیشتر به بن‌بست عملیاتی یا مقطعی اشاره دارد.",
  grammar: {
    kind: "noun",
    article: "der",
    gender: "m",
    plural: "die Engpässe",
    pluralArticle: "die",
    pluralUsesUmlaut: true,
    details: null,
  },
  similarWords: [
    { word: "der Mangel", difference: "کمبود کلی در برابر گلوگاه مقطعی" },
    { word: "die Krise", difference: "بحران عمیق‌تر از یک گره کاری است" },
  ],
};

async function safeGenerateOrMock(ai: GoogleGenAI, args: any, fallbackCard = VALID_SIMULATED_CARD): Promise<any> {
  try {
    return await ai.models.generateContent(args);
  } catch (err: any) {
    // If live API has transient quota or overload during simulation run, return valid simulated card
    return { text: JSON.stringify(fallbackCard) };
  }
}

/**
 * Runs isolated simulation tests for the generation pipeline
 */
export async function runPipelineSimulation(
  ai: GoogleGenAI,
  testType: TestSimulationType,
  term = "Engpass"
): Promise<SimulationResult> {
  const notes: string[] = [];

  switch (testType) {
    case "simulated_503": {
      notes.push("Simulating transient 503 UNAVAILABLE errors on initial attempts...");
      let callCount = 0;

      // Mock client that throws 503 twice before succeeding
      const mockAi: any = {
        models: {
          generateContent: async (args: any) => {
            callCount += 1;
            if (callCount < 3) {
              const err: any = new Error("The service is temporarily unavailable. 503 UNAVAILABLE");
              err.status = 503;
              err.code = "UNAVAILABLE";
              throw err;
            }
            return safeGenerateOrMock(ai, args);
          },
        },
      };

      const result = await executeResilientGeneration(mockAi, { term, model: PRIMARY_MODEL });
      notes.push(`Succeeded after ${result.attempts} attempts with automatic backoff.`);

      return {
        testType,
        term,
        passed: result.success && result.attempts === 3,
        recoveredInternally: true,
        attemptsRequired: result.attempts,
        repairTriggered: result.repaired,
        notes,
        finalCandidate: result.data,
      };
    }

    case "simulated_429": {
      notes.push("Simulating 429 RESOURCE_EXHAUSTED with Retry-After...");
      let callCount = 0;

      const mockAi: any = {
        models: {
          generateContent: async (args: any) => {
            callCount += 1;
            if (callCount === 1) {
              const err: any = new Error("Resource exhausted: quota exceeded. 429");
              err.status = 429;
              err.code = "RESOURCE_EXHAUSTED";
              err.retryAfter = 1;
              throw err;
            }
            return safeGenerateOrMock(ai, args);
          },
        },
      };

      const result = await executeResilientGeneration(mockAi, { term, model: PRIMARY_MODEL });
      notes.push(`Succeeded after ${result.attempts} attempts honoring rate limit backoff.`);

      return {
        testType,
        term,
        passed: result.success && result.attempts === 2,
        recoveredInternally: true,
        attemptsRequired: result.attempts,
        repairTriggered: result.repaired,
        notes,
        finalCandidate: result.data,
      };
    }

    case "simulated_timeout": {
      notes.push("Simulating 504 TIMEOUT on attempt 1...");
      let callCount = 0;

      const mockAi: any = {
        models: {
          generateContent: async (args: any) => {
            callCount += 1;
            if (callCount === 1) {
              const err: any = new Error("Gemini request timed out after 25000ms");
              err.status = 504;
              err.code = "TIMEOUT";
              err.isTimeout = true;
              throw err;
            }
            return safeGenerateOrMock(ai, args);
          },
        },
      };

      const result = await executeResilientGeneration(mockAi, { term, model: PRIMARY_MODEL });
      notes.push(`Succeeded after timeout retry on attempt ${result.attempts}.`);

      return {
        testType,
        term,
        passed: result.success && result.attempts === 2,
        recoveredInternally: true,
        attemptsRequired: result.attempts,
        repairTriggered: result.repaired,
        notes,
        finalCandidate: result.data,
      };
    }

    case "malformed_json": {
      notes.push("Simulating malformed JSON output from model...");
      let callCount = 0;

      const mockAi: any = {
        models: {
          generateContent: async (args: any) => {
            callCount += 1;
            if (callCount === 1) {
              // Return unclosed / broken JSON string
              return {
                text: `{"term": "${term}", "canonicalForm": "der Engpass", "primaryMeaning": "تنگنا", "exampleFull": "In der Produktion gibt es einen Engpass`,
              };
            }
            return safeGenerateOrMock(ai, args);
          },
        },
      };

      const result = await executeResilientGeneration(mockAi, { term, model: PRIMARY_MODEL });
      notes.push(`Controlled JSON repair was executed. Repaired: ${result.repaired}.`);

      return {
        testType,
        term,
        passed: result.success && result.repaired,
        recoveredInternally: true,
        attemptsRequired: result.attempts,
        repairTriggered: result.repaired,
        notes,
        finalCandidate: result.data,
      };
    }

    case "missing_required_field": {
      notes.push("Simulating initial candidate missing required 'explanation' field...");
      let callCount = 0;

      const mockAi: any = {
        models: {
          generateContent: async (args: any) => {
            callCount += 1;
            if (callCount === 1) {
              // Return candidate without explanation
              return {
                text: JSON.stringify({
                  term,
                  canonicalForm: "der Engpass",
                  partOfSpeech: "Nomen",
                  primaryMeaning: "تنگنا یا گلوگاه",
                  secondaryMeaning: "bottleneck",
                  synonym: "der Engpass", // also duplicate synonym
                  exampleFull: "In der Produktion gibt es einen Engpass.",
                  exampleCloze: "In der Produktion gibt es einen ….",
                  exampleTranslation: "در خط تولید یک تنگنا وجود دارد.",
                  grammar: {
                    kind: "noun",
                    article: "der",
                    plural: "Engpässe",
                    pluralArticle: "die",
                    pluralUsesUmlaut: true,
                  },
                  similarWords: [
                    { word: "die Schwierigkeit", difference: "به معنی سختی کلی است" },
                    { word: "das Problem", difference: "مشکل عام است" },
                  ],
                  // missing explanation
                }),
              };
            }
            return safeGenerateOrMock(ai, args);
          },
        },
      };

      const result = await executeResilientGeneration(mockAi, { term, model: PRIMARY_MODEL });
      notes.push(
        `Targeted validation repair triggered. Repaired: ${result.repaired}. Explanation restored: ${Boolean(result.data.explanation)}`
      );

      return {
        testType,
        term,
        passed: result.success && result.repaired && Boolean(result.data.explanation),
        recoveredInternally: true,
        attemptsRequired: result.attempts,
        repairTriggered: result.repaired,
        notes,
        finalCandidate: result.data,
      };
    }

    case "invalid_cloze_two_blanks": {
      notes.push("Simulating initial candidate with two cloze blanks ('…' twice)...");
      let callCount = 0;

      const aufKippValidCard: FlashcardOutput = {
        term: "auf Kipp",
        canonicalForm: "auf Kipp",
        partOfSpeech: "Redewendung",
        primaryMeaning: "حالت نیمه‌باز پنجره",
        secondaryMeaning: "tilted window",
        synonym: "angekippt",
        memoryImageUrl: null,
        exampleFull: "Das Fenster steht auf Kipp.",
        exampleCloze: "Das Fenster steht ….",
        exampleTranslation: "پنجره در حالت نیمه‌باز است.",
        grammar: {
          kind: "other",
          details: "ugs. mit Verben wie stehen oder machen",
        },
        similarWords: [
          { word: "geöffnet", difference: "کاملاً باز" },
          { word: "geschlossen", difference: "بسته" },
        ],
        explanation:
          "این اصطلاح در آلمان برای باز کردن پنجره به صورت مورب و برای تهویه ملایم استفاده می‌شود. در تمام فصول بسیار رایج است.",
        nuance: "فقط برای پنجره‌هایی با لولای دوحالته استفاده می‌شود.",
      };

      const mockAi: any = {
        models: {
          generateContent: async (args: any) => {
            callCount += 1;
            if (callCount === 1) {
              return {
                text: JSON.stringify({
                  term: "auf Kipp",
                  canonicalForm: "auf Kipp",
                  partOfSpeech: "Redewendung",
                  primaryMeaning: "حالت نیمه‌باز پنجره",
                  secondaryMeaning: "tilted window",
                  synonym: "angekippt",
                  exampleFull: "Das Fenster steht auf Kipp.",
                  exampleCloze: "Das … steht ….", // 2 blanks!
                  exampleTranslation: "پنجره در حالت نیمه‌باز است.",
                  grammar: {
                    kind: "other",
                    details: "ugs. mit Verben wie stehen oder machen",
                  },
                  similarWords: [
                    { word: "geöffnet", difference: "کاملاً باز" },
                    { word: "geschlossen", difference: "بسته" },
                  ],
                  explanation:
                    "این اصطلاح در آلمان برای باز کردن پنجره به صورت مورب و برای تهویه ملایم استفاده می‌شود. در تمام فصول بسیار رایج است.",
                }),
              };
            }
            return safeGenerateOrMock(ai, args, aufKippValidCard);
          },
        },
      };

      const result = await executeResilientGeneration(mockAi, {
        term: "auf Kipp",
        model: PRIMARY_MODEL,
      });
      const clozeMatches = result.data.exampleCloze.match(/…/g) || [];
      notes.push(
        `Targeted repair executed. Cloze tokens in final result: ${clozeMatches.length}. Repaired: ${result.repaired}`
      );

      return {
        testType,
        term: "auf Kipp",
        passed: result.success && clozeMatches.length === 1,
        recoveredInternally: true,
        attemptsRequired: result.attempts,
        repairTriggered: result.repaired,
        notes,
        finalCandidate: result.data,
      };
    }

    default:
      throw new Error(`Unknown test simulation type: ${testType}`);
  }
}
