import { settingsRepo, DEFAULT_SETTINGS, type ISettingsRepository } from "../repositories";
import { parseQuickReviewSourceParam } from "../components/common/SessionSetupTabs";
import { safeSessionStorage, safeStorage } from "../utils/storage";
import {
  normalizeAutoContinueSeconds,
  normalizeSessionPeriodicPause,
  PERIODIC_PAUSE_PRESETS,
} from "../utils/quickReviewPeriodicPause";
import {
  deriveAudioBooleansFromSequence,
  resolveQuickReviewAudioSettings,
  resolveStudyRevealAudioSequence,
} from "../utils/audioSequence";
import { normalizeCardTransitionSound } from "../utils/cardTransitionSound";
import { normalizeCheckpointMusicTrackId } from "../utils/checkpointMusic";
import {
  DEFAULT_QUICK_REVIEW_AUDIO,
  DEFAULT_QUICK_REVIEW_PREFERENCES,
  type AppSettings,
  type AudioSequenceStep,
  type CardTransitionSoundId,
  type DueDateFilter,
  type FrontMode,
  type LeitnerBoxNumber,
  type QuickReviewAudioSettings,
  type QuickReviewPreferences,
  type QuickReviewSession,
  type QuickReviewSource,
  type StarredCardsFilter,
  type StudySession,
} from "../types";

export interface StudySetupPreferences {
  selectedBoxes: number[];
  cardAmountMode: "due" | "20" | "30" | "custom";
  customAmount: number;
  frontMode: FrontMode;
  autoPlayAudio: boolean;
  autoPlayAudioOnCardAppearance: boolean;
  autoPlayExampleOnReveal: boolean;
  autoPlayTransformedExampleOnReveal: boolean;
  autoPlayGrammarFormOnReveal: boolean;
  autoPlayPersianMeaningOnReveal: boolean;
  revealAudioSequence: AudioSequenceStep[];
  keepScreenAwake: boolean;
}

export interface QuickReviewResolvedPreferences {
  preferences: QuickReviewPreferences;
  audioSettings: QuickReviewAudioSettings;
}

interface CachedPayload<T> {
  data: T;
  pendingSync?: boolean;
  updatedAt: number;
}

const STUDY_PREFS_CACHE_PREFIX = "study_setup_preferences_v1";
const QUICK_REVIEW_PREFS_CACHE_PREFIX = "quick_review_setup_preferences_v1";
const LEGACY_STUDY_FRONT_MODE_KEY = "study_front_mode_preference";
const LEGACY_QR_AUDIO_KEY = "quick_review_audio_settings";
const LEGACY_QR_WAKE_KEY = "quick_review_keep_screen_awake";

export const ACTIVE_STUDY_SESSION_KEY = "active_study_session";
export const ACTIVE_QUICK_REVIEW_SESSION_KEY = "active_quick_review_session";

function getCacheKey(prefix: string, uid?: string | null): string {
  return `${prefix}:${uid || "local"}`;
}

function isValidFrontMode(value: unknown): value is FrontMode {
  return (
    value === "word" ||
    value === "cloze" ||
    value === "word-meaning" ||
    value === "word-persian"
  );
}

function normalizeSelectedBoxes(boxes: unknown): number[] {
  if (!Array.isArray(boxes)) return [];
  const valid = new Set<number>();
  for (const b of boxes) {
    const num = typeof b === "number" ? b : parseInt(String(b), 10);
    if (Number.isInteger(num) && num >= 1 && num <= 5) {
      valid.add(num);
    }
  }
  return Array.from(valid).sort((a, b) => a - b);
}

function normalizePositiveInt(value: unknown, fallback: number): number {
  const num = typeof value === "number" ? value : parseInt(String(value), 10);
  if (Number.isFinite(num) && num >= 1) {
    return Math.floor(num);
  }
  return fallback;
}

function normalizeQuickReviewSource(value: unknown): QuickReviewSource {
  if (value === "all" || value === "starred" || value === "two_stars") {
    return value;
  }
  const num = typeof value === "number" ? value : parseInt(String(value), 10);
  if (Number.isInteger(num) && num >= 1 && num <= 5) {
    return num as LeitnerBoxNumber;
  }
  return DEFAULT_QUICK_REVIEW_PREFERENCES.source;
}

function normalizeDueDateFilter(value: unknown): DueDateFilter {
  if (
    value === "all" ||
    value === "due_through_today" ||
    value === "due_exactly_today"
  ) {
    return value;
  }
  return DEFAULT_QUICK_REVIEW_PREFERENCES.dueDateFilter;
}

function normalizeStarredFilter(value: unknown): StarredCardsFilter {
  if (
    value === "all" ||
    value === "due_today" ||
    value === "due_and_seen_today"
  ) {
    return value;
  }
  return DEFAULT_QUICK_REVIEW_PREFERENCES.starredFilter;
}

function normalizeAudioSettings(
  raw?: Partial<QuickReviewAudioSettings> | null
): QuickReviewAudioSettings {
  return resolveQuickReviewAudioSettings(raw);
}

