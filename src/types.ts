import { z } from "zod";
import type {
  FlashcardOutputLanguage,
  SupportedTTSLanguage,
} from "./utils/cardLanguage";

export type { FlashcardOutputLanguage, SupportedTTSLanguage };

// Grammar Data
export type GrammarData =
  | {
      kind: "noun";
      article?: string | null;
      gender?: "m" | "f" | "n" | string | null;
      plural?: string | null;
      pluralArticle?: string | null;
      pluralUsesUmlaut?: boolean;
      hasSpecialPlural?: boolean;
      noPlural?: boolean;
      details?: string | null;
    }
  | {
      kind: "verb";
      infinitive?: string;
      auxiliary?: "haben" | "sein";
      participleII?: string;
      usesSeinInPerfect?: boolean;
      hasIrregularParticiple?: boolean;
      separable?: boolean;
      details?: string | null;
    }
  | {
      kind: "adjective";
      comparative?: string;
      superlative?: string;
      details?: string | null;
    }
  | {
      kind: "other";
      details?: string | null;
    };

export interface SimilarWord {
  word: string;
  difference: string;
}

export type StarRating = 0 | 1 | 2;

export interface Flashcard {
  id: string;
  learningLanguage: string;
  explanationLanguage: string;
  outputLanguage?: FlashcardOutputLanguage;
  secondaryTranslationLanguage?: string | null;

  term: string;
  canonicalForm: string;
  partOfSpeech: string;

  primaryMeaning: string;
  secondaryMeaning?: string | null;

  synonym?: string | null;
  noSynonym?: boolean | null;

  exampleFull: string;
  exampleCloze: string;
  exampleTranslation: string;
  transformedExample?: string | null;
  transformedExampleTranslation?: string | null;

  grammar: GrammarData;

  similarWords: SimilarWord[];

  explanation: string;
  etymology?: string | null;
  nuance?: string | null;

  memoryImageUrl?: string | null;

  templateId: string;
  templateVersion: number;

  stars?: StarRating;
  star?: StarRating;
  starred?: boolean;
  lastSeenDate?: string; // YYYY-MM-DD
  cardNumber?: number;

  createdAt: string;
  updatedAt: string;
}

export function isCardStarred(
  card: { starred?: boolean; stars?: number; star?: number } | null | undefined
): boolean {
  if (!card) return false;
  return Boolean(card.starred || (card.stars && card.stars > 0) || (card.star && card.star > 0));
}

export type LeitnerBoxNumber = 1 | 2 | 3 | 4 | 5;

export interface LeitnerState {
  cardId: string;
  box: LeitnerBoxNumber;
  nextReviewDate: string; // YYYY-MM-DD
  lastReviewedDate?: string | null; // YYYY-MM-DD
  createdAt: string;
  updatedAt: string;
}

export interface LeitnerIntervals {
  1: number;
  2: number;
  3: number;
  4: number;
  5: number;
}

export type StudyActionType = "again" | "next" | "reset" | "keep";

export interface ReviewEvent {
  id: string;
  cardId: string;
  action: StudyActionType;
  previousBox: number;
  resultingBox: number;
  wasEarlyReview: boolean;
  reviewedOn: string; // YYYY-MM-DD
  createdAt: string; // ISO
}

export type FrontMode = "word" | "cloze" | "word-meaning" | "word-persian";

export type DueDateFilter = "all" | "due_through_today" | "due_exactly_today";

export type AudioStepType =
  | "word"
  | "persianMeaning"
  | "germanExample"
  | "transformedExample"
  | "partizipII";

export interface AudioSequenceStep {
  id: string;
  type: AudioStepType;
  enabled: boolean;
}

export interface StudySession {
  id: string;
  originalCardIds: string[];
  queue: string[];
  resolvedCardIds: string[];
  totalUniqueCards: number;
  repetitionCount: number;
  selectedBoxes: number[];
  frontMode: FrontMode;
  autoPlayAudio: boolean;
  autoPlayAudioOnCardAppearance?: boolean;
  autoPlayExampleOnReveal?: boolean;
  autoPlayTransformedExampleOnReveal?: boolean;
  autoPlayGrammarFormOnReveal?: boolean;
  autoPlayPersianMeaningOnReveal?: boolean;
  revealAudioSequence?: AudioSequenceStep[];
  keepScreenAwake?: boolean;
  startedAt: string;
}

export interface QuickReviewAudioSettings {
  word: boolean;
  persianMeaning: boolean;
  germanExample: boolean;
  partizipII: boolean;
  transformedExample?: boolean;
  intervalSeconds?: number;
  sequence?: AudioSequenceStep[];
}

export const DEFAULT_QUICK_REVIEW_AUDIO: QuickReviewAudioSettings = {
  word: true,
  persianMeaning: true,
  germanExample: false,
  partizipII: true,
  transformedExample: false,
  intervalSeconds: 1,
};

export type QuickReviewSource =
  | "all"
  | LeitnerBoxNumber
  | "starred"
  | "two_stars";

