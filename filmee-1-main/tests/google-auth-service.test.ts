import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from '../types';

const mocks = vi.hoisted(() => ({
  auth: { currentUser: null as any },
  token: vi.fn(), credential: vi.fn(), signOut: vi.fn(),
  getProfile: vi.fn(), getUsernames: vi.fn(), transaction: vi.fn(),
  getCurrentUser: vi.fn(), publish: vi.fn(),
}));
vi.mock('../src/firebase', () => ({ auth: mocks.auth, db: {}, authPersistenceReady: Promise.resolve() }));
vi.mock('firebase/auth', () => ({
  GoogleAuthProvider: { credential: (_id: null, accessToken: string) => ({ accessToken }) },
  signInWithCredential: mocks.credential, signOut: mocks.signOut,
}));
vi.mock('../services/googleIdentityService', () => ({ requestGoogleAccessToken: mocks.token }));
vi.mock('firebase/firestore', () => ({
  doc: (_db: unknown, collection: string, id: string) => `${collection}/${id}`,
  collection: (_db: unknown, name: string) => name,
  where: (...args: unknown[]) => args, query: (...args: unknown[]) => args, limit: (value: number) => value,
  getDocFromServer: mocks.getProfile, getDocs: mocks.getUsernames, runTransaction: mocks.transaction,
}));
vi.mock('../services/authSessionService', () => ({
  authSessionService: { resolveCommittedProfile: mocks.getCurrentUser, publishAuthenticatedProfile: mocks.publish },
}));

let signInWithGoogle: typeof import('../services/googleAuthService').signInWithGoogle;

const account = () => ({
  uid: 'google-member', email: 'filmfan@example.com', emailVerified: true,
  displayName: 'Film Fan', photoURL: 'https://example.com/avatar.jpg', providerData: [{ providerId: 'google.com' }],
});
const snapshot = (data?: unknown) => ({ exists: () => data !== undefined, data: () => data });
let stored: User | undefined;
let write: ReturnType<typeof vi.fn>;
afterEach(() => vi.unstubAllGlobals());

beforeEach(async () => {
  vi.resetModules();
  ({ signInWithGoogle } = await import('../services/googleAuthService'));
  vi.clearAllMocks();
  stored = undefined;
  mocks.auth.currentUser = null;
  write = vi.fn((_reference: string, profile: User) => { stored = profile; });
  mocks.token.mockResolvedValue('google-access-token');
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ email: 'filmfan@example.com', email_verified: true, sub: 'google-id' }) }));
  mocks.credential.mockImplementation(async () => {
    const user = account();
    mocks.auth.currentUser = user;
    return { user };
  });
  mocks.signOut.mockImplementation(async () => { mocks.auth.currentUser = null; });
  mocks.getProfile.mockImplementation(async () => snapshot(stored));
  mocks.getUsernames.mockResolvedValue({ empty: true, docs: [] });
  mocks.transaction.mockImplementation(async (_db, callback) => callback({
    get: async (reference: string) => snapshot(reference.startsWith('users/') ? stored : undefined),
    set: write,
  }));
  mocks.getCurrentUser.mockImplementation(async () => stored ? { ...stored, emailVerified: true } : null);
  mocks.publish.mockReturnValue(true);
});

