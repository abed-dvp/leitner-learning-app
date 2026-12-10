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
import type { Flashcard } from "../../types";
import type { IFlashcardRepository } from "../index";

export class FirestoreFlashcardRepository implements IFlashcardRepository {
  constructor(private readonly uid: string) {}

  private get collectionRef() {
    return collection(firestore, "users", this.uid, "flashcards");
  }

  private docRef(id: string) {
    return doc(firestore, "users", this.uid, "flashcards", id);
  }

  async getAll(): Promise<Flashcard[]> {
    const snapshot = await getDocs(this.collectionRef);
    const cards: Flashcard[] = [];
    snapshot.forEach((d) => {
      const data = d.data();
      // Remove any firestore internal timestamps if present before returning
      const { _serverUpdatedAt, ...cardData } = data;
      cards.push(cardData as Flashcard);
    });
    return cards;
  }

  async getById(id: string): Promise<Flashcard | undefined> {
    const snap = await getDoc(this.docRef(id));
    if (!snap.exists()) return undefined;
    const { _serverUpdatedAt, ...cardData } = snap.data();
    return cardData as Flashcard;
  }

  async save(card: Flashcard): Promise<void> {
    const updatedAt = card.updatedAt || new Date().toISOString();
    await setDoc(
      this.docRef(card.id),
      {
        ...card,
        updatedAt,
        _serverUpdatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  }

  async delete(id: string): Promise<void> {
    await deleteDoc(this.docRef(id));
  }

  async search(query: string): Promise<Flashcard[]> {
    const q = query.trim().toLowerCase();
    const all = await this.getAll();
    if (!q) return all;
    return all.filter((card) => {
      return (
        card.term.toLowerCase().includes(q) ||
        card.canonicalForm.toLowerCase().includes(q) ||
        card.primaryMeaning.toLowerCase().includes(q) ||
        (card.synonym ? card.synonym.toLowerCase().includes(q) : false) ||
        card.exampleFull.toLowerCase().includes(q)
      );
    });
  }
}