export type StarredCardsFilter = "all" | "due_today" | "due_and_seen_today";

export type CardTransitionSoundId =
  | "soft_tick"
  | "warm_chime"
  | "soft_wood"
  | "air_drop";

export type BuiltInCheckpointMusicId =
  | "soft_piano"
  | "calm_ambient"
  | "warm_melody";

export interface QuickReviewPreferences {
  source: QuickReviewSource;
  dueDateFilter: DueDateFilter;
  starredFilter: StarredCardsFilter;
  selectionMode: "count" | "range";
  amountMode: "10" | "20" | "30" | "all" | "custom";
  customAmount: number;
  fromCard: number;
  toCard: number;
  rangeCustomized: boolean;
  direction: "asc" | "desc";
  frontMode: FrontMode;
  playbackMode: "manual" | "auto";
  durationSeconds: number;
  isCustomDuration: boolean;
  isCustomAudioInterval: boolean;
  keepScreenAwake: boolean;
  backgroundPlayback: boolean;
  periodicPauseEnabled: boolean;
  periodicPauseInterval: number;
  isCustomPeriodicPause: boolean;
  periodicPauseSoundEnabled: boolean;
  periodicPauseAutoContinue: boolean;
  periodicPauseAutoContinueSeconds: number;
  checkpointMusicEnabled: boolean;
  checkpointMusicTrackId: string;
  continuousLoop: boolean;
  cardTransitionSoundEnabled: boolean;
  cardTransitionSound: CardTransitionSoundId;
}

export const DEFAULT_QUICK_REVIEW_PREFERENCES: QuickReviewPreferences = {
  source: "all",
  dueDateFilter: "due_through_today",
  starredFilter: "all",
  selectionMode: "count",
  amountMode: "all",
  customAmount: 15,
  fromCard: 1,
  toCard: 1,
  rangeCustomized: false,
  direction: "asc",
  frontMode: "cloze",
  playbackMode: "auto",
  durationSeconds: 3,
  isCustomDuration: false,
  isCustomAudioInterval: false,
  keepScreenAwake: true,
  backgroundPlayback: false,
  periodicPauseEnabled: false,
  periodicPauseInterval: 5,
  isCustomPeriodicPause: false,
  periodicPauseSoundEnabled: true,
  periodicPauseAutoContinue: true,
  periodicPauseAutoContinueSeconds: 60,
  checkpointMusicEnabled: false,
  checkpointMusicTrackId: "soft_piano",
  continuousLoop: false,
  cardTransitionSoundEnabled: false,
  cardTransitionSound: "soft_tick",
};

export interface QuickReviewPeriodicPauseState {
  enabled: boolean;
  interval: number;
  soundEnabled?: boolean;
  autoContinue?: boolean;
  autoContinueSeconds?: number;
  musicEnabled?: boolean;
  musicTrackId?: string;
  phase: "normal" | "paused_checkpoint" | "repeating_group";
  groupStartIndex: number;
  groupEndIndex: number;
  nextResumeIndex: number;
  completedUniqueCount: number;
  repeatOffset: number;
  repeatPassCount: number;
  repeatMode?: "group" | "selected";
  repeatCardIndices?: number[];
  selectedCardIds?: string[];
}

export type LightReviewGradeAction = "box1" | "review_again_today" | "promote";

export interface QuickReviewSession {
  cardIds: string[];
  currentIndex: number;
  playbackMode: "manual" | "auto";
  durationSeconds: number;
  isPlaying: boolean;
  frontMode: FrontMode;
  audioSettings?: QuickReviewAudioSettings;
  keepScreenAwake?: boolean;
  backgroundPlayback?: boolean;
  direction?: "asc" | "desc";
  continuousLoop?: boolean;
  loopCycle?: number;
  periodicPause?: QuickReviewPeriodicPauseState;
  cardTransitionSoundEnabled?: boolean;
  cardTransitionSound?: CardTransitionSoundId;
  isLightReview?: boolean;
  gradedCardIds?: string[];
  cardGradeChoices?: Record<string, LightReviewGradeAction>;
}

export interface TemplateSection {
  key: string;
  labelFa: string;
  visible: boolean;
  order: number;
  locked?: boolean;
}

export type CardTemplateSection = TemplateSection;

export interface CardTemplate {
  id: string;
  name: string;
  version: number;
  generationInstructions: string;
  frontConfig: {
    defaultMode: FrontMode;
    wordEnabled: boolean;
    clozeEnabled: boolean;
    showTranslationInCloze: boolean;
  };
  backSections: TemplateSection[];
  createdAt: string;
  updatedAt: string;
}

export type ImagePlacement =
  | "afterPrimaryMeaning"
  | "beforeExample"
  | "afterExample"
  | "endOfCard";

export type AppLanguage = "fa" | "en" | "de";

export type VisualRewardLevel = "full" | "subtle" | "off";

