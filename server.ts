import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";
import { getAudioBase64, getAllAudioBase64 } from "google-tts-api";
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";
import dotenv from "dotenv";
import {
  executeResilientGeneration,
  executeResilientRevision,
  executeSectionGeneration,
  generationMetrics,
  PRIMARY_MODEL,
} from "./server/geminiPipeline";
import { runPipelineSimulation } from "./server/pipelineSimulator";
import { extractVocabularyFromImage } from "./server/vocabularyExtractor";
import {
  executeSituationGeneration,
  executePhraseFlashcardsGeneration,
} from "./server/situationPipeline";
import {
  AI_IMAGE_GENERATION_ENABLED,
  AI_IMAGE_GENERATION_DISABLED_MESSAGE,
  generateAndSaveMemoryImage,
  MEMORY_IMAGES_DIR,
} from "./server/memoryImageGenerator";
import { ensureEdgeTTSConfigured, synthesizePersianSpeech } from "./server/edgeTtsClient";
import { synthesizeResilientGoogleTranslateTTS } from "./server/resilientGoogleTts";
import { normalizeTTSLanguage } from "./src/utils/cardLanguage";

dotenv.config();

let aiClient: GoogleGenAI | null = null;

function getAIClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured in server environment.");
  }
  if (!aiClient) {
    aiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return aiClient;
}

/**
 * Synthesizes speech using free Google Translate TTS (google-tts-api).
 */
async function synthesizeGoogleTranslateTTS(text: string, lang = "de", slow = false): Promise<string> {
  const cleanLang = lang.startsWith("fa") ? "fa" : lang.split("-")[0];
  const isSlow = Boolean(slow);

  try {
    if (text.length <= 200) {
      return await getAudioBase64(text, {
        lang: cleanLang,
        slow: isSlow,
        host: "https://translate.google.com",
        timeout: 8000,
      });
    } else {
      const parts = await getAllAudioBase64(text, {
        lang: cleanLang,
        slow: isSlow,
        host: "https://translate.google.com",
        timeout: 12000,
      });
      return Buffer.concat(parts.map((p) => Buffer.from(p.base64, "base64"))).toString("base64");
    }
  } catch (err1) {
    // Retry without explicit host parameter
    try {
      if (text.length <= 200) {
        return await getAudioBase64(text, {
          lang: cleanLang,
          slow: isSlow,
          timeout: 8000,
        });
      } else {
        const parts = await getAllAudioBase64(text, {
          lang: cleanLang,
          slow: isSlow,
          timeout: 12000,
        });
        return Buffer.concat(parts.map((p) => Buffer.from(p.base64, "base64"))).toString("base64");
      }
    } catch (err2) {
      throw err1;
    }
  }
}

