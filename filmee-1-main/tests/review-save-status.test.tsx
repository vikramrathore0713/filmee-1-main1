import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Review } from '../types';
import { ReviewSaveStatus } from '../components/ReviewSaveStatus';
import { dismissReviewSave, getReviewSaves, queueReviewSave } from '../services/reviewSaveQueue';
import { draftStore } from '../utils/draftStore';
const db = vi.hoisted(() => ({ currentUser: { id: 'writer' } as { id: string } | null, getReview: vi.fn() }));
vi.mock('../mockDb', () => ({ mockDb: db }));
vi.mock('../components/AuthProvider', () => ({ useAuth: () => ({ user: db.currentUser }) }));
const review = { id: 'review-1', movieId: 'movie-1', movieTitle: 'Ramayana', moviePoster: '', mediaType: 'movie',
    userId: 'writer', text: 'My revised take', rating: 4.5, ratingMode: 'stars', isSpoiler: false } as Review;
let routeState: Record<string, any>;
function Editor() { routeState = useLocation().state; return <p>Review editor</p>; }
const app = () => <MemoryRouter><ReviewSaveStatus /><Routes><Route path="/" element={<p>Feed</p>} /><Route path="/review" element={<Editor />} /></Routes></MemoryRouter>;
beforeEach(() => {
    getReviewSaves().forEach(dismissReviewSave);
    db.currentUser = { id: 'writer' };
    localStorage.setItem('cachedUser', JSON.stringify(db.currentUser));
    db.getReview.mockReset();
});
const rejectSave = async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let reject!: (error: Error) => void;
    await queueReviewSave(onQueued => {
        onQueued(review);
        return new Promise<Review>((_resolve, fail) => { reject = fail; });
    }, { movieId: review.movieId, mediaType: 'movie', isEdit: true });
    await act(async () => { reject(new Error('permission-denied')); });
};

describe('review saving feedback and recovery', () => {
    it('shows pending sync until acknowledgement and warns before closing the tab', async () => {
        let acknowledge!: (review: Review) => void;
        await queueReviewSave(onQueued => {
            onQueued(review);
            return new Promise<Review>(resolve => { acknowledge = resolve; });
        }, { movieId: review.movieId, mediaType: 'movie', isEdit: true });
        render(app());
        expect(screen.getByText(/Saving your review/)).toBeInTheDocument();
        const closing = new Event('beforeunload', { cancelable: true });
        window.dispatchEvent(closing);
        expect(closing.defaultPrevented).toBe(true);
        await act(async () => { acknowledge(review); });
        expect(screen.queryByText(/Saving your review/)).not.toBeInTheDocument();
        const done = new Event('beforeunload', { cancelable: true });
        window.dispatchEvent(done);
        expect(done.defaultPrevented).toBe(false);
    });

    it.each([true, false])('checks whether the write exists before recovering (exists: %s)', async exists => {
        await rejectSave();
        db.getReview.mockResolvedValue(exists ? { ...review, text: 'Old server text', rating: 2 } : null);
        render(app());
        expect(screen.getByText(/Review wasn’t saved/)).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Reopen draft' }));
        await screen.findByText('Review editor');
        expect(db.getReview).toHaveBeenCalledWith(review.id);
        if (exists) {
            expect(routeState.reviewToEdit).toMatchObject({ id: review.id, text: review.text, rating: 4.5, ratingMode: 'stars' });
            expect(draftStore.read(`review-edit:${review.id}`)).toMatchObject({ text: review.text, isSpoiler: false });
        } else {
            expect(routeState.reviewToEdit).toBeUndefined();
            expect(draftStore.read('review:movie:movie-1')).toMatchObject({ text: review.text, rating: 4.5 });
        }
        expect(getReviewSaves()).toEqual([]);
    });

    it('preserves recovery when the server cannot confirm whether a create succeeded', async () => {
        await rejectSave();
        db.getReview.mockRejectedValue(new Error('unavailable'));
        render(app());
        fireEvent.click(screen.getByRole('button', { name: 'Reopen draft' }));
        await screen.findByText(/Could not check the saved review/);
        expect(getReviewSaves()).toHaveLength(1);
        expect(screen.queryByText('Review editor')).not.toBeInTheDocument();
    });

    it('does not replace a review the user is currently writing with a recovered draft', async () => {
        await rejectSave();
        render(<MemoryRouter initialEntries={['/review']}><ReviewSaveStatus /><p>Current editor</p></MemoryRouter>);
        fireEvent.click(screen.getByRole('button', { name: 'Reopen draft' }));
        expect(screen.getByText('Close your current editor before reopening this draft.')).toBeInTheDocument();
        expect(db.getReview).not.toHaveBeenCalled();
        expect(getReviewSaves()).toHaveLength(1);
    });

    it('hides another account’s failed review and does not navigate after an account switch', async () => {
        await rejectSave();
        let finish!: (review: Review) => void;
        db.getReview.mockReturnValue(new Promise<Review>(resolve => { finish = resolve; }));
        const view = render(app());
        fireEvent.click(screen.getByRole('button', { name: 'Reopen draft' }));
        db.currentUser = { id: 'prem007' };
        view.rerender(app());
        expect(screen.queryByText(/Review wasn’t saved/)).not.toBeInTheDocument();
        await act(async () => { finish(review); });
        expect(screen.queryByText('Review editor')).not.toBeInTheDocument();
    });
});
