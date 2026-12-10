import {
  FlashcardOutputSchema,
  type Flashcard,
  type FlashcardOutput,
  type FlashcardOutputLanguage,
} from "../types";
import { settingsRepo } from "../repositories";
import {
  validateFlashcardSemantics,
  normalizeClozeString,
  isSimplerExampleInstruction,
  validateSimplerExampleSentence,
} from "../utils/flashcardValidator";
import type {
  GeneratableBackSectionKey,
  SectionGenerationPatch,
} from "../utils/backSectionRegistry";
import {
  getOutputLanguagePromptName,
  resolveCardOutputLanguage,
  resolveGlobalOutputLanguage,
} from "../utils/cardLanguage";

export interface TechnicalErrorDetails {
  status: number;
  code: string;
  message: string;
  attempt?: number;
  category?: string;
}

export class GeminiGenerationError extends Error {
  public details: TechnicalErrorDetails;
  public isTemporary: boolean;

  constructor(message: string, details: TechnicalErrorDetails, isTemporary: boolean) {
    super(message);
    this.name = "GeminiGenerationError";
    this.details = details;
    this.isTemporary = isTemporary;
  }
}

export interface UserFacingError {
  type: "overload" | "offline" | "invalid_term" | "general";
  title: string;
  message: string;
}

function getActiveUiLang(): "fa" | "en" | "de" {
  if (typeof document !== "undefined") {
    const docLang = document.documentElement.getAttribute("lang");
    if (docLang === "en" || docLang === "de" || docLang === "fa") {
      return docLang;
    }
  }
  return "fa";
}