function readCachedPayload<T>(key: string): CachedPayload<T> | null {
  const raw = safeStorage.getItem(key);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as CachedPayload<T>;
    if (parsed && typeof parsed === "object" && "data" in parsed) {
      return parsed;
    }
  } catch {}
  return null;
}

function writeCachedPayload<T>(
  key: string,
  data: T,
  pendingSync: boolean
): void {
  const payload: CachedPayload<T> = {
    data,
    pendingSync,
    updatedAt: Date.now(),
  };
  safeStorage.setItem(key, JSON.stringify(payload));
}

export function normalizeStudyPreferences(
  appSettings?: AppSettings | null,
  cachedOverride?: Partial<StudySetupPreferences> | null,
  legacyFrontMode?: string | null
): StudySetupPreferences {
  const study = appSettings?.study || DEFAULT_SETTINGS.study;

  const rawFrontMode =
    cachedOverride?.frontMode ??
    (study.defaultFrontMode ||
      (isValidFrontMode(legacyFrontMode) ? legacyFrontMode : undefined));

  const frontMode: FrontMode = isValidFrontMode(rawFrontMode)
    ? rawFrontMode
    : DEFAULT_SETTINGS.study.defaultFrontMode;

  const rawAmountMode = cachedOverride?.cardAmountMode ?? study.cardAmountMode;
  const cardAmountMode: StudySetupPreferences["cardAmountMode"] =
    rawAmountMode === "due" ||
    rawAmountMode === "20" ||
    rawAmountMode === "30" ||
    rawAmountMode === "custom"
      ? rawAmountMode
      : "due";

  const customAmount = normalizePositiveInt(
    cachedOverride?.customAmount ?? study.customAmount,
    study.defaultStudyAmount || 20
  );

  const selectedBoxes = normalizeSelectedBoxes(
    cachedOverride?.selectedBoxes ?? study.selectedBoxes
  );

  const revealAudioSequence = resolveStudyRevealAudioSequence(
    study,
    cachedOverride
  );
  const derivedRevealBooleans =
    deriveAudioBooleansFromSequence(revealAudioSequence);

  return {
    selectedBoxes,
    cardAmountMode,
    customAmount,
    frontMode,
    autoPlayAudio: derivedRevealBooleans.word,
    autoPlayAudioOnCardAppearance:
      cachedOverride?.autoPlayAudioOnCardAppearance ??
      study.autoPlayAudioOnCardAppearance ??
      DEFAULT_SETTINGS.study.autoPlayAudioOnCardAppearance,
    autoPlayExampleOnReveal: derivedRevealBooleans.germanExample,
    autoPlayTransformedExampleOnReveal:
      derivedRevealBooleans.transformedExample,
    autoPlayGrammarFormOnReveal: derivedRevealBooleans.partizipII,
    autoPlayPersianMeaningOnReveal: derivedRevealBooleans.persianMeaning,
    revealAudioSequence,
    keepScreenAwake:
      cachedOverride?.keepScreenAwake ??
      study.keepScreenAwake ??
      appSettings?.keepScreenAwake ??
      DEFAULT_SETTINGS.study.keepScreenAwake ??
      true,
  };
}

