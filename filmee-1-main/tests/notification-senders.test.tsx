import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { Notification, User } from '../types';
import { useNotificationSenders } from '../hooks/useNotificationSenders';
import { getNotificationPresentation } from '../utils/notificationPresentation';
const subscribe = vi.hoisted(() => vi.fn());
vi.mock('../mockDb', () => ({ mockDb: { subscribeToUser: subscribe } }));
const old = { id: 'notice', senderId: 'permanent-id', senderName: 'Old name', senderUsername: 'old-handle', senderAvatar: 'old-avatar', type: 'like', postId: 'post', contentType: 'review' } as Notification;
beforeEach(() => { subscribe.mockReset(); });
it('uses current names, handles and avatars for every historical row from a sender', () => {
    let update!: (user: User) => void;
    const unsubscribe = vi.fn();
    subscribe.mockImplementation((_id, callback) => { update = callback; return unsubscribe; });
    const rows = [old, { ...old, id: 'older', type: 'follow' } as Notification];
    const { result, rerender, unmount } = renderHook(({ rows }) => useNotificationSenders(rows), { initialProps: { rows } });
    expect(subscribe).toHaveBeenCalledTimes(1);
    act(() => update({ id: 'permanent-id', displayName: 'New name', username: 'new-handle', profileImageUrl: 'new-avatar' } as User));
    expect(result.current.every(row => row.senderName === 'New name' && row.senderUsername === 'new-handle' && row.senderAvatar === 'new-avatar')).toBe(true);
    expect(result.current[0].senderId).toBe('permanent-id');
    rerender({ rows: [...rows] });
    expect(subscribe).toHaveBeenCalledTimes(1);
    unmount(); expect(unsubscribe).toHaveBeenCalledOnce();
});
it('hides the stored notification when a sender no longer exists', () => {
    subscribe.mockImplementation((_id, callback) => { callback(null); return vi.fn(); });
    const { result } = renderHook(() => useNotificationSenders([old]));
    expect(result.current).toEqual([]);
});
it('labels a reply to a comment correctly while retaining its review destination', () => {
    expect(getNotificationPresentation({ ...old, type: 'comment', parentCommentId: 'parent' })).toEqual({
        actionText: 'replied to your comment', destination: 'content', contentType: 'review',
    });
    expect(getNotificationPresentation({ ...old, type: 'comment' }).actionText).toBe('replied to your review');
});
it.each(['review', 'dialog'] as const)('labels comment and reply likes on a %s with the correct destination', contentType => {
    expect(getNotificationPresentation({ ...old, contentType, commentId: 'comment' })).toEqual({
        actionText: 'liked your comment', destination: 'content', contentType,
    });
    expect(getNotificationPresentation({ ...old, contentType, commentId: 'reply', parentCommentId: 'parent' })).toEqual({
        actionText: 'liked your reply', destination: 'content', contentType,
    });
    expect(getNotificationPresentation({ ...old, contentType }).actionText).toBe(`liked your ${contentType === 'review' ? 'review' : 'Dialog'}`);
});

it('removes every row as soon as a sender begins deletion', () => {
    let update!: (profile: User | null) => void;
    subscribe.mockImplementation((_id, callback) => { update = callback; return vi.fn(); });
    const rows = [old, { ...old, id: 'second' }];
    const { result } = renderHook(() => useNotificationSenders(rows));
    act(() => update({ id: 'permanent-id', displayName: 'Name' } as User));
    expect(result.current).toHaveLength(2);
    act(() => update({ id: 'permanent-id', accountDeletionPending: true } as User));
    expect(result.current).toEqual([]);
    act(() => update(null));
    expect(result.current).toEqual([]);
});