export function getUserFacingErrorMessage(err: any): UserFacingError {
  const uiLang = getActiveUiLang();
  const isFa = uiLang === "fa";
  const isDe = uiLang === "de";

  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return {
      type: "offline",
      title: isFa
        ? "عدم اتصال به اینترنت"
        : isDe
        ? "Keine Internetverbindung"
        : "No Internet Connection",
      message: isFa
        ? "ارتباط با اینترنت یا سرویس قطع شده است. لطفاً اتصال اینترنت خود را بررسی کنید."
        : isDe
        ? "Die Verbindung zum Internet oder Dienst wurde unterbrochen. Bitte prüfen Sie Ihre Verbindung."
        : "Connection to the internet or service was lost. Please check your connection.",
    };
  }

  const code = (err?.details?.code || err?.code || "").toString().toUpperCase();
  const status = Number(err?.details?.status || err?.status || 0);
  const category = (err?.details?.category || err?.category || "").toString().toUpperCase();
  const rawMsg = `${err?.details?.message || err?.message || ""}`.toLowerCase();

  if (
    status === 429 ||
    code === "RESOURCE_EXHAUSTED" ||
    rawMsg.includes("resource_exhausted") ||
    rawMsg.includes("quota") ||
    rawMsg.includes("rate limit")
  ) {
    return {
      type: "overload",
      title: isFa
        ? "محدودیت سقف ترافیک هوش مصنوعی"
        : isDe
        ? "KI-Anfragelimit erreicht"
        : "AI Rate Limit Reached",
      message: isFa
        ? "سقف مجاز درخواست‌های هوش مصنوعی موقتاً تکمیل شده است. سیستم به‌طور خودکار مدل پشتیبان را فعال می‌کند؛ لطفاً چند لحظه بعد مجدداً دکمه تلاش مجدد را بزنید."
        : isDe
        ? "Das temporäre Anfragelimit wurde erreicht. Bitte versuchen Sie es in wenigen Augenblicken erneut."
        : "The AI request limit was temporarily reached. Please wait a moment and tap Retry.",
    };
  }

  if (
    code === "SERVER_HTML_FALLBACK" ||
    rawMsg.includes("server_html_fallback") ||
    rawMsg.includes("unexpected token") ||
    rawMsg.includes("is not valid json")
  ) {
    return {
      type: "overload",
      title: isFa
        ? "خطای موقت در ارتباط با سرور"
        : isDe
        ? "Temporärer Serverfehler"
        : "Temporary Server Error",
      message: isFa
        ? "پاسخ سرور با تداخل موقت مواجه شد. لطفاً دکمه تلاش مجدد را لمس فرمایید."
        : isDe
        ? "Die Serverantwort wurde vorübergehend unterbrochen. Bitte versuchen Sie es erneut."
        : "The server response was temporarily interrupted. Please tap Retry.",
    };
  }

  if (
    code === "OFFLINE" ||
    rawMsg.includes("offline") ||
    rawMsg.includes("fetch_error") ||
    rawMsg.includes("failed to fetch") ||
    rawMsg.includes("networkerror")
  ) {
    return {
      type: "offline",
      title: isFa
        ? "عدم دسترسی به اینترنت"
        : isDe
        ? "Keine Internetverbindung"
        : "No Internet Access",
      message: isFa
        ? "ارتباط با اینترنت یا سرویس قطع شده است. لطفاً اتصال اینترنت خود را بررسی کنید."
        : isDe
        ? "Die Verbindung zum Internet oder Dienst wurde unterbrochen. Bitte prüfen Sie Ihre Verbindung."
        : "Connection to the internet or service was lost. Please check your connection.",
    };
  }

  if (status === 400 || code === "INVALID_TERM" || rawMsg.includes("word or term is required")) {
    return {
      type: "invalid_term",
      title: isFa
        ? "واژه نامعتبر"
        : isDe
        ? "Ungültiger Begriff"
        : "Invalid Term",
      message: isFa
        ? "واژه وارد شده نامعتبر است یا امکان تولید فلشکارت برای آن وجود ندارد."
        : isDe
        ? "Der eingegebene Begriff ist ungültig oder kann nicht verarbeitet werden."
        : "The entered word or phrase is invalid or cannot be turned into a flashcard.",
    };
  }

  if (
    status === 503 ||
    status === 429 ||
    status === 504 ||
    code === "UNAVAILABLE" ||
    code === "RESOURCE_EXHAUSTED" ||
    code === "TIMEOUT" ||
    category === "TRANSIENT_API" ||
    category === "TIMEOUT" ||
    rawMsg.includes("high demand") ||
    rawMsg.includes("overloaded") ||
    rawMsg.includes("spikes in demand") ||
    rawMsg.includes("rate limit")
  ) {
    return {
      type: "overload",
      title: isFa
        ? "ترافیک بالای سرویس"
        : isDe
        ? "Hohe Auslastung"
        : "High Service Demand",
      message: isFa
        ? "سرویس هوش مصنوعی موقتاً با بار ترافیکی بالا مواجه است. لطفاً چند لحظه بعد مجدداً تلاش کنید."
        : isDe
        ? "Der KI-Dienst ist vorübergehend stark ausgelastet. Bitte versuchen Sie es gleich erneut."
        : "The AI service is experiencing high demand right now. Please try again in a moment.",
    };
  }

  return {
    type: "general",
    title: isFa
      ? "خطا در تولید فلشکارت"
      : isDe
      ? "Fehler beim Erstellen der Karte"
      : "Flashcard Generation Failed",
    message: isFa
      ? "تولید فلشکارت با خطا مواجه شد. لطفاً کمی بعد دوباره امتحان کنید."
      : isDe
      ? "Beim Erstellen der Lernkarte ist ein Fehler aufgetreten. Bitte versuchen Sie es erneut."
      : "Unable to generate the flashcard right now. Please try again shortly.",
  };
}

export const PRIMARY_GEMINI_MODEL = "gemini-3.5-flash-lite";

