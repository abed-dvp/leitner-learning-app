import { initializeApp, getApps, getApp, type FirebaseApp } from "firebase/app";
import {
  getAuth,
  initializeAuth,
  inMemoryPersistence,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut,
  onAuthStateChanged,
  type Auth,
  type User,
  type UserCredential,
} from "firebase/auth";
import {
  initializeFirestore,
  getFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from "firebase/firestore";
import firebaseConfig from "../../../firebase-applet-config.json";

// Initialize Firebase App
let firebaseAppInstance: FirebaseApp;
try {
  firebaseAppInstance = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
} catch (err) {
  console.warn("[Firebase] initializeApp note:", err);
  firebaseAppInstance = getApps().length > 0 ? getApp() : ({} as FirebaseApp);
}
export const app: FirebaseApp = firebaseAppInstance;

// Initialize Firebase Authentication safely
let authInstance: Auth;
try {
  authInstance = getAuth(app);
} catch (err) {
  try {
    authInstance = initializeAuth(app, {
      persistence: [inMemoryPersistence],
    });
  } catch {
    authInstance = {} as Auth;
  }
}
export const auth: Auth = authInstance;

// Initialize Cloud Firestore with offline persistent multi-tab cache
const databaseId = firebaseConfig.firestoreDatabaseId || "(default)";

let firestoreInstance: Firestore;
try {
  firestoreInstance = initializeFirestore(
    app,
    {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    },
    databaseId
  );
} catch (err) {
  // If already initialized or persistent cache is unsupported in the current browser context, fallback
  try {
    firestoreInstance = getFirestore(app, databaseId);
  } catch {
    try {
      firestoreInstance = getFirestore(app);
    } catch {
      firestoreInstance = {} as Firestore;
    }
  }
}

export const firestore: Firestore = firestoreInstance;


// Configure Google Auth Provider
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

/**
 * Signs in using Google Authentication.
 * Supports popup on desktop, with graceful fallback to redirect on mobile/PWA or when popup is blocked.
 */
export async function signInWithGoogle(): Promise<User | null> {
  const isMobile =
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
      navigator.userAgent
    );
  const isStandalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    ("standalone" in navigator && (navigator as unknown as { standalone: boolean }).standalone);

  if (isMobile || isStandalone) {
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      return cred.user;
    } catch (err: unknown) {
      const error = err as { code?: string };
      if (
        error.code === "auth/popup-blocked" ||
        error.code === "auth/cancelled-popup-request" ||
        error.code === "auth/popup-closed-by-user"
      ) {
        await signInWithRedirect(auth, googleProvider);
        return null;
      }
      throw err;
    }
  }

  try {
    const cred = await signInWithPopup(auth, googleProvider);
    return cred.user;
  } catch (err: unknown) {
    const error = err as { code?: string };
    if (error.code === "auth/popup-blocked") {
      await signInWithRedirect(auth, googleProvider);
      return null;
    }
    throw err;
  }
}

/**
 * Checks for any pending redirect result when returning from redirect auth.
 */
export async function checkRedirectResult(): Promise<User | null> {
  try {
    const result: UserCredential | null = await getRedirectResult(auth);
    return result?.user ?? null;
  } catch (err) {
    console.warn("Error resolving redirect result:", err);
    return null;
  }
}

/**
 * Signs out the current user safely without wiping local cloud cache.
 */
export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export { onAuthStateChanged, type User };
