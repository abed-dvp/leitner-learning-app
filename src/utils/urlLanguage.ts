import type { AppLanguage } from "../types";
import type { FlashcardOutputLanguage } from "./cardLanguage";

export const APP_LANG_STORAGE_KEY = "leitner_app_language";
export const SESSION_LANG_OVERRIDE_KEY = "leitner_session_lang_override";
export const SESSION_OUTPUT_LANG_OVERRIDE_KEY = "leitner_session_output_lang_override";

// In-memory fallbacks ensure ?lang=en / ?lang=fa demo sessions remain stable
// even in restricted Incognito or cross-origin iframe environments where sessionStorage throws.
let memorySessionLangOverride: FlashcardOutputLanguage | null = null;
let memorySessionOutputLangOverride: FlashcardOutputLanguage | null = null;

/**
 * Parses an explicit `?lang=en` or `?lang=fa` parameter from a query string
 * (or hash-embedded query string like `#/?lang=en`).
 * Returns null if missing or unsupported.
 */
export function parseUrlLanguage(
  search?: string | null
): FlashcardOutputLanguage | null {
  const candidates: string[] = [];

  if (typeof search === "string") {
    candidates.push(search);
  } else if (typeof window !== "undefined" && window.location) {
    if (window.location.search) {
      candidates.push(window.location.search);
    }
    if (window.location.hash && window.location.hash.includes("?")) {
      candidates.push(
        window.location.hash.slice(window.location.hash.indexOf("?"))
      );
    }
  }

  for (const rawSearch of candidates) {
    if (!rawSearch) continue;
    try {
      const params = new URLSearchParams(rawSearch);
      const raw = params.get("lang");
      if (!raw) continue;
      const normalized = raw.trim().toLowerCase();
      if (normalized === "en" || normalized.startsWith("en-")) return "en";
      if (normalized === "fa" || normalized.startsWith("fa-")) return "fa";
    } catch {
      // Ignore malformed query strings
    }
  }

  return null;
}

/**
 * Returns any active session-scoped language override (e.g. from opening `?lang=en`).
 * Session overrides persist across in-app navigation and reloads within the tab/window,
 * without overwriting an existing account's saved preferences in Firestore/IndexedDB.
 */
export function getSessionLanguageOverride(): FlashcardOutputLanguage | null {
  try {
    if (typeof window !== "undefined" && window.sessionStorage) {
      const stored = window.sessionStorage.getItem(SESSION_LANG_OVERRIDE_KEY);
      if (stored === "en" || stored === "fa") {
        memorySessionLangOverride = stored;
        return stored;
      }
      // If sessionStorage is accessible and key was cleared, sync memory cache
      if (stored === null) {
        memorySessionLangOverride = null;
      }
    }
  } catch {
    // Fallback to in-memory session override when sessionStorage is blocked
  }
  return memorySessionLangOverride;
}

export function setSessionLanguageOverride(lang: FlashcardOutputLanguage): void {
  memorySessionLangOverride = lang;
  try {
    if (typeof window !== "undefined" && window.sessionStorage) {
      window.sessionStorage.setItem(SESSION_LANG_OVERRIDE_KEY, lang);
    }
  } catch {
    // Ignore storage access errors (in-memory fallback already updated)
  }
}

export function clearSessionLanguageOverride(): void {
  memorySessionLangOverride = null;
  memorySessionOutputLangOverride = null;
  try {
    if (typeof window !== "undefined" && window.sessionStorage) {
      window.sessionStorage.removeItem(SESSION_LANG_OVERRIDE_KEY);
      window.sessionStorage.removeItem(SESSION_OUTPUT_LANG_OVERRIDE_KEY);
    }
  } catch {
    // Ignore storage access errors
  }
}

export function getSessionOutputLanguageOverride(): FlashcardOutputLanguage | null {
  try {
    if (typeof window !== "undefined" && window.sessionStorage) {
      const stored = window.sessionStorage.getItem(SESSION_OUTPUT_LANG_OVERRIDE_KEY);
      if (stored === "en" || stored === "fa") {
        memorySessionOutputLangOverride = stored;
        return stored;
      }
      if (stored === null) {
        memorySessionOutputLangOverride = null;
      }
    }
  } catch {
    // Fallback to in-memory override
  }
  return memorySessionOutputLangOverride;
}

export function setSessionOutputLanguageOverride(
  lang: FlashcardOutputLanguage
): void {
  memorySessionOutputLangOverride = lang;
  try {
    if (typeof window !== "undefined" && window.sessionStorage) {
      window.sessionStorage.setItem(SESSION_OUTPUT_LANG_OVERRIDE_KEY, lang);
    }
  } catch {
    // Ignore storage access errors
  }
}

export function clearSessionOutputLanguageOverride(): void {
  memorySessionOutputLangOverride = null;
  try {
    if (typeof window !== "undefined" && window.sessionStorage) {
      window.sessionStorage.removeItem(SESSION_OUTPUT_LANG_OVERRIDE_KEY);
    }
  } catch {
    // Ignore storage access errors
  }
}

/**
 * Removes `?lang=...` from the browser address bar without reloading the page.
 * Called only when the user manually selects a language so subsequent reloads
 * respect their explicit manual choice rather than re-applying an old demo link param.
 */
export function stripLangQueryParam(): void {
  try {
    if (
      typeof window === "undefined" ||
      !window.location ||
      !window.history ||
      typeof window.history.replaceState !== "function"
    ) {
      return;
    }
    const url = new URL(window.location.href);
    let changed = false;
    if (url.searchParams.has("lang")) {
      url.searchParams.delete("lang");
      changed = true;
    }
    if (url.hash && url.hash.includes("?")) {
      const qIdx = url.hash.indexOf("?");
      const hashBase = url.hash.slice(0, qIdx);
      const hashParams = new URLSearchParams(url.hash.slice(qIdx + 1));
      if (hashParams.has("lang")) {
        hashParams.delete("lang");
        const remaining = hashParams.toString();
        url.hash = remaining ? `${hashBase}?${remaining}` : hashBase;
        changed = true;
      }
    }
    if (!changed) return;
    const nextUrl = `${url.pathname}${url.search}${url.hash}`;
    window.history.replaceState(window.history.state, "", nextUrl);
  } catch {
    // Ignore URL manipulation errors
  }
}

/**
 * Resolves the initial UI language synchronously before the first React render.
 *
 * Priority:
 * 1. Explicit URL parameter `?lang=en` or `?lang=fa` (also saved to session override
 *    so it persists across in-app navigation and reloads without overwriting saved account settings).
 * 2. Active session override from a URL demo link visited in this tab.
 * 3. Saved `localStorage` app language preference.
 * 4. Default `"fa"`.
 */
export function resolveInitialAppLanguage(search?: string): AppLanguage {
  const urlLang = parseUrlLanguage(search);
  if (urlLang) {
    setSessionLanguageOverride(urlLang);
    // Clear any stale output override from a previous URL visit so initial demo matches URL
    clearSessionOutputLanguageOverride();
    return urlLang;
  }

  const sessionOverride = getSessionLanguageOverride();
  if (sessionOverride) {
    return sessionOverride;
  }

  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const stored = window.localStorage.getItem(APP_LANG_STORAGE_KEY);
      if (stored === "fa" || stored === "en" || stored === "de") {
        return stored;
      }
    }
  } catch {
    // Ignore storage access errors
  }

  return "fa";
}
