import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { BoxOfficeHero } from '../components/BoxOfficeHero';
import { boxOfficeTimestamp, collectionFetchedAt } from '../utils/boxOfficeFreshness';
import type { BoxOfficeMovie } from '../services/boxOfficeService';

const movie = {
    source: { id: 'released', verifiedTitle: 'Drishyam', releaseDate: '2026-10-02', sourceUpdatedAt: '2026-10-02T00:00:00Z', lastSuccessfulFetch: '2026-10-13T13:00:00Z' },
    records: [
        { metric: 'worldwide_gross', scope: 'cumulative', language: 'all', amount: 479.8, importedAt: '2026-10-12T13:31:41Z' },
        { metric: 'india_net', scope: 'daily', language: 'hindi', amount: 22.5, importedAt: '2026-10-13T15:00:00Z' },
    ], lastCheckedAt: '2026-10-14T10:00:00Z',
} as BoxOfficeMovie;
const view = (observedAt: string | null, delayed = false, status = 'Box office collections') => render(<MemoryRouter><BoxOfficeHero movie={movie} status={status} label="Worldwide gross" amount="₹479.8 cr" metrics={[]} scope="Cumulative" observedAt={observedAt} delayed={delayed}/></MemoryRouter>);

describe('collection freshness labels', () => {
    it('dates the displayed worldwide record, not source metadata, daily imports or page reads', () => {
        expect(collectionFetchedAt(movie)).toBe('2026-10-12T13:31:41Z');
        view(collectionFetchedAt(movie));
        expect(screen.getByRole('region')).toHaveTextContent(/Filmee fetched 12 Oct.*7:01\s*pm IST/i);
        expect(screen.getByRole('region')).not.toHaveTextContent('Updated');
    });
    it('falls back to a valid successful collection fetch for older records without an import time', () => {
        expect(collectionFetchedAt({ ...movie, records: [{ ...movie.records[0], importedAt: 'invalid' }] })).toBe(movie.source.lastSuccessfulFetch);
    });
    it('does not manufacture a fetch time from a page read or publication date', () => {
        const film = { ...movie, records: [], source: { ...movie.source, lastSuccessfulFetch: 'invalid' } };
        expect(collectionFetchedAt(film)).toBeNull();
        view(null);expect(screen.getByRole('region')).not.toHaveTextContent(/fetched|Invalid Date/i);
    });
    it('keeps the original fetch time when recovery is delayed', () => {
        view(collectionFetchedAt(movie), true);
        expect(screen.getByRole('region')).toHaveTextContent(/Last fetched 12 Oct.*7:01\s*pm IST/i);
        expect(screen.getByRole('region')).not.toHaveTextContent('Last verified');
    });
    it('keeps advance labels tied to their source observation', () => {
        view('2026-10-12T15:30:00Z', false, 'Advance booking');
        expect(screen.getByRole('region')).toHaveTextContent(/Updated 12 Oct.*9:00\s*pm IST/i);
        expect(screen.getByRole('region')).not.toHaveTextContent('Filmee fetched');
    });
    it('uses IST across midnight and hides invalid timestamps', () => {
        expect(boxOfficeTimestamp('2026-10-11T23:50:00Z')).toMatch(/12 Oct.*5:20\s*am IST/i);
        expect(boxOfficeTimestamp('invalid')).toBeNull();
    });
});
