import { beforeEach, describe, expect, it, vi } from 'vitest';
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
}));

vi.mock('firebase/firestore', () => ({
  doc: firebaseMocks.doc,
  getDoc: firebaseMocks.getDoc,
  onSnapshot: firebaseMocks.onSnapshot,
}));

import { authSessionService } from '../services/authSessionService';

describe('auth session readiness', () => {
  beforeEach(() => {
    firebaseMocks.auth.currentUser = null;
    firebaseMocks.auth.authStateReady.mockReset();
    firebaseMocks.auth.authStateReady.mockResolvedValue();
  });

  it('does not trust a cached profile until Firebase restores the matching user', async () => {
    let finishRestoringAuth!: () => void;
    firebaseMocks.auth.authStateReady.mockImplementation(() => new Promise<void>((resolve) => {
      finishRestoringAuth = resolve;
    }));

    const readiness = authSessionService.waitForAuthenticatedUser('user-123');
    let settled = false;
    void readiness.then(() => { settled = true; });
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
    firebaseMocks.getDoc.mockResolvedValue({ exists: () => true, data: () => profile });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Full cache', 'QuotaExceededError');
    });

    await expect(authSessionService.getCurrentUser()).resolves.toEqual({ ...profile, id: 'user-123' });
  });

  it('publishes the active authenticated profile even when optional caching fails', () => {
    firebaseMocks.auth.currentUser = { uid: 'user-123' };
    firebaseMocks.onAuthStateChanged.mockReturnValue(vi.fn());
    const listener = vi.fn();
    const stop = authSessionService.subscribe(listener);
    const profile = { id: 'user-123', username: 'member', displayName: 'Member' } as User;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Full cache', 'QuotaExceededError');
    });
    try {
      expect(authSessionService.publishAuthenticatedProfile(profile)).toBe(true);
      expect(listener).toHaveBeenLastCalledWith(profile);
      expect(authSessionService.publishAuthenticatedProfile({ ...profile, id: 'other-user' })).toBe(false);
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
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new DOMException('Blocked storage', 'SecurityError');
    });
    try {
      await reportAuth(null);
      expect(listener).toHaveBeenLastCalledWith(null);
    } finally {
      stop();
    }
  });

  it('revokes an open session after a server-confirmed suspension and restores it after unsuspension', async () => {
    let reportAuth!: (user: unknown) => Promise<void>;
    let reportStatus!: (snapshot: unknown) => void;
    const stopStatus = vi.fn();
    firebaseMocks.onAuthStateChanged.mockImplementation((_auth, callback) => {
      reportAuth = callback; return vi.fn();
    });
    firebaseMocks.onSnapshot.mockImplementation((_ref, callback) => {
      reportStatus = callback; return stopStatus;
    });
    firebaseMocks.auth.currentUser = { uid: 'member' };
    const profile = { username: 'member', displayName: 'Member' };
    firebaseMocks.getDoc.mockResolvedValue({ exists: () => true, data: () => profile });
    const listener = vi.fn();
    const stop = authSessionService.subscribe(listener);
    await reportAuth(firebaseMocks.auth.currentUser);
    const status = (suspended: boolean, fromCache = false) => ({
      exists: () => true, metadata: { fromCache }, data: () => ({ isSuspended: suspended }),
    });
    reportStatus(status(true, true));
    expect(listener).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'member' }));
    reportStatus(status(true));
    expect(listener).toHaveBeenLastCalledWith(null);
    reportStatus(status(false));
    await vi.waitFor(() => expect(listener).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'member' })));
    stop();
    expect(stopStatus).toHaveBeenCalledOnce();
  });

  it('ignores late status callbacks from a previous account session', async () => {
    let reportAuth!: (user: unknown) => Promise<void>;
    const statuses: Array<(snapshot: unknown) => void> = [];
    firebaseMocks.onAuthStateChanged.mockImplementation((_auth, callback) => {
      reportAuth = callback; return vi.fn();
    });
    firebaseMocks.onSnapshot.mockImplementation((_ref, callback) => { statuses.push(callback); return vi.fn(); });
    firebaseMocks.getDoc.mockResolvedValue({ exists: () => true, data: () => ({ username: 'member' }) });
    firebaseMocks.auth.currentUser = { uid: 'member' };
    const listener = vi.fn();
    const stop = authSessionService.subscribe(listener);
    await reportAuth(firebaseMocks.auth.currentUser);
    await reportAuth(null);
    await reportAuth(firebaseMocks.auth.currentUser);
    statuses[0]({ exists: () => true, metadata: { fromCache: false }, data: () => ({ isSuspended: true }) });
    expect(listener).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'member' }));
    stop();
  });
});