export function normalizeQuickReviewPreferences(
  appSettings: AppSettings | null | undefined,
  totalCardCount: number,
  cachedOverride?: {
    preferences?: Partial<QuickReviewPreferences>;
    audioSettings?: Partial<QuickReviewAudioSettings>;
  } | null,
  legacyOverrides?: {
    audioSettings?: Partial<QuickReviewAudioSettings> | null;
    keepScreenAwake?: boolean | null;
  } | null
): QuickReviewResolvedPreferences {
  const savedQr = appSettings?.quickReview;
  const cachedQr = cachedOverride?.preferences;

  const source = normalizeQuickReviewSource(cachedQr?.source ?? savedQr?.source);
  const dueDateFilter = normalizeDueDateFilter(
    cachedQr?.dueDateFilter ?? savedQr?.dueDateFilter
  );
  const starredFilter = normalizeStarredFilter(
    cachedQr?.starredFilter ?? savedQr?.starredFilter
  );

  const rawSelectionMode = cachedQr?.selectionMode ?? savedQr?.selectionMode;
  const selectionMode: "count" | "range" =
    rawSelectionMode === "range" ? "range" : "count";

  const rawAmountMode = cachedQr?.amountMode ?? savedQr?.amountMode;
  const amountMode: QuickReviewPreferences["amountMode"] =
    rawAmountMode === "10" ||
    rawAmountMode === "20" ||
    rawAmountMode === "30" ||
    rawAmountMode === "all" ||
    rawAmountMode === "custom"
      ? rawAmountMode
      : "all";

  const customAmount = normalizePositiveInt(
    cachedQr?.customAmount ?? savedQr?.customAmount,
    DEFAULT_QUICK_REVIEW_PREFERENCES.customAmount
  );

  const safeMax = Math.max(1, totalCardCount);
  const rangeCustomized = Boolean(
    cachedQr?.rangeCustomized ?? savedQr?.rangeCustomized ?? false
  );

  let fromCard = 1;
  let toCard = safeMax;

  if (rangeCustomized) {
    const rawFrom = normalizePositiveInt(cachedQr?.fromCard ?? savedQr?.fromCard, 1);
    const rawTo = normalizePositiveInt(cachedQr?.toCard ?? savedQr?.toCard, safeMax);
    toCard = Math.max(1, Math.min(safeMax, rawTo));
    fromCard = Math.max(1, Math.min(toCard, rawFrom));
  }

  const rawDirection = cachedQr?.direction ?? savedQr?.direction;
  const direction: "asc" | "desc" = rawDirection === "desc" ? "desc" : "asc";

  const rawFrontMode = cachedQr?.frontMode ?? savedQr?.frontMode;
  const frontMode: FrontMode = isValidFrontMode(rawFrontMode)
    ? rawFrontMode
    : DEFAULT_QUICK_REVIEW_PREFERENCES.frontMode;

  const rawPlaybackMode = cachedQr?.playbackMode ?? savedQr?.playbackMode;
  const playbackMode: "manual" | "auto" =
    rawPlaybackMode === "manual" ? "manual" : "auto";

  const durationSeconds = normalizePositiveInt(
    cachedQr?.durationSeconds ?? savedQr?.durationSeconds,
    DEFAULT_QUICK_REVIEW_PREFERENCES.durationSeconds
  );

  const explicitCustomDuration =
    cachedQr?.isCustomDuration ?? savedQr?.isCustomDuration;
  const isCustomDuration =
    typeof explicitCustomDuration === "boolean"
      ? explicitCustomDuration
      : ![3, 5, 8].includes(durationSeconds);

  const mergedAudio = normalizeAudioSettings(
    cachedOverride?.audioSettings ??
      appSettings?.quickReviewAudio ??
      legacyOverrides?.audioSettings
  );

  const explicitCustomInterval =
    cachedQr?.isCustomAudioInterval ?? savedQr?.isCustomAudioInterval;
  const isCustomAudioInterval =
    typeof explicitCustomInterval === "boolean"
      ? explicitCustomInterval
      : ![0.5, 1, 1.5, 2].includes(mergedAudio.intervalSeconds ?? 1);

  const keepScreenAwake =
    cachedQr?.keepScreenAwake ??
    savedQr?.keepScreenAwake ??
    legacyOverrides?.keepScreenAwake ??
    appSettings?.keepScreenAwake ??
    DEFAULT_QUICK_REVIEW_PREFERENCES.keepScreenAwake;

  const rawBackgroundPlayback =
    cachedQr?.backgroundPlayback ?? savedQr?.backgroundPlayback;
  const backgroundPlayback =
    typeof rawBackgroundPlayback === "boolean"
      ? rawBackgroundPlayback
      : DEFAULT_QUICK_REVIEW_PREFERENCES.backgroundPlayback;

  const rawPeriodicPauseEnabled =
    cachedQr?.periodicPauseEnabled ?? savedQr?.periodicPauseEnabled;
  const periodicPauseEnabled =
    typeof rawPeriodicPauseEnabled === "boolean"
      ? rawPeriodicPauseEnabled
      : DEFAULT_QUICK_REVIEW_PREFERENCES.periodicPauseEnabled;

  const periodicPauseInterval = normalizePositiveInt(
    cachedQr?.periodicPauseInterval ?? savedQr?.periodicPauseInterval,
    DEFAULT_QUICK_REVIEW_PREFERENCES.periodicPauseInterval
  );

  const explicitCustomPeriodicPause =
    cachedQr?.isCustomPeriodicPause ?? savedQr?.isCustomPeriodicPause;
  const isCustomPeriodicPause =
    typeof explicitCustomPeriodicPause === "boolean"
      ? explicitCustomPeriodicPause
      : !(PERIODIC_PAUSE_PRESETS as readonly number[]).includes(
          periodicPauseInterval
        );

  const rawPeriodicPauseSoundEnabled =
    cachedQr?.periodicPauseSoundEnabled ?? savedQr?.periodicPauseSoundEnabled;
  const periodicPauseSoundEnabled =
    typeof rawPeriodicPauseSoundEnabled === "boolean"
      ? rawPeriodicPauseSoundEnabled
      : DEFAULT_QUICK_REVIEW_PREFERENCES.periodicPauseSoundEnabled;

  const rawPeriodicPauseAutoContinue =
    cachedQr?.periodicPauseAutoContinue ?? savedQr?.periodicPauseAutoContinue;
  const periodicPauseAutoContinue =
    typeof rawPeriodicPauseAutoContinue === "boolean"
      ? rawPeriodicPauseAutoContinue
      : DEFAULT_QUICK_REVIEW_PREFERENCES.periodicPauseAutoContinue;

  const periodicPauseAutoContinueSeconds = normalizeAutoContinueSeconds(
    cachedQr?.periodicPauseAutoContinueSeconds ??
      savedQr?.periodicPauseAutoContinueSeconds,
    DEFAULT_QUICK_REVIEW_PREFERENCES.periodicPauseAutoContinueSeconds
  );

  const rawCheckpointMusicEnabled =
    cachedQr?.checkpointMusicEnabled ?? savedQr?.checkpointMusicEnabled;
  const checkpointMusicEnabled =
    typeof rawCheckpointMusicEnabled === "boolean"
      ? rawCheckpointMusicEnabled
      : DEFAULT_QUICK_REVIEW_PREFERENCES.checkpointMusicEnabled;

  const checkpointMusicTrackId = normalizeCheckpointMusicTrackId(
    cachedQr?.checkpointMusicTrackId ?? savedQr?.checkpointMusicTrackId
  );

  const rawContinuousLoop =
    cachedQr?.continuousLoop ?? savedQr?.continuousLoop;
  const continuousLoop =
    typeof rawContinuousLoop === "boolean"
      ? rawContinuousLoop
      : DEFAULT_QUICK_REVIEW_PREFERENCES.continuousLoop;

  const rawCardTransitionSoundEnabled =
    cachedQr?.cardTransitionSoundEnabled ?? savedQr?.cardTransitionSoundEnabled;
  const cardTransitionSoundEnabled =
    typeof rawCardTransitionSoundEnabled === "boolean"
      ? rawCardTransitionSoundEnabled
      : DEFAULT_QUICK_REVIEW_PREFERENCES.cardTransitionSoundEnabled;

  const cardTransitionSound: CardTransitionSoundId = normalizeCardTransitionSound(
    cachedQr?.cardTransitionSound ?? savedQr?.cardTransitionSound
  );

  return {
    preferences: {
      source,
      dueDateFilter,
      starredFilter,
      selectionMode,
      amountMode,
      customAmount,
      fromCard,
      toCard,
      rangeCustomized,
      direction,
      frontMode,
      playbackMode,
      durationSeconds,
      isCustomDuration,
      isCustomAudioInterval,
      keepScreenAwake,
      backgroundPlayback,
      periodicPauseEnabled,
      periodicPauseInterval,
      isCustomPeriodicPause,
      periodicPauseSoundEnabled,
      periodicPauseAutoContinue,
      periodicPauseAutoContinueSeconds,
      checkpointMusicEnabled,
      checkpointMusicTrackId,
      continuousLoop,
      cardTransitionSoundEnabled,
      cardTransitionSound,
    },
    audioSettings: mergedAudio,
  };
}