export function isTemporaryError(status: number, message: string, code?: string): boolean {
  if (status === 503 || status === 429 || status === 502 || status === 504 || status === 500) {
    return true;
  }
  const combined = `${message} ${code || ""}`.toLowerCase();
  return (
    combined.includes("503") ||
    combined.includes("unavailable") ||
    combined.includes("high demand") ||
    combined.includes("overloaded") ||
    combined.includes("spikes in demand") ||
    combined.includes("resource_exhausted") ||
    combined.includes("rate limit") ||
    combined.includes("quota") ||
    combined.includes("too many requests") ||
    combined.includes("try again later") ||
    combined.includes("econnreset") ||
    combined.includes("etimedout") ||
    combined.includes("timeout") ||
    combined.includes("fetch failed") ||
    combined.includes("failed to fetch") ||
    combined.includes("networkerror") ||
    combined.includes("fetch_error") ||
    combined.includes("server_html_fallback") ||
    combined.includes("unexpected token") ||
    combined.includes("is not valid json") ||
    combined.includes("<!doctype") ||
    combined.includes("syntaxerror") ||
    combined.includes("temporarily")
  );
}

function parseErrorPayload(
  errorBody: any,
  responseStatus: number
): { status: number; code: string; message: string; category?: string } {
  let status = responseStatus;
  let code = errorBody?.code || (responseStatus === 503 ? "UNAVAILABLE" : "ERROR");
  let message = errorBody?.error || errorBody?.message || "Unknown error occurred";
  const category = errorBody?.category;

  if (typeof message === "string" && message.trim().startsWith("{")) {
    try {
      const parsed = JSON.parse(message);
      if (parsed.code) status = Number(parsed.code) || status;
      if (parsed.status) code = parsed.status;
      if (parsed.message) message = parsed.message;
    } catch {
      // ignore
    }
  }

  return { status, code, message, category };
}

export class GeminiService {
  /**
   * Internal helper to execute a single generation request to the server with a specific model
   */
  private static async executeGenerateRequest(
    payload: Record<string, any>,
    model: string
  ): Promise<FlashcardOutput> {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      throw new GeminiGenerationError(
        "ارتباط با اینترنت قطع شده است.",
        {
          status: 0,
          code: "OFFLINE",
          message: "اتصال اینترنت در دسترس نیست.",
        },
        false
      );
    }

    const controller = new AbortController();
    // Allow up to 65 seconds for server-side retries & validation repair to complete
    const timeoutId = setTimeout(() => controller.abort(), 65000);

    try {
      const response = await fetch("/api/gemini/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, model }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      const contentType = response.headers.get("content-type") || "";

      if (!response.ok) {
        let errorBody: any = {};
        if (contentType.includes("application/json")) {
          errorBody = await response.json().catch(() => ({}));
        } else {
          const text = await response.text().catch(() => "");
          errorBody = {
            error: text.slice(0, 300) || `HTTP error ${response.status}`,
            code: "HTTP_ERROR",
          };
        }
        const details = parseErrorPayload(errorBody, response.status);
        const temporary = isTemporaryError(details.status, details.message, details.code);
        throw new GeminiGenerationError("Flashcard generation failed", details, temporary);
      }

      if (!contentType.includes("application/json")) {
        const text = await response.text().catch(() => "");
        const isHtml = text.trim().startsWith("<") || contentType.includes("text/html");
        const details = {
          status: isHtml ? 503 : response.status,
          code: isHtml ? "SERVER_HTML_FALLBACK" : "INVALID_CONTENT_TYPE",
          message: isHtml
            ? "پاسخ سرور در قالب HTML دریافت شد (ترافیک یا خطای موقت سرور)."
            : `Expected JSON response but received ${contentType}`,
        };
        throw new GeminiGenerationError("Flashcard generation failed", details, true);
      }

      let json: any;
      try {
        json = await response.json();
      } catch (jsonErr: any) {
        const details = {
          status: 503,
          code: "SERVER_HTML_FALLBACK",
          message: jsonErr?.message || "Failed to parse JSON response",
        };
        throw new GeminiGenerationError("Flashcard generation failed", details, true);
      }

      if (!json.success || !json.data) {
        const details = {
          status: response.status,
          code: "INVALID_PAYLOAD",
          message: json.error || "Empty or unsuccessful response from AI service",
        };
        throw new GeminiGenerationError("Invalid flashcard data received", details, false);
      }

      // Validate with Zod
      const parsed = FlashcardOutputSchema.safeParse(json.data);
      if (!parsed.success) {
        console.error("[Gemini API] Zod Schema Validation Error:", parsed.error);
        const details = {
          status: 200,
          code: "SCHEMA_VALIDATION_ERROR",
          message: "Parsed JSON did not match FlashcardOutputSchema",
        };
        throw new GeminiGenerationError("Flashcard data schema mismatch", details, false);
      }

      const candidate = {
        ...parsed.data,
        exampleCloze: normalizeClozeString(parsed.data.exampleCloze),
      };

      const semanticCheck = validateFlashcardSemantics(candidate);
      if (!semanticCheck.isValid) {
        console.warn("[Gemini API] Semantic validation warnings:", semanticCheck.errors);
      }

      return candidate;
    } catch (err: any) {
      clearTimeout(timeoutId);
      if (err instanceof GeminiGenerationError) {
        throw err;
      }

      const isOffline = typeof navigator !== "undefined" && !navigator.onLine;
      if (isOffline) {
        throw new GeminiGenerationError(
          "ارتباط با اینترنت قطع شده است.",
          {
            status: 0,
            code: "OFFLINE",
            message: "اتصال اینترنت در دسترس نیست.",
          },
          false
        );
      }

      const isAbort = err?.name === "AbortError";
      const message = isAbort
        ? "Request timed out after 65 seconds"
        : err?.message || "Network error";
      const status = isAbort ? 504 : 0;
      const code = isAbort ? "TIMEOUT" : "FETCH_ERROR";
      const details = { status, code, message };
      const temporary = isTemporaryError(status, message, code);
      throw new GeminiGenerationError("Network error", details, temporary);
    }
  }

