import React from 'react';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Dialog, Review } from '../types';
import ProfilePage from '../pages/Profile';
import { mockDb } from '../mockDb';
import { publishRepostActivity } from '../utils/postActivityEvents';

const { viewer, activity } = vi.hoisted(() => ({
    viewer: { id: 'member', username: 'member', displayName: 'Film fan', isProfileSetup: true },
    activity: {
        dialogs: [] as Dialog[], reviews: [] as Review[],
        dialogListeners: new Set<(posts: Dialog[]) => void>(),
        reviewListeners: new Set<(posts: Review[]) => void>(),
    },
}));

vi.mock('../mockDb', () => ({
    DEFAULT_AVATAR: '/avatar.png', TMDB_IMAGE_BASE: '', TMDB_BACKDROP_BASE: '',
    mockDb: {
        currentUser: viewer, getMe: async () => viewer,
        getBadgeEligibleReviewCount: vi.fn(async () => 1),
        getUserDialogs: async () => activity.dialogs,
        subscribeToUserDialogs: (_id: string, _username: string, callback: (posts: Dialog[]) => void) => {
            activity.dialogListeners.add(callback); callback(activity.dialogs);
            return () => activity.dialogListeners.delete(callback);
        },
        subscribeToUserReviews: (_id: string, callback: (posts: Review[]) => void) => {
            activity.reviewListeners.add(callback); callback(activity.reviews);
            return () => activity.reviewListeners.delete(callback);
        },
        subscribeToUserStats: (_name: string, _id: string, callback: (value: unknown) => void) => {
            callback({ dialogsCount: 1, reviewsCount: 1, watchedCount: 0, watchlistCount: 0, followersCount: 0, isPartial: false });
            return () => {};
        },
        subscribeToFollowers: (_id: string, callback: (...value: unknown[]) => void) => { callback(0, [], true); return () => {}; },
        getUserMovieInterests: async () => [], getUserPredictions: async () => [],
        toggleDialogRepost: vi.fn(), toggleReviewRepost: vi.fn(),
    },
}));
vi.mock('../components/ProfileSettingsModal', () => ({ ProfileSettingsModal: () => null }));
vi.mock('../components/ComposeDialog', () => ({ ComposeDialog: () => null }));
vi.mock('../components/TweetDetail', () => ({ TweetDetail: () => null }));

const original = (collection: 'dialogs' | 'reviews', own: boolean) => ({
    id: 'original', userId: own ? viewer.id : 'other',
    user: own ? viewer.displayName : 'Other fan', username: own ? viewer.username : 'other',
    userDisplayName: own ? viewer.displayName : 'Other fan', userUsername: own ? viewer.username : 'other',
    movieId: 'film', movieTitle: 'A film', moviePoster: '', rating: 4,
    text: `${own ? 'My' : 'Their'} ${collection}`, createdAt: '2026-10-01T00:00:00.000Z',
    reposts: 1, repostedBy: [viewer.id], likes: 0, comments: 0,
});
const publish = (collection: 'dialogs' | 'reviews') => {
    if (collection === 'dialogs') activity.dialogListeners.forEach(callback => callback(activity.dialogs));
    else activity.reviewListeners.forEach(callback => callback(activity.reviews));
};
const undo = (collection: 'dialogs' | 'reviews') => {
    activity[collection] = activity[collection].filter(post => !post.isRetweet)
        .map(post => ({ ...post, reposts: 0, repostedBy: [] })) as Dialog[] & Review[];
    publish(collection);
};
const seed = (collection: 'dialogs' | 'reviews', own: boolean) => {
    const post = original(collection, own);
    const copy = { ...post, id: 'original_member', isRetweet: true, originalId: post.id,
        retweetedByUserId: viewer.id, retweetedByUsername: viewer.username, createdAt: '2026-10-02T00:00:00.000Z' };
    activity[collection] = [...(own ? [post] : []), copy] as unknown as Dialog[] & Review[];
};
const renderProfile = () => render(<MemoryRouter initialEntries={['/profile']}><ProfilePage /></MemoryRouter>);

beforeEach(() => {
    activity.dialogs = []; activity.reviews = [];
    activity.dialogListeners.clear(); activity.reviewListeners.clear();
    vi.mocked(mockDb.toggleDialogRepost).mockReset();
    vi.mocked(mockDb.toggleReviewRepost).mockReset();
});