export const CONTEXTUAL_BOX_ENTRY_FIELDS = [
  "source",
  "dueDateFilter",
  "selectionMode",
  "amountMode",
  "customAmount",
  "fromCard",
  "toCard",
  "rangeCustomized",
] as const;

export type ContextualBoxEntryField =
  (typeof CONTEXTUAL_BOX_ENTRY_FIELDS)[number];

const CONTEXTUAL_BOX_ENTRY_FIELD_SET = new Set<string>(
  CONTEXTUAL_BOX_ENTRY_FIELDS
);

export function isLeitnerBoxQuickReviewSource(
  source: QuickReviewSource | null | undefined
): source is LeitnerBoxNumber {
  return typeof source === "number" && Number.isInteger(source) && source >= 1 && source <= 5;
}

export interface QuickReviewSetupContextResolution {
  effectivePreferences: QuickReviewPreferences;
  savedBaselinePreferences: QuickReviewPreferences;
  sourceOverrideActive: boolean;
  boxContextOverrideActive: boolean;
  routeSource: QuickReviewSource | null;
}

export function resolveQuickReviewSetupContext(
  savedPreferences: QuickReviewPreferences,
  routeBoxParam: string | null,
  routeSourceParam: string | null
): QuickReviewSetupContextResolution {
  const routeSource = parseQuickReviewSourceParam(
    routeBoxParam ?? routeSourceParam
  );
  const savedBaselinePreferences: QuickReviewPreferences = {
    ...savedPreferences,
    playbackMode: "auto",
  };

  if (isLeitnerBoxQuickReviewSource(routeSource)) {
    return {
      effectivePreferences: {
        ...savedBaselinePreferences,
        source: routeSource,
        dueDateFilter: "due_through_today",
        selectionMode: "count",
        amountMode: "all",
      },
      savedBaselinePreferences,
      sourceOverrideActive: true,
      boxContextOverrideActive: true,
      routeSource,
    };
  }

  if (routeSource !== null) {
    return {
      effectivePreferences: {
        ...savedBaselinePreferences,
        source: routeSource,
      },
      savedBaselinePreferences,
      sourceOverrideActive: true,
      boxContextOverrideActive: false,
      routeSource,
    };
  }

  return {
    effectivePreferences: { ...savedBaselinePreferences },
    savedBaselinePreferences,
    sourceOverrideActive: false,
    boxContextOverrideActive: false,
    routeSource: null,
  };
}

