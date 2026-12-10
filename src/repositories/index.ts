import { db } from "../db/database";
import {
  DEFAULT_QUICK_REVIEW_AUDIO,
  DEFAULT_QUICK_REVIEW_PREFERENCES,
  type Flashcard,
  type LeitnerState,
  type ReviewEvent,
  type CardTemplate,
  type AppSettings,
  type SavedSituation,
} from "../types";

export const DEFAULT_TEMPLATE: CardTemplate = {
  id: "default-german-template",
  name: "قالب پیش‌فرض آلمانی",
  version: 1,
  generationInstructions: "واژگان سطح A1 تا B2 آلمانی، مثال‌های کاربردی در زمان حال (Präsens) و توضیح تفاوت‌ها",
  frontConfig: {
    defaultMode: "cloze",
    wordEnabled: true,
    clozeEnabled: true,
    showTranslationInCloze: false,
  },
  backSections: [
    { key: "target", labelFa: "واژه اصلی و تلفظ", visible: true, order: 1, locked: true },
    { key: "primaryMeaning", labelFa: "معنی فارسی", visible: true, order: 2 },
    { key: "perfekt", labelFa: "صرف گذشته (Perfekt)", visible: true, order: 3 },
    { key: "synonym", labelFa: "مترادف آلمانی (Synonyme)", visible: true, order: 4 },
    { key: "example", labelFa: "جمله نمونه آلمانی (Präsens)", visible: true, order: 5 },
    { key: "exampleTranslation", labelFa: "ترجمه فارسی جمله", visible: true, order: 6 },
    { key: "transformedExample", labelFa: "مثال گذشته / جمع", visible: true, order: 7 },
    { key: "grammar", labelFa: "نکات گرامری و صرف", visible: true, order: 8 },
    { key: "similarWords", labelFa: "واژگان مشابه و تفاوت‌ها", visible: true, order: 9 },
    { key: "explanation", labelFa: "توضیحات و کاربرد", visible: true, order: 10 },
    { key: "etymology", labelFa: "ریشه و داستان واژه", visible: true, order: 11 },
    { key: "secondaryMeaning", labelFa: "ترجمه انگلیسی", visible: true, order: 12 },
  ],
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

export const DEFAULT_SETTINGS: AppSettings = {
  appearance: "system",
  imagePlacement: "afterPrimaryMeaning",
  visualRewards: "full",
  keepScreenAwake: true,
  quickReviewAudio: {
    ...DEFAULT_QUICK_REVIEW_AUDIO,
  },
  quickReview: {
    ...DEFAULT_QUICK_REVIEW_PREFERENCES,
  },
  leitnerIntervals: {
    1: 1,
    2: 2,
    3: 4,
    4: 8,
    5: 16,
  },
  study: {
    defaultFrontMode: "cloze",
    defaultStudyAmount: 20,
    selectedBoxes: [],
    cardAmountMode: "due",
    customAmount: 20,
    allowEarlyReview: true,
    autoPlayAudioOnReveal: true,
    autoPlayAudioOnCardAppearance: false,
    autoPlayExampleOnReveal: false,
    autoPlayTransformedExampleOnReveal: false,
    autoPlayGrammarFormOnReveal: false,
    autoPlayPersianMeaningOnReveal: false,
    keepScreenAwake: true,
  },
  audio: {
    targetWordAudioEnabled: true,
    exampleAudioEnabled: true,
    autoPlayOnReveal: true,
    quickReviewAutoPlay: false,
    speechRate: 1.0,
    preferredVoice: "Google Translate",
  },
  languages: {
    appLanguage: "fa",
    flashcardOutputLanguage: "fa",
    learningLanguage: "de",
    explanationLanguage: "fa",
    secondaryTranslationLanguage: "en",
  },
};

export interface IFlashcardRepository {
  getAll(): Promise<Flashcard[]>;
  getById(id: string): Promise<Flashcard | undefined>;
  save(card: Flashcard): Promise<void>;
  delete(id: string): Promise<void>;
  search(query: string): Promise<Flashcard[]>;
}

export interface ILeitnerRepository {
  getAll(): Promise<LeitnerState[]>;
  getByCardId(cardId: string): Promise<LeitnerState | undefined>;
  save(state: LeitnerState): Promise<void>;
  delete(cardId: string): Promise<void>;
}

export interface IReviewEventRepository {
  add(event: ReviewEvent): Promise<void>;
  getByCardId(cardId: string): Promise<ReviewEvent[]>;
  getAll(): Promise<ReviewEvent[]>;
  deleteByCardId(cardId: string): Promise<void>;
}

export interface ITemplateRepository {
  getDefault(): Promise<CardTemplate>;
  getById(id: string): Promise<CardTemplate | undefined>;
  save(template: CardTemplate): Promise<void>;
}

export interface ISettingsRepository {
  get(): Promise<AppSettings>;
  save(settings: AppSettings): Promise<void>;
}

export interface ISituationRepository {
  getAll(): Promise<SavedSituation[]>;
  getById(id: string): Promise<SavedSituation | undefined>;
  save(situation: SavedSituation): Promise<void>;
  delete(id: string): Promise<void>;
}

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    let resolved = false;
    const timer = setTimeout(() => {
      if (!resolved) {
        resolved = true;
        resolve(fallback);
      }
    }, ms);

    promise
      .then((res) => {
        if (!resolved) {
          resolved = true;
          clearTimeout(timer);
          resolve(res);
        }
      })
      .catch(() => {
        if (!resolved) {
          resolved = true;
          clearTimeout(timer);
          resolve(fallback);
        }
      });
  });
}

