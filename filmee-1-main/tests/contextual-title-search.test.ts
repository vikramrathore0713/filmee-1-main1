import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
    getPersonTitlePartitions,
    mergeContextualTitleResults,
    searchTitlesWithPersonContext,
} from '../services/contextualTitleSearch';

const { fetchTMDBMock } = vi.hoisted(() => ({ fetchTMDBMock: vi.fn() }));

vi.mock('../services/tmdbService', () => ({ fetchTMDB: fetchTMDBMock }));

describe('contextual person and title search', () => {
    beforeEach(() => fetchTMDBMock.mockReset());

    it('considers a person before or after the title words', () => {
        expect(getPersonTitlePartitions('Shah Rukh Khan King')).toContainEqual({
            personQuery: 'Shah Rukh Khan',
            titleQuery: 'King',
        });
        expect(getPersonTitlePartitions('Mission Impossible Tom Cruise')).toContainEqual({
            personQuery: 'Tom Cruise',
            titleQuery: 'Mission Impossible',
        });
    });

    it('finds an exact title in an exact person’s acting credits and labels the context', async () => {
        fetchTMDBMock.mockImplementation(async (endpoint: string, params: Record<string, string>) => {
            if (endpoint === '/search/person' && params.query === 'Shah Rukh Khan') {
                return { results: [{ id: 1, name: 'Shah Rukh Khan', known_for_department: 'Acting' }] };
            }
            if (endpoint === '/person/1/combined_credits') {
                return {
                    cast: [
                        { id: 10, media_type: 'movie', title: 'The King Tide', popularity: 20 },
                        { id: 11, media_type: 'movie', title: 'King', popularity: 2 },
                    ],
                    crew: [],
                };
            }
            return { results: [] };
        });

        const results = await searchTitlesWithPersonContext('Shah Rukh Khan King');

        expect(results.map((result) => result.title)).toEqual(['King', 'The King Tide']);
        expect(results[0].search_context_person).toBe('Shah Rukh Khan');
    });

    it('does not reinterpret a query unless the person segment matches exactly', async () => {
        fetchTMDBMock.mockResolvedValue({ results: [{ id: 2, name: 'Tom Cruise Junior' }] });

        await expect(searchTitlesWithPersonContext('Tom Cruise Mission Impossible')).resolves.toEqual([]);
        expect(fetchTMDBMock.mock.calls.some(([endpoint]) => String(endpoint).includes('/combined_credits'))).toBe(false);
    });

    it('places contextual matches first and removes duplicate direct results', () => {
        const contextual = [{ id: 7, media_type: 'movie' as const, title: 'King', search_context_person: 'Shah Rukh Khan' }];
        const direct = [
            { id: 7, media_type: 'movie', title: 'King' },
            { id: 8, media_type: 'movie', title: 'King Kong' },
        ];

        expect(mergeContextualTitleResults(contextual, direct, 5)).toEqual([
            contextual[0],
            direct[1],
        ]);
    });
});
