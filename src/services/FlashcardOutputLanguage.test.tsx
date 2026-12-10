import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import type {
  AppSettings,
  Flashcard,
  QuickReviewAudioSettings,
} from "../types";
import { DEFAULT_QUICK_REVIEW_AUDIO } from "../types";
import { DEFAULT_SETTINGS, DEFAULT_TEMPLATE } from "../repositories";
import {
  getQuickReviewItemAudio,
  getQuickReviewPlaylist,
} from "../utils/quickReviewAudio";
import {
  buildCardAudioTimeline,
  QuickReviewBackgroundAudioEngine,
} from "./QuickReviewBackgroundAudioEngine";
import { AudioCache } from "./tts/AudioCache";
import { FlashcardRenderer } from "../components/flashcard/FlashcardRenderer";
import { QuickReviewEnergySavingView } from "../components/quickReview/QuickReviewEnergySavingView";
import * as SettingsCtx from "../pages/settings/SettingsContext";
import { SettingsGeneralPage } from "../pages/settings/SettingsGeneralPage";
import { resolveCardOutputLanguage } from "../utils/cardLanguage";
import {
  AUDIO_STEP_TYPES,
  getEffectiveAudioSequence,
} from "../utils/audioSequence";

vi.mock("../context/AuthContext", () => ({
  useAuth: () => ({
    user: null,
    loading: false,
    syncStatus: "idle",
    isMigrating: false,
    signInWithGoogle: vi.fn(),
    signOut: vi.fn(),
  }),
}));

vi.mock("../context/ThemeContext", () => ({
  useTheme: () => ({
    theme: "dark",
    appearance: "dark",
    isDark: true,
    setTheme: vi.fn(),
    setAppearance: vi.fn(),
    toggleTheme: vi.fn(),
  }),
}));

vi.mock("../context/LanguageContext", async () => {
  const { fa } = await import("../locales/fa");
  return {
    useLanguage: () => ({
      language: "fa",
      direction: "rtl",
      isRTL: true,
      t: fa,
      setLanguage: vi.fn(),
      formatNumber: (n: number | string) => String(n),
      formatReviewDate: (d: string) => d,
    }),
  };
});

vi.mock("../hooks/usePWAInstall", () => ({
  usePWAInstall: () => ({
    isInstallable: false,
    isInstalled: false,
    isIOS: false,
    install: vi.fn(),
  }),
}));

const PERSIAN_CARD: Flashcard = {
  id: "card_fa",
  learningLanguage: "de",
  outputLanguage: "fa",
  explanationLanguage: "fa",
  secondaryTranslationLanguage: "en",
  term: "ausfallen",
  canonicalForm: "ausfallen",
  partOfSpeech: "Verb",
  primaryMeaning: "لغو شدن، از کار افتادن",
  secondaryMeaning: "to be canceled",
  synonym: "entfallen",
  noSynonym: false,
  exampleFull: "Wegen des Sturms fällt unser Flug aus.",
  exampleCloze: "Wegen des Sturms … unser Flug aus.",
  exampleTranslation: "به دلیل طوفان پرواز ما لغو می‌شود.",
  transformedExample: "Wegen des Sturms ist unser Flug ausgefallen.",
  transformedExampleTranslation: "به دلیل طوفان پرواز ما لغو شد.",
  grammar: {
    kind: "verb",
    infinitive: "ausfallen",
    auxiliary: "sein",
    participleII: "ausgefallen",
    usesSeinInPerfect: true,
    separable: true,
  },
  similarWords: [
    { word: "absagen", difference: "وقتی کسی عمداً قرار را لغو کند." },
  ],
  explanation: "برای پرواز، کلاس یا دستگاهی که کار نمی‌کند به کار می‌رود.",
  etymology: "۱. ساختار واژه:\nپیشوند aus + فعل fallen",
  nuance: null,
  templateId: "tpl_default",
  templateVersion: 1,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  starred: false,
};

