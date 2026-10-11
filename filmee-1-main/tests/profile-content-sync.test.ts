import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from '../types';

const firebase = vi.hoisted(() => ({
    auth: { currentUser: { uid: 'member' } as { uid: string } | null },
    getDocs: vi.fn(), updateDoc: vi.fn(),
}));
vi.mock('../src/firebase', () => ({ auth: firebase.auth, db: {} }));
vi.mock('firebase/firestore', () => ({
    collection: (...parts: unknown[]) => ({ parts }), query: (...parts: unknown[]) => ({ parts }),
    where: (...parts: unknown[]) => ({ parts }), getDocs: firebase.getDocs, updateDoc: firebase.updateDoc,
}));
import { syncProfileContent } from '../services/profileContentSync';
const profile = (url: string) => ({ id: 'member', username: 'member', profileImageUrl: url } as User);
const rows = (count: number) => ({ docs: Array.from({ length: count }, (_, id) => ({ ref: { id }, data: () => ({}) })) });

describe('historical profile photo synchronization', () => {
    beforeEach(() => {
        firebase.auth.currentUser = { uid: 'member' };
        firebase.getDocs.mockReset().mockResolvedValue(rows(0));
        firebase.updateDoc.mockReset().mockResolvedValue(undefined);
    });
    it('serializes saves and drops superseded queued photos instead of restoring an older image', async () => {
        let release!: () => void;
        firebase.getDocs.mockResolvedValue(rows(1));
        firebase.updateDoc.mockImplementationOnce(() => new Promise<void>(resolve => { release = resolve; }));
        const old = syncProfileContent(profile('/old'));
        await vi.waitFor(() => expect(release).toBeDefined());
        const superseded = syncProfileContent(profile('/middle'));
        const latest = syncProfileContent(profile('/latest'));
        release();
        await Promise.all([old, superseded, latest]);
        const urls = firebase.updateDoc.mock.calls.map(call => call[1].userAvatar);
        expect(urls).not.toContain('/middle');
        expect(urls.slice(-3)).toEqual(['/latest', '/latest', '/latest']);
    });
    it('stops a pending job after the signed-in account changes', async () => {
        const release: Array<(value: unknown) => void> = [];
        firebase.getDocs.mockImplementation(() => new Promise(resolve => release.push(resolve)));
        const sync = syncProfileContent(profile('/new'));
        await vi.waitFor(() => expect(release).toHaveLength(3));
        firebase.auth.currentUser = { uid: 'other' };
        release.forEach(resolve => resolve(rows(2)));
        await sync;
        expect(firebase.updateDoc).not.toHaveBeenCalled();
    });
    it('bounds concurrent writes and continues after individual legacy writes fail', async () => {
        firebase.getDocs.mockResolvedValue(rows(11));
        let active = 0;
        let peak = 0;
        firebase.updateDoc.mockImplementation(async (ref: { id: number }) => {
            peak = Math.max(peak, ++active);
            await Promise.resolve(); --active;
            if (ref.id === 1) throw new Error('Legacy permission');
        });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        await syncProfileContent(profile('/new'));
        expect(peak).toBeLessThanOrEqual(8);
        expect(firebase.updateDoc).toHaveBeenCalledTimes(33);
        expect(warn).toHaveBeenCalledWith(expect.stringContaining('3 historical'));
    });
    it('does not make an acknowledged profile save fail when historical queries are unavailable', async () => {
        firebase.getDocs.mockRejectedValue(new Error('Offline history'));
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        await expect(syncProfileContent(profile('/new'))).resolves.toBeUndefined();
        expect(firebase.updateDoc).not.toHaveBeenCalled();
    });
});
