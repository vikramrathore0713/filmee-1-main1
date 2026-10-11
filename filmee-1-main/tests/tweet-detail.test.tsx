import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { StrictMode } from 'react';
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
    subscribeToComments: vi.fn(() => vi.fn()),
    subscribeToConversationPost: vi.fn(() => vi.fn()),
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
        dbMocks.toggleDialogLike.mockReset().mockResolvedValue(undefined);
    });

    it('loads Dialog replies without badge-only author metadata requests', async () => {
        render(<MemoryRouter><TweetDetail isOpen onClose={vi.fn()} tweet={post} /></MemoryRouter>);
        expect(await screen.findByText('First reply')).toBeInTheDocument();
        expect(dbMocks.getUserStats).not.toHaveBeenCalled();
        expect(dbMocks.getUserByUsername).not.toHaveBeenCalled();
    });

    it('keeps reposted dialogs on the original live thread and posts replies to the original', async () => {
        let receivePost!: (post: Dialog) => void;
        let receiveComments!: (comments: Comment[]) => void;
        dbMocks.subscribeToConversationPost.mockImplementationOnce((_type, _id, next) => { receivePost = next; return vi.fn(); });
        dbMocks.subscribeToComments.mockImplementationOnce((_id, next) => { receiveComments = next; return vi.fn(); });
        dbMocks.addComment.mockResolvedValueOnce({ ...comments[0], id: 'posted', text: 'Reply to original' });
        const repost = { ...post, id: 'repost-wrapper', isRetweet: true, originalId: post.id, text: 'Hydrated original text', likes: 2 };
        render(<MemoryRouter><TweetDetail isOpen onClose={vi.fn()} tweet={repost} /></MemoryRouter>);
        await waitFor(() => expect(receivePost).toBeTypeOf('function'));
        expect(dbMocks.getComments).toHaveBeenCalledWith(post.id);
        expect(dbMocks.subscribeToComments).toHaveBeenCalledWith(post.id, expect.any(Function), expect.any(Function));
        expect(dbMocks.subscribeToConversationPost).toHaveBeenCalledWith('dialog', post.id, expect.any(Function), expect.any(Function));
        act(() => { receivePost({ ...post, text: 'Fresh original text', likes: 4 }); receiveComments(comments); });
        expect(screen.getByText('Fresh original text')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Like. 4 likes' })).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Like. 4 likes' }));
        expect(dbMocks.toggleDialogLike).toHaveBeenCalledWith(post.id);
        const user = userEvent.setup();
        await user.click(screen.getByRole('button', { name: 'Reply. 5 comments' }));
        await user.type(screen.getByRole('textbox', { name: 'Reply text' }), 'Reply to original');
        await user.click(screen.getByRole('button', { name: 'Reply', exact: true }));
        await waitFor(() => expect(dbMocks.addComment).toHaveBeenCalledWith(post.id, 'Reply to original', undefined));
        act(() => receivePost({ ...post, text: 'Updated original', likes: 6, likedBy: ['viewer-1', 'other'] }));
        expect(screen.getByRole('button', { name: 'Unlike. 6 likes' })).toBeInTheDocument();
    });

    it('still loads replies after StrictMode restarts the initial effect', async () => {
        dbMocks.getComments.mockImplementationOnce(() => new Promise(() => {}));
        render(<StrictMode><MemoryRouter><TweetDetail isOpen onClose={vi.fn()} tweet={post} /></MemoryRouter></StrictMode>);
        expect(await screen.findByText('First reply')).toBeInTheDocument();
        expect(screen.queryByText('Replies could not be loaded')).not.toBeInTheDocument();
    });

    it('sends one like while pending, restores a rejected like, and allows retry', async () => {
        let failLike!: (error: Error) => void;
        dbMocks.toggleDialogLike.mockImplementationOnce(() => new Promise((_resolve, reject) => { failLike = reject; }));
        const toast = vi.fn();
        window.addEventListener('filmee:app-toast', toast);
        const user = userEvent.setup();
        render(<MemoryRouter><TweetDetail isOpen onClose={vi.fn()} tweet={post} /></MemoryRouter>);
        try {
            const like = await screen.findByRole('button', { name: 'Like. 2 likes' });
            await user.click(like);
            expect(dbMocks.toggleDialogLike).toHaveBeenCalledOnce();
            expect(like).toBeEnabled();
            expect(like).toHaveAttribute('aria-busy', 'true');
            expect(like).toHaveAttribute('aria-pressed', 'true');

            await act(async () => failLike(new Error('Temporary failure')));
            expect(like).toBeEnabled();
            expect(like).toHaveAttribute('aria-label', 'Like. 2 likes');
            expect(like).toHaveAttribute('aria-pressed', 'false');
            expect(toast.mock.calls[0][0].detail.message).toContain('Please try again');

            await user.click(like);
            await waitFor(() => expect(like).toBeEnabled());
            expect(dbMocks.toggleDialogLike).toHaveBeenCalledTimes(2);
            expect(like).toHaveAttribute('aria-label', 'Unlike. 3 likes');
        } finally {
            window.removeEventListener('filmee:app-toast', toast);
        }
    });

    it('does not let an old failed like roll back or unlock a different dialog', async () => {
        let failOld!: (error: Error) => void;
        let finishNew!: () => void;
        dbMocks.toggleDialogLike
            .mockImplementationOnce(() => new Promise((_resolve, reject) => { failOld = reject; }))
            .mockImplementationOnce(() => new Promise<void>(resolve => { finishNew = resolve; }));
        const user = userEvent.setup();
        const view = render(<MemoryRouter><TweetDetail isOpen onClose={vi.fn()} tweet={post} /></MemoryRouter>);
        await user.click(await screen.findByRole('button', { name: 'Like. 2 likes' }));
        const next = { ...post, id: 'next-dialog', likes: 10 };
        view.rerender(<MemoryRouter><TweetDetail isOpen onClose={vi.fn()} tweet={next} /></MemoryRouter>);
        const nextLike = await screen.findByRole('button', { name: 'Like. 10 likes' });
        await user.click(nextLike);
        await act(async () => failOld(new Error('Old request failed')));
        expect(nextLike).toBeEnabled();
        expect(nextLike).toHaveAttribute('aria-busy', 'true');
        expect(nextLike).toHaveAttribute('aria-label', 'Unlike. 11 likes');
        await act(async () => finishNew());
        expect(nextLike).toBeEnabled();
        expect(nextLike).toHaveAttribute('aria-pressed', 'true');
    });

    it('accepts rapid like/unlike taps while a dialog save is pending', async () => {
        const finishes: (() => void)[] = [];
        dbMocks.toggleDialogLike.mockImplementation(() => new Promise<void>(resolve => finishes.push(resolve)));
        render(<MemoryRouter><TweetDetail isOpen onClose={vi.fn()} tweet={post} /></MemoryRouter>);
        const like = await screen.findByRole('button', { name: 'Like. 2 likes' });
        for (let i = 0; i < 20; i++) {
            fireEvent.click(like);
            expect(like).toBeEnabled();
            expect(like).toHaveAttribute('aria-label', i % 2 === 0 ? 'Unlike. 3 likes' : 'Like. 2 likes');
        }
        expect(dbMocks.toggleDialogLike).toHaveBeenCalledTimes(1);
        await act(async () => finishes.shift()!());
        expect(dbMocks.toggleDialogLike).toHaveBeenCalledTimes(2);
        await act(async () => finishes.shift()!());
        expect(like).toHaveAttribute('aria-label', 'Like. 2 likes');
        expect(like).toHaveAttribute('aria-busy', 'false');
    });

    it('ignores replies from a previously opened dialog', async () => {
        let finishOld!: (comments: Comment[]) => void;
        dbMocks.getComments.mockImplementationOnce(() => new Promise(resolve => { finishOld = resolve; }))
            .mockResolvedValue([]);
        const view = render(<MemoryRouter><TweetDetail isOpen onClose={vi.fn()} tweet={post} /></MemoryRouter>);
        const next = { ...post, id: 'next-dialog', text: 'Next discussion' };
        view.rerender(<MemoryRouter><TweetDetail isOpen onClose={vi.fn()} tweet={next} /></MemoryRouter>);
        await waitFor(() => expect(dbMocks.getComments).toHaveBeenCalledWith(next.id));
        await act(async () => finishOld(comments));
        expect(screen.getByText('Next discussion')).toBeInTheDocument();
        expect(screen.queryByText('First reply')).not.toBeInTheDocument();
    });

    it('ignores an old failed load when the same dialog is reopened', async () => {
        let failOld!: (error: Error) => void;
        dbMocks.getComments.mockImplementationOnce(() => new Promise((_resolve, reject) => { failOld = reject; }))
            .mockResolvedValue(comments);
        const view = render(<MemoryRouter><TweetDetail isOpen onClose={vi.fn()} tweet={post} /></MemoryRouter>);
        view.rerender(<MemoryRouter><TweetDetail isOpen={false} onClose={vi.fn()} tweet={post} /></MemoryRouter>);
        view.rerender(<MemoryRouter><TweetDetail isOpen onClose={vi.fn()} tweet={post} /></MemoryRouter>);
        await screen.findByText('First reply');
        await act(async () => failOld(new Error('Old request failed')));
        expect(screen.queryByText('Replies could not be loaded')).not.toBeInTheDocument();
        expect(screen.getByText('First reply')).toBeInTheDocument();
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