// Dexie implementations
export class DexieFlashcardRepository implements IFlashcardRepository {
  async getAll(): Promise<Flashcard[]> {
    try {
      return await withTimeout(db.flashcards.toArray(), 1500, []);
    } catch (e) {
      console.warn("[Dexie] flashcards.getAll error:", e);
      return [];
    }
  }

  async getById(id: string): Promise<Flashcard | undefined> {
    try {
      return await withTimeout(db.flashcards.get(id), 1500, undefined);
    } catch (e) {
      console.warn("[Dexie] flashcards.getById error:", e);
      return undefined;
    }
  }

  async save(card: Flashcard): Promise<void> {
    try {
      await withTimeout(db.flashcards.put(card), 1500, undefined as any);
    } catch (e) {
      console.warn("[Dexie] flashcards.save error:", e);
    }
  }

  async delete(id: string): Promise<void> {
    try {
      await withTimeout(db.flashcards.delete(id), 1500, undefined as any);
    } catch (e) {
      console.warn("[Dexie] flashcards.delete error:", e);
    }
  }

  async search(query: string): Promise<Flashcard[]> {
    try {
      const q = query.trim().toLowerCase();
      if (!q) return this.getAll();
      const all = await this.getAll();
      return all.filter((card) => {
        return (
          card.term.toLowerCase().includes(q) ||
          card.canonicalForm.toLowerCase().includes(q) ||
          card.primaryMeaning.toLowerCase().includes(q) ||
          (card.synonym ? card.synonym.toLowerCase().includes(q) : false) ||
          card.exampleFull.toLowerCase().includes(q)
        );
      });
    } catch (e) {
      console.warn("[Dexie] flashcards.search error:", e);
      return [];
    }
  }
}

export class DexieLeitnerRepository implements ILeitnerRepository {
  async getAll(): Promise<LeitnerState[]> {
    try {
      return await withTimeout(db.leitnerStates.toArray(), 1500, []);
    } catch (e) {
      console.warn("[Dexie] leitnerStates.getAll error:", e);
      return [];
    }
  }

  async getById(cardId: string): Promise<LeitnerState | undefined> {
    try {
      return await withTimeout(db.leitnerStates.get(cardId), 1500, undefined);
    } catch (e) {
      console.warn("[Dexie] leitnerStates.getById error:", e);
      return undefined;
    }
  }

  async getByCardId(cardId: string): Promise<LeitnerState | undefined> {
    try {
      return await withTimeout(db.leitnerStates.get(cardId), 1500, undefined);
    } catch (e) {
      console.warn("[Dexie] leitnerStates.getByCardId error:", e);
      return undefined;
    }
  }

  async save(state: LeitnerState): Promise<void> {
    try {
      await withTimeout(db.leitnerStates.put(state), 1500, undefined as any);
    } catch (e) {
      console.warn("[Dexie] leitnerStates.save error:", e);
    }
  }

  async delete(cardId: string): Promise<void> {
    try {
      await withTimeout(db.leitnerStates.delete(cardId), 1500, undefined as any);
    } catch (e) {
      console.warn("[Dexie] leitnerStates.delete error:", e);
    }
  }
}

