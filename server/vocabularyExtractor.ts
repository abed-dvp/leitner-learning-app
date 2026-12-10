import { GoogleGenAI, Type, ThinkingLevel } from "@google/genai";
import { FLASHCARD_MODEL } from "./geminiPipeline";

export interface ExtractImageResult {
  success: boolean;
  terms: string[];
  error?: string;
}

const EXTRACT_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    terms: {
      type: Type.ARRAY,
      items: {
        type: Type.STRING,
      },
      description: "List of normalized German vocabulary terms, nouns with articles, infinitives, and collocations.",
    },
  },
  required: ["terms"],
};

/**
 * Extracts German vocabulary candidates from an image using Gemini Vision in a single call.
 */
export async function extractVocabularyFromImage(
  ai: GoogleGenAI,
  imageBase64: string,
  mimeType: string = "image/jpeg"
): Promise<ExtractImageResult> {
  const cleanData = imageBase64.replace(/^data:[^;]+;base64,/, "").trim();
  if (!cleanData) {
    return { success: false, terms: [], error: "No image data provided" };
  }

  const cleanMime = mimeType.toLowerCase().includes("png")
    ? "image/png"
    : mimeType.toLowerCase().includes("webp")
    ? "image/webp"
    : "image/jpeg";

  const prompt = `
You are an expert German language tutor and optical character recognition (OCR) assistant.
Examine this image (book page, flashcard, textbook, document, whiteboard, or study notes).

TASK:
Identify and extract all unique, useful German vocabulary words, nouns, verbs, adjectives, and collocations/idioms visible in the German text.

EXTRACTION & NORMALIZATION GUIDELINES:
1. Extract useful German vocabulary (A1 to C1 levels).
2. For Nouns: ALWAYS include the nominative article when identifiable ("der", "die", or "das"). Example: "der Engpass", "die Herausforderung", "das Phänomen".
3. For Verbs: Prefer the infinitive form (e.g. "schwören", "entgegenkommen", "auswandern", "sich freuen", "vorbereiten").
4. For Multi-word Expressions / Idioms: Keep meaningful collocations together (e.g. "infrage kommen", "jdm. die Daumen drücken", "Wert legen auf").
5. Cleanliness: Remove bullet points, numbers, line numbers, quotation marks, and punctuation.
6. Deduplication: Remove exact duplicates (case-insensitive).
7. Return ONLY a JSON object containing the "terms" array of strings.

If no German text is visible in the image, return {"terms": []}.
`;

  try {
    const response = await ai.models.generateContent({
      model: FLASHCARD_MODEL,
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: cleanMime,
              data: cleanData,
            },
          },
          {
            text: prompt,
          },
        ],
      },
      config: {
        responseMimeType: "application/json",
        responseSchema: EXTRACT_RESPONSE_SCHEMA,
        temperature: 0.1,
        thinkingConfig: {
          thinkingLevel: ThinkingLevel.MINIMAL,
        },
      },
    });

    const rawText = response.text?.trim() || "";
    if (!rawText) {
      return { success: true, terms: [] };
    }

    try {
      const parsed = JSON.parse(rawText);
      const rawTerms: any[] = Array.isArray(parsed?.terms) ? parsed.terms : [];
      
      const seen = new Set<string>();
      const cleanTerms: string[] = [];

      for (const t of rawTerms) {
        if (typeof t === "string") {
          const trimmed = t.trim().replace(/^[•\-\d.)]+\s*/, "").replace(/[.,:;!?«»"()]/g, "").trim();
          if (trimmed.length >= 2) {
            const lower = trimmed.toLowerCase();
            if (!seen.has(lower)) {
              seen.add(lower);
              cleanTerms.push(trimmed);
            }
          }
        }
      }

      return {
        success: true,
        terms: cleanTerms,
      };
    } catch (parseErr) {
      console.warn("[Server:VisionExtract] Failed to parse JSON response:", rawText);
      return { success: true, terms: [] };
    }
  } catch (err: any) {
    console.error("[Server:VisionExtract] Gemini vision extraction error:", err);
    return {
      success: false,
      terms: [],
      error: err?.message || "Failed to extract vocabulary from image",
    };
  }
}
