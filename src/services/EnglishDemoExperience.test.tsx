import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";

import {
  APP_LANG_STORAGE_KEY,
  SESSION_LANG_OVERRIDE_KEY,
  clearSessionLanguageOverride,
  getSessionLanguageOverride,
  parseUrlLanguage,
  resolveInitialAppLanguage,
  setSessionLanguageOverride,
  stripLangQueryParam,
} from "../utils/urlLanguage";
import {
  isCardOutputRTL,
  resolveCardOutputLanguage,
  resolveGlobalOutputLanguage,
} from "../utils/cardLanguage";
import { getQuickReviewPlaylist } from "../utils/quickReviewAudio";
import { getUserFacingErrorMessage } from "./GeminiService";
import { getOfflineGeminiMessage } from "../utils/networkStatus";
import { en } from "../locales/en";
import { fa } from "../locales/fa";
import { de } from "../locales/de";
import type { AppSettings, Flashcard } from "../types";
import { DEFAULT_QUICK_REVIEW_AUDIO } from "../types";
import {
  LanguageContext,
  LanguageProvider,
  type LanguageContextType,
} from "../context/LanguageContext";
import { HeaderLanguageSelector } from "../components/common/HeaderLanguageSelector";
import { BottomNavigation } from "../components/common/BottomNavigation";
import { LeitnerRibbon } from "../components/leitner/LeitnerRibbon";
import { AudioDiagnosticsPage } from "../pages/AudioDiagnosticsPage";
import { PersianAudioDiagnosticModal } from "../components/settings/PersianAudioDiagnosticModal";
import { ErrorBoundary } from "../components/common/ErrorBoundary";
import { HomePage } from "../pages/HomePage";
import { CardsLibraryPage } from "../pages/CardsLibraryPage";
import { AddCardPage } from "../pages/AddCardPage";
import { StudySetupPage } from "../pages/StudySetupPage";
import { QuickReviewSetupPage } from "../pages/QuickReviewSetupPage";
import { SituationsPage } from "../pages/SituationsPage";
import { formatDigits } from "../locales";

const PERSIAN_CHAR_RE = /[\u0600-\u06FF]/;

function createMockStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

function makeLanguageContextValue(lang: "fa" | "en" | "de"): LanguageContextType {
  const dictionary = lang === "en" ? en : lang === "de" ? de : fa;
  const isRTL = lang === "fa";
  return {
    language: lang,
    setLanguage: vi.fn().mockResolvedValue(undefined),
    setAppAndOutputLanguage: vi.fn().mockResolvedValue(undefined),
    t: dictionary,
    direction: isRTL ? "rtl" : "ltr",
    isRTL,
    formatNumber: (n) => formatDigits(n, lang),
    formatReviewDate: (d) => d,
  };
}

