import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { SettingsHubPage } from "./SettingsHubPage";
import { SettingsGeneralPage } from "./SettingsGeneralPage";
import { SettingsStudyPage } from "./SettingsStudyPage";
import { SettingsFlashcardPage } from "./SettingsFlashcardPage";
import { SettingsAudioPage } from "./SettingsAudioPage";
import { SettingsAdvancedPage } from "./SettingsAdvancedPage";
import * as SettingsCtx from "./SettingsContext";
import { DEFAULT_SETTINGS, DEFAULT_TEMPLATE } from "../../repositories";
import { getTranslations } from "../../locales";
import type { CardTemplate } from "../../types";

vi.mock("../../context/AuthContext", () => ({
  useAuth: () => ({
    user: {
      uid: "user-123",
      displayName: "Test Learner",
      email: "learner@example.com",
      photoURL: null,
    },
    loading: false,
    syncStatus: "synced",
    isMigrating: false,
    signInWithGoogle: vi.fn(),
    signOut: vi.fn(),
  }),
}));

vi.mock("../../context/ThemeContext", () => ({
  useTheme: () => ({
    theme: "dark",
    appearance: "dark",
    isDark: true,
    setTheme: vi.fn(),
    setAppearance: vi.fn(),
    toggleTheme: vi.fn(),
  }),
}));

vi.mock("../../context/LanguageContext", async () => {
  const { fa } = await import("../../locales/fa");
  return {
    useLanguage: () => ({
      language: "fa",
      direction: "rtl",
      isRTL: true,
      t: fa,
      setLanguage: vi.fn(),
      formatNumber: (n: number | string) =>
        String(n).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[parseInt(d, 10)]),
      formatReviewDate: (d: string) => d,
    }),
  };
});

vi.mock("../../hooks/usePWAInstall", () => ({
  usePWAInstall: () => ({
    isInstallable: false,
    isInstalled: false,
    isIOS: false,
    install: vi.fn(),
  }),
}));

const sampleTemplate: CardTemplate = {
  ...DEFAULT_TEMPLATE,
  version: 2,
  generationInstructions: "Keep examples practical.",
};

function mockDraft() {
  vi.spyOn(SettingsCtx, "useSettingsDraft").mockReturnValue({
    settings: JSON.parse(JSON.stringify(DEFAULT_SETTINGS)),
    setSettings: vi.fn(),
    template: JSON.parse(JSON.stringify(sampleTemplate)),
    setTemplate: vi.fn(),
    loading: false,
    saving: false,
    savedSuccess: false,
    hasUnsavedChanges: false,
    cachedClipsCount: 12,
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
}

function renderRoute(path: string, element: React.ReactElement) {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path={path} element={element} />
      </Routes>
    </MemoryRouter>
  );
}

describe("Categorized Settings Hub & 5 Subpages", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders Settings Hub with user name, email, sync status, and all 5 categories", () => {
    mockDraft();
    const html = renderRoute("/settings", <SettingsHubPage />);

    expect(html).toContain("تنظیمات");
    expect(html).toContain("Test Learner");
    expect(html).toContain("learner@example.com");
    expect(html).toContain("همگام‌سازی‌شده");

    expect(html).toContain('data-testid="settings-category-general"');
    expect(html).toContain('data-testid="settings-category-study"');
    expect(html).toContain('data-testid="settings-category-flashcard"');
    expect(html).toContain('data-testid="settings-category-audio"');
    expect(html).toContain('data-testid="settings-category-advanced"');
  });

  it("renders General subpage with language and theme options", () => {
    mockDraft();
    const html = renderRoute("/settings/general", <SettingsGeneralPage />);

    expect(html).toContain("عمومی");
    expect(html).toContain("فارسی");
    expect(html).toContain("English");
    expect(html).toContain("Deutsch");
    expect(html).toContain("روشن");
    expect(html).toContain("تیره");
    expect(html).toContain("سیستم");
  });

  it("renders Study & Learning subpage with intervals, core switches, reveal audio sequence builder, and visual rewards", () => {
    mockDraft();
    const html = renderRoute("/settings/study", <SettingsStudyPage />);

    expect(html).toContain("مطالعه و یادگیری");
    expect(html).toContain("toggle-allow-early-review");
    expect(html).toContain("toggle-autoplay-on-card-appearance");
    expect(html).toContain("toggle-keep-screen-awake");
    expect(html).toContain('data-testid="audio-sequence-list"');
    expect(html).toContain('data-testid="add-audio-step-trigger"');
    expect(html).toContain("پاداش‌های تصویری و انگیزشی");
  });

  it("renders Flashcard Settings subpage with image placement, front/back template controls, and collapsible preview", () => {
    mockDraft();
    const html = renderRoute("/settings/flashcard", <SettingsFlashcardPage />);

    expect(html).toContain("تنظیمات فلش‌کارت");
    expect(html).toContain("موقعیت تصویر ذهنی");
    expect(html).toContain("ترتیب و نمایش بخش‌های پشت کارت");
    expect(html).toContain("نمایش پیش‌نمایش زنده");
  });

  it("renders Audio & Pronunciation subpage with Google/Edge TTS, speed options, cache, and diagnostics", () => {
    mockDraft();
    const html = renderRoute("/settings/audio", <SettingsAudioPage />);

    expect(html).toContain("صدا و تلفظ");
    expect(html).toContain("Google Translate");
    expect(html).toContain("Microsoft Edge Neural");
    expect(html).toContain("0.85x");
    expect(html).toContain("0.9x");
    expect(html).toContain("1.0x");
    expect(html).toContain("1.1x");
    expect(html).toContain("حافظه صوتی آفلاین");
    expect(html).toContain("شروع تست عیب‌یابی");
  });

  it("renders Data & Advanced Tools subpage with JSON export/import, AI instructions, and grammar audit", () => {
    mockDraft();
    const html = renderRoute("/settings/advanced", <SettingsAdvancedPage />);

    expect(html).toContain("داده‌ها و ابزارهای پیشرفته");
    expect(html).toContain("خروجی JSON");
    expect(html).toContain("ورودی JSON");
    expect(html).toContain("Keep examples practical.");
    expect(html).toContain("اجرای بررسی گرامر کارت‌ها");
  });

  it("includes complete Settings category localization across fa, en, and de", () => {
    for (const lang of ["fa", "en", "de"] as const) {
      const tr = getTranslations(lang);
      expect(tr.settings.categoryGeneralTitle.length).toBeGreaterThan(0);
      expect(tr.settings.categoryStudyTitle.length).toBeGreaterThan(0);
      expect(tr.settings.categoryFlashcardTitle.length).toBeGreaterThan(0);
      expect(tr.settings.categoryAudioTitle.length).toBeGreaterThan(0);
      expect(tr.settings.categoryAdvancedTitle.length).toBeGreaterThan(0);
    }
  });
});
