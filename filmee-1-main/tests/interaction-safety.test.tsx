import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Dropdown } from '../components/Dropdown';
import { FollowButton } from '../components/FollowButton';
import Notifications from '../pages/Notifications';
import type { Notification } from '../types';

const notificationMocks = vi.hoisted(() => ({
    subscribe: vi.fn(),
    unsubscribe: vi.fn(),
    markRead: vi.fn(),
    getPage: vi.fn(),
    callback: undefined as ((notifications: unknown[]) => void) | undefined,
}));

vi.mock('../components/AuthProvider', () => {
    const user = { id: 'viewer-1' };
    return {
        useAuth: () => ({ user, loading: false }),
    };
});

vi.mock('../components/GlassHeader', () => ({
    GlassHeader: () => <header>Filmee</header>,
}));

vi.mock('../mockDb', () => ({
    mockDb: {
        subscribeToNotifications: notificationMocks.subscribe,
        markNotificationsAsRead: notificationMocks.markRead,
        getNotificationsPage: notificationMocks.getPage,
        getUser: vi.fn(),
        subscribeToUser: (_id: string, callback: (user: null) => void) => { callback(null); return () => {}; },
    },
}));

const makeNotification = (overrides: Partial<Notification> = {}): Notification => ({
    id: 'notification-1',
    recipientId: 'viewer-1',
    senderId: 'sender-1',
    senderName: 'Ava Stone',
    senderUsername: 'ava',
    type: 'like',
    postId: 'post-1',
    contentType: 'dialog',
    createdAt: '2026-07-14T12:00:00.000Z',
    read: false,
    ...overrides,
});

describe('Dropdown keyboard behavior', () => {
    it('moves through every menu item and restores focus on Escape', async () => {
        const user = userEvent.setup();
        render(<Dropdown onEdit={vi.fn()} onDelete={vi.fn()} onReport={vi.fn()} />);

        const trigger = screen.getByRole('button', { name: 'More options' });
        await user.click(trigger);
        await waitFor(() => expect(screen.getByRole('menuitem', { name: 'Edit' })).toHaveFocus());

        await user.keyboard('{ArrowDown}');
        expect(screen.getByRole('menuitem', { name: 'Delete' })).toHaveFocus();
        await user.keyboard('{End}');
        expect(screen.getByRole('menuitem', { name: 'Report' })).toHaveFocus();
        await user.keyboard('{Home}');
        expect(screen.getByRole('menuitem', { name: 'Edit' })).toHaveFocus();
        await user.keyboard('{ArrowUp}');
        expect(screen.getByRole('menuitem', { name: 'Report' })).toHaveFocus();

        await user.keyboard('{Escape}');
        await waitFor(() => expect(trigger).toHaveFocus());
        expect(trigger).toHaveAttribute('aria-expanded', 'false');
    });

    it('opens on the last item with ArrowUp from the trigger', async () => {
        const user = userEvent.setup();
        render(<Dropdown onEdit={vi.fn()} onDelete={vi.fn()} onReport={vi.fn()} />);

        const trigger = screen.getByRole('button', { name: 'More options' });
        trigger.focus();
        await user.keyboard('{ArrowUp}');

        await waitFor(() => expect(screen.getByRole('menuitem', { name: 'Report' })).toHaveFocus());
    });

    it('closes when Tab moves focus out of the menu', async () => {
        const user = userEvent.setup();
        render(
            <div>
                <Dropdown onEdit={vi.fn()} />
                <button type="button">Next control</button>
            </div>,
        );

        await user.click(screen.getByRole('button', { name: 'More options' }));
        await waitFor(() => expect(screen.getByRole('menuitem', { name: 'Edit' })).toHaveFocus());
        await user.tab();

        await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
        expect(screen.getByRole('button', { name: 'Next control' })).toHaveFocus();
    });
});

