import React from 'react';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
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
        const view = render(<MemoryRouter><HomeFeedPost item={item} reviewCount={0} viewerId="viewer" onAction={onAction} /></MemoryRouter>);
        expect(renderPost).toHaveBeenCalledOnce();
        view.rerender(<MemoryRouter><HomeFeedPost item={{ ...item, payload: { ...item.payload, likedBy: [], repostedBy: [] } }} reviewCount={0} viewerId="viewer" onAction={onAction} /></MemoryRouter>);
        expect(renderPost).toHaveBeenCalledOnce();
    });

    it('renders changes to engagement, edited content, and viewer state', () => {
        const onAction = vi.fn();
        const view = render(<MemoryRouter><HomeFeedPost item={item} reviewCount={0} viewerId="viewer" onAction={onAction} /></MemoryRouter>);
        const changed = { ...item, payload: { ...item.payload, likes: 8, likedBy: ['viewer'] } };
        view.rerender(<MemoryRouter><HomeFeedPost item={changed} reviewCount={0} viewerId="viewer" onAction={onAction} /></MemoryRouter>);
        expect(renderPost).toHaveBeenLastCalledWith(expect.objectContaining({ isLiked: true, stats: expect.objectContaining({ likes: 8 }) }));
        view.rerender(<MemoryRouter><HomeFeedPost item={{ ...changed, payload: { ...changed.payload, text: 'An edited opinion.' } }} reviewCount={0} viewerId="viewer" onAction={onAction} /></MemoryRouter>);
        expect(renderPost).toHaveBeenLastCalledWith(expect.objectContaining({ content: 'An edited opinion.' }));
        view.rerender(<MemoryRouter><HomeFeedPost item={changed} reviewCount={0} viewerId="someone-else" onAction={onAction} /></MemoryRouter>);
        expect(renderPost).toHaveBeenLastCalledWith(expect.objectContaining({ isLiked: false }));
    });

    it('keeps review replies and repost likes attached to the canonical review', () => {
        const onAction = vi.fn();
        render(<MemoryRouter><HomeFeedPost item={{ ...item, payload: { ...item.payload, isRetweet: true, originalId: 'original-review' } }} reviewCount={0} viewerId="viewer" onAction={onAction} /></MemoryRouter>);
        const props = renderPost.mock.calls[0][0];
        props.onComment();
        props.onLike();
        expect(reviewLike).toHaveBeenCalledWith('original-review');
        expect(onAction).toHaveBeenCalledWith(expect.objectContaining({ type: 'replyReview', post: expect.objectContaining({ originalId: 'original-review' }) }));
        expect(props.onEdit).toBeUndefined();
        expect(props.onDelete).toBeUndefined();
    });
});
