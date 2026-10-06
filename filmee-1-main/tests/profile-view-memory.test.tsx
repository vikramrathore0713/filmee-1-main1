import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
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
        subscribeToUserDialogs: (_id: string, _username: string, callback: (value: unknown[]) => void) => { callback([]); return () => {}; },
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
        subscribeToUserMovieInterests: vi.fn((_id: string, callback: (value: unknown[]) => void) => {
            callback([]);
            return () => {};
        }),
        getUserPredictions: async () => [],
    },
}));
vi.mock('../components/GlassFeedCard', () => ({ GlassFeedCard: ({ content }: { content: string }) => <article>{content}</article> }));
vi.mock('../components/ProfileSettingsModal', () => ({ ProfileSettingsModal: () => null }));
vi.mock('../components/ComposeDialog', () => ({ ComposeDialog: () => null }));

const renderProfile = () => render(<MemoryRouter initialEntries={['/profile']}><ProfilePage /></MemoryRouter>);

it('updates interested movies while the profile remains mounted', async () => {
    let publish!: (interests: unknown[]) => void;
    vi.mocked(mockDb.subscribeToUserMovieInterests).mockImplementation((_id, callback) => {
        publish = callback as typeof publish;
        callback([]);
        return () => {};
    });
    renderProfile();
    await waitFor(() => expect(publish).toBeDefined());
    await act(async () => publish([{ id: 'member_future_interest', userId: 'member', movieId: 'future',
        status: 'interested', dateAdded: '2026-10-06T12:00:00.000Z',
        movie: { id: 'future', title: 'Future Film', release_date: '2999-10-15' } }]));
    expect(screen.getByRole('listitem', { name: /Open Future Film/ })).toBeVisible();
    await act(async () => publish([]));
    expect(screen.queryByRole('listitem', { name: /Open Future Film/ })).not.toBeInTheDocument();
});

it('keeps legacy television library entries on the TV route while handing off known title data', async () => {
    vi.spyOn(mockDb, 'subscribeToUserMovies').mockImplementation((_id, _status, publish) => {
        publish([{ id: 'saved-series', movieId: 'series', movie: {
            id: 'series', title: 'Saved series', poster: '/series.png', first_air_date: '2020-01-01',
        } }] as any, true);
        return () => {};
    });
    function Destination() {
        const { state } = useLocation();
        return <h1>{state.titleSeed.media_type}: {state.titleSeed.title}</h1>;
    }
    const user = userEvent.setup();
    render(<MemoryRouter initialEntries={['/profile']}><Routes>
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/tv/series" element={<Destination />} />
    </Routes></MemoryRouter>);
    await user.click(await screen.findByRole('tab', { name: 'Watched, 1' }));
    await user.click(await screen.findByRole('button', { name: 'Open Saved series' }));
    expect(await screen.findByRole('heading', { name: 'tv: Saved series' })).toBeVisible();
});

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

it('shows library loading until the snapshot arrives, then an honest empty state', async () => {
    let publish!: (movies: unknown[], loaded?: boolean) => void;
    vi.spyOn(mockDb, 'subscribeToUserMovies').mockImplementation((_id, _status, callback) => {
        publish = callback as typeof publish;
        publish([], false);
        return () => {};
    });
    const user = userEvent.setup();
    renderProfile();
    await user.click(await screen.findByRole('tab', { name: 'Watched, 1' }));
    expect(screen.getByRole('status', { name: 'Loading your movie library' })).toBeVisible();
    expect(screen.queryByText('No movies found.')).not.toBeInTheDocument();
    await act(async () => publish([], true));
    expect(screen.queryByRole('status', { name: 'Loading your movie library' })).not.toBeInTheDocument();
    expect(screen.getByText('No movies found.')).toBeVisible();
});

it('offers an in-place library retry after a subscription failure', async () => {
    let fail!: (error: Error) => void;
    const subscription = vi.spyOn(mockDb, 'subscribeToUserMovies').mockImplementation((_id, _status, callback, onError) => {
        callback([], false);
        fail = onError!;
        return () => {};
    });
    const user = userEvent.setup();
    renderProfile();
    await user.click(await screen.findByRole('tab', { name: 'Watchlist, 0' }));
    await act(async () => fail(new Error('offline')));
    expect(screen.getByText('Your movies could not be loaded.')).toBeVisible();
    subscription.mockImplementation((_id, _status, callback) => { callback([], true); return () => {}; });
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    await screen.findByText('No movies found.');
    expect(screen.queryByText('Your movies could not be loaded.')).not.toBeInTheDocument();
});

