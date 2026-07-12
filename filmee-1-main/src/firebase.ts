import { initializeApp } from "firebase/app";
import { getAuth, browserLocalPersistence, setPersistence } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getStorage } from "firebase/storage";
import { getAnalytics } from "firebase/analytics";
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);

// Initialize Services
export const auth = getAuth(app);

// Set persistence to LOCAL (persists across browser restarts)
setPersistence(auth, browserLocalPersistence).catch((error) => {
  console.error("Persistence setting error: ", error);
});

export const db = getFirestore(app);
export const storage = getStorage(app);
// Analytics is optional and requires an app ID. Keep local development usable
// when only the Firebase services used by the app are configured.
export const analytics = firebaseConfig.appId ? getAnalytics(app) : null;
