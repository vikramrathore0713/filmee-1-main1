import { getApp, getApps, initializeApp } from "firebase/app";
import {
  Auth,
  User as FirebaseUser,
  createUserWithEmailAndPassword,
  getAuth,
  inMemoryPersistence,
  initializeAuth,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut
} from "firebase/auth";
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where
} from "firebase/firestore";
import { config } from "./config";

export type FilmeeUser = {
  id: string;
  username: string;
  displayName: string;
  email?: string;
  bio?: string;
  profileImageUrl?: string;
  isProfileSetup: boolean;
  isAdmin?: boolean;
};

export type FeedPost = {
  id: string;
  type: "dialog" | "review";
  text: string;
  userDisplayName: string;
  username?: string;
  userAvatar?: string;
  createdAt?: string;
  likes?: number;
  comments?: number;
  reposts?: number;
  movieTitle?: string;
  moviePoster?: string;
  rating?: number;
};

const app = getApps().length ? getApp() : initializeApp(config.firebase);

let authInstance: Auth;
try {
  authInstance = initializeAuth(app, { persistence: inMemoryPersistence });
} catch {
  authInstance = getAuth(app);
}

export const auth = authInstance;
export const db = getFirestore(app);

function currentDate(value: any): string | undefined {
  if (!value) return undefined;
  if (typeof value === "string") return value;
  if (typeof value.toDate === "function") return value.toDate().toISOString();
  return undefined;
}

async function profileFromFirebaseUser(firebaseUser: FirebaseUser): Promise<FilmeeUser | null> {
  const snap = await getDoc(doc(db, "users", firebaseUser.uid));
  if (!snap.exists()) return null;
  const data = snap.data() as Omit<FilmeeUser, "id">;
  return { ...data, id: firebaseUser.uid };
}

export function subscribeAuth(callback: (user: FilmeeUser | null) => void) {
  return onAuthStateChanged(auth, async (firebaseUser) => {
    if (!firebaseUser) {
      callback(null);
      return;
    }

    try {
      callback(await profileFromFirebaseUser(firebaseUser));
    } catch {
      callback(null);
    }
  });
}

export async function login(identifier: string, password: string) {
  let email = identifier.trim();

  if (!email.includes("@")) {
    const usernameQuery = query(collection(db, "users"), where("username", "==", email), limit(1));
    const results = await getDocs(usernameQuery);
    const first = results.docs[0];
    if (!first) throw new Error("Username not found");
    email = String(first.data().email ?? "");
  }

  const credential = await signInWithEmailAndPassword(auth, email, password);
  const profile = await profileFromFirebaseUser(credential.user);
  if (!profile) throw new Error("User profile missing");
  return profile;
}

export async function signup(displayName: string, username: string, email: string, password: string) {
  const cleanUsername = username.trim().toLowerCase().replace(/[^a-z0-9_]/g, "");
  if (!cleanUsername) throw new Error("Choose a username");

  const usernameQuery = query(collection(db, "users"), where("username", "==", cleanUsername), limit(1));
  const existing = await getDocs(usernameQuery);
  if (!existing.empty) throw new Error("Username taken");

  const credential = await createUserWithEmailAndPassword(auth, email.trim(), password);
  const user: FilmeeUser = {
    id: credential.user.uid,
    username: cleanUsername,
    displayName: displayName.trim() || cleanUsername,
    email: email.trim(),
    bio: "",
    profileImageUrl: `https://api.dicebear.com/7.x/thumbs/png?seed=${encodeURIComponent(cleanUsername)}`,
    isProfileSetup: true,
    isAdmin: false
  };

  await setDoc(doc(db, "users", credential.user.uid), user);
  return user;
}

export async function resetPassword(email: string) {
  await sendPasswordResetEmail(auth, email.trim());
}

export async function logout() {
  await signOut(auth);
}

export async function createDialog(user: FilmeeUser, text: string) {
  const trimmed = text.trim();
  if (!trimmed) throw new Error("Post cannot be empty");

  await addDoc(collection(db, "dialogs"), {
    userId: user.id,
    user: user.displayName,
    username: user.username,
    userAvatar: user.profileImageUrl,
    text: trimmed,
    createdAt: new Date().toISOString(),
    createdAtServer: serverTimestamp(),
    likes: 0,
    likedBy: [],
    comments: 0,
    reposts: 0,
    repostedBy: []
  });
}

export function subscribeFeed(callback: (posts: FeedPost[]) => void, onError: (error: Error) => void) {
  const state: Record<"dialog" | "review", FeedPost[]> = { dialog: [], review: [] };

  const publish = () => {
    const merged = [...state.dialog, ...state.review].sort((a, b) => {
      const aDate = a.createdAt ?? "";
      const bDate = b.createdAt ?? "";
      return bDate.localeCompare(aDate);
    });
    callback(merged);
  };

  const dialogsQuery = query(collection(db, "dialogs"), orderBy("createdAt", "desc"), limit(40));
  const reviewsQuery = query(collection(db, "reviews"), orderBy("createdAt", "desc"), limit(40));

  const unsubDialogs = onSnapshot(
    dialogsQuery,
    (snap) => {
      state.dialog = snap.docs.map((item) => {
        const data = item.data();
        return {
          id: item.id,
          type: "dialog",
          text: String(data.text ?? ""),
          userDisplayName: String(data.user ?? data.userDisplayName ?? "Filmee user"),
          username: data.username,
          userAvatar: data.userAvatar,
          createdAt: currentDate(data.createdAt),
          likes: data.likes,
          comments: data.comments,
          reposts: data.reposts
        };
      });
      publish();
    },
    (error) => onError(error)
  );

  const unsubReviews = onSnapshot(
    reviewsQuery,
    (snap) => {
      state.review = snap.docs.map((item) => {
        const data = item.data();
        return {
          id: item.id,
          type: "review",
          text: String(data.text ?? ""),
          userDisplayName: String(data.userDisplayName ?? "Filmee user"),
          username: data.userUsername,
          userAvatar: data.userAvatar,
          createdAt: currentDate(data.createdAt),
          likes: data.likes,
          comments: data.comments,
          reposts: data.reposts,
          movieTitle: data.movieTitle,
          moviePoster: data.moviePoster,
          rating: data.rating
        };
      });
      publish();
    },
    (error) => onError(error)
  );

  return () => {
    unsubDialogs();
    unsubReviews();
  };
}
