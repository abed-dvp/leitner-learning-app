import fs from "fs";
import path from "path";
import { GoogleGenAI } from "@google/genai";

export interface MemoryImageGenerationParams {
  cardId?: string;
  term: string;
  canonicalForm?: string;
  partOfSpeech?: string;
  gender?: string | null;
  article?: string | null;
  primaryMeaning: string;
  exampleFull?: string;
}

export type DetectedGender = "der" | "die" | "das" | null;

/**
 * Determines whether the word is a German noun and resolves its grammatical gender (der / die / das).
 */
export function resolveGrammaticalGender(params: {
  term: string;
  canonicalForm?: string;
  partOfSpeech?: string;
  gender?: string | null;
  article?: string | null;
}): { isNoun: boolean; gender: DetectedGender } {
  const pos = (params.partOfSpeech || "").trim().toLowerCase();
  const rawGender = (params.gender || "").trim().toLowerCase();
  const rawArticle = (params.article || "").trim().toLowerCase();
  const canonical = (params.canonicalForm || "").trim();
  const term = params.term.trim();

  // Explicit article or gender detection
  if (rawArticle === "der" || rawGender === "m" || rawGender === "maskulin" || rawGender === "masculine") {
    return { isNoun: true, gender: "der" };
  }
  if (rawArticle === "die" || rawGender === "f" || rawGender === "feminin" || rawGender === "feminine") {
    return { isNoun: true, gender: "die" };
  }
  if (rawArticle === "das" || rawGender === "n" || rawGender === "neutral" || rawGender === "neuter") {
    return { isNoun: true, gender: "das" };
  }

  // Canonical form prefix matching
  if (/^der\s+/i.test(canonical) || /^der\s+/i.test(term)) {
    return { isNoun: true, gender: "der" };
  }
  if (/^die\s+/i.test(canonical) || /^die\s+/i.test(term)) {
    return { isNoun: true, gender: "die" };
  }
  if (/^das\s+/i.test(canonical) || /^das\s+/i.test(term)) {
    return { isNoun: true, gender: "das" };
  }

  const isNounPos =
    pos.includes("noun") ||
    pos.includes("nomen") ||
    pos.includes("substantiv") ||
    pos === "اسم";

  // If marked as noun but article missing, try typical German noun capitalization
  if (isNounPos) {
    return { isNoun: true, gender: null };
  }

  return { isNoun: false, gender: null };
}

/**
 * Builds the visual memory prompt adhering strictly to the user's specification.
 */
