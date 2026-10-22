import { onIdTokenChanged, type User as FirebaseUser } from 'firebase/auth';
import { doc, getDoc, onSnapshot } from 'firebase/firestore';
import { auth, db } from '../src/firebase';
import type { User } from '../types';
import { readLocalStorage, removeLocalStorage, writeLocalStorage } from '../utils/browserStorage';
import { withEmailVerification } from '../utils/emailVerification';
import { authAccountAlias, recordAuthDiagnostic } from '../utils/authDiagnostics';
import { isGoogleOnlyAccount } from '../utils/accountDeletionMethod';

export interface AuthSessionState {
  user: User | null;
  loading: boolean;
  phase: 'restoring' | 'resolving' | 'ready' | 'unavailable';
  error: string | null;
}
type UserCallback = (user: User | null, state?: AuthSessionState) => void;
const CACHE_KEY = 'cachedUser',
  listeners = new Set<UserCallback>();
let unsubscribeFromAuth: (() => void) | null = null,
  unsubscribeFromStatus: (() => void) | null = null;
let authLoadSequence = 0,
  statusSequence = 0,
  watchedAccount: FirebaseUser | null = null;
let state: AuthSessionState = {
  user: null,
  loading: true,
  phase: 'restoring',
  error: null,
};
let inFlight: {
  account: FirebaseUser;
  sequence: number;
  task: Promise<User | null>;
} | null = null;
let stopResume: (() => void) | null = null,
  lastResume = 0;
let settledAccount: FirebaseUser | null = null,
  settledEmail: string | null | undefined = null,
  serverSuspended = false;
const isCurrent = (account: FirebaseUser, sequence: number) =>
  auth.currentUser === account && sequence === authLoadSequence;
const unavailable = () =>
  Object.assign(new Error('Your session could not be checked. Try again.'), {
    code: 'auth/session-unavailable',
  });
function notify(next: AuthSessionState) {
  state = next;
  settledAccount = next.phase === 'ready' && next.user ? auth.currentUser : null;
  settledEmail = settledAccount?.email;
  listeners.forEach((callback) => callback(next.user, next));
}
function persistUser(user: User | null) {
  if (user) writeLocalStorage(CACHE_KEY, JSON.stringify(user));
  else removeLocalStorage(CACHE_KEY);
}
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
function report(
  event: string,
  account: FirebaseUser,
  sequence: number,
  detail: Parameters<typeof recordAuthDiagnostic>[1] = {},
) {
  recordAuthDiagnostic(event, {
    account: authAccountAlias(account.uid),
    sequence,
    ...detail,
  });
}

/** A persisted Firebase flag is not a fresh negative verification decision. */
async function resolveVerification(profile: User, account: FirebaseUser, sequence: number): Promise<User | null> {
  if (!isCurrent(account, sequence)) return null;
  if (profile.requiresEmailVerification === true) {
    let reloaded = false;
    if (account.emailVerified !== true) {
      report('verification_reload', account, sequence);
      await account.reload();
      reloaded = true;
      if (!isCurrent(account, sequence)) return null;
    }
    if (account.emailVerified === true) {
      if (reloaded) {
        report('verification_token_refresh', account, sequence);
        await account.getIdToken(true);
      }
      if (!isCurrent(account, sequence)) return null;
      let token = await account.getIdTokenResult();
      if (!isCurrent(account, sequence)) return null;
      if (token.claims.email_verified !== true) {
        // An email change or a previously failed token refresh can leave
        // the local User and security-rule claims out of sync.
        notify({ user: null, loading: true, phase: 'resolving', error: null });
        report('verification_claim_mismatch', account, sequence);
        await account.reload();
        if (!isCurrent(account, sequence)) return null;
        if (account.emailVerified === true) {
          await account.getIdToken(true);
          if (!isCurrent(account, sequence)) return null;
          token = await account.getIdTokenResult();
          if (!isCurrent(account, sequence)) return null;
          if (token.claims.email_verified !== true) throw unavailable();
        }
      }
    }
    report('verification_resolved', account, sequence, {
      required: true,
      verified: account.emailVerified === true,
    });
  }
  const checked = withEmailVerification(profile, account);
  return profile.emailVerified === checked.emailVerified ? profile : checked;
}

