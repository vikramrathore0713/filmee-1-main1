import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Review } from '../types';
import { clearReviewDetailCache, getCachedReview, rememberReview, revalidateReview, loadReviewReplies, getCachedReplies, loadReviewAuthor, primeReview, seedReviewForOpen } from '../utils/reviewDetailCache';

const db = vi.hoisted(() => ({ currentUser: { id: 'viewer' }, getReview: vi.fn(), getComments: vi.fn(), getUserStats: vi.fn(), getUserByUsername: vi.fn() }));
vi.mock('../mockDb', () => ({ mockDb: db }));
const review = { id: 'cached', text: 'Already on screen', likes: 1, likedBy: [] } as unknown as Review;

describe('bounded session review resources', () => {
    beforeEach(() => { clearReviewDetailCache(); vi.resetAllMocks(); db.currentUser = { id: 'viewer' }; });
    it('uses an LRU of 32 seeds without starting any database request', () => {
        for (let i = 0; i < 32; i++) rememberReview({ ...review, id: String(i) });
        expect(getCachedReview('0')).toBeTruthy();
        rememberReview({ ...review, id: '32' });
        expect(getCachedReview('1')).toBeNull();
        expect(getCachedReview('0')).toBeTruthy();
        expect(db.getReview).not.toHaveBeenCalled();
    });
    it('deduplicates an in-flight revalidation and protects a newer optimistic update', async () => {
        let finish!: (review: Review) => void;
        db.getReview.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
        rememberReview(review);
        const first = revalidateReview(review.id), second = revalidateReview(review.id);
        expect(first).toBe(second);
        await Promise.resolve();
        const optimistic = { ...review, likes: 2, likedBy: ['viewer'] };
        rememberReview(optimistic);
        finish(review);
        expect(await first).toEqual(optimistic);
        expect(getCachedReview(review.id)?.likes).toBe(2);
        expect(db.getReview).toHaveBeenCalledTimes(1);
    });
    it('reuses fresh replies and parallelizes author metadata', async () => {
        db.getComments.mockResolvedValue([]);
        db.getUserStats.mockResolvedValue({ reviewsCount: 12 });
        db.getUserByUsername.mockResolvedValue({ verificationBadge: 'blue' });
        await Promise.all([loadReviewReplies('cached'), loadReviewReplies('cached')]);
        await loadReviewReplies('cached');
        expect(getCachedReplies('cached')).toEqual([]);
        expect(db.getComments).toHaveBeenCalledTimes(1);
        await loadReviewAuthor('writer'); await loadReviewAuthor('writer');
        expect(db.getUserStats).toHaveBeenCalledTimes(1);
        expect(db.getUserByUsername).toHaveBeenCalledTimes(1);
    });
    it('reopens the retained card from refreshed content and preserves local actions', async () => {
        primeReview(review);
        db.getReview.mockResolvedValue({ ...review, text: 'Quiet refresh' });
        await revalidateReview(review.id);
        rememberReview({ ...getCachedReview(review.id)!, likes: 2, likedBy: ['viewer'] });
        expect(seedReviewForOpen(review)).toMatchObject({ text: 'Quiet refresh', likes: 2, likedBy: ['viewer'] });
        expect(seedReviewForOpen({ ...review, likedBy: [...review.likedBy!] })).toMatchObject({ text: 'Quiet refresh', likes: 2 });
        // A newly received feed snapshot becomes the current authoritative seed.
        const incoming = { ...review, text: 'New feed snapshot', likes: 3 };
        expect(seedReviewForOpen(incoming)).toEqual(incoming);
    });
    it('does not restore a previous account cache when an old read finishes', async () => {
        let finish!: (review: Review) => void;
        db.getReview.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
        rememberReview(review);
        const work = revalidateReview(review.id);
        await Promise.resolve();
        db.currentUser = { id: 'other-viewer' };
        expect(getCachedReview(review.id)).toBeNull();
        finish(review); await work;
        expect(getCachedReview(review.id)).toBeNull();
    });
    it('keeps seeded content after offline failure and allows retry', async () => {
        rememberReview(review);
        db.getReview.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(review);
        await expect(revalidateReview(review.id)).rejects.toThrow('offline');
        expect(getCachedReview(review.id)?.text).toBe(review.text);
        await revalidateReview(review.id);
        await revalidateReview(review.id);
        expect(db.getReview).toHaveBeenCalledTimes(2);
    });
});
