import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Review } from '../types';
import { draftStore } from '../utils/draftStore';
const state = vi.hoisted(() => ({ currentUser: { id: 'author' } as { id: string } | null }));
vi.mock('../mockDb', () => ({ mockDb: state }));

const review = { id: 'review-1', userId: 'author', movieId: 'movie-1', mediaType: 'movie',
    text: 'The submitted take', rating: 4 } as Review;
const context = { movieId: review.movieId, mediaType: 'movie' as const, isEdit: true };
const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };
let queue: typeof import('../services/reviewSaveQueue');
beforeEach(async () => {
    vi.resetModules();
    state.currentUser = { id: 'author' };
    localStorage.setItem('cachedUser', JSON.stringify(state.currentUser));
    queue = await import('../services/reviewSaveQueue');
});

describe('review background saving', () => {
    it('releases the composer while acknowledgement is pending, retains recovery, and blocks a duplicate submit', async () => {
        let acknowledge!: (value: Review) => void;
        const onCommitted = vi.fn();
        const start = vi.fn(onQueued => {
            onQueued(review);
            return new Promise<Review>(resolve => { acknowledge = resolve; });
        });
        expect(await queue.queueReviewSave(start, { ...context, onCommitted })).toEqual(review);
        expect(onCommitted).not.toHaveBeenCalled();
        expect(queue.getReviewSaves()).toEqual([{ review, isEdit: true, status: 'saving' }]);
        expect(draftStore.read('review-save-recovery')).toEqual(queue.getReviewSaves());
        await expect(queue.queueReviewSave(start, context)).rejects.toThrow('still saving');
        expect(start).toHaveBeenCalledOnce();
        acknowledge(review);
        await flush();
        expect(onCommitted).toHaveBeenCalledOnce();
        expect(queue.getReviewSaves()).toEqual([]);
        expect(draftStore.read('review-save-recovery')).toEqual([]);
    });

    it('retains a rejected edit and its exact submitted content after the composer unmounts', async () => {
        let fail!: (error: Error) => void;
        const onCommitted = vi.fn();
        vi.spyOn(console, 'error').mockImplementation(() => {});
        await queue.queueReviewSave(onQueued => {
            onQueued(review);
            return new Promise<Review>((_resolve, reject) => { fail = reject; });
        }, { ...context, onCommitted });
        fail(new Error('permission-denied'));
        await flush();
        expect(queue.getReviewSaves()).toEqual([{ review, isEdit: true, status: 'failed' }]);
        expect(draftStore.read('review-save-recovery')).toEqual(queue.getReviewSaves());
        expect(onCommitted).not.toHaveBeenCalled();
    });

    it('tracks legacy review edits under the submitting account without losing their recovery', async () => {
        let acknowledge!: (value: Review) => void;
        const legacy = { ...review, userId: undefined } as unknown as Review;
        await queue.queueReviewSave(onQueued => {
            onQueued(legacy);
            return new Promise<Review>(resolve => { acknowledge = resolve; });
        }, context);
        expect(queue.getReviewSaves()[0].review.userId).toBe('author');
        expect(draftStore.read<unknown[]>('review-save-recovery')).toHaveLength(1);
        acknowledge(legacy);
        await flush();
        expect(queue.getReviewSaves()).toEqual([]);
    });

    it('leaves pre-enqueue validation errors in the composer', async () => {
        await expect(queue.queueReviewSave(() => Promise.reject(new Error('Not authorized')), context)).rejects.toThrow('Not authorized');
        expect(queue.getReviewSaves()).toEqual([]);
    });

    it('isolates a late acknowledgement from the next account and cleans only the original recovery', async () => {
        let acknowledge!: (value: Review) => void;
        const onCommitted = vi.fn();
        const toast = vi.fn();
        window.addEventListener('filmee:app-toast', toast);
        try {
            await queue.queueReviewSave(onQueued => {
                onQueued(review);
                return new Promise<Review>(resolve => { acknowledge = resolve; });
            }, { ...context, onCommitted });
            state.currentUser = { id: 'prem007' };
            localStorage.setItem('cachedUser', JSON.stringify(state.currentUser));
            draftStore.write('review-save-recovery', ['unrelated recovery']);
            acknowledge(review);
            await flush();
            expect(onCommitted).not.toHaveBeenCalled();
            expect(toast).not.toHaveBeenCalled();
            expect(draftStore.read('review-save-recovery')).toEqual(['unrelated recovery']);
            expect(draftStore.read('review-save-recovery', 'author')).toEqual([]);
        } finally { window.removeEventListener('filmee:app-toast', toast); }
    });

    it('restores an interrupted save without automatically creating a duplicate post', () => {
        draftStore.write('review-save-recovery', [{ review, isEdit: false, status: 'saving' }]);
        queue.restoreReviewSaves('author');
        expect(queue.getReviewSaves()).toEqual([{ review, isEdit: false, status: 'unconfirmed' }]);
        queue.restoreReviewSaves('author');
        expect(queue.getReviewSaves()).toHaveLength(1);
        state.currentUser = { id: 'prem007' };
        localStorage.setItem('cachedUser', JSON.stringify(state.currentUser));
        queue.restoreReviewSaves('prem007');
        expect(queue.getReviewSaves().filter(job => job.review.userId === 'prem007')).toEqual([]);
    });
});
