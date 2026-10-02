import React from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { Review } from '../types';
import ProfilePage from '../pages/Profile';
import { mockDb } from '../mockDb';

const { viewer, reviews } = vi.hoisted(() => {
    const viewer = { id: 'member', username: 'member', displayName: 'Film fan', email: 'member@example.test', isProfileSetup: true };
    const reviews = Array.from({ length: 43 }, (_, index) => ({
        id: `review-${index}`, userId: viewer.id, userDisplayName: viewer.displayName, userUsername: viewer.username,
        movieId: `${index}`, movieTitle: `Film ${index}`, moviePoster: '', text: `Review ${index}`,
        createdAt: '2026-10-01T00:00:00.000Z', rating: 4, likes: 0, likedBy: [], comments: 0, reposts: 0, repostedBy: [],
    }));
    return { viewer, reviews };
});

vi.mock('../mockDb', () => ({
    DEFAULT_AVATAR: '/avatar.png', TMDB_IMAGE_BASE: '', TMDB_BACKDROP_BASE: '',
    mockDb: {
        currentUser: viewer, getMe: async () => viewer, getUserDialogs: async () => [],
        getUser: vi.fn(async () => ({ ...viewer, username: 'new-handle', displayName: 'Renamed Film fan' })),
        getUserByUsername: vi.fn(async () => null),
        getBadgeEligibleReviewCount: async () => reviews.length,
        subscribeToUserReviews: (_id: string, callback: (value: Review[]) => void) => { callback(reviews); return () => {}; },
        subscribeToUserStats: (_username: string, _id: string, callback: (value: unknown) => void) => {
            callback({ dialogsCount: 0, reviewsCount: reviews.length, watchedCount: 1, watchlistCount: 0, followersCount: 0, isPartial: false });
            return () => {};
        },
        subscribeToFollowers: (_id: string, callback: (...value: unknown[]) => void) => { callback(0, [], true); return () => {}; },
        getUserMoviesByUserId: async () => [{ id: 'watched', movieId: 'film', movie: { id: 'film', title: 'Saved watched film', media_type: 'movie' } }],
        subscribeToUserMovies: (_id: string, _status: string, callback: (value: unknown[]) => void) => {
            callback([{ id: 'watched', movieId: 'film', movie: { id: 'film', title: 'Saved watched film', media_type: 'movie' } }]);
            return () => {};
        },
        getUserPredictions: async () => [],
    },
}));
vi.mock('../components/GlassFeedCard', () => ({ GlassFeedCard: ({ content }: { content: string }) => <article>{content}</article> }));
vi.mock('../components/ProfileSettingsModal', () => ({ ProfileSettingsModal: () => null }));
vi.mock('../components/ComposeDialog', () => ({ ComposeDialog: () => null }));

const renderProfile = () => render(<MemoryRouter initialEntries={['/profile']}><ProfilePage /></MemoryRouter>);

describe('profile navigation memory', () => {
    it('restores the selected library tab when the page remounts', async () => {
        const user = userEvent.setup();
        const profile = renderProfile();
        await user.click(await screen.findByRole('tab', { name: 'Watched, 1' }));
        await waitFor(() => expect(screen.getByRole('button', { name: 'Open Saved watched film' })).toBeVisible());
        profile.unmount();
        renderProfile();
        expect(await screen.findByRole('tab', { name: 'Watched, 1' })).toHaveAttribute('aria-selected', 'true');
        await waitFor(() => expect(screen.getByRole('button', { name: 'Open Saved watched film' })).toBeVisible());
    });

    it('keeps the loaded activity depth after profile data resolves on return', async () => {
        let loadNext!: () => void;
        vi.stubGlobal('IntersectionObserver', class {
            constructor(callback: IntersectionObserverCallback) {
                loadNext = () => callback([{ isIntersecting: true } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
            }
            observe() {}
            disconnect() {}
        });
        const profile = renderProfile();
        await screen.findByText('Review 0');
        expect(screen.getAllByRole('article')).toHaveLength(20);
        await act(async () => loadNext());
        await act(async () => loadNext());
        expect(screen.getAllByRole('article')).toHaveLength(43);
        profile.unmount();
        renderProfile();
        await screen.findByText('Review 42');
        expect(screen.getAllByRole('article')).toHaveLength(43);
        expect(screen.queryByRole('button', { name: 'Load more activity' })).not.toBeInTheDocument();
    });
});


it('opens a renamed account by permanent ID without querying the stale username', async () => {
    render(<MemoryRouter initialEntries={['/user/member']}><Routes>
        <Route path="/user/:userId" element={<ProfilePage />} />
    </Routes></MemoryRouter>);
    expect(await screen.findByText('@new-handle')).toBeVisible();
    expect(screen.getByText('Renamed Film fan')).toBeVisible();
    expect(mockDb.getUser).toHaveBeenCalledWith('member');
    expect(mockDb.getUserByUsername).not.toHaveBeenCalled();
});
