import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Review } from '../types';
import { resolveReviewShareAuthor } from '../services/reviewShareAuthor';

const sdk = vi.hoisted(() => ({ read: vi.fn(), search: vi.fn() }));
vi.mock('../src/firebase', () => ({ db: {} }));
vi.mock('firebase/firestore', () => ({
    doc: (_db: unknown, collection: string, id: string) => ({ collection, id }),
    collection: (_db: unknown, name: string) => name,
    query: (...parts: unknown[]) => parts,
    where: (...parts: unknown[]) => parts,
    limit: (count: number) => count,
    getDocFromServer: sdk.read,
    getDocs: sdk.search,
}));

const review = { userId: 'author', userUsername: 'zemo', userAvatar: '/old.jpg', text: 'Keep my review' } as Review;
const profile = (avatar?: string) => ({ exists: () => true, data: () => ({ profileImageUrl: avatar }) });

beforeEach(() => {
    sdk.read.mockReset(); sdk.search.mockReset();
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
});

describe('current share-card author photo', () => {
    it.each(['data:image/jpeg;base64,YQ==', '/api/media?id=photo', 'https://example.com/avatar.jpg'])('refreshes a historical photo from the author profile: %s', async avatar => {
        sdk.read.mockResolvedValue(profile(avatar));
        expect(await resolveReviewShareAuthor(review)).toEqual({ ...review, userAvatar: avatar });
        expect(sdk.read).toHaveBeenCalledWith({ collection: 'users', id: 'author' });
        expect(review.userAvatar).toBe('/old.jpg');
    });
    it('supplies a photo for a review written before the first upload', async () => {
        sdk.read.mockResolvedValue(profile('/new.jpg'));
        expect((await resolveReviewShareAuthor({ ...review, userAvatar: undefined })).userAvatar).toBe('/new.jpg');
    });
    it('respects an explicitly removed photo', async () => {
        sdk.read.mockResolvedValue(profile(''));
        expect((await resolveReviewShareAuthor(review)).userAvatar).toBe('');
    });
    it('uses the original author of a repost, rather than the reposter or signed-in viewer', async () => {
        sdk.read.mockResolvedValue(profile('/author.jpg'));
        await resolveReviewShareAuthor({ ...review, userId: 'reposter', isRetweet: true, originalAuthorId: 'author', retweetedByUserId: 'reposter' });
        expect(sdk.read).toHaveBeenCalledWith({ collection: 'users', id: 'author' });
    });
    it('looks up the displayed author for legacy reviews without a UID', async () => {
        sdk.search.mockResolvedValue({ docs: [{ data: () => ({ profileImageUrl: '/legacy.jpg' }) }] });
        expect((await resolveReviewShareAuthor({ ...review, userId: undefined })).userAvatar).toBe('/legacy.jpg');
        expect(sdk.search).toHaveBeenCalledWith(['users', ['username', '==', 'zemo'], 1]);
        expect(sdk.read).not.toHaveBeenCalled();
    });
    it.each(['missing', 'missing-field', 'failed'])('keeps the saved photo if the profile is %s', async condition => {
        if (condition === 'failed') sdk.read.mockRejectedValue(new Error('Unavailable'));
        else sdk.read.mockResolvedValue(condition === 'missing' ? { exists: () => false } : profile());
        expect(await resolveReviewShareAuthor(review)).toBe(review);
    });
    it('keeps offline downloads available without starting a profile read', async () => {
        Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
        expect(await resolveReviewShareAuthor(review)).toBe(review);
        expect(sdk.read).not.toHaveBeenCalled();
    });
    it('bounds a stalled profile read and ignores its eventual result', async () => {
        vi.useFakeTimers();
        try {
            let finish!: (value: ReturnType<typeof profile>) => void;
            sdk.read.mockReturnValue(new Promise(resolve => { finish = resolve; }));
            const pending = resolveReviewShareAuthor(review);
            await vi.advanceTimersByTimeAsync(4_000);
            expect(await pending).toBe(review);
            finish(profile('/late.jpg'));
            expect(review.userAvatar).toBe('/old.jpg');
        } finally { vi.useRealTimers(); }
    });
});