export class DexieReviewEventRepository implements IReviewEventRepository {
  async add(event: ReviewEvent): Promise<void> {
    try {
      await withTimeout(db.reviewEvents.put(event), 1500, undefined as any);
    } catch (e) {
      console.warn("[Dexie] reviewEvents.add error:", e);
    }
  }

  async getByCardId(cardId: string): Promise<ReviewEvent[]> {
    try {
      return await withTimeout(db.reviewEvents.where("cardId").equals(cardId).toArray(), 1500, []);
    } catch (e) {
      console.warn("[Dexie] reviewEvents.getByCardId error:", e);
      return [];
    }
  }

  async getAll(): Promise<ReviewEvent[]> {
    try {
      return await withTimeout(db.reviewEvents.toArray(), 1500, []);
    } catch (e) {
      console.warn("[Dexie] reviewEvents.getAll error:", e);
      return [];
    }
  }

  async deleteByCardId(cardId: string): Promise<void> {
    try {
      await withTimeout(db.reviewEvents.where("cardId").equals(cardId).delete(), 1500, undefined as any);
    } catch (e) {
      console.warn("[Dexie] reviewEvents.deleteByCardId error:", e);
    }
  }
}

export class DexieTemplateRepository implements ITemplateRepository {
  async getDefault(): Promise<CardTemplate> {
    try {
      const found = await withTimeout(db.templates.get(DEFAULT_TEMPLATE.id), 1500, undefined);
      if (!found) {
        try {
          await db.templates.put(DEFAULT_TEMPLATE);
        } catch {}
        return DEFAULT_TEMPLATE;
      }

      // Auto-migrate missing sections if template was created in an older schema
      const existingKeys = new Set(found.backSections.map((s) => s.key));
      let hasChanges = false;
      const mergedSections = [...found.backSections].sort((a, b) => a.order - b.order);

      DEFAULT_TEMPLATE.backSections.forEach((defSec) => {
        if (!existingKeys.has(defSec.key)) {
          if (defSec.key === "transformedExample") {
            const afterIdx = mergedSections.findIndex(
              (s) => s.key === "exampleTranslation"
            );
            const fallbackIdx =
              afterIdx !== -1
                ? afterIdx
                : mergedSections.findIndex((s) => s.key === "example");
            if (fallbackIdx !== -1) {
              mergedSections.splice(fallbackIdx + 1, 0, { ...defSec });
            } else {
              mergedSections.push({ ...defSec });
            }
          } else {
            mergedSections.push({ ...defSec });
          }
          hasChanges = true;
        }
      });

      if (hasChanges) {
        mergedSections.forEach((sec, idx) => {
          sec.order = idx + 1;
        });
      }

      const frontConfig = {
        ...DEFAULT_TEMPLATE.frontConfig,
        ...(found.frontConfig || {}),
      };

      if (hasChanges || !found.frontConfig) {
        const updated: CardTemplate = {
          ...found,
          frontConfig,
          backSections: mergedSections,
        };
        try {
          await db.templates.put(updated);
        } catch {}
        return updated;
      }

      return found;
    } catch (e) {
      console.warn("[Dexie] templateRepo.getDefault error:", e);
      return DEFAULT_TEMPLATE;
    }
  }

  async getById(id: string): Promise<CardTemplate | undefined> {
    try {
      const found = await withTimeout(db.templates.get(id), 1500, undefined);
      if (!found && id === DEFAULT_TEMPLATE.id) {
        return DEFAULT_TEMPLATE;
      }
      return found;
    } catch (e) {
      console.warn("[Dexie] templateRepo.getById error:", e);
      return DEFAULT_TEMPLATE;
    }
  }

  async save(template: CardTemplate): Promise<void> {
    try {
      await withTimeout(db.templates.put(template), 1500, undefined as any);
    } catch (e) {
      console.warn("[Dexie] templateRepo.save error:", e);
    }
  }
}

export class DexieSettingsRepository implements ISettingsRepository {
  private readonly SETTINGS_KEY = "app_settings";

