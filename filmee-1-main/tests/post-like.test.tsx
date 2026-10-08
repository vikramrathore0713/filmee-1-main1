import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { usePostLike } from '../hooks/usePostLike';

function deferred() {
    let resolve!: () => void;
    let reject!: (error: Error) => void;
    const promise = new Promise<void>((ok, fail) => { resolve = ok; reject = fail; });
    return { promise, resolve, reject };
}

describe('queued post likes', () => {
    it('coalesces odd tap sequences into one save and ignores intermediate source acknowledgements', async () => {
        const request = deferred();
        const persist = vi.fn(() => request.promise);
        const { result, rerender } = renderHook(({ liked, likes }) => usePostLike('post', liked, likes, persist, vi.fn()), {
            initialProps: { liked: false, likes: 3 },
        });
        act(() => { for (let i = 0; i < 101; i++) result.current.toggle(); });
        expect(result.current).toMatchObject({ isLiked: true, likes: 4, isPending: true });
        expect(persist).toHaveBeenCalledTimes(1);
        rerender({ liked: true, likes: 4 });
        expect(result.current).toMatchObject({ isLiked: true, likes: 4 });
        await act(async () => request.resolve());
        expect(result.current).toMatchObject({ isLiked: true, likes: 4, isPending: false });
        expect(persist).toHaveBeenCalledTimes(1);
    });

    it('rolls back a failed queued save to the last successful state and allows retry', async () => {
        const first = deferred();
        const second = deferred();
        const persist = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise).mockResolvedValue(undefined);
        const onError = vi.fn();
        const { result } = renderHook(() => usePostLike('post', false, 3, persist, onError));
        act(() => { result.current.toggle(); result.current.toggle(); });
        expect(result.current).toMatchObject({ isLiked: false, likes: 3 });
        await act(async () => first.resolve());
        expect(persist).toHaveBeenCalledTimes(2);
        await act(async () => second.reject(new Error('offline')));
        expect(result.current).toMatchObject({ isLiked: true, likes: 4, isPending: false });
        expect(onError).toHaveBeenCalledOnce();
        await act(async () => result.current.toggle());
        expect(result.current).toMatchObject({ isLiked: false, likes: 3, isPending: false });
    });

    it('finishes the final intent for an old post without affecting a newly opened post', async () => {
        const oldRequest = deferred();
        const saveOld = vi.fn().mockReturnValueOnce(oldRequest.promise).mockResolvedValue(undefined);
        const saveNew = vi.fn().mockResolvedValue(undefined);
        const onError = vi.fn();
        const { result, rerender } = renderHook(({ scope }) => usePostLike(scope, false, 3,
            scope === 'old' ? saveOld : saveNew, onError), { initialProps: { scope: 'old' } });
        act(() => { result.current.toggle(); result.current.toggle(); });
        rerender({ scope: 'new' });
        await act(async () => result.current.toggle());
        await act(async () => oldRequest.resolve());
        expect(saveOld).toHaveBeenCalledTimes(2);
        expect(saveNew).toHaveBeenCalledTimes(1);
        expect(result.current).toMatchObject({ isLiked: true, likes: 4, isPending: false });
        expect(onError).not.toHaveBeenCalled();
    });
});
