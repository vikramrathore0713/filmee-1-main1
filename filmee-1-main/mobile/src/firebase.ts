import { getApp, getApps, initializeApp } from "firebase/app";
import {
  Auth,
  User as FirebaseUser,
  createUserWithEmailAndPassword,
  deleteUser,
  getAuth,
  inMemoryPersistence,
  initializeAuth,
  onAuthStateChanged,
  sendPasswordResetEmail,
  sendEmailVerification,
  updateProfile,
  EmailAuthProvider,
  reauthenticateWithCredential,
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
import * as firestoreDeletionApi from 'firebase/firestore';
import { cleanupOwnedAccount } from '../../shared/sparkAccountDeletion';

export type FilmeeUser = {
  id: string;
  username: string;
  displayName: string;
  email?: string;
  bio?: string;
  profileImageUrl?: string;
  isProfileSetup: boolean;
  isAdmin?: boolean;
  requiresEmailVerification?: boolean;
  emailVerified?: boolean;
  accountDeletionPending?: boolean;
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
  if (!snap.exists()) {
    try {
      const deletion = await getDoc(doc(db, 'account_deletions', firebaseUser.uid));
      return deletion.exists() ? { id: firebaseUser.uid, username: '', displayName: 'Account deletion', email: firebaseUser.email ?? undefined, isProfileSetup: false, accountDeletionPending: true } : null;
    } catch { return null; }
  }
  const data = snap.data() as Omit<FilmeeUser, "id">;
  return { ...data, id: firebaseUser.uid, ...(data.requiresEmailVerification ? { emailVerified: firebaseUser.emailVerified === true } : {}) };
}

let authGeneration = 0;
const profileListeners = new Set<(user: FilmeeUser | null) => void>();
const publishProfile = (user: FilmeeUser) => { ++authGeneration; profileListeners.forEach(callback => callback(user)); };

export function subscribeAuth(callback: (user: FilmeeUser | null) => void) {
  profileListeners.add(callback);
  const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
    const generation = ++authGeneration;
    if (!firebaseUser) {
      callback(null);
      return;
    }

    try {
      const profile = await profileFromFirebaseUser(firebaseUser);
      if (generation === authGeneration && auth.currentUser?.uid === firebaseUser.uid) callback(profile);
    } catch {
      if (generation === authGeneration) callback(null);
    }
  });
  return () => { ++authGeneration; profileListeners.delete(callback); unsubscribe(); };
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
  publishProfile(profile);
  return profile;
}

export async function signup(displayName: string, username: string, email: string, password: string) {
  const cleanUsername = username.trim().toLowerCase().replace(/[^a-z0-9_]/g, "");
  if (!cleanUsername) throw new Error("Choose a username");

  const usernameQuery = query(collection(db, "users"), where("username", "==", cleanUsername), limit(1));
  const existing = await getDocs(usernameQuery);
  if (!existing.empty) throw new Error("Username taken");

  const credential = await createUserWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
  const user: FilmeeUser = {
    id: credential.user.uid,
    username: cleanUsername,
    displayName: displayName.trim() || cleanUsername,
    email: email.trim().toLowerCase(),
    bio: "",
    profileImageUrl: `https://api.dicebear.com/7.x/thumbs/png?seed=${encodeURIComponent(cleanUsername)}`,
    isProfileSetup: true,
    requiresEmailVerification: true,
    isAdmin: false
  };

  await setDoc(doc(db, "users", credential.user.uid), user);
  const pending = { ...user, emailVerified: credential.user.emailVerified === true };
  publishProfile(pending);
  try { await updateProfile(credential.user, { displayName: user.displayName }); } catch { /* Optional personalization. */ }
  try { await sendSignupVerification(); } catch { /* Retry on the verification screen. */ }
  return pending;
}

const verificationSentAt = new Map<string, number>();
const verificationSends = new Map<string, Promise<void>>();
export function verificationCooldown() {
  const uid = auth.currentUser?.uid;
  return uid ? Math.max(0, Math.ceil(((verificationSentAt.get(uid) || 0) + 60_000 - Date.now()) / 1000)) : 0;
}
export function sendSignupVerification(): Promise<void> {
  const account = auth.currentUser;
  if (!account) return Promise.reject(new Error('Please sign in again.'));
  const existing = verificationSends.get(account.uid);
  if (existing) return existing;
  if (verificationCooldown()) return Promise.reject(new Error('Please wait before requesting another email.'));
  const task = sendEmailVerification(account).then(() => { verificationSentAt.set(account.uid, Date.now()); }).finally(() => { verificationSends.delete(account.uid); });
  verificationSends.set(account.uid, task);
  return task;
}
export async function refreshSignupVerification(): Promise<boolean> {
  const account = auth.currentUser;
  if (!account) throw new Error('Please sign in again.');
  await account.reload();
  if (!account.emailVerified || auth.currentUser?.uid !== account.uid) return false;
  await account.getIdToken(true);
  const profile = await profileFromFirebaseUser(account);
  if (!profile || auth.currentUser?.uid !== account.uid) return false;
  publishProfile(profile);
  return true;
}

export async function resetPassword(email: string) {
  await sendPasswordResetEmail(auth, email.trim());
}

export async function logout() {
  await signOut(auth);
}

export async function deleteAccount(password: string) {
  const account = auth.currentUser;
  if (!account?.email) throw new Error('Please sign in again.');
  if (!password) throw new Error('Enter your password to confirm deletion.');
  await reauthenticateWithCredential(account, EmailAuthProvider.credential(account.email, password));
  await account.getIdToken(true);
  if (auth.currentUser?.uid !== account.uid) throw new Error('Please sign in again.');
  const assertCurrent = () => { if (auth.currentUser?.uid !== account.uid) throw new Error('Please sign in again.'); };
  await cleanupOwnedAccount(db, account.uid, assertCurrent, firestoreDeletionApi);
  assertCurrent();
  await deleteUser(account);
  await logout();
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