describe.each(['dialogs', 'reviews'] as const)('profile %s reposts', collection => {
    it('removes a Home Undo immediately even while Activity receives an older snapshot', async () => {
        const post = { ...original(collection, false), id: 'slow-original', text: 'Slow repost' };
        const copy = { ...post, id: 'slow-original_member', userId: viewer.id, isRetweet: true,
            originalId: post.id, retweetedByUserId: viewer.id, retweetedByUsername: viewer.username,
            createdAt: '2026-10-02T00:00:00.000Z' };
        activity[collection] = [copy] as unknown as Dialog[] & Review[];
        renderProfile();
        expect(await screen.findByText('Slow repost')).toBeVisible();

        await act(async () => publishRepostActivity({
            collection, userId: viewer.id, username: viewer.username, originalId: post.id,
            enabled: false, changedAt: '2026-10-06T12:00:00.000Z', repostedBy: [], repost: null,
        }));
        expect(screen.queryByText('Slow repost')).not.toBeInTheDocument();

        // A delayed cached response from Profile's existing subscription must
        // not restore the copy while the server snapshot is catching up.
        await act(async () => publish(collection));
        expect(screen.queryByText('Slow repost')).not.toBeInTheDocument();
    });

    it.each([true, false])('Undo removes the activity copy for own=%s without reloading the profile', async own => {
        seed(collection, own);
        const toggle = collection === 'dialogs' ? mockDb.toggleDialogRepost : mockDb.toggleReviewRepost;
        vi.mocked(toggle).mockImplementation(async () => undo(collection));
        const user = userEvent.setup();
        renderProfile();
        const cards = await screen.findAllByRole('article');
        expect(cards).toHaveLength(own ? 2 : 1);
        const badgeCalls = vi.mocked(mockDb.getBadgeEligibleReviewCount).mock.calls.length;
        // Also cover Undo on the own original while its separate repost is visible.
        const card = cards[own ? 1 : 0];
        await user.click(within(card).getByRole('button', { name: 'Remove repost. 1 reposts' }));
        await user.click(within(card).getByRole('menuitem', { name: 'Undo repost' }));
        await waitFor(() => expect(screen.queryAllByRole('article')).toHaveLength(own ? 1 : 0));
        expect(toggle).toHaveBeenCalledExactlyOnceWith(collection === 'dialogs' && !own ? 'original_member' : 'original', false);
        expect(mockDb.getBadgeEligibleReviewCount).toHaveBeenCalledTimes(badgeCalls);
        if (own) {
            expect(screen.getByText(`My ${collection}`)).toBeVisible();
            expect(screen.getByRole('button', { name: 'Repost. 0 reposts' })).toHaveAttribute('aria-pressed', 'false');
        }
    });

    it('hides the repost before its write finishes, even if Activity still has the old snapshot', async () => {
        seed(collection, false);
        let completeWrite!: () => void;
        const toggle = collection === 'dialogs' ? mockDb.toggleDialogRepost : mockDb.toggleReviewRepost;
        vi.mocked(toggle).mockImplementation(() => new Promise<void>(resolve => {
            completeWrite = () => { undo(collection); resolve(); };
        }));
        const user = userEvent.setup();
        renderProfile();
        const card = await screen.findByRole('article');
        await user.click(within(card).getByRole('button', { name: 'Remove repost. 1 reposts' }));
        await user.click(within(card).getByRole('menuitem', { name: 'Undo repost' }));
        expect(screen.queryByRole('article')).not.toBeInTheDocument();
        await act(async () => publish(collection));
        expect(screen.queryByRole('article')).not.toBeInTheDocument();
        await act(async () => completeWrite());
        expect(screen.queryByRole('article')).not.toBeInTheDocument();
    });

    it('reflects Undo performed elsewhere while the profile stays mounted', async () => {
        seed(collection, false);
        renderProfile();
        await screen.findByText(`Their ${collection}`);
        await act(async () => undo(collection));
        expect(screen.queryByText(`Their ${collection}`)).not.toBeInTheDocument();
    });

    it('restores a failed optimistic Undo and allows retry', async () => {
        seed(collection, false);
        const toggle = collection === 'dialogs' ? mockDb.toggleDialogRepost : mockDb.toggleReviewRepost;
        let failWrite!: () => void;
        vi.mocked(toggle).mockImplementationOnce(() => new Promise<void>((_resolve, reject) => {
            failWrite = () => reject(new Error('offline'));
        })).mockImplementationOnce(async () => undo(collection));
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const user = userEvent.setup();
        renderProfile();
        const card = await screen.findByRole('article');
        await user.click(within(card).getByRole('button', { name: 'Remove repost. 1 reposts' }));
        await user.click(within(card).getByRole('menuitem', { name: 'Undo repost' }));
        expect(screen.queryByRole('article')).not.toBeInTheDocument();
        await act(async () => failWrite());
        expect(screen.getByRole('alert')).toHaveTextContent("Couldn't update repost");
        const restoredCard = await screen.findByRole('article');
        await user.click(within(restoredCard).getByRole('button', { name: 'Remove repost. 1 reposts' }));
        await user.click(within(restoredCard).getByRole('menuitem', { name: 'Undo repost' }));
        await waitFor(() => expect(screen.queryByRole('article')).not.toBeInTheDocument());
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
        expect(toggle).toHaveBeenCalledTimes(2);
    });
});
