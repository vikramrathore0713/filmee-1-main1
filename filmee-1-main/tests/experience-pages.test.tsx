import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Experience from '../pages/Experience';
import MovieExperience from '../pages/MovieExperience';

const { getWeeklyCatalogMock, getMovieExperienceMock, fetchTMDBMock } = vi.hoisted(() => ({
    getWeeklyCatalogMock: vi.fn(),
    getMovieExperienceMock: vi.fn(),
    fetchTMDBMock: vi.fn(),
}));

vi.mock('../services/experienceService', async (importOriginal) => ({
    ...(await importOriginal<typeof import('../services/experienceService')>()),
    getWeeklyExperienceCatalog: getWeeklyCatalogMock,
    getMovieExperience: getMovieExperienceMock,
}));
vi.mock('../services/tmdbService', () => ({ fetchTMDB: fetchTMDBMock }));

describe('Experience pages', () => {
    beforeEach(() => {
        getWeeklyCatalogMock.mockReset();
        getMovieExperienceMock.mockReset();
        fetchTMDBMock.mockReset();
    });

    it('shows an honest weekly pending state without inventing recommendations', async () => {
        getWeeklyCatalogMock.mockResolvedValue({ weekStart: '2026-10-02', weekEnd: '2026-10-08', movies: [] });
        render(<MemoryRouter><Experience /></MemoryRouter>);

        expect(await screen.findByRole('heading', { name: 'Presentation details coming soon' })).toBeInTheDocument();
        expect(screen.getByText('OCT 2 — OCT 8')).toBeInTheDocument();
        expect(screen.queryByText(/Best Experiences Right Now/i)).not.toBeInTheDocument();
    });

    it('renders compact booking guidance and opens complete verified details', async () => {
        getWeeklyCatalogMock.mockResolvedValue({
            weekStart: '2026-10-02',
            weekEnd: '2026-10-08',
            movies: [{
                id: '99',
                title: 'Sigma',
                theatricalWeekStart: '2026-10-02',
                presentationData: {
                    resolution: '4K',
                    aspectRatio: 'Scope',
                    audioFormats: ['Dolby 5.1', 'Dolby 7.1', 'Dolby 7.1 Atmos'],
                    language: 'Tamil',
                    subtitles: 'English',
                    runtime: 'P1 1h 09m 04s • P2 1h 17m 53s',
                    source: { name: 'Verified source', verifiedAt: '2026-10-02' },
                },
                recommendation: { label: 'Dolby Atmos', instruction: 'Look for “Dolby Atmos” when choosing a showing.' },
                dcpSummary: '4K • Scope • Dolby 7.1 Atmos',
            }],
        });
        render(<MemoryRouter><Experience /></MemoryRouter>);

        const card = await screen.findByRole('button', { name: 'View presentation details for Sigma' });
        expect(screen.getByText('4K • Scope • Dolby 7.1 Atmos')).toBeInTheDocument();
        fireEvent.click(card);
        expect(await screen.findByRole('dialog')).toBeInTheDocument();
        expect(screen.getByText('Dolby 5.1 / Dolby 7.1 / Dolby 7.1 Atmos')).toBeInTheDocument();
        expect(screen.getByText('Tamil')).toBeInTheDocument();
        expect(screen.queryByText(/Dolby Cinema/i)).not.toBeInTheDocument();
    });

    it('shows an honest unavailable state on a movie without verified presentation data', async () => {
        fetchTMDBMock.mockResolvedValue({ id: 7, title: 'Unverified Film', release_date: '2026-10-01' });
        getMovieExperienceMock.mockResolvedValue(null);
        render(
            <MemoryRouter initialEntries={['/movie/7/experience']}>
                <Routes><Route path="/movie/:id/experience" element={<MovieExperience />} /></Routes>
            </MemoryRouter>,
        );

        expect(await screen.findByRole('heading', { name: 'Presentation details unavailable' })).toBeInTheDocument();
        expect(screen.getByText(/will not guess/i)).toBeInTheDocument();
    });
});
