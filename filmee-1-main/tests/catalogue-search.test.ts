import { beforeEach, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ fetch: vi.fn(), context: vi.fn() }));
vi.mock('../services/tmdbService', () => ({ fetchTMDB: mocks.fetch }));
vi.mock('../services/contextualTitleSearch', () => ({ searchTitlesWithPersonContext: mocks.context }));
import { searchCatalogue } from '../services/catalogueSearch';
beforeEach(() => { mocks.fetch.mockReset(); mocks.context.mockReset().mockResolvedValue([]); });

it('publishes a fast first page and promotes the exact upcoming title from page three', async () => {
    const first = { id: 1, media_type: 'tv', name: 'Tulsa King', popularity: 100 };
    mocks.fetch.mockImplementation(async (_endpoint, params) => ({ total_pages: 500, results: params.page === '1' ? [first] : params.page === '3' ? [{ id: 1145110, media_type: 'movie', title: 'King', release_date: '2026-12-24' }] : [] }));
    const updates = vi.fn();
    const result = await searchCatalogue('KING', { onResults: updates });
    expect(updates.mock.calls[0][0].results).toEqual([first]);
    expect(result.results[0].id).toBe(1145110);
    expect(result.lastPage).toBe(3);
    expect(result.totalPages).toBe(500);
    expect(mocks.fetch.mock.calls.map(call => call[1].page)).toEqual(['1', '2', '3']);
});

it('does not wait for optional person matching before publishing usable results', async () => {
    let finishContext!: (value: unknown[]) => void;
    mocks.context.mockImplementation(() => new Promise(resolve => { finishContext = resolve; }));
    mocks.fetch.mockResolvedValue({ total_pages: 1, results: [{ id: 2, title: 'Fast result', media_type: 'movie' }] });
    const updates = vi.fn();
    const work = searchCatalogue('Fast result', { onResults: updates });
    for (let i = 0; i < 8; i++) await Promise.resolve();
    expect(updates).toHaveBeenCalledWith(expect.objectContaining({ results: [expect.objectContaining({ title: 'Fast result' })] }));
    finishContext([]);
    await work;
});

it('keeps failed discovery pages reachable through pagination', async () => {
    mocks.fetch.mockImplementation(async (_endpoint, params) => {
        if (params.page === '2') throw new Error('offline');
        return { total_pages: 5, results: [{ id: Number(params.page), title: 'Film', media_type: 'movie' }] };
    });
    const result = await searchCatalogue('Film');
    expect(result.lastPage).toBe(1);
    expect(result.results).toHaveLength(2);
});

it('canonicalizes an actor query and cancels its optional work when the page leaves', async () => {
    mocks.fetch.mockResolvedValue({ total_pages: 1, results: [] });
    mocks.context.mockImplementation(() => new Promise(() => {}));
    const controller = new AbortController();
    const work = searchCatalogue('Shahrukh khan', { signal: controller.signal });
    const rejected = expect(work).rejects.toMatchObject({ name: 'AbortError' });
    await Promise.resolve();
    controller.abort();
    await rejected;
    expect(mocks.fetch.mock.calls[0][1].query).toBe('Shah Rukh Khan');
    expect(mocks.context.mock.calls[0][1].signal.aborted).toBe(true);
});

it('bounds optional matching while retaining already published results', async () => {
    vi.useFakeTimers();
    try {
        mocks.context.mockImplementation(() => new Promise(() => {}));
        mocks.fetch.mockResolvedValue({ total_pages: 1, results: [{ id: 1, media_type: 'movie', title: 'Dune' }] });
        const update = vi.fn();
        const request = searchCatalogue('Dune Chalamet', { onResults: update });
        await vi.advanceTimersByTimeAsync(1);
        expect(update).toHaveBeenCalledWith(expect.objectContaining({ results: [expect.objectContaining({ title: 'Dune' })] }));
        await vi.advanceTimersByTimeAsync(6_000);
        expect((await request).results[0].title).toBe('Dune');
        expect(vi.getTimerCount()).toBe(0);
    } finally { vi.useRealTimers(); }
});
