import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { TweetDetail } from '../components/TweetDetail';
import type { Comment, Dialog } from '../types';

const dbMocks = vi.hoisted(() => ({
    currentUser: {
        id: 'viewer-1',
        username: 'viewer',
        displayName: 'Viewer',
        profileImageUrl: 'viewer.jpg',
    },
    getComments: vi.fn(),
    getUserStats: vi.fn(),
    getUserByUsername: vi.fn(),
    toggleDialogLike: vi.fn(),
    toggleDialogRepost: vi.fn(),
    toggleCommentLike: vi.fn(),
    updateComment: vi.fn(),
    deleteComment: vi.fn(),
    addComment: vi.fn(),
}));

vi.mock('../mockDb', () => ({
    DEFAULT_AVATAR: 'default-avatar.jpg',
    mockDb: dbMocks,
}));

const post: Dialog = {
    id: 'old-dialog-1',
    userId: 'author-1',
    user: 'Original Poster',
    username: 'original',
    userAvatar: 'original.jpg',
    text: 'An older discussion post',
    createdAt: '2025-01-01T12:00:00.000Z',
    likes: 2,
    likedBy: [],
    comments: 5,
    reposts: 1,
    repostedBy: [],
};

const comments: Comment[] = [
    { id: 'root', dialogId: post.id, user: 'Root User', username: 'root', text: 'First reply', createdAt: '2025-01-01T12:01:00.000Z', likes: 0 },
    { id: 'child-1', dialogId: post.id, parentId: 'root', user: 'Child One', username: 'child1', text: 'Second level', createdAt: '2025-01-01T12:02:00.000Z', likes: 0 },
    { id: 'child-2', dialogId: post.id, parentId: 'child-1', user: 'Child Two', username: 'child2', text: 'Third level', createdAt: '2025-01-01T12:03:00.000Z', likes: 0 },
    { id: 'child-3', dialogId: post.id, parentId: 'child-2', user: 'Child Three', username: 'child3', text: 'Fourth level', createdAt: '2025-01-01T12:04:00.000Z', likes: 0 },
    { id: 'other-root', dialogId: post.id, user: 'Other Root', username: 'other', text: 'Separate conversation', createdAt: '2025-01-01T12:05:00.000Z', likes: 0 },
];

describe('TweetDetail conversation layout', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        dbMocks.getComments.mockResolvedValue(comments);
        dbMocks.getUserStats.mockResolvedValue({ reviewsCount: 0 });
        dbMocks.getUserByUsername.mockResolvedValue(null);
    });

    it('uses the same flat parent-aware thread layout for older dialogs', async () => {
        const user = userEvent.setup();
        render(
            <MemoryRouter>
                <TweetDetail isOpen onClose={vi.fn()} tweet={post} />
            </MemoryRouter>,
        );

        expect(await screen.findByText('First reply')).toBeInTheDocument();
        expect(screen.getByText('Third level')).toBeInTheDocument();
        expect(screen.queryByText('Fourth level')).not.toBeInTheDocument();
        expect(screen.getByText('Separate conversation')).toBeInTheDocument();

        const rows = Array.from(document.querySelectorAll<HTMLElement>('.review-comment'));
        expect(rows.map((row) => row.getAttribute('data-reply-depth'))).toEqual(['0', '1', '2', '0']);
        expect(rows.map((row) => row.getBoundingClientRect().x)).toEqual(rows.map(() => rows[0].getBoundingClientRect().x));
        expect(document.querySelectorAll('.review-thread-group')).toHaveLength(2);
        expect(document.querySelector('[data-connects-to-next="true"]')).not.toBeNull();

        await user.click(screen.getByRole('button', { name: 'Show 1 more reply' }));
        expect(screen.getByRole('article', { name: 'Reply by Child Three' })).toHaveTextContent('Replying to @child2');
        expect(screen.getByRole('button', { name: 'Hide replies' })).toHaveAttribute('aria-expanded', 'true');
    });
});
