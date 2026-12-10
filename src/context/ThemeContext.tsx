import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { settingsRepo } from "../repositories";
import type { AppSettings } from "../types";

export type AppearanceMode = "light" | "dark" | "system";

export const THEME_STORAGE_KEY = "leitner_app_theme";
export const THEME_ACTIVE_DARK_KEY = "leitner_last_active_dark";

const getSavedThemePreference = (): AppearanceMode | null => {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const stored =
        window.localStorage.getItem(THEME_STORAGE_KEY) ||
        window.localStorage.getItem("app_theme") ||
        window.localStorage.getItem("theme");
      if (stored === "light" || stored === "dark" || stored === "system") {
        return stored as AppearanceMode;
      }
      const lastDark = window.localStorage.getItem(THEME_ACTIVE_DARK_KEY);
      if (lastDark === "true") return "dark";
      if (lastDark === "false") return "light";
    }
  } catch {}
  return null;
};

const resolveIsDark = (mode: AppearanceMode): boolean => {
  if (mode === "dark") return true;
  if (mode === "light") return false;
  if (typeof window !== "undefined" && window.matchMedia) {
    return window.matchMedia("(prefers-color-scheme: dark)").matches;
  }
  return false;
};

interface ThemeContextType {
  appearance: AppearanceMode;
  theme: AppearanceMode;
  isDark: boolean;
  setAppearance: (mode: AppearanceMode) => Promise<void>;
  setTheme: (mode: AppearanceMode) => Promise<void>;
  toggleTheme: () => Promise<void>;
}

const initialSaved = getSavedThemePreference();
const initialAppearance: AppearanceMode = initialSaved || "system";
const initialIsDark: boolean = resolveIsDark(initialAppearance);

const ThemeContext = createContext<ThemeContextType>({
  appearance: initialAppearance,
  theme: initialAppearance,
  isDark: initialIsDark,
  setAppearance: async () => {},
  setTheme: async () => {},
  toggleTheme: async () => {},
});

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [appearance, setAppearanceState] = useState<AppearanceMode>(initialAppearance);
  const [isDark, setIsDark] = useState<boolean>(initialIsDark);

  const applyThemeDOM = useCallback((mode: AppearanceMode) => {
    const resolvedDark = resolveIsDark(mode);
    setIsDark(resolvedDark);

    if (typeof document !== "undefined") {
      if (resolvedDark) {
        document.documentElement.classList.add("dark");
      } else {
        document.documentElement.classList.remove("dark");
      }

      // Synchronize browser / PWA theme-color meta tag
      const metaThemeColor = document.querySelector('meta[name="theme-color"]');
      if (metaThemeColor) {
        metaThemeColor.setAttribute("content", resolvedDark ? "#10131D" : "#4338CA");
      }
    }

    try {
      if (typeof window !== "undefined" && window.localStorage) {
        window.localStorage.setItem(THEME_STORAGE_KEY, mode);
        window.localStorage.setItem("app_theme", mode);
        window.localStorage.setItem(THEME_ACTIVE_DARK_KEY, resolvedDark ? "true" : "false");
      }
    } catch {}
  }, []);

  useEffect(() => {
    // 1. Immediately apply the stored theme on mount
    applyThemeDOM(appearance);

    // 2. Load from settings repository & reconcile
    settingsRepo
      .get()
      .then((settings) => {
        const repoAppearance = settings?.appearance;
        const currentSaved = getSavedThemePreference();

        if (currentSaved) {
          // If local preference is already set, ensure settingsRepo has it in sync
          if (repoAppearance !== currentSaved) {
            settingsRepo
              .save({
                ...settings,
                appearance: currentSaved,
              })
              .catch(() => {});
          }
        } else if (repoAppearance && (repoAppearance === "light" || repoAppearance === "dark" || repoAppearance === "system")) {
          // If no local preference was stored yet, adopt settings repo
          setAppearanceState(repoAppearance);
          applyThemeDOM(repoAppearance);
        }
      })
      .catch((err) => console.warn("[ThemeProvider] Failed to load settings:", err));

    // 3. Listen to cloud settings sync
    const handleSync = (e: any) => {
      if (e?.detail?.entity === "settings") {
        settingsRepo.get().then((s) => {
          if (s?.appearance && (s.appearance === "light" || s.appearance === "dark" || s.appearance === "system")) {
            setAppearanceState(s.appearance);
            applyThemeDOM(s.appearance);
          }
        }).catch(() => {});
      }
    };
    window.addEventListener("leitner-data-sync", handleSync);

    // 4. Listen to system preference changes if mode is "system"
    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const handleChange = () => {
      const currentMode = getSavedThemePreference() || "system";
      if (currentMode === "system") {
        applyThemeDOM("system");
      }
    };

    mediaQuery.addEventListener("change", handleChange);
    return () => {
      mediaQuery.removeEventListener("change", handleChange);
      window.removeEventListener("leitner-data-sync", handleSync);
    };
  }, [applyThemeDOM]);

  const setAppearance = useCallback(
    async (mode: AppearanceMode) => {
      setAppearanceState(mode);
      applyThemeDOM(mode);

      try {
        if (typeof window !== "undefined" && window.localStorage) {
          window.localStorage.setItem(THEME_STORAGE_KEY, mode);
        }
      } catch {}

      try {
        const settings = await settingsRepo.get();
        await settingsRepo.save({
          ...settings,
          appearance: mode,
        });
      } catch (err) {
        console.error("Failed to persist appearance setting to repository:", err);
      }
    },
    [applyThemeDOM]
  );

  const toggleTheme = useCallback(async () => {
    // Determine the next mode based on current isDark
    const nextMode: AppearanceMode = isDark ? "light" : "dark";
    await setAppearance(nextMode);
  }, [isDark, setAppearance]);

  return (
    <ThemeContext.Provider
      value={{
        appearance,
        theme: appearance,
        isDark,
        setAppearance,
        setTheme: setAppearance,
        toggleTheme,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => useContext(ThemeContext);