async function loadProfile(account: FirebaseUser, sequence: number): Promise<User | null> {
  const cached = readCachedUser();
  let profile: User | null;
  try {
    const snapshot = await getDoc(doc(db, 'users', account.uid));
    if (!isCurrent(account, sequence)) return null;
    if (!snapshot.exists()) {
      try {
        const deletion = await getDoc(doc(db, 'account_deletions', account.uid));
        if (!isCurrent(account, sequence)) return null;
        if (deletion.exists())
          return {
            id: account.uid,
            username: '',
            displayName: 'Account deletion',
            email: account.email ?? undefined,
            isProfileSetup: false,
            accountDeletionPending: true,
            ...(isGoogleOnlyAccount(account) ? { signupProvider: 'google' as const } : {}),
          };
      } catch {
        /* Missing/older rules cannot attest deletion state. */
      }
      report('profile_missing', account, sequence);
      return null;
    }
    profile = { ...snapshot.data(), id: account.uid } as User;
    report('profile_loaded', account, sequence, {
      source: snapshot.metadata?.fromCache ? 'firestore-cache' : 'firestore',
    });
  } catch {
    if (!isCurrent(account, sequence)) return null;
    report('profile_read_failed', account, sequence, {
      cachedMatch: cached?.id === account.uid,
    });
    if (cached?.id !== account.uid) throw unavailable();
    profile = cached;
  }
  if (profile.isSuspended) {
    if (isCurrent(account, sequence)) persistUser(null);
    return null;
  }
  return resolveVerification(profile, account, sequence);
}

function watchStatus(account: FirebaseUser) {
  if (watchedAccount === account) return;
  unsubscribeFromStatus?.();
  const epoch = ++statusSequence;
  watchedAccount = account;
  serverSuspended = false;
  let suspended = false;
  unsubscribeFromStatus = onSnapshot(
    doc(db, 'users', account.uid),
    (snapshot) => {
      if (epoch !== statusSequence || auth.currentUser !== account || snapshot.metadata.fromCache || !snapshot.exists())
        return;
      if (snapshot.data().isSuspended === true) {
        suspended = true;
        serverSuspended = true;
        ++authLoadSequence;
        persistUser(null);
        notify({ user: null, loading: false, phase: 'ready', error: null });
        recordAuthDiagnostic('account_suspended', {
          account: authAccountAlias(account.uid),
        });
      } else if (suspended) {
        suspended = false;
        serverSuspended = false;
        void resolveAccount(account, 'status');
      }
    },
    () =>
      recordAuthDiagnostic('account_status_unavailable', {
        account: authAccountAlias(account.uid),
      }),
  );
}
function resolveAccount(
  account: FirebaseUser,
  reason: 'identity' | 'token' | 'lookup' | 'resume' | 'retry' | 'status',
  committedProfile?: User,
): Promise<User | null> {
  if (watchedAccount === account && serverSuspended) return Promise.resolve(null);
  if (!committedProfile && inFlight?.account === account && inFlight.sequence === authLoadSequence) {
    report('resolution_deduplicated', account, authLoadSequence, { reason });
    return inFlight.task;
  }
  const previous = state.user,
    sequence = ++authLoadSequence;
  const sameSession =
    state.phase === 'ready' &&
    settledAccount === account &&
    settledEmail === account.email &&
    previous?.id === account.uid;
  const background = reason === 'token' && sameSession;
  const mayKeep =
    (background || (reason === 'lookup' && sameSession)) &&
    (previous.requiresEmailVerification !== true ||
      (previous.emailVerified === true && account.emailVerified === true));
  // A lookup still reads the latest profile below. Keep an already resolved,
  // verified session visible while that read runs, just as during token renewal.
  // New identities, email changes and unverified accounts must clear it first.
  if (!mayKeep) notify({ user: null, loading: true, phase: 'resolving', error: null });
  report('resolution_started', account, sequence, { reason });
  const task = (async () => {
    try {
      const profile = committedProfile
        ? committedProfile.isSuspended ? null : await resolveVerification(committedProfile, account, sequence)
        : background ? await resolveVerification(previous!, account, sequence) : await loadProfile(account, sequence);
      if (!isCurrent(account, sequence)) {
        report('stale_resolution_ignored', account, sequence);
        return null;
      }
      persistUser(profile);
      notify({ user: profile, loading: false, phase: 'ready', error: null });
      report('session_resolved', account, sequence, {
        phase: 'ready',
        required: profile?.requiresEmailVerification === true,
        verified: profile?.emailVerified === true,
      });
      return profile;
    } catch {
      if (isCurrent(account, sequence)) {
        notify({
          user: null,
          loading: false,
          phase: 'unavailable',
          error: 'session-unavailable',
        });
        report('session_unavailable', account, sequence);
      }
      return null;
    } finally {
      if (inFlight?.sequence === sequence) inFlight = null;
    }
  })();
  inFlight = { account, sequence, task };
  return task;
}
function signedOut() {
  ++authLoadSequence;
  ++statusSequence;
  unsubscribeFromStatus?.();
  unsubscribeFromStatus = null;
  watchedAccount = null;
  serverSuspended = false;
  inFlight = null;
  persistUser(null);
  notify({ user: null, loading: false, phase: 'ready', error: null });
  recordAuthDiagnostic('session_signed_out');
}
function ensureAuthSubscription() {
  if (unsubscribeFromAuth) return;
  recordAuthDiagnostic('session_initializing');
  unsubscribeFromAuth = onIdTokenChanged(
    auth,
    async (account) => {
      if (!account) {
        signedOut();
        return;
      }
      const same = settledAccount === account && state.user?.id === account.uid;
      watchStatus(account);
      await resolveAccount(account, same ? 'token' : 'identity');
    },
    () => {
      ++authLoadSequence;
      notify({
        user: null,
        loading: false,
        phase: 'unavailable',
        error: 'session-unavailable',
      });
      recordAuthDiagnostic('auth_observer_unavailable');
    },
  );
  const resume = () => {
    if (document.visibilityState === 'hidden' || !navigator.onLine) return;
    const account = auth.currentUser;
    if (!account || Date.now() - lastResume < 3000) return;
    if (state.phase !== 'unavailable' && !(state.user?.requiresEmailVerification && state.user.emailVerified !== true))
      return;
    lastResume = Date.now();
    void resolveAccount(account, 'resume');
  };
  window.addEventListener('pageshow', resume);
  window.addEventListener('online', resume);
  document.addEventListener('visibilitychange', resume);
  stopResume = () => {
    window.removeEventListener('pageshow', resume);
    window.removeEventListener('online', resume);
    document.removeEventListener('visibilitychange', resume);
  };
}