  async get(): Promise<AppSettings> {
    try {
      const record = await withTimeout(db.settings.get(this.SETTINGS_KEY), 1500, undefined);
      if (record) {
        // Merge with defaults in case of any new fields
        return {
          ...DEFAULT_SETTINGS,
          ...record.data,
          leitnerIntervals: {
            ...DEFAULT_SETTINGS.leitnerIntervals,
            ...(record.data.leitnerIntervals || {}),
          },
          study: {
            ...DEFAULT_SETTINGS.study,
            ...(record.data.study || {}),
          },
          audio: {
            ...DEFAULT_SETTINGS.audio,
            ...(record.data.audio || {}),
          },
          languages: {
            ...DEFAULT_SETTINGS.languages,
            ...(record.data.languages || {}),
          },
          quickReviewAudio: {
            ...DEFAULT_SETTINGS.quickReviewAudio,
            ...(record.data.quickReviewAudio || {}),
          },
          quickReview: {
            ...DEFAULT_QUICK_REVIEW_PREFERENCES,
            ...(record.data.quickReview || {}),
          },
        };
      }
      try {
        await db.settings.put({ id: this.SETTINGS_KEY, data: DEFAULT_SETTINGS });
      } catch {}
      return DEFAULT_SETTINGS;
    } catch (e) {
      console.warn("[Dexie] settingsRepo.get error:", e);
      return DEFAULT_SETTINGS;
    }
  }

  async save(settings: AppSettings): Promise<void> {
    try {
      await withTimeout(db.settings.put({ id: this.SETTINGS_KEY, data: settings }), 1500, undefined as any);
    } catch (e) {
      console.warn("[Dexie] settingsRepo.save error:", e);
    }
  }
}



export class DexieSituationRepository implements ISituationRepository {
  async getAll(): Promise<SavedSituation[]> {
    try {
      const items = await withTimeout(db.situations.toArray(), 1500, []);
      return items.sort((a, b) => {
        const ta = new Date(a.updatedAt || a.createdAt || 0).getTime();
        const tb = new Date(b.updatedAt || b.createdAt || 0).getTime();
        return tb - ta;
      });
    } catch (e) {
      console.warn("[Dexie] situations.getAll error:", e);
      return [];
    }
  }

  async getById(id: string): Promise<SavedSituation | undefined> {
    try {
      return await withTimeout(db.situations.get(id), 1500, undefined);
    } catch (e) {
      console.warn("[Dexie] situations.getById error:", e);
      return undefined;
    }
  }

  async save(situation: SavedSituation): Promise<void> {
    try {
      await withTimeout(db.situations.put(situation), 1500, undefined as any);
    } catch (e) {
      console.warn("[Dexie] situations.save error:", e);
    }
  }

  async delete(id: string): Promise<void> {
    try {
      await withTimeout(db.situations.delete(id), 1500, undefined as any);
    } catch (e) {
      console.warn("[Dexie] situations.delete error:", e);
    }
  }
}

// Delegating implementations that switch between Dexie (offline/signed-out) and Firestore (signed-in)
import { FirestoreFlashcardRepository } from "./firestore/FirestoreFlashcardRepository";
import { FirestoreLeitnerRepository } from "./firestore/FirestoreLeitnerRepository";
import { FirestoreReviewEventRepository } from "./firestore/FirestoreReviewEventRepository";
import { FirestoreTemplateRepository } from "./firestore/FirestoreTemplateRepository";
import { FirestoreSettingsRepository } from "./firestore/FirestoreSettingsRepository";
import { FirestoreSituationRepository } from "./firestore/FirestoreSituationRepository";

class DelegatingFlashcardRepository implements IFlashcardRepository {
  private dexie = new DexieFlashcardRepository();
  private firestore: FirestoreFlashcardRepository | null = null;

  setFirestore(repo: FirestoreFlashcardRepository | null) {
    this.firestore = repo;
  }

  get active(): IFlashcardRepository {
    return this.firestore || this.dexie;
  }

  getAll(): Promise<Flashcard[]> {
    return this.active.getAll();
  }

  getById(id: string): Promise<Flashcard | undefined> {
    return this.active.getById(id);
  }

  save(card: Flashcard): Promise<void> {
    return this.active.save(card);
  }

  delete(id: string): Promise<void> {
    return this.active.delete(id);
  }

  search(query: string): Promise<Flashcard[]> {
    return this.active.search(query);
  }
}

class DelegatingLeitnerRepository implements ILeitnerRepository {
  private dexie = new DexieLeitnerRepository();
  private firestore: FirestoreLeitnerRepository | null = null;

  setFirestore(repo: FirestoreLeitnerRepository | null) {
    this.firestore = repo;
  }

