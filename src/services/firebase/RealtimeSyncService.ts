import {
  collection,
  doc,
  onSnapshot,
  type Unsubscribe,
} from "firebase/firestore";
import { firestore } from "./firebase";

export type SyncStatus = "synced" | "pending" | "offline";

export class RealtimeSyncService {
  private unsubs: Unsubscribe[] = [];
  private pendingWritesCount = 0;
  private onStatusChangeCallbacks: Set<(status: SyncStatus) => void> = new Set();
  private isOnline: boolean = typeof navigator !== "undefined" ? navigator.onLine : true;

  constructor(private readonly uid: string) {
    if (typeof window !== "undefined") {
      window.addEventListener("online", this.handleOnline);
      window.addEventListener("offline", this.handleOffline);
    }
  }

  private handleOnline = () => {
    this.isOnline = true;
    this.emitStatus();
  };

  private handleOffline = () => {
    this.isOnline = false;
    this.emitStatus();
  };

  public get currentStatus(): SyncStatus {
    if (!this.isOnline) return "offline";
    if (this.pendingWritesCount > 0) return "pending";
    return "synced";
  }

  public onStatusChange(cb: (status: SyncStatus) => void): () => void {
    this.onStatusChangeCallbacks.add(cb);
    cb(this.currentStatus);
    return () => this.onStatusChangeCallbacks.delete(cb);
  }

  private emitStatus() {
    const status = this.currentStatus;
    this.onStatusChangeCallbacks.forEach((cb) => cb(status));
  }

  public start() {
    this.stop();

    // 1. Flashcards listener
    const cardsCol = collection(firestore, "users", this.uid, "flashcards");
    const unsubCards = onSnapshot(
      cardsCol,
      { includeMetadataChanges: true },
      (snapshot) => {
        if (snapshot.metadata.hasPendingWrites) {
          this.pendingWritesCount = Math.max(1, this.pendingWritesCount);
        } else {
          this.pendingWritesCount = 0;
        }
        this.emitStatus();

        // Notify app that data was added/modified/deleted
        if (typeof window !== "undefined") {
          window.dispatchEvent(
            new CustomEvent("leitner-data-sync", {
              detail: { entity: "flashcards", fromCache: snapshot.metadata.fromCache },
            })
          );
        }
      },
      (err) => {
        console.warn("Firestore flashcards snapshot error:", err);
      }
    );
    this.unsubs.push(unsubCards);

    // 2. LeitnerStates listener
    const leitnerCol = collection(firestore, "users", this.uid, "leitnerStates");
    const unsubLeitner = onSnapshot(
      leitnerCol,
      { includeMetadataChanges: true },
      (snapshot) => {
        if (snapshot.metadata.hasPendingWrites) {
          this.pendingWritesCount = Math.max(1, this.pendingWritesCount);
        } else {
          this.pendingWritesCount = 0;
        }
        this.emitStatus();

        if (typeof window !== "undefined") {
          window.dispatchEvent(
            new CustomEvent("leitner-data-sync", {
              detail: { entity: "leitnerStates", fromCache: snapshot.metadata.fromCache },
            })
          );
        }
      },
      (err) => {
        console.warn("Firestore leitner snapshot error:", err);
      }
    );
    this.unsubs.push(unsubLeitner);

    // 3. Templates listener
    const templatesCol = collection(firestore, "users", this.uid, "templates");
    const unsubTemplates = onSnapshot(
      templatesCol,
      { includeMetadataChanges: true },
      (snapshot) => {
        if (typeof window !== "undefined") {
          window.dispatchEvent(
            new CustomEvent("leitner-data-sync", {
              detail: { entity: "templates", fromCache: snapshot.metadata.fromCache },
            })
          );
        }
      },
      (err) => {
        console.warn("Firestore templates snapshot error:", err);
      }
    );
    this.unsubs.push(unsubTemplates);

    // 4. App settings listener
    const settingsDocRef = doc(firestore, "users", this.uid, "settings", "app");
    const unsubSettings = onSnapshot(
      settingsDocRef,
      { includeMetadataChanges: true },
      (snapshot) => {
        if (typeof window !== "undefined") {
          window.dispatchEvent(
            new CustomEvent("leitner-data-sync", {
              detail: { entity: "settings", fromCache: snapshot.metadata.fromCache },
            })
          );
        }
      },
      (err) => {
        console.warn("Firestore settings snapshot error:", err);
      }
    );
    this.unsubs.push(unsubSettings);
  }

  public stop() {
    this.unsubs.forEach((unsub) => {
      try {
        unsub();
      } catch {}
    });
    this.unsubs = [];
    if (typeof window !== "undefined") {
      window.removeEventListener("online", this.handleOnline);
      window.removeEventListener("offline", this.handleOffline);
    }
  }
}
