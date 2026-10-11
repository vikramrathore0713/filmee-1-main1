import React from 'react';
import { act, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { HomeFeedPost } from '../components/HomeFeedPost';
import type { FeedItem } from '../types';

const { renderPost, reviewLike } = vi.hoisted(() => ({ renderPost: vi.fn(), reviewLike: vi.fn() }));
vi.mock('../components/GlassFeedCard', () => ({ GlassFeedCard: (props: unknown) => { renderPost(props); return null; } }));
vi.mock('../mockDb', () => ({ mockDb: { toggleReviewLike: reviewLike } }));

const item: FeedItem = {
    type: 'review_real', id: 'review-1', payload: {
        id: 'review-1', userId: 'author', userDisplayName: 'Avery', userUsername: 'avery',
        text: 'Peak cinema.', movieId: '42', movieTitle: 'The Last Horizon',
        moviePoster: 'poster.jpg', movieYear: 2026, rating: 4,
        createdAt: '2026-09-25T12:00:00.000Z', likes: 7, likedBy: [], repostedBy: [],
    },
};

describe('HomeFeedPost rendering', () => {
    beforeEach(() => { renderPost.mockClear(); reviewLike.mockClear(); });

    it('skips unrelated parent updates and identical recreated snapshot records', () => {
        const onAction = vi.fn();
        const view = render(<MemoryRouter><HomeFeedPost item={item} viewerId="viewer" onAction={onAction} /></MemoryRouter>);
        expect(renderPost).toHaveBeenCalledOnce();
        view.rerender(<MemoryRouter><HomeFeedPost item={{ ...item, payload: { ...item.payload, likedBy: [], repostedBy: [] } }} viewerId="viewer" onAction={onAction} /></MemoryRouter>);
        expect(renderPost).toHaveBeenCalledOnce();
    });

    it('renders changes to engagement, edited content, and viewer state', () => {
        const onAction = vi.fn();
        const view = render(<MemoryRouter><HomeFeedPost item={item} viewerId="viewer" onAction={onAction} /></MemoryRouter>);
        const changed = { ...item, payload: { ...item.payload, likes: 8, likedBy: ['viewer'] } };
        view.rerender(<MemoryRouter><HomeFeedPost item={changed} viewerId="viewer" onAction={onAction} /></MemoryRouter>);
        expect(renderPost).toHaveBeenLastCalledWith(expect.objectContaining({ isLiked: true, stats: expect.objectContaining({ likes: 8 }) }));
        view.rerender(<MemoryRouter><HomeFeedPost item={{ ...changed, payload: { ...changed.payload, text: 'An edited opinion.' } }} viewerId="viewer" onAction={onAction} /></MemoryRouter>);
        expect(renderPost).toHaveBeenLastCalledWith(expect.objectContaining({ content: 'An edited opinion.' }));
        view.rerender(<MemoryRouter><HomeFeedPost item={changed} viewerId="someone-else" onAction={onAction} /></MemoryRouter>);
        expect(renderPost).toHaveBeenLastCalledWith(expect.objectContaining({ isLiked: false }));
    });

    it('keeps review replies and repost likes attached to the canonical review', () => {
        const onAction = vi.fn();
        render(<MemoryRouter><HomeFeedPost item={{ ...item, payload: { ...item.payload, isRetweet: true, originalId: 'original-review' } }} viewerId="viewer" onAction={onAction} /></MemoryRouter>);
        const props = renderPost.mock.calls[0][0];
        props.onComment();
        props.onLike();
        expect(reviewLike).toHaveBeenCalledWith('original-review');
        expect(onAction).toHaveBeenCalledWith(expect.objectContaining({ type: 'replyReview', post: expect.objectContaining({ originalId: 'original-review' }) }));
        expect(props.onEdit).toBeUndefined();
        expect(props.onDelete).toBeUndefined();
    });
});

describe('HomeFeedPost author actions', () => {
    beforeEach(() => { renderPost.mockClear(); reviewLike.mockClear(); });

    const dialogItem: FeedItem = {
        type: 'dialog', id: 'dialog-1', payload: {
            id: 'dialog-1', userId: 'author', user: 'Avery', username: 'avery',
            text: 'What a film.', createdAt: '2026-09-25T12:00:00.000Z',
        },
    };

    function CurrentPath() { return <output aria-label="Profile destination">{useLocation().pathname}</output>; }

    for (const [kind, original] of [['review', item], ['dialog', dialogItem]] as const) {
        it(`opens a ${kind} author by permanent ID even when its saved handle is stale`, async () => {
            render(<MemoryRouter><HomeFeedPost item={original} onAction={vi.fn()} /><CurrentPath /></MemoryRouter>);
            await act(async () => renderPost.mock.calls.at(-1)![0].onUserClick());
            expect(screen.getByLabelText('Profile destination')).toHaveTextContent('/user/author');
        });

        it(`opens the original author rather than the document owner for a ${kind} repost`, async () => {
            const repost = { ...original, payload: { ...original.payload, isRetweet: true,
                userId: 'reposter', originalAuthorId: 'original-author', retweetedByUserId: 'reposter' } };
            render(<MemoryRouter><HomeFeedPost item={repost} onAction={vi.fn()} /><CurrentPath /></MemoryRouter>);
            await act(async () => renderPost.mock.calls.at(-1)![0].onUserClick());
            expect(screen.getByLabelText('Profile destination')).toHaveTextContent('/user/original-author');
        });

        it(`preserves handle links for a legacy ${kind} without an account ID`, async () => {
            const legacy = { ...original, payload: { ...original.payload, userId: undefined } };
            render(<MemoryRouter><HomeFeedPost item={legacy} onAction={vi.fn()} /><CurrentPath /></MemoryRouter>);
            await act(async () => renderPost.mock.calls.at(-1)![0].onUserClick());
            expect(screen.getByLabelText('Profile destination')).toHaveTextContent('/profile/avery');
        });
    }

    function renderActions(post: FeedItem, viewerId: string, viewerUsername: string) {
        const onAction = vi.fn();
        render(<MemoryRouter><HomeFeedPost item={post} viewerId={viewerId} viewerUsername={viewerUsername} onAction={onAction} /></MemoryRouter>);
        return { onAction, props: renderPost.mock.calls.at(-1)![0] };
    }

    for (const [kind, original] of [['review', item], ['dialog', dialogItem]] as const) {
        it(`lets the ${kind} author edit and delete the original through another person's repost`, () => {
            const repost: FeedItem = { ...original, id: 'repost-1', payload: {
                ...original.payload, id: 'repost-1', isRetweet: true, originalId: original.id,
                userId: 'reposter', originalAuthorId: 'author', retweetedByUserId: 'reposter',
                retweetedBy: 'Taylor', retweetedByUsername: 'taylor',
            } };
            const { onAction, props } = renderActions(repost, 'author', 'avery');
            expect(props.retweetedBy).toBe('Taylor');
            props.onEdit();
            props.onDelete();
            const post = expect.objectContaining({ id: original.id, userId: 'author', originalId: original.id });
            expect(onAction).toHaveBeenNthCalledWith(1, { type: kind === 'review' ? 'editReview' : 'editDialog', post });
            expect(onAction).toHaveBeenNthCalledWith(2, { type: kind === 'review' ? 'deleteReview' : 'deleteDialog', post });
        });

        it(`does not give the reposter author actions on someone else's ${kind}`, () => {
            const repost: FeedItem = { ...original, id: 'repost-1', payload: {
                ...original.payload, id: 'repost-1', isRetweet: true, originalId: original.id,
                userId: 'reposter', originalAuthorId: 'author', retweetedByUserId: 'reposter',
                retweetedBy: 'Taylor', retweetedByUsername: 'taylor',
            } };
            const { props } = renderActions(repost, 'reposter', 'taylor');
            expect(props.retweetedBy).toBe('You');
            expect(props.onEdit).toBeUndefined();
            expect(props.onDelete).toBeUndefined();
        });

        it(`supports direct ${kind} author actions and rejects a matching username with a different user ID`, () => {
            const { onAction, props } = renderActions(original, 'author', 'avery');
            props.onDelete();
            expect(onAction).toHaveBeenCalledWith({ type: kind === 'review' ? 'deleteReview' : 'deleteDialog', post: original.payload });
            const stranger = renderActions(original, 'someone-else', 'avery').props;
            expect(stranger.onEdit).toBeUndefined();
            expect(stranger.onDelete).toBeUndefined();
        });

        it(`supports legacy ${kind} authors without user IDs, including hydrated reposts`, () => {
            const legacy: FeedItem = { ...original, payload: { ...original.payload, userId: undefined } };
            const { props: direct } = renderActions(legacy, 'author', 'avery');
            expect(direct.onDelete).toEqual(expect.any(Function));
            const repost: FeedItem = { ...legacy, id: 'legacy-repost', payload: {
                ...legacy.payload, id: 'legacy-repost', isRetweet: true, originalId: original.id,
                retweetedByUserId: 'reposter', retweetedByUsername: 'taylor',
            } };
            const { onAction, props } = renderActions(repost, 'author', 'avery');
            props.onDelete();
            expect(onAction).toHaveBeenCalledWith({ type: kind === 'review' ? 'deleteReview' : 'deleteDialog', post: expect.objectContaining({ id: original.id }) });
            expect(renderActions(repost, 'reposter', 'taylor').props.onDelete).toBeUndefined();
        });
    }

    it('does not mistake an ambiguous old repost document owner for the original author', () => {
        const ambiguous: FeedItem = { ...item, id: 'old-repost', payload: {
            ...item.payload, id: 'old-repost', userId: 'reposter', isRetweet: true,
            originalId: item.id, retweetedByUsername: 'taylor',
        } };
        const { props } = renderActions(ambiguous, 'reposter', 'taylor');
        expect(props.onEdit).toBeUndefined();
        expect(props.onDelete).toBeUndefined();
    });

    for (const [kind, original] of [['review', item], ['dialog', dialogItem]] as const) {
        it(`lets teamfilmee delete another author's ${kind} through a repost without offering edit`, () => {
            const repost: FeedItem = { ...original, id: 'copy', payload: {
                ...original.payload, id: 'copy', isRetweet: true, originalId: original.id,
                originalAuthorId: 'author', retweetedByUserId: 'another-reposter',
            } };
            const { onAction, props } = renderActions(repost, 'fsvk8oEyojbDkvSWdM68LdNUGvA3', 'teamfilmee');
            expect(props.onEdit).toBeUndefined();
            props.onDelete();
            expect(onAction).toHaveBeenCalledWith({ type: kind === 'review' ? 'deleteReview' : 'deleteDialog',
                post: expect.objectContaining({ id: original.id }) });
        });
    }

    it('keeps prediction reposts deleteable by their author without offering edit', () => {
        const prediction: FeedItem = { ...dialogItem, id: 'prediction-repost', payload: {
            ...dialogItem.payload, id: 'prediction-repost', isRetweet: true, originalId: dialogItem.id,
            originalAuthorId: 'author', retweetedByUserId: 'reposter', isPrediction: true,
        } };
        const { onAction, props } = renderActions(prediction, 'author', 'avery');
        expect(props.onEdit).toBeUndefined();
        props.onDelete();
        expect(onAction).toHaveBeenCalledWith({ type: 'deleteDialog', post: expect.objectContaining({ id: dialogItem.id }) });
    });

    it('offers no author actions to guests or for a repost missing its original target', () => {
        const { props: guest } = renderActions(item, '', 'avery');
        expect(guest.onDelete).toBeUndefined();
        const orphan = { ...item, payload: { ...item.payload, isRetweet: true, originalAuthorId: 'author' } };
        const { props } = renderActions(orphan, 'author', 'avery');
        expect(props.onEdit).toBeUndefined();
        expect(props.onDelete).toBeUndefined();
    });
});
