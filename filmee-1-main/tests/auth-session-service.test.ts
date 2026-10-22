import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from '../types';

const firebaseMocks = vi.hoisted(() => ({
  auth: {
    authStateReady: vi.fn<() => Promise<void>>(),
    currentUser: null as { uid: string } | null,
  },
  getDoc: vi.fn(),
  doc: vi.fn(),
  onAuthStateChanged: vi.fn(),
  onSnapshot: vi.fn(() => vi.fn()),
}));

vi.mock('../src/firebase', () => ({
  auth: firebaseMocks.auth,
  db: {},
}));

vi.mock('firebase/auth', () => ({
  onAuthStateChanged: firebaseMocks.onAuthStateChanged,
  onIdTokenChanged: firebaseMocks.onAuthStateChanged,
}));

vi.mock('firebase/firestore', () => ({
  doc: firebaseMocks.doc,
  getDoc: firebaseMocks.getDoc,
  onSnapshot: firebaseMocks.onSnapshot,
}));

import { authSessionService } from '../services/authSessionService';

describe('auth session readiness', () => {
  const subscriptions: Array<() => void> = [];
  afterEach(() => subscriptions.splice(0).forEach((stop) => stop()));
  beforeEach(() => {
    firebaseMocks.auth.currentUser = null;
    firebaseMocks.getDoc.mockReset();
    firebaseMocks.auth.authStateReady.mockReset();
    firebaseMocks.auth.authStateReady.mockResolvedValue();
  });

  it('does not trust a cached profile until Firebase restores the matching user', async () => {
    let finishRestoringAuth!: () => void;
    firebaseMocks.auth.authStateReady.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finishRestoringAuth = resolve;
        }),
    );

    const readiness = authSessionService.waitForAuthenticatedUser('user-123');
    let settled = false;
    void readiness.then(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(settled).toBe(false);

    firebaseMocks.auth.currentUser = { uid: 'user-123' };
    finishRestoringAuth();

    await expect(readiness).resolves.toBe(true);
  });

  it('rejects a cached profile when the restored Firebase account differs', async () => {
    firebaseMocks.auth.currentUser = { uid: 'different-user' };

    await expect(authSessionService.waitForAuthenticatedUser('user-123')).resolves.toBe(false);
  });

  it('returns no optional cached profile when browser storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Blocked storage', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new DOMException('Blocked storage', 'SecurityError');
    });

    expect(authSessionService.getCachedUser()).toBeNull();
  });

  it('discards a malformed optional cache even if removal is blocked', () => {
    localStorage.setItem('cachedUser', '{invalid');
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new DOMException('Blocked storage', 'SecurityError');
    });

    expect(authSessionService.getCachedUser()).toBeNull();
  });

  it('returns the authenticated profile when the browser cache is full', async () => {
    firebaseMocks.auth.currentUser = { uid: 'user-123' };
    const profile = { username: 'member', displayName: 'Member' };
    firebaseMocks.getDoc.mockResolvedValue({
      exists: () => true,
      data: () => profile,
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Full cache', 'QuotaExceededError');
    });

    await expect(authSessionService.getCurrentUser()).resolves.toEqual({
      ...profile,
      id: 'user-123',
    });
  });

  it('publishes the active authenticated profile even when optional caching fails', () => {
    firebaseMocks.auth.currentUser = { uid: 'user-123' };
    firebaseMocks.onAuthStateChanged.mockReturnValue(vi.fn());
    const listener = vi.fn();
    const stop = authSessionService.subscribe(listener);
    subscriptions.push(stop);
    const profile = {
      id: 'user-123',
      username: 'member',
      displayName: 'Member',
    } as User;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Full cache', 'QuotaExceededError');
    });
    try {
      expect(authSessionService.publishAuthenticatedProfile(profile)).toBe(true);
      expect(listener).toHaveBeenLastCalledWith(profile, expect.objectContaining({ phase: 'ready', loading: false }));
      expect(
        authSessionService.publishAuthenticatedProfile({
          ...profile,
          id: 'other-user',
        }),
      ).toBe(false);
    } finally {
      stop();
    }
  });

  it('reports a signed-out session even when cache removal is blocked', async () => {
    let reportAuth!: (user: null) => Promise<void>;
    firebaseMocks.onAuthStateChanged.mockImplementation((_auth, callback) => {
      reportAuth = callback;
      return vi.fn();
    });
    const listener = vi.fn();
    const stop = authSessionService.subscribe(listener);
    subscriptions.push(stop);
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new DOMException('Blocked storage', 'SecurityError');
    });
    try {
      await reportAuth(null);
      expect(listener).toHaveBeenLastCalledWith(null, expect.objectContaining({ phase: 'ready', loading: false }));
    } finally {
      stop();
    }
  });

  it('revokes an open session after a server-confirmed suspension and restores it after unsuspension', async () => {
    let reportAuth!: (user: unknown) => Promise<void>;
    let reportStatus!: (snapshot: unknown) => void;
    const stopStatus = vi.fn();
    firebaseMocks.onAuthStateChanged.mockImplementation((_auth, callback) => {
      reportAuth = callback;
      return vi.fn();
    });
    firebaseMocks.onSnapshot.mockImplementation((_ref, callback) => {
      reportStatus = callback;
      return stopStatus;
    });
    firebaseMocks.auth.currentUser = { uid: 'member' };
    const profile = { username: 'member', displayName: 'Member' };
    firebaseMocks.getDoc.mockResolvedValue({
      exists: () => true,
      data: () => profile,
    });
    const listener = vi.fn();
    const stop = authSessionService.subscribe(listener);
    subscriptions.push(stop);
    await reportAuth(firebaseMocks.auth.currentUser);
    const status = (suspended: boolean, fromCache = false) => ({
      exists: () => true,
      metadata: { fromCache },
      data: () => ({ isSuspended: suspended }),
    });
    reportStatus(status(true, true));
    expect(listener).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 'member' }),
      expect.objectContaining({ phase: 'ready' }),
    );
    reportStatus(status(true));
    expect(listener).toHaveBeenLastCalledWith(null, expect.objectContaining({ phase: 'ready', loading: false }));
    reportStatus(status(false));
    await vi.waitFor(() =>
      expect(listener).toHaveBeenLastCalledWith(
        expect.objectContaining({ id: 'member' }),
        expect.objectContaining({ phase: 'ready' }),
      ),
    );
    stop();
    expect(stopStatus).toHaveBeenCalledOnce();
  });

  it('ignores late status callbacks from a previous account session', async () => {
    let reportAuth!: (user: unknown) => Promise<void>;
    const statuses: Array<(snapshot: unknown) => void> = [];
    firebaseMocks.onAuthStateChanged.mockImplementation((_auth, callback) => {
      reportAuth = callback;
      return vi.fn();
    });
    firebaseMocks.onSnapshot.mockImplementation((_ref, callback) => {
      statuses.push(callback);
      return vi.fn();
    });
    firebaseMocks.getDoc.mockResolvedValue({
      exists: () => true,
      data: () => ({ username: 'member' }),
    });
    firebaseMocks.auth.currentUser = { uid: 'member' };
    const listener = vi.fn();
    const stop = authSessionService.subscribe(listener);
    subscriptions.push(stop);
    await reportAuth(firebaseMocks.auth.currentUser);
    await reportAuth(null);
    await reportAuth(firebaseMocks.auth.currentUser);
    statuses[0]({
      exists: () => true,
      metadata: { fromCache: false },
      data: () => ({ isSuspended: true }),
    });
    expect(listener).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 'member' }),
      expect.objectContaining({ phase: 'ready' }),
    );
    stop();
  });
  it('refreshes a returning account’s stale Firebase verification before publishing its profile', async () => {
    const account = {
      uid: 'verified-member',
      emailVerified: false,
      reload: vi.fn(async () => {
        account.emailVerified = true;
      }),
      getIdToken: vi.fn(async () => 'fresh'),
      getIdTokenResult: vi.fn(async () => ({
        claims: { email_verified: true },
      })),
    };
    firebaseMocks.auth.currentUser = account;
    firebaseMocks.getDoc.mockResolvedValue({
      exists: () => true,
      data: () => ({ username: 'member', requiresEmailVerification: true }),
    });
    const profile = await authSessionService.getCurrentUser();
    expect(account.reload).toHaveBeenCalled();
    expect(account.getIdToken).toHaveBeenCalledWith(true);
    expect(profile?.emailVerified).toBe(true);
  });
  it('cannot publish or cache an old profile if the Firebase account changes during its read', async () => {
    const account = { uid: 'old-account' };
    firebaseMocks.auth.currentUser = account;
    let finish!: (snapshot: unknown) => void;
    firebaseMocks.getDoc.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const request = authSessionService.getCurrentUser();
    await Promise.resolve();
    await Promise.resolve();
    firebaseMocks.auth.currentUser = { uid: 'new-account' };
    finish({ exists: () => true, data: () => ({ username: 'old' }) });
    expect(await request).toBeNull();
    expect(JSON.parse(localStorage.getItem('cachedUser') || 'null')?.id).not.toBe('old-account');
  });
  it('refreshes after an earlier observer read missed a newly created Google profile', async () => {
    firebaseMocks.auth.currentUser = { uid: 'google-member' };
    let finish!: (snapshot: unknown) => void;
    firebaseMocks.getDoc.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const earlier = authSessionService.getCurrentUser();
    await Promise.resolve();
    await Promise.resolve();
    const fresh = authSessionService.getCurrentUser({ refresh: true });
    const profile = { username: 'googlefan', displayName: 'Google Fan', signupProvider: 'google' };
    firebaseMocks.getDoc.mockResolvedValue({ exists: () => true, data: () => profile });
    finish({ exists: () => false });
    await earlier;
    await expect(fresh).resolves.toMatchObject({ id: 'google-member', ...profile });
    expect(authSessionService.publishAuthenticatedProfile({ id: 'google-member', isProfileSetup: true, ...profile } as User)).toBe(true);
  });
  function account(uid = 'member', verified = false) {
    return {
      uid,
      email: 'member@example.test',
      emailVerified: verified,
      reload: vi.fn(async () => {}),
      getIdToken: vi.fn(async () => 'test-token'),
      getIdTokenResult: vi.fn(async () => ({
        claims: { email_verified: verified },
      })),
    };
  }
  function observe() {
    let emit!: (user: unknown) => Promise<void>;
    firebaseMocks.onAuthStateChanged.mockImplementation((_auth, callback) => {
      emit = callback;
      return vi.fn();
    });
    const listener = vi.fn();
    subscriptions.push(authSessionService.subscribe(listener));
    return { listener, emit };
  }
  const readyProfile = () => ({
    exists: () => true,
    data: () => ({ username: 'member', requiresEmailVerification: true }),
  });

  it('routes a server-confirmed unverified account to verification without trusting cached profile flags', async () => {
    const member = account();
    firebaseMocks.auth.currentUser = member;
    localStorage.setItem(
      'cachedUser',
      JSON.stringify({
        id: member.uid,
        emailVerified: true,
        requiresEmailVerification: true,
      }),
    );
    firebaseMocks.getDoc.mockResolvedValue(readyProfile());
    const result = await authSessionService.getCurrentUser();
    expect(member.reload).toHaveBeenCalledOnce();
    expect(result?.emailVerified).toBe(false);
  });
  it('uses retryable unknown state when verification reload fails and recovers on retry', async () => {
    const member = account();
    firebaseMocks.auth.currentUser = member;
    firebaseMocks.getDoc.mockResolvedValue(readyProfile());
    member.reload.mockRejectedValueOnce(new Error('Network unavailable'));
    const { listener, emit } = observe();
    await emit(member);
    expect(listener).toHaveBeenLastCalledWith(null, expect.objectContaining({ phase: 'unavailable', loading: false }));
    expect(listener.mock.calls.some(([user]) => user?.requiresEmailVerification)).toBe(false);
    await authSessionService.retrySession();
    expect(listener).toHaveBeenLastCalledWith(
      expect.objectContaining({ emailVerified: false }),
      expect.objectContaining({ phase: 'ready' }),
    );
  });
  it('synchronizes mismatched verification token claims before granting access', async () => {
    const member = account('member', true);
    firebaseMocks.auth.currentUser = member;
    member.getIdTokenResult.mockResolvedValueOnce({
      claims: { email_verified: false },
    });
    firebaseMocks.getDoc.mockResolvedValue(readyProfile());
    expect((await authSessionService.getCurrentUser())?.emailVerified).toBe(true);
    expect(member.reload).toHaveBeenCalledOnce();
    expect(member.getIdToken).toHaveBeenCalledWith(true);
  });
  it('cannot grant access when refreshed verification claims remain inconsistent', async () => {
    const member = account('member', true);
    firebaseMocks.auth.currentUser = member;
    member.getIdTokenResult.mockResolvedValue({
      claims: { email_verified: false },
    });
    firebaseMocks.getDoc.mockResolvedValue(readyProfile());
    await expect(authSessionService.getCurrentUser()).rejects.toMatchObject({
      code: 'auth/session-unavailable',
    });
  });
  it('deduplicates reentrant token events during verification refresh', async () => {
    const member = account();
    firebaseMocks.auth.currentUser = member;
    firebaseMocks.getDoc.mockResolvedValue(readyProfile());
    const { emit, listener } = observe();
    member.reload.mockImplementation(async () => {
      member.emailVerified = true;
    });
    member.getIdTokenResult.mockResolvedValue({
      claims: { email_verified: true },
    });
    // Firebase emits onIdTokenChanged as a forced refresh completes. It does
    // not await observers, so the mock must not await that nested callback.
    member.getIdToken.mockImplementation(async () => {
      void emit(member);
      return 'test-token';
    });
    await emit(member);
    expect(member.reload).toHaveBeenCalledOnce();
    expect(firebaseMocks.getDoc).toHaveBeenCalledOnce();
    expect(listener).toHaveBeenLastCalledWith(
      expect.objectContaining({ emailVerified: true }),
      expect.objectContaining({ phase: 'ready' }),
    );
  });
  it('keeps a settled verified session visible during ordinary token renewal', async () => {
    const member = account('member', true);
    firebaseMocks.auth.currentUser = member;
    firebaseMocks.getDoc.mockResolvedValue(readyProfile());
    const { listener, emit } = observe();
    await emit(member);
    listener.mockClear();
    await emit(member);
    expect(listener.mock.calls.every(([, state]) => state?.loading === false)).toBe(true);
    expect(firebaseMocks.getDoc).toHaveBeenCalledOnce();
  });

  it('keeps a verified session visible during a fresh lookup and applies a newly suspended profile', async () => {
    const member = account('member', true);
    firebaseMocks.auth.currentUser = member;
    firebaseMocks.getDoc.mockResolvedValue(readyProfile());
    const { listener, emit } = observe();
    await emit(member);
    listener.mockClear();
    let finish!: (snapshot: unknown) => void;
    firebaseMocks.getDoc.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const lookup = authSessionService.getCurrentUser();
    await vi.waitFor(() => expect(firebaseMocks.getDoc).toHaveBeenCalledTimes(2));
    expect(listener).not.toHaveBeenCalled();
    finish({ exists: () => true, data: () => ({ username: 'member', requiresEmailVerification: true, isSuspended: true }) });
    await expect(lookup).resolves.toBeNull();
    expect(listener).toHaveBeenLastCalledWith(null, expect.objectContaining({ loading: false, phase: 'ready' }));
  });

  it('clears a previously verified session if Firebase verification becomes pending during a lookup', async () => {
    const member = account('member', true);
    firebaseMocks.auth.currentUser = member;
    firebaseMocks.getDoc.mockResolvedValue(readyProfile());
    const { listener, emit } = observe();
    await emit(member);
    listener.mockClear();
    member.emailVerified = false;
    member.getIdTokenResult.mockResolvedValue({ claims: { email_verified: false } });
    const profile = await authSessionService.getCurrentUser();
    expect(listener).toHaveBeenCalledWith(null, expect.objectContaining({ loading: true, phase: 'resolving' }));
    expect(profile?.emailVerified).toBe(false);
  });
  it('clears the previous account immediately and never replays it to a new subscriber', async () => {
    const old = account('old', true);
    firebaseMocks.auth.currentUser = old;
    firebaseMocks.getDoc.mockResolvedValue(readyProfile());
    const { listener, emit } = observe();
    await emit(old);
    let finish!: (value: unknown) => void;
    firebaseMocks.getDoc.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const next = account('new');
    firebaseMocks.auth.currentUser = next;
    const switching = emit(next);
    expect(listener).toHaveBeenLastCalledWith(null, expect.objectContaining({ loading: true }));
    const second = vi.fn();
    subscriptions.push(authSessionService.subscribe(second));
    expect(second).toHaveBeenLastCalledWith(null, expect.objectContaining({ loading: true }));
    finish(readyProfile());
    await switching;
    expect(listener).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 'new', emailVerified: false }),
      expect.objectContaining({ phase: 'ready' }),
    );
    expect(second.mock.calls.some(([user]) => user?.id === 'old')).toBe(false);
  });
  it('rejects a previous account cache during a failed new-account profile read', async () => {
    firebaseMocks.auth.currentUser = account('new');
    localStorage.setItem('cachedUser', JSON.stringify({ id: 'old', username: 'old' }));
    firebaseMocks.getDoc.mockRejectedValueOnce(new Error('offline'));
    await expect(authSessionService.getCurrentUser()).rejects.toMatchObject({
      code: 'auth/session-unavailable',
    });
  });
  it('allows a matching offline profile only after required verification is confirmed', async () => {
    const member = account('member', true);
    firebaseMocks.auth.currentUser = member;
    localStorage.setItem(
      'cachedUser',
      JSON.stringify({
        id: 'member',
        username: 'member',
        requiresEmailVerification: true,
      }),
    );
    firebaseMocks.getDoc.mockRejectedValueOnce(new Error('offline'));
    expect((await authSessionService.getCurrentUser())?.emailVerified).toBe(true);
  });
  it('does not let a pending profile read or profile publication undo server suspension', async () => {
    const member = account('member', true);
    firebaseMocks.auth.currentUser = member;
    let reportStatus!: (snapshot: unknown) => void;
    firebaseMocks.onSnapshot.mockImplementation((_ref, callback) => {
      reportStatus = callback;
      return vi.fn();
    });
    let finish!: (value: unknown) => void;
    firebaseMocks.getDoc.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const { emit, listener } = observe();
    const resolving = emit(member);
    reportStatus({
      exists: () => true,
      metadata: { fromCache: false },
      data: () => ({ isSuspended: true }),
    });
    finish(readyProfile());
    await resolving;
    expect(
      authSessionService.publishAuthenticatedProfile({
        id: member.uid,
        username: 'member',
      } as User),
    ).toBe(false);
    await authSessionService.retrySession();
    expect(listener).toHaveBeenLastCalledWith(null, expect.objectContaining({ phase: 'ready' }));
  });
  it('checks an unverified account again after returning from its email link', async () => {
    const member = account();
    firebaseMocks.auth.currentUser = member;
    firebaseMocks.getDoc.mockResolvedValue(readyProfile());
    const { emit, listener } = observe();
    await emit(member);
    member.reload.mockImplementation(async () => {
      member.emailVerified = true;
    });
    member.getIdTokenResult.mockResolvedValue({
      claims: { email_verified: true },
    });
    window.dispatchEvent(new Event('pageshow'));
    await vi.waitFor(() =>
      expect(listener).toHaveBeenLastCalledWith(
        expect.objectContaining({ emailVerified: true }),
        expect.objectContaining({ phase: 'ready' }),
      ),
    );
  });
  it.each([['google.com', 'google'], ['password', undefined]])('restores interrupted deletion with %s confirmation', async (providerId, signupProvider) => {
    firebaseMocks.auth.currentUser = { uid: 'deleting-member', providerData: [{ providerId }] } as any;
    firebaseMocks.getDoc.mockResolvedValueOnce({ exists: () => false }).mockResolvedValueOnce({ exists: () => true });
    const recovery = await authSessionService.getCurrentUser({ refresh: true });
    expect(recovery).toMatchObject({ id: 'deleting-member', accountDeletionPending: true });
    expect(recovery?.signupProvider).toBe(signupProvider);
  });

  it('opens a committed Google profile without waiting for a stalled pre-signup read', async () => {
    const account = { uid: 'fast-google', email: 'member@example.test', emailVerified: true,
      getIdTokenResult: vi.fn().mockResolvedValue({ claims: { email_verified: true } }) };
    firebaseMocks.auth.currentUser = account;
    let finishOld!: (value: unknown) => void;
    firebaseMocks.getDoc.mockImplementationOnce(() => new Promise(resolve => { finishOld = resolve; }));
    const staleLookup = authSessionService.getCurrentUser();
    await vi.waitFor(() => expect(firebaseMocks.getDoc).toHaveBeenCalledOnce());
    const committed = { id: account.uid, username: 'chosen', displayName: 'Chosen Name', signupProvider: 'google',
      requiresEmailVerification: true, isProfileSetup: false } as User;
    const user = await authSessionService.resolveCommittedProfile(committed);
    expect(user).toMatchObject({ id: account.uid, emailVerified: true });
    expect(firebaseMocks.getDoc).toHaveBeenCalledOnce();
    finishOld({ exists: () => false });
    await expect(staleLookup).resolves.toBeNull();
    expect(authSessionService.getCachedUser()?.id).toBe(account.uid);
  });
  it('rejects a committed profile belonging to a different identity', async () => {
    firebaseMocks.auth.currentUser = { uid: 'active' };
    await expect(authSessionService.resolveCommittedProfile({ id: 'other' } as User)).rejects.toMatchObject({ code: 'auth/session-changed' });
    expect(firebaseMocks.getDoc).not.toHaveBeenCalled();
  });
  it('does not trust a client verification flag on a committed profile', async () => {
    const account = { uid: 'unverified-committed', emailVerified: false, reload: vi.fn().mockResolvedValue(undefined) };
    firebaseMocks.auth.currentUser = account;
    const user = await authSessionService.resolveCommittedProfile({ id: account.uid, requiresEmailVerification: true, emailVerified: true } as User);
    expect(user?.emailVerified).toBe(false); expect(account.reload).toHaveBeenCalledOnce();
  });
  it('still requires verified Firebase token claims before handing off a committed profile', async () => {
    const account = { uid: 'token-mismatch-committed', emailVerified: true, reload: vi.fn().mockResolvedValue(undefined),
      getIdToken: vi.fn().mockResolvedValue('token'), getIdTokenResult: vi.fn().mockResolvedValue({ claims: { email_verified: false } }) };
    firebaseMocks.auth.currentUser = account;
    await expect(authSessionService.resolveCommittedProfile({ id: account.uid, requiresEmailVerification: true } as User))
      .rejects.toMatchObject({ code: 'auth/session-unavailable' });
    expect(account.getIdToken).toHaveBeenCalledWith(true);
  });
  it('does not publish suspended profiles from transactions', async () => {
    firebaseMocks.auth.currentUser = { uid: 'suspended-committed' };
    expect(await authSessionService.resolveCommittedProfile({ id: 'suspended-committed', isSuspended: true } as User)).toBeNull();
    expect(authSessionService.getCachedUser()).toBeNull();
  });

});