export function mergeQuickReviewPreferenceUpdate(args: {
  currentEffective: QuickReviewPreferences;
  savedBaseline: QuickReviewPreferences;
  patch: Partial<QuickReviewPreferences>;
  boxContextOverrideActive: boolean;
  sourceOverrideActive: boolean;
  sourceExplicitlyChanged?: boolean;
}): {
  nextEffective: QuickReviewPreferences;
  nextSavedBaseline: QuickReviewPreferences;
  nextSourceOverrideActive: boolean;
  shouldPersistGlobal: boolean;
  contextualPatch: Partial<Pick<QuickReviewPreferences, ContextualBoxEntryField>>;
} {
  const {
    currentEffective,
    savedBaseline,
    patch,
    boxContextOverrideActive,
    sourceOverrideActive,
    sourceExplicitlyChanged,
  } = args;

  const nextEffective: QuickReviewPreferences = {
    ...currentEffective,
    ...patch,
    playbackMode: "auto",
  };

  const contextualPatch: Partial<
    Pick<QuickReviewPreferences, ContextualBoxEntryField>
  > = {};
  const sharedPatch: Partial<QuickReviewPreferences> = {};

  for (const key of Object.keys(patch) as Array<keyof QuickReviewPreferences>) {
    const value = patch[key];
    if (value === undefined) continue;
    if (CONTEXTUAL_BOX_ENTRY_FIELD_SET.has(key)) {
      (contextualPatch as Record<string, unknown>)[key] = value;
    } else {
      (sharedPatch as Record<string, unknown>)[key] = value;
    }
  }

  if (boxContextOverrideActive) {
    const nextSavedBaseline: QuickReviewPreferences = {
      ...savedBaseline,
      ...sharedPatch,
      playbackMode: "auto",
    };
    return {
      nextEffective,
      nextSavedBaseline,
      nextSourceOverrideActive: sourceOverrideActive,
      shouldPersistGlobal: Object.keys(sharedPatch).length > 0,
      contextualPatch,
    };
  }

  if (sourceOverrideActive) {
    if (sourceExplicitlyChanged && patch.source !== undefined) {
      return {
        nextEffective,
        nextSavedBaseline: {
          ...savedBaseline,
          ...patch,
          playbackMode: "auto",
        },
        nextSourceOverrideActive: false,
        shouldPersistGlobal: true,
        contextualPatch,
      };
    }

    const hasNonSourceChange = Object.keys(patch).some(
      (k) =>
        k !== "source" &&
        patch[k as keyof QuickReviewPreferences] !== undefined
    );
    return {
      nextEffective,
      nextSavedBaseline: {
        ...savedBaseline,
        ...patch,
        source: savedBaseline.source,
        playbackMode: "auto",
      },
      nextSourceOverrideActive: true,
      shouldPersistGlobal: hasNonSourceChange,
      contextualPatch,
    };
  }

  const hasAnyChange = Object.keys(patch).some(
    (k) => patch[k as keyof QuickReviewPreferences] !== undefined
  );
  return {
    nextEffective,
    nextSavedBaseline: {
      ...savedBaseline,
      ...patch,
      playbackMode: "auto",
    },
    nextSourceOverrideActive: false,
    shouldPersistGlobal: hasAnyChange,
    contextualPatch,
  };
}

export class SessionPreferencesService {
  private static pendingStudySave: Promise<void> = Promise.resolve();
  private static pendingQuickReviewSave: Promise<void> = Promise.resolve();
  private static quickReviewDebounceTimer: ReturnType<typeof setTimeout> | null =
    null;
  private static queuedQuickReviewFlush: (() => Promise<void>) | null = null;

  static async loadStudyPreferences(
    uid?: string | null,
    repo: ISettingsRepository = settingsRepo
  ): Promise<{ preferences: StudySetupPreferences; appSettings: AppSettings }> {
    const cacheKey = getCacheKey(STUDY_PREFS_CACHE_PREFIX, uid);
    const cached = readCachedPayload<StudySetupPreferences>(cacheKey);
    const legacyFrontMode = safeStorage.getItem(LEGACY_STUDY_FRONT_MODE_KEY);

    let appSettings: AppSettings = DEFAULT_SETTINGS;
    let repoFailed = false;
    try {
      appSettings = await repo.get();
    } catch {
      repoFailed = true;
    }

    const useCachedOverride = repoFailed || Boolean(cached?.pendingSync);
    const resolved = normalizeStudyPreferences(
      appSettings,
      useCachedOverride ? cached?.data : null,
      legacyFrontMode
    );

    if (!repoFailed && !cached?.pendingSync) {
      writeCachedPayload(cacheKey, resolved, false);
    } else if (!repoFailed && cached?.pendingSync) {
      // Flush unsynced local edit to repository in background
      this.persistStudyPreferences(resolved, appSettings, uid, repo).catch(
        () => {}
      );
    }

    return { preferences: resolved, appSettings };
  }

