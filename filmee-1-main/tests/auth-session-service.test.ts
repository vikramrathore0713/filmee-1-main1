import { beforeEach, describe, expect, it, vi } from 'vitest';

const firebaseMocks = vi.hoisted(() => ({
  auth: {
    authStateReady: vi.fn<() => Promise<void>>(),
    currentUser: null as { uid: string } | null,
  },
  getDoc: vi.fn(),
  doc: vi.fn(),
  onAuthStateChanged: vi.fn(),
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
});