describe('Google authentication', () => {
  it('opens Google immediately, preflights the email, and creates a profile without a password or a client verification assertion', async () => {
    const task = signInWithGoogle();
    expect(mocks.token).toHaveBeenCalledTimes(1);
    expect(mocks.credential).not.toHaveBeenCalled();
    const profile = await task;
    expect(stored).toMatchObject({
      id: 'google-member', displayName: 'Film Fan', email: 'filmfan@example.com',
      profileImageUrl: 'https://example.com/avatar.jpg', requiresEmailVerification: true,
      isProfileSetup: false, googleProfileSetupCompleted: false, isAdmin: false, badgeEligibleReviewCount: 0,
      signupProvider: 'google',
    });
    expect(stored?.username).toMatch(/^filmfan_[a-f0-9]{12}$/);
    expect(stored).not.toHaveProperty('password');
    expect(stored).not.toHaveProperty('emailVerified');
    expect(mocks.credential).toHaveBeenCalledWith(mocks.auth, { accessToken: 'google-access-token' });
    expect(mocks.getCurrentUser).toHaveBeenCalledWith(stored);
    expect(mocks.getProfile).not.toHaveBeenCalled();
    expect(profile.emailVerified).toBe(true);
    expect(mocks.publish).not.toHaveBeenCalled(); // Session resolution already publishes it.
  });

  it('preserves an existing Google member’s username, profile, and settings without writing', async () => {
    stored = { id: 'google-member', username: 'original', displayName: 'Chosen name', isProfileSetup: true, theme: 'light', signupProvider: 'google' };
    await expect(signInWithGoogle()).resolves.toMatchObject({ username: 'original', displayName: 'Chosen name', theme: 'light' });
    expect(mocks.transaction).toHaveBeenCalledOnce();
    expect(write).not.toHaveBeenCalled();
    expect(mocks.getUsernames).toHaveBeenCalledTimes(1); // Email preflight only.
  });

  it('deduplicates simultaneous attempts', async () => {
    const first = signInWithGoogle();
    const second = signInWithGoogle();
    expect(first).toBe(second);
    await Promise.all([first, second]);
    expect(mocks.token).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledTimes(1);
  });

  it('requests email consent on retry after a partial Google grant, and returns to normal account selection after success', async () => {
    mocks.token.mockRejectedValueOnce({ code: 'google/email-permission-required' });
    await expect(signInWithGoogle()).rejects.toMatchObject({ code: 'google/email-permission-required' });
    expect(fetch).not.toHaveBeenCalled();
    expect(mocks.credential).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();

    await expect(signInWithGoogle()).resolves.toMatchObject({ id: 'google-member' });
    await signInWithGoogle();
    expect(mocks.token.mock.calls).toEqual([
      [{ requestEmailConsent: false }], [{ requestEmailConsent: true }], [{ requestEmailConsent: false }],
    ]);
  });

  it('reopens consent when userinfo has no email, including after cancelling that retry', async () => {
    vi.mocked(fetch).mockResolvedValueOnce({ ok: true, json: async () => ({ sub: 'google-id' }) } as Response);
    await expect(signInWithGoogle()).rejects.toMatchObject({ code: 'google/email-missing' });
    expect(mocks.credential).not.toHaveBeenCalled();
    mocks.token.mockRejectedValueOnce({ code: 'auth/popup-closed-by-user' });
    await expect(signInWithGoogle()).rejects.toMatchObject({ code: 'auth/popup-closed-by-user' });
    await expect(signInWithGoogle()).resolves.toMatchObject({ id: 'google-member' });
    expect(mocks.token.mock.calls).toEqual([
      [{ requestEmailConsent: false }], [{ requestEmailConsent: true }], [{ requestEmailConsent: true }],
    ]);
  });

  it('still blocks a legacy password profile after email permission recovery', async () => {
    mocks.token.mockRejectedValueOnce({ code: 'google/email-permission-required' });
    await expect(signInWithGoogle()).rejects.toMatchObject({ code: 'google/email-permission-required' });
    mocks.getUsernames.mockResolvedValueOnce({ empty: false, docs: [snapshot({ username: 'existing_member' })] });
    await expect(signInWithGoogle()).rejects.toMatchObject({ code: 'google/password-account' });
    expect(mocks.credential).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
  });

  it('distinguishes an incomplete authenticated account from missing Google consent', async () => {
    mocks.credential.mockImplementationOnce(async () => {
      const user = { ...account(), email: null };
      mocks.auth.currentUser = user;
      return { user };
    });
    await expect(signInWithGoogle()).rejects.toMatchObject({ code: 'google/account-email-missing' });
    expect(write).not.toHaveBeenCalled();
    await expect(signInWithGoogle()).resolves.toMatchObject({ id: 'google-member' });
    expect(mocks.token).toHaveBeenLastCalledWith({ requestEmailConsent: false });
  });

  it('retries a failed profile write without creating another identity or overwriting a completed profile', async () => {
    mocks.transaction.mockRejectedValueOnce(new Error('Connection lost'));
    await expect(signInWithGoogle()).rejects.toMatchObject({ code: 'google/profile-incomplete' });
    expect(mocks.publish).not.toHaveBeenCalled();
    await expect(signInWithGoogle()).resolves.toMatchObject({ id: 'google-member' });
    expect(write).toHaveBeenCalledTimes(1);
  });

  it('checks another generated username if the first is already used', async () => {
    mocks.getUsernames.mockResolvedValueOnce({ empty: true, docs: [] }).mockResolvedValueOnce({ empty: false, docs: [] });
    await signInWithGoogle();
    expect(mocks.getUsernames).toHaveBeenCalledTimes(3);
  });

  it('does not overwrite a profile created by another tab', async () => {
    const otherProfile: User = { id: 'google-member', username: 'other_tab', displayName: 'Other tab', isProfileSetup: true, signupProvider: 'google' };
    mocks.transaction.mockImplementationOnce(async (_db, callback) => {
      stored = otherProfile;
      return callback({ get: async () => snapshot(otherProfile), set: write });
    });
    await expect(signInWithGoogle()).resolves.toMatchObject({ username: 'other_tab' });
    expect(write).not.toHaveBeenCalled();
  });

  it('does not recreate an account being deleted', async () => {
    mocks.transaction.mockImplementationOnce(async (_db, callback) => callback({
      get: async (reference: string) => snapshot(reference.startsWith('account_deletions/') ? {} : undefined), set: write,
    }));
    await expect(signInWithGoogle()).rejects.toMatchObject({ code: 'google/deletion-pending' });
    expect(write).not.toHaveBeenCalled();
  });

  it('rejects password-based accounts and signs out without touching their profiles', async () => {
    mocks.credential.mockImplementationOnce(async () => {
      const user = { ...account(), providerData: [{ providerId: 'password' }, { providerId: 'google.com' }] };
      mocks.auth.currentUser = user;
      return { user };
    });
    await expect(signInWithGoogle()).rejects.toMatchObject({ code: 'google/password-account' });
    expect(mocks.signOut).toHaveBeenCalledWith(mocks.auth);
    expect(mocks.getProfile).not.toHaveBeenCalled();
    expect(mocks.publish).not.toHaveBeenCalled();
  });

  it.each(['auth/popup-closed-by-user', 'auth/popup-blocked', 'auth/network-request-failed', 'auth/account-exists-with-different-credential'])(
    'permits retry after %s', async code => {
      mocks.token.mockRejectedValueOnce({ code });
      await expect(signInWithGoogle()).rejects.toMatchObject({ code });
      expect(write).not.toHaveBeenCalled();
      await expect(signInWithGoogle()).resolves.toMatchObject({ id: 'google-member' });
    },
  );

  it('does not publish a suspended or unavailable account', async () => {
    stored = { id: 'google-member', username: 'suspended', displayName: 'Suspended', isProfileSetup: true, isSuspended: true, signupProvider: 'google' };
    mocks.getCurrentUser.mockResolvedValueOnce(null);
    await expect(signInWithGoogle()).rejects.toMatchObject({ code: 'google/account-unavailable' });
    expect(write).not.toHaveBeenCalled();
    expect(mocks.publish).not.toHaveBeenCalled();
  });

  it('rejects a changed identity before writing a profile', async () => {
    mocks.getUsernames.mockResolvedValueOnce({ empty: true, docs: [] }).mockImplementationOnce(async () => {
      mocks.auth.currentUser = { uid: 'another-member' };
      return { empty: true, docs: [] };
    });
    await expect(signInWithGoogle()).rejects.toMatchObject({ code: 'auth/session-changed' });
    expect(write).not.toHaveBeenCalled();
    expect(mocks.publish).not.toHaveBeenCalled();
  });

  it('blocks legacy accounts before giving their Google credential to Firebase', async () => {
    mocks.getUsernames.mockResolvedValueOnce({ empty: false, docs: [snapshot({ username: 'old_member' })] });
    await expect(signInWithGoogle()).rejects.toMatchObject({ code: 'google/password-account' });
    expect(mocks.credential).not.toHaveBeenCalled();
    expect(mocks.getProfile).not.toHaveBeenCalled();
    expect(mocks.signOut).not.toHaveBeenCalled();
  });

  it('allows a returning Google account through the email preflight', async () => {
    stored = { id: 'google-member', username: 'googlefan', displayName: 'Google Fan', isProfileSetup: true, signupProvider: 'google' };
    mocks.getUsernames.mockResolvedValueOnce({ empty: false, docs: [snapshot(stored)] });
    await expect(signInWithGoogle()).resolves.toMatchObject({ username: 'googlefan' });
    expect(mocks.credential).toHaveBeenCalledTimes(1);
  });

  it('fails closed if the email preflight cannot be completed', async () => {
    mocks.getUsernames.mockRejectedValueOnce({ code: 'unavailable' });
    await expect(signInWithGoogle()).rejects.toMatchObject({ code: 'unavailable' });
    expect(mocks.credential).not.toHaveBeenCalled();
  });

  it.each([true, 'true'])('accepts Google’s explicit verified-email value %j', async verified => {
    vi.mocked(fetch).mockResolvedValueOnce({ ok: true, json: async () => ({ email: 'filmfan@example.com', email_verified: verified, sub: 'google-id' }) } as Response);
    await expect(signInWithGoogle()).resolves.toMatchObject({ id: 'google-member' });
  });

  it.each([false, 'false', undefined, null, 1, 'yes'])('does not send an unverified Google email to Firebase (%j)', async verified => {
    vi.mocked(fetch).mockResolvedValueOnce({ ok: true, json: async () => ({ email: 'filmfan@example.com', email_verified: verified, sub: 'google-id' }) } as Response);
    await expect(signInWithGoogle()).rejects.toMatchObject({ code: 'google/email-unverified' });
    expect(mocks.credential).not.toHaveBeenCalled();
  });

  it.each([undefined, null, '', '   '])('reports missing email accurately (%j)', async email => {
    vi.mocked(fetch).mockResolvedValueOnce({ ok: true, json: async () => ({ email, email_verified: true, sub: 'google-id' }) } as Response);
    await expect(signInWithGoogle()).rejects.toMatchObject({ code: 'google/email-missing' });
    expect(mocks.credential).not.toHaveBeenCalled();
  });

  it.each([undefined, null, '', '   '])('does not describe a missing Google account ID as a missing email (%j)', async sub => {
    vi.mocked(fetch).mockResolvedValueOnce({ ok: true, json: async () => ({ email: 'filmfan@example.com', email_verified: true, sub }) } as Response);
    await expect(signInWithGoogle()).rejects.toMatchObject({ code: 'google/identity-incomplete' });
    expect(mocks.credential).not.toHaveBeenCalled();
  });
  it('returns the committed profile without a separate profile read or second session lookup', async () => {
    mocks.getProfile.mockImplementation(() => new Promise(() => {}));
    const progress = vi.fn();
    const user = await signInWithGoogle(progress);
    expect(user.id).toBe('google-member');
    expect(mocks.getProfile).not.toHaveBeenCalled();
    expect(mocks.transaction).toHaveBeenCalledOnce();
    expect(mocks.getCurrentUser).toHaveBeenCalledExactlyOnceWith(stored);
    expect(progress.mock.calls.flat()).toEqual(['checking-account', 'signing-in', 'preparing-profile', 'checking-session']);
  });

});
