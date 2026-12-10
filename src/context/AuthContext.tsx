import React, { createContext, useContext, useEffect, useState, useRef } from "react";
import {
  auth,
  signInWithGoogle as firebaseSignIn,
  signOutUser as firebaseSignOut,
  checkRedirectResult,
  onAuthStateChanged,
  type User,
} from "../services/firebase/firebase";
import { doc, setDoc } from "firebase/firestore";
import { firestore } from "../services/firebase/firebase";
import { setActiveRepositoryUser } from "../repositories";
import { MigrationService } from "../services/MigrationService";
import { RealtimeSyncService, type SyncStatus } from "../services/firebase/RealtimeSyncService";

interface AuthContextType {
  user: User | null;
  loading: boolean;
  syncStatus: SyncStatus;
  isMigrating: boolean;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  loading: true,
  syncStatus: "synced",
  isMigrating: false,
  signInWithGoogle: async () => {},
  signOut: async () => {},
});

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("synced");
  const [isMigrating, setIsMigrating] = useState(false);
  const syncServiceRef = useRef<RealtimeSyncService | null>(null);

  useEffect(() => {
    // Check if returning from a mobile/PWA redirect sign-in
    try {
      checkRedirectResult().catch((err) => {
        console.warn("Error processing redirect result:", err);
      });
    } catch {}

    let unsubscribe = () => {};
    try {
      if (auth && (auth as any).app) {
        unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
          setUser(currentUser);

          if (currentUser) {
            // 1. Switch active repository to Firestore for this UID
            setActiveRepositoryUser(currentUser.uid);

            // 2. Start realtime sync service
            if (syncServiceRef.current) {
              syncServiceRef.current.stop();
            }
            const syncService = new RealtimeSyncService(currentUser.uid);
            syncServiceRef.current = syncService;
            syncService.onStatusChange(setSyncStatus);
            syncService.start();

            // 3. Upsert user profile record
            try {
              await setDoc(
                doc(firestore, "users", currentUser.uid),
                {
                  displayName: currentUser.displayName || null,
                  email: currentUser.email || null,
                  photoURL: currentUser.photoURL || null,
                  lastLoginAt: new Date().toISOString(),
                },
                { merge: true }
              );
            } catch (e) {
              console.warn("Could not upsert user profile document:", e);
            }

            // 4. Perform safe one-time IndexedDB legacy migration if needed
            setIsMigrating(true);
            try {
              const migrationRes = await MigrationService.migrateLegacyIndexedDb(currentUser.uid);
              if (migrationRes.migrated) {
                console.log("Migration completed successfully:", migrationRes);
                // Notify UI to refresh data
                if (typeof window !== "undefined") {
                  window.dispatchEvent(
                    new CustomEvent("leitner-data-sync", { detail: { entity: "all" } })
                  );
                }
              }
            } catch (err) {
              console.error("Migration error:", err);
            } finally {
              setIsMigrating(false);
            }
          } else {
            // User logged out: return to local Dexie repository
            setActiveRepositoryUser(null);
            if (syncServiceRef.current) {
              syncServiceRef.current.stop();
              syncServiceRef.current = null;
            }
            setSyncStatus("synced");
          }

          setLoading(false);
        });
      } else {
        setLoading(false);
      }
    } catch (err) {
      console.warn("Could not attach auth state listener:", err);
      setLoading(false);
    }

    return () => {
      try {
        unsubscribe();
      } catch {}
      if (syncServiceRef.current) {
        syncServiceRef.current.stop();
      }
    };
  }, []);


  const signInWithGoogle = async () => {
    try {
      await firebaseSignIn();
    } catch (err) {
      console.error("Google sign-in error:", err);
      throw err;
    }
  };

  const signOut = async () => {
    try {
      await firebaseSignOut();
      // Notify app that repository switched back to local
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("leitner-data-sync", { detail: { entity: "all" } })
        );
      }
    } catch (err) {
      console.error("Sign-out error:", err);
      throw err;
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        syncStatus,
        isMigrating,
        signInWithGoogle,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