  get active(): ILeitnerRepository {
    return this.firestore || this.dexie;
  }

  getAll(): Promise<LeitnerState[]> {
    return this.active.getAll();
  }

  getByCardId(cardId: string): Promise<LeitnerState | undefined> {
    return this.active.getByCardId(cardId);
  }

  save(state: LeitnerState): Promise<void> {
    return this.active.save(state);
  }

  delete(cardId: string): Promise<void> {
    return this.active.delete(cardId);
  }
}

class DelegatingReviewEventRepository implements IReviewEventRepository {
  private dexie = new DexieReviewEventRepository();
  private firestore: FirestoreReviewEventRepository | null = null;

  setFirestore(repo: FirestoreReviewEventRepository | null) {
    this.firestore = repo;
  }

  get active(): IReviewEventRepository {
    return this.firestore || this.dexie;
  }

  add(event: ReviewEvent): Promise<void> {
    return this.active.add(event);
  }

  getByCardId(cardId: string): Promise<ReviewEvent[]> {
    return this.active.getByCardId(cardId);
  }

  getAll(): Promise<ReviewEvent[]> {
    return this.active.getAll();
  }

  deleteByCardId(cardId: string): Promise<void> {
    return this.active.deleteByCardId(cardId);
  }
}

class DelegatingTemplateRepository implements ITemplateRepository {
  private dexie = new DexieTemplateRepository();
  private firestore: FirestoreTemplateRepository | null = null;

  setFirestore(repo: FirestoreTemplateRepository | null) {
    this.firestore = repo;
  }

  get active(): ITemplateRepository {
    return this.firestore || this.dexie;
  }

  getDefault(): Promise<CardTemplate> {
    return this.active.getDefault();
  }

  getById(id: string): Promise<CardTemplate | undefined> {
    return this.active.getById(id);
  }

  save(template: CardTemplate): Promise<void> {
    return this.active.save(template);
  }
}

class DelegatingSettingsRepository implements ISettingsRepository {
  private dexie = new DexieSettingsRepository();
  private firestore: FirestoreSettingsRepository | null = null;

  setFirestore(repo: FirestoreSettingsRepository | null) {
    this.firestore = repo;
  }

  get active(): ISettingsRepository {
    return this.firestore || this.dexie;
  }

  get(): Promise<AppSettings> {
    return this.active.get();
  }

  save(settings: AppSettings): Promise<void> {
    return this.active.save(settings);
  }
}

class DelegatingSituationRepository implements ISituationRepository {
  private dexie = new DexieSituationRepository();
  private firestore: FirestoreSituationRepository | null = null;

  setFirestore(repo: FirestoreSituationRepository | null) {
    this.firestore = repo;
  }

  get active(): ISituationRepository {
    return this.firestore || this.dexie;
  }

  getAll(): Promise<SavedSituation[]> {
    return this.active.getAll();
  }

  getById(id: string): Promise<SavedSituation | undefined> {
    return this.active.getById(id);
  }

  save(situation: SavedSituation): Promise<void> {
    return this.active.save(situation);
  }

  delete(id: string): Promise<void> {
    return this.active.delete(id);
  }
}

export const flashcardRepo = new DelegatingFlashcardRepository();
export const leitnerRepo = new DelegatingLeitnerRepository();
export const reviewEventRepo = new DelegatingReviewEventRepository();
export const templateRepo = new DelegatingTemplateRepository();
export const settingsRepo = new DelegatingSettingsRepository();
export const situationRepo = new DelegatingSituationRepository();

export function setActiveRepositoryUser(uid: string | null) {
  if (uid) {
    flashcardRepo.setFirestore(new FirestoreFlashcardRepository(uid));
    leitnerRepo.setFirestore(new FirestoreLeitnerRepository(uid));
    reviewEventRepo.setFirestore(new FirestoreReviewEventRepository(uid));
    templateRepo.setFirestore(new FirestoreTemplateRepository(uid));
    settingsRepo.setFirestore(new FirestoreSettingsRepository(uid));
    situationRepo.setFirestore(new FirestoreSituationRepository(uid));
  } else {
    flashcardRepo.setFirestore(null);
    leitnerRepo.setFirestore(null);
    reviewEventRepo.setFirestore(null);
    templateRepo.setFirestore(null);
    settingsRepo.setFirestore(null);
    situationRepo.setFirestore(null);
  }
}