  /**
   * Generates a new structured flashcard from a term.
   * Uses gemini-3.5-flash-lite via the resilient backend pipeline.
   * Defaults to the global flashcard output language setting unless an explicit override is passed
   * (e.g. when regenerating an existing card in its own stored language).
   */
  static async generateFlashcard(
    term: string,
    customInstructions?: string,
    outputLanguageOverride?: FlashcardOutputLanguage
  ): Promise<FlashcardOutput> {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      throw new GeminiGenerationError(
        "اتصال اینترنت در دسترس نیست. برای ساخت یا اصلاح فلشکارت به اینترنت نیاز دارید.",
        {
          status: 0,
          code: "OFFLINE",
          message: "اتصال اینترنت در دسترس نیست. برای ساخت یا اصلاح فلشکارت به اینترنت نیاز دارید.",
        },
        false
      );
    }

    const settings = await settingsRepo.get();
    const targetOutputLanguage: FlashcardOutputLanguage =
      outputLanguageOverride || resolveGlobalOutputLanguage(settings);
    const payload = {
      term,
      outputLanguage: targetOutputLanguage,
      learningLanguage: settings.languages.learningLanguage === "de" ? "German" : settings.languages.learningLanguage,
      explanationLanguage: getOutputLanguagePromptName(targetOutputLanguage),
      secondaryTranslationLanguage:
        targetOutputLanguage === "en"
          ? ""
          : settings.languages.secondaryTranslationLanguage === "en"
          ? "English"
          : settings.languages.secondaryTranslationLanguage,
      customInstructions,
    };

