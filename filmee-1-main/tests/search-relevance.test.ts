import { expect, it } from 'vitest';
import { expandSearchAliases, normalizeSearchText, personNamesMatch, rankSearchResults, titleMatchRank } from '../services/searchRelevance';

it.each([
    ['Shahrukh khan', 'Shah Rukh Khan'], ['SRK', 'Shah Rukh Khan'],
    ['King movie srk', 'King movie Shah Rukh Khan'], ['King shahrukh khan', 'King Shah Rukh Khan'],
    ['Shah Rukh Khan King', 'Shah Rukh Khan King'], ['Iron Man RDJ', 'Iron Man Robert Downey Jr'],
    ['Big B Piku', 'Amitabh Bachchan Piku'], ['Sarkar', 'Sarkar'], ['Shahrukh Adnan', 'Shahrukh Adnan'],
])('interprets %s without corrupting full names or unrelated titles', (query, expected) => {
    expect(expandSearchAliases(query)).toBe(expected);
});

it('recognizes spacing and accents while preserving non-English text', () => {
    expect(personNamesMatch('Timothee Chalamet', 'Timothée Chalamet')).toBe(true);
    expect(personNamesMatch('Shahrukh Khan', 'Shah Rukh Khan')).toBe(true);
    expect(normalizeSearchText('देवदास')).toBe('देवदास');
    expect(personNamesMatch('Tom Cruise', 'Tom Cruise Junior')).toBe(false);
});

it('ranks the established actor ahead of an empty namesake and documentaries', () => {
    const results = [
        { id: 4203772, name: 'Shahrukh Khan', media_type: 'person', popularity: 0.2 },
        { id: 305090, title: 'A Date with Shahrukh Khan', media_type: 'movie', popularity: 20 },
        { id: 35742, name: 'Shah Rukh Khan', media_type: 'person', profile_path: '/srk.jpg', popularity: 3 },
    ];
    expect(rankSearchResults(results, 'Shahrukh khan')[0].id).toBe(35742);
    expect(results[0].id).toBe(4203772);
});

it('puts exact recent titles ahead of very popular loose matches without duplicating them', () => {
    const results = [
        { id: 1, name: 'Tulsa King', media_type: 'tv', popularity: 100, poster_path: '/tv.jpg' },
        { id: 2, title: 'King', media_type: 'movie', release_date: '2003-01-01', poster_path: '/old.jpg' },
        { id: 3, title: 'King', media_type: 'movie', release_date: '2026-12-24', poster_path: '/king.jpg' },
    ];
    expect(rankSearchResults([...results, results[2]], 'KING').map(result => result.id)).toEqual([3, 2, 1]);
    expect(titleMatchRank('Kingdom', 'King')).toBe(4);
    expect(titleMatchRank('Titanic', 'It')).toBe(4);
});

it('keeps an exact verified title ahead of popular loose matches from the same actor', () => {
    const matches = [
        { id: 1, title: 'King Uncle', media_type: 'movie', search_context_person: 'Shah Rukh Khan', search_context_rank: 1, popularity: 100 },
        { id: 2, title: 'King', media_type: 'movie', search_context_person: 'Shah Rukh Khan', search_context_rank: 0, popularity: 2 },
    ];
    expect(rankSearchResults(matches, 'King SRK')[0].id).toBe(2);
});
