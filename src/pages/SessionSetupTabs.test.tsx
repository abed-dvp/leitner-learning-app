import React from "react";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { LanguageProvider } from "../context/LanguageContext";
import {
  SessionSetupTabs,
  buildQuickReviewSetupTargetUrl,
  buildStudySetupTargetUrl,
  parseQuickReviewSourceParam,
  parseStudyBoxParam,
  validatePositiveWholeNumber,
} from "../components/common/SessionSetupTabs";
import {
  SessionPreferencesService,
  mergeQuickReviewPreferenceUpdate,
  resolveQuickReviewSetupContext,
} from "../services/SessionPreferencesService";
import { DEFAULT_SETTINGS, type ISettingsRepository } from "../repositories";
import {
  DEFAULT_QUICK_REVIEW_AUDIO,
  DEFAULT_QUICK_REVIEW_PREFERENCES,
  type AppSettings,
  type Flashcard,
  type LeitnerBoxNumber,
  type LeitnerState,
} from "../types";
import { fa } from "../locales/fa";
import { en } from "../locales/en";
import { de } from "../locales/de";

function createMemoryStorage(): Storage {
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

function createInMemorySettingsRepo(
  initial?: Partial<AppSettings>
): ISettingsRepository {
  let state: AppSettings = {
    ...DEFAULT_SETTINGS,
    ...(initial || {}),
    study: {
      ...DEFAULT_SETTINGS.study,
      ...(initial?.study || {}),
    },
    quickReview: {
      ...DEFAULT_QUICK_REVIEW_PREFERENCES,
      ...(initial?.quickReview || {}),
    },
    quickReviewAudio: {
      ...DEFAULT_QUICK_REVIEW_AUDIO,
      ...(initial?.quickReviewAudio || {}),
    },
  };

  return {
    async get() {
      return JSON.parse(JSON.stringify(state)) as AppSettings;
    },
    async save(next: AppSettings) {
      state = JSON.parse(JSON.stringify(next)) as AppSettings;
    },
  };
}

const renderWithLanguage = (
  element: React.ReactElement,
  lang: "fa" | "de" | "en" = "fa"
) => {
  if (typeof window !== "undefined" && window.localStorage) {
    window.localStorage.setItem("leitner_ui_language", lang);
  }
  return renderToString(<LanguageProvider>{element}</LanguageProvider>);
};

describe("SessionSetupTabs — Study Mode & Quick Review Setup Navigation", () => {
  let repo: ISettingsRepository;

  beforeEach(() => {
    const local = createMemoryStorage();
    const session = createMemoryStorage();
    vi.stubGlobal("window", {
      localStorage: local,
      sessionStorage: session,
      dispatchEvent: vi.fn(),
    });
    vi.stubGlobal("localStorage", local);
    vi.stubGlobal("sessionStorage", session);

    repo = createInMemorySettingsRepo({
      study: {
        ...DEFAULT_SETTINGS.study,
        selectedBoxes: [4],
        cardAmountMode: "30",
        customAmount: 25,
        defaultFrontMode: "word",
        autoPlayAudioOnReveal: true,
        autoPlayAudioOnCardAppearance: false,
        autoPlayExampleOnReveal: true,
        autoPlayTransformedExampleOnReveal: false,
        autoPlayGrammarFormOnReveal: false,
        autoPlayPersianMeaningOnReveal: false,
        keepScreenAwake: true,
      },
      quickReview: {
        ...DEFAULT_QUICK_REVIEW_PREFERENCES,
        source: 5,
        amountMode: "20",
        frontMode: "word-meaning",
      },
    });
  });

  it("renders both segmented tabs with localized labels and active aria-selected state across fa, en, and de", () => {
    const htmlStudy = renderWithLanguage(
      <SessionSetupTabs activeTab="study" onSelectTab={() => {}} />,
      "fa"
    );
    expect(htmlStudy).toContain(fa.studySetup.tabStudyMode);
    expect(htmlStudy).toContain(fa.studySetup.tabQuickReview);
    expect(htmlStudy).toContain("مطالعه لایتنر");
    expect(htmlStudy).toContain("مرور سریع");
    expect(htmlStudy).toContain('data-testid="setup-tab-study"');
    expect(htmlStudy).toContain('data-testid="setup-tab-quick-review"');
    expect(htmlStudy).toContain(
      'role="tab" aria-selected="true" data-testid="setup-tab-study"'
    );
    expect(htmlStudy).toContain(
      'role="tab" aria-selected="false" data-testid="setup-tab-quick-review"'
    );

    const htmlQR = renderWithLanguage(
      <SessionSetupTabs activeTab="quick-review" onSelectTab={() => {}} />,
      "fa"
    );
    expect(htmlQR).toContain(
      'role="tab" aria-selected="false" data-testid="setup-tab-study"'
    );
    expect(htmlQR).toContain(
      'role="tab" aria-selected="true" data-testid="setup-tab-quick-review"'
    );

    expect(en.studySetup.tabStudyMode).toBe("Study Mode");
    expect(en.studySetup.tabQuickReview).toBe("Quick Review");
    expect(de.studySetup.tabStudyMode).toBe("Leitner-Lernmodus");
    expect(de.studySetup.tabQuickReview).toBe("Schnellwiederholung");
  });

  it("Scenario 1: Home -> Box 1..5 or All Boxes -> Study Setup -> Quick Review tab carries selected box into Quick Review", () => {
    for (const boxNum of [1, 2, 3, 4, 5] as LeitnerBoxNumber[]) {
      const parsedStudyBoxes = parseStudyBoxParam(String(boxNum));
      expect(parsedStudyBoxes).toEqual([boxNum]);

      const qrUrl = buildQuickReviewSetupTargetUrl({
        rawBoxParam: String(boxNum),
        boxOverrideActive: true,
        selectedBoxes: parsedStudyBoxes!,
      });
      expect(qrUrl).toBe(`/quick-review/setup?box=${boxNum}`);

      expect(parseQuickReviewSourceParam(String(boxNum))).toBe(boxNum);

      const studyUrl = buildStudySetupTargetUrl({
        rawBoxParam: String(boxNum),
        rawSourceParam: null,
        sourceOverrideActive: true,
        source: boxNum,
      });
      expect(studyUrl).toBe(`/study/setup?box=${boxNum}`);
    }

    // All Boxes option ("all" / [])
    expect(parseStudyBoxParam("all")).toEqual([]);
    const qrAllUrl = buildQuickReviewSetupTargetUrl({
      rawBoxParam: "1",
      boxOverrideActive: true,
      selectedBoxes: [],
    });
    expect(qrAllUrl).toBe("/quick-review/setup?box=all");
    expect(parseQuickReviewSourceParam("all")).toBe("all");

    const studyAllUrl = buildStudySetupTargetUrl({
      rawBoxParam: "all",
      rawSourceParam: null,
      sourceOverrideActive: true,
      source: "all",
    });
    expect(studyAllUrl).toBe("/study/setup?box=all");
  });

  it("Scenario 2: General Quick Review Setup -> Study tab and General Study Setup -> Quick Review tab navigate directly without box override", () => {
    const qrTarget = buildQuickReviewSetupTargetUrl({
      rawBoxParam: null,
      boxOverrideActive: false,
      selectedBoxes: [4],
    });
    expect(qrTarget).toBe("/quick-review/setup");

    const studyTarget = buildStudySetupTargetUrl({
      rawBoxParam: null,
      rawSourceParam: null,
      sourceOverrideActive: false,
      source: 5,
    });
    expect(studyTarget).toBe("/study/setup");
  });

  it("Scenario 3, 4 & 5: Switching tabs preserves independent Study Mode and Quick Review preferences and does not start or overwrite sessions", async () => {
    const existingQRSession = {
      cardIds: ["card-1", "card-2"],
      currentIndex: 1,
      frontMode: "word" as const,
      playbackMode: "manual" as const,
      durationSeconds: 3,
      isPlaying: false,
      audioSettings: DEFAULT_QUICK_REVIEW_AUDIO,
    };
    SessionPreferencesService.saveActiveQuickReviewSession(existingQRSession);

    for (let i = 0; i < 3; i++) {
      const toQR = buildQuickReviewSetupTargetUrl({
        rawBoxParam: "1",
        boxOverrideActive: true,
        selectedBoxes: [1],
      });
      expect(toQR).toBe("/quick-review/setup?box=1");

      const toStudy = buildStudySetupTargetUrl({
        rawBoxParam: "1",
        rawSourceParam: null,
        sourceOverrideActive: true,
        source: 1,
      });
      expect(toStudy).toBe("/study/setup?box=1");
    }

    const loadedStudy = await SessionPreferencesService.loadStudyPreferences(
      null,
      repo
    );
    expect(loadedStudy.preferences.selectedBoxes).toEqual([4]);
    expect(loadedStudy.preferences.cardAmountMode).toBe("30");
    expect(loadedStudy.preferences.frontMode).toBe("word");
    expect(loadedStudy.preferences.autoPlayExampleOnReveal).toBe(true);

    const loadedQR =
      await SessionPreferencesService.loadQuickReviewPreferences(
        10,
        null,
        repo
      );
    expect(loadedQR.preferences.source).toBe(5);
    expect(loadedQR.preferences.amountMode).toBe("20");
    expect(loadedQR.preferences.frontMode).toBe("word-meaning");

    expect(SessionPreferencesService.loadActiveQuickReviewSession()).toEqual(
      existingQRSession
    );
    expect(SessionPreferencesService.loadActiveStudySession()).toBeNull();
  });

  it("Quick Review Completion Screen: provides localized Back to Quick Review and Back to Home labels and clears finished session while restoring last-used settings", async () => {
    expect(fa.quickReview.backToQuickReview).toBe("بازگشت به مرور سریع");
    expect(fa.quickReview.backToHome).toBe("بازگشت به خانه");

    expect(en.quickReview.backToQuickReview).toBe("Back to Quick Review");
    expect(en.quickReview.backToHome).toBe("Back to Home");

    expect(de.quickReview.backToQuickReview).toBe("Zur Schnellwiederholung");
    expect(de.quickReview.backToHome).toBe("Zur Startseite");

    SessionPreferencesService.saveActiveQuickReviewSession({
      cardIds: ["card-1"],
      currentIndex: 0,
      frontMode: "word",
      playbackMode: "manual",
      durationSeconds: 3,
      isPlaying: false,
      audioSettings: DEFAULT_QUICK_REVIEW_AUDIO,
    });
    expect(
      SessionPreferencesService.loadActiveQuickReviewSession()
    ).not.toBeNull();

    // When session completes or user clicks Back to Quick Review / Back to Home, session is cleared
    SessionPreferencesService.clearActiveQuickReviewSession();
    expect(SessionPreferencesService.loadActiveQuickReviewSession()).toBeNull();

    // Returning to /quick-review/setup restores the user's last-used settings
    const loadedQR =
      await SessionPreferencesService.loadQuickReviewPreferences(
        10,
        null,
        repo
      );
    expect(loadedQR.preferences.source).toBe(5);
    expect(loadedQR.preferences.amountMode).toBe("20");
    expect(loadedQR.preferences.frontMode).toBe("word-meaning");
  });

  it("validates custom numeric quantity input freely without clamping and supports Persian/Arabic digits", () => {
    expect(validatePositiveWholeNumber("15")).toEqual({
      isValid: true,
      value: 15,
    });
    expect(validatePositiveWholeNumber("۲۵")).toEqual({
      isValid: true,
      value: 25,
    });
    expect(validatePositiveWholeNumber("  7 ")).toEqual({
      isValid: true,
      value: 7,
    });
    expect(validatePositiveWholeNumber("")).toEqual({
      isValid: false,
      value: null,
    });
    expect(validatePositiveWholeNumber("0")).toEqual({
      isValid: false,
      value: null,
    });
    expect(validatePositiveWholeNumber("۰")).toEqual({
      isValid: false,
      value: null,
    });
    expect(validatePositiveWholeNumber("-5")).toEqual({
      isValid: false,
      value: null,
    });
    expect(validatePositiveWholeNumber("3.5")).toEqual({
      isValid: false,
      value: null,
    });
    expect(validatePositiveWholeNumber("abc")).toEqual({
      isValid: false,
      value: null,
    });
  });

  it("provides simplified audio and additional settings labels across Persian, English, and German", () => {
    expect(fa.quickReview.shortWordAudio).toBe("واژه آلمانی");
    expect(fa.quickReview.shortMeaningAudio).toBe("معنی");
    expect(fa.quickReview.shortPartizipAudio).toBe("Partizip II / شکل جمع");
    expect(fa.quickReview.shortExampleAudio).toBe("مثال آلمانی");
    expect(fa.quickReview.shortTransformedExampleAudio).toBe(
      "مثال گذشته / جمع"
    );
    expect(fa.quickReview.shortAudioInterval).toBe("فاصله بین صوت‌ها");
    expect(fa.quickReview.periodicPauseShortSub).toBe(
      "توقف پس از هر چند کارت برای حفظ تمرکز و امکان مرور دوباره"
    );

    expect(en.quickReview.shortWordAudio).toBe("German Word");
    expect(en.quickReview.shortMeaningAudio).toBe("Meaning");
    expect(en.quickReview.shortPartizipAudio).toBe("Partizip II / Plural");
    expect(en.quickReview.shortExampleAudio).toBe("German Example");
    expect(en.quickReview.shortTransformedExampleAudio).toBe(
      "Perfekt / Plural Example"
    );

    expect(de.quickReview.shortWordAudio).toBe("Deutsches Wort");
    expect(de.quickReview.shortMeaningAudio).toBe("Bedeutung");
    expect(de.quickReview.shortPartizipAudio).toBe("Partizip II / Pluralform");
    expect(de.quickReview.shortExampleAudio).toBe("Deutsches Beispiel");
    expect(de.quickReview.shortTransformedExampleAudio).toBe(
      "Perfekt- / Pluralbeispiel"
    );
  });
});

describe("Quick Review — Context-Aware Setup Defaults", () => {
  let repo: ISettingsRepository;

  const customSavedPrefs = {
    ...DEFAULT_QUICK_REVIEW_PREFERENCES,
    source: 5 as const,
    dueDateFilter: "all" as const,
    selectionMode: "range" as const,
    amountMode: "custom" as const,
    customAmount: 14,
    fromCard: 3,
    toCard: 12,
    rangeCustomized: true,
    direction: "desc" as const,
    frontMode: "word-meaning" as const,
    durationSeconds: 7,
    isCustomDuration: true,
    isCustomAudioInterval: true,
    keepScreenAwake: false,
    backgroundPlayback: true,
    periodicPauseEnabled: true,
    periodicPauseInterval: 12,
    isCustomPeriodicPause: true,
    periodicPauseSoundEnabled: false,
  };

  const customAudio = {
    ...DEFAULT_QUICK_REVIEW_AUDIO,
    word: true,
    persianMeaning: true,
    germanExample: true,
    transformedExample: true,
    partizipII: false,
    intervalSeconds: 2.5,
  };

  beforeEach(() => {
    const local = createMemoryStorage();
    const session = createMemoryStorage();
    vi.stubGlobal("window", {
      localStorage: local,
      sessionStorage: session,
      dispatchEvent: vi.fn(),
    });
    vi.stubGlobal("localStorage", local);
    vi.stubGlobal("sessionStorage", session);

    repo = createInMemorySettingsRepo({
      study: {
        ...DEFAULT_SETTINGS.study,
        selectedBoxes: [2],
        cardAmountMode: "due",
        customAmount: 18,
        defaultFrontMode: "cloze",
      },
      quickReview: customSavedPrefs,
      quickReviewAudio: customAudio,
    });
  });

  it("1. Entry from Home -> Quick Review restores ALL last-used Quick Review preferences", async () => {
    const loaded = await SessionPreferencesService.loadQuickReviewPreferences(
      20,
      null,
      repo
    );
    const resolved = resolveQuickReviewSetupContext(
      loaded.preferences,
      null,
      null
    );

    expect(resolved.boxContextOverrideActive).toBe(false);
    expect(resolved.sourceOverrideActive).toBe(false);
    expect(resolved.effectivePreferences).toEqual({
      ...customSavedPrefs,
      playbackMode: "auto",
    });
    expect(loaded.audioSettings).toEqual({
      ...customAudio,
      sequence: [
        { id: "qr_0_word", type: "word", enabled: true },
        { id: "qr_1_partizipII", type: "partizipII", enabled: false },
        { id: "qr_2_persianMeaning", type: "persianMeaning", enabled: true },
        { id: "qr_3_germanExample", type: "germanExample", enabled: true },
        {
          id: "qr_4_transformedExample",
          type: "transformedExample",
          enabled: true,
        },
      ],
    });
  });

  it("2 & 3. Entry from Leitner Box 1 or Box 4 applies box, due_through_today, and count/all while preserving other preferences", async () => {
    const loaded = await SessionPreferencesService.loadQuickReviewPreferences(
      20,
      null,
      repo
    );

    for (const box of [1, 4] as LeitnerBoxNumber[]) {
      const qrUrl = buildQuickReviewSetupTargetUrl({
        rawBoxParam: String(box),
        boxOverrideActive: true,
        selectedBoxes: [box],
      });
      expect(qrUrl).toBe(`/quick-review/setup?box=${box}`);

      const resolved = resolveQuickReviewSetupContext(
        loaded.preferences,
        String(box),
        null
      );

      expect(resolved.boxContextOverrideActive).toBe(true);
      expect(resolved.sourceOverrideActive).toBe(true);
      expect(resolved.effectivePreferences.source).toBe(box);
      expect(resolved.effectivePreferences.dueDateFilter).toBe(
        "due_through_today"
      );
      expect(resolved.effectivePreferences.selectionMode).toBe("count");
      expect(resolved.effectivePreferences.amountMode).toBe("all");

      // Unrelated preferences must remain untouched
      expect(resolved.effectivePreferences.direction).toBe("desc");
      expect(resolved.effectivePreferences.frontMode).toBe("word-meaning");
      expect(resolved.effectivePreferences.durationSeconds).toBe(7);
      expect(resolved.effectivePreferences.periodicPauseEnabled).toBe(true);
      expect(resolved.effectivePreferences.periodicPauseInterval).toBe(12);
      expect(resolved.effectivePreferences.periodicPauseSoundEnabled).toBe(
        false
      );
      expect(resolved.effectivePreferences.backgroundPlayback).toBe(true);
      expect(resolved.effectivePreferences.keepScreenAwake).toBe(false);
      expect(loaded.audioSettings).toEqual({
        ...customAudio,
        sequence: [
          { id: "qr_0_word", type: "word", enabled: true },
          { id: "qr_1_partizipII", type: "partizipII", enabled: false },
          { id: "qr_2_persianMeaning", type: "persianMeaning", enabled: true },
          { id: "qr_3_germanExample", type: "germanExample", enabled: true },
          {
            id: "qr_4_transformedExample",
            type: "transformedExample",
            enabled: true,
          },
        ],
      });
    }

    // Starred / All Boxes params do NOT trigger box-entry due/all overrides
    const starredResolved = resolveQuickReviewSetupContext(
      loaded.preferences,
      null,
      "starred"
    );
    expect(starredResolved.boxContextOverrideActive).toBe(false);
    expect(starredResolved.sourceOverrideActive).toBe(true);
    expect(starredResolved.effectivePreferences.source).toBe("starred");
    expect(starredResolved.effectivePreferences.dueDateFilter).toBe("all");
    expect(starredResolved.effectivePreferences.selectionMode).toBe("range");
  });

  it("4 & 5. Returning Home -> Quick Review after box entry (even with manual filter/frontMode edits) preserves global saved selection preferences", async () => {
    const loaded = await SessionPreferencesService.loadQuickReviewPreferences(
      20,
      null,
      repo
    );
    const box3Context = resolveQuickReviewSetupContext(
      loaded.preferences,
      "3",
      null
    );

    // User manually switches dueDateFilter to "all" and amountMode to "custom" (5) during Box 3 entry
    const manualSelectionStep = mergeQuickReviewPreferenceUpdate({
      currentEffective: box3Context.effectivePreferences,
      savedBaseline: box3Context.savedBaselinePreferences,
      patch: {
        dueDateFilter: "all",
        amountMode: "custom",
        customAmount: 5,
      },
      boxContextOverrideActive: true,
      sourceOverrideActive: true,
    });

    expect(manualSelectionStep.nextEffective.dueDateFilter).toBe("all");
    expect(manualSelectionStep.nextEffective.amountMode).toBe("custom");
    expect(manualSelectionStep.nextEffective.customAmount).toBe(5);
    expect(manualSelectionStep.shouldPersistGlobal).toBe(false);
    expect(manualSelectionStep.nextSavedBaseline).toEqual(
      box3Context.savedBaselinePreferences
    );

    // User also changes a non-contextual setting (frontMode) during Box 3 entry
    const sharedPrefStep = mergeQuickReviewPreferenceUpdate({
      currentEffective: manualSelectionStep.nextEffective,
      savedBaseline: manualSelectionStep.nextSavedBaseline,
      patch: { frontMode: "cloze" },
      boxContextOverrideActive: true,
      sourceOverrideActive: true,
    });

    expect(sharedPrefStep.shouldPersistGlobal).toBe(true);
    expect(sharedPrefStep.nextSavedBaseline.frontMode).toBe("cloze");
    // Global saved selection fields MUST stay untouched
    expect(sharedPrefStep.nextSavedBaseline.source).toBe(5);
    expect(sharedPrefStep.nextSavedBaseline.dueDateFilter).toBe("all");
    expect(sharedPrefStep.nextSavedBaseline.selectionMode).toBe("range");
    expect(sharedPrefStep.nextSavedBaseline.amountMode).toBe("custom");
    expect(sharedPrefStep.nextSavedBaseline.customAmount).toBe(14);
    expect(sharedPrefStep.nextSavedBaseline.fromCard).toBe(3);
    expect(sharedPrefStep.nextSavedBaseline.toCard).toBe(12);

    await SessionPreferencesService.persistQuickReviewPreferences(
      sharedPrefStep.nextSavedBaseline,
      loaded.audioSettings,
      loaded.appSettings,
      null,
      repo
    );

    // User later returns via Home -> Quick Review (no query params)
    const reloaded = await SessionPreferencesService.loadQuickReviewPreferences(
      20,
      null,
      repo
    );
    const homeContext = resolveQuickReviewSetupContext(
      reloaded.preferences,
      null,
      null
    );

    expect(homeContext.boxContextOverrideActive).toBe(false);
    expect(homeContext.effectivePreferences.source).toBe(5);
    expect(homeContext.effectivePreferences.dueDateFilter).toBe("all");
    expect(homeContext.effectivePreferences.selectionMode).toBe("range");
    expect(homeContext.effectivePreferences.amountMode).toBe("custom");
    expect(homeContext.effectivePreferences.customAmount).toBe(14);
    expect(homeContext.effectivePreferences.fromCard).toBe(3);
    expect(homeContext.effectivePreferences.toCard).toBe(12);
    expect(homeContext.effectivePreferences.frontMode).toBe("cloze");
  });

  it("6. Empty due cards in selected box shows 0 eligible cards without including future cards", () => {
    const today = "2026-10-29";
    const cards: Flashcard[] = [
      {
        id: "box3-future-1",
        learningLanguage: "de",
        explanationLanguage: "fa",
        term: "anfangen",
        canonicalForm: "anfangen",
        partOfSpeech: "verb",
        primaryMeaning: "شروع کردن",
        exampleFull: "Wir fangen morgen an.",
        exampleCloze: "Wir [...] morgen an.",
        exampleTranslation: "ما فردا شروع می‌کنیم.",
        grammar: { kind: "verb" },
        similarWords: [],
        explanation: "",
        templateId: "1",
        templateVersion: 1,
        createdAt: "2026-01-01",
        updatedAt: "2026-01-01",
      },
    ];
    const states = new Map<string, LeitnerState>([
      [
        "box3-future-1",
        {
          cardId: "box3-future-1",
          box: 3,
          nextReviewDate: "2026-11-02",
          createdAt: "2026-01-01",
          updatedAt: "2026-01-01",
        },
      ],
    ]);

    const resolved = resolveQuickReviewSetupContext(
      customSavedPrefs,
      "3",
      null
    );
    const eligible = cards.filter((card) => {
      const state = states.get(card.id);
      if (!state || state.box !== resolved.effectivePreferences.source) {
        return false;
      }
      if (resolved.effectivePreferences.dueDateFilter === "due_through_today") {
        return String(state.nextReviewDate).slice(0, 10) <= today;
      }
      return true;
    });

    expect(resolved.effectivePreferences.source).toBe(3);
    expect(resolved.effectivePreferences.dueDateFilter).toBe(
      "due_through_today"
    );
    expect(resolved.effectivePreferences.amountMode).toBe("all");
    expect(eligible).toHaveLength(0);
  });

  it("7. Unfinished active Quick Review session and Study Mode preferences remain preserved and isolated from newly selected box", async () => {
    const unfinishedSession = {
      cardIds: ["card-box5-a", "card-box5-b"],
      currentIndex: 1,
      frontMode: "word" as const,
      playbackMode: "auto" as const,
      durationSeconds: 4,
      isPlaying: false,
      audioSettings: DEFAULT_QUICK_REVIEW_AUDIO,
    };
    SessionPreferencesService.saveActiveQuickReviewSession(unfinishedSession);

    const loadedStudy = await SessionPreferencesService.loadStudyPreferences(
      null,
      repo
    );
    const loadedQR = await SessionPreferencesService.loadQuickReviewPreferences(
      20,
      null,
      repo
    );

    const box2Context = resolveQuickReviewSetupContext(
      loadedQR.preferences,
      "2",
      null
    );

    expect(box2Context.effectivePreferences.source).toBe(2);
    expect(box2Context.effectivePreferences.dueDateFilter).toBe(
      "due_through_today"
    );
    expect(box2Context.effectivePreferences.selectionMode).toBe("count");
    expect(box2Context.effectivePreferences.amountMode).toBe("all");

    // Unfinished session remains intact for Resume banner without overriding Box 2 selection
    expect(SessionPreferencesService.loadActiveQuickReviewSession()).toEqual(
      unfinishedSession
    );
    // Study Mode preferences remain independent
    expect(loadedStudy.preferences.selectedBoxes).toEqual([2]);
    expect(loadedStudy.preferences.customAmount).toBe(18);
  });
});