it('keeps a loaded library visible during reconnect and reuses it when a cached tab subscription is pending', async () => {
    let pending = false;
    const watched = [{ id:'watched', movieId:'film', movie:{id:'film', title:'Saved watched film', media_type:'movie'} }];
    const subscription = vi.spyOn(mockDb, 'subscribeToUserMovies').mockImplementation((_id, status, publish) => {
        if (status === 'watched' && !pending) publish(watched as any, true);
        else publish([], false);
        return () => {};
    });
    const user = userEvent.setup();
    renderProfile();
    await user.click(await screen.findByRole('tab', {name:'Watched, 1'}));
    const panel = screen.getByRole('tabpanel');
    const card = await screen.findByRole('button', {name:'Open Saved watched film'});
    pending = true;
    const calls = subscription.mock.calls.length;
    await act(async () => window.dispatchEvent(new Event('filmee:network-restored')));
    expect(subscription.mock.calls.length).toBeGreaterThan(calls);
    expect(screen.getByRole('button', {name:'Open Saved watched film'})).toBe(card);
    expect(screen.queryByRole('status', {name:'Loading your movie library'})).not.toBeInTheDocument();
    await user.click(screen.getByRole('tab', {name:'Watchlist, 0'}));
    expect(screen.getByRole('tabpanel')).toBe(panel);
    expect(screen.queryByRole('button', {name:'Open Saved watched film'})).not.toBeInTheDocument();
    expect(screen.getByRole('status', {name:'Loading your movie library'})).toBeVisible();
    await user.click(screen.getByRole('tab', {name:'Watched, 1'}));
    expect(screen.getByRole('button', {name:'Open Saved watched film'})).toBeVisible();
    expect(screen.queryByRole('status', {name:'Loading your movie library'})).not.toBeInTheDocument();
});

it('shows a retry when a public profile lookup fails instead of an endless loading screen', async () => {
    vi.spyOn(mockDb, 'getUser').mockRejectedValueOnce(new Error('offline'));
    const user = userEvent.setup();
    render(<MemoryRouter initialEntries={['/user/unknown']}><Routes>
        <Route path="/user/:userId" element={<ProfilePage />} />
    </Routes></MemoryRouter>);
    await screen.findByText('Profile could not be loaded.');
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    await screen.findByText('Renamed Film fan');
    expect(screen.queryByText('Profile could not be loaded.')).not.toBeInTheDocument();
});

it('bounds a stalled Activity subscription and retries without leaving the profile', async () => {
    vi.useFakeTimers();
    try {
        const subscription = vi.spyOn(mockDb, 'subscribeToUserReviews').mockImplementation(() => () => {});
        renderProfile();
        await act(async () => {});
        expect(screen.getByText('Loading activity...')).toBeInTheDocument();
        await act(async () => { await vi.advanceTimersByTimeAsync(12_000); });
        expect(screen.getByText('Activity is unavailable right now.')).toBeVisible();
        subscription.mockImplementation((_id, callback) => { callback(reviews); return () => {}; });
        fireEvent.click(screen.getByRole('button', { name: 'Retry activity' }));
        await act(async () => {});
        expect(screen.getByText('Review 0')).toBeInTheDocument();
        expect(screen.queryByText('Activity is unavailable right now.')).not.toBeInTheDocument();
    } finally { vi.useRealTimers(); }
});

it('reports a failed review list even when some dialogs are visible and recovers on retry', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(mockDb, 'subscribeToUserDialogs').mockImplementation((_id, _username, callback) => {
        callback([{ id: 'recent-dialog', text: 'My recent dialog', userId: viewer.id, username: viewer.username,
            createdAt: '2026-10-02T00:00:00.000Z' }] as any);
        return () => {};
    });
    const subscription = vi.spyOn(mockDb, 'subscribeToUserReviews').mockImplementation((_id, _callback, onError) => {
        onError?.(new Error('The query requires an index'));
        return () => {};
    });
    const user = userEvent.setup();
    renderProfile();
    expect(await screen.findByText('My recent dialog')).toBeVisible();
    expect(screen.getByText(/Some activity couldn't be loaded/)).toBeVisible();
    subscription.mockImplementation((_id, callback) => { callback(reviews); return () => {}; });
    await user.click(screen.getByRole('button', { name: 'Retry activity' }));
    expect(await screen.findByText('Review 0')).toBeInTheDocument();
    expect(screen.queryByText(/Some activity couldn't be loaded/)).not.toBeInTheDocument();
    expect(subscription.mock.calls.at(-1)![3]).toBe(viewer.username);
});