  static async persistStudyPreferences(
    prefs: StudySetupPreferences,
    baseSettings?: AppSettings | null,
    uid?: string | null,
    repo: ISettingsRepository = settingsRepo
  ): Promise<AppSettings> {
    const cacheKey = getCacheKey(STUDY_PREFS_CACHE_PREFIX, uid);
    const normalized = normalizeStudyPreferences(baseSettings, prefs);

    writeCachedPayload(cacheKey, normalized, true);
    safeStorage.setItem(LEGACY_STUDY_FRONT_MODE_KEY, normalized.frontMode);

    let updatedSettings: AppSettings = {
      ...(baseSettings || DEFAULT_SETTINGS),
      study: {
        ...(baseSettings?.study || DEFAULT_SETTINGS.study),
        selectedBoxes: normalized.selectedBoxes,
        cardAmountMode: normalized.cardAmountMode,
        customAmount: normalized.customAmount,
        defaultFrontMode: normalized.frontMode,
        autoPlayAudioOnReveal: normalized.autoPlayAudio,
        autoPlayAudioOnCardAppearance: normalized.autoPlayAudioOnCardAppearance,
        autoPlayExampleOnReveal: normalized.autoPlayExampleOnReveal,
        autoPlayTransformedExampleOnReveal:
          normalized.autoPlayTransformedExampleOnReveal,
        autoPlayGrammarFormOnReveal: normalized.autoPlayGrammarFormOnReveal,
        autoPlayPersianMeaningOnReveal:
          normalized.autoPlayPersianMeaningOnReveal,
        revealAudioSequence: normalized.revealAudioSequence,
        keepScreenAwake: normalized.keepScreenAwake,
      },
    };

    const runSave = async () => {
      try {
        const latest = baseSettings ? baseSettings : await repo.get();
        updatedSettings = {
          ...latest,
          study: {
            ...latest.study,
            selectedBoxes: normalized.selectedBoxes,
            cardAmountMode: normalized.cardAmountMode,
            customAmount: normalized.customAmount,
            defaultFrontMode: normalized.frontMode,
            autoPlayAudioOnReveal: normalized.autoPlayAudio,
            autoPlayAudioOnCardAppearance:
              normalized.autoPlayAudioOnCardAppearance,
            autoPlayExampleOnReveal: normalized.autoPlayExampleOnReveal,
            autoPlayTransformedExampleOnReveal:
              normalized.autoPlayTransformedExampleOnReveal,
            autoPlayGrammarFormOnReveal: normalized.autoPlayGrammarFormOnReveal,
            autoPlayPersianMeaningOnReveal:
              normalized.autoPlayPersianMeaningOnReveal,
            revealAudioSequence: normalized.revealAudioSequence,
            keepScreenAwake: normalized.keepScreenAwake,
          },
        };
        await repo.save(updatedSettings);
        writeCachedPayload(cacheKey, normalized, false);
        if (typeof window !== "undefined") {
          window.dispatchEvent(
            new CustomEvent("leitner-settings-updated", {
              detail: updatedSettings,
            })
          );
        }
      } catch (err) {
        console.warn("[SessionPreferences] Failed to save study prefs:", err);
      }
    };

    this.pendingStudySave = this.pendingStudySave.then(runSave, runSave);
    await this.pendingStudySave;
    return updatedSettings;
  }

  static async loadQuickReviewPreferences(
    totalCardCount: number,
    uid?: string | null,
    repo: ISettingsRepository = settingsRepo
  ): Promise<{
    preferences: QuickReviewPreferences;
    audioSettings: QuickReviewAudioSettings;
    appSettings: AppSettings;
  }> {
    const cacheKey = getCacheKey(QUICK_REVIEW_PREFS_CACHE_PREFIX, uid);
    const cached = readCachedPayload<QuickReviewResolvedPreferences>(cacheKey);

    let legacyAudio: Partial<QuickReviewAudioSettings> | null = null;
    let legacyWake: boolean | null = null;
    try {
      const rawAudio = safeSessionStorage.getItem(LEGACY_QR_AUDIO_KEY);
      if (rawAudio) legacyAudio = JSON.parse(rawAudio);
    } catch {}
    try {
      const rawWake = safeSessionStorage.getItem(LEGACY_QR_WAKE_KEY);
      if (rawWake !== null) legacyWake = JSON.parse(rawWake);
    } catch {}

    let appSettings: AppSettings = DEFAULT_SETTINGS;
    let repoFailed = false;
    try {
      appSettings = await repo.get();
    } catch {
      repoFailed = true;
    }

    const useCachedOverride = repoFailed || Boolean(cached?.pendingSync);
    const resolved = normalizeQuickReviewPreferences(
      appSettings,
      totalCardCount,
      useCachedOverride ? cached?.data : null,
      {
        audioSettings: legacyAudio,
        keepScreenAwake: legacyWake,
      }
    );

    if (!repoFailed && !cached?.pendingSync) {
      writeCachedPayload(cacheKey, resolved, false);
    } else if (!repoFailed && cached?.pendingSync) {
      this.persistQuickReviewPreferences(
        resolved.preferences,
        resolved.audioSettings,
        appSettings,
        uid,
        repo
      ).catch(() => {});
    }

    return {
      preferences: resolved.preferences,
      audioSettings: resolved.audioSettings,
      appSettings,
    };
  }

