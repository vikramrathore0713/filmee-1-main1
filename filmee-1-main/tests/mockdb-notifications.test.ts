import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Notification, User } from '../types';

const firebase = vi.hoisted(() => ({ getDocs: vi.fn(), updateDoc: vi.fn(), onSnapshot: vi.fn(() => vi.fn()) }));
vi.mock('firebase/auth', () => ({
    createUserWithEmailAndPassword: vi.fn(), signInWithEmailAndPassword: vi.fn(), signOut: vi.fn(),
    onAuthStateChanged: vi.fn(() => vi.fn()), updateEmail: vi.fn(), sendPasswordResetEmail: vi.fn(),
    confirmPasswordReset: vi.fn(), verifyPasswordResetCode: vi.fn(),
}));
vi.mock('firebase/firestore', () => {
    const reference = (...parts: unknown[]) => ({ parts });
    return {
        collection: reference, doc: reference, query: reference,
        where: (...parts: unknown[]) => ({ kind: 'where', parts }),
        orderBy: (...parts: unknown[]) => ({ kind: 'orderBy', parts }),
        limit: (...parts: unknown[]) => ({ kind: 'limit', parts }),
        startAfter: reference, documentId: () => '__name__',
        getDocs: firebase.getDocs, updateDoc: firebase.updateDoc, onSnapshot: firebase.onSnapshot,
        getDoc: vi.fn(), setDoc: vi.fn(), addDoc: vi.fn(), deleteDoc: vi.fn(),
        getCountFromServer: vi.fn(), increment: vi.fn(), runTransaction: vi.fn(),
    };
});
vi.mock('../src/firebase', () => ({ auth: {}, db: {}, firebaseApp: {} }));
import { mockDb } from '../mockDb';

const notification = (overrides: Partial<Notification> = {}) => ({
    id: 'notice-1', recipientId: 'viewer', read: false, ...overrides,
} as Notification);

beforeEach(() => {
    firebase.getDocs.mockReset();
    firebase.updateDoc.mockReset().mockResolvedValue(undefined);
    firebase.onSnapshot.mockReset().mockReturnValue(vi.fn());
    mockDb.currentUser = { id: 'viewer' } as User;
});

describe('notification read receipts', () => {
    it('updates the loaded unread IDs without querying or marking unseen notifications', async () => {
        await mockDb.markNotificationsAsRead('viewer', [notification(), notification({ id: 'older-notice' })]);
        expect(firebase.getDocs).not.toHaveBeenCalled();
        expect(firebase.updateDoc.mock.calls).toEqual([
            [{ parts: [{}, 'notifications', 'notice-1'] }, { read: true }],
            [{ parts: [{}, 'notifications', 'older-notice'] }, { read: true }],
        ]);
    });

    it('deduplicates IDs and skips already-read or other-recipient rows', async () => {
        await mockDb.markNotificationsAsRead('viewer', [notification(), notification(),
            notification({ id: 'read-notice', read: true }), notification({ id: 'foreign', recipientId: 'another' })]);
        expect(firebase.updateDoc).toHaveBeenCalledOnce();
    });

    it('marks legacy notifications without a read field', async () => {
        await mockDb.markNotificationsAsRead('viewer', [notification({ read: undefined })]);
        expect(firebase.updateDoc).toHaveBeenCalledOnce();
    });

    it('does not recreate a notification removed after loading', async () => {
        firebase.updateDoc.mockRejectedValueOnce({ code: 'not-found' });
        await expect(mockDb.markNotificationsAsRead('viewer', [notification()])).resolves.toBeUndefined();
    });

    it('preserves real write failures for retry', async () => {
        const failure = { code: 'permission-denied' };
        firebase.updateDoc.mockRejectedValueOnce(failure);
        await expect(mockDb.markNotificationsAsRead('viewer', [notification()])).rejects.toBe(failure);
    });

    it('rejects another account or a signed-out receipt before any write', async () => {
        await expect(mockDb.markNotificationsAsRead('another', [notification()])).rejects.toThrow('Not authorized');
        mockDb.currentUser = null;
        await expect(mockDb.markNotificationsAsRead('viewer', [notification()])).rejects.toThrow('Not authorized');
        expect(firebase.updateDoc).not.toHaveBeenCalled();
    });

    it('counts unread notifications without an unnecessary ordered composite query', () => {
        const receive = vi.fn();
        mockDb.subscribeToUnreadNotificationCount('viewer', receive);
        const constraints = (firebase.onSnapshot.mock.calls[0] as unknown[])[0] as { parts: { kind?: string; parts: unknown[] }[] };
        expect(constraints.parts.slice(1)).toEqual([
            { kind: 'where', parts: ['recipientId', '==', 'viewer'] },
            { kind: 'where', parts: ['read', '==', false] },
            { kind: 'limit', parts: [30] },
        ]);
        const callback = (firebase.onSnapshot.mock.calls[0] as unknown[])[1] as (value: { docs: unknown[] }) => void;
        callback({ docs: [1, 2, 3].map(id => ({ id: String(id), data: () => notification() })) });
        expect(receive).toHaveBeenCalledWith(3);
    });

    it('uses the real document ID for paginated and live notifications', async () => {
        const snapshot = { docs: [{ id: 'real-document-id', data: () => notification({ id: 'stale-copied-id' }) }] };
        firebase.getDocs.mockResolvedValue(snapshot);
        const page = await mockDb.getNotificationsPage('viewer');
        expect(page.notifications[0].id).toBe('real-document-id');
        const receive = vi.fn();
        mockDb.subscribeToNotifications('viewer', receive);
        const callback = (firebase.onSnapshot.mock.calls[0] as unknown[])[1] as (value: unknown) => void;
        callback(snapshot);
        expect(receive).toHaveBeenCalledWith([expect.objectContaining({ id: 'real-document-id' })]);
    });

    it('updates the unread badge when a sender starts deleting, even if old alert documents remain', () => {
        let feed!: (value: unknown) => void;
        const profiles = new Map<string, (value: unknown) => void>();
        const stops: Array<ReturnType<typeof vi.fn>> = [];
        firebase.onSnapshot.mockImplementation((ref: { parts: unknown[] }, callback: (value: unknown) => void) => {
            if (ref.parts[1] === 'users') profiles.set(String(ref.parts[2]), callback);
            else feed = callback;
            const stop = vi.fn(); stops.push(stop); return stop;
        });
        const receive = vi.fn();
        const unsubscribe = mockDb.subscribeToUnreadNotificationCount('viewer', receive);
        feed({ docs: [
            { id: 'one', data: () => notification({ senderId: 'deleted' }) },
            { id: 'two', data: () => notification({ senderId: 'deleted' }) },
            { id: 'three', data: () => notification({ senderId: 'other' }) },
        ] });
        expect(receive).toHaveBeenLastCalledWith(3);
        profiles.get('deleted')!({ id: 'deleted', exists: () => true, data: () => ({ accountDeletionPending: true }) });
        expect(receive).toHaveBeenLastCalledWith(1);
        profiles.get('deleted')!({ id: 'deleted', exists: () => false });
        expect(receive).toHaveBeenLastCalledWith(1);
        unsubscribe();
        expect(stops.every(stop => stop.mock.calls.length === 1)).toBe(true);
    });
});
