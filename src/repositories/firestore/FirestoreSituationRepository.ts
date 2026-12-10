import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  deleteDoc,
  serverTimestamp,
} from "firebase/firestore";
import { firestore } from "../../services/firebase/firebase";
import type { SavedSituation } from "../../types";
import type { ISituationRepository } from "../index";

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

export class FirestoreSituationRepository implements ISituationRepository {
  constructor(private readonly uid: string) {}

  private get collectionRef() {
    return collection(firestore, "users", this.uid, "situations");
  }

  private docRef(id: string) {
    return doc(firestore, "users", this.uid, "situations", id);
  }

  async getAll(): Promise<SavedSituation[]> {
    const snapshot = await getDocs(this.collectionRef);
    const items: SavedSituation[] = [];
    snapshot.forEach((d) => {
      const data = d.data();
      const { _serverUpdatedAt, ...situationData } = data;
      items.push(situationData as SavedSituation);
    });
    return items.sort((a, b) => {
      const ta = new Date(a.updatedAt || a.createdAt || 0).getTime();
      const tb = new Date(b.updatedAt || b.createdAt || 0).getTime();
      return tb - ta;
    });
  }

  async getById(id: string): Promise<SavedSituation | undefined> {
    const snap = await getDoc(this.docRef(id));
    if (!snap.exists()) return undefined;
    const { _serverUpdatedAt, ...situationData } = snap.data();
    return situationData as SavedSituation;
  }

  async save(situation: SavedSituation): Promise<void> {
    const updatedAt = situation.updatedAt || new Date().toISOString();
    const sanitized = stripUndefined({
      ...situation,
      updatedAt,
    });
    await setDoc(
      this.docRef(situation.id),
      {
        ...sanitized,
        _serverUpdatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  }

  async delete(id: string): Promise<void> {
    await deleteDoc(this.docRef(id));
  }
}
