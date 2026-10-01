import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import type { Dialog, FeedItem, Review } from '../types';

const state = vi.hoisted(() => ({
    dialogs: [] as Dialog[],
    reviews: [] as Review[],
    onDialogs: (_posts: Dialog[]) => {},
    onReviews: (_posts: Review[]) => {},
    olderPage: vi.fn(),
    user: { id: 'viewer', username: 'viewer', lastHomeOpenedAt: '2026-10-01T12:00:00Z' },
}));

vi.mock('../components/AuthProvider', () => ({ useAuth: () => ({ user: state.user }) }));
vi.mock('../mockDb', () => ({ mockDb: {
    getMe: async () => state.user,
    updateUser: async () => {},
    getBadgeEligibleReviewCounts: async () => ({}),
    subscribeToDialogs: (callback: (posts: Dialog[]) => void) => {
        state.onDialogs = callback;
        callback(state.dialogs);
        return () => {};
    },
    subscribeToReviews: (callback: (posts: Review[]) => void) => {
        state.onReviews = callback;
        callback(state.reviews);
        return () => {};
    },
    getOlderFeedPage: state.olderPage,
} }));
vi.mock('../utils/homeFeedStore', () => ({ homeFeedStore: {
    getFeed: () => ({ feed: [], dialogs: [], reviews: [], savedAt: null }),
    hasCachedData: () => false,
    hydrate: async () => null,
    setActiveUser: () => {},
    saveFeed: () => {},
    saveScrollPosition: () => {},
    onScrollToTop: () => () => {},
} }));
vi.mock('../utils/homeTour', () => ({ shouldShowHomeTour: () => false }));
vi.mock('../services/trendingMovieService', () => ({ fetchTrendingMovies: async () => [] }));
vi.mock('../services/tmdbService', () => ({ fetchTMDB: vi.fn() }));
vi.mock('../services/contextualTitleSearch', () => ({ mergeContextualTitleResults: vi.fn(), searchTitlesWithPersonContext: vi.fn() }));
vi.mock('../components/AppHeader', () => ({ AppHeader: () => null }));
vi.mock('../components/HomeNowStage', () => ({ HomeNowStage: () => null }));
vi.mock('../components/HomeFeedPost', () => ({ HomeFeedPost: ({ item }: { item: FeedItem }) => (
    <article data-testid={item.id}>{item.payload.text}</article>
) }));
vi.mock('../components/ComposeDialog', () => ({ ComposeDialog: () => null }));
vi.mock('../components/ReviewDialog', () => ({ ReviewDialog: () => null }));
vi.mock('../components/TweetDetail', () => ({ TweetDetail: () => null }));
vi.mock('../components/ConversationComposer', () => ({ ConversationComposer: () => null, conversationTargetFromDialog: vi.fn(), conversationTargetFromReview: vi.fn() }));
vi.mock('../components/UpcomingReleasesDialog', () => ({ UpcomingReleasesDialog: () => null }));
vi.mock('../components/ConfirmationModal', () => ({ ConfirmationModal: () => null }));
vi.mock('../components/HomeTour', () => ({ HomeTour: () => null }));

import Home from '../pages/Home';

let observers: Array<{ callback: IntersectionObserverCallback; observer: IntersectionObserver }>;

function intersect(isIntersecting = true) {
    const latest = observers.at(-1)!;
    act(() => latest.callback([{ isIntersecting } as IntersectionObserverEntry], latest.observer));
}

function dialogs(start: number, count: number): Dialog[] {
    return Array.from({ length: count }, (_, index) => ({
        id: `dialog-${start + index}`, user: `Author ${index % 3}`, username: `author-${index % 3}`,
        text: `Dialog ${start + index}`, createdAt: new Date(Date.UTC(2026, 9, 1) - (start + index) * 1000).toISOString(),
    }));
}

function reviews(count: number): Review[] {
    return Array.from({ length: count }, (_, index) => ({
        id: `review-${index}`, userId: 'reviewer', userUsername: `reviewer-${index % 3}`, userDisplayName: 'Reviewer',
        text: `Review ${index}`, movieId: '1', movieTitle: 'Film', moviePoster: '', rating: 3,
        createdAt: new Date(Date.UTC(2026, 9, 1) - index * 1000 - 500).toISOString(),
        likes: 0, likedBy: [], comments: 0, reposts: 0, repostedBy: [],
    }));
}

function deferredPage() {
    let resolve!: (page: unknown) => void;
    let reject!: (error: Error) => void;
    const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
    state.olderPage.mockReturnValueOnce(promise);
    return { resolve, reject };
}

