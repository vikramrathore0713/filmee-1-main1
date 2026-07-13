const DEFAULT_TMDB_PROXY_URL =
  "https://us-central1-filmee-1-61498837-5c8e4.cloudfunctions.net/tmdbProxy";

export const config = {
  tmdbProxyUrl: process.env.EXPO_PUBLIC_TMDB_PROXY_URL?.trim() || DEFAULT_TMDB_PROXY_URL,
  firebase: {
    apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY ?? "",
    authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN ?? "",
    projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID ?? "",
    storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET ?? "",
    messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID ?? "",
    appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID ?? ""
  }
};

export const missingConfig = [
  ["EXPO_PUBLIC_FIREBASE_API_KEY", config.firebase.apiKey],
  ["EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN", config.firebase.authDomain],
  ["EXPO_PUBLIC_FIREBASE_PROJECT_ID", config.firebase.projectId]
]
  .filter(([, value]) => !value)
  .map(([key]) => key);
