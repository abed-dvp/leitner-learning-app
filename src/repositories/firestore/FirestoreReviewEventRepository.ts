import {
  collection,
  doc,
  getDocs,
  setDoc,
  deleteDoc,
  query,
  where,
  serverTimestamp,
} from "firebase/firestore";
import { firestore } from "../../services/firebase/firebase";
import type { ReviewEvent } from "../../types";
import type { IReviewEventRepository } from "../index";

export class FirestoreReviewEventRepository implements IReviewEventRepository {
  constructor(private readonly uid: string) {}

  private get collectionRef() {
    return collection(firestore, "users", this.uid, "reviewEvents");
  }

  async add(event: ReviewEvent): Promise<void> {
    const docRef = doc(firestore, "users", this.uid, "reviewEvents", event.id);
    await setDoc(docRef, {
      ...event,
      _serverCreatedAt: serverTimestamp(),
    });
  }

  async getByCardId(cardId: string): Promise<ReviewEvent[]> {
    const q = query(this.collectionRef, where("cardId", "==", cardId));
    const snapshot = await getDocs(q);
    const events: ReviewEvent[] = [];
    snapshot.forEach((d) => {
      const { _serverCreatedAt, ...eventData } = d.data();
      events.push(eventData as ReviewEvent);
    });
    return events;
  }

  async getAll(): Promise<ReviewEvent[]> {
    const snapshot = await getDocs(this.collectionRef);
    const events: ReviewEvent[] = [];
    snapshot.forEach((d) => {
      const { _serverCreatedAt, ...eventData } = d.data();
      events.push(eventData as ReviewEvent);
    });
    return events;
  }

  async deleteByCardId(cardId: string): Promise<void> {
    const q = query(this.collectionRef, where("cardId", "==", cardId));
    const snapshot = await getDocs(q);
    const promises: Promise<void>[] = [];
    snapshot.forEach((d) => {
      promises.push(deleteDoc(d.ref));
    });
    await Promise.all(promises);
  }
}