const ENGLISH_CARD: Flashcard = {
  id: "card_en",
  learningLanguage: "de",
  outputLanguage: "en",
  explanationLanguage: "en",
  secondaryTranslationLanguage: null,
  term: "liefern",
  canonicalForm: "liefern",
  partOfSpeech: "Verb",
  primaryMeaning: "to deliver, to supply",
  secondaryMeaning: null,
  synonym: "zustellen",
  noSynonym: false,
  exampleFull: "Der Fahrer liefert heute unser Paket.",
  exampleCloze: "Der Fahrer … heute unser Paket.",
  exampleTranslation: "The driver delivers our package today.",
  transformedExample: "Der Fahrer hat heute unser Paket geliefert.",
  transformedExampleTranslation: "The driver delivered our package today.",
  grammar: {
    kind: "verb",
    infinitive: "liefern",
    auxiliary: "haben",
    participleII: "geliefert",
    usesSeinInPerfect: false,
    separable: false,
  },
  similarWords: [
    { word: "schicken", difference: "Focuses on sending rather than arrival." },
  ],
  explanation: "Used when goods reach the buyer or destination.",
  etymology: "1. Word Structure:\nFrom French livrer.",
  nuance: null,
  templateId: "tpl_default",
  templateVersion: 1,
  createdAt: "2026-01-02T00:00:00.000Z",
  updatedAt: "2026-01-02T00:00:00.000Z",
  starred: false,
};

const LEGACY_PERSIAN_CARD: Flashcard = {
  ...PERSIAN_CARD,
  id: "card_legacy",
  outputLanguage: undefined,
};

