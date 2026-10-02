import { beforeEach, describe, expect, it, vi } from 'vitest';

const fetchTMDB = vi.hoisted(() => vi.fn());
vi.mock('../services/tmdbService', () => ({ fetchTMDB }));

import { searchTaggableTitles } from '../services/taggableTitleSearch';

const title = (id: number, name: string, date: string, popularity = 1) => ({
    id, title: name, media_type: 'movie', release_date: date, popularity,
});

describe('taggable title search', () => {
    beforeEach(() => fetchTMDB.mockReset());

    it('finds and prioritizes an upcoming exact title from page three', async () => {
        fetchTMDB.mockImplementation(async (_path, params: Record<string, string> = {}) => ({
            total_pages: 5,
            results: params.page === '1'
                ? [title(1, 'Tulsa King', '2022-11-13', 100), title(2, 'The Lion King', '2019-07-12', 80)]
                : params.page === '2'
                    ? [title(3, 'King', '2003-09-15', 20)]
                    : [title(1145110, 'King', '2026-12-24', 3), title(4, 'Kingdom', '2026-01-01', 30)],
        }));

        const { results } = await searchTaggableTitles('King');

        expect(results.map(result => result.id)).toEqual([1145110, 3, 4, 1, 2]);
        expect(fetchTMDB.mock.calls.map(call => call[1].page)).toEqual(['1', '2', '3']);
        expect(fetchTMDB.mock.calls.every(call => call[1].include_adult === 'false')).toBe(true);
    });

    it('deduplicates titles returned on multiple pages', async () => {
        fetchTMDB.mockImplementation(async (_path, params: Record<string, string> = {}) => ({
            total_pages: 2,
            results: params.page === '1'
                ? [title(1, 'Dune', '2021-01-01'), title(2, 'Dune', '1984-01-01')]
                : [title(1, 'Dune', '2021-01-01'), title(3, 'Dune World', '2025-01-01')],
        }));

        const page = await searchTaggableTitles('Dune');
        expect(page.results.map(result => result.id)).toEqual([1, 2, 3]);
        expect(page.lastPage).toBe(2);
        expect(page.totalPages).toBe(2);
    });
});