    const result = await this.executeGenerateRequest(payload, PRIMARY_GEMINI_MODEL);
    return {
      ...result,
      outputLanguage: targetOutputLanguage,
      secondaryMeaning: targetOutputLanguage === "en" ? null : result.secondaryMeaning ?? null,
    };
  }

  /**
   * Internal helper to execute a single revision request to the server with a specific model
   */
  private static async executeReviseRequest(
    payload: Record<string, any>,
    model: string
  ): Promise<FlashcardOutput> {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      throw new GeminiGenerationError(
        "اتصال اینترنت در دسترس نیست. برای ساخت یا اصلاح فلشکارت به اینترنت نیاز دارید.",
        {
          status: 0,
          code: "OFFLINE",
          message: "اتصال اینترنت در دسترس نیست. برای ساخت یا اصلاح فلشکارت به اینترنت نیاز دارید.",
        },
        false
      );
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 35000);

    try {
      const response = await fetch("/api/gemini/revise", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, model }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      const contentType = response.headers.get("content-type") || "";

      if (!response.ok) {
        let errorData: any = {};
        if (contentType.includes("application/json")) {
          errorData = await response.json().catch(() => ({}));
        } else {
          const text = await response.text().catch(() => "");
          errorData = {
            error: text.slice(0, 300) || `HTTP error ${response.status}`,
            code: "HTTP_ERROR",
          };
        }
        const details = parseErrorPayload(errorData, response.status);
        const temporary = isTemporaryError(details.status, details.message, details.code);
        throw new GeminiGenerationError("Failed to revise flashcard", details, temporary);
      }

      if (!contentType.includes("application/json")) {
        const text = await response.text().catch(() => "");
        const isHtml = text.trim().startsWith("<") || contentType.includes("text/html");
        const details = {
          status: isHtml ? 503 : response.status,
          code: isHtml ? "SERVER_HTML_FALLBACK" : "INVALID_CONTENT_TYPE",
          message: isHtml
            ? "پاسخ سرور در قالب HTML دریافت شد (ترافیک یا خطای موقت سرور)."
            : `Expected JSON response but received ${contentType}`,
        };
        throw new GeminiGenerationError("Failed to revise flashcard", details, true);
      }

      let json: any;
      try {
        json = await response.json();
      } catch (jsonErr: any) {
        const details = {
          status: 503,
          code: "SERVER_HTML_FALLBACK",
          message: jsonErr?.message || "Failed to parse JSON response",
        };
        throw new GeminiGenerationError("Failed to revise flashcard", details, true);
      }

      if (!json.success || !json.data) {
        const details = {
          status: response.status,
          code: "INVALID_PAYLOAD",
          message: json.error || "Invalid response from AI server",
        };
        throw new GeminiGenerationError("Invalid flashcard revision data", details, false);
      }

      const parsed = FlashcardOutputSchema.safeParse(json.data);
      if (!parsed.success) {
        console.error("[Gemini API] Zod Schema Validation Error on revision:", parsed.error);
        const details = {
          status: 200,
          code: "SCHEMA_VALIDATION_ERROR",
          message: "Revised JSON did not match FlashcardOutputSchema",
        };
        throw new GeminiGenerationError("Revision schema mismatch", details, false);
      }

      const candidate = {
        ...parsed.data,
        exampleCloze: normalizeClozeString(parsed.data.exampleCloze),
      };

      const semanticCheck = validateFlashcardSemantics(candidate);
      if (!semanticCheck.isValid) {
        console.warn("[Gemini API] Revision semantic validation warnings:", semanticCheck.errors);
      }

      if (isSimplerExampleInstruction(payload.instruction)) {
        const simplerCheck = validateSimplerExampleSentence(candidate.exampleFull, payload.currentCard);
        if (!simplerCheck.isValid) {
          console.warn("[Gemini API] Simpler example validation warnings:", simplerCheck.errors);
        }
      }

      return candidate;
    } catch (err: any) {
      clearTimeout(timeoutId);
      if (err instanceof GeminiGenerationError) {
        throw err;
      }

      const isOffline = typeof navigator !== "undefined" && !navigator.onLine;
      if (isOffline) {
        throw new GeminiGenerationError(
          "اتصال اینترنت در دسترس نیست. برای ساخت یا اصلاح فلشکارت به اینترنت نیاز دارید.",
          {
            status: 0,
            code: "OFFLINE",
            message: "اتصال اینترنت در دسترس نیست. برای ساخت یا اصلاح فلشکارت به اینترنت نیاز دارید.",
          },
          false
        );
      }

      const isAbort = err?.name === "AbortError";
      const message = isAbort ? "Request timed out after 35 seconds" : err?.message || "Network error";
      const status = isAbort ? 504 : 0;
      const code = isAbort ? "TIMEOUT" : "FETCH_ERROR";
      const details = { status, code, message };
      const temporary = isTemporaryError(status, message, code);
      throw new GeminiGenerationError("Network error", details, temporary);
    }
  }

  /**
   * Revises a structured flashcard based on natural language user feedback.
   * ALWAYS defaults to the card's own stored output language rather than the global setting.
   */
  static async reviseFlashcard(
    currentCard: Flashcard | FlashcardOutput,
    instruction: string,
    customInstructions?: string
  ): Promise<FlashcardOutput> {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      throw new GeminiGenerationError(
        "اتصال اینترنت در دسترس نیست. برای ساخت یا اصلاح فلشکارت به اینترنت نیاز دارید.",
        {
          status: 0,
          code: "OFFLINE",
          message: "اتصال اینترنت در دسترس نیست. برای ساخت یا اصلاح فلشکارت به اینترنت نیاز دارید.",
        },
        false
      );
    }

    const settings = await settingsRepo.get();
    const cardOutputLanguage = resolveCardOutputLanguage(currentCard);
    const payload = {
      currentCard,
      instruction,
      outputLanguage: cardOutputLanguage,
      learningLanguage: settings.languages.learningLanguage === "de" ? "German" : settings.languages.learningLanguage,
      explanationLanguage: getOutputLanguagePromptName(cardOutputLanguage),
      secondaryTranslationLanguage:
        cardOutputLanguage === "en"
          ? ""
          : settings.languages.secondaryTranslationLanguage === "en"
          ? "English"
          : settings.languages.secondaryTranslationLanguage,
      customInstructions,
    };

    const result = await this.executeReviseRequest(payload, PRIMARY_GEMINI_MODEL);
    return {
      ...result,
      outputLanguage: cardOutputLanguage,
      secondaryMeaning: cardOutputLanguage === "en" ? null : result.secondaryMeaning ?? null,
    };
  }

  /**
   * Extracts unique German vocabulary candidates from an image using single-call Gemini Vision.
   */
  static async extractVocabularyFromImage(
    imageBase64: string,
    mimeType: string = "image/jpeg"
  ): Promise<string[]> {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      throw new GeminiGenerationError(
        "اتصال اینترنت در دسترس نیست. برای استخراج واژگان از تصویر به اینترنت نیاز دارید.",
        {
          status: 0,
          code: "OFFLINE",
          message: "اتصال اینترنت در دسترس نیست.",
        },
        false
      );
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 40000);

    try {
      const response = await fetch("/api/gemini/extract-image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageBase64, mimeType }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        const details = parseErrorPayload(errorData, response.status);
        const temporary = isTemporaryError(details.status, details.message, details.code);
        throw new GeminiGenerationError("Failed to extract vocabulary from image", details, temporary);
      }

      const json = await response.json();
      if (!json.success || !Array.isArray(json.terms)) {
        throw new GeminiGenerationError(
          "Invalid response from vocabulary extractor",
          { status: 500, code: "INVALID_RESPONSE", message: "Failed to extract terms" },
          false
        );
      }

      return json.terms;
    } catch (err: any) {
      clearTimeout(timeoutId);
      if (err instanceof GeminiGenerationError) {
        throw err;
      }
      const isAbort = err?.name === "AbortError";
      const message = isAbort
        ? "استخراج واژگان از تصویر زمان‌بر شد. لطفاً تصویر کم‌حجم‌تری انتخاب کنید."
        : err?.message || "خطا در استخراج از تصویر";
      const status = isAbort ? 504 : 0;
      const code = isAbort ? "TIMEOUT" : "FETCH_ERROR";
      const details = { status, code, message };
      const temporary = isTemporaryError(status, message, code);
      throw new GeminiGenerationError(message, details, temporary);
    }
  }

  /**
   * Generates ONLY a single missing Back Section on explicit user request.
   * Never overwrites unrelated fields; returns a narrow SectionGenerationPatch.
   */
  static async generateMissingSection(
    sectionKey: GeneratableBackSectionKey,
    card: Flashcard | FlashcardOutput,
    customInstructions?: string
  ): Promise<SectionGenerationPatch> {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      throw new GeminiGenerationError(
        "اتصال اینترنت در دسترس نیست. برای تولید محتوای این بخش به اینترنت نیاز دارید.",
        {
          status: 0,
          code: "OFFLINE",
          message: "اتصال اینترنت در دسترس نیست.",
        },
        false
      );
    }

    const settings = await settingsRepo.get();
    const cardOutputLanguage = resolveCardOutputLanguage(card);
    const payload = {
      sectionKey,
      outputLanguage: cardOutputLanguage,
      card: {
        outputLanguage: cardOutputLanguage,
        explanationLanguage: "explanationLanguage" in card ? card.explanationLanguage : cardOutputLanguage,
        term: card.term,
        canonicalForm: card.canonicalForm,
        partOfSpeech: card.partOfSpeech,
        primaryMeaning: card.primaryMeaning,
        secondaryMeaning: card.secondaryMeaning ?? null,
        synonym: card.synonym ?? null,
        exampleFull: card.exampleFull,
        exampleCloze: card.exampleCloze,
        exampleTranslation: card.exampleTranslation,
        transformedExample: card.transformedExample ?? null,
        transformedExampleTranslation: card.transformedExampleTranslation ?? null,
        grammar: card.grammar,
        explanation: card.explanation,
        etymology: card.etymology ?? null,
      },
      learningLanguage:
        settings.languages.learningLanguage === "de"
          ? "German"
          : settings.languages.learningLanguage,
      explanationLanguage: getOutputLanguagePromptName(cardOutputLanguage),
      secondaryTranslationLanguage:
        cardOutputLanguage === "en"
          ? ""
          : settings.languages.secondaryTranslationLanguage === "en"
          ? "English"
          : settings.languages.secondaryTranslationLanguage,
      customInstructions,
    };

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 35000);

    try {
      const response = await fetch("/api/gemini/generate-section", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      const contentType = response.headers.get("content-type") || "";
      if (!response.ok) {
        let errorData: any = {};
        if (contentType.includes("application/json")) {
          errorData = await response.json().catch(() => ({}));
        } else {
          const text = await response.text().catch(() => "");
          errorData = {
            error: text.slice(0, 300) || `HTTP error ${response.status}`,
            code: "HTTP_ERROR",
          };
        }
        const details = parseErrorPayload(errorData, response.status);
        const temporary = isTemporaryError(details.status, details.message, details.code);
        throw new GeminiGenerationError("Failed to generate section", details, temporary);
      }

      if (!contentType.includes("application/json")) {
        throw new GeminiGenerationError(
          "Invalid server response",
          {
            status: 503,
            code: "SERVER_HTML_FALLBACK",
            message: "پاسخ نامعتبر از سرور دریافت شد.",
          },
          true
        );
      }

      const json = await response.json();
      if (!json.success || !json.patch || typeof json.patch !== "object") {
        throw new GeminiGenerationError(
          "Empty section patch",
          {
            status: response.status,
            code: "INVALID_PAYLOAD",
            message: json.error || "Invalid response from section generator",
          },
          false
        );
      }

      return json.patch as SectionGenerationPatch;
    } catch (err: any) {
      clearTimeout(timeoutId);
      if (err instanceof GeminiGenerationError) {
        throw err;
      }
      const isOffline = typeof navigator !== "undefined" && !navigator.onLine;
      if (isOffline) {
        throw new GeminiGenerationError(
          "اتصال اینترنت در دسترس نیست.",
          { status: 0, code: "OFFLINE", message: "اتصال اینترنت در دسترس نیست." },
          false
        );
      }
      const isAbort = err?.name === "AbortError";
      const message = isAbort ? "Request timed out after 35 seconds" : err?.message || "Network error";
      const status = isAbort ? 504 : 0;
      const code = isAbort ? "TIMEOUT" : "FETCH_ERROR";
      const details = { status, code, message };
      const temporary = isTemporaryError(status, message, code);
      throw new GeminiGenerationError(message, details, temporary);
    }
  }
}