describe("Flashcard Output Language — Settings, Mixed-Language TTS, UI & Persistence", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders Flashcard Output Language setting below App Language with only Persian and English options", () => {
    const settings: AppSettings = {
      ...DEFAULT_SETTINGS,
      languages: {
        ...DEFAULT_SETTINGS.languages,
        appLanguage: "fa",
        flashcardOutputLanguage: "fa",
      },
    };

    vi.spyOn(SettingsCtx, "useSettingsDraft").mockReturnValue({
      settings,
      setSettings: vi.fn(),
      template: JSON.parse(JSON.stringify(DEFAULT_TEMPLATE)),
      setTemplate: vi.fn(),
      loading: false,
      saving: false,
      savedSuccess: false,
      hasUnsavedChanges: false,
      cachedClipsCount: 0,
      testingVoice: false,
      authActionLoading: false,
      authError: null,
      loadSettings: vi.fn(),
      handleSave: vi.fn(),
      handleGoogleSignIn: vi.fn(),
      handleSignOut: vi.fn(),
      handleTestVoice: vi.fn(),
      handleClearAudioCache: vi.fn(),
      applyIntervalPreset: vi.fn(),
      handleExportData: vi.fn(),
      handleImportData: vi.fn(),
      openAuditModal: vi.fn(),
      openAudioDiagnosticModal: vi.fn(),
      syncSavedAppearanceSnapshot: vi.fn(),
      syncSavedLanguageSnapshot: vi.fn(),
      updateFlashcardOutputLanguage: vi.fn(),
    });

    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={["/settings/general"]}>
        <Routes>
          <Route path="/settings/general" element={<SettingsGeneralPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(html).toContain('data-testid="flashcard-output-language-section"');
    expect(html).toContain("زبان خروجی فلش‌کارت‌ها");
    expect(html).toContain('data-testid="output-lang-fa"');
    expect(html).toContain('data-testid="output-lang-en"');
    expect(html).not.toContain('data-testid="output-lang-de"');

    // App language section appears BEFORE Output Language section
    const appLangPos = html.indexOf("زبان برنامه");
    const outputLangPos = html.indexOf("زبان خروجی فلش‌کارت‌ها");
    expect(appLangPos).toBeGreaterThan(-1);
    expect(outputLangPos).toBeGreaterThan(appLangPos);
  });

  it("routes per-card TTS accurately in mixed-language sessions (including repeated & disabled sequence steps)", () => {
    const customSettings: QuickReviewAudioSettings = {
      word: true,
      partizipII: true,
      persianMeaning: true,
      germanExample: true,
      transformedExample: true,
      intervalSeconds: 1,
      sequence: [
        { id: "s1", type: "word", enabled: true },
        { id: "s2", type: "persianMeaning", enabled: true },
        { id: "s3", type: "partizipII", enabled: false }, // disabled -> skipped
        { id: "s4", type: "germanExample", enabled: true },
        { id: "s5", type: "persianMeaning", enabled: true }, // repeated step
        { id: "s6", type: "transformedExample", enabled: true },
      ],
    };

    // Card A (Persian) -> meaning uses "fa", German items use "de"
    const faPlaylist = getQuickReviewPlaylist(PERSIAN_CARD, customSettings);
    expect(faPlaylist.map((p) => [p.stepId, p.type, p.language])).toEqual([
      ["s1", "word", "de"],
      ["s2", "persianMeaning", "fa"],
      ["s4", "germanExample", "de"],
      ["s5", "persianMeaning", "fa"],
      ["s6", "transformedExample", "de"],
    ]);

    // Card B (English) -> meaning uses "en", German items use "de"
    const enPlaylist = getQuickReviewPlaylist(ENGLISH_CARD, customSettings);
    expect(enPlaylist.map((p) => [p.stepId, p.type, p.language])).toEqual([
      ["s1", "word", "de"],
      ["s2", "persianMeaning", "en"],
      ["s4", "germanExample", "de"],
      ["s5", "persianMeaning", "en"],
      ["s6", "transformedExample", "de"],
    ]);

    // Legacy Persian card without outputLanguage -> safely routes to "fa"
    expect(getQuickReviewItemAudio(LEGACY_PERSIAN_CARD, "persianMeaning")).toEqual({
      text: LEGACY_PERSIAN_CARD.primaryMeaning,
      language: "fa",
    });

    // Existing saved sequence step IDs ("persianMeaning") remain preserved untouched
    expect(AUDIO_STEP_TYPES).toContain("persianMeaning");
    expect(
      getEffectiveAudioSequence(DEFAULT_QUICK_REVIEW_AUDIO).some(
        (s) => s.type === "persianMeaning"
      )
    ).toBe(true);
  });

  it("isolates AudioCache keys by language (de vs fa vs en) and routes QuickReviewBackgroundAudioEngine per card", async () => {
    const keyDe = AudioCache.getCacheKey("test", "de", false);
    const keyFa = AudioCache.getCacheKey("test", "fa", false);
    const keyEn = AudioCache.getCacheKey("test", "en", false);
    expect(new Set([keyDe, keyFa, keyEn]).size).toBe(3);

    const audioSettings: QuickReviewAudioSettings = {
      word: true,
      partizipII: false,
      persianMeaning: true,
      germanExample: false,
      transformedExample: false,
      intervalSeconds: 0,
      sequence: [
        { id: "w1", type: "word", enabled: true },
        { id: "m1", type: "persianMeaning", enabled: true },
      ],
    };

    const faTimeline = buildCardAudioTimeline(PERSIAN_CARD, 0, audioSettings, 3);
    const enTimeline = buildCardAudioTimeline(ENGLISH_CARD, 1, audioSettings, 3);

    expect(
      faTimeline
        .filter((s) => s.kind === "speech")
        .map((s) => (s.kind === "speech" ? [s.audioType, s.language] : []))
    ).toEqual([
      ["word", "de"],
      ["persianMeaning", "fa"],
    ]);

    expect(
      enTimeline
        .filter((s) => s.kind === "speech")
        .map((s) => (s.kind === "speech" ? [s.audioType, s.language] : []))
    ).toEqual([
      ["word", "de"],
      ["persianMeaning", "en"],
    ]);

    // Verify QuickReviewBackgroundAudioEngine preloads both cards with their own languages
    const resolvedRequests: Array<{ text: string; language: string }> = [];
    const fakeAudio = {
      src: "",
      loop: false,
      paused: true,
      currentTime: 0,
      duration: 1,
      preload: "auto",
      setAttribute: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      play: vi.fn().mockResolvedValue(undefined),
      pause: vi.fn(),
    } as unknown as HTMLAudioElement;

    const cardsMap = new Map<string, Flashcard>([
      [PERSIAN_CARD.id, PERSIAN_CARD],
      [ENGLISH_CARD.id, ENGLISH_CARD],
    ]);

    const engine = new QuickReviewBackgroundAudioEngine(
      {
        cardIds: [PERSIAN_CARD.id, ENGLISH_CARD.id],
        startIndex: 0,
        audioSettings,
        durationSeconds: 3,
        initialCard: PERSIAN_CARD,
        callbacks: {
          onCardChange: () => {},
          onPhaseChange: () => {},
          onTimeLeftChange: () => {},
          onRevealBack: () => {},
          onPlaybackStateChange: () => {},
          onComplete: () => {},
        },
      },
      {
        getAudioElement: () => fakeAudio,
        getCardById: async (id) => cardsMap.get(id),
        resolveAudioClip: async (req) => {
          resolvedRequests.push({ text: req.text, language: req.language });
          return {
            cacheKey: AudioCache.getCacheKey(req.text, req.language, false),
            audioBase64: "A".repeat(120),
            mimeType: "audio/mpeg",
            language: req.language,
          };
        },
        createBlobUrlFromBase64: () => "blob:speech",
        createBlobUrlFromWav: () => "blob:wav",
        revokeBlobUrl: () => {},
        getMediaSession: () => null,
      }
    );

    engine.startAtCard(0, false);
    await new Promise((r) => setTimeout(r, 20));
    engine.destroy();

    expect(resolvedRequests).toEqual(
      expect.arrayContaining([
        { text: "ausfallen", language: "de" },
        { text: PERSIAN_CARD.primaryMeaning, language: "fa" },
        { text: "liefern", language: "de" },
        { text: ENGLISH_CARD.primaryMeaning, language: "en" },
      ])
    );
  });

  it("renders Persian cards RTL with secondaryMeaning and English cards LTR without duplicate secondaryMeaning", () => {
    const renderCard = (card: Flashcard) =>
      renderToStaticMarkup(
        <FlashcardRenderer
          card={card}
          template={DEFAULT_TEMPLATE}
          displayMode="back"
          showAudio={true}
        />
      );

    const faHtml = renderCard(PERSIAN_CARD);
    expect(faHtml).toContain("لغو شدن، از کار افتادن");
    expect(faHtml).toContain("to be canceled"); // secondaryMeaning shown for Persian card
    expect(faHtml).toContain('title="پخش معنی فارسی"');
    expect(faHtml).toContain('title="پخش ترجمه فارسی"');

    const enHtml = renderCard(ENGLISH_CARD);
    expect(enHtml).toContain("to deliver, to supply");
    expect(enHtml).toContain("معنی انگلیسی");
    expect(enHtml).toContain('title="Play English meaning"');
    expect(enHtml).toContain('title="Play English translation"');
    expect(enHtml).not.toContain("ترجمه انگلیسی"); // secondaryMeaning omitted on English card

    // Energy-saving view direction per card
    const esFa = renderToStaticMarkup(
      <QuickReviewEnergySavingView
        card={PERSIAN_CARD}
        exitLabel="خروج"
        isRTL={true}
        onExit={() => {}}
      />
    );
    expect(esFa).toContain('dir="rtl"');
    expect(esFa).toContain('data-testid="energy-saving-meaning"');

    const esEn = renderToStaticMarkup(
      <QuickReviewEnergySavingView
        card={ENGLISH_CARD}
        exitLabel="خروج"
        isRTL={true}
        onExit={() => {}}
      />
    );
    expect(esEn).toContain('dir="ltr"');
    expect(esEn).toContain('data-testid="energy-saving-meaning"');
  });

  it("preserves per-card outputLanguage through JSON export/import round-trip", () => {
    const exported = JSON.stringify({
      version: 2,
      cards: [PERSIAN_CARD, ENGLISH_CARD, LEGACY_PERSIAN_CARD],
    });
    const imported = JSON.parse(exported) as { cards: Flashcard[] };

    expect(resolveCardOutputLanguage(imported.cards[0])).toBe("fa");
    expect(imported.cards[0].outputLanguage).toBe("fa");

    expect(resolveCardOutputLanguage(imported.cards[1])).toBe("en");
    expect(imported.cards[1].outputLanguage).toBe("en");
    expect(imported.cards[1].secondaryMeaning).toBeNull();

    // Legacy card without outputLanguage resolves safely to "fa"
    expect(resolveCardOutputLanguage(imported.cards[2])).toBe("fa");
  });
});
