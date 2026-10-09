import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ReviewDetail } from '../components/ReviewDetail';
import type { Review } from '../types';
import appStyles from '../src/index.css?raw';

const dbMocks = vi.hoisted(() => ({
    currentUser: {
        id: 'viewer-1',
        username: 'viewer',
        displayName: 'Viewer',
        profileImageUrl: 'viewer.jpg',
    },
    getComments: vi.fn(),
    subscribeToComments: vi.fn(() => vi.fn()),
    subscribeToConversationPost: vi.fn(() => vi.fn()),
    getUserStats: vi.fn(),
    getUserByUsername: vi.fn(),
    toggleReviewLike: vi.fn(),
    toggleReviewRepost: vi.fn(),
    toggleCommentLike: vi.fn(),
    updateComment: vi.fn(),
    deleteComment: vi.fn(),
    addComment: vi.fn(),
}));

vi.mock('react-router-dom', async (importOriginal) => ({
    ...(await importOriginal<typeof import('react-router-dom')>()),
    useNavigate: () => vi.fn(),
}));

vi.mock('../mockDb', () => ({
    DEFAULT_AVATAR: 'default-avatar.jpg',
    mockDb: dbMocks,
}));

const shortReview: Review = {
    id: 'review-lucy',
    movieId: 'movie-lucy',
    movieTitle: 'Lucy',
    moviePoster: 'lucy-poster.jpg',
    movieBackdrop: 'lucy-backdrop.jpg',
    movieYear: 2014,
    mediaType: 'movie',
    rating: 3,
    userId: 'author-1',
    userDisplayName: 'Harry Ghai',
    userUsername: 'iamharryghai',
    userAvatar: 'harry.jpg',
    text: 'Worked wonders',
    createdAt: '2026-07-14T21:38:00.000Z',
    likes: 0,
    likedBy: [],
    comments: 0,
    reposts: 0,
    repostedBy: [],
};

describe('ReviewDetail standalone phone layout', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        dbMocks.getComments.mockResolvedValue([]);
        dbMocks.getUserStats.mockResolvedValue({ reviewsCount: 1 });
        dbMocks.getUserByUsername.mockResolvedValue(null);
    });

    it('lets a short page review fill the initial viewport through the safe-area conversation surface', async () => {
        const { container } = render(
            <ReviewDetail
                isOpen
                onClose={vi.fn()}
                review={shortReview}
                presentation="page"
            />,
        );

        expect(await screen.findByText('No replies yet')).toBeInTheDocument();

        const experience = container.querySelector<HTMLElement>('[data-review-presentation="page"]');
        const scrollRegion = container.querySelector<HTMLElement>('.review-detail-scroll-region');
        const canvas = container.querySelector<HTMLElement>('.review-detail-page-canvas');
        const article = container.querySelector<HTMLElement>('.review-detail-article');
        const conversation = screen.getByRole('region', { name: 'Conversation' });
        const emptyState = within(conversation).getByText('No replies yet').parentElement;

        expect(experience).not.toBeNull();
        expect(experience?.className).toContain('min-h-dvh');
        expect(experience?.className).not.toContain('h-[100dvh]');
        expect(scrollRegion).toContainElement(canvas);
        expect(scrollRegion?.className).not.toContain('overflow-y-auto');
        expect(canvas).toContainElement(article);
        expect(canvas?.className).not.toContain('pb-[calc(2rem+env(safe-area-inset-bottom))]');
        expect(article).toContainElement(screen.getByLabelText('Review actions'));
        expect(article).toContainElement(conversation);
        expect(within(conversation).getByRole('button', { name: /Join the conversation/i })).toBeInTheDocument();
        expect(emptyState).toHaveClass('review-conversation-empty');

        expect(appStyles).toContain('.review-detail-experience[data-review-presentation="page"] .review-detail-scroll-region');
        expect(appStyles).toContain('@media (max-width: 39.999rem)');
        expect(appStyles).toContain('padding-bottom: max(0.75rem, var(--safe-area-bottom));');
        expect(appStyles).toContain('min-height: 7.5rem;');
    });
});
