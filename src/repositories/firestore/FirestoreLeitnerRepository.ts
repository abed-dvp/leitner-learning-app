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
import type { LeitnerState } from "../../types";
import type { ILeitnerRepository } from "../index";

export class FirestoreLeitnerRepository implements ILeitnerRepository {
  constructor(private readonly uid: string) {}

  private get collectionRef() {
    return collection(firestore, "users", this.uid, "leitnerStates");
  }

  private docRef(cardId: string) {
    return doc(firestore, "users", this.uid, "leitnerStates", cardId);
  }

  async getAll(): Promise<LeitnerState[]> {
    const snapshot = await getDocs(this.collectionRef);
    const states: LeitnerState[] = [];
    snapshot.forEach((d) => {
      const { _serverUpdatedAt, ...stateData } = d.data();
      states.push(stateData as LeitnerState);
    });
    return states;
  }

  async getById(cardId: string): Promise<LeitnerState | undefined> {
    return this.getByCardId(cardId);
  }

  async getByCardId(cardId: string): Promise<LeitnerState | undefined> {
    const snap = await getDoc(this.docRef(cardId));
    if (!snap.exists()) return undefined;
    const { _serverUpdatedAt, ...stateData } = snap.data();
    return stateData as LeitnerState;
  }

  async save(state: LeitnerState): Promise<void> {
    const updatedAt = state.updatedAt || new Date().toISOString();
    await setDoc(
      this.docRef(state.cardId),
      {
        ...state,
        updatedAt,
        _serverUpdatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  }

  async delete(cardId: string): Promise<void> {
    await deleteDoc(this.docRef(cardId));
  }
}
