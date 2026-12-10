import {
  DEFAULT_QUICK_REVIEW_AUDIO,
  type AppSettings,
  type AudioSequenceStep,
  type AudioStepType,
  type QuickReviewAudioSettings,
} from "../types";

export const AUDIO_STEP_TYPES: readonly AudioStepType[] = [
  "word",
  "partizipII",
  "persianMeaning",
  "germanExample",
  "transformedExample",
] as const;

export const MAX_AUDIO_SEQUENCE_STEPS = 50;

let stepIdCounter = 0;

export function isValidAudioStepType(value: unknown): value is AudioStepType {
  return (
    value === "word" ||
    value === "partizipII" ||
    value === "persianMeaning" ||
    value === "germanExample" ||
    value === "transformedExample"
  );
}

export function createAudioStepId(type: AudioStepType): string {
  stepIdCounter += 1;
  const rand = Math.random().toString(36).slice(2, 7);
  return `step_${type}_${Date.now().toString(36)}_${stepIdCounter}_${rand}`;
}

export function normalizeAudioSequenceSteps(
  rawSequence: unknown,
  idPrefix = "step"
): AudioSequenceStep[] | null {
  if (!Array.isArray(rawSequence)) {
    return null;
  }

  const result: AudioSequenceStep[] = [];
  const seenIds = new Set<string>();

  for (let i = 0; i < rawSequence.length; i++) {
    if (result.length >= MAX_AUDIO_SEQUENCE_STEPS) break;
    const item = rawSequence[i];
    if (!item || typeof item !== "object") continue;

    const candidateType = (item as { type?: unknown }).type;
    if (!isValidAudioStepType(candidateType)) continue;

    const rawId = (item as { id?: unknown }).id;
    let id =
      typeof rawId === "string" && rawId.trim().length > 0
        ? rawId.trim()
        : `${idPrefix}_${i}_${candidateType}`;

    while (seenIds.has(id)) {
      id = `${id}_${i}`;
    }
    seenIds.add(id);

    result.push({
      id,
      type: candidateType,
      enabled: Boolean((item as { enabled?: unknown }).enabled),
    });
  }

  return result;
}

export interface LegacyAudioFlags {
  word?: boolean;
  partizipII?: boolean;
  persianMeaning?: boolean;
  germanExample?: boolean;
  transformedExample?: boolean;
}

/**
 * Migrates legacy ON/OFF audio flags into an ordered sequence,
 * maintaining the exact previous playback order:
 * word -> partizipII -> persianMeaning -> germanExample -> transformedExample
 */
export function migrateLegacyAudioBooleansToSequence(
  flags: LegacyAudioFlags,
  idPrefix = "migrated"
): AudioSequenceStep[] {
  return AUDIO_STEP_TYPES.map((type, idx) => ({
    id: `${idPrefix}_${idx}_${type}`,
    type,
    enabled: Boolean(flags[type]),
  }));
}

export function deriveAudioBooleansFromSequence(
  sequence: AudioSequenceStep[]
): {
  word: boolean;
  persianMeaning: boolean;
  germanExample: boolean;
  partizipII: boolean;
  transformedExample: boolean;
} {
  let word = false;
  let persianMeaning = false;
  let germanExample = false;
  let partizipII = false;
  let transformedExample = false;

  for (const step of sequence) {
    if (!step.enabled) continue;
    switch (step.type) {
      case "word":
        word = true;
        break;
      case "persianMeaning":
        persianMeaning = true;
        break;
      case "germanExample":
        germanExample = true;
        break;
      case "partizipII":
        partizipII = true;
        break;
      case "transformedExample":
        transformedExample = true;
        break;
    }
  }

  return {
    word,
    persianMeaning,
    germanExample,
    partizipII,
    transformedExample,
  };
}

