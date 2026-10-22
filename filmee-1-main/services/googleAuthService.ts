import { GoogleAuthProvider, signInWithCredential, signOut, type User as FirebaseUser } from 'firebase/auth';
import { collection, doc, getDocFromServer, getDocs, limit, query, runTransaction, where } from 'firebase/firestore';
import { auth, authPersistenceReady, db } from '../src/firebase';
import { authSessionService } from './authSessionService';
import type { User } from '../types';
import { requestGoogleAccessToken } from './googleIdentityService';
import { recordAuthDiagnostic } from '../utils/authDiagnostics';

const error = (code: string) => Object.assign(new Error('Google sign-in could not be completed.'), { code });
const assertAccount = (account: FirebaseUser) => {
  if (auth.currentUser !== account) throw error('auth/session-changed');
};

async function availableUsername(account: FirebaseUser): Promise<string> {
  const stem = (account.displayName || 'filmfan').toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 16) || 'filmfan';
  for (let attempt = 0; attempt < 5; attempt++) {
    const username = `${stem}_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
    const matches = await getDocs(query(collection(db, 'users'), where('username', '==', username), limit(1)));
    assertAccount(account);
    if (matches.empty) return username;
  }
  throw error('google/profile-incomplete');
}

async function ensureProfile(account: FirebaseUser): Promise<void> {
  const reference = doc(db, 'users', account.uid);
  const existing = await getDocFromServer(reference);
  assertAccount(account);
  if (existing.exists()) {
    if (existing.data().signupProvider !== 'google') throw error('google/password-account');
    return;
  }
  if (!account.email) {
    recordAuthDiagnostic('google_email_check', { source: 'authenticated-account', reason: 'missing' });
    throw error('google/account-email-missing');
  }

  const profile: User = {
    id: account.uid,
    username: await availableUsername(account),
    displayName: account.displayName || 'Film fan',
    email: account.email,
    bio: '',
    profileImageUrl: account.photoURL || 'https://upload.wikimedia.org/wikipedia/commons/7/7c/Profile_avatar_placeholder_large.png',
    isProfileSetup: false,
    googleProfileSetupCompleted: false,
    requiresEmailVerification: true,
    signupProvider: 'google',
    isAdmin: false,
    badgeEligibleReviewCount: 0,
  };

  // Another tab may have completed signup. Never overwrite its profile, or
  // recreate an account that is being deleted. A failed write is safe to retry.
  await runTransaction(db, async transaction => {
    const current = await transaction.get(reference);
    assertAccount(account);
    if (current.exists()) {
      if (current.data().signupProvider !== 'google') throw error('google/password-account');
      return;
    }
    const deletion = await transaction.get(doc(db, 'account_deletions', account.uid));
    assertAccount(account);
    if (deletion.exists()) throw error('google/deletion-pending');
    transaction.set(reference, profile);
  });
  assertAccount(account);
}

let pending: Promise<User> | null = null;
let needsEmailConsent = false;

export function signInWithGoogle(): Promise<User> {
  if (pending) return pending;
  const previousAccount = auth.currentUser;
  // Obtain Google consent before touching Firebase. Firebase's own provider
  // popup can automatically upgrade an older password-based account.
  const tokenRequest = requestGoogleAccessToken({ requestEmailConsent: needsEmailConsent });
  pending = (async () => {
    let accessToken: string;
    try {
      accessToken = await tokenRequest;
    } catch (failure) {
      if ((failure as { code?: string })?.code === 'google/email-permission-required') needsEmailConsent = true;
      throw failure;
    }
    let response: Response;
    try {
      response = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
        headers: { Authorization: `Bearer ${accessToken}` }, cache: 'no-store',
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      throw error('auth/network-request-failed');
    }
    if (!response.ok) throw error('google/authorization-failed');
    const identity = await response.json() as { email?: unknown; email_verified?: unknown; sub?: unknown } | null;
    const email = typeof identity?.email === 'string' ? identity.email.trim() : '';
    recordAuthDiagnostic('google_email_check', { source: 'userinfo', reason: email ? 'present' : 'missing' });
    if (!email) {
      needsEmailConsent = true;
      throw error('google/email-missing');
    }
    if (typeof identity?.sub !== 'string' || !identity.sub.trim()) throw error('google/identity-incomplete');
    // Google's documented verification examples also use the string "true".
    // Accept only the two explicit verified values, never general truthiness.
    if (identity.email_verified !== true && identity.email_verified !== 'true') throw error('google/email-unverified');
    needsEmailConsent = false;
    // Check every matching profile before Firebase sees this credential. Old
    // profiles have no signupProvider marker and must keep password sign-in.
    const matches = await getDocs(query(collection(db, 'users'), where('email', '==', email)));
    if (matches.docs.some(profile => profile.data().signupProvider !== 'google')) throw error('google/password-account');
    if (auth.currentUser !== previousAccount) throw error('auth/session-changed');
    await authPersistenceReady;
    if (auth.currentUser !== previousAccount) throw error('auth/session-changed');
    const { user: account } = await signInWithCredential(auth, GoogleAuthProvider.credential(null, accessToken));
    assertAccount(account);
    // Google can automatically link a trusted email to a password account.
    // Filmee keeps those members on their existing username/password flow.
    if (account.providerData.some(provider => provider.providerId === 'password')) {
      await signOut(auth);
      throw error('google/password-account');
    }
    try {
      await ensureProfile(account);
    } catch (failure) {
      if ((failure as { code?: string })?.code === 'google/password-account' && auth.currentUser === account) await signOut(auth);
      if ((failure as { code?: string })?.code?.startsWith('google/')) throw failure;
      if (auth.currentUser !== account) throw error('auth/session-changed');
      throw error('google/profile-incomplete');
    }
    const profile = await authSessionService.getCurrentUser({ refresh: true });
    assertAccount(account);
    // getCurrentUser resolves verification and publishes the completed session.
    // Publishing again can race a second observer lookup and report a successful
    // signup as unavailable, or invalidate that observer's fresh profile read.
    if (!profile) throw error('google/account-unavailable');
    return profile;
  })().finally(() => { pending = null; });
  return pending;
}
