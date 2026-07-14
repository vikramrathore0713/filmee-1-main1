import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from '../src/firebase';
import type { User } from '../types';

type UserCallback = (user: User | null) => void;

const CACHE_KEY = 'cachedUser';

function readCachedUser(): User | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const cached = JSON.parse(raw) as User;
    return cached?.id ? cached : null;
  } catch {
    localStorage.removeItem(CACHE_KEY);
    return null;
  }
}

function persistUser(user: User | null) {
  if (user) localStorage.setItem(CACHE_KEY, JSON.stringify(user));
  else localStorage.removeItem(CACHE_KEY);
}

async function loadProfile(firebaseUser: FirebaseUser): Promise<User | null> {
  const cached = readCachedUser();

  try {
    const snapshot = await getDoc(doc(db, 'users', firebaseUser.uid));
    if (!snapshot.exists()) return null;

    const profile = { ...snapshot.data(), id: firebaseUser.uid } as User;
    if (profile.isSuspended) {
      persistUser(null);
      return null;
    }

    persistUser(profile);
    return profile;
  } catch {
    // Firebase Auth persists the signed-in session locally. When the network is
    // unavailable, use only the cached profile belonging to that exact account.
    return cached?.id === firebaseUser.uid ? cached : null;
  }
}

export const authSessionService = {
  getCachedUser: readCachedUser,

  async getCurrentUser(): Promise<User | null> {
    await auth.authStateReady();
    if (!auth.currentUser) {
      persistUser(null);
      return null;
    }
    return loadProfile(auth.currentUser);
  },

  subscribe(callback: UserCallback) {
    return onAuthStateChanged(auth, async (firebaseUser) => {
      if (!firebaseUser) {
        persistUser(null);
        callback(null);
        return;
      }

      callback(await loadProfile(firebaseUser));
    });
  },
};
