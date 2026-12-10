import {
  doc,
  getDoc,
  getDocs,
  setDoc,
  collection,
  serverTimestamp,
} from "firebase/firestore";
import { safeStorage } from "../utils/storage";

import { firestore } from "./firebase/firebase";
import { db } from "../db/database";
import type { Flashcard, LeitnerState, ReviewEvent, CardTemplate, SavedSituation } from "../types";

export interface MigrationResult {
  migrated: boolean;
  cardsMigrated: number;
  statesMigrated: number;
  eventsMigrated: number;
  error?: string;
}

export class MigrationService {
  /**
   * Safely migrates local IndexedDB data to Cloud Firestore upon the user's first login.
   * Performs an idempotent safe-merge based on stable IDs and timestamps.
   */
  static async migrateLegacyIndexedDb(uid: string): Promise<MigrationResult> {
    try {
      // 1. Check local marker first for fast return
      const localMarkerKey = `leitner_migrated_${uid}`;
      const hasLocalMarker = safeStorage.getItem(localMarkerKey) === "true";

      // 2. Check cloud migration document
      const migrationDocRef = doc(firestore, "users", uid, "settings", "migration");
      const migrationSnap = await getDoc(migrationDocRef);

      if (hasLocalMarker && migrationSnap.exists()) {
        return { migrated: false, cardsMigrated: 0, statesMigrated: 0, eventsMigrated: 0 };
      }

      // If cloud already has the migration marker, record local marker and exit
      if (migrationSnap.exists()) {
        safeStorage.setItem(localMarkerKey, "true");
        return { migrated: false, cardsMigrated: 0, statesMigrated: 0, eventsMigrated: 0 };
      }

      // 3. Read legacy data from IndexedDB
      const localCards: Flashcard[] = await db.flashcards.toArray();
      const localStates: LeitnerState[] = await db.leitnerStates.toArray();
      const localEvents: ReviewEvent[] = await db.reviewEvents.toArray();
      const localTemplates: CardTemplate[] = await db.templates.toArray();
      const localSituations: SavedSituation[] = await db.situations.toArray().catch(() => []);
      const localSettingsRecord = await db.settings.get("app_settings");

      // If IndexedDB has no data at all, mark as completed and return
      if (
        localCards.length === 0 &&
        localStates.length === 0 &&
        localEvents.length === 0 &&
        localSituations.length === 0 &&
        !localSettingsRecord
      ) {
        await setDoc(migrationDocRef, {
          localIndexedDbMigrationVersion: 1,
          completedAt: serverTimestamp(),
          migratedAt: new Date().toISOString(),
          status: "empty_local",
        });
        safeStorage.setItem(localMarkerKey, "true");
        return { migrated: true, cardsMigrated: 0, statesMigrated: 0, eventsMigrated: 0 };
      }


      // 4. Fetch existing Cloud data to perform safe-merge
      const [
        cloudCardsSnap,
        cloudStatesSnap,
        cloudEventsSnap,
        cloudTemplatesSnap,
        cloudSettingsSnap,
      ] = await Promise.all([
        getDocs(collection(firestore, "users", uid, "flashcards")),
        getDocs(collection(firestore, "users", uid, "leitnerStates")),
        getDocs(collection(firestore, "users", uid, "reviewEvents")),
        getDocs(collection(firestore, "users", uid, "templates")),
        getDoc(doc(firestore, "users", uid, "settings", "app")),
      ]);

      const cloudCardsMap = new Map<string, Flashcard>();
      cloudCardsSnap.forEach((d) => {
        cloudCardsMap.set(d.id, d.data() as Flashcard);
      });

      const cloudStatesMap = new Map<string, LeitnerState>();
      cloudStatesSnap.forEach((d) => {
        cloudStatesMap.set(d.id, d.data() as LeitnerState);
      });

      const cloudEventIds = new Set<string>();
      cloudEventsSnap.forEach((d) => {
        cloudEventIds.add(d.id);
      });

      const cloudTemplatesMap = new Map<string, CardTemplate>();
      cloudTemplatesSnap.forEach((d) => {
        cloudTemplatesMap.set(d.id, d.data() as CardTemplate);
      });

      let cardsMigrated = 0;
      let statesMigrated = 0;
      let eventsMigrated = 0;

      // 5. Safe merge Flashcards (idempotent, stable ID)
      for (const card of localCards) {
        const cloudCard = cloudCardsMap.get(card.id);
        if (!cloudCard) {
          await setDoc(
            doc(firestore, "users", uid, "flashcards", card.id),
            { ...card, _serverUpdatedAt: serverTimestamp() },
            { merge: true }
          );
          cardsMigrated++;
        } else {
          // If both exist, compare updatedAt; keep newer
          const localTime = new Date(card.updatedAt || card.createdAt || 0).getTime();
          const cloudTime = new Date(cloudCard.updatedAt || cloudCard.createdAt || 0).getTime();
          if (localTime > cloudTime) {
            await setDoc(
              doc(firestore, "users", uid, "flashcards", card.id),
              { ...card, _serverUpdatedAt: serverTimestamp() },
              { merge: true }
            );
            cardsMigrated++;
          }
        }
      }

      // 6. Safe merge LeitnerStates (idempotent, stable cardId, preserves box and dates!)
      for (const state of localStates) {
        const cloudState = cloudStatesMap.get(state.cardId);
        if (!cloudState) {
          await setDoc(
            doc(firestore, "users", uid, "leitnerStates", state.cardId),
            { ...state, _serverUpdatedAt: serverTimestamp() },
            { merge: true }
          );
          statesMigrated++;
        } else {
          const localTime = new Date(state.updatedAt || state.createdAt || 0).getTime();
          const cloudTime = new Date(cloudState.updatedAt || cloudState.createdAt || 0).getTime();
          if (localTime > cloudTime) {
            await setDoc(
              doc(firestore, "users", uid, "leitnerStates", state.cardId),
              { ...state, _serverUpdatedAt: serverTimestamp() },
              { merge: true }
            );
            statesMigrated++;
          }
        }
      }

      // 7. Safe merge ReviewEvents (append-only, unique event.id)
      for (const event of localEvents) {
        if (!cloudEventIds.has(event.id)) {
          await setDoc(
            doc(firestore, "users", uid, "reviewEvents", event.id),
            { ...event, _serverCreatedAt: serverTimestamp() }
          );
          eventsMigrated++;
        }
      }

      // 8. Safe merge Templates
      for (const tpl of localTemplates) {
        const cloudTpl = cloudTemplatesMap.get(tpl.id);
        if (!cloudTpl) {
          await setDoc(
            doc(firestore, "users", uid, "templates", tpl.id),
            { ...tpl, _serverUpdatedAt: serverTimestamp() },
            { merge: true }
          );
        } else {
          const localTime = new Date(tpl.updatedAt || tpl.createdAt || 0).getTime();
          const cloudTime = new Date(cloudTpl.updatedAt || cloudTpl.createdAt || 0).getTime();
          if (localTime > cloudTime || (tpl.version || 1) > (cloudTpl.version || 1)) {
            await setDoc(
              doc(firestore, "users", uid, "templates", tpl.id),
              { ...tpl, _serverUpdatedAt: serverTimestamp() },
              { merge: true }
            );
          }
        }
      }

      // 9. Safe merge Settings
      if (localSettingsRecord && !cloudSettingsSnap.exists()) {
        await setDoc(
          doc(firestore, "users", uid, "settings", "app"),
          { ...localSettingsRecord.data, _serverUpdatedAt: serverTimestamp() },
          { merge: true }
        );
      }

      // 9b. Safe merge Saved Situations
      if (localSituations.length > 0) {
        const cloudSituationsSnap = await getDocs(
          collection(firestore, "users", uid, "situations")
        );
        const cloudSituationsMap = new Map<string, SavedSituation>();
        cloudSituationsSnap.forEach((d) => {
          cloudSituationsMap.set(d.id, d.data() as SavedSituation);
        });

        for (const sit of localSituations) {
          const cloudSit = cloudSituationsMap.get(sit.id);
          const localTime = new Date(sit.updatedAt || sit.createdAt || 0).getTime();
          const cloudTime = cloudSit
            ? new Date(cloudSit.updatedAt || cloudSit.createdAt || 0).getTime()
            : -1;
          if (!cloudSit || localTime > cloudTime) {
            await setDoc(
              doc(firestore, "users", uid, "situations", sit.id),
              { ...sit, _serverUpdatedAt: serverTimestamp() },
              { merge: true }
            );
          }
        }
      }

      // 10. Record migration marker in Firestore and localStorage
      await setDoc(migrationDocRef, {
        localIndexedDbMigrationVersion: 1,
        completedAt: serverTimestamp(),
        migratedAt: new Date().toISOString(),
        cardsMigrated,
        statesMigrated,
        eventsMigrated,
        status: "completed",
      });

      safeStorage.setItem(localMarkerKey, "true");

      return {
        migrated: true,
        cardsMigrated,
        statesMigrated,
        eventsMigrated,
      };
    } catch (err: unknown) {
      console.error("Migration from IndexedDB failed:", err);
      return {
        migrated: false,
        cardsMigrated: 0,
        statesMigrated: 0,
        eventsMigrated: 0,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }
}