export interface AppSettings {
  appearance: "light" | "dark" | "system";
  imagePlacement?: ImagePlacement;
  visualRewards?: VisualRewardLevel;
  quickReviewAudio?: QuickReviewAudioSettings;
  quickReview?: QuickReviewPreferences;
  keepScreenAwake?: boolean;
  leitnerIntervals: LeitnerIntervals;
  study: {
    defaultFrontMode: FrontMode;
    defaultStudyAmount: number;
    selectedBoxes?: number[];
    cardAmountMode?: "due" | "20" | "30" | "custom";
    customAmount?: number;
    allowEarlyReview: boolean;
    autoPlayAudioOnReveal: boolean;
    autoPlayAudioOnCardAppearance: boolean;
    autoPlayExampleOnReveal: boolean;
    autoPlayTransformedExampleOnReveal?: boolean;
    autoPlayGrammarFormOnReveal?: boolean;
    autoPlayPersianMeaningOnReveal?: boolean;
    revealAudioSequence?: AudioSequenceStep[];
    keepScreenAwake?: boolean;
  };
  audio: {
    targetWordAudioEnabled: boolean;
    exampleAudioEnabled: boolean;
    autoPlayOnReveal: boolean;
    quickReviewAutoPlay: boolean;
    speechRate: number;
    preferredVoice: string;
  };
  languages: {
    appLanguage: AppLanguage;
    flashcardOutputLanguage?: FlashcardOutputLanguage;
    learningLanguage: string;
    explanationLanguage: string;
    secondaryTranslationLanguage: string;
  };
}

// Zod Validation Schema for Gemini Output
export const FlashcardOutputSchema = z.object({
  outputLanguage: z.enum(["fa", "en"]).optional(),
  term: z.string().min(1),
  canonicalForm: z.string().min(1),
  partOfSpeech: z.string().min(1),
  primaryMeaning: z.string().min(1),
  secondaryMeaning: z.string().nullable().optional().default(null),
  synonym: z.string().nullable().optional().default(null),
  memoryImageUrl: z.string().nullable().optional().default(null),
  exampleFull: z.string().min(1),
  exampleCloze: z.string().min(1),
  exampleTranslation: z.string().min(1),
  transformedExample: z.string().nullable().optional(),
  transformedExampleTranslation: z.string().nullable().optional(),
  grammar: z.discriminatedUnion("kind", [
    z.object({
      kind: z.literal("noun"),
      article: z.string().nullable().optional().default(null),
      gender: z.string().nullable().optional().default(null),
      plural: z.string().nullable().optional().default(null),
      pluralArticle: z.string().nullable().optional().default(null),
      pluralUsesUmlaut: z.boolean().optional().default(false),
      hasSpecialPlural: z.boolean().optional(),
      noPlural: z.boolean().nullable().optional(),
      details: z.string().nullable().optional().default(null),
    }),
    z.object({
      kind: z.literal("verb"),
      infinitive: z.string().nullable().optional().default(null),
      auxiliary: z.enum(["haben", "sein"]).nullable().optional().default(null),
      participleII: z.string().nullable().optional().default(null),
      usesSeinInPerfect: z.boolean().optional().default(false),
      hasIrregularParticiple: z.boolean().optional(),
      separable: z.boolean().nullable().optional().default(false),
      details: z.string().nullable().optional().default(null),
    }),
    z.object({
      kind: z.literal("adjective"),
      comparative: z.string().nullable().optional().default(null),
      superlative: z.string().nullable().optional().default(null),
      details: z.string().nullable().optional().default(null),
    }),
    z.object({
      kind: z.literal("other"),
      details: z.string().nullable().optional().default(null),
    }),
  ]),
  similarWords: z.array(
    z.object({
      word: z.string().default(""),
      difference: z.string().default(""),
    })
  ).default([]),
  explanation: z.string().min(1),
  etymology: z.string().nullable().optional(),
  noSynonym: z.boolean().nullable().optional(),
  nuance: z.string().nullable().optional().default(null),
});

export type FlashcardOutput = z.infer<typeof FlashcardOutputSchema>;

// Real-Life Situations (موقعیتهای واقعی / Alltagssituationen)
export type SituationGenerationMode = "expressions" | "dialogue";

export interface SituationExpression {
  id: string;
  german: string;
  persian: string;
  role?: string | null;
  contextNote?: string | null;
  batchId: string;
  order: number;
  convertedCardId?: string | null;
  convertedAt?: string | null;
}

export interface SituationBatch {
  id: string;
  mode: SituationGenerationMode;
  instruction?: string | null;
  focusLabel?: string | null;
  requestedCount: number;
  createdAt: string;
  expressions: SituationExpression[];
}

export interface SavedSituation {
  id: string;
  title: string;
  description: string;
  mode: SituationGenerationMode;
  currentFocus?: string | null;
  followUpHistory: string[];
  suggestedFollowUps?: string[];
  batches: SituationBatch[];
  selectedExpressionIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface SituationFlashcardPreview {
  expressionId: string;
  role?: string | null;
  card: FlashcardOutput;
}