async function openHome() {
    const view = render(<MemoryRouter><Home /></MemoryRouter>);
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(20));
    return view;
}

describe('Home automatic older activity', () => {
    beforeEach(() => {
        state.dialogs = dialogs(0, 30);
        state.reviews = reviews(30);
        state.olderPage.mockReset();
        observers = [];
        vi.stubGlobal('IntersectionObserver', class {
            observe = vi.fn();
            disconnect = vi.fn();
            constructor(callback: IntersectionObserverCallback) {
                observers.push({ callback, observer: this as unknown as IntersectionObserver });
            }
        });
    });

    afterEach(() => vi.unstubAllGlobals());

    it('reveals ready posts, prefetches once, spins during a slow page, and reaches the first post without clicks', async () => {
        const page = deferredPage();
        await openHome();
        expect(state.olderPage).not.toHaveBeenCalled();
        expect(screen.queryByRole('button', { name: 'Load more activity' })).not.toBeInTheDocument();

        intersect();
        await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(60));
        expect(state.olderPage).toHaveBeenCalledOnce();
        expect(state.olderPage).toHaveBeenCalledWith(
            { id: 'dialog-29', createdAt: state.dialogs[29].createdAt },
            { id: 'review-29', createdAt: state.reviews[29].createdAt },
        );
        expect(screen.getByRole('status', { name: 'Loading older activity' })).toBeVisible();
        intersect();
        expect(state.olderPage).toHaveBeenCalledOnce();

        await act(async () => page.resolve({ dialogs: dialogs(30, 10), reviews: [], hasMoreDialogs: false, hasMoreReviews: false }));
        await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(70));
        expect(screen.getByText('You’ve reached the first post.')).toBeVisible();
        expect(screen.queryByRole('status', { name: 'Loading older activity' })).not.toBeInTheDocument();

        // A fresh live snapshot must not restart an exhausted archive.
        act(() => { state.onDialogs(state.dialogs); state.onReviews(state.reviews); });
        expect(screen.getAllByRole('article')).toHaveLength(70);
        expect(state.olderPage).toHaveBeenCalledOnce();
        expect(screen.getByText('You’ve reached the first post.')).toBeVisible();
    });

    it('keeps live edits made while an older page is arriving', async () => {
        const page = deferredPage();
        await openHome();
        intersect();
        await waitFor(() => expect(state.olderPage).toHaveBeenCalledOnce());
        act(() => state.onDialogs(state.dialogs.map(post => post.id === 'dialog-0' ? { ...post, text: 'Edited during pagination' } : post)));
        await act(async () => page.resolve({ dialogs: dialogs(30, 1), reviews: [], hasMoreDialogs: false, hasMoreReviews: false }));
        expect(screen.getByTestId('dialog-0')).toHaveTextContent('Edited during pagination');
        expect(await screen.findByTestId('dialog-30')).toBeVisible();
    });

    it('keeps an error from causing automatic request loops and allows retrying', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const page = deferredPage();
        await openHome();
        intersect();
        await waitFor(() => expect(state.olderPage).toHaveBeenCalledOnce());
        await act(async () => page.reject(new Error('Temporary connection failure')));
        expect(screen.getByText('Couldn’t load older posts.')).toBeVisible();
        intersect(false);
        intersect();
        expect(state.olderPage).toHaveBeenCalledOnce();

        state.olderPage.mockResolvedValueOnce({ dialogs: dialogs(30, 1), reviews: [], hasMoreDialogs: false, hasMoreReviews: false });
        fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
        expect(await screen.findByTestId('dialog-30')).toBeVisible();
        expect(state.olderPage).toHaveBeenCalledTimes(2);
    });

    it('continues the remaining collection from its cursor after the other runs out', async () => {
        const page = deferredPage();
        await openHome();
        intersect();
        await waitFor(() => expect(state.olderPage).toHaveBeenCalledOnce());
        const reviewPage = reviews(60).slice(30);
        const nextPage = deferredPage();
        await act(async () => page.resolve({ dialogs: [], reviews: reviewPage, hasMoreDialogs: false, hasMoreReviews: true }));
        await waitFor(() => expect(state.olderPage).toHaveBeenCalledTimes(2));
        expect(state.olderPage).toHaveBeenLastCalledWith(null, { id: 'review-59', createdAt: reviewPage.at(-1)!.createdAt });
        await act(async () => nextPage.resolve({ dialogs: [], reviews: [], hasMoreDialogs: false, hasMoreReviews: false }));
        expect(screen.getByText('You’ve reached the first post.')).toBeVisible();
    });
});
