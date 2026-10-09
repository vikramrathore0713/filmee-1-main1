import { act, renderHook } from '@testing-library/react';
import { useState } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { useCommentMutations } from '../hooks/useCommentMutations';
import type { Comment } from '../types';
const db = vi.hoisted(() => ({ deleteComment: vi.fn(), updateComment: vi.fn() }));
vi.mock('../mockDb', () => ({ mockDb: db }));
const original = { id: 'old', dialogId: 'post', user: 'Harry', username: 'harry', text: 'Original', likes: 0 } as Comment;
const incoming = { ...original, id: 'new', user: 'Raj', text: 'A new live reply' };
beforeEach(() => vi.clearAllMocks());
function useFixture(scope: string) {
    const [comments, setComments] = useState([original]);
    return { comments, setComments, ...useCommentMutations(scope, setComments) };
}
it('keeps a new live reply when deletion of another comment fails', async () => {
    let reject!: (error: Error) => void;
    db.deleteComment.mockImplementation(() => new Promise((_resolve, fail) => { reject = fail; }));
    const { result } = renderHook(() => useFixture('post:harry'));
    const count = vi.fn(); let pending!: Promise<void>;
    act(() => { pending = result.current.remove(original, 'post', count); });
    const failure = pending.catch(() => {});
    act(() => result.current.setComments(result.current.mergeSnapshot([{ ...original, text: 'Updated while deleting', likes: 1, likedBy: ['raj'] }, incoming])));
    expect(result.current.comments.map(comment => comment.id)).toEqual(['new']);
    await act(async () => { reject(new Error('Unavailable')); await failure; });
    expect(result.current.comments.map(comment => comment.id).sort()).toEqual(['new', 'old']);
    expect(result.current.comments.find(comment => comment.id === 'old')).toMatchObject({ text: 'Updated while deleting', likes: 1, likedBy: ['raj'] });
    expect(count.mock.calls).toEqual([[-1], [1]]);
});
it('preserves an in-flight edit across unrelated live likes and rolls back only its text', async () => {
    let reject!: (error: Error) => void;
    db.updateComment.mockImplementation(() => new Promise((_resolve, fail) => { reject = fail; }));
    const { result } = renderHook(() => useFixture('post:harry'));
    let pending!: Promise<void>;
    act(() => { pending = result.current.edit(original, 'Edited'); });
    const failure = pending.catch(() => {});
    act(() => result.current.setComments(result.current.mergeSnapshot([{ ...original, likes: 1, likedBy: ['raj'] }, incoming])));
    expect(result.current.comments[0].text).toBe('Edited');
    await act(async () => { reject(new Error('Unavailable')); await failure; });
    expect(result.current.comments[0]).toMatchObject({ text: 'Original', likes: 1, likedBy: ['raj'] });
    expect(result.current.comments[1]).toEqual(incoming);
});
it('does not restore an old failed deletion after another conversation opens', async () => {
    let reject!: (error: Error) => void;
    db.deleteComment.mockImplementation(() => new Promise((_resolve, fail) => { reject = fail; }));
    const { result, rerender } = renderHook(({ scope }) => useFixture(scope), { initialProps: { scope: 'old:harry' } });
    let pending!: Promise<void>; const count = vi.fn();
    act(() => { pending = result.current.remove(original, 'post', count); });
    const failure = pending.catch(() => {});
    rerender({ scope: 'new:harry' }); act(() => result.current.setComments([incoming]));
    await act(async () => { reject(new Error('Unavailable')); await failure; });
    expect(result.current.comments).toEqual([incoming]); expect(count).toHaveBeenCalledOnce();
});

it('does not resurrect a comment another session deleted during the failed request', async () => {
    let reject!: (error: Error) => void;
    db.deleteComment.mockImplementation(() => new Promise((_resolve, fail) => { reject = fail; }));
    const { result } = renderHook(() => useFixture('post:harry'));
    const count = vi.fn(); let pending!: Promise<void>;
    act(() => { pending = result.current.remove(original, 'post', count); });
    const failure = pending.catch(() => {});
    act(() => result.current.setComments(result.current.mergeSnapshot([incoming])));
    await act(async () => { reject(new Error('Already removed')); await failure; });
    expect(result.current.comments).toEqual([incoming]); expect(count.mock.calls).toEqual([[-1]]);
});
