import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { VerificationBadge } from '../components/VerificationBadge';
import { GlassFeedCard } from '../components/GlassFeedCard';
import { ConversationThreadList } from '../components/ConversationThreadList';
import { MovieReviewsSection } from '../components/movie-details/MovieReviewsSection';
import { getVerificationBadgeType } from '../utils/verificationPolicy';
import type { Comment, Review } from '../types';

vi.mock('../mockDb', () => ({ mockDb: { createReport: vi.fn() } }));
vi.mock('../components/ReviewShareSheet', () => ({ ReviewShareSheet: () => null }));

const HARRY = '5kvpp31VZISnXojZQRFwzbcZvtp2';
const TEAM = 'fsvk8oEyojbDkvSWdM68LdNUGvA3';

describe('verification display policy', () => {
    it.each([
        [HARRY, 'iamharryghai'], [TEAM, 'teamfilmee'],
        [undefined, '@IAMHARRY GHAI'], [undefined, 'someoneelse'],
        ['someoneelse', 'iamharryghai'], ['someoneelse', 'teamfilmee'],
        ['toString', undefined], ['constructor', undefined],
        [TEAM, 'ordinaryauthor'], [HARRY, 'teamfilmee'],
    ])('resolves only approved account identities: %s / %s', (id, username) => {
        const expected = (id === HARRY && username === 'iamharryghai')
            || (id === TEAM && username === 'teamfilmee') ? 'blue' : undefined;
        expect(getVerificationBadgeType(id, username)).toBe(expected);
    });

    it('supports old approved author records without IDs and normalizes handles', () => {
        expect(getVerificationBadgeType(undefined, ' @IamHarryGhai ')).toBe('blue');
        expect(getVerificationBadgeType(null, '@TEAMFILMEE')).toBe('blue');
        expect(getVerificationBadgeType(HARRY)).toBe('blue');
        expect(getVerificationBadgeType()).toBeUndefined();
    });

    it('uses a stable, unique gradient and an accessible blue-only icon', () => {
        const view = render(<><VerificationBadge userId={HARRY} username="iamharryghai" /><VerificationBadge userId={TEAM} username="teamfilmee" /></>);
        const gradients = [...view.container.querySelectorAll('linearGradient')].map(node => node.id);
        expect(new Set(gradients).size).toBe(2);
        expect(screen.getAllByRole('img', { name: 'Verified account' })).toHaveLength(2);
        view.rerender(<><VerificationBadge userId={HARRY} username="iamharryghai" /><VerificationBadge userId={TEAM} username="teamfilmee" /></>);
        expect([...view.container.querySelectorAll('linearGradient')].map(node => node.id)).toEqual(gradients);
        expect([...view.container.querySelectorAll('stop')].map(node => node.getAttribute('stop-color')))
            .not.toContain('#FFD700');
    });
});

describe('verification across social views', () => {
    it.each(['bronze', 'silver', 'blue', 'gold'] as const)('hides stale %s verification on ordinary feed authors', badge => {
        render(<MemoryRouter><GlassFeedCard
            user={{ id: 'ordinary-author', name: 'Avery', username: 'avery', avatar: '', verificationBadge: badge }}
            content="A film worth discussing." timestamp="now" stats={{ likes: 0, comments: 0, retweets: 0 }}
        /></MemoryRouter>);
        expect(screen.queryByRole('img', { name: 'Verified account' })).not.toBeInTheDocument();
    });

    it.each(['default', 'home'] as const)('keeps the approved blue check in the %s feed layout', variant => {
        render(<MemoryRouter><GlassFeedCard
            variant={variant}
            user={{ id: TEAM, name: 'Team Filmee', username: 'teamfilmee', avatar: '', verificationBadge: 'gold' }}
            content="New on Filmee." timestamp="now" stats={{ likes: 0, comments: 0, retweets: 0 }}
        /></MemoryRouter>);
        expect(screen.getByRole('img', { name: 'Verified account' })).toBeInTheDocument();
    });

    it('shows checks only beside approved comments without badge metadata props', () => {
        const comment = (id: string, userId: string, username: string): Comment => ({
            id, userId, username, user: username, dialogId: 'post', text: 'Nice film.',
            createdAt: '2026-10-11T12:00:00Z', likes: 0, likedBy: [],
        });
        render(<MemoryRouter><ConversationThreadList
            comments={[comment('ordinary', 'ordinary', 'avery'), comment('harry', HARRY, 'iamharryghai'), comment('team', TEAM, 'teamfilmee')]}
            expandedThreadIds={new Set()} onExpandedThreadIdsChange={vi.fn()}
            onReply={vi.fn()} onLike={vi.fn()} onEdit={vi.fn()} onDelete={vi.fn()}
        /></MemoryRouter>);
        expect(screen.getAllByRole('img', { name: 'Verified account' })).toHaveLength(2);
        expect(document.querySelector('#comment-ordinary [aria-label="Verified account"]')).toBeNull();
    });

    it('keeps movie-review checks attached to the original author, never the reposter', () => {
        const base: Review = {
            id: 'review', movieId: '42', movieTitle: 'Filmee film', moviePoster: '', rating: 4,
            userId: TEAM, userUsername: 'avery', userDisplayName: 'Avery', userVerificationBadge: 'blue',
            text: 'Cinema.', createdAt: '2026-10-11T12:00:00Z', likes: 0, likedBy: [], comments: 0, reposts: 0, repostedBy: [],
            isRetweet: true, originalId: 'original', originalAuthorId: 'ordinary', retweetedByUserId: TEAM,
        };
        const view = render(<MovieReviewsSection reviews={[base]} />);
        expect(screen.queryByRole('img', { name: 'Verified account' })).not.toBeInTheDocument();
        view.rerender(<MovieReviewsSection reviews={[{ ...base, userId: 'reposter', originalAuthorId: HARRY, userUsername: 'iamharryghai' }]} />);
        expect(screen.getByRole('img', { name: 'Verified account' })).toBeInTheDocument();
    });
});