function makeCard(overrides: Partial<Flashcard> = {}): Flashcard {
  return {
    id: "card-1",
    learningLanguage: "de",
    explanationLanguage: "fa",
    term: "das Haus",
    canonicalForm: "das Haus",
    partOfSpeech: "noun",
    outputLanguage: "fa",
    primaryMeaning: "خانه",
    secondaryMeaning: "house",
    exampleFull: "Das Haus ist groß.",
    exampleCloze: "Das ___ ist groß.",
    exampleTranslation: "این خانه بزرگ است.",
    explanation: "اسم خنثی در زبان آلمانی.",
    grammar: { kind: "noun", article: "das", gender: "n", plural: "die Häuser" },
    similarWords: [],
    templateId: "default",
    templateVersion: 1,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
}

function flattenStrings(obj: unknown): string[] {
  if (typeof obj === "string") return [obj];
  if (Array.isArray(obj)) return obj.flatMap(flattenStrings);
  if (obj && typeof obj === "object") {
    return Object.values(obj).flatMap(flattenStrings);
  }
  return [];
}

describe("English UI & Direct English Demo Link Acceptance Suite", () => {
  let mockLocalStorage: Storage;
  let mockSessionStorage: Storage;
  let replaceStateSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockLocalStorage = createMockStorage();
    mockSessionStorage = createMockStorage();
    replaceStateSpy = vi.fn();

    vi.stubGlobal("localStorage", mockLocalStorage);
    vi.stubGlobal("sessionStorage", mockSessionStorage);
    vi.stubGlobal("window", {
      localStorage: mockLocalStorage,
      sessionStorage: mockSessionStorage,
      location: {
        search: "",
        pathname: "/",
        hash: "",
        href: "http://localhost:3000/",
      },
      history: {
        state: null,
        replaceState: replaceStateSpy,
      },
      dispatchEvent: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    const docEl = {
      lang: "fa",
      dir: "rtl",
      getAttribute(attr: string) {
        return attr === "lang" ? this.lang : attr === "dir" ? this.dir : null;
      },
      setAttribute(attr: string, val: string) {
        if (attr === "lang") this.lang = val;
        if (attr === "dir") this.dir = val;
      },
    };
    vi.stubGlobal("document", {
      documentElement: docEl,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    clearSessionLanguageOverride();
  });

  afterEach(() => {
    clearSessionLanguageOverride();
    vi.unstubAllGlobals();
  });

  it("1. Resolves ?lang=en synchronously in fresh Incognito (even if sessionStorage throws!) without overwriting localStorage", () => {
    const throwingStorage = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("SecurityError");
      },
      removeItem: () => {
        throw new Error("SecurityError");
      },
    };
    (window as any).sessionStorage = throwingStorage;

    const lang = resolveInitialAppLanguage("?lang=en");
    expect(lang).toBe("en");
    // In-memory fallback keeps session override alive even when sessionStorage is blocked
    expect(getSessionLanguageOverride()).toBe("en");
    expect(mockLocalStorage.getItem(APP_LANG_STORAGE_KEY)).toBeNull();
  });

  it("2. Resolves ?lang=en synchronously even when saved localStorage preference is Persian, without overwriting it", () => {
    mockLocalStorage.setItem(APP_LANG_STORAGE_KEY, "fa");
    const lang = resolveInitialAppLanguage("?lang=en");
    expect(lang).toBe("en");
    expect(getSessionLanguageOverride()).toBe("en");
    expect(mockLocalStorage.getItem(APP_LANG_STORAGE_KEY)).toBe("fa");
  });

  it("3. Resolves ?lang=fa and hash-embedded #/?lang=en synchronously", () => {
    expect(parseUrlLanguage("?lang=FA")).toBe("fa");
    expect(parseUrlLanguage("?foo=1&lang=EN&bar=2")).toBe("en");
    expect(parseUrlLanguage("?lang=fr")).toBeNull();

    (window.location as any).search = "";
    (window.location as any).hash = "#/?lang=en";
    expect(parseUrlLanguage()).toBe("en");

    mockLocalStorage.setItem(APP_LANG_STORAGE_KEY, "en");
    expect(resolveInitialAppLanguage("?lang=fa")).toBe("fa");
    expect(getSessionLanguageOverride()).toBe("fa");
    expect(mockLocalStorage.getItem(APP_LANG_STORAGE_KEY)).toBe("en");
  });

  it("4. Preserves session URL override across in-app navigation and reloads without ?lang= param", () => {
    expect(resolveInitialAppLanguage("?lang=en")).toBe("en");
    // Simulate navigating to /cards or reloading without ?lang= in search
    expect(resolveInitialAppLanguage("")).toBe("en");
  });

  it("5. Manual language switch clears session override and strips ?lang= from URL", () => {
    setSessionLanguageOverride("en");
    (window.location as any).search = "?lang=en&tab=cards";
    (window.location as any).pathname = "/cards";
    (window.location as any).href = "http://localhost:3000/cards?lang=en&tab=cards";

    clearSessionLanguageOverride();
    stripLangQueryParam();

    expect(getSessionLanguageOverride()).toBeNull();
    expect(replaceStateSpy).toHaveBeenCalledWith(null, "", "/cards?tab=cards");
  });

  it("6. Active ?lang=en session routes NEW flashcard output language to English without mutating saved Persian settings", () => {
    const persianUserSettings = {
      languages: {
        appLanguage: "fa",
        explanationLanguage: "fa",
        flashcardOutputLanguage: "fa",
      },
    } as AppSettings;

    // Without session override: respects saved Persian output language
    expect(resolveGlobalOutputLanguage(persianUserSettings)).toBe("fa");

    // With ?lang=en session override: new flashcards default to English
    resolveInitialAppLanguage("?lang=en");
    expect(resolveGlobalOutputLanguage(persianUserSettings)).toBe("en");
    // Saved settings object remains untouched
    expect(persianUserSettings.languages.flashcardOutputLanguage).toBe("fa");
  });

  it("7. Preserves mixed-language flashcards and per-card TTS routing under English demo mode", () => {
    resolveInitialAppLanguage("?lang=en");

    const persianCard = makeCard({
      id: "fa-1",
      outputLanguage: "fa",
      primaryMeaning: "خانه",
    });
    const englishCard = makeCard({
      id: "en-1",
      outputLanguage: "en",
      primaryMeaning: "house",
      exampleTranslation: "The house is big.",
    });

    expect(resolveCardOutputLanguage(persianCard)).toBe("fa");
    expect(isCardOutputRTL(persianCard)).toBe(true);
    expect(resolveCardOutputLanguage(englishCard)).toBe("en");
    expect(isCardOutputRTL(englishCard)).toBe(false);

    const audioSettings = {
      ...DEFAULT_QUICK_REVIEW_AUDIO,
      word: true,
      persianMeaning: true,
      germanExample: true,
      partizipII: false,
      transformedExample: false,
      audioSequence: [
        { id: "s1", type: "word" as const, enabled: true },
        { id: "s2", type: "persianMeaning" as const, enabled: true },
        { id: "s3", type: "germanExample" as const, enabled: true },
      ],
    };

    const faPlaylist = getQuickReviewPlaylist(persianCard, audioSettings);
    const enPlaylist = getQuickReviewPlaylist(englishCard, audioSettings);

    expect(faPlaylist.find((i) => i.type === "word")?.language).toBe("de");
    expect(faPlaylist.find((i) => i.type === "persianMeaning")?.language).toBe("fa");
    expect(faPlaylist.find((i) => i.type === "germanExample")?.language).toBe("de");

    expect(enPlaylist.find((i) => i.type === "word")?.language).toBe("de");
    expect(enPlaylist.find((i) => i.type === "persianMeaning")?.language).toBe("en");
    expect(enPlaylist.find((i) => i.type === "germanExample")?.language).toBe("de");
  });

  it("8. Opening ?lang=en renders LanguageProvider + HomePage + BottomNavigation in 100% English on FIRST render (zero Persian text)", () => {
    (window.location as any).search = "?lang=en";
    (window.location as any).href = "http://localhost:3000/?lang=en";

    const firstRenderHtml = renderToStaticMarkup(
      <LanguageProvider>
        <MemoryRouter initialEntries={["/"]}>
          <HomePage />
          <BottomNavigation />
        </MemoryRouter>
      </LanguageProvider>
    );

    expect(firstRenderHtml).toContain("Abed&#x27;s Leitner");
    expect(firstRenderHtml).toContain('data-active-language="en"');
    expect(firstRenderHtml).toContain('data-flag="uk"');
    expect(firstRenderHtml).toContain("Home");
    expect(firstRenderHtml).toContain("Cards");
    expect(firstRenderHtml).toContain("Add");
    expect(firstRenderHtml).toContain("Settings");
    expect(PERSIAN_CHAR_RE.test(firstRenderHtml)).toBe(false);
  });

  it("9. All core screens (LeitnerRibbon, CardsLibrary, AddCard, StudySetup, QuickReviewSetup, Situations, Diagnostics, ErrorBoundary) render 100% English with zero Persian leaks", () => {
    document.documentElement.lang = "en";
    document.documentElement.dir = "ltr";

    const enCtx = makeLanguageContextValue("en");
    const boxStats = [1, 2, 3, 4, 5].map((box) => ({
      box: box as 1 | 2 | 3 | 4 | 5,
      dueCount: box,
      totalCount: 10,
      isCompletedToday: false,
      seenTodayCount: 0,
      todayTargetCount: box,
    }));

    const screens = [
      {
        name: "LeitnerRibbon",
        el: <LeitnerRibbon boxStats={boxStats} />,
        expectText: "Leitner Boxes",
      },
      {
        name: "CardsLibraryPage",
        el: <CardsLibraryPage />,
        expectText: "Card Library",
      },
      {
        name: "AddCardPage",
        el: <AddCardPage />,
        expectText: "Add Flashcard",
      },
      {
        name: "StudySetupPage",
        el: <StudySetupPage />,
        expectText: "Loading...",
      },
      {
        name: "QuickReviewSetupPage",
        el: <QuickReviewSetupPage />,
        expectText: "Loading...",
      },
      {
        name: "SituationsPage",
        el: <SituationsPage />,
        expectText: "Restaurant Cashier",
      },
      {
        name: "AudioDiagnosticsPage",
        el: <AudioDiagnosticsPage />,
        expectText: "Audio Diagnostics",
      },
      {
        name: "PersianAudioDiagnosticModal",
        el: <PersianAudioDiagnosticModal isOpen={true} onClose={() => {}} />,
        expectText: "Audio Playback Diagnostics",
      },
    ];

    for (const screen of screens) {
      const html = renderToStaticMarkup(
        <MemoryRouter>
          <LanguageContext.Provider value={enCtx}>
            {screen.el}
          </LanguageContext.Provider>
        </MemoryRouter>
      );
      expect(html, `${screen.name} should contain "${screen.expectText}"`).toContain(
        screen.expectText
      );
      expect(
        PERSIAN_CHAR_RE.test(html),
        `${screen.name} leaked Persian text in English mode`
      ).toBe(false);
    }

    // Verify HeaderLanguageSelector source wires selection directly to setAppAndOutputLanguage
    const selectorSource = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/common/HeaderLanguageSelector.tsx"),
      "utf8"
    );
    expect(selectorSource).toContain("setAppAndOutputLanguage(code)");
    expect(selectorSource).toContain("useLanguage()");

    const offlineMsg = getOfflineGeminiMessage();
    expect(PERSIAN_CHAR_RE.test(offlineMsg)).toBe(false);
    expect(offlineMsg.toLowerCase()).toContain("internet");

    const apiErr = getUserFacingErrorMessage(new Error("429 quota exceeded"));
    expect(PERSIAN_CHAR_RE.test(apiErr.title)).toBe(false);
    expect(PERSIAN_CHAR_RE.test(apiErr.message)).toBe(false);

    const boundary = new ErrorBoundary({ children: null });
    boundary.state = ErrorBoundary.getDerivedStateFromError(new Error("boom"));
    const boundaryHtml = renderToStaticMarkup(boundary.render() as React.ReactElement);
    expect(boundaryHtml).toContain("Something went wrong");
    expect(PERSIAN_CHAR_RE.test(boundaryHtml)).toBe(false);
  });

  it("10. English and German locale files contain zero Persian characters, branding is Abed's Leitner, and index.html bootstraps ?lang= before paint", () => {
    expect(en.common.appName).toBe("Abed's Leitner");
    expect(fa.common.appName).toBe("Abed's Leitner");
    expect(de.common.appName).toBe("Abed's Leitner");

    const enValues = flattenStrings(en);
    const leakedEn = enValues.filter((v) => PERSIAN_CHAR_RE.test(v));
    expect(leakedEn).toEqual([]);

    const deValues = flattenStrings(de);
    const leakedDe = deValues.filter((v) => PERSIAN_CHAR_RE.test(v));
    expect(leakedDe).toEqual([]);

    const indexHtml = fs.readFileSync(path.resolve(process.cwd(), "index.html"), "utf8");
    expect(indexHtml).toContain("Abed's Leitner");
    expect(indexHtml).toContain("URLSearchParams");
    expect(indexHtml).toContain(SESSION_LANG_OVERRIDE_KEY);
    expect(indexHtml).toContain(
      'document.documentElement.setAttribute("dir", resolvedLang === "fa" ? "rtl" : "ltr")'
    );
  });
});