export function buildMemoryImagePrompt(params: MemoryImageGenerationParams): {
  prompt: string;
  isNoun: boolean;
  gender: DetectedGender;
} {
  const { isNoun, gender } = resolveGrammaticalGender(params);
  const wordDisplay = params.canonicalForm || params.term;
  const meaning = params.primaryMeaning;
  const example = params.exampleFull ? `\nExample sentence context: "${params.exampleFull}"` : "";

  let promptBody = "";

  if (isNoun && gender === "der") {
    // MASCULINE — der
    promptBody = `
==================================================
# VISUAL GENDER SYSTEM: MASCULINE — der
==================================================
- German word: "${wordDisplay}" (masculine noun, article: der)
- Persian meaning: "${meaning}"${example}

## IMPORTANT PRIORITY (PRIMARY SUBJECT):
- The German word "${wordDisplay}" and especially the situation/action in its example sentence are the PRIMARY subject of the image.
- The image must clearly and directly represent the meaning, action, situation, or context described by the sentence.
- Do NOT create a generic gender-themed image or symbolic artwork.
- The scene should look like a real-life photograph that naturally illustrates the example sentence in everyday life.
- The viewer should be able to understand the example sentence directly from the image.

## SUBTLE MASCULINE VISUAL CUE:
- Include a bald adult male as a subtle visual cue for the masculine gender when appropriate to the context.
- NEVER let the male character become the main concept of the image unless the vocabulary itself refers to a man.
- The bald male should look like a normal real human being with a naturally athletic or muscular physique.
- Avoid superhero proportions, fantasy aesthetics, exaggerated muscles, heroic poses, dramatic character design, or unrealistic anatomy.
- Natural human proportions, realistic facial features, realistic clothing, and believable everyday posture.
- Do NOT use animal heads, fantasy characters, mythical creatures, or animal facial features.

## COLOR THEME:
- Dominant color palette: LIGHT BLUE.
- Use a soft, modern, clearly visible natural light-blue color palette (e.g. in natural ambient light, clothing, walls, or environment).
- The overall scene should carry a recognizable light-blue visual atmosphere.
- Do NOT use green as a dominant color.
- Do NOT use a blue-green palette.

## SCENE, REALISM & COMPOSITION:
- Style: PHOTOREALISTIC / REAL-LIFE PHOTOGRAPHY OF AN EVERYDAY MOMENT (NOT anime, NOT cartoon, NOT illustration, NOT voxel, NOT 3D game graphics).
- Realistic lighting, natural human skin texture, realistic materials, and believable environments.
- Exactly ONE clear scene / one single shot with simple, uncluttered composition communicating the vocabulary meaning at a glance.
- Do NOT add text, labels, typography, captions, multiple scenes, extra characters, or unrelated objects.
`;
  } else if (isNoun && gender === "die") {
    // FEMININE — die
    promptBody = `
==================================================
# VISUAL GENDER SYSTEM: FEMININE — die
==================================================
- German word: "${wordDisplay}" (feminine noun, article: die)
- Persian meaning: "${meaning}"${example}

## FIXED VISUAL IDENTITY (FEMININE):
- Main recurring character: a young blonde woman.
- Attractive but natural appearance.
- Keep her overall visual identity consistent across different feminine images.
- Style: PHOTOREALISTIC / REALISTIC.
- NOT anime.

## COLOR THEME:
- Dominant color: PINK.
- Use a clearly noticeable pink visual theme.
- The pink theme may appear in lighting, environment, clothing, or supporting scene elements.

## SCENE AND INTERACTION:
- The character must be clearly visible and visually prominent.
- Exactly ONE single scene / one single shot.
- The blonde woman must DIRECTLY INTERACT with the meaning of the word "${wordDisplay}" (${meaning}).
- For example: directly smelling, holding, using, or interacting with a clearly recognizable, large, and visually obvious object representing "${wordDisplay}".
- The object representing "${wordDisplay}" must be large and visually obvious.
- The interaction must make the meaning understandable without any written explanation.
- The overall image should have a clear pink visual theme.
`;
  } else if (isNoun && gender === "das") {
    // NEUTER — das
    promptBody = `
==================================================
# VISUAL GENDER SYSTEM: NEUTER — das
==================================================
- German word: "${wordDisplay}" (neuter noun, article: das)
- Persian meaning: "${meaning}"${example}

## FIXED VISUAL IDENTITY (NEUTER):
- Main recurring character: a fictional dark bat-inspired superhero.
- The character should have a recognizable masked, bat-inspired appearance.
- Do NOT use or reproduce an existing copyrighted superhero character. Do NOT depict Batman or another existing copyrighted character. Create an original bat-inspired fictional character.
- Only this main character should be present as the recurring gender character.
- Style: VOXEL / BLOCKY 3D GAME STYLE.
- The character and environment should have a clearly blocky, voxel-based appearance.
- NOT photorealistic.

## COLOR THEME:
- Dominant colors: BLACK, GRAY and neutral colors.

## SCENE AND INTERACTION:
- Exactly ONE single scene / one single shot.
- The original bat-inspired superhero must DIRECTLY INTERACT with the meaning of the word "${wordDisplay}" (${meaning}).
- For example: directly driving, operating, examining, using, or interacting with a clearly recognizable blocky object representing "${wordDisplay}".
- The object representing "${wordDisplay}" must be large and immediately recognizable.
- The interaction must make the meaning understandable without any written explanation.
- The overall visual theme should use black, gray and neutral colors.
`;
  } else if (isNoun) {
    // Noun where gender was not specified: determine correct gender before generating
    promptBody = `
==================================================
# VISUAL GENDER SYSTEM: GERMAN NOUN
==================================================
- German word: "${wordDisplay}"
- Persian meaning: "${meaning}"${example}
- If the article is missing, determine the correct grammatical gender before generating the image:

* If MASCULINE (der):
  - Main character: Very muscular adult human male with a completely bald human male head (NO animal head/features).
  - Style: PHOTOREALISTIC / CINEMATIC REALISM (NOT anime, NOT cartoon).
  - Dominant color: LIGHT BLUE (specifically light blue, NOT green, NOT blue-green).
  - Direct interaction with "${wordDisplay}" (${meaning}).

* If FEMININE (die):
  - Main character: Young blonde woman, attractive but natural.
  - Style: PHOTOREALISTIC / REALISTIC (NOT anime).
  - Dominant color: PINK.
  - Direct interaction with "${wordDisplay}" (${meaning}).

* If NEUTER (das):
  - Main character: Original dark bat-inspired fictional superhero (NOT copyrighted Batman).
  - Style: VOXEL / BLOCKY 3D GAME STYLE (NOT photorealistic).
  - Dominant colors: BLACK, GRAY and neutral colors.
  - Direct interaction with "${wordDisplay}" (${meaning}).
`;
  } else {
    // Non-nouns such as verbs and adjectives
    promptBody = `
==================================================
# VISUAL MEMORY SYSTEM: NON-NOUN (${params.partOfSpeech || "vocabulary"})
==================================================
- German word: "${wordDisplay}"
- Part of speech: ${params.partOfSpeech || "vocabulary"}
- Persian meaning: "${meaning}"${example}

## RULES FOR NON-NOUNS:
- Generate an image based primarily on the meaning of the word "${wordDisplay}" (${meaning}).
- Do NOT invent a grammatical gender system.
- Do NOT force a noun gender character onto non-nouns unless the input is actually a noun.
- The action, emotion, or concept representing "${meaning}" must be immediately understandable at a glance.
- High quality, sharp, clearly composed, visually memorable.
`;
  }

  const prompt = `You create visual memory images to help learners remember German vocabulary, especially the grammatical gender of German nouns.

# GOAL
The goal is to create a strong visual association between:
1. the meaning of the German word
2. its grammatical gender: der / die / das

For German nouns, the character, visual style and dominant color act as a consistent memory code for the grammatical gender.
The image must make the meaning of the word immediately understandable while also making its gender visually memorable.

# INPUT
- German word: "${wordDisplay}"
- Article: ${params.article || (gender ? gender : "determine if noun")}
- Grammatical gender: ${gender || (isNoun ? "noun" : "non-noun")}
- Persian meaning: "${meaning}"
${example ? `- Example sentence: "${params.exampleFull}"` : ""}

${promptBody.trim()}

# CORE SCENE RULE
- The image must NOT simply place the recurring character next to the vocabulary object.
- The character must DIRECTLY INTERACT with the meaning of the word.
- The interaction should make the meaning understandable without any written explanation (e.g., Tisch → building or using a table; Blume → smelling or holding a flower; Auto → driving a car; Buch → reading a book; Tür → opening a door; Apfel → eating an apple; Bett → sleeping on a bed; Fahrrad → riding a bicycle).
- Choose the most natural and visually understandable interaction for the specific vocabulary item. The action must be obvious within a few seconds.

# WORD MEANING PRIORITY
The vocabulary meaning is the highest priority. The object, person, animal, action or concept represented by the word must:
- be immediately recognizable
- be one of the main elements of the image
- be large enough to see clearly
- be visually distinct
- not be hidden behind the recurring character
- not be obscured by the environment
Do not sacrifice word recognition merely to create an artistic scene.

# COMPOSITION
Every generated image must have:
- exactly one scene / one shot
- exactly one main idea
- one clear action
- one main vocabulary concept
- relatively simple background
- minimal visual clutter
- NO collage, NO multiple panels, NO split screen, NO sequence of events, NO multiple unrelated actions
- 16:9 landscape composition suitable inside a language-learning flashcard.

# CHARACTER CONSISTENCY & COLOR MEMORY SYSTEM
- MASCULINE / der:
  → bald adult male with naturally athletic/muscular physique as a subtle visual cue (NO superhero proportions, NO exaggerated muscles, NO animal head/features)
  → PHOTOREALISTIC / REAL-LIFE EVERYDAY PHOTOGRAPH (NOT fantasy, NOT anime, NOT cartoon, NOT illustration, NOT voxel)
  → LIGHT BLUE subtle visual palette (specifically light blue, do NOT use green, do NOT use blue-green)
  → The vocabulary meaning and example sentence are the PRIMARY subject; the male cue is strictly secondary unless vocabulary refers to a man
- FEMININE / die:
  → blonde woman
  → PHOTOREALISTIC / REALISTIC (NOT anime)
  → PINK visual theme
- NEUTER / das:
  → original dark bat-inspired fictional superhero (do NOT depict Batman)
  → VOXEL / BLOCKY 3D GAME STYLE
  → BLACK, GRAY and neutral visual theme

Do not mix styles between genders. der MUST NOT be anime. die MUST NOT be anime. das MUST NOT become photorealistic.

# TEXT IN IMAGE
- NO text: NO explanatory text, NO sentences, NO captions, NO labels, NO UI elements, NO watermark, NO logo, NO unnecessary typography.
- Do NOT place the German vocabulary word inside the image unless explicitly requested. The visual itself must communicate the meaning.

# QUALITY & FINAL PRIORITY ORDER
1. PRIMARY SUBJECT: The meaning of the German word and the situation/action described in the example sentence.
2. Natural, realistic environment appropriate to that everyday situation (educational photograph quality).
3. Subtle grammatical gender visual cue (e.g. bald male for der) only as a secondary element when relevant.
4. Realistic human proportions, realistic facial features, natural clothing, and believable lighting.
5. Simple, clear, and immediately understandable composition (ONE clear scene, uncluttered).
6. Absolutely NO animal heads, fantasy characters, superheroes, exaggerated poses, or text/labels.

The viewer should be able to understand the example sentence directly from the image itself.`;

  return { prompt: prompt.trim(), isNoun, gender };
}

