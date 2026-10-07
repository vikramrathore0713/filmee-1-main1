import { clearReviewDetailCache } from '../utils/reviewDetailCache';
import { act, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ReviewDetailPage from '../pages/ReviewDetailPage';
import type { Review } from '../types';

const dbMocks = vi.hoisted(() => ({
    currentUser: null,
    getReview: vi.fn(),
}));

vi.mock('../mockDb', () => ({ mockDb: dbMocks }));

vi.mock('../components/ReviewDetail', () => ({
    ReviewDetail: ({ review, presentation }: { review: Review; presentation: string }) => (
        <div data-testid="loaded-review" data-presentation={presentation}>{review.id}</div>
    ),
}));

const originalReview: Review = {
    id: 'review-original',
    movieId: 'movie-42',
    movieTitle: 'The Last Horizon',
    moviePoster: 'poster.jpg',
    rating: 3,
    userId: 'author-1',
    userDisplayName: 'Avery Stone',
    userUsername: 'avery',
    text: 'A quiet story with a final scene that stays with you.',
    createdAt: '2026-07-12T22:56:00.000Z',
    likes: 1,
    likedBy: [],
    comments: 0,
    reposts: 0,
    repostedBy: [],
};

function LocationProbe() {
    const location = useLocation();
    return <output data-testid="location">{location.pathname}</output>;
}

function renderPage(path: string, seed?: Review) {
    return render(
        <MemoryRouter initialEntries={[{ pathname: path, state: seed ? { reviewSeed: seed } : undefined }]}>
            <LocationProbe />
            <Routes>
                <Route path="/review/:reviewId" element={<ReviewDetailPage />} />
            </Routes>
        </MemoryRouter>,
    );
}

describe('ReviewDetailPage', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        clearReviewDetailCache();
    });

    it('loads a public review directly into the full-page presentation', async () => {
        dbMocks.getReview.mockResolvedValue(originalReview);

        renderPage('/review/review-original');

        const detail = await screen.findByTestId('loaded-review');
        expect(detail).toHaveTextContent('review-original');
        expect(detail).toHaveAttribute('data-presentation', 'page');
        expect(dbMocks.getReview).toHaveBeenCalledWith('review-original');
    });

    it('renders the tapped review synchronously without a primary network request', () => {
        dbMocks.getReview.mockImplementation(() => new Promise(() => {}));
        renderPage('/review/review-original', originalReview);
        expect(screen.getByTestId('loaded-review')).toHaveTextContent('review-original');
        expect(screen.queryByText('Loading review')).not.toBeInTheDocument();
        expect(dbMocks.getReview).not.toHaveBeenCalled();
    });

    it('does not use an unrelated history seed for a direct link', async () => {
        dbMocks.getReview.mockResolvedValue(null);
        renderPage('/review/missing', originalReview);
        expect(screen.queryByTestId('loaded-review')).not.toBeInTheDocument();
        expect(await screen.findByRole('heading', { name: 'Review unavailable' })).toBeInTheDocument();
        expect(dbMocks.getReview).toHaveBeenCalledWith('missing');
    });

    it('replaces a repost wrapper URL with the canonical original review URL', async () => {
        const wrapperReview: Review = {
            ...originalReview,
            id: 'review-wrapper',
            isRetweet: true,
            originalId: 'review-original',
        };
        dbMocks.getReview.mockImplementation(async (id: string) => (
            id === 'review-wrapper' ? wrapperReview : originalReview
        ));

        renderPage('/review/review-wrapper');

        await waitFor(() => {
            expect(screen.getByTestId('location')).toHaveTextContent('/review/review-original');
        });
        expect(await screen.findByTestId('loaded-review')).toHaveTextContent('review-original');
        expect(dbMocks.getReview).toHaveBeenNthCalledWith(1, 'review-wrapper');
        expect(dbMocks.getReview).toHaveBeenCalledTimes(1);
    });

    it('shows a branded unavailable state for a missing review', async () => {
        dbMocks.getReview.mockResolvedValue(null);

        renderPage('/review/missing');

        expect(await screen.findByRole('heading', { name: 'Review unavailable' })).toBeInTheDocument();
        expect(screen.getByRole('img', { name: 'Filmee' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    });

    it('ends a stalled initial read with a working retry state', async () => {
        vi.useFakeTimers();
        try {
            dbMocks.getReview.mockImplementation(() => new Promise(() => {}));
            renderPage('/review/stalled');
            expect(screen.getByText('Loading review')).toBeInTheDocument();
            await act(async () => { await vi.advanceTimersByTimeAsync(12_001); });
            expect(screen.getByRole('heading', { name: 'Review unavailable' })).toBeVisible();
            expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled();
        } finally { vi.useRealTimers(); }
    });
});
