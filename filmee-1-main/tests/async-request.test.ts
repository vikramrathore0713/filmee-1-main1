import { afterEach, expect, it, vi } from 'vitest';
import { fetchResource, withDeadline } from '../utils/asyncRequest';

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it('bounds a stalled response body and aborts its transport', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(async () => ({ ok: true, json: () => new Promise(() => {}) }));
    vi.stubGlobal('fetch', fetchMock);
    const request = fetchResource('/slow', response => response.json(), { timeoutMs: 100 });
    const rejected = expect(request).rejects.toMatchObject({ name: 'TimeoutError' });
    await vi.advanceTimersByTimeAsync(100);
    await rejected;
    expect((fetchMock.mock.calls[0] as unknown as [unknown, RequestInit])[1].signal?.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
});

it('cancels one consumer without poisoning shared work for the next page', async () => {
    let resolve!: (value: string) => void;
    const work = new Promise<string>(done => { resolve = done; });
    const controller = new AbortController();
    const departing = withDeadline(work, { signal: controller.signal });
    const returning = withDeadline(work);
    const rejected = expect(departing).rejects.toMatchObject({ name: 'AbortError' });
    controller.abort();
    await rejected;
    resolve('cached content');
    await expect(returning).resolves.toBe('cached content');
});

it('does not start transport for an already cancelled consumer', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController();
    controller.abort();
    await expect(fetchResource('/cancelled', response => response.json(), { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetchMock).not.toHaveBeenCalled();
});
