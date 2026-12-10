import { doc, getDoc, setDoc, serverTimestamp } from "firebase/firestore";
import { firestore } from "../../services/firebase/firebase";
import { DEFAULT_SETTINGS } from "../index";
import { DEFAULT_QUICK_REVIEW_PREFERENCES, type AppSettings } from "../../types";
import type { ISettingsRepository } from "../index";

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value && typeof value === "object") {
    const result: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        result[k] = stripUndefined(v);
      }
    }
    return result as T;
  }
  return value;
}

export class FirestoreSettingsRepository implements ISettingsRepository {
  constructor(private readonly uid: string) {}

  private get docRef() {
    return doc(firestore, "users", this.uid, "settings", "app");
  }

  async get(): Promise<AppSettings> {
    const snap = await getDoc(this.docRef);
    if (snap.exists()) {
      const data = snap.data();
      const { _serverUpdatedAt, ...settingsData } = data;
      return {
        ...DEFAULT_SETTINGS,
        ...settingsData,
        leitnerIntervals: {
          ...DEFAULT_SETTINGS.leitnerIntervals,
          ...(settingsData.leitnerIntervals || {}),
        },
        study: {
          ...DEFAULT_SETTINGS.study,
          ...(settingsData.study || {}),
        },
        audio: {
          ...DEFAULT_SETTINGS.audio,
          ...(settingsData.audio || {}),
        },
        quickReviewAudio: {
          ...DEFAULT_SETTINGS.quickReviewAudio,
          ...(settingsData.quickReviewAudio || {}),
        },
        quickReview: {
          ...DEFAULT_QUICK_REVIEW_PREFERENCES,
          ...(settingsData.quickReview || {}),
        },
        visualRewards: settingsData.visualRewards || DEFAULT_SETTINGS.visualRewards || "full",
        languages: {
          ...DEFAULT_SETTINGS.languages,
          ...(settingsData.languages || {}),
        },
      } as AppSettings;
    }

    await this.save(DEFAULT_SETTINGS);
    return DEFAULT_SETTINGS;
  }

  async save(settings: AppSettings): Promise<void> {
    const cleanSettings = stripUndefined(settings);
    await setDoc(
      this.docRef,
      {
        ...cleanSettings,
        _serverUpdatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  }
}
