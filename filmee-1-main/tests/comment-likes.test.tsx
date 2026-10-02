import React, { useState } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { useCommentLikes } from '../hooks/useCommentLikes';
import type { Comment } from '../types';
const toggleLike = vi.hoisted(() => vi.fn());
vi.mock('../mockDb', () => ({ mockDb: { toggleCommentLike: toggleLike } }));
const initial = { id: 'reply', likedBy: ['other'], likes: 1 } as Comment;
const setup = () => renderHook(({ scope }) => {
    const [comments, setComments] = useState([initial]);
    return { comments, ...useCommentLikes(scope, 'viewer', setComments) };
}, { initialProps: { scope: 'post-a' } });
beforeEach(() => { toggleLike.mockReset(); });
it('shows an immediate like, guards repeated taps and reconciles concurrent users', async () => {
    let finish!: (value: unknown) => void;
    toggleLike.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    const { result } = setup();
    act(() => { void result.current.toggle(initial); void result.current.toggle(initial); });
    expect(toggleLike).toHaveBeenCalledExactlyOnceWith('reply', true);
    expect(result.current.comments[0].likes).toBe(2);
    expect(result.current.pendingIds.has('reply')).toBe(true);
    await act(async () => finish({ likedBy: ['other', 'viewer', 'concurrent'], likes: 3 }));
    expect(result.current.comments[0].likes).toBe(3);
    expect(result.current.pendingIds.size).toBe(0);
});
it('restores the previous membership and exposes an actionable failure', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let fail!: (error: Error) => void;
    toggleLike.mockReturnValue(new Promise((_resolve, reject) => { fail = reject; }));
    const { result } = setup();
    await act(async () => {
        const task = result.current.toggle(initial);
        fail(new Error('offline'));
        await task;
    });
    expect(result.current.comments[0]).toEqual(initial);
    expect(result.current.error).toContain('try again');
    expect(result.current.pendingIds.size).toBe(0);
});
it('ignores a response after the user switches posts', async () => {
    let finish!: (value: unknown) => void;
    toggleLike.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    const { result, rerender } = setup();
    act(() => { void result.current.toggle(initial); });
    rerender({ scope: 'post-b' });
    await act(async () => finish({ likedBy: ['unrelated'], likes: 1 }));
    await waitFor(() => expect(result.current.pendingIds.size).toBe(0));
    expect(result.current.comments[0].likedBy).toEqual(['other', 'viewer']);
});