  static async persistQuickReviewPreferences(
    preferences: QuickReviewPreferences,
    audioSettings: QuickReviewAudioSettings,
    baseSettings?: AppSettings | null,
    uid?: string | null,
    repo: ISettingsRepository = settingsRepo,
    options?: { debounceMs?: number }
  ): Promise<void> {
    const cacheKey = getCacheKey(QUICK_REVIEW_PREFS_CACHE_PREFIX, uid);
    const cleanAudio = normalizeAudioSettings(audioSettings);
    const payload: QuickReviewResolvedPreferences = {
      preferences,
      audioSettings: cleanAudio,
    };

    writeCachedPayload(cacheKey, payload, true);
    safeSessionStorage.setItem(LEGACY_QR_AUDIO_KEY, JSON.stringify(cleanAudio));
    safeSessionStorage.setItem(
      LEGACY_QR_WAKE_KEY,
      JSON.stringify(preferences.keepScreenAwake)
    );

    const executeSave = async () => {
      this.queuedQuickReviewFlush = null;
      const runSave = async () => {
        try {
          const latest = baseSettings ? baseSettings : await repo.get();
          const updatedSettings: AppSettings = {
            ...latest,
            quickReview: { ...preferences },
            quickReviewAudio: { ...cleanAudio },
          };
          await repo.save(updatedSettings);
          writeCachedPayload(cacheKey, payload, false);
          if (typeof window !== "undefined") {
            window.dispatchEvent(
              new CustomEvent("leitner-settings-updated", {
                detail: updatedSettings,
              })
            );
          }
        } catch (err) {
          console.warn(
            "[SessionPreferences] Failed to save quick review prefs:",
            err
          );
        }
      };

      this.pendingQuickReviewSave = this.pendingQuickReviewSave.then(
        runSave,
        runSave
      );
      await this.pendingQuickReviewSave;
    };

    if (this.quickReviewDebounceTimer) {
      clearTimeout(this.quickReviewDebounceTimer);
      this.quickReviewDebounceTimer = null;
    }

    const debounceMs = options?.debounceMs ?? 0;
    if (debounceMs > 0) {
      this.queuedQuickReviewFlush = executeSave;
      this.quickReviewDebounceTimer = setTimeout(() => {
        this.quickReviewDebounceTimer = null;
        executeSave().catch(() => {});
      }, debounceMs);
      return;
    }

    await executeSave();
  }

  static async flushQuickReviewPreferences(): Promise<void> {
    if (this.quickReviewDebounceTimer) {
      clearTimeout(this.quickReviewDebounceTimer);
      this.quickReviewDebounceTimer = null;
    }
    if (this.queuedQuickReviewFlush) {
      await this.queuedQuickReviewFlush();
    } else {
      await this.pendingQuickReviewSave;
    }
  }

  static hasPendingSync(kind: "study" | "quickReview", uid?: string | null): boolean {
    const cacheKey = getCacheKey(
      kind === "study"
        ? STUDY_PREFS_CACHE_PREFIX
        : QUICK_REVIEW_PREFS_CACHE_PREFIX,
      uid
    );
    return Boolean(readCachedPayload(cacheKey)?.pendingSync);
  }

  static async patchQuickReviewRuntimeSettings(
    patch: {
      audioSettings?: QuickReviewAudioSettings;
      keepScreenAwake?: boolean;
      backgroundPlayback?: boolean;
    },
    uid?: string | null,
    repo: ISettingsRepository = settingsRepo
  ): Promise<void> {
    try {
      const cacheKey = getCacheKey(QUICK_REVIEW_PREFS_CACHE_PREFIX, uid);
      const cached = readCachedPayload<QuickReviewResolvedPreferences>(cacheKey);
      const appSettings = await repo.get();
      const baseTotal = Math.max(
        1,
        cached?.data?.preferences?.toCard ?? appSettings.quickReview?.toCard ?? 1
      );
      const resolved = normalizeQuickReviewPreferences(
        appSettings,
        baseTotal,
        cached?.pendingSync ? cached.data : null
      );
      const nextPrefs: QuickReviewPreferences = {
        ...resolved.preferences,
        ...(patch.keepScreenAwake !== undefined
          ? { keepScreenAwake: patch.keepScreenAwake }
          : {}),
        ...(patch.backgroundPlayback !== undefined
          ? { backgroundPlayback: patch.backgroundPlayback }
          : {}),
        ...(patch.audioSettings?.intervalSeconds !== undefined
          ? {
              isCustomAudioInterval: ![0.5, 1, 1.5, 2].includes(
                patch.audioSettings.intervalSeconds
              ),
            }
          : {}),
      };
      const nextAudio = patch.audioSettings
        ? normalizeAudioSettings(patch.audioSettings)
        : resolved.audioSettings;
      await this.persistQuickReviewPreferences(
        nextPrefs,
        nextAudio,
        appSettings,
        uid,
        repo
      );
    } catch (err) {
      console.warn("[SessionPreferences] Failed to patch runtime quick review settings:", err);
    }
  }

  // --- Active Session Persistence (survives navigation, refresh, and PWA restart) ---

