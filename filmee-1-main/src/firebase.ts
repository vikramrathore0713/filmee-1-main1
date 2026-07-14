import { initializeApp } from "firebase/app";
import { getAuth, browserLocalPersistence, setPersistence } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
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
setPersistence(auth, browserLocalPersistence).catch((error) => {
  console.error("Persistence setting error: ", error);
});

export const db = getFirestore(firebaseApp);

/** Load Analytics only after the app is interactive; it is never on the boot path. */
export const loadAnalytics = async () => {
  if (!firebaseConfig.appId) return null;
  const { getAnalytics, isSupported } = await import("firebase/analytics");
  if (!(await isSupported())) return null;
  return getAnalytics(firebaseApp);
};
