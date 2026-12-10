import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  useMemo,
  useCallback,
  useRef,
} from "react";
import type { AppLanguage, AppSettings, FlashcardOutputLanguage } from "../types";
import {
  type Translations,
  type Direction,
  getTranslations,
  getDirection,
  formatDigits,
  formatRelativeDate,
} from "../locales";
import { settingsRepo } from "../repositories";
import {
  APP_LANG_STORAGE_KEY,
  clearSessionLanguageOverride,
  getSessionLanguageOverride,
  resolveInitialAppLanguage,
  stripLangQueryParam,
} from "../utils/urlLanguage";

export interface LanguageContextType {
  language: AppLanguage;
  direction: Direction;
  isRTL: boolean;
  t: Translations;
  setLanguage: (lang: AppLanguage) => Promise<void>;
  setAppAndOutputLanguage: (lang: FlashcardOutputLanguage) => Promise<void>;
  formatNumber: (n: number | string) => string;
  formatReviewDate: (dateStr: string) => string;
}

const initialLang: AppLanguage = resolveInitialAppLanguage();

// Apply document direction and lang synchronously before first paint when running in browser
if (typeof document !== "undefined") {
  document.documentElement.setAttribute("lang", initialLang);
  document.documentElement.setAttribute("dir", getDirection(initialLang));
}

export const LanguageContext = createContext<LanguageContextType>({
  language: initialLang,
  direction: getDirection(initialLang),
  isRTL: initialLang === "fa",
  t: getTranslations(initialLang),
  setLanguage: async () => {},
  setAppAndOutputLanguage: async () => {},
  formatNumber: (n) => formatDigits(n, initialLang),
  formatReviewDate: (d) => formatRelativeDate(d, initialLang),
});

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [language, setLanguageState] = useState<AppLanguage>(() =>
    resolveInitialAppLanguage()
  );
  // Prevent in-flight mount settings reads from overwriting an explicit user click
  const manualSelectionMadeRef = useRef(false);

  const applyLanguageDocument = useCallback((lang: AppLanguage) => {
    const dir = getDirection(lang);
    if (typeof document !== "undefined") {
      document.documentElement.setAttribute("lang", lang);
      document.documentElement.setAttribute("dir", dir);
    }
  }, []);

  useEffect(() => {
    // Keep document lang & dir strictly in sync whenever language changes
    applyLanguageDocument(language);
  }, [language, applyLanguageDocument]);

  useEffect(() => {
    let cancelled = false;

    // If the user arrived via an explicit URL demo link (?lang=en or ?lang=fa),
    // respect the session override and do NOT revert to or overwrite saved account settings.
    if (getSessionLanguageOverride()) {
      return;
    }

    // Check if localStorage already has an explicit local preference
    let localStoredLang: AppLanguage | null = null;
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        const stored = window.localStorage.getItem(APP_LANG_STORAGE_KEY);
        if (stored === "fa" || stored === "en" || stored === "de") {
          localStoredLang = stored;
        }
      }
    } catch {
      // Ignore storage access errors
    }

    // Hydrate from persisted settings repository (Dexie / Firestore)
    settingsRepo
      .get()
      .then((settings) => {
        if (cancelled || manualSelectionMadeRef.current) return;
        if (getSessionLanguageOverride()) return;

        const savedLang = settings.languages?.appLanguage;
        if (savedLang === "fa" || savedLang === "en" || savedLang === "de") {
          // If localStorage already has a deliberate non-default preference (e.g. unauthenticated "en")
          // and settingsRepo only returned the untouched default "fa", keep localStorage as authoritative
          // and sync Dexie up to match instead of reverting the user back to Persian.
          if (localStoredLang && localStoredLang !== "fa" && savedLang === "fa") {
            return;
          }

          setLanguageState((prev) => {
            if (prev === savedLang) return prev;
            try {
              window.localStorage?.setItem(APP_LANG_STORAGE_KEY, savedLang);
            } catch {}
            applyLanguageDocument(savedLang);
            return savedLang;
          });
        }
      })
      .catch((err) =>
        console.warn("[LanguageProvider] Failed to load settings:", err)
      );

    return () => {
      cancelled = true;
    };
  }, [applyLanguageDocument]);

  const setLanguage = useCallback(
    async (newLang: AppLanguage) => {
      manualSelectionMadeRef.current = true;
      clearSessionLanguageOverride();
      stripLangQueryParam();
      setLanguageState(newLang);
      try {
        if (typeof window !== "undefined" && window.localStorage) {
          window.localStorage.setItem(APP_LANG_STORAGE_KEY, newLang);
        }
      } catch {}
      applyLanguageDocument(newLang);

      try {
        const currentSettings = await settingsRepo.get();
        const updated: AppSettings = {
          ...currentSettings,
          languages: {
            ...currentSettings.languages,
            appLanguage: newLang,
          },
        };
        await settingsRepo.save(updated);
        if (typeof window !== "undefined") {
          window.dispatchEvent(
            new CustomEvent("leitner-language-changed", {
              detail: { language: newLang },
            })
          );
          window.dispatchEvent(
            new CustomEvent("leitner-settings-updated", { detail: updated })
          );
        }
      } catch (err) {
        console.error(
          "[LanguageProvider] Failed to persist language setting:",
          err
        );
      }
    },
    [applyLanguageDocument]
  );

  /**
   * Switches BOTH the app UI language and the default Flashcard Output Language
   * for newly generated flashcards (used by the Home header flag language selector).
   * Does not alter existing flashcards or their stored per-card `outputLanguage`.
   */
  const setAppAndOutputLanguage = useCallback(
    async (newLang: FlashcardOutputLanguage) => {
      manualSelectionMadeRef.current = true;
      clearSessionLanguageOverride();
      stripLangQueryParam();
      setLanguageState(newLang);
      try {
        if (typeof window !== "undefined" && window.localStorage) {
          window.localStorage.setItem(APP_LANG_STORAGE_KEY, newLang);
        }
      } catch {}
      applyLanguageDocument(newLang);

      try {
        const currentSettings = await settingsRepo.get();
        const updated: AppSettings = {
          ...currentSettings,
          languages: {
            ...currentSettings.languages,
            appLanguage: newLang,
            flashcardOutputLanguage: newLang,
            explanationLanguage: newLang,
          },
        };
        await settingsRepo.save(updated);
        if (typeof window !== "undefined") {
          window.dispatchEvent(
            new CustomEvent("leitner-language-changed", {
              detail: { language: newLang },
            })
          );
          window.dispatchEvent(
            new CustomEvent("leitner-settings-updated", { detail: updated })
          );
        }
      } catch (err) {
        console.error(
          "[LanguageProvider] Failed to persist app & output language setting:",
          err
        );
      }
    },
    [applyLanguageDocument]
  );

  const direction = useMemo(() => getDirection(language), [language]);
  const isRTL = language === "fa";
  const t = useMemo(() => getTranslations(language), [language]);

  const formatNumber = useCallback(
    (n: number | string) => formatDigits(n, language),
    [language]
  );
  const formatReviewDate = useCallback(
    (d: string) => formatRelativeDate(d, language),
    [language]
  );

  const contextValue = useMemo<LanguageContextType>(
    () => ({
      language,
      direction,
      isRTL,
      t,
      setLanguage,
      setAppAndOutputLanguage,
      formatNumber,
      formatReviewDate,
    }),
    [
      language,
      direction,
      isRTL,
      t,
      setLanguage,
      setAppAndOutputLanguage,
      formatNumber,
      formatReviewDate,
    ]
  );

  return (
    <LanguageContext.Provider value={contextValue}>
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = () => useContext(LanguageContext);