  static saveActiveStudySession(session: StudySession): void {
    const serialized = JSON.stringify(session);
    safeSessionStorage.setItem(ACTIVE_STUDY_SESSION_KEY, serialized);
    safeStorage.setItem(ACTIVE_STUDY_SESSION_KEY, serialized);
  }

  static loadActiveStudySession(): StudySession | null {
    const raw =
      safeSessionStorage.getItem(ACTIVE_STUDY_SESSION_KEY) ||
      safeStorage.getItem(ACTIVE_STUDY_SESSION_KEY);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as StudySession;
      if (parsed && Array.isArray(parsed.queue) && parsed.queue.length > 0) {
        // Ensure both stores stay synchronized
        safeSessionStorage.setItem(ACTIVE_STUDY_SESSION_KEY, raw);
        return parsed;
      }
    } catch {}
    return null;
  }

  static clearActiveStudySession(): void {
    safeSessionStorage.removeItem(ACTIVE_STUDY_SESSION_KEY);
    safeStorage.removeItem(ACTIVE_STUDY_SESSION_KEY);
  }

  static saveActiveQuickReviewSession(session: QuickReviewSession): void {
    const serialized = JSON.stringify(session);
    safeSessionStorage.setItem(ACTIVE_QUICK_REVIEW_SESSION_KEY, serialized);
    safeStorage.setItem(ACTIVE_QUICK_REVIEW_SESSION_KEY, serialized);
  }

  static loadActiveQuickReviewSession(): QuickReviewSession | null {
    const raw =
      safeSessionStorage.getItem(ACTIVE_QUICK_REVIEW_SESSION_KEY) ||
      safeStorage.getItem(ACTIVE_QUICK_REVIEW_SESSION_KEY);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as QuickReviewSession;
      if (
        parsed &&
        Array.isArray(parsed.cardIds) &&
        parsed.cardIds.length > 0 &&
        typeof parsed.currentIndex === "number" &&
        parsed.currentIndex >= 0 &&
        parsed.currentIndex < parsed.cardIds.length
      ) {
        const validCardIdSet = new Set(parsed.cardIds);
        const normalizedGradedCardIds = Array.isArray(parsed.gradedCardIds)
          ? Array.from(
              new Set(
                parsed.gradedCardIds.filter(
                  (id): id is string =>
                    typeof id === "string" && validCardIdSet.has(id)
                )
              )
            )
          : undefined;
        let normalizedCardGradeChoices:
          | QuickReviewSession["cardGradeChoices"]
          | undefined;
        if (
          parsed.cardGradeChoices &&
          typeof parsed.cardGradeChoices === "object" &&
          !Array.isArray(parsed.cardGradeChoices)
        ) {
          const cleanedEntries = Object.entries(parsed.cardGradeChoices).filter(
            ([cardId, choice]) =>
              validCardIdSet.has(cardId) &&
              (choice === "box1" ||
                choice === "review_again_today" ||
                choice === "promote")
          );
          if (cleanedEntries.length > 0) {
            normalizedCardGradeChoices = Object.fromEntries(cleanedEntries);
          }
        }
        const normalizedLoopCycle =
          typeof parsed.loopCycle === "number" &&
          Number.isInteger(parsed.loopCycle) &&
          parsed.loopCycle >= 1
            ? parsed.loopCycle
            : undefined;
        const normalized: QuickReviewSession = {
          ...parsed,
          ...(typeof parsed.isLightReview === "boolean"
            ? { isLightReview: parsed.isLightReview }
            : {}),
          ...(normalizedGradedCardIds && normalizedGradedCardIds.length > 0
            ? { gradedCardIds: normalizedGradedCardIds }
            : {}),
          ...(normalizedCardGradeChoices
            ? { cardGradeChoices: normalizedCardGradeChoices }
            : {}),
          ...(typeof parsed.continuousLoop === "boolean"
            ? { continuousLoop: parsed.continuousLoop }
            : {}),
          ...(typeof parsed.cardTransitionSoundEnabled === "boolean"
            ? { cardTransitionSoundEnabled: parsed.cardTransitionSoundEnabled }
            : {}),
          ...(parsed.cardTransitionSound !== undefined
            ? {
                cardTransitionSound: normalizeCardTransitionSound(
                  parsed.cardTransitionSound
                ),
              }
            : {}),
          ...(normalizedLoopCycle !== undefined
            ? { loopCycle: normalizedLoopCycle }
            : {}),
          ...(parsed.periodicPause
            ? {
                periodicPause: normalizeSessionPeriodicPause(
                  parsed.periodicPause,
                  parsed.cardIds.length,
                  parsed.cardIds
                ),
              }
            : {}),
        };
        safeSessionStorage.setItem(
          ACTIVE_QUICK_REVIEW_SESSION_KEY,
          JSON.stringify(normalized)
        );
        return normalized;
      }
    } catch {}
    return null;
  }

  static clearActiveQuickReviewSession(): void {
    safeSessionStorage.removeItem(ACTIVE_QUICK_REVIEW_SESSION_KEY);
    safeStorage.removeItem(ACTIVE_QUICK_REVIEW_SESSION_KEY);
  }
}