export const authSessionService = {
  getCachedUser: readCachedUser,
  /** Use only a profile returned by an acknowledged server transaction. Supersede
   * pre-signup reads instead of waiting on an obsolete missing-profile lookup.
   * Verification and suspension checks still belong to this session resolver. */
  async resolveCommittedProfile(profile: User): Promise<User | null> {
    await auth.authStateReady();
    const account = auth.currentUser;
    if (!account || account.uid !== profile.id) throw Object.assign(new Error('Your sign-in session changed.'), { code: 'auth/session-changed' });
    const resolved = await resolveAccount(account, 'lookup', profile);
    if (auth.currentUser !== account) return null;
    if (state.phase === 'unavailable') throw unavailable();
    return resolved;
  },
  publishAuthenticatedProfile(user: User, options: { newAccount?: boolean } = {}): boolean {
    const account = auth.currentUser;
    if (!user.id || account?.uid !== user.id || (watchedAccount === account && serverSuspended)) return false;
    // Signup publishes its freshly created unverified profile synchronously.
    // Returning/login profiles use getCurrentUser's asynchronous resolution.
    user = withEmailVerification(user, account);
    const newPending = options.newAccount && user.requiresEmailVerification === true && account.emailVerified === false;
    if (
      user.requiresEmailVerification === true &&
      !newPending &&
      (state.phase !== 'ready' ||
        settledAccount !== account ||
        settledEmail !== account.email ||
        state.user?.emailVerified !== user.emailVerified)
    ) {
      recordAuthDiagnostic('profile_publication_deferred', {
        account: authAccountAlias(account.uid),
      });
      void resolveAccount(account, 'lookup');
      return false;
    }
    ++authLoadSequence;
    if (user.isSuspended) {
      persistUser(null);
      notify({ user: null, loading: false, phase: 'ready', error: null });
      return false;
    }
    persistUser(user);
    notify({ user, loading: false, phase: 'ready', error: null });
    recordAuthDiagnostic('profile_published', {
      account: authAccountAlias(user.id),
      required: user.requiresEmailVerification === true,
      verified: user.emailVerified === true,
    });
    return true;
  },
  async waitForAuthenticatedUser(expectedUserId: string): Promise<boolean> {
    await auth.authStateReady();
    return auth.currentUser?.uid === expectedUserId;
  },
  async getCurrentUser(options: { refresh?: boolean } = {}): Promise<User | null> {
    await auth.authStateReady();
    const account = auth.currentUser;
    if (!account) {
      signedOut();
      return null;
    }
    // A social signup may write its profile after the identity observer has
    // already started reading a missing document. Settle that read first.
    if (options.refresh && inFlight?.account === account) await inFlight.task;
    if (auth.currentUser !== account) return null;
    const profile = await resolveAccount(account, 'lookup');
    if (auth.currentUser !== account) return null;
    if (state.phase === 'unavailable') throw unavailable();
    return profile;
  },
  async retrySession() {
    await auth.authStateReady();
    const account = auth.currentUser;
    if (!account) {
      signedOut();
      return;
    }
    await resolveAccount(account, 'retry');
  },
  subscribe(callback: UserCallback) {
    listeners.add(callback);
    if (state.user && (auth.currentUser?.uid !== state.user.id || settledAccount !== auth.currentUser))
      state = { user: null, loading: true, phase: 'restoring', error: null };
    ensureAuthSubscription();
    callback(state.user, state);
    return () => {
      listeners.delete(callback);
      if (!listeners.size && unsubscribeFromAuth) {
        ++authLoadSequence;
        ++statusSequence;
        unsubscribeFromAuth();
        unsubscribeFromStatus?.();
        stopResume?.();
        unsubscribeFromAuth = null;
        unsubscribeFromStatus = null;
        stopResume = null;
        watchedAccount = null;
        inFlight = null;
        state = { user: null, loading: true, phase: 'restoring', error: null };
      }
    };
  },
};