async function startServer() {
  ensureEdgeTTSConfigured();
  // Support CLI argument --port <port> or PORT env var, ensuring server binds to port 3000
  const portArgIdx = process.argv.indexOf("--port");
  const cliPort =
    portArgIdx !== -1 && process.argv[portArgIdx + 1]
      ? parseInt(process.argv[portArgIdx + 1], 10)
      : null;
  const rawPort = cliPort || (process.env.PORT ? parseInt(process.env.PORT, 10) : 3000);
  // Port 8080 is reserved for nginx reverse proxy; dev server must listen on 3000
  const PORT = rawPort === 8080 ? 3000 : rawPort;

  const app = express();
  app.use(express.json({ limit: "15mb" }));

  // API Health Check
  app.get("/api/health", (_req, res) => {
    res.json({
      status: "ok",
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  // Generation Diagnostics Endpoint (development / monitoring)
  app.get("/api/diagnostics/generation", (_req, res) => {
    res.json({
      success: true,
      metrics: generationMetrics,
    });
  });

  // Pipeline Simulation & Verification Endpoint
  app.post("/api/diagnostics/test-pipeline", async (req, res) => {
    try {
      const { testType, term = "Engpass" } = req.body || {};
      if (!testType) {
        res.status(400).json({ error: "testType is required" });
        return;
      }
      const ai = getAIClient();
      const simResult = await runPipelineSimulation(ai, testType, term);
      res.json({
        success: true,
        simulation: simResult,
      });
    } catch (err: any) {
      console.error("[Diagnostics] Simulation error:", err);
      res.status(500).json({
        success: false,
        error: err?.message || "Simulation failed",
      });
    }
  });

  // Text-to-Speech Endpoint (Google Translate for German, Microsoft Edge Neural TTS for Persian)
  app.post("/api/tts", async (req, res) => {
    try {
      const { text, language = "de", slow = false } = req.body || {};

      const cleanText = typeof text === "string" ? text.trim() : "";
      if (!cleanText) {
        res.status(400).json({ success: false, error: "Text is required for TTS synthesis" });
        return;
      }

      const cleanLang = normalizeTTSLanguage(
        typeof language === "string" ? language : "de",
        cleanText
      );

      const isSlow = Boolean(slow);

      // Persian audio: Free Microsoft Edge Neural TTS with persistent connection pool & fallback voice
      if (cleanLang === "fa") {
        try {
          const result = await synthesizePersianSpeech(cleanText);
          res.json({
            success: true,
            audioContent: result.base64,
            mimeType: "audio/mpeg",
            language: "fa",
            voice: result.voice,
          });
          return;
        } catch (edgeErr: any) {
          console.error("[TTS] Edge Neural TTS error for Persian:", edgeErr?.message || edgeErr);
          res.status(502).json({
            success: false,
            error: "Persian Microsoft Edge Neural TTS synthesis failed",
            detail: edgeErr?.message || String(edgeErr),
            code: edgeErr?.code || (edgeErr?.statusCode ? `HTTP ${edgeErr.statusCode}` : undefined),
          });
          return;
        }
      }

      // German ("de") & English ("en"): Free Google Translate TTS (resilient Translate integration with legacy fallback)
      let audioBase64: string;
      try {
        audioBase64 = await synthesizeResilientGoogleTranslateTTS(cleanText, cleanLang, isSlow);
      } catch (gtErr: any) {
        console.warn(`[TTS] Resilient Google Translate error (${cleanLang}), falling back to legacy getAudioBase64:`, gtErr?.message || gtErr);
        try {
          audioBase64 = await synthesizeGoogleTranslateTTS(cleanText, cleanLang, isSlow);
        } catch (legacyErr: any) {
          console.error(`[TTS] Google Translate TTS failed completely (${cleanLang}):`, legacyErr?.message || legacyErr);
          res.status(502).json({
            success: false,
            error: `${cleanLang === "en" ? "English" : "German"} Google Translate TTS synthesis failed`,
          });
          return;
        }
      }

      res.json({
        success: true,
        audioContent: audioBase64,
        mimeType: "audio/mpeg",
        language: cleanLang,
        slow: isSlow,
      });
    } catch (err: any) {
      console.warn("[TTS] TTS synthesis error:", err?.message || err);
      res.status(502).json({
        success: false,
        error: "TTS synthesis failed",
      });
    }
  });

  // Generate Flashcard Endpoint
  app.post("/api/gemini/generate", async (req, res) => {
    try {
      const { term } = req.body || {};

      if (!term || typeof term !== "string" || !term.trim()) {
        res.status(400).json({ success: false, error: "Word or term is required" });
        return;
      }

      const ai = getAIClient();
      const result = await executeResilientGeneration(ai, req.body);

      res.json({
        success: true,
        data: result.data,
        operationId: result.operationId,
        attempts: result.attempts,
        repaired: result.repaired,
        repairType: result.repairType,
        durationMs: result.durationMs,
      });
    } catch (error: any) {
      console.error("[Server:Gemini] Generation failed:", error);
      const status =
        typeof error?.status === "number" && error.status >= 400 && error.status < 600
          ? error.status
          : 500;

      res.status(status).json({
        success: false,
        status,
        code: error?.code || "GENERATION_FAILED",
        category: error?.category || "TRANSIENT_API",
        error: error?.message || "Failed to generate flashcard",
      });
    }
  });

  // Revise Flashcard with Natural Language Instruction
  app.post("/api/gemini/revise", async (req, res) => {
    try {
      const { currentCard, instruction } = req.body || {};

      if (!currentCard || !instruction) {
        res.status(400).json({
          success: false,
          error: "Current card and revision instruction are required",
        });
        return;
      }

      const ai = getAIClient();
      const result = await executeResilientRevision(ai, req.body);

      res.json({
        success: true,
        data: result.data,
        operationId: result.operationId,
        attempts: result.attempts,
        repaired: result.repaired,
        durationMs: result.durationMs,
      });
    } catch (error: any) {
      console.error("[Server:Gemini] Revision failed:", error);
      const status =
        typeof error?.status === "number" && error.status >= 400 && error.status < 600
          ? error.status
          : 500;

      res.status(status).json({
        success: false,
        status,
        code: error?.code || "REVISION_FAILED",
        category: error?.category || "TRANSIENT_API",
        error: error?.message || "Failed to revise flashcard",
      });
    }
  });

  // Generate Single Missing Back Section Endpoint (Explicit User Action Only)
  app.post("/api/gemini/generate-section", async (req, res) => {
    try {
      const { sectionKey, card } = req.body || {};

      if (!sectionKey || typeof sectionKey !== "string" || !card || typeof card !== "object") {
        res.status(400).json({
          success: false,
          code: "INVALID_REQUEST",
          error: "sectionKey and card are required",
        });
        return;
      }

      const ai = getAIClient();
      const result = await executeSectionGeneration(ai, req.body);

      res.json({
        success: true,
        sectionKey: result.sectionKey,
        patch: result.patch,
        operationId: result.operationId,
        attempts: result.attempts,
        durationMs: result.durationMs,
      });
    } catch (error: any) {
      console.error("[Server:Gemini] Section generation failed:", error);
      const status =
        typeof error?.status === "number" && error.status >= 400 && error.status < 600
          ? error.status
          : 500;

      res.status(status).json({
        success: false,
        status,
        code: error?.code || "SECTION_GENERATION_FAILED",
        category: error?.category || "TRANSIENT_API",
        error: error?.message || "Failed to generate section",
      });
    }
  });

  // Real-Life Situations: Generate Practical Expressions or Realistic Dialogue
  app.post("/api/gemini/situations/generate", async (req, res) => {
    try {
      const { description } = req.body || {};
      if (!description || typeof description !== "string" || !description.trim()) {
        res.status(400).json({
          success: false,
          code: "INVALID_DESCRIPTION",
          error: "Situation description is required",
        });
        return;
      }

      const ai = getAIClient();
      const result = await executeSituationGeneration(ai, req.body);

      res.json({
        success: true,
        data: result,
      });
    } catch (error: any) {
      console.error("[Server:Situations] Generation failed:", error);
      const status =
        typeof error?.status === "number" && error.status >= 400 && error.status < 600
          ? error.status
          : 500;

      res.status(status).json({
        success: false,
        status,
        code: error?.code || "SITUATION_GENERATION_FAILED",
        error: error?.message || "Failed to generate situation expressions",
      });
    }
  });

  // Real-Life Situations: Convert ONLY Selected Expressions into Practical Phrase Flashcard Previews
  app.post("/api/gemini/situations/to-flashcards", async (req, res) => {
    try {
      const { expressions } = req.body || {};
      if (!Array.isArray(expressions) || expressions.length === 0) {
        res.status(400).json({
          success: false,
          code: "NO_EXPRESSIONS_SELECTED",
          error: "At least one selected expression is required",
        });
        return;
      }

      const ai = getAIClient();
      const result = await executePhraseFlashcardsGeneration(ai, req.body);

      res.json({
        success: true,
        data: result,
      });
    } catch (error: any) {
      console.error("[Server:Situations] Phrase flashcard conversion failed:", error);
      const status =
        typeof error?.status === "number" && error.status >= 400 && error.status < 600
          ? error.status
          : 500;

      res.status(status).json({
        success: false,
        status,
        code: error?.code || "PHRASE_CONVERSION_FAILED",
        error: error?.message || "Failed to prepare phrase flashcards",
      });
    }
  });

  // Extract Vocabulary from Image Endpoint (Single vision OCR request)
  app.post("/api/gemini/extract-image", async (req, res) => {
    try {
      const { imageBase64, mimeType = "image/jpeg" } = req.body || {};

      if (!imageBase64 || typeof imageBase64 !== "string") {
        res.status(400).json({
          success: false,
          error: "Image data (base64) is required",
        });
        return;
      }

      const ai = getAIClient();
      const result = await extractVocabularyFromImage(ai, imageBase64, mimeType);

      if (!result.success) {
        res.status(500).json({
          success: false,
          error: result.error || "Failed to extract vocabulary from image",
        });
        return;
      }

      res.json({
        success: true,
        terms: result.terms,
      });
    } catch (error: any) {
      console.error("[Server:Gemini] Image vocabulary extraction failed:", error);
      res.status(500).json({
        success: false,
        error: error?.message || "Failed to process image",
      });
    }
  });

  // Serve persistent memory images statically
  app.use(
    "/api/memory-images",
    express.static(MEMORY_IMAGES_DIR, {
      maxAge: "30d",
      immutable: true,
    })
  );

  // Generate Memory Image for Flashcard (Explicit User Trigger Only)
  app.post("/api/gemini/generate-memory-image", async (req, res) => {
    if (!AI_IMAGE_GENERATION_ENABLED) {
      res.status(503).json({
        success: false,
        disabled: true,
        error: AI_IMAGE_GENERATION_DISABLED_MESSAGE,
      });
      return;
    }

    try {
      const {
        cardId,
        term,
        canonicalForm,
        partOfSpeech,
        gender,
        article,
        primaryMeaning,
        exampleFull,
      } = req.body || {};

      if (!term || typeof term !== "string" || !term.trim()) {
        res.status(400).json({ success: false, error: "واژه یا کلمه آلمانی الزامی است." });
        return;
      }

      if (!primaryMeaning || typeof primaryMeaning !== "string" || !primaryMeaning.trim()) {
        res.status(400).json({ success: false, error: "معنی فارسی واژه الزامی است." });
        return;
      }

      const ai = getAIClient();
      const result = await generateAndSaveMemoryImage(ai, {
        cardId,
        term,
        canonicalForm,
        partOfSpeech,
        gender,
        article,
        primaryMeaning,
        exampleFull,
      });

      if (!result.success) {
        res.status(500).json({
          success: false,
          error: result.error || "خطا در تولید تصویر یادسپار",
        });
        return;
      }

      res.json({
        success: true,
        imageUrl: result.imageUrl,
        detectedGender: result.detectedGender,
      });
    } catch (error: any) {
      console.error("[Server:Gemini] Memory image generation endpoint failed:", error);
      res.status(500).json({
        success: false,
        error: error?.message || "خطا در برقراری ارتباط با مدل تصویرساز",
      });
    }
  });

  // Vite middleware in dev or static serving in prod
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});