export function resolveQuickReviewAudioSettings(
  raw?: Partial<QuickReviewAudioSettings> | null
): QuickReviewAudioSettings {
  const intervalRaw = raw?.intervalSeconds;
  const parsedInterval =
    typeof intervalRaw === "number"
      ? intervalRaw
      : parseFloat(String(intervalRaw ?? ""));
  const intervalSeconds = Number.isFinite(parsedInterval)
    ? Math.max(0, Math.min(10, parsedInterval))
    : DEFAULT_QUICK_REVIEW_AUDIO.intervalSeconds ?? 1;

  const normalizedExplicit = normalizeAudioSequenceSteps(raw?.sequence, "qr");
  const sequence =
    normalizedExplicit !== null
      ? normalizedExplicit
      : migrateLegacyAudioBooleansToSequence(
          {
            word:
              typeof raw?.word === "boolean"
                ? raw.word
                : DEFAULT_QUICK_REVIEW_AUDIO.word,
            partizipII:
              typeof raw?.partizipII === "boolean"
                ? raw.partizipII
                : DEFAULT_QUICK_REVIEW_AUDIO.partizipII,
            persianMeaning:
              typeof raw?.persianMeaning === "boolean"
                ? raw.persianMeaning
                : DEFAULT_QUICK_REVIEW_AUDIO.persianMeaning,
            germanExample:
              typeof raw?.germanExample === "boolean"
                ? raw.germanExample
                : DEFAULT_QUICK_REVIEW_AUDIO.germanExample,
            transformedExample:
              typeof raw?.transformedExample === "boolean"
                ? raw.transformedExample
                : Boolean(DEFAULT_QUICK_REVIEW_AUDIO.transformedExample),
          },
          "qr"
        );

  const derived = deriveAudioBooleansFromSequence(sequence);

  return {
    ...derived,
    intervalSeconds,
    sequence,
  };
}

export function getEffectiveAudioSequence(
  settings?: Partial<QuickReviewAudioSettings> | null
): AudioSequenceStep[] {
  return resolveQuickReviewAudioSettings(settings).sequence || [];
}

export function resolveStudyRevealAudioSequence(
  rawStudy?: Partial<AppSettings["study"]> | null,
  legacyOverrides?: {
    revealAudioSequence?: AudioSequenceStep[] | null;
    autoPlayAudio?: boolean;
    autoPlayGrammarFormOnReveal?: boolean;
    autoPlayPersianMeaningOnReveal?: boolean;
    autoPlayExampleOnReveal?: boolean;
    autoPlayTransformedExampleOnReveal?: boolean;
  } | null
): AudioSequenceStep[] {
  const explicit =
    normalizeAudioSequenceSteps(
      legacyOverrides?.revealAudioSequence ?? rawStudy?.revealAudioSequence,
      "study"
    );
  if (explicit !== null) {
    return explicit;
  }

  return migrateLegacyAudioBooleansToSequence(
    {
      word:
        legacyOverrides?.autoPlayAudio ??
        rawStudy?.autoPlayAudioOnReveal ??
        true,
      partizipII:
        legacyOverrides?.autoPlayGrammarFormOnReveal ??
        rawStudy?.autoPlayGrammarFormOnReveal ??
        false,
      persianMeaning:
        legacyOverrides?.autoPlayPersianMeaningOnReveal ??
        rawStudy?.autoPlayPersianMeaningOnReveal ??
        false,
      germanExample:
        legacyOverrides?.autoPlayExampleOnReveal ??
        rawStudy?.autoPlayExampleOnReveal ??
        false,
      transformedExample:
        legacyOverrides?.autoPlayTransformedExampleOnReveal ??
        rawStudy?.autoPlayTransformedExampleOnReveal ??
        false,
    },
    "study"
  );
}

export function addAudioStep(
  sequence: AudioSequenceStep[],
  type: AudioStepType
): AudioSequenceStep[] {
  if (sequence.length >= MAX_AUDIO_SEQUENCE_STEPS) {
    return sequence;
  }
  return [
    ...sequence,
    {
      id: createAudioStepId(type),
      type,
      enabled: true,
    },
  ];
}

export function toggleAudioStep(
  sequence: AudioSequenceStep[],
  stepId: string
): AudioSequenceStep[] {
  return sequence.map((step) =>
    step.id === stepId ? { ...step, enabled: !step.enabled } : step
  );
}

export function deleteAudioStep(
  sequence: AudioSequenceStep[],
  stepId: string
): AudioSequenceStep[] {
  return sequence.filter((step) => step.id !== stepId);
}

export function moveAudioStep(
  sequence: AudioSequenceStep[],
  fromIndex: number,
  toIndex: number
): AudioSequenceStep[] {
  if (
    fromIndex < 0 ||
    fromIndex >= sequence.length ||
    toIndex < 0 ||
    toIndex >= sequence.length ||
    fromIndex === toIndex
  ) {
    return sequence;
  }
  const next = [...sequence];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export function validateAudioSequence(
  sequence: AudioSequenceStep[] | null | undefined
): {
  isValid: boolean;
  enabledCount: number;
  totalCount: number;
} {
  const list = Array.isArray(sequence) ? sequence : [];
  const enabledCount = list.filter((step) => step.enabled).length;
  return {
    isValid: enabledCount > 0,
    enabledCount,
    totalCount: list.length,
  };
}