describe('FollowButton pending safety', () => {
    it('locks repeat activation until an asynchronous follow action settles', async () => {
        let resolveAction!: () => void;
        const onClick = vi.fn(() => new Promise<void>((resolve) => {
            resolveAction = resolve;
        }));
        render(<FollowButton onClick={onClick} />);

        const button = screen.getByRole('button', { name: 'Follow this member' });
        fireEvent.click(button);
        fireEvent.click(button);

        expect(onClick).toHaveBeenCalledOnce();
        expect(screen.getByRole('button', { name: 'Updating follow status' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Updating follow status' })).toHaveAttribute('aria-busy', 'true');

        await act(async () => resolveAction());
        await waitFor(() => expect(screen.getByRole('button', { name: 'Follow this member' })).toBeEnabled());
    });

    it('returns to its controlled state after a rejected action', async () => {
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        render(<FollowButton isFollowing={false} onClick={() => Promise.reject(new Error('offline'))} />);

        fireEvent.click(screen.getByRole('button', { name: 'Follow this member' }));

        await waitFor(() => expect(screen.getByRole('button', { name: 'Follow this member' })).toBeEnabled());
        expect(screen.getByText('Follow')).toBeInTheDocument();
        consoleError.mockRestore();
    });
});

describe('Notifications feedback and new-state retention', () => {
    beforeEach(() => {
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        notificationMocks.subscribe.mockReset();
        notificationMocks.unsubscribe.mockReset();
        notificationMocks.markRead.mockReset().mockResolvedValue(undefined);
        notificationMocks.getPage.mockReset();
        notificationMocks.callback = undefined;
        notificationMocks.subscribe.mockImplementation((_userId, callback) => {
            notificationMocks.callback = callback;
            callback([makeNotification()]);
            return notificationMocks.unsubscribe;
        });
    });

    it('keeps an incoming unread notification visually New after the backend marks it read', async () => {
        render(<MemoryRouter><Notifications /></MemoryRouter>);

        expect(await screen.findByRole('heading', { name: 'New' })).toBeInTheDocument();
        expect(screen.getByLabelText('New', { selector: 'span' })).toBeInTheDocument();
        await waitFor(() => expect(notificationMocks.markRead).toHaveBeenCalledWith('viewer-1', [makeNotification()]));

        act(() => {
            notificationMocks.callback?.([makeNotification({ read: true })]);
        });

        expect(screen.getByRole('heading', { name: 'New' })).toBeInTheDocument();
        expect(screen.getByLabelText('New', { selector: 'span' })).toBeInTheDocument();
        expect(screen.queryByRole('heading', { name: 'Earlier' })).not.toBeInTheDocument();
    });

    it('keeps the navigation badge until mark-read succeeds and offers a retry on failure', async () => {
        const user = userEvent.setup();
        const readEvent = vi.fn();
        window.addEventListener('filmee:notifications-read', readEvent);
        notificationMocks.markRead
            .mockRejectedValueOnce(new Error('offline'))
            .mockResolvedValueOnce(undefined);

        render(<MemoryRouter><Notifications /></MemoryRouter>);

        expect(await screen.findByRole('alert')).toHaveTextContent('We could not update your unread status.');
        expect(readEvent).not.toHaveBeenCalled();

        await user.click(screen.getByRole('button', { name: 'Retry unread update' }));
        await waitFor(() => expect(readEvent).toHaveBeenCalledOnce());
        expect(screen.queryByText('We could not update your unread status.')).not.toBeInTheDocument();
        window.removeEventListener('filmee:notifications-read', readEvent);
    });

    it('queues a notification arriving while the first read receipt is pending', async () => {
        let resolveFirst!: () => void;
        notificationMocks.markRead.mockImplementationOnce(() => new Promise<void>(resolve => { resolveFirst = resolve; }));
        render(<MemoryRouter><Notifications /></MemoryRouter>);
        await waitFor(() => expect(notificationMocks.markRead).toHaveBeenCalledTimes(1));
        const incoming = makeNotification({ id: 'incoming-notice', senderName: 'Rohan' });
        act(() => notificationMocks.callback?.([incoming, makeNotification()]));
        expect(notificationMocks.markRead).toHaveBeenCalledTimes(1);
        await act(async () => resolveFirst());
        await waitFor(() => expect(notificationMocks.markRead).toHaveBeenCalledTimes(2));
        expect(notificationMocks.markRead).toHaveBeenLastCalledWith('viewer-1', [incoming]);
        act(() => notificationMocks.callback?.([incoming, makeNotification()]));
        expect(notificationMocks.markRead).toHaveBeenCalledTimes(2);
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('retries a brief network interruption without flashing a read-status error', async () => {
        vi.useFakeTimers();
        try {
            notificationMocks.markRead.mockRejectedValueOnce({ code: 'unavailable' }).mockResolvedValueOnce(undefined);
            render(<MemoryRouter><Notifications /></MemoryRouter>);
            await act(async () => { await Promise.resolve(); });
            expect(notificationMocks.markRead).toHaveBeenCalledTimes(1);
            expect(screen.queryByRole('alert')).not.toBeInTheDocument();
            await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
            expect(notificationMocks.markRead).toHaveBeenCalledTimes(2);
            expect(screen.queryByRole('alert')).not.toBeInTheDocument();
        } finally {
            vi.useRealTimers();
        }
    });

    it('marks loaded notifications after the connection returns', async () => {
        const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
        render(<MemoryRouter><Notifications /></MemoryRouter>);
        expect(await screen.findByRole('heading', { name: 'New' })).toBeInTheDocument();
        expect(notificationMocks.markRead).not.toHaveBeenCalled();
        online.mockReturnValue(true);
        act(() => window.dispatchEvent(new Event('online')));
        await waitFor(() => expect(notificationMocks.markRead).toHaveBeenCalledWith('viewer-1', [makeNotification()]));
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
        online.mockRestore();
    });

    it('marks the actual unread notifications loaded from an older page', async () => {
        const user = userEvent.setup();
        const firstPage = Array.from({ length: 30 }, (_, index) => makeNotification({
            id: `read-${index}`, createdAt: `2026-07-14T11:${String(59 - index).padStart(2, '0')}:00.000Z`, read: true,
        }));
        notificationMocks.subscribe.mockImplementation((_id, callback) => { callback(firstPage); return notificationMocks.unsubscribe; });
        const older = makeNotification({ id: 'older-unread', createdAt: '2026-07-13T10:00:00.000Z' });
        notificationMocks.getPage.mockResolvedValue({ notifications: [older], hasMore: false });
        render(<MemoryRouter><Notifications /></MemoryRouter>);
        await user.click(await screen.findByRole('button', { name: 'Show 30 more' }));
        await waitFor(() => expect(notificationMocks.markRead).toHaveBeenCalledWith('viewer-1', [older]));
        expect(screen.getByRole('heading', { name: 'New' })).toBeInTheDocument();
    });

    it('keeps loaded older pages and row DOM while the live subscription recovers after reconnection', async () => {
        const user = userEvent.setup();
        const firstPage = Array.from({length: 30}, (_, index) => makeNotification({
            id: `read-${index}`, createdAt: `2026-07-14T11:${String(59-index).padStart(2, '0')}:00.000Z`, read: true,
        }));
        notificationMocks.subscribe.mockImplementation((_id, publish) => {
            notificationMocks.callback = publish;
            publish(firstPage);
            return notificationMocks.unsubscribe;
        });
        const older = makeNotification({id:'older-read', senderName:'Older retained member', createdAt:'2026-07-13T10:00:00.000Z', read:true});
        notificationMocks.getPage.mockResolvedValue({notifications:[older], hasMore:false});
        render(<MemoryRouter><Notifications /></MemoryRouter>);
        await user.click(await screen.findByRole('button', {name:'Show 30 more'}));
        const row = await screen.findByText('Older retained member');
        notificationMocks.subscribe.mockImplementation((_id, publish) => {
            notificationMocks.callback = publish;
            return notificationMocks.unsubscribe;
        });
        await act(async () => window.dispatchEvent(new Event('filmee:network-restored')));
        expect(notificationMocks.subscribe).toHaveBeenCalledTimes(2);
        expect(screen.getByText('Older retained member')).toBe(row);
        act(() => notificationMocks.callback?.(firstPage));
        expect(screen.getByText('Older retained member')).toBe(row);
        expect(notificationMocks.getPage).toHaveBeenCalledOnce();
        expect(notificationMocks.markRead).not.toHaveBeenCalled();
    });

    it('shows a retry when the initial subscription cannot start', async () => {
        const user = userEvent.setup();
        notificationMocks.subscribe
            .mockImplementationOnce(() => { throw new Error('offline'); })
            .mockImplementationOnce((_userId, callback) => {
                notificationMocks.callback = callback;
                callback([makeNotification()]);
                return notificationMocks.unsubscribe;
            });

        render(<MemoryRouter><Notifications /></MemoryRouter>);

        expect(await screen.findByRole('heading', { name: 'Notifications unavailable' })).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Try again' }));
        expect(await screen.findByRole('heading', { name: 'New' })).toBeInTheDocument();
        expect(notificationMocks.subscribe).toHaveBeenCalledTimes(2);
    });

    it('keeps load-more failures visible and retryable', async () => {
        const user = userEvent.setup();
        const firstPage = Array.from({ length: 30 }, (_, index) => makeNotification({
            id: `notification-${index}`,
            createdAt: `2026-07-14T11:${String(59 - index).padStart(2, '0')}:00.000Z`,
            read: true,
        }));
        notificationMocks.subscribe.mockImplementation((_userId, callback) => {
            notificationMocks.callback = callback;
            callback(firstPage);
            return notificationMocks.unsubscribe;
        });
        notificationMocks.getPage.mockRejectedValueOnce(new Error('offline'));

        render(<MemoryRouter><Notifications /></MemoryRouter>);
        await user.click(await screen.findByRole('button', { name: 'Show 30 more' }));

        expect(await screen.findByRole('alert')).toHaveTextContent('Older notifications could not be loaded.');
        expect(screen.getByRole('button', { name: 'Try loading again' })).toBeInTheDocument();
    });
});