// Directory where generated memory images are persisted on disk
export const MEMORY_IMAGES_DIR = path.join(process.cwd(), "data", "memory-images");

// Ensure memory images directory exists
if (!fs.existsSync(MEMORY_IMAGES_DIR)) {
  try {
    fs.mkdirSync(MEMORY_IMAGES_DIR, { recursive: true });
  } catch (err) {
    console.warn("[MemoryImage] Could not create memory images directory:", err);
  }
}

// Feature flag to temporarily disable AI image generation and eliminate API costs.
// Keep existing implementation intact for possible future reactivation.
export const AI_IMAGE_GENERATION_ENABLED = false;
export const AI_IMAGE_GENERATION_DISABLED_MESSAGE =
  "AI image generation is temporarily disabled.";

/**
 * Generates and saves a memory image for a flashcard using the Gemini image model.
 */
export async function generateAndSaveMemoryImage(
  ai: GoogleGenAI,
  params: MemoryImageGenerationParams
): Promise<{
  success: boolean;
  imageUrl: string;
  detectedGender?: DetectedGender;
  error?: string;
}> {
  if (!AI_IMAGE_GENERATION_ENABLED) {
    return {
      success: false,
      imageUrl: "",
      error: AI_IMAGE_GENERATION_DISABLED_MESSAGE,
    };
  }

  const { prompt, gender } = buildMemoryImagePrompt(params);

  // Model selection: prefer gemini-3.1-flash-lite-image, fallback to gemini-3.1-flash-image
  const modelsToTry = ["gemini-3.1-flash-lite-image", "gemini-3.1-flash-image"];
  let lastError: any = null;

  for (const model of modelsToTry) {
    try {
      console.log(`[MemoryImage] Calling ${model} for "${params.term}"...`);
      const response = await ai.models.generateContent({
        model,
        contents: {
          parts: [
            {
              text: prompt,
            },
          ],
        },
        config: {
          imageConfig: {
            aspectRatio: "16:9",
          },
        },
      });

      // Find the image part in response candidates
      let imageBase64: string | null = null;
      let mimeType = "image/png";

      const parts = response.candidates?.[0]?.content?.parts || [];
      for (const part of parts) {
        if (part.inlineData && part.inlineData.data) {
          imageBase64 = part.inlineData.data;
          mimeType = part.inlineData.mimeType || "image/png";
          break;
        }
      }

      if (!imageBase64) {
        throw new Error("No image data returned from image generation model.");
      }

      // Save image to persistent server directory
      const safeId = (params.cardId || "card").replace(/[^a-zA-Z0-9_-]/g, "");
      const ext = mimeType.includes("jpeg") || mimeType.includes("jpg") ? "jpg" : "png";
      const filename = `mem_${safeId}_${Date.now()}.${ext}`;
      const filePath = path.join(MEMORY_IMAGES_DIR, filename);

      fs.writeFileSync(filePath, Buffer.from(imageBase64, "base64"));
      console.log(`[MemoryImage] Successfully saved image to ${filePath}`);

      const imageUrl = `/api/memory-images/${filename}`;
      return {
        success: true,
        imageUrl,
        detectedGender: gender,
      };
    } catch (err: any) {
      console.warn(`[MemoryImage] Model ${model} failed:`, err?.message || err);
      lastError = err;
    }
  }

  // If all models failed, check for quota/paid key errors and return user-friendly message
  const errStr = (lastError?.message || "").toLowerCase();
  const statusCode = lastError?.status || lastError?.error?.code;
  let friendlyMsg = "تولید تصویر با خطا مواجه شد. لطفاً دوباره تلاش کنید.";
  if (
    statusCode === 402 ||
    errStr.includes("prepayment") ||
    errStr.includes("depleted") ||
    errStr.includes("credits")
  ) {
    friendlyMsg =
      "اعتبار پرداختی پروژه گوگل (Prepayment credits) تمام شده است. لطفاً در بخش Billing کنسول Google Cloud / AI Studio اعتبار حساب خود را شارژ فرمایید.";
  } else if (
    statusCode === 429 ||
    errStr.includes("quota") ||
    errStr.includes("resource_exhausted")
  ) {
    friendlyMsg =
      "سهمیه استفاده از مدل تصویرساز برای کلید فعلی به اتمام رسیده است یا نیاز به فعال‌سازی کلید پرداخت دارد.";
  } else if (errStr.includes("permission") || errStr.includes("api_key")) {
    friendlyMsg = "دسترسی به سرویس تولید تصویر با کلید فعلی امکان‌پذیر نیست.";
  }

  return {
    success: false,
    imageUrl: "",
    error: friendlyMsg,
  };
}
