import { describe, expect, it, vi } from 'vitest';
import { parseCsv } from '../services/cinephileDataService';

describe('cinephile CSV parsing', () => {
    it('preserves commas and escaped quotes inside quoted technical fields', () => {
        expect(parseCsv('Movie,Ratio,Notes\r\n"Film, Part II",1.43:1,"A ""full-height"" presentation"')).toEqual([
            ['Movie', 'Ratio', 'Notes'],
            ['Film, Part II', '1.43:1', 'A "full-height" presentation'],
        ]);
    });

    it('ignores blank trailing lines', () => {
        expect(parseCsv('Movie,Ratio\nDune,1.90:1\n\n')).toEqual([
            ['Movie', 'Ratio'],
            ['Dune', '1.90:1'],
        ]);
    });
});

it('shares list loading across a cancelled tab and caches the finished dataset', async () => {
    vi.resetModules();
    const service = await import('../services/cinephileDataService');
    let resolve!: (value: Response) => void;
    const fetchMock = vi.fn(() => new Promise<Response>(done => { resolve = done; }));
    vi.stubGlobal('fetch', fetchMock);
    try {
        const controller = new AbortController();
        const oldTab = service.getCinephileDataset('imax-movies', controller.signal);
        const returningTab = service.getCinephileDataset('imax-movies');
        const rejected = expect(oldTab).rejects.toMatchObject({ name: 'AbortError' });
        controller.abort();
        await rejected;
        expect((fetchMock.mock.calls[0] as unknown as [unknown, RequestInit])[1].signal?.aborted).toBe(false);
        resolve(new Response('Movie,Ratio\nDune,1.43:1'));
        const dataset = await returningTab;
        expect(dataset.rows).toEqual([{ Movie: 'Dune', Ratio: '1.43:1' }]);
        expect(service.readCinephileDatasetCache('imax-movies')).toBe(dataset);
        expect(await service.getCinephileDataset('imax-movies')).toBe(dataset);
        expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally { vi.unstubAllGlobals(); }
});
