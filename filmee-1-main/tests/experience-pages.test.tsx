import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Experience from '../pages/Experience';
import MovieExperience from '../pages/MovieExperience';

const { getCatalogMock, getMovieExperienceMock, fetchTMDBMock } = vi.hoisted(() => ({
    getCatalogMock: vi.fn(),
    getMovieExperienceMock: vi.fn(),
    fetchTMDBMock: vi.fn(),
}));

vi.mock('../services/experienceService', () => ({
    getExperienceCatalog: getCatalogMock,
    getMovieExperience: getMovieExperienceMock,
}));
vi.mock('../services/tmdbService', () => ({ fetchTMDB: fetchTMDBMock }));

describe('Experience pages', () => {
    beforeEach(() => {
        getCatalogMock.mockReset();
        getMovieExperienceMock.mockReset();
        fetchTMDBMock.mockReset();
    });

    it('shows verified-only empty states without inventing format recommendations', async () => {
        getCatalogMock.mockResolvedValue({ nowPlaying: [], comingSoon: [] });
        render(<MemoryRouter><Experience /></MemoryRouter>);

        expect(await screen.findByRole('heading', { name: 'Best Experiences Right Now' })).toBeInTheDocument();
        expect(screen.getAllByText(/No verified .* presentations yet/)).toHaveLength(3);
    });

    it('renders the best verified format on a current movie card', async () => {
        getCatalogMock.mockResolvedValue({
            nowPlaying: [{
                id: '99',
                title: 'The Odyssey',
                presentation: { id: 'movie_99', movieId: '99', imax70mmRelease: true },
                recommendation: {
                    format: 'IMAX_70MM',
                    label: 'IMAX 70mm',
                    tier: 'Best Experience',
                    summary: '15-perf 70mm film presentation',
                    details: ['15-perf 70mm film projection'],
                    why: 'Verified release.',
                },
            }],
            comingSoon: [],
        });
        render(<MemoryRouter><Experience /></MemoryRouter>);

        expect(await screen.findAllByRole('button', { name: 'Open theatrical experience for The Odyssey' })).toHaveLength(2);
        // Two cards plus the derived format-filter chip use the verified label.
        expect(screen.getAllByText('IMAX 70mm')).toHaveLength(3);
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
