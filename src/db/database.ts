import Dexie, { type Table } from "dexie";
import type {
  Flashcard,
  LeitnerState,
  ReviewEvent,
  CardTemplate,
  AppSettings,
  StudySession,
  SavedSituation,
} from "../types";

export interface CachedAudioRecord {
  key: string;
  audioBase64: string;
  mimeType: string;
  text: string;
  language: string;
  slow?: boolean;
  voice?: string;
  speed?: number;
  sizeBytes: number;
  createdAt: number;
  lastAccessedAt: number;
}

export interface CheckpointMusicTrackRecord {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  blob: Blob;
  createdAt: number;
}

export class LeitnerDatabase extends Dexie {
  flashcards!: Table<Flashcard, string>;
  leitnerStates!: Table<LeitnerState, string>;
  reviewEvents!: Table<ReviewEvent, string>;
  templates!: Table<CardTemplate, string>;
  settings!: Table<{ id: string; data: AppSettings }, string>;
  activeStudySessions!: Table<StudySession, string>;
  audioCache!: Table<CachedAudioRecord, string>;
  situations!: Table<SavedSituation, string>;
  checkpointMusicTracks!: Table<CheckpointMusicTrackRecord, string>;

  constructor() {
    super("LeitnerAppDB");
    this.version(1).stores({
      flashcards: "id, term, canonicalForm, createdAt, updatedAt",
      leitnerStates: "cardId, box, nextReviewDate, lastReviewedDate",
      reviewEvents: "id, cardId, action, reviewedOn, createdAt",
      templates: "id, name, version",
      settings: "id",
      activeStudySessions: "id",
    });

    this.version(2).stores({
      audioCache: "key, lastAccessedAt, createdAt",
    });

    this.version(3).stores({
      situations: "id, updatedAt, createdAt",
    });

    this.version(4).stores({
      checkpointMusicTracks: "id, createdAt, name",
    });
  }
}

export const db = new LeitnerDatabase();

