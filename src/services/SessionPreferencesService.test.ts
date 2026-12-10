import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  SessionPreferencesService,
  normalizeStudyPreferences,
  normalizeQuickReviewPreferences,
  type StudySetupPreferences,
} from "./SessionPreferencesService";
import { DEFAULT_SETTINGS, type ISettingsRepository } from "../repositories";
import {
  DEFAULT_QUICK_REVIEW_AUDIO,
  DEFAULT_QUICK_REVIEW_PREFERENCES,
  type AppSettings,
  type QuickReviewPreferences,
  type QuickReviewSession,
  type StudySession,
} from "../types";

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

function createInMemorySettingsRepo(initial?: Partial<AppSettings>): ISettingsRepository {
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

describe("SessionPreferencesService", () => {
  beforeEach(() => {
    const local = createMemoryStorage();
    const session = createMemoryStorage();
    vi.stubGlobal("window", {
      localStorage: local,
      sessionStorage: session,
      dispatchEvent: vi.fn(),
    });
  });

  it("falls back to Study Mode defaults when no saved preferences exist", async () => {
    const repo = createInMemorySettingsRepo();
    const { preferences } = await SessionPreferencesService.loadStudyPreferences(
      null,
      repo
    );

    expect(preferences).toEqual({
      selectedBoxes: [],
      cardAmountMode: "due",
      customAmount: 20,
      frontMode: "cloze",
      autoPlayAudio: true,
      autoPlayAudioOnCardAppearance: false,
      autoPlayExampleOnReveal: false,
      autoPlayTransformedExampleOnReveal: false,
      autoPlayGrammarFormOnReveal: false,
      autoPlayPersianMeaningOnReveal: false,
      revealAudioSequence: [
        { id: "study_0_word", type: "word", enabled: true },
        { id: "study_1_partizipII", type: "partizipII", enabled: false },
        { id: "study_2_persianMeaning", type: "persianMeaning", enabled: false },
        { id: "study_3_germanExample", type: "germanExample", enabled: false },
        {
          id: "study_4_transformedExample",
          type: "transformedExample",
          enabled: false,
        },
      ],
      keepScreenAwake: true,
    });
  });

  it("persists and restores all Study Mode settings across reloads", async () => {
    const repo = createInMemorySettingsRepo();
    const customStudyPrefs: StudySetupPreferences = {
      selectedBoxes: [4, 2, 2, 99],
      cardAmountMode: "custom",
      customAmount: 45,
      frontMode: "word-meaning",
      autoPlayAudio: false,
      autoPlayAudioOnCardAppearance: true,
      autoPlayExampleOnReveal: true,
      autoPlayTransformedExampleOnReveal: true,
      autoPlayGrammarFormOnReveal: true,
      autoPlayPersianMeaningOnReveal: true,
      revealAudioSequence: [
        { id: "s1", type: "word", enabled: false },
        { id: "s2", type: "partizipII", enabled: true },
        { id: "s3", type: "persianMeaning", enabled: true },
        { id: "s4", type: "germanExample", enabled: true },
        { id: "s5", type: "transformedExample", enabled: true },
      ],
      keepScreenAwake: false,
    };

    await SessionPreferencesService.persistStudyPreferences(
      customStudyPrefs,
      await repo.get(),
      "user-1",
      repo
    );

    // Clear in-memory / session state to simulate app restart while repo + localStorage persist
    window.sessionStorage.clear();

    const { preferences: restored } =
      await SessionPreferencesService.loadStudyPreferences("user-1", repo);

    expect(restored).toEqual({
      selectedBoxes: [2, 4],
      cardAmountMode: "custom",
      customAmount: 45,
      frontMode: "word-meaning",
      autoPlayAudio: false,
      autoPlayAudioOnCardAppearance: true,
      autoPlayExampleOnReveal: true,
      autoPlayTransformedExampleOnReveal: true,
      autoPlayGrammarFormOnReveal: true,
      autoPlayPersianMeaningOnReveal: true,
      revealAudioSequence: [
        { id: "s1", type: "word", enabled: false },
        { id: "s2", type: "partizipII", enabled: true },
        { id: "s3", type: "persianMeaning", enabled: true },
        { id: "s4", type: "germanExample", enabled: true },
        { id: "s5", type: "transformedExample", enabled: true },
      ],
      keepScreenAwake: false,
    });
  });

  it("keeps Study Mode and Quick Review preferences completely separate", async () => {
    const repo = createInMemorySettingsRepo();

    await SessionPreferencesService.persistStudyPreferences(
      {
        selectedBoxes: [1, 3],
        cardAmountMode: "30",
        customAmount: 20,
        frontMode: "word",
        autoPlayAudio: false,
        autoPlayAudioOnCardAppearance: true,
        autoPlayExampleOnReveal: false,
        autoPlayTransformedExampleOnReveal: false,
        autoPlayGrammarFormOnReveal: false,
        autoPlayPersianMeaningOnReveal: false,
        revealAudioSequence: [
          { id: "study_0_word", type: "word", enabled: false },
          { id: "study_1_partizipII", type: "partizipII", enabled: false },
          { id: "study_2_persianMeaning", type: "persianMeaning", enabled: false },
          { id: "study_3_germanExample", type: "germanExample", enabled: false },
          {
            id: "study_4_transformedExample",
            type: "transformedExample",
            enabled: false,
          },
        ],
        keepScreenAwake: false,
      },
      await repo.get(),
      "user-1",
      repo
    );

    const qrPrefs: QuickReviewPreferences = {
      ...DEFAULT_QUICK_REVIEW_PREFERENCES,
      source: "starred",
      starredFilter: "due_today",
      dueDateFilter: "due_exactly_today",
      selectionMode: "range",
      fromCard: 5,
      toCard: 25,
      rangeCustomized: true,
      direction: "desc",
      frontMode: "cloze",
      playbackMode: "manual",
      durationSeconds: 12,
      isCustomDuration: true,
      isCustomAudioInterval: true,
      keepScreenAwake: true,
    };

    await SessionPreferencesService.persistQuickReviewPreferences(
      qrPrefs,
      {
        word: false,
        persianMeaning: true,
        germanExample: true,
        partizipII: false,
        intervalSeconds: 2.5,
      },
      await repo.get(),
      "user-1",
      repo
    );

    const studyLoaded = await SessionPreferencesService.loadStudyPreferences(
      "user-1",
      repo
    );
    const qrLoaded = await SessionPreferencesService.loadQuickReviewPreferences(
      100,
      "user-1",
      repo
    );

    expect(studyLoaded.preferences.frontMode).toBe("word");
    expect(studyLoaded.preferences.keepScreenAwake).toBe(false);
    expect(studyLoaded.preferences.selectedBoxes).toEqual([1, 3]);

    expect(qrLoaded.preferences.frontMode).toBe("cloze");
    expect(qrLoaded.preferences.keepScreenAwake).toBe(true);
    expect(qrLoaded.preferences.source).toBe("starred");
    expect(qrLoaded.preferences.starredFilter).toBe("due_today");
    expect(qrLoaded.preferences.dueDateFilter).toBe("due_exactly_today");
    expect(qrLoaded.preferences.selectionMode).toBe("range");
    expect(qrLoaded.preferences.fromCard).toBe(5);
    expect(qrLoaded.preferences.toCard).toBe(25);
    expect(qrLoaded.preferences.direction).toBe("desc");
    expect(qrLoaded.preferences.playbackMode).toBe("manual");
    expect(qrLoaded.preferences.durationSeconds).toBe(12);
    expect(qrLoaded.preferences.isCustomDuration).toBe(true);
    expect(qrLoaded.preferences.isCustomAudioInterval).toBe(true);
    expect(qrLoaded.audioSettings).toEqual({
      word: false,
      persianMeaning: true,
      germanExample: true,
      transformedExample: false,
      partizipII: false,
      intervalSeconds: 2.5,
      sequence: [
        { id: "qr_0_word", type: "word", enabled: false },
        { id: "qr_1_partizipII", type: "partizipII", enabled: false },
        { id: "qr_2_persianMeaning", type: "persianMeaning", enabled: true },
        { id: "qr_3_germanExample", type: "germanExample", enabled: true },
        {
          id: "qr_4_transformedExample",
          type: "transformedExample",
          enabled: false,
        },
      ],
    });
  });

  it("recalculates uncustomized card range dynamically and clamps invalid saved bounds cleanly", () => {
    const settingsWithUncustomizedRange: AppSettings = {
      ...DEFAULT_SETTINGS,
      quickReview: {
        ...DEFAULT_QUICK_REVIEW_PREFERENCES,
        selectionMode: "range",
        fromCard: 1,
        toCard: 12,
        rangeCustomized: false,
        direction: "desc",
      },
    };

    const expanded = normalizeQuickReviewPreferences(
      settingsWithUncustomizedRange,
      85
    );
    expect(expanded.preferences.fromCard).toBe(1);
    expect(expanded.preferences.toCard).toBe(85);
    expect(expanded.preferences.direction).toBe("desc");

    // Now test customized range when cards are deleted so deck shrinks below saved from/to
    const settingsWithOutOfBoundsRange: AppSettings = {
      ...DEFAULT_SETTINGS,
      quickReview: {
        ...DEFAULT_QUICK_REVIEW_PREFERENCES,
        source: 3,
        selectionMode: "range",
        fromCard: 40,
        toCard: 90,
        rangeCustomized: true,
        playbackMode: "manual",
      },
    };

    const clamped = normalizeQuickReviewPreferences(
      settingsWithOutOfBoundsRange,
      25
    );
    expect(clamped.preferences.fromCard).toBe(25);
    expect(clamped.preferences.toCard).toBe(25);
    // Unrelated saved settings remain intact
    expect(clamped.preferences.source).toBe(3);
    expect(clamped.preferences.playbackMode).toBe("manual");
  });

  it("handles corrupt or partial Study Mode settings with field-level fallbacks only", () => {
    const partialSettings: AppSettings = {
      ...DEFAULT_SETTINGS,
      study: {
        ...DEFAULT_SETTINGS.study,
        selectedBoxes: [5, -1, 2, 7] as unknown as number[],
        cardAmountMode: "invalid" as unknown as "due",
        customAmount: -5,
        defaultFrontMode: "word",
        autoPlayExampleOnReveal: true,
      },
    };

    const normalized = normalizeStudyPreferences(partialSettings);
    expect(normalized.selectedBoxes).toEqual([2, 5]);
    expect(normalized.cardAmountMode).toBe("due");
    expect(normalized.customAmount).toBe(20);
    expect(normalized.frontMode).toBe("word");
    expect(normalized.autoPlayExampleOnReveal).toBe(true);
  });

  it("flushes debounced Quick Review writes and preserves range during runtime audio patches", async () => {
    vi.useFakeTimers();
    try {
      const repo = createInMemorySettingsRepo();
      const prefs: QuickReviewPreferences = {
        ...DEFAULT_QUICK_REVIEW_PREFERENCES,
        selectionMode: "range",
        fromCard: 10,
        toCard: 50,
        rangeCustomized: true,
      };

      const savePromise = SessionPreferencesService.persistQuickReviewPreferences(
        prefs,
        DEFAULT_QUICK_REVIEW_AUDIO,
        await repo.get(),
        "user-2",
        repo,
        { debounceMs: 300 }
      );

      // Pending sync is immediately true in local cache
      expect(
        SessionPreferencesService.hasPendingSync("quickReview", "user-2")
      ).toBe(true);

      await SessionPreferencesService.flushQuickReviewPreferences();
      await savePromise;

      expect(
        SessionPreferencesService.hasPendingSync("quickReview", "user-2")
      ).toBe(false);

      // Runtime patch from player should update audio without squashing fromCard/toCard
      await SessionPreferencesService.patchQuickReviewRuntimeSettings(
        {
          audioSettings: {
            ...DEFAULT_QUICK_REVIEW_AUDIO,
            germanExample: true,
            intervalSeconds: 3,
          },
          keepScreenAwake: false,
        },
        "user-2",
        repo
      );

      const reloaded =
        await SessionPreferencesService.loadQuickReviewPreferences(
          100,
          "user-2",
          repo
        );
      expect(reloaded.preferences.fromCard).toBe(10);
      expect(reloaded.preferences.toCard).toBe(50);
      expect(reloaded.preferences.rangeCustomized).toBe(true);
      expect(reloaded.preferences.keepScreenAwake).toBe(false);
      expect(reloaded.preferences.isCustomAudioInterval).toBe(true);
      expect(reloaded.audioSettings.germanExample).toBe(true);
      expect(reloaded.audioSettings.intervalSeconds).toBe(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it("persists active Study and Quick Review sessions independently of setup preferences", async () => {
    const repo = createInMemorySettingsRepo();
    await SessionPreferencesService.persistStudyPreferences(
      {
        selectedBoxes: [2],
        cardAmountMode: "20",
        customAmount: 20,
        frontMode: "word",
        autoPlayAudio: true,
        autoPlayAudioOnCardAppearance: false,
        autoPlayExampleOnReveal: false,
        autoPlayTransformedExampleOnReveal: false,
        autoPlayGrammarFormOnReveal: false,
        autoPlayPersianMeaningOnReveal: false,
        revealAudioSequence: [
          { id: "study_0_word", type: "word", enabled: true },
          { id: "study_1_partizipII", type: "partizipII", enabled: false },
          { id: "study_2_persianMeaning", type: "persianMeaning", enabled: false },
          { id: "study_3_germanExample", type: "germanExample", enabled: false },
          {
            id: "study_4_transformedExample",
            type: "transformedExample",
            enabled: false,
          },
        ],
        keepScreenAwake: true,
      },
      await repo.get(),
      null,
      repo
    );

    const studySession: StudySession = {
      id: "study-1",
      originalCardIds: ["c1", "c2", "c3"],
      queue: ["c2", "c3"],
      resolvedCardIds: ["c1"],
      totalUniqueCards: 3,
      repetitionCount: 0,
      selectedBoxes: [2],
      frontMode: "word",
      autoPlayAudio: true,
      startedAt: "2026-01-01T00:00:00.000Z",
    };

    const qrSession: QuickReviewSession = {
      cardIds: ["c10", "c11", "c12"],
      currentIndex: 2,
      playbackMode: "manual",
      durationSeconds: 5,
      isPlaying: false,
      frontMode: "cloze",
    };

    SessionPreferencesService.saveActiveStudySession(studySession);
    SessionPreferencesService.saveActiveQuickReviewSession(qrSession);

    // Simulate PWA restart wiping sessionStorage while localStorage persists
    window.sessionStorage.clear();

    expect(SessionPreferencesService.loadActiveStudySession()?.queue).toEqual([
      "c2",
      "c3",
    ]);
    expect(
      SessionPreferencesService.loadActiveQuickReviewSession()?.currentIndex
    ).toBe(2);

    // Clearing active sessions must not affect saved setup settings
    SessionPreferencesService.clearActiveStudySession();
    SessionPreferencesService.clearActiveQuickReviewSession();

    expect(SessionPreferencesService.loadActiveStudySession()).toBeNull();
    expect(SessionPreferencesService.loadActiveQuickReviewSession()).toBeNull();

    const { preferences } = await SessionPreferencesService.loadStudyPreferences(
      null,
      repo
    );
    expect(preferences.selectedBoxes).toEqual([2]);
    expect(preferences.frontMode).toBe("word");
  });

  it("defaults Quick Review backgroundPlayback to false and persists it via SessionPreferencesService", async () => {
    const repo = createInMemorySettingsRepo();

    const initial = await SessionPreferencesService.loadQuickReviewPreferences(
      50,
      "user-bg",
      repo
    );
    expect(initial.preferences.backgroundPlayback).toBe(false);

    await SessionPreferencesService.persistQuickReviewPreferences(
      {
        ...initial.preferences,
        playbackMode: "auto",
        durationSeconds: 5,
        backgroundPlayback: true,
      },
      initial.audioSettings,
      await repo.get(),
      "user-bg",
      repo
    );

    window.sessionStorage.clear();

    const restored = await SessionPreferencesService.loadQuickReviewPreferences(
      50,
      "user-bg",
      repo
    );
    expect(restored.preferences.backgroundPlayback).toBe(true);
    expect(restored.preferences.durationSeconds).toBe(5);
    expect(restored.preferences.keepScreenAwake).toBe(true);

    // Runtime toggle should update backgroundPlayback without altering other settings
    await SessionPreferencesService.patchQuickReviewRuntimeSettings(
      { backgroundPlayback: false },
      "user-bg",
      repo
    );

    const afterRuntimePatch =
      await SessionPreferencesService.loadQuickReviewPreferences(
        50,
        "user-bg",
        repo
      );
    expect(afterRuntimePatch.preferences.backgroundPlayback).toBe(false);
    expect(afterRuntimePatch.preferences.durationSeconds).toBe(5);
    expect(afterRuntimePatch.preferences.keepScreenAwake).toBe(true);
  });

  it("persists Periodic Pause preferences separately from active checkpoint session progress", async () => {
    const repo = createInMemorySettingsRepo();

    const initial = await SessionPreferencesService.loadQuickReviewPreferences(
      50,
      "user-pp",
      repo
    );
    expect(initial.preferences.periodicPauseEnabled).toBe(false);
    expect(initial.preferences.periodicPauseInterval).toBe(5);
    expect(initial.preferences.isCustomPeriodicPause).toBe(false);

    await SessionPreferencesService.persistQuickReviewPreferences(
      {
        ...initial.preferences,
        periodicPauseEnabled: true,
        periodicPauseInterval: 7,
        isCustomPeriodicPause: true,
      },
      initial.audioSettings,
      await repo.get(),
      "user-pp",
      repo
    );

    // Save an active session currently paused at checkpoint 5 of 25
    const pausedSession: QuickReviewSession = {
      cardIds: Array.from({ length: 25 }, (_, i) => `c-${i + 1}`),
      currentIndex: 4,
      playbackMode: "auto",
      durationSeconds: 3,
      isPlaying: false,
      frontMode: "cloze",
      periodicPause: {
        enabled: true,
        interval: 5,
        phase: "paused_checkpoint",
        groupStartIndex: 0,
        groupEndIndex: 4,
        nextResumeIndex: 5,
        completedUniqueCount: 5,
        repeatOffset: 0,
        repeatPassCount: 1,
      },
    };
    SessionPreferencesService.saveActiveQuickReviewSession(pausedSession);

    // Simulate full PWA restart (sessionStorage cleared)
    window.sessionStorage.clear();

    const restoredPrefs =
      await SessionPreferencesService.loadQuickReviewPreferences(
        50,
        "user-pp",
        repo
      );
    expect(restoredPrefs.preferences.periodicPauseEnabled).toBe(true);
    expect(restoredPrefs.preferences.periodicPauseInterval).toBe(7);
    expect(restoredPrefs.preferences.isCustomPeriodicPause).toBe(true);
    expect(restoredPrefs.preferences.periodicPauseSoundEnabled).toBe(true);

    const restoredSession =
      SessionPreferencesService.loadActiveQuickReviewSession();
    expect(restoredSession?.currentIndex).toBe(4);
    expect(restoredSession?.isPlaying).toBe(false);
    expect(restoredSession?.periodicPause).toEqual({
      enabled: true,
      interval: 5,
      soundEnabled: true,
      autoContinue: true,
      phase: "paused_checkpoint",
      groupStartIndex: 0,
      groupEndIndex: 4,
      nextResumeIndex: 5,
      completedUniqueCount: 5,
      repeatOffset: 0,
      repeatPassCount: 1,
    });

    // Clearing active session must leave Periodic Pause preferences intact
    SessionPreferencesService.clearActiveQuickReviewSession();
    expect(SessionPreferencesService.loadActiveQuickReviewSession()).toBeNull();

    const afterClear =
      await SessionPreferencesService.loadQuickReviewPreferences(
        50,
        "user-pp",
        repo
      );
    expect(afterClear.preferences.periodicPauseEnabled).toBe(true);
    expect(afterClear.preferences.periodicPauseInterval).toBe(7);
    expect(afterClear.preferences.isCustomPeriodicPause).toBe(true);
  });

  it("persists continuousLoop preference and restores loopCycle and selective replay state cleanly", async () => {
    const repo = createInMemorySettingsRepo();

    const initial = await SessionPreferencesService.loadQuickReviewPreferences(
      40,
      "user-loop",
      repo
    );
    expect(initial.preferences.continuousLoop).toBe(false);

    await SessionPreferencesService.persistQuickReviewPreferences(
      {
        ...initial.preferences,
        continuousLoop: true,
        periodicPauseEnabled: true,
        periodicPauseInterval: 10,
      },
      initial.audioSettings,
      await repo.get(),
      "user-loop",
      repo
    );

    const activeSession: QuickReviewSession = {
      cardIds: Array.from({ length: 20 }, (_, i) => `c-${i + 1}`),
      currentIndex: 9,
      playbackMode: "auto",
      durationSeconds: 3,
      isPlaying: true,
      frontMode: "cloze",
      continuousLoop: true,
      loopCycle: 2,
      periodicPause: {
        enabled: true,
        interval: 10,
        soundEnabled: true,
        phase: "repeating_group",
        groupStartIndex: 0,
        groupEndIndex: 9,
        nextResumeIndex: 10,
        completedUniqueCount: 10,
        repeatOffset: 1,
        repeatPassCount: 1,
        repeatMode: "selected",
        repeatCardIndices: [1, 4, 8],
        selectedCardIds: ["c-2", "c-5", "c-9", "c-invalid"],
      },
    };
    SessionPreferencesService.saveActiveQuickReviewSession(activeSession);
    window.sessionStorage.clear();

    const restoredPrefs =
      await SessionPreferencesService.loadQuickReviewPreferences(
        40,
        "user-loop",
        repo
      );
    expect(restoredPrefs.preferences.continuousLoop).toBe(true);

    const restoredSession =
      SessionPreferencesService.loadActiveQuickReviewSession();
    expect(restoredSession?.continuousLoop).toBe(true);
    expect(restoredSession?.loopCycle).toBe(2);
    expect(restoredSession?.periodicPause).toEqual({
      enabled: true,
      interval: 10,
      soundEnabled: true,
      autoContinue: true,
      phase: "repeating_group",
      groupStartIndex: 0,
      groupEndIndex: 9,
      nextResumeIndex: 10,
      completedUniqueCount: 10,
      repeatOffset: 1,
      repeatPassCount: 1,
      repeatMode: "selected",
      repeatCardIndices: [1, 4, 8],
      selectedCardIds: ["c-2", "c-5", "c-9"],
    });
  });

  it("9 & 11. Preserves disabled steps, exact order, duplicates, and Study/Quick Review isolation across persistence reloads", async () => {
    const repo = createInMemorySettingsRepo();

    const customQRSequence = [
      { id: "qr-m1", type: "persianMeaning" as const, enabled: false },
      { id: "qr-w1", type: "word" as const, enabled: true },
      { id: "qr-ex1", type: "germanExample" as const, enabled: false },
      { id: "qr-w2", type: "word" as const, enabled: true },
      { id: "qr-w3", type: "word" as const, enabled: false },
    ];

    const customStudySequence = [
      { id: "st-w1", type: "word" as const, enabled: false },
      { id: "st-m1", type: "persianMeaning" as const, enabled: false },
    ];

    const loadedQR = await SessionPreferencesService.loadQuickReviewPreferences(
      30,
      "user-seq",
      repo
    );
    await SessionPreferencesService.persistQuickReviewPreferences(
      loadedQR.preferences,
      {
        ...loadedQR.audioSettings,
        intervalSeconds: 1.5,
        sequence: customQRSequence,
      },
      await repo.get(),
      "user-seq",
      repo
    );

    const loadedStudy = await SessionPreferencesService.loadStudyPreferences(
      "user-seq",
      repo
    );
    await SessionPreferencesService.persistStudyPreferences(
      {
        ...loadedStudy.preferences,
        revealAudioSequence: customStudySequence,
      },
      await repo.get(),
      "user-seq",
      repo
    );

    // Simulate reload
    window.sessionStorage.clear();

    const reloadedQR = await SessionPreferencesService.loadQuickReviewPreferences(
      30,
      "user-seq",
      repo
    );
    const reloadedStudy = await SessionPreferencesService.loadStudyPreferences(
      "user-seq",
      repo
    );

    // Disabled steps, positions, and duplicates are strictly preserved
    expect(reloadedQR.audioSettings.sequence).toEqual(customQRSequence);
    expect(reloadedQR.audioSettings.word).toBe(true);
    expect(reloadedQR.audioSettings.persianMeaning).toBe(false);
    expect(reloadedQR.audioSettings.germanExample).toBe(false);
    expect(reloadedQR.audioSettings.intervalSeconds).toBe(1.5);

    // Study Mode stays completely isolated and supports 0 enabled steps
    expect(reloadedStudy.preferences.revealAudioSequence).toEqual(
      customStudySequence
    );
    expect(reloadedStudy.preferences.autoPlayAudio).toBe(false);
    expect(reloadedStudy.preferences.autoPlayPersianMeaningOnReveal).toBe(false);
  });

  it("persists and sanitizes Light Review session flag and graded cards across reload without altering setup preferences", async () => {
    const repo = createInMemorySettingsRepo();
    await SessionPreferencesService.persistQuickReviewPreferences(
      {
        ...DEFAULT_QUICK_REVIEW_PREFERENCES,
        durationSeconds: 12,
        continuousLoop: true,
      },
      DEFAULT_QUICK_REVIEW_AUDIO,
      await repo.get(),
      "user-lr",
      repo
    );

    const lightSession: QuickReviewSession = {
      cardIds: ["c1", "c2", "c3"],
      currentIndex: 1,
      playbackMode: "auto",
      durationSeconds: 12,
      isPlaying: true,
      frontMode: "word",
      continuousLoop: true,
      loopCycle: 1,
      isLightReview: true,
      gradedCardIds: ["c1", "c1", "invalid-id"],
      cardGradeChoices: {
        c1: "box1",
        "invalid-id": "promote",
      },
    };

    SessionPreferencesService.saveActiveQuickReviewSession(lightSession);
    window.sessionStorage.clear();

    const restored = SessionPreferencesService.loadActiveQuickReviewSession();
    expect(restored?.isLightReview).toBe(true);
    expect(restored?.gradedCardIds).toEqual(["c1"]);
    expect(restored?.cardGradeChoices).toEqual({ c1: "box1" });

    const prefsAfter = await SessionPreferencesService.loadQuickReviewPreferences(
      30,
      "user-lr",
      repo
    );
    expect(prefsAfter.preferences.durationSeconds).toBe(12);
    expect(prefsAfter.preferences.continuousLoop).toBe(true);
  });

  it("persists cardTransitionSoundEnabled and cardTransitionSound across preferences and active Quick Review sessions", async () => {
    const repo = createInMemorySettingsRepo();

    const initial = await SessionPreferencesService.loadQuickReviewPreferences(
      25,
      "user-ts",
      repo
    );
    expect(initial.preferences.cardTransitionSoundEnabled).toBe(false);
    expect(initial.preferences.cardTransitionSound).toBe("soft_tick");

    await SessionPreferencesService.persistQuickReviewPreferences(
      {
        ...initial.preferences,
        cardTransitionSoundEnabled: true,
        cardTransitionSound: "air_drop",
      },
      initial.audioSettings,
      await repo.get(),
      "user-ts",
      repo
    );

    const activeSession: QuickReviewSession = {
      cardIds: ["c1", "c2", "c3"],
      currentIndex: 0,
      playbackMode: "auto",
      durationSeconds: 3,
      isPlaying: true,
      frontMode: "cloze",
      cardTransitionSoundEnabled: true,
      cardTransitionSound: "soft_wood",
    };
    SessionPreferencesService.saveActiveQuickReviewSession(activeSession);
    window.sessionStorage.clear();

    const restoredPrefs =
      await SessionPreferencesService.loadQuickReviewPreferences(
        25,
        "user-ts",
        repo
      );
    expect(restoredPrefs.preferences.cardTransitionSoundEnabled).toBe(true);
    expect(restoredPrefs.preferences.cardTransitionSound).toBe("air_drop");

    const restoredSession =
      SessionPreferencesService.loadActiveQuickReviewSession();
    expect(restoredSession?.cardTransitionSoundEnabled).toBe(true);
    expect(restoredSession?.cardTransitionSound).toBe("soft_wood");
  });

  it("persists periodicPauseAutoContinueSeconds and checkpointMusicTrackId (ID only) across preferences and active sessions", async () => {
    const repo = createInMemorySettingsRepo();

    const initial = await SessionPreferencesService.loadQuickReviewPreferences(
      25,
      "user-music",
      repo
    );
    expect(initial.preferences.periodicPauseAutoContinueSeconds).toBe(60);
    expect(initial.preferences.checkpointMusicEnabled).toBe(false);
    expect(initial.preferences.checkpointMusicTrackId).toBe("soft_piano");

    await SessionPreferencesService.persistQuickReviewPreferences(
      {
        ...initial.preferences,
        periodicPauseEnabled: true,
        periodicPauseAutoContinue: true,
        periodicPauseAutoContinueSeconds: 45,
        checkpointMusicEnabled: true,
        checkpointMusicTrackId: "custom:my_local_track_1",
      },
      initial.audioSettings,
      await repo.get(),
      "user-music",
      repo
    );

    const activeSession: QuickReviewSession = {
      cardIds: ["c1", "c2", "c3", "c4"],
      currentIndex: 1,
      playbackMode: "auto",
      durationSeconds: 3,
      isPlaying: false,
      frontMode: "cloze",
      periodicPause: {
        enabled: true,
        interval: 2,
        soundEnabled: true,
        autoContinue: true,
        autoContinueSeconds: 45,
        musicEnabled: true,
        musicTrackId: "custom:my_local_track_1",
        phase: "paused_checkpoint",
        groupStartIndex: 0,
        groupEndIndex: 1,
        nextResumeIndex: 2,
        completedUniqueCount: 2,
        repeatOffset: 0,
        repeatPassCount: 0,
      },
    };
    SessionPreferencesService.saveActiveQuickReviewSession(activeSession);
    window.sessionStorage.clear();

    const restoredPrefs =
      await SessionPreferencesService.loadQuickReviewPreferences(
        25,
        "user-music",
        repo
      );
    expect(restoredPrefs.preferences.periodicPauseAutoContinueSeconds).toBe(45);
    expect(restoredPrefs.preferences.checkpointMusicEnabled).toBe(true);
    expect(restoredPrefs.preferences.checkpointMusicTrackId).toBe(
      "custom:my_local_track_1"
    );

    const restoredSession =
      SessionPreferencesService.loadActiveQuickReviewSession();
    expect(restoredSession?.periodicPause?.autoContinueSeconds).toBe(45);
    expect(restoredSession?.periodicPause?.musicEnabled).toBe(true);
    expect(restoredSession?.periodicPause?.musicTrackId).toBe(
      "custom:my_local_track_1"
    );
  });

  it("persists shuffle as the selected checkpointMusicTrackId across preferences and active sessions", async () => {
    const repo = createInMemorySettingsRepo();
    const initial = await SessionPreferencesService.loadQuickReviewPreferences(
      20,
      "user-shuffle",
      repo
    );

    await SessionPreferencesService.persistQuickReviewPreferences(
      {
        ...initial.preferences,
        periodicPauseEnabled: true,
        checkpointMusicEnabled: true,
        checkpointMusicTrackId: "shuffle",
      },
      initial.audioSettings,
      await repo.get(),
      "user-shuffle",
      repo
    );

    const activeSession: QuickReviewSession = {
      cardIds: ["c1", "c2", "c3"],
      currentIndex: 0,
      playbackMode: "auto",
      durationSeconds: 3,
      isPlaying: true,
      frontMode: "cloze",
      periodicPause: {
        enabled: true,
        interval: 2,
        soundEnabled: true,
        autoContinue: true,
        autoContinueSeconds: 60,
        musicEnabled: true,
        musicTrackId: "shuffle",
        phase: "normal",
        groupStartIndex: 0,
        groupEndIndex: -1,
        nextResumeIndex: 0,
        completedUniqueCount: 0,
        repeatOffset: 0,
        repeatPassCount: 0,
      },
    };
    SessionPreferencesService.saveActiveQuickReviewSession(activeSession);
    window.sessionStorage.clear();

    const restoredPrefs =
      await SessionPreferencesService.loadQuickReviewPreferences(
        20,
        "user-shuffle",
        repo
      );
    expect(restoredPrefs.preferences.checkpointMusicEnabled).toBe(true);
    expect(restoredPrefs.preferences.checkpointMusicTrackId).toBe("shuffle");

    const restoredSession =
      SessionPreferencesService.loadActiveQuickReviewSession();
    expect(restoredSession?.periodicPause?.musicTrackId).toBe("shuffle");
  });
});



