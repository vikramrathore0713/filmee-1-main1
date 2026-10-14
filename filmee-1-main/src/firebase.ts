import { initializeApp } from "firebase/app";
import { getAuth, browserLocalPersistence, setPersistence } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { recordAuthDiagnostic } from '../utils/authDiagnostics';
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID
};

// Initialize Firebase
export const firebaseApp = initializeApp(firebaseConfig);

// Initialize Services
export const auth = getAuth(firebaseApp);

// Set persistence to LOCAL (persists across browser restarts)
export const authPersistenceReady = setPersistence(auth, browserLocalPersistence).catch(() => {
  // Storage restrictions must not reveal SDK internals or block sign-in using
  // Firebase's available fallback persistence.
  recordAuthDiagnostic('persistence_unavailable');
});

export const db = getFirestore(firebaseApp);

/** Load Analytics only after the app is interactive; it is never on the boot path. */
export const loadAnalytics = async () => {
  if (!firebaseConfig.appId) return null;
  const { getAnalytics, isSupported } = await import("firebase/analytics");
  if (!(await isSupported())) return null;
  return getAnalytics(firebaseApp);
};
