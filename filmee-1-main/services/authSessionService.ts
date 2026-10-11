import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import { doc, getDoc, onSnapshot } from 'firebase/firestore';
import { auth, db } from '../src/firebase';
import type { User } from '../types';
import { readLocalStorage, removeLocalStorage, writeLocalStorage } from '../utils/browserStorage';

import { withEmailVerification } from '../utils/emailVerification';

type UserCallback = (user: User | null) => void;

const CACHE_KEY = 'cachedUser';
const listeners = new Set<UserCallback>();

let unsubscribeFromAuth: (() => void) | null = null;
let unsubscribeFromStatus: (() => void) | null = null;
let authLoadSequence = 0;
let statusSequence = 0;
let hasResolvedAuthState = false;
let resolvedUser: User | null = null;

function readCachedUser(): User | null {
  try {
    const raw = readLocalStorage(CACHE_KEY);
    if (!raw) return null;
    const cached = JSON.parse(raw) as User;
    return cached?.id ? withEmailVerification(cached, auth.currentUser) : null;
  } catch {
    removeLocalStorage(CACHE_KEY);
    return null;
  }
}

function persistUser(user: User | null) {
  if (user) writeLocalStorage(CACHE_KEY, JSON.stringify(user));
  else removeLocalStorage(CACHE_KEY);
}

async function loadProfile(
  firebaseUser: FirebaseUser,
  shouldCommit: () => boolean = () => true,
): Promise<User | null> {
  const cached = readCachedUser();

  try {
    const snapshot = await getDoc(doc(db, 'users', firebaseUser.uid));
    if (!snapshot.exists()) {
      // Auth deletion can fail after profile cleanup. Preserve a recovery screen
      // across refresh/sign-in instead of stranding an account with no profile.
      try {
        const deletion = await getDoc(doc(db, 'account_deletions', firebaseUser.uid));
        if (deletion.exists()) return {
          id: firebaseUser.uid, username: '', displayName: 'Account deletion',
          email: firebaseUser.email ?? undefined, isProfileSetup: false, accountDeletionPending: true,
        };
      } catch { /* A missing marker or older rules cannot attest deletion state. */ }
      return null;
    }

    const profile = withEmailVerification({ ...snapshot.data(), id: firebaseUser.uid } as User, firebaseUser);
    if (profile.isSuspended) {
      if (shouldCommit()) persistUser(null);
      return null;
    }

    if (shouldCommit()) persistUser(profile);
    return profile;
  } catch {
    // Firebase Auth persists the signed-in session locally. When the network is
    // unavailable, use only the cached profile belonging to that exact account.
    return cached?.id === firebaseUser.uid ? cached : null;
  }
}

function notifyListeners(user: User | null) {
  resolvedUser = user;
  hasResolvedAuthState = true;
  listeners.forEach((callback) => callback(user));
}

function ensureAuthSubscription() {
  if (unsubscribeFromAuth) return;

  unsubscribeFromAuth = onAuthStateChanged(auth, async (firebaseUser) => {
    const loadSequence = ++authLoadSequence;
    const statusEpoch = ++statusSequence;
    unsubscribeFromStatus?.();
    unsubscribeFromStatus = null;

    if (!firebaseUser) {
      persistUser(null);
      notifyListeners(null);
      return;
    }

    // Enforce a newly applied suspension in an already-open app as well as on
    // the next sign-in. Rules independently block writes for the suspended UID.
    let suspended = false;
    unsubscribeFromStatus = onSnapshot(doc(db, 'users', firebaseUser.uid), snapshot => {
      if (statusEpoch !== statusSequence || auth.currentUser?.uid !== firebaseUser.uid || snapshot.metadata.fromCache || !snapshot.exists()) return;
      if (snapshot.data().isSuspended === true) {
        suspended = true;
        ++authLoadSequence;
        persistUser(null);
        notifyListeners(null);
      } else if (suspended) {
        suspended = false;
        const restoreSequence = ++authLoadSequence;
        void loadProfile(firebaseUser, () => restoreSequence === authLoadSequence).then(profile => {
          if (restoreSequence === authLoadSequence) notifyListeners(profile);
        });
      }
    }, error => { console.warn('Account status could not be refreshed:', error); });

    const profile = await loadProfile(
      firebaseUser,
      () => loadSequence === authLoadSequence,
    );

    // Registration and profile updates can publish a newer, authoritative
    // profile while this Firestore read is still in flight. Never let that
    // older result replace the profile React has already received.
    if (loadSequence !== authLoadSequence) return;
    notifyListeners(profile);
  });
}

export const authSessionService = {
  getCachedUser: readCachedUser,

  /**
   * Publish a profile only when it belongs to Firebase's active account.
   * This closes the create-user/profile-write gap without trusting arbitrary
   * callers or allowing a late async profile read to overwrite the result.
   */
  publishAuthenticatedProfile(user: User): boolean {
    if (!user.id || auth.currentUser?.uid !== user.id) return false;

    user = withEmailVerification(user, auth.currentUser);
    ++authLoadSequence;

    if (user.isSuspended) {
      persistUser(null);
      notifyListeners(null);
      return false;
    }

    persistUser(user);
    notifyListeners(user);
    return true;
  },

  /**
   * Wait until Firebase has restored its persisted session and confirm that it
   * belongs to the profile we are about to query. A cached app profile is only
   * an optimistic rendering hint; it is not proof that Firestore has received
   * the corresponding Auth credentials yet.
   */
  async waitForAuthenticatedUser(expectedUserId: string): Promise<boolean> {
    await auth.authStateReady();
    return auth.currentUser?.uid === expectedUserId;
  },

  async getCurrentUser(): Promise<User | null> {
    await auth.authStateReady();
    if (!auth.currentUser) {
      persistUser(null);
      return null;
    }
    return loadProfile(auth.currentUser);
  },

  subscribe(callback: UserCallback) {
    listeners.add(callback);
    ensureAuthSubscription();

    if (hasResolvedAuthState) callback(resolvedUser);

    return () => {
      listeners.delete(callback);

      if (listeners.size === 0 && unsubscribeFromAuth) {
        ++authLoadSequence;
        unsubscribeFromAuth();
        ++statusSequence;
        unsubscribeFromStatus?.();
        unsubscribeFromStatus = null;
        unsubscribeFromAuth = null;
        hasResolvedAuthState = false;
        resolvedUser = null;
      }
    };
  },
};
